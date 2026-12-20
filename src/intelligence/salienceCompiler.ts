import { ABOUND_TIER_RULES } from '../services/splitStayArbitrage';
import type {
  AboundTier,
  LoyaltyWalletState,
  ParsedSearchIntent,
  TravelItem,
  TripConstitution,
  TripDnaState,
  TripDockSegment,
  ViewMode,
} from '../types/oasis';

/**
 * Contiguous Uint32Array capability bitmask flags for O(1) bitwise Tier 1 feasibility pruning.
 */
export const CapabilityBit = {
  NONE: 0,
  STEP_FREE: 1 << 0,
  CABIN_PET_OK: 1 << 1,
  FAST_WIFI: 1 << 2,
  REFUNDABLE: 1 << 3,
  MVC_RING_1: 1 << 4,
  BONVOY_RING_2: 1 << 5,
  OPEN_RING_3: 1 << 6,
  OCCUPANCY_4PLUS: 1 << 7,
  DIRECT_ROUTE: 1 << 8,
  CURATED_PREFERRED: 1 << 9,
} as const;

export type SalienceDimensionKey =
  | 'effectiveCost'
  | 'rating'
  | 'durationHours'
  | 'avgTempF'
  | 'distanceToCenterMi'
  | 'perkValue'
  | 'pointEfficiency'
  | 'wifiMbps'
  | 'refundability'
  | 'groupConsensus';

export type PortfolioRole = 'core_fit' | 'pareto_contrast' | 'opportunity_probe';

export type MicroWidgetId =
  | 'AttributionSteeringBar'
  | 'ScrubbablePhotoStrip'
  | 'DateFlexSparkline'
  | 'MiniNeighborhoodMap'
  | 'DualValuationLedger'
  | 'MvcSplitStayPill'
  | 'TraitPhysicsRow'
  | 'MultiOriginSpreadBadge'
  | 'VillaBedroomEquityBadge'
  | 'InlineMicroPoll'
  | 'LiveCountdownEtaRow'
  | 'ScannableQrPassWidget'
  | 'LocalLanguageTaxiCard'
  | 'MultilingualAllergyCard'
  | 'MvcVillaUtilityNote';

export interface AttributionChip {
  key: string;
  label: string;
  dimension: SalienceDimensionKey;
  weightShare: number; // signed contribution share (-1..1, typically positive for top-3)
}

export type RunwayMode =
  | 'long_horizon_scarcity'
  | 'mid_horizon_cliff'
  | 'short_horizon'
  | 'crisis_triage';

export interface SaliencePolicyVector {
  version: number;
  compiledAt: number;
  runwayMode: RunwayMode;
  requiredBitmask: number;
  numericCeilings: {
    maxEffectiveCost?: number;
    maxPrice?: number;
    minGuests?: number;
    minWifiMbps?: number;
    vetoedItemIds: string[];
  };
  runwayWeights: {
    temporalRunwayDays: number;
    bankingCliffDays: number | null;
    cashCommittedRatio: number; // 0..1+
    staminaCommittedRatio: number; // 0..1+
    scarcityAnchorBoost: number;
    cliffUrgencyBoost: number;
    refundabilityBoost: number;
    proximityBoost: number;
    effectiveCostBoost: number;
    fifoPointsBoost: number;
  };
  interactionWeights: {
    hardEvent_x_connectionFragility: number;
    expiringFifoPoints_x_weekendCashSpike: number;
    groupDivergence_x_leastMisery: number;
    bleisureWork_x_quietWifi: number;
  };
  featureWeights: Record<SalienceDimensionKey, number>;
  portfolioQuotas: {
    coreFitRatio: number;
    paretoContrastRatio: number;
    opportunityProbeRatio: number;
  };
  widgetSalience: Record<MicroWidgetId, number>;
  emaTendencies: Record<SalienceDimensionKey, number>;
  userWeightNudges: Record<SalienceDimensionKey, number>;
}

export interface PrivateConstraintInput {
  userId?: string; // MUST BE STRIPPED by enclave sanitizer
  maxPerNightUsd?: number;
  maxTotalBudgetUsd?: number;
  restWindowNote?: string;
  medicalOrClinicalNote?: string; // MUST BE STRIPPED
}

