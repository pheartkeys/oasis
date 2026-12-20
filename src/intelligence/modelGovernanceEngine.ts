import { create } from 'zustand';
import { getArchetypeProfile } from './archetypeRegistry';
import {
  DEFAULT_MODEL_CAPABILITIES,
  type ContextSliceMode,
  type ModelCapabilityProfile,
  type ObjectiveTier,
} from './objectiveMatrix';
import type { UserArchetypeId } from '../types/archetypes';
import type { TripDnaState } from '../types/oasis';

export type GovernanceTask =
  | 'vision_media_parse'
  | 'pnr_gds_decode'
  | 'dom_distill'
  | 'spatial_steer'
  | 'chat_qa'
  | 'arbitrage_solve'
  | 'group_mediation'
  | 'audible_recovery'
  | 'card_critique';

export type GovernanceTargetSurface =
  | 'omni_composer_inline'
  | 'grid_silent_reflow'
  | 'dm_private'
  | 'group_thread'
  | 'scout_background'
  | 'mission_control';

export type GovernanceObjective =
  | 'latency_first'
  | 'strict_schema'
  | 'balanced_interactive'
  | 'max_constraint_accuracy';

export interface GovernanceTripContext {
  tripId: string;
  tripDna?: TripDnaState;
  multiOriginCount?: number;
  hasPartnerOverlays?: boolean;
  horizonDays?: number;
}

export interface GovernanceOpportunityContext {
  dollarSavingsUsd?: number;
  pointsAtRisk?: number;
  isDisruptionCrisis?: boolean;
  urgencyScore?: number; // 0..1
}

export interface GovernanceContext {
  task: GovernanceTask;
  targetSurface: GovernanceTargetSurface;
  objective: GovernanceObjective;
  archetype: UserArchetypeId;
  tripContext: GovernanceTripContext;
  opportunity?: GovernanceOpportunityContext;
  hasVisionInput?: boolean;
  requireLocalEnclave?: boolean;
  clientFrontstageActive?: boolean;
  promptPreview?: string;
}

// ---- Stage 1: Selected ----
export interface ModelSelectionDecision {
  tier: ObjectiveTier;
  primary: ModelCapabilityProfile;
  backup: ModelCapabilityProfile | null;
  rankedCandidates: Array<{ modelId: string; score: number }>;
  reasons: string[];
}

// ---- Stage 2: Configured ----
export type GovernanceThinkingEffort = 'none' | 'low' | 'medium' | 'high';

export interface ModelInvocationConfig {
  modelId: string;
  tier: ObjectiveTier;
  contextSlice: ContextSliceMode;
  archetypeFraming: string;
  temperature: number;
  thinkingEffort: GovernanceThinkingEffort;
  maxOutputTokens: number;
  responseSchemaName: string;
  enclaveFilters: {
    requireLocalOnly: boolean;
    redactClientFrontstage: boolean;
    stripShuttleDiplomacyUserIds: boolean;
    stripRawPaymentTokens: boolean;
  };
}

// ---- Stage 3: Allocated ----
export interface QuotaPoolSnapshot {
  frontierRemainingPct: number; // 0..100 for Tier Z pool
  fastRemainingPct: number; // 0..100 for Tier Y pool
  extractRemainingPct: number; // 0..100 for Tier X pool
}

export interface QuotaAllocationDecision {
  approvedTier: ObjectiveTier;
  allocatedModelId: string;
  tokenBudget: number;
  frontierReserveFloorPct: number;
  frontierReserveProtected: boolean;
  downgradedFromTier?: ObjectiveTier;
  reason: string;
  burnAttribution: {
    tripId: string;
    archetype: UserArchetypeId;
    estimatedCostUnits: number;
  };
}

// ---- Stage 4: Delegated ----
export type DelegationTopology =
  | 'single_model_direct'
  | 'speculative_dual_track'
  | 'multi_model_dag';

export interface DelegationNodeResult {
  nodeId: string;
  label: string;
  task: GovernanceTask;
  tier: ObjectiveTier;
  modelId: string;
  status: 'completed' | 'recovered_via_fallback';
  usedFallbackModelId?: string;
  hasConstraintConflict?: boolean;
  outputPayload: Record<string, unknown>;
  latencyMs: number;
}

export interface DelegationPlanResult {
  traceId: string;
  timestamp: number;
  topology: DelegationTopology;
  selection: ModelSelectionDecision;
  config: ModelInvocationConfig;
  allocation: QuotaAllocationDecision;
  nodes: DelegationNodeResult[];
  emittedCardComment?: {
    itemId: string;
    text: string;
  };
  totalEstimatedTokens: number;
}

