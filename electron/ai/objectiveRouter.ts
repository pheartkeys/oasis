import {
  classifyObjectiveToTier,
  DEFAULT_MODEL_CAPABILITIES,
  evaluateConfidenceCascade,
  type ModelCapabilityProfile,
  type ObjectiveClassificationInput,
  type ObjectiveClassificationResult,
  type ObjectiveTier,
  type StructuredTurnSignal,
} from '../../src/intelligence/objectiveMatrix';
import {
  getMinHeadroomPct,
  isAccountUsable,
  selectPooledAccount,
  type PooledAccountCandidate,
  type PoolStrategy,
} from './accountPool';

export interface ObjectiveRouteDecision {
  classification: ObjectiveClassificationResult;
  selectedModel: ModelCapabilityProfile | null;
  selectedAccount: PooledAccountCandidate | null;
  usedFailover: boolean;
  localDeterministicFallback: boolean;
  reason: string;
  speculativePreviewModel?: ModelCapabilityProfile | null;
  routingLatencyMs: number;
}

/**
 * Rolling EMA updater for observed model TTFT so fast responsive models naturally win ties.
 */
export function recordModelTtftEma(
  profile: ModelCapabilityProfile,
  observedTtftMs: number,
  alpha = 0.25,
): ModelCapabilityProfile {
  const clamped = Math.max(20, Math.min(15000, observedTtftMs));
  return {
    ...profile,
    avgTtftMs: Math.round(profile.avgTtftMs * (1 - alpha) + clamped * alpha),
  };
}

function tierFallbackOrder(tier: Exclude<ObjectiveTier, 'tier_0_reflex_zero'>): Array<
  Exclude<ObjectiveTier, 'tier_0_reflex_zero'>
> {
  if (tier === 'tier_x_gem2_jev_extract') {
    return ['tier_x_gem2_jev_extract', 'tier_y_small_fast', 'tier_z_frontier_reasoning'];
  }
  if (tier === 'tier_y_small_fast') {
    return ['tier_y_small_fast', 'tier_x_gem2_jev_extract', 'tier_z_frontier_reasoning'];
  }
  return ['tier_z_frontier_reasoning', 'tier_y_small_fast'];
}

/**
 * Dynamic Capability x Quota Matcher (< 2ms):
 * Selects the optimal model & BYOS pooled account for any Oasis objective while strictly
 * enforcing `requireLocalEnclave`, vision/JSON capabilities, and `accountPool.ts` 15%/5% reserve floors.
 */
