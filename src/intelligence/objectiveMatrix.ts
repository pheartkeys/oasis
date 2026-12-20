import type { TripDnaState, VelocityMode } from '../types/oasis';

export type ProviderId = 'claude' | 'codex' | 'antigravity' | 'grok' | 'local_http';

export type ObjectiveTier =
  | 'tier_0_reflex_zero'
  | 'tier_x_gem2_jev_extract'
  | 'tier_y_small_fast'
  | 'tier_z_frontier_reasoning';

export type ObjectiveKind =
  // Tier 0 (0 LLM tokens)
  | 'reflex_voice'
  | 'axis_swap'
  | 'salience_compile'
  // Tier X (gem2 / jev multimodal & structured extraction)
  | 'vision_ocr'
  | 'social_url_ingest'
  | 'dom_json_distill'
  | 'ics_saved_places'
  | 'gds_pnr_extract'
  // Tier Y (small-fast low-TTFT intent & expansion)
  | 'command_pill_intent'
  | 'location_search_expand'
  | 'trip_dna_classify'
  | 'policy_refine'
  | 'short_oasis_reply'
  // Tier Z (frontier reasoning & combinatorial planning)
  | 'mvc_split_stay_arbitrage'
  | 'group_pareto_mediation'
  | 'disruption_audible'
  | 'advisor_supervised_autopilot'
  | 'multi_constraint_plan';

export type ContextSliceMode =
  | 'none'
  | 'schema_only'
  | 'compact_hud'
  | 'full_skill_and_traits';

export type ThinkingEffort = 'none' | 'medium' | 'high';

export interface ModelCapabilityProfile {
  modelId: string;
  provider: ProviderId;
  displayName: string;
  tier: Exclude<ObjectiveTier, 'tier_0_reflex_zero'>;
  supportsVision: boolean;
  supportsStructuredJson: boolean;
  supportsThinkingBudget: boolean;
  isLocal: boolean;
  avgTtftMs: number;
  costWeight: number; // relative cost unit
}