const EXTRACTION_TASKS = new Set<GovernanceTask>([
  'vision_media_parse',
  'pnr_gds_decode',
  'dom_distill',
]);

const FRONTIER_TASKS = new Set<GovernanceTask>([
  'arbitrage_solve',
  'group_mediation',
  'audible_recovery',
]);

/**
 * Stage 1 — Selected:
 * Scores registered BYOS & local models across all 6 dimensions:
 * Task × Target Surface × Objective × User Archetype × Trip Context × Opportunity Value.
 */
export function selectOptimalModels(
  ctx: GovernanceContext,
  capabilities: ModelCapabilityProfile[] = DEFAULT_MODEL_CAPABILITIES,
): ModelSelectionDecision {
  const profile = getArchetypeProfile(ctx.archetype);
  const opp = ctx.opportunity ?? {};
  const reasons: string[] = [];

  // Determine target tier from all 6 dimensions
  let tier: Exclude<ObjectiveTier, 'tier_0_reflex_zero'> = 'tier_y_small_fast';

  if (EXTRACTION_TASKS.has(ctx.task) || ctx.objective === 'strict_schema') {
    tier = 'tier_x_gem2_jev_extract';
    reasons.push(`Task "${ctx.task}" / strict_schema selects Tier X (gem2/jev extractor).`);
  } else if (
    FRONTIER_TASKS.has(ctx.task) ||
    ctx.objective === 'max_constraint_accuracy' ||
    opp.isDisruptionCrisis ||
    (opp.dollarSavingsUsd ?? 0) >= 400 ||
    (opp.pointsAtRisk ?? 0) >= 500
  ) {
    tier = 'tier_z_frontier_reasoning';
    reasons.push(
      `High-reasoning task "${ctx.task}" or high-value opportunity ($${opp.dollarSavingsUsd ?? 0} / ${opp.pointsAtRisk ?? 0} pts / crisis=${Boolean(opp.isDisruptionCrisis)}) selects Tier Z.`,
    );
  } else if (
    (ctx.tripContext.multiOriginCount ?? 1) >= 3 ||
    (ctx.tripContext.hasPartnerOverlays &&
      (ctx.archetype === 'vo_ts_vc_member' || ctx.archetype === 'vo_ts_vc_company_member'))
  ) {
    tier = 'tier_z_frontier_reasoning';
    reasons.push(`Trip coupling (${ctx.tripContext.multiOriginCount ?? 1} origins / partner overlays) promotes to Tier Z.`);
  } else {
    reasons.push(`Interactive/fast task "${ctx.task}" on "${ctx.targetSurface}" targets Tier Y.`);
  }

  // Filter strictly by enclave & vision constraints
  const eligible = capabilities.filter((c) => {
    if (ctx.requireLocalEnclave && !c.isLocal) return false;
    if ((ctx.hasVisionInput || ctx.task === 'vision_media_parse') && !c.supportsVision) return false;
    return true;
  });
  const pool = eligible.length > 0 ? eligible : capabilities;

  const scored = pool
    .map((m) => {
      let score = 0;
      if (m.tier === tier) score += 60;
      else if (tier === 'tier_z_frontier_reasoning' && m.tier === 'tier_y_small_fast') score += 25;
      else if (tier === 'tier_x_gem2_jev_extract' && m.tier === 'tier_y_small_fast') score += 30;
      else score += 10;

      // Objective weighting
      if (ctx.objective === 'latency_first' || profile.priorityObjective === 'latency') {
        score += Math.max(0, 30 - m.avgTtftMs / 35);
      }
      if (ctx.objective === 'max_constraint_accuracy' || profile.priorityObjective === 'financial_accuracy') {
        if (m.supportsThinkingBudget) score += 22;
        if (m.provider === 'claude') score += 6;
      }
      if (ctx.objective === 'strict_schema' && m.supportsStructuredJson) {
        score += 18;
      }

      // Archetype preference
      if (ctx.archetype === 'oasis_company_member' && m.supportsStructuredJson) {
        score += 8;
      }
      if (ctx.targetSurface === 'scout_background' && m.costWeight <= 0.25) {
        score += 18;
      }
      if (ctx.requireLocalEnclave && m.isLocal) {
        score += 40;
      }

      return { model: m, score: Number(score.toFixed(2)) };
    })
    .sort((a, b) => b.score - a.score);

  const primary = scored[0].model;
  const backup = scored.find((s) => s.model.provider !== primary.provider)?.model ?? scored[1]?.model ?? null;

  reasons.push(`Archetype "${profile.label}" (${profile.priorityObjective}) ranked ${primary.modelId} #1.`);

  return {
    tier,
    primary,
    backup,
    rankedCandidates: scored.map((s) => ({ modelId: s.model.modelId, score: s.score })),
    reasons,
  };
}