export interface SalienceCompileInput {
  tripDna: TripDnaState;
  constitution: TripConstitution;
  viewMode?: ViewMode;
  parsedIntent?: ParsedSearchIntent | null;
  loyaltyWallet?: LoyaltyWalletState | null;
  tripDock?: TripDockSegment[];
  effectiveCostMode?: boolean;
  /** Days until departure (defaults from TripDock checkIn or 120d) */
  daysToDeparture?: number;
  /** Total target cash budget for resource runway calculation (defaults to $6,500) */
  totalCashBudgetUsd?: number;
  /** Sensitive local-only inputs (strictly sanitized by Enclave Compiler) */
  privateSubmissions?: PrivateConstraintInput[];
  vetoedItemIds?: string[];
  participantCount?: number;
  groupDivergenceScore?: number; // 0..1
  /** Sensitive tokens/margins that MUST NEVER leak into SaliencePolicyVector */
  paymentTokens?: string[];
  advisorBackstageMargins?: Record<string, number>;
  emaTendencies?: Partial<Record<SalienceDimensionKey, number>>;
  userWeightNudges?: Partial<Record<SalienceDimensionKey, number>>;
  nowMs?: number;
}

export const EMA_CLAMP_LIMIT = 0.18;
export const USER_NUDGE_CLAMP_LIMIT = 0.45;
const MS_PER_DAY = 86_400_000;