export const DEFAULT_MODEL_CAPABILITIES: ModelCapabilityProfile[] = [
  // Tier X: gem2 / jev multimodal & structured JSON extractors
  {
    modelId: 'gemini-2.5-flash-gem2',
    provider: 'antigravity',
    displayName: 'Gemini Flash (gem2 Extract)',
    tier: 'tier_x_gem2_jev_extract',
    supportsVision: true,
    supportsStructuredJson: true,
    supportsThinkingBudget: false,
    isLocal: false,
    avgTtftMs: 260,
    costWeight: 0.22,
  },
  {
    modelId: 'gemma-3-vision-jev',
    provider: 'local_http',
    displayName: 'Local Gemma / JEV Vision-JSON',
    tier: 'tier_x_gem2_jev_extract',
    supportsVision: true,
    supportsStructuredJson: true,
    supportsThinkingBudget: false,
    isLocal: true,
    avgTtftMs: 190,
    costWeight: 0.04,
  },
  // Tier Y: small-fast low-TTFT intent, expansion & HUD replies
  {
    modelId: 'gemini-2.5-flash-lite',
    provider: 'antigravity',
    displayName: 'Gemini Flash-Lite',
    tier: 'tier_y_small_fast',
    supportsVision: true,
    supportsStructuredJson: true,
    supportsThinkingBudget: false,
    isLocal: false,
    avgTtftMs: 175,
    costWeight: 0.14,
  },
  {
    modelId: 'claude-haiku-4.5',
    provider: 'claude',
    displayName: 'Claude Haiku 4.5',
    tier: 'tier_y_small_fast',
    supportsVision: true,
    supportsStructuredJson: true,
    supportsThinkingBudget: false,
    isLocal: false,
    avgTtftMs: 220,
    costWeight: 0.25,
  },
  {
    modelId: 'gpt-5-mini',
    provider: 'codex',
    displayName: 'Codex / GPT-5 Mini',
    tier: 'tier_y_small_fast',
    supportsVision: true,
    supportsStructuredJson: true,
    supportsThinkingBudget: false,
    isLocal: false,
    avgTtftMs: 240,
    costWeight: 0.24,
  },
  {
    modelId: 'grok-3-fast',
    provider: 'grok',
    displayName: 'Grok 3 Fast',
    tier: 'tier_y_small_fast',
    supportsVision: false,
    supportsStructuredJson: true,
    supportsThinkingBudget: false,
    isLocal: false,
    avgTtftMs: 230,
    costWeight: 0.24,
  },
  {
    modelId: 'llama3.2-local-fast',
    provider: 'local_http',
    displayName: 'Local Ollama Fast',
    tier: 'tier_y_small_fast',
    supportsVision: false,
    supportsStructuredJson: true,
    supportsThinkingBudget: false,
    isLocal: true,
    avgTtftMs: 160,
    costWeight: 0.03,
  },
  // Tier Z: frontier reasoning & combinatorial planning
  {
    modelId: 'claude-opus-4-thinking',
    provider: 'claude',
    displayName: 'Claude Opus / Sonnet Thinking',
    tier: 'tier_z_frontier_reasoning',
    supportsVision: true,
    supportsStructuredJson: true,
    supportsThinkingBudget: true,
    isLocal: false,
    avgTtftMs: 780,
    costWeight: 1.0,
  },
  {
    modelId: 'gemini-2.5-pro-thinking',
    provider: 'antigravity',
    displayName: 'Gemini Pro Thinking',
    tier: 'tier_z_frontier_reasoning',
    supportsVision: true,
    supportsStructuredJson: true,
    supportsThinkingBudget: true,
    isLocal: false,
    avgTtftMs: 690,
    costWeight: 0.85,
  },
  {
    modelId: 'gpt-5-codex-reasoning',
    provider: 'codex',
    displayName: 'GPT-5 / o-Series Reasoning',
    tier: 'tier_z_frontier_reasoning',
    supportsVision: true,
    supportsStructuredJson: true,
    supportsThinkingBudget: true,
    isLocal: false,
    avgTtftMs: 740,
    costWeight: 0.92,
  },
  {
    modelId: 'grok-3-reasoning',
    provider: 'grok',
    displayName: 'Grok 3 Reasoning',
    tier: 'tier_z_frontier_reasoning',
    supportsVision: false,
    supportsStructuredJson: true,
    supportsThinkingBudget: true,
    isLocal: false,
    avgTtftMs: 720,
    costWeight: 0.88,
  },
];

export const OBJECTIVE_BASE_TIER: Record<ObjectiveKind, ObjectiveTier> = {
  reflex_voice: 'tier_0_reflex_zero',
  axis_swap: 'tier_0_reflex_zero',
  salience_compile: 'tier_0_reflex_zero',

  vision_ocr: 'tier_x_gem2_jev_extract',
  social_url_ingest: 'tier_x_gem2_jev_extract',
  dom_json_distill: 'tier_x_gem2_jev_extract',
  ics_saved_places: 'tier_x_gem2_jev_extract',
  gds_pnr_extract: 'tier_x_gem2_jev_extract',

  command_pill_intent: 'tier_y_small_fast',
  location_search_expand: 'tier_y_small_fast',
  trip_dna_classify: 'tier_y_small_fast',
  policy_refine: 'tier_y_small_fast',
  short_oasis_reply: 'tier_y_small_fast',

  mvc_split_stay_arbitrage: 'tier_z_frontier_reasoning',
  group_pareto_mediation: 'tier_z_frontier_reasoning',
  disruption_audible: 'tier_z_frontier_reasoning',
  advisor_supervised_autopilot: 'tier_z_frontier_reasoning',
  multi_constraint_plan: 'tier_z_frontier_reasoning',
};

export interface ObjectiveClassificationInput {
  objective: ObjectiveKind;
  tripDna?: TripDnaState;
  velocityMode?: VelocityMode;
  multiOriginCount?: number;
  collidedSegmentCount?: number;
  hasVisionInput?: boolean;
  requiresStructuredJson?: boolean;
  requireLocalEnclave?: boolean;
}