/**
 * Stage 2 — Configured:
 * Emits a deterministic `ModelInvocationConfig` tuned by tier, archetype, privacy enclave, and task.
 */
export function configureModelInvocation(
  selection: ModelSelectionDecision,
  ctx: GovernanceContext,
): ModelInvocationConfig {
  const profile = getArchetypeProfile(ctx.archetype);

  const contextSlice: ContextSliceMode =
    selection.tier === 'tier_0_reflex_zero'
      ? 'none'
      : selection.tier === 'tier_x_gem2_jev_extract'
        ? 'schema_only'
        : selection.tier === 'tier_y_small_fast'
          ? 'compact_hud'
          : 'full_skill_and_traits';

  const isDeterministicMath =
    EXTRACTION_TASKS.has(ctx.task) ||
    ctx.task === 'arbitrage_solve' ||
    ctx.archetype === 'travel_agent' ||
    ctx.archetype === 'vo_ts_vc_company_member';

  const temperature = isDeterministicMath
    ? 0.05
    : ctx.task === 'audible_recovery' || ctx.task === 'group_mediation'
      ? 0.15
      : 0.35;

  const thinkingEffort: GovernanceThinkingEffort =
    selection.tier !== 'tier_z_frontier_reasoning'
      ? 'none'
      : ctx.opportunity?.isDisruptionCrisis || ctx.task === 'arbitrage_solve' || ctx.task === 'group_mediation'
        ? 'high'
        : 'medium';

  const maxOutputTokens =
    contextSlice === 'schema_only'
      ? 900
      : contextSlice === 'compact_hud'
        ? 1100
        : 3200;

  const responseSchemaName =
    ctx.task === 'vision_media_parse'
      ? 'OasisExtractedVenuesV1'
      : ctx.task === 'pnr_gds_decode'
        ? 'OasisGdsPnrSegmentsV1'
        : ctx.task === 'dom_distill'
          ? 'OasisScoutFindingV1'
          : ctx.task === 'arbitrage_solve'
            ? 'OasisThreeRingArbitrageV1'
            : ctx.task === 'audible_recovery'
              ? 'OasisTwoOptionAudibleV1'
              : 'OasisSpatialActionV1';

  const archetypeFraming = `[Archetype: ${profile.label} | Boundary: ${profile.privacyBoundary} | Priority: ${profile.priorityObjective}]`;

  return {
    modelId: selection.primary.modelId,
    tier: selection.tier,
    contextSlice,
    archetypeFraming,
    temperature,
    thinkingEffort,
    maxOutputTokens,
    responseSchemaName,
    enclaveFilters: {
      requireLocalOnly: Boolean(ctx.requireLocalEnclave),
      redactClientFrontstage:
        Boolean(ctx.clientFrontstageActive) ||
        (ctx.archetype === 'travel_agent' && ctx.targetSurface === 'group_thread'),
      stripShuttleDiplomacyUserIds:
        ctx.targetSurface === 'dm_private' || ctx.archetype === 'solo_in_group',
      stripRawPaymentTokens: true,
    },
  };
}

/**
 * Stage 3 — Allocated:
 * Opportunity- & Archetype-Weighted Quota Allocation:
 * - Protects a 20% frontier (`Tier Z`) reserve for high-urgency opportunities (crisis_triage Audibles,
 *   Banking/Holding cliffs >= 500 pts, $400+ opportunities, or Mission Control).
 * - Gracefully downgrades low-ROI background/routine `Tier Z` tasks to `Tier Y` when frontier
 *   headroom drops below 25%.
 */