export function createZeroDimensionRecord(): Record<SalienceDimensionKey, number> {
  return {
    effectiveCost: 0,
    rating: 0,
    durationHours: 0,
    avgTempF: 0,
    distanceToCenterMi: 0,
    perkValue: 0,
    pointEfficiency: 0,
    wifiMbps: 0,
    refundability: 0,
    groupConsensus: 0,
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

/**
 * Updates bounded EMA implicit tendencies (`[-0.18, +0.18]`) from passive user behavior
 * (card dwell > 1.5s, LOD 2B+ zoom, sparkline scrub, compare launch, or veto).
 */
export function applyEmaImplicitSignal(
  prev: Partial<Record<SalienceDimensionKey, number>>,
  signal: {
    dimension: SalienceDimensionKey;
    direction: number; // e.g., +1 for dwell/zoom/scrub, -1 for veto
    alpha?: number;
  },
): Record<SalienceDimensionKey, number> {
  const next = { ...createZeroDimensionRecord(), ...prev };
  const alpha = clamp(signal.alpha ?? 0.22, 0.05, 0.5);
  const current = next[signal.dimension] ?? 0;
  const target = clamp(signal.direction * EMA_CLAMP_LIMIT, -EMA_CLAMP_LIMIT, EMA_CLAMP_LIMIT);
  next[signal.dimension] = round3(
    clamp(current * (1 - alpha) + target * alpha, -EMA_CLAMP_LIMIT, EMA_CLAMP_LIMIT),
  );
  return next;
}

/**
 * Applies explicit 1-tap user steering (`+` boost / `×` de-emphasize) from attribution chips.
 */
export function applyUserWeightNudge(
  prev: Partial<Record<SalienceDimensionKey, number>>,
  dimension: SalienceDimensionKey,
  delta: number,
): Record<SalienceDimensionKey, number> {
  const next = { ...createZeroDimensionRecord(), ...prev };
  next[dimension] = round3(
    clamp((next[dimension] ?? 0) + delta, -USER_NUDGE_CLAMP_LIMIT, USER_NUDGE_CLAMP_LIMIT),
  );
  return next;
}

/**
 * Enclave Boundary Sanitizer:
 * Guarantees zero raw user IDs, zero `tok_oasis_*` tokens, zero clinical/medical notes,
 * and zero advisor margin keys cross into workers, Yjs, or BYOS AI CLI subprocesses.
 */
export function sanitizePolicyForBoundary(policy: SaliencePolicyVector): SaliencePolicyVector {
  const cleanVetoed = Array.from(
    new Set(
      (policy.numericCeilings.vetoedItemIds ?? [])
        .filter((id) => typeof id === 'string' && !id.startsWith('tok_oasis_') && !id.startsWith('user-'))
        .slice(0, 64),
    ),
  );

  const cleanEma = createZeroDimensionRecord();
  const cleanNudges = createZeroDimensionRecord();
  const cleanFeatures = createZeroDimensionRecord();
  for (const key of Object.keys(cleanEma) as SalienceDimensionKey[]) {
    cleanEma[key] = round3(clamp(Number(policy.emaTendencies[key] ?? 0), -EMA_CLAMP_LIMIT, EMA_CLAMP_LIMIT));
    cleanNudges[key] = round3(
      clamp(Number(policy.userWeightNudges[key] ?? 0), -USER_NUDGE_CLAMP_LIMIT, USER_NUDGE_CLAMP_LIMIT),
    );
    cleanFeatures[key] = round3(clamp(Number(policy.featureWeights[key] ?? 0), -1.5, 2.5));
  }

  return {
    version: policy.version,
    compiledAt: policy.compiledAt,
    runwayMode: policy.runwayMode,
    requiredBitmask: policy.requiredBitmask | 0,
    numericCeilings: {
      ...(typeof policy.numericCeilings.maxEffectiveCost === 'number'
        ? { maxEffectiveCost: Math.round(policy.numericCeilings.maxEffectiveCost) }
        : {}),
      ...(typeof policy.numericCeilings.maxPrice === 'number'
        ? { maxPrice: Math.round(policy.numericCeilings.maxPrice) }
        : {}),
      ...(typeof policy.numericCeilings.minGuests === 'number'
        ? { minGuests: Math.round(policy.numericCeilings.minGuests) }
        : {}),
      ...(typeof policy.numericCeilings.minWifiMbps === 'number'
        ? { minWifiMbps: Math.round(policy.numericCeilings.minWifiMbps) }
        : {}),
      vetoedItemIds: cleanVetoed,
    },
    runwayWeights: { ...policy.runwayWeights },
    interactionWeights: { ...policy.interactionWeights },
    featureWeights: cleanFeatures,
    portfolioQuotas: { ...policy.portfolioQuotas },
    widgetSalience: { ...policy.widgetSalience },
    emaTendencies: cleanEma,
    userWeightNudges: cleanNudges,
  };
}

/**
 * Speed 1 — Deterministic Enclave Context Compiler (< 5ms, serializes < 4 KB).
 * Compiles Trip DNA, dual-clock temporal/resource runway, anonymous Shuttle Diplomacy caps,
 * MVC Abound cliffs, and bounded implicit/explicit nudges into a `SaliencePolicyVector`.
 */
export function compileSaliencePolicy(input: SalienceCompileInput): SaliencePolicyVector {
  const now = input.nowMs ?? Date.now();
  const traits = new Set(input.tripDna.activeTraits);
  const abound = input.tripDna.partnerOverlays?.find(
    (o) => o.overlayId === 'partner:mvc_abound',
  );
  const tripDock = input.tripDock ?? [];

  // 1. Dual-Clock Temporal Runway (days to departure & days to MVC banking cliff)
  let temporalRunwayDays = input.daysToDeparture;
  if (typeof temporalRunwayDays !== 'number') {
    const earliestCheckIn = tripDock
      .map((s) => Date.parse(`${s.checkIn}T00:00:00Z`))
      .filter((t) => Number.isFinite(t))
      .sort((a, b) => a - b)[0];
    temporalRunwayDays =
      typeof earliestCheckIn === 'number'
        ? Math.max(0, Math.ceil((earliestCheckIn - now) / MS_PER_DAY))
        : 120;
  }

  let bankingCliffDays: number | null = null;
  let expiringFifoPoints = 0;
  if (abound) {
    const tier = (abound.memberTier as AboundTier) ?? 'Executive';
    const rule = ABOUND_TIER_RULES[tier] ?? ABOUND_TIER_RULES.Executive;
    const buckets = abound.pointBuckets ?? {};
    expiringFifoPoints = (buckets.holdingAccount ?? 0) + (buckets.bankedExpiring ?? 0);
    if (abound.useYearEnd) {
      const endMs = Date.parse(`${abound.useYearEnd}T23:59:59Z`);
      if (Number.isFinite(endMs)) {
        const deadlineMs = endMs - rule.bankingDeadlineDaysBeforeEnd * MS_PER_DAY;
        bankingCliffDays = Math.ceil((deadlineMs - now) / MS_PER_DAY);
      }
    }
  }

  // Classify Runway Mode
  const isCrisis =
    input.tripDna.velocityMode === 'crisis_triage' || temporalRunwayDays <= 1;
  const isLongHorizon = !isCrisis && temporalRunwayDays > 270;
  const isMidCliff =
    !isCrisis &&
    ((temporalRunwayDays >= 30 && temporalRunwayDays <= 90) ||
      (bankingCliffDays !== null && bankingCliffDays >= 0 && bankingCliffDays <= 60) ||
      expiringFifoPoints > 0);

  const runwayMode: RunwayMode = isCrisis
    ? 'crisis_triage'
    : isLongHorizon
      ? 'long_horizon_scarcity'
      : isMidCliff
        ? 'mid_horizon_cliff'
        : 'short_horizon';

  // 2. Resource Runway (cash committed ratio & daily walking/stamina budget committed)
  const totalBudget = Math.max(1000, input.totalCashBudgetUsd ?? 6500);
  const committedCash = tripDock.reduce((acc, s) => acc + s.effectiveCost, 0);
  const cashCommittedRatio = round3(clamp(committedCash / totalBudget, 0, 1.5));
  const staminaCap = Math.max(2, Math.round(2 + (input.constitution.pace / 100) * 4));
  const staminaCommittedRatio = round3(clamp(tripDock.length / staminaCap, 0, 1.5));
  const tightResourceRunway = cashCommittedRatio >= 0.75 || staminaCommittedRatio >= 0.75;

  // 3. Tier 1 Required Bitmask & Anonymized Numeric Ceilings (strictly strips userId & medical notes!)
  let requiredBitmask = CapabilityBit.NONE;
  const numericCeilings: SaliencePolicyVector['numericCeilings'] = {
    vetoedItemIds: Array.from(new Set(input.vetoedItemIds ?? [])),
  };

  if (traits.has('accessibility_care_family')) {
    requiredBitmask |= CapabilityBit.STEP_FREE;
  }
  if (traits.has('pets_cargo_gear')) {
    requiredBitmask |= CapabilityBit.CABIN_PET_OK;
  }
  if (traits.has('bleisure_corporate')) {
    requiredBitmask |= CapabilityBit.FAST_WIFI;
    numericCeilings.minWifiMbps = 120;
  }
  if (isCrisis) {
    requiredBitmask |= CapabilityBit.REFUNDABLE;
  }
  if (input.parsedIntent?.filters.directFlight) {
    requiredBitmask |= CapabilityBit.DIRECT_ROUTE;
  }
  if (typeof input.parsedIntent?.filters.guests === 'number') {
    numericCeilings.minGuests = input.parsedIntent.filters.guests;
    if (input.parsedIntent.filters.guests >= 4) {
      requiredBitmask |= CapabilityBit.OCCUPANCY_4PLUS;
    }
  }

  // Anonymous strictest intersection across Shuttle Diplomacy private caps
  const perNightCaps = (input.privateSubmissions ?? [])
    .map((s) => s.maxPerNightUsd)
    .filter((n): n is number => typeof n === 'number' && n > 0);
  const totalCaps = (input.privateSubmissions ?? [])
    .map((s) => s.maxTotalBudgetUsd)
    .filter((n): n is number => typeof n === 'number' && n > 0);

  const intentMax = input.parsedIntent?.filters.maxPrice;
  const candidateCeilings: number[] = [];
  if (typeof intentMax === 'number' && intentMax > 0) candidateCeilings.push(intentMax);
  if (totalCaps.length > 0) candidateCeilings.push(Math.min(...totalCaps));
  if (perNightCaps.length > 0) candidateCeilings.push(Math.min(...perNightCaps) * 5);

  if (candidateCeilings.length > 0) {
    const strictestCap = Math.min(...candidateCeilings);
    if (input.effectiveCostMode) {
      numericCeilings.maxEffectiveCost = strictestCap;
    } else {
      numericCeilings.maxPrice = strictestCap;
    }
  }

  // 4. Runway-Conditioned Boost Multipliers
  const scarcityAnchorBoost = isLongHorizon ? 0.62 : isCrisis ? 0.05 : 0.24;
  const cliffUrgencyBoost = isMidCliff ? 0.58 : isCrisis ? 0.1 : 0.16;
  const refundabilityBoost = isCrisis ? 0.92 : traits.has('hard_anchor_crisis') ? 0.45 : 0.18;
  const proximityBoost = isCrisis
    ? 0.85
    : tightResourceRunway
      ? 0.54
      : input.constitution.pace < 40
        ? 0.34
        : 0.22;
  const effectiveCostBoost = tightResourceRunway
    ? 0.88
    : input.effectiveCostMode
      ? 0.56
      : 0.28;
  const fifoPointsBoost =
    expiringFifoPoints > 0 || (bankingCliffDays !== null && bankingCliffDays <= 60)
      ? 0.84
      : abound || traits.has('vacation_ownership') || traits.has('points_loyalty')
        ? 0.48
        : 0.14;

  // 5. Coupled Non-Linear Pairwise Interaction Weights
  const hasHardEvent =
    traits.has('hard_anchor_crisis') ||
    input.tripDna.scarcityAnchor === 'hard_event_or_permit' ||
    isCrisis;
  const hasGroupDivergence =
    (input.participantCount ?? 1) > 1 ||
    traits.has('group_mediation') ||
    input.tripDna.scarcityAnchor === 'multi_origin_convergence' ||
    (input.groupDivergenceScore ?? 0) > 0.25;
  const hasBleisure = traits.has('bleisure_corporate');

  const interactionWeights = {
    hardEvent_x_connectionFragility: round3(hasHardEvent ? -0.95 : -0.22),
    expiringFifoPoints_x_weekendCashSpike: round3(
      expiringFifoPoints > 0 || (abound && isMidCliff) ? 0.72 : abound ? 0.35 : 0.08,
    ),
    groupDivergence_x_leastMisery: round3(
      hasGroupDivergence ? 0.65 + clamp(input.groupDivergenceScore ?? 0.2, 0, 0.5) * 0.4 : 0.15,
    ),
    bleisureWork_x_quietWifi: round3(hasBleisure ? 0.78 : 0.12),
  };

  // 6. Feature Weights + EMA Tendencies + Explicit User Nudges
  const ema = { ...createZeroDimensionRecord(), ...(input.emaTendencies ?? {}) };
  const nudges = { ...createZeroDimensionRecord(), ...(input.userWeightNudges ?? {}) };

  const baseFeatures: Record<SalienceDimensionKey, number> = {
    effectiveCost: round3(effectiveCostBoost + (input.effectiveCostMode ? 0.2 : 0)),
    rating: round3(isCrisis ? 0.35 : 0.64),
    durationHours: round3(isCrisis ? 0.72 : hasHardEvent ? 0.52 : 0.28),
    avgTempF: round3(input.parsedIntent?.filters.minTempF ? 0.55 : isCrisis ? 0.05 : 0.2),
    distanceToCenterMi: round3(proximityBoost),
    perkValue: round3(
      (input.loyaltyWallet?.cards.length ?? 0) > 0 || input.effectiveCostMode ? 0.48 : 0.22,
    ),
    pointEfficiency: round3(fifoPointsBoost + (isLongHorizon && abound ? 0.24 : 0)),
    wifiMbps: round3(hasBleisure ? 0.76 : 0.14),
    refundability: round3(refundabilityBoost),
    groupConsensus: round3(hasGroupDivergence ? 0.68 : 0.18),
  };

  const featureWeights = createZeroDimensionRecord();
  for (const dim of Object.keys(baseFeatures) as SalienceDimensionKey[]) {
    featureWeights[dim] = round3(
      clamp(
        baseFeatures[dim] +
          clamp(ema[dim] ?? 0, -EMA_CLAMP_LIMIT, EMA_CLAMP_LIMIT) +
          clamp(nudges[dim] ?? 0, -USER_NUDGE_CLAMP_LIMIT, USER_NUDGE_CLAMP_LIMIT),
        -0.5,
        2.2,
      ),
    );
  }

  // 7. Portfolio Quotas (Exploit / Pareto Contrast / Opportunity Probe)
  const portfolioQuotas = isCrisis
    ? { coreFitRatio: 0.82, paretoContrastRatio: 0.16, opportunityProbeRatio: 0.02 }
    : { coreFitRatio: 0.65, paretoContrastRatio: 0.22, opportunityProbeRatio: 0.13 };

  // 8. Sub-Card Micro-Widget Salience Weights (drives Pixel-Knapsack Solver)
  const isOnTrip = input.viewMode === 'on_trip';
  const widgetSalience: Record<MicroWidgetId, number> = {
    AttributionSteeringBar: isOnTrip ? 0.42 : 0.96,
    ScrubbablePhotoStrip: isOnTrip || isCrisis ? 0.12 : 0.62,
    DateFlexSparkline: isOnTrip || isCrisis ? 0.05 : tightResourceRunway ? 0.91 : 0.74,
    MiniNeighborhoodMap: isOnTrip ? 0.48 : hasBleisure ? 0.88 : isCrisis ? 0.86 : 0.68,
    DualValuationLedger: isOnTrip
      ? 0.25
      : abound || input.effectiveCostMode || tightResourceRunway
        ? 0.94
        : 0.72,
    MvcSplitStayPill: isOnTrip
      ? 0.1
      : abound || traits.has('vacation_ownership')
        ? 0.98
        : 0.12,
    TraitPhysicsRow: isOnTrip
      ? 0.32
      : hasBleisure || traits.has('accessibility_care_family') || traits.has('pets_cargo_gear')
        ? 0.97
        : 0.56,
    MultiOriginSpreadBadge: isOnTrip
      ? 0.35
      : hasGroupDivergence || traits.has('group_mediation')
        ? 0.85
        : 0.24,
    VillaBedroomEquityBadge: isOnTrip
      ? 0.12
      : (abound || traits.has('vacation_ownership')) && hasGroupDivergence
        ? 0.9
        : abound
          ? 0.64
          : 0.18,
    InlineMicroPoll: isOnTrip ? 0.38 : hasGroupDivergence ? 0.86 : 0.3,
    // Phase 4A On-Trip Execution Micro-Widgets
    LiveCountdownEtaRow: isOnTrip ? 0.99 : 0.04,
    ScannableQrPassWidget: isOnTrip ? 0.98 : 0.04,
    LocalLanguageTaxiCard: isOnTrip ? 0.94 : 0.04,
    MultilingualAllergyCard:
      isOnTrip && traits.has('accessibility_care_family') ? 0.96 : isOnTrip ? 0.52 : 0.02,
    MvcVillaUtilityNote:
      isOnTrip && (abound || traits.has('vacation_ownership')) ? 0.91 : isOnTrip ? 0.48 : 0.02,
  };

  return sanitizePolicyForBoundary({
    version: 1,
    compiledAt: now,
    runwayMode,
    requiredBitmask,
    numericCeilings,
    runwayWeights: {
      temporalRunwayDays,
      bankingCliffDays,
      cashCommittedRatio,
      staminaCommittedRatio,
      scarcityAnchorBoost: round3(scarcityAnchorBoost),
      cliffUrgencyBoost: round3(cliffUrgencyBoost),
      refundabilityBoost: round3(refundabilityBoost),
      proximityBoost: round3(proximityBoost),
      effectiveCostBoost: round3(effectiveCostBoost),
      fifoPointsBoost: round3(fifoPointsBoost),
    },
    interactionWeights,
    featureWeights,
    portfolioQuotas,
    widgetSalience,
    emaTendencies: ema,
    userWeightNudges: nudges,
  });
}

/**
 * Computes capability bitmask for a single catalog TravelItem.
 */
export function computeItemCapabilityMask(
  item: TravelItem,
  curatedPreferredSet?: ReadonlySet<string>,
): number {
  let mask = CapabilityBit.NONE;
  if ((item.traitPhysics?.stepFreeClearanceIn ?? 34) >= 32) {
    mask |= CapabilityBit.STEP_FREE;
  }
  if ((item.traitPhysics?.petMaxLbs ?? 0) > 0) {
    mask |= CapabilityBit.CABIN_PET_OK;
  }
  if ((item.traitPhysics?.wifiMbps ?? 100) >= 120) {
    mask |= CapabilityBit.FAST_WIFI;
  }
  if (item.liveInventory.refundableAvailable) {
    mask |= CapabilityBit.REFUNDABLE;
  }
  if (item.ring === 1) {
    mask |= CapabilityBit.MVC_RING_1;
  } else if (item.ring === 2) {
    mask |= CapabilityBit.BONVOY_RING_2;
  } else {
    mask |= CapabilityBit.OPEN_RING_3;
  }
  if (item.specs.maxGuests >= 4) {
    mask |= CapabilityBit.OCCUPANCY_4PLUS;
  }
  if (item.specs.directFlight || item.vertical === 'private_jet') {
    mask |= CapabilityBit.DIRECT_ROUTE;
  }
  if (curatedPreferredSet?.has(item.id)) {
    mask |= CapabilityBit.CURATED_PREFERRED;
  }
  return mask;
}