export interface ObjectiveClassificationResult {
  objective: ObjectiveKind;
  baseTier: ObjectiveTier;
  assignedTier: ObjectiveTier;
  complexityScore: number;
  promotedToFrontier: boolean;
  promotionReason?: string;
  contextSlice: ContextSliceMode;
  maxContextTokens: number;
  thinkingEffort: ThinkingEffort;
  fireSpeculativeTierYPreview: boolean;
  latencyMs: number;
}

export const COMPLEXITY_PROMOTION_THRESHOLD = 4.5;

/**
 * Deterministic combinatorial constraint coupling score (< 0.1ms).
 * Scores >= 4.5 automatically promote Tier Y requests to Tier Z frontier reasoning.
 */
export function computeCombinatorialComplexityScore(input: ObjectiveClassificationInput): number {
  const traitCount = input.tripDna?.activeTraits.length ?? 0;
  const overlayCount = input.tripDna?.partnerOverlays?.length ?? 0;
  const origins = Math.max(0, (input.multiOriginCount ?? 1) - 1);
  const collisions = Math.max(0, input.collidedSegmentCount ?? 0);
  const velocity = input.velocityMode ?? input.tripDna?.velocityMode ?? 'express';

  let score =
    traitCount * 1.15 +
    overlayCount * 1.45 +
    origins * 1.2 +
    collisions * 1.65;

  if (velocity === 'crisis_triage') score += 1.5;
  if (input.objective === 'multi_constraint_plan') score += 2.0;

  return Number(score.toFixed(2));
}

/**
 * Zero-LLM < 2ms dynamic objective classifier mapping travel tasks to Tier 0 / X / Y / Z
 * with automatic combinatorial complexity promotion and context-slice budgeting.
 */
export function classifyObjectiveToTier(
  input: ObjectiveClassificationInput,
): ObjectiveClassificationResult {
  const t0 = performance.now();
  const baseTier = OBJECTIVE_BASE_TIER[input.objective];
  const complexityScore = computeCombinatorialComplexityScore(input);
  const velocity = input.velocityMode ?? input.tripDna?.velocityMode ?? 'express';

  let assignedTier: ObjectiveTier = baseTier;
  let promotedToFrontier = false;
  let promotionReason: string | undefined;

  if (
    baseTier === 'tier_y_small_fast' &&
    complexityScore >= COMPLEXITY_PROMOTION_THRESHOLD
  ) {
    assignedTier = 'tier_z_frontier_reasoning';
    promotedToFrontier = true;
    promotionReason = `Combinatorial constraint coupling ${complexityScore.toFixed(1)} >= ${COMPLEXITY_PROMOTION_THRESHOLD}`;
  }

  let contextSlice: ContextSliceMode = 'none';
  let maxContextTokens = 0;
  let thinkingEffort: ThinkingEffort = 'none';

  if (assignedTier === 'tier_x_gem2_jev_extract') {
    contextSlice = 'schema_only';
    maxContextTokens = 600;
  } else if (assignedTier === 'tier_y_small_fast') {
    contextSlice = 'compact_hud';
    maxContextTokens = 1200;
  } else if (assignedTier === 'tier_z_frontier_reasoning') {
    contextSlice = 'full_skill_and_traits';
    maxContextTokens = 16000;
    thinkingEffort = complexityScore >= 6.5 || velocity === 'crisis_triage' ? 'high' : 'medium';
  }

  return {
    objective: input.objective,
    baseTier,
    assignedTier,
    complexityScore,
    promotedToFrontier,
    promotionReason,
    contextSlice,
    maxContextTokens,
    thinkingEffort,
    fireSpeculativeTierYPreview:
      assignedTier === 'tier_z_frontier_reasoning' && velocity === 'crisis_triage',
    latencyMs: Number((performance.now() - t0).toFixed(3)),
  };
}

export interface StructuredTurnSignal {
  confidence?: number;
  hasConstraintConflict?: boolean;
}