export function routeObjectiveToModel(params: {
  input: ObjectiveClassificationInput;
  candidates: PooledAccountCandidate[];
  poolStrategy: PoolStrategy;
  capabilityProfiles?: ModelCapabilityProfile[];
  overrideTier?: ObjectiveTier;
}): ObjectiveRouteDecision {
  const t0 = performance.now();
  const baseClassification = classifyObjectiveToTier(params.input);
  const classification: ObjectiveClassificationResult = params.overrideTier
    ? {
        ...baseClassification,
        assignedTier: params.overrideTier,
        contextSlice:
          params.overrideTier === 'tier_z_frontier_reasoning'
            ? 'full_skill_and_traits'
            : params.overrideTier === 'tier_x_gem2_jev_extract'
              ? 'schema_only'
              : params.overrideTier === 'tier_y_small_fast'
                ? 'compact_hud'
                : 'none',
        maxContextTokens:
          params.overrideTier === 'tier_z_frontier_reasoning'
            ? 16000
            : params.overrideTier === 'tier_y_small_fast'
              ? 1200
              : params.overrideTier === 'tier_x_gem2_jev_extract'
                ? 600
                : 0,
      }
    : baseClassification;

  // Tier 0 executes locally at 0 tokens with zero model dispatch
  if (classification.assignedTier === 'tier_0_reflex_zero') {
    return {
      classification,
      selectedModel: null,
      selectedAccount: null,
      usedFailover: false,
      localDeterministicFallback: true,
      reason: `Tier 0 (${classification.objective}) handled deterministically at 0 LLM tokens`,
      routingLatencyMs: Number((performance.now() - t0).toFixed(3)),
    };
  }

  const profiles = params.capabilityProfiles ?? DEFAULT_MODEL_CAPABILITIES;
  const { hasVisionInput, requiresStructuredJson, requireLocalEnclave } = params.input;

  const matchesConstraints = (p: ModelCapabilityProfile): boolean => {
    if (requireLocalEnclave && !p.isLocal) return false;
    if (hasVisionInput && !p.supportsVision) return false;
    if (requiresStructuredJson && !p.supportsStructuredJson) return false;
    return true;
  };

  const searchTiers = tierFallbackOrder(classification.assignedTier);
  let chosenModel: ModelCapabilityProfile | null = null;
  let chosenAccount: PooledAccountCandidate | null = null;
  let usedFailover = false;
  let reason = '';

  for (let tierIdx = 0; tierIdx < searchTiers.length; tierIdx += 1) {
    const targetTier = searchTiers[tierIdx];
    const eligibleProfiles = profiles
      .filter((p) => p.tier === targetTier && matchesConstraints(p))
      .sort((a, b) => {
        // Score by TTFT + usable headroom across linked accounts
        const aHeadroom = Math.max(
          0,
          ...params.candidates
            .filter((c) => c.provider === a.provider && isAccountUsable(c))
            .map(getMinHeadroomPct),
        );
        const bHeadroom = Math.max(
          0,
          ...params.candidates
            .filter((c) => c.provider === b.provider && isAccountUsable(c))
            .map(getMinHeadroomPct),
        );
        const aScore = aHeadroom * 1.4 - a.avgTtftMs * 0.08 - a.costWeight * 10;
        const bScore = bHeadroom * 1.4 - b.avgTtftMs * 0.08 - b.costWeight * 10;
        return bScore - aScore;
      });

    for (let i = 0; i < eligibleProfiles.length; i += 1) {
      const prof = eligibleProfiles[i];
      const poolRes = selectPooledAccount({
        primaryProvider: prof.provider,
        strategy: params.poolStrategy,
        allCandidates: params.candidates,
        backupModels: [],
      });
      if (poolRes.selected) {
        chosenModel = prof;
        chosenAccount = { ...poolRes.selected, model: prof.modelId };
        usedFailover = tierIdx > 0 || i > 0;
        reason = usedFailover
          ? `Failover selected ${prof.modelId} (${prof.provider}/${poolRes.selected.accountId}) — ${poolRes.reason}`
          : `Matched ${prof.modelId} (${prof.provider}/${poolRes.selected.accountId}) for ${classification.assignedTier}`;
        break;
      }
    }
    if (chosenModel) break;
  }

  // Optional speculative Tier Y preview model when crisis_triage fires Tier Z
  let speculativePreviewModel: ModelCapabilityProfile | null = null;
  if (classification.fireSpeculativeTierYPreview) {
    speculativePreviewModel =
      profiles.find(
        (p) =>
          p.tier === 'tier_y_small_fast' &&
          matchesConstraints(p) &&
          params.candidates.some((c) => c.provider === p.provider && isAccountUsable(c)),
      ) ?? null;
  }

  if (!chosenModel) {
    return {
      classification,
      selectedModel: null,
      selectedAccount: null,
      usedFailover: false,
      localDeterministicFallback: true,
      reason: requireLocalEnclave
        ? 'No usable local-enclave model met constraints; using deterministic local fallback'
        : 'All eligible BYOS provider accounts below 15%/5% reserve floor; using deterministic fallback',
      speculativePreviewModel,
      routingLatencyMs: Number((performance.now() - t0).toFixed(3)),
    };
  }

  return {
    classification,
    selectedModel: chosenModel,
    selectedAccount: chosenAccount,
    usedFailover,
    localDeterministicFallback: false,
    reason,
    speculativePreviewModel,
    routingLatencyMs: Number((performance.now() - t0).toFixed(3)),
  };
}

/**
 * Confidence-cascade helper: re-routes a turn to Tier Z if a Tier X or Tier Y
 * structured response signals a constraint conflict or low confidence.
 */
export function escalateRouteIfNeeded(params: {
  previousDecision: ObjectiveRouteDecision;
  signal: StructuredTurnSignal;
  input: ObjectiveClassificationInput;
  candidates: PooledAccountCandidate[];
  poolStrategy: PoolStrategy;
  capabilityProfiles?: ModelCapabilityProfile[];
}): { escalated: boolean; escalatedReason?: string; decision: ObjectiveRouteDecision } {
  const cascade = evaluateConfidenceCascade(
    params.previousDecision.classification.assignedTier,
    params.signal,
  );
  if (!cascade.shouldEscalate) {
    return { escalated: false, decision: params.previousDecision };
  }
  const escalatedDecision = routeObjectiveToModel({
    input: params.input,
    candidates: params.candidates,
    poolStrategy: params.poolStrategy,
    capabilityProfiles: params.capabilityProfiles,
    overrideTier: cascade.nextTier,
  });
  return {
    escalated: true,
    escalatedReason: cascade.escalatedReason,
    decision: {
      ...escalatedDecision,
      reason: `Escalated (${cascade.escalatedReason}) -> ${escalatedDecision.reason}`,
    },
  };
}
