import { classifyTripDnaDeterministic, validateTripDna } from '../../src/core/tripDna';
import type {
  ContextSliceMode,
  ModelCapabilityProfile,
  ObjectiveClassificationInput,
} from '../../src/intelligence/objectiveMatrix';
import { DEFAULT_MODEL_CAPABILITIES } from '../../src/intelligence/objectiveMatrix';
import type { TripDnaState } from '../../src/types/oasis';
import {
  selectPooledAccount,
  type BackupModelTarget,
  type PooledAccountCandidate,
  type PoolStrategy,
} from './accountPool';
import type { ProviderAccountStore, ProviderId } from './accountStore';
import { DRIVER_REGISTRY } from './drivers';
import {
  recordModelTtftEma,
  routeObjectiveToModel,
  type ObjectiveRouteDecision,
} from './objectiveRouter';
import type { OasisSecretVault } from './secretStorage';
import { assembleOasisSkillPrompt, type AssembledSkillBundle } from './skillAssembler';

export type PipelineRole = 'fast_intent' | 'multimodal_ingest' | 'deep_concierge';

export interface RoleRouteConfig {
  role: PipelineRole;
  primaryProvider: ProviderId;
  primaryModel: string;
  backupModels: BackupModelTarget[];
}

export const DEFAULT_ROLE_ROUTES: Record<PipelineRole, RoleRouteConfig> = {
  fast_intent: {
    role: 'fast_intent',
    primaryProvider: 'antigravity',
    primaryModel: 'gemini-flash',
    backupModels: [
      { provider: 'claude', model: 'claude-haiku' },
      { provider: 'local_http', model: 'llama3.2' },
    ],
  },
  multimodal_ingest: {
    role: 'multimodal_ingest',
    primaryProvider: 'antigravity',
    primaryModel: 'gemini-pro',
    backupModels: [
      { provider: 'codex', model: 'gpt-5' },
      { provider: 'claude', model: 'claude-sonnet' },
    ],
  },
  deep_concierge: {
    role: 'deep_concierge',
    primaryProvider: 'claude',
    primaryModel: 'claude-sonnet',
    backupModels: [
      { provider: 'codex', model: 'gpt-5-codex' },
      { provider: 'antigravity', model: 'gemini-pro' },
      { provider: 'grok', model: 'grok-3' },
    ],
  },
};

export class OasisPipelineRouter {
  private readonly accountStore: ProviderAccountStore;
  private readonly secretVault: OasisSecretVault;
  private readonly skillsRoot?: string;
  private poolStrategy: PoolStrategy = 'fillFirst';
  private routes: Record<PipelineRole, RoleRouteConfig> = { ...DEFAULT_ROLE_ROUTES };
  private capabilities: ModelCapabilityProfile[] = DEFAULT_MODEL_CAPABILITIES.map((c) => ({ ...c }));
  private cachedCandidates: { expiresAt: number; list: PooledAccountCandidate[] } | null = null;
  private readonly quotaCacheTtlMs = 15_000;

  constructor(accountStore: ProviderAccountStore, secretVault: OasisSecretVault, skillsRoot?: string) {
    this.accountStore = accountStore;
    this.secretVault = secretVault;
    this.skillsRoot = skillsRoot;
  }

  public getPoolStrategy(): PoolStrategy {
    return this.poolStrategy;
  }

  public setPoolStrategy(strategy: PoolStrategy): void {
    this.poolStrategy = strategy;
  }

  public getRoutes(): Record<PipelineRole, RoleRouteConfig> {
    return { ...this.routes };
  }

  public setRoleRoute(role: PipelineRole, provider: ProviderId, model: string): void {
    this.routes[role] = {
      ...this.routes[role],
      primaryProvider: provider,
      primaryModel: model,
    };
  }

  public assembleSkill(
    tripDna: TripDnaState,
    contextSlice: ContextSliceMode = 'full_skill_and_traits',
  ): AssembledSkillBundle {
    return assembleOasisSkillPrompt(tripDna, this.skillsRoot, contextSlice);
  }

  public getModelCapabilities(): ModelCapabilityProfile[] {
    return this.capabilities.map((c) => ({ ...c }));
  }

  public recordObservedTtft(modelId: string, ttftMs: number): void {
    this.capabilities = this.capabilities.map((c) =>
      c.modelId === modelId ? recordModelTtftEma(c, ttftMs) : c,
    );
  }

  public async routeObjective(input: ObjectiveClassificationInput): Promise<ObjectiveRouteDecision> {
    const candidates = await this.getAllPooledCandidates();
    return routeObjectiveToModel({
      input,
      candidates,
      poolStrategy: this.poolStrategy,
      capabilityProfiles: this.capabilities,
    });
  }

  public async getAllPooledCandidates(forceRefresh = false): Promise<PooledAccountCandidate[]> {
    if (!forceRefresh && this.cachedCandidates && Date.now() < this.cachedCandidates.expiresAt) {
      return this.cachedCandidates.list;
    }
    const accounts = this.accountStore.listAccounts();
    const list = await Promise.all(
      accounts.map(async (acc) => {
        const driver = DRIVER_REGISTRY[acc.provider];
        const snap = await driver.pollRateLimits(acc.accountId, acc.homeDir);
        const defaultCap = this.capabilities.find((c) => c.provider === acc.provider);
        return {
          accountId: acc.accountId,
          provider: acc.provider,
          model: defaultCap?.modelId ?? this.routes.deep_concierge.primaryModel,
          windows: snap.windows,
          activeAgents: 0,
        };
      }),
    );
    this.cachedCandidates = { expiresAt: Date.now() + this.quotaCacheTtlMs, list };
    return list;
  }

  /**
   * Classifies Trip DNA using the `fast_intent` role when a local CLI/API driver is available,
   * falling back seamlessly to deterministic rule classification offline or when unlinked.
   */
  public async classifyTripDna(query: string, currentDna: TripDnaState): Promise<TripDnaState> {
    const deterministic = classifyTripDnaDeterministic(query, currentDna);
    const route = this.routes.fast_intent;
    const candidates = await this.getAllPooledCandidates();
    const chosen = selectPooledAccount({
      primaryProvider: route.primaryProvider,
      strategy: this.poolStrategy,
      allCandidates: candidates,
      backupModels: route.backupModels,
    });

    if (!chosen.selected) {
      return deterministic;
    }

    const driver = DRIVER_REGISTRY[chosen.selected.provider];
    const detection = await driver.detectBinary();
    if (!detection.installed) {
      return deterministic;
    }

    try {
      const account = this.accountStore
        .listAccounts(chosen.selected.provider)
        .find((a) => a.accountId === chosen.selected!.accountId);
      const apiKey =
        this.secretVault.getSecret(`${chosen.selected.provider.toUpperCase()}_API_KEY`) ?? undefined;
      const aiDna = await driver.streamStructuredJson<TripDnaState>({
        accountId: chosen.selected.accountId,
        homeDir: account?.homeDir ?? '',
        model: route.primaryModel,
        userPrompt: `Classify this travel query into Oasis TripDnaState JSON: "${query}". Current state: ${JSON.stringify(currentDna)}`,
        apiKey,
      });
      if (validateTripDna(aiDna).valid) {
        return aiDna;
      }
    } catch {
      // Deterministic offline fallback guarantees zero latency regressions
    }

    return deterministic;
  }
}