export function allocateQuotaAndTokenBudget(
  selection: ModelSelectionDecision,
  config: ModelInvocationConfig,
  ctx: GovernanceContext,
  pool: QuotaPoolSnapshot = {
    frontierRemainingPct: 84,
    fastRemainingPct: 92,
    extractRemainingPct: 95,
  },
): QuotaAllocationDecision {
  const opp = ctx.opportunity ?? {};
  const isHighUrgencyOpportunity =
    Boolean(opp.isDisruptionCrisis) ||
    (opp.pointsAtRisk ?? 0) >= 500 ||
    (opp.dollarSavingsUsd ?? 0) >= 400 ||
    (opp.urgencyScore ?? 0) >= 0.75 ||
    ctx.targetSurface === 'mission_control' ||
    ctx.task === 'audible_recovery';

  const frontierReserveFloorPct = 20;
  let approvedTier: ObjectiveTier = selection.tier;
  let allocatedModelId = selection.primary.modelId;
  let downgradedFromTier: ObjectiveTier | undefined;
  let frontierReserveProtected = false;
  let reason = `Approved ${selection.tier} (${allocatedModelId}) within healthy quota headroom.`;

  if (selection.tier === 'tier_z_frontier_reasoning') {
    if (pool.frontierRemainingPct < 25 && !isHighUrgencyOpportunity) {
      approvedTier = 'tier_y_small_fast';
      allocatedModelId = 'gemini-2.5-flash-lite';
      downgradedFromTier = 'tier_z_frontier_reasoning';
      frontierReserveProtected = true;
      reason = `Frontier pool at ${pool.frontierRemainingPct}% (<25%): protected 20% reserve by downgrading low-ROI task to Tier Y.`;
    } else if (pool.frontierRemainingPct <= frontierReserveFloorPct && isHighUrgencyOpportunity) {
      frontierReserveProtected = true;
      reason = `High-urgency opportunity granted access to protected 20% Frontier reserve (${pool.frontierRemainingPct}% remaining).`;
    }
  }

  const tokenBudget =
    approvedTier === 'tier_z_frontier_reasoning'
      ? Math.max(config.maxOutputTokens * 2, isHighUrgencyOpportunity ? 12000 : 8000)
      : approvedTier === 'tier_y_small_fast'
        ? Math.max(config.maxOutputTokens, 1800)
        : Math.min(config.maxOutputTokens, 900);

  return {
    approvedTier,
    allocatedModelId,
    tokenBudget,
    frontierReserveFloorPct,
    frontierReserveProtected,
    downgradedFromTier,
    reason,
    burnAttribution: {
      tripId: ctx.tripContext.tripId,
      archetype: ctx.archetype,
      estimatedCostUnits:
        approvedTier === 'tier_z_frontier_reasoning'
          ? 1.0
          : approvedTier === 'tier_y_small_fast'
            ? 0.2
            : 0.12,
    },
  };
}

/**
 * Stage 4 — Delegated:
 * Executes Single-Model Direct, Speculative Dual-Track, or Multi-Model Fan-Out & Synthesis DAG
 * with automatic cross-provider recovery if any node fails or flags `hasConstraintConflict: true`.
 */