export interface ConfidenceCascadeDecision {
  shouldEscalate: boolean;
  nextTier: ObjectiveTier;
  escalatedReason?: string;
}

/**
 * Self-escalation guard: if a Tier X or Tier Y structured turn reports
 * `hasConstraintConflict: true` or `confidence < 0.65`, automatically promote to Tier Z.
 */
export function evaluateConfidenceCascade(
  currentTier: ObjectiveTier,
  signal: StructuredTurnSignal,
): ConfidenceCascadeDecision {
  if (currentTier === 'tier_z_frontier_reasoning' || currentTier === 'tier_0_reflex_zero') {
    return { shouldEscalate: false, nextTier: currentTier };
  }
  if (signal.hasConstraintConflict === true) {
    return {
      shouldEscalate: true,
      nextTier: 'tier_z_frontier_reasoning',
      escalatedReason: 'hasConstraintConflict=true reported by structured turn',
    };
  }
  if (typeof signal.confidence === 'number' && signal.confidence < 0.65) {
    return {
      shouldEscalate: true,
      nextTier: 'tier_z_frontier_reasoning',
      escalatedReason: `confidence ${signal.confidence.toFixed(2)} < 0.65 threshold`,
    };
  }
  return { shouldEscalate: false, nextTier: currentTier };
}

/**
 * Builds the exact context slice string so Tier X never carries chat history,
 * Tier Y stays <= 1,200 tokens, and Tier Z gets full skill & trait depth.
 */
export function buildContextSlice(params: {
  mode: ContextSliceMode;
  schemaPrompt?: string;
  hudSummary?: string;
  chatHistory?: string;
  fullSkillBundle?: string;
}): { text: string; tokenEstimate: number; omittedChatHistory: boolean } {
  const { mode, schemaPrompt = '', hudSummary = '', chatHistory = '', fullSkillBundle = '' } = params;

  if (mode === 'none') {
    return { text: '', tokenEstimate: 0, omittedChatHistory: true };
  }

  if (mode === 'schema_only') {
    const trimmed = schemaPrompt.slice(0, 2400);
    return {
      text: trimmed,
      tokenEstimate: Math.ceil(trimmed.length / 4),
      omittedChatHistory: true,
    };
  }

  if (mode === 'compact_hud') {
    // Strictly <= 1,200 tokens (~4,800 chars)
    const combined = [hudSummary, schemaPrompt].filter(Boolean).join('\n\n');
    const capped = combined.slice(0, 4800);
    return {
      text: capped,
      tokenEstimate: Math.min(1200, Math.ceil(capped.length / 4)),
      omittedChatHistory: true,
    };
  }

  const full = [fullSkillBundle, hudSummary, chatHistory].filter(Boolean).join('\n\n');
  return {
    text: full,
    tokenEstimate: Math.ceil(full.length / 4),
    omittedChatHistory: false,
  };
}

export const TIER_DISPLAY_META: Record<
  ObjectiveTier,
  { badge: string; title: string; sliceLabel: string; colorClass: string }
> = {
  tier_0_reflex_zero: {
    badge: 'Tier 0',
    title: 'Reflex Zero (0 Tokens)',
    sliceLabel: 'none (0 tok)',
    colorClass: 'bg-zinc-500/25 text-zinc-200 border-zinc-400/35',
  },
  tier_x_gem2_jev_extract: {
    badge: 'Tier X',
    title: 'gem2 / jev Multimodal Extract',
    sliceLabel: 'schema_only',
    colorClass: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  },
  tier_y_small_fast: {
    badge: 'Tier Y',
    title: 'Small-Fast Low-TTFT',
    sliceLabel: 'compact_hud (<=1.2k)',
    colorClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  },
  tier_z_frontier_reasoning: {
    badge: 'Tier Z',
    title: 'Frontier Combinatorial Reasoning',
    sliceLabel: 'full_skill_and_traits',
    colorClass: 'bg-amber-500/20 text-amber-200 border-amber-400/45',
  },
};