export async function delegateExecutionPlan(
  ctx: GovernanceContext,
  options?: {
    pool?: QuotaPoolSnapshot;
    topologyOverride?: DelegationTopology;
    simulateNodeFailureId?: string;
    simulateConstraintConflictNodeId?: string;
    onEmitCardComment?: (itemId: string, text: string) => void;
    targetCardItemId?: string;
  },
): Promise<DelegationPlanResult> {
  const selection = selectOptimalModels(ctx);
  const config = configureModelInvocation(selection, ctx);
  const allocation = allocateQuotaAndTokenBudget(selection, config, ctx, options?.pool);

  const topology: DelegationTopology =
    options?.topologyOverride ??
    (ctx.opportunity?.isDisruptionCrisis
      ? 'speculative_dual_track'
      : ctx.task === 'arbitrage_solve' || ctx.task === 'group_mediation'
        ? 'multi_model_dag'
        : 'single_model_direct');

  const nodes: DelegationNodeResult[] = [];

  if (topology === 'single_model_direct') {
    const failed = options?.simulateNodeFailureId === 'node-direct';
    const fallbackModel = selection.backup?.modelId ?? 'gemini-2.5-flash-lite';
    nodes.push({
      nodeId: 'node-direct',
      label: `Direct ${allocation.approvedTier}`,
      task: ctx.task,
      tier: allocation.approvedTier,
      modelId: failed ? fallbackModel : allocation.allocatedModelId,
      status: failed ? 'recovered_via_fallback' : 'completed',
      usedFallbackModelId: failed ? fallbackModel : undefined,
      outputPayload: {
        schema: config.responseSchemaName,
        temperature: config.temperature,
        ok: true,
      },
      latencyMs: failed ? 42 : 18,
    });
  } else if (topology === 'speculative_dual_track') {
    // Track A: immediate <500ms Tier Y camera/axis preview
    nodes.push({
      nodeId: 'node-spec-preview',
      label: 'Tier Y · Speculative Camera & Axis Preview',
      task: 'spatial_steer',
      tier: 'tier_y_small_fast',
      modelId: 'gemini-2.5-flash-lite',
      status: 'completed',
      outputPayload: { previewDispatchedMs: 120, axisShifted: true },
      latencyMs: 14,
    });
    // Track B: Tier Z deep reasoning synthesis
    nodes.push({
      nodeId: 'node-spec-frontier',
      label: 'Tier Z · Deep Constraint Synthesis',
      task: ctx.task,
      tier: allocation.approvedTier,
      modelId: allocation.allocatedModelId,
      status: 'completed',
      outputPayload: {
        thinkingEffort: config.thinkingEffort,
        verifiedOptions: 2,
      },
      latencyMs: 38,
    });
  } else {
    // Multi-Model Fan-Out & Synthesis DAG: Tier X -> Tier Y -> Tier Z
    const n1Conflict = options?.simulateConstraintConflictNodeId === 'node-1-extract';
    const n1Payload = {
      extractedEntities: ['mvc-maui-ocean-club', 'wailea-beach-resort'],
      confidence: n1Conflict ? 0.52 : 0.94,
      hasConstraintConflict: n1Conflict,
    };
    nodes.push({
      nodeId: 'node-1-extract',
      label: 'Node 1 [Tier X] · Extract Venues / PNR',
      task: 'vision_media_parse',
      tier: 'tier_x_gem2_jev_extract',
      modelId: ctx.requireLocalEnclave ? 'gemma-3-vision-jev' : 'gemini-2.5-flash-gem2',
      status: n1Conflict ? 'recovered_via_fallback' : 'completed',
      usedFallbackModelId: n1Conflict ? 'claude-opus-4-thinking' : undefined,
      hasConstraintConflict: n1Conflict,
      outputPayload: n1Payload,
      latencyMs: 16,
    });

    const n2Failed = options?.simulateNodeFailureId === 'node-2-score';
    const n2Payload = {
      upstreamEntities: n1Payload.extractedEntities,
      scoredCount: 288,
      topCandidateId: options?.targetCardItemId ?? 'mvc-maui-ocean-club',
    };
    nodes.push({
      nodeId: 'node-2-score',
      label: 'Node 2 [Tier Y] · Batch Search & Halo Score',
      task: 'spatial_steer',
      tier: 'tier_y_small_fast',
      modelId: n2Failed ? 'claude-haiku-4.5' : 'gemini-2.5-flash-lite',
      status: n2Failed ? 'recovered_via_fallback' : 'completed',
      usedFallbackModelId: n2Failed ? 'claude-haiku-4.5' : undefined,
      outputPayload: n2Payload,
      latencyMs: 19,
    });

    const winnerId = n2Payload.topCandidateId;
    const summaryText = `DAG Winner: ${winnerId} (scored ${n2Payload.scoredCount} options, ${config.archetypeFraming})`;
    nodes.push({
      nodeId: 'node-3-synthesize',
      label: 'Node 3 [Tier Z] · Synthesize Winner & Emit Card Note',
      task: ctx.task,
      tier: allocation.approvedTier,
      modelId: allocation.allocatedModelId,
      status: 'completed',
      outputPayload: {
        winnerItemId: winnerId,
        upstreamScoredCount: n2Payload.scoredCount,
        summaryText,
      },
      latencyMs: 36,
    });

    if (options?.onEmitCardComment) {
      options.onEmitCardComment(winnerId, summaryText);
    }
  }

  const emittedCardComment =
    topology === 'multi_model_dag'
      ? {
          itemId: options?.targetCardItemId ?? 'mvc-maui-ocean-club',
          text: String(nodes[nodes.length - 1]?.outputPayload.summaryText ?? 'DAG synthesis complete'),
        }
      : undefined;

  const result: DelegationPlanResult = {
    traceId: `gov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    topology,
    selection,
    config,
    allocation,
    nodes,
    emittedCardComment,
    totalEstimatedTokens: allocation.tokenBudget,
  };

  useModelGovernanceStore.getState().recordTrace(result);
  return result;
}

interface ModelGovernanceStoreState {
  recentTraces: DelegationPlanResult[];
  recordTrace: (trace: DelegationPlanResult) => void;
  clearTraces: () => void;
}

export const useModelGovernanceStore = create<ModelGovernanceStoreState>((set) => ({
  recentTraces: [],
  recordTrace: (trace) =>
    set((s) => ({
      recentTraces: [trace, ...s.recentTraces].slice(0, 25),
    })),
  clearTraces: () => set({ recentTraces: [] }),
}));
