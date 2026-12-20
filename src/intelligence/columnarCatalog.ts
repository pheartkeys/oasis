import {
  computeGroupConsensusWeight,
  deriveMemberScoresFromVotes,
} from '../multiplayer/consensusLayout';
import type {
  ParsedSearchIntent,
  SearchMode,
  TravelItem,
  TripConstitution,
} from '../types/oasis';
import {
  CapabilityBit,
  computeItemCapabilityMask,
  type AttributionChip,
  type PortfolioRole,
  type SalienceDimensionKey,
  type SaliencePolicyVector,
} from './salienceCompiler';

/**
 * Contiguous Structure-of-Arrays (SoA) columnar representation of travel inventory
 * built inside Lane 2 (`treemapWorker.ts`) for ~1-3ms vectorized evaluation over 5,000+ items.
 */
export interface ColumnarCatalog {
  count: number;
  ids: string[];
  verticalIndex: Uint8Array;
  regionHash: Uint32Array;
  price: Float32Array;
  effectiveCost: Float32Array;
  rating: Float32Array;
  durationHours: Float32Array;
  avgTempF: Float32Array;
  distanceToCenterMi: Float32Array;
  perkValue: Float32Array;
  pointEfficiency: Float32Array;
  wifiMbps: Float32Array;
  basePriority: Float32Array;
  maxGuests: Uint8Array;
  /** Structural risk (0..1): higher when long flight / indirect route / non-refundable */
  connectionFragility: Float32Array;
  /** Weekend cash spike ratio (0..1): higher on Ring 1 MVC villas with high Fri-Sat point surge */
  weekendCashSpike: Float32Array;
  capabilityMask: Uint32Array;
  // Precomputed normalization ranges for fast dot products
  maxPriceObserved: number;
  maxDurationObserved: number;
  maxDistanceObserved: number;
}

const VERTICAL_TO_IDX: Record<string, number> = {
  resort: 0,
  hotel: 1,
  cruise: 2,
  private_jet: 3,
  airbnb_cabin: 4,
  experience: 5,
};

function quickHash32(str: string | undefined): number {
  const s = str ?? '';
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function buildColumnarCatalog(
  items: readonly TravelItem[],
  curatedPreferredIds?: readonly string[],
): ColumnarCatalog {
  const curatedSet =
    curatedPreferredIds && curatedPreferredIds.length > 0
      ? new Set(curatedPreferredIds)
      : undefined;
  const n = items.length;
  const ids = new Array<string>(n);
  const verticalIndex = new Uint8Array(n);
  const regionHash = new Uint32Array(n);
  const price = new Float32Array(n);
  const effectiveCost = new Float32Array(n);
  const rating = new Float32Array(n);
  const durationHours = new Float32Array(n);
  const avgTempF = new Float32Array(n);
  const distanceToCenterMi = new Float32Array(n);
  const perkValue = new Float32Array(n);
  const pointEfficiency = new Float32Array(n);
  const wifiMbps = new Float32Array(n);
  const basePriority = new Float32Array(n);
  const maxGuests = new Uint8Array(n);
  const connectionFragility = new Float32Array(n);
  const weekendCashSpike = new Float32Array(n);
  const capabilityMask = new Uint32Array(n);

  let maxPriceObserved = 1000;
  let maxDurationObserved = 6;
  let maxDistanceObserved = 5;

  for (let i = 0; i < n; i++) {
    const it = items[i];
    ids[i] = it.id;
    verticalIndex[i] = VERTICAL_TO_IDX[it.vertical] ?? 0;
    regionHash[i] = quickHash32(it.region);
    price[i] = it.price;
    effectiveCost[i] = it.effectiveCost;
    rating[i] = it.rating;
    durationHours[i] = it.durationHours;
    avgTempF[i] = it.avgTempF;
    distanceToCenterMi[i] = it.distanceToCenterMi;
    perkValue[i] = Math.max(0, it.price - it.effectiveCost);

    const savingsRatio = Math.max(0, (it.price - it.effectiveCost) / Math.max(1, it.price));
    const ringBonus = it.ring === 1 ? 0.55 : it.ring === 2 ? 0.35 : 0.05;
    pointEfficiency[i] = Math.min(1, savingsRatio * 1.4 + ringBonus);

    wifiMbps[i] = it.traitPhysics?.wifiMbps ?? 110;
    basePriority[i] = it.basePriority;
    maxGuests[i] = Math.min(255, Math.max(1, it.specs.maxGuests));

    const mask = computeItemCapabilityMask(it, curatedSet);
    capabilityMask[i] = mask;

    // Connection fragility: non-direct long-haul & non-refundable legs carry higher disruption risk
    const indirectPenalty = (mask & CapabilityBit.DIRECT_ROUTE) === 0 ? 0.52 : 0.08;
    const durPenalty = Math.min(0.4, it.durationHours / 18);
    const nonRefPenalty = (mask & CapabilityBit.REFUNDABLE) === 0 ? 0.25 : 0;
    connectionFragility[i] = Math.min(1, indirectPenalty + durPenalty + nonRefPenalty);

    // Weekend cash spike arbitrage opportunity for Ring 1 Abound villas & high-rate resorts
    if (it.ring === 1 && it.aboundVilla) {
      const surge =
        (it.aboundVilla.friSatPtsPerNight - it.aboundVilla.sunThuPtsPerNight) /
        Math.max(1, it.aboundVilla.sunThuPtsPerNight);
      weekendCashSpike[i] = Math.min(1, 0.45 + Math.max(0, surge) * 0.55);
    } else if (it.ring === 2 && it.bonvoyBridge) {
      weekendCashSpike[i] = 0.42;
    } else {
      weekendCashSpike[i] = 0.08;
    }

    if (it.price > maxPriceObserved) maxPriceObserved = it.price;
    if (it.durationHours > maxDurationObserved) maxDurationObserved = it.durationHours;
    if (it.distanceToCenterMi > maxDistanceObserved) maxDistanceObserved = it.distanceToCenterMi;
  }

  return {
    count: n,
    ids,
    verticalIndex,
    regionHash,
    price,
    effectiveCost,
    rating,
    durationHours,
    avgTempF,
    distanceToCenterMi,
    perkValue,
    pointEfficiency,
    wifiMbps,
    basePriority,
    maxGuests,
    connectionFragility,
    weekendCashSpike,
    capabilityMask,
    maxPriceObserved,
    maxDurationObserved,
    maxDistanceObserved,
  };
}

export interface CascadeItemEvaluation {
  index: number;
  id: string;
  isFeasible: boolean;
  score: number;
  attributions: AttributionChip[];
  portfolioRole: PortfolioRole;
}

export interface CascadeEvaluationResult {
  evaluations: CascadeItemEvaluation[];
  feasibleCount: number;
  durationMs: number;
}

export interface CascadeEvalOptions {
  items?: readonly TravelItem[];
  constitution?: TripConstitution;
  parsedIntent?: ParsedSearchIntent | null;
  searchMode?: SearchMode;
  effectiveCostMode?: boolean;
  consensusViewMode?: 'group' | 'my';
  votesByItem?: Record<string, { upvotes: string[]; vetoes: string[] }>;
  participantCount?: number;
  fairnessBoostByItemId?: Record<string, number>;
  agencySalienceBoost?: number;
}

const DIM_KEYS: readonly string[] = [
  'attr-effectiveCost',
  'attr-rating',
  'attr-durationHours',
  'attr-avgTempF',
  'attr-distanceToCenterMi',
  'attr-perkValue',
  'attr-pointEfficiency',
  'attr-wifiMbps',
  'attr-refundability',
  'attr-groupConsensus',
];

const DIM_LABEL_LIST: readonly string[] = [
  'Net Cost Value',
  'Top Guest Rating',
  'Fast Direct Transit',
  'Ideal Climate',
  'Central Proximity',
  'Loyalty Perk Offset',
  'FIFO Point Efficiency',
  'Fast Work Wi-Fi',
  'Flexible Refundability',
  'Group Consensus Fit',
];

const DIM_LABELS: Record<SalienceDimensionKey, string> = {
  effectiveCost: 'Net Cost Value',
  rating: 'Top Guest Rating',
  durationHours: 'Fast Direct Transit',
  avgTempF: 'Ideal Climate',
  distanceToCenterMi: 'Central Proximity',
  perkValue: 'Loyalty Perk Offset',
  pointEfficiency: 'FIFO Point Efficiency',
  wifiMbps: 'Fast Work Wi-Fi',
  refundability: 'Flexible Refundability',
  groupConsensus: 'Group Consensus Fit',
};

const INFEASIBLE_ATTRIBUTIONS: AttributionChip[] = [
  { key: 'attr-effectiveCost', label: 'Filtered by Tier 1 Gate', dimension: 'effectiveCost', weightShare: 1 },
];

/**
 * Speed 2 — 4-Stage Relational Cascade over contiguous Float32Array + Uint32Array columns:
 * 1. Bitwise Feasibility Masking (O(1) per item)
 * 2. Runway-Conditioned Base Scoring + Non-Linear Pairwise Interactions + Constitution/Group Fit
 * 3. Deterministic Top-3 Signed Attribution Extraction (< 0.1ms)
 */
export function evaluateRelationalCascade(
  catalog: ColumnarCatalog,
  policy: SaliencePolicyVector,
  options: CascadeEvalOptions = {},
): CascadeEvaluationResult {
  const t0 = performance.now();
  const n = catalog.count;
  const reqMask = policy.requiredBitmask;
  const ceilings = policy.numericCeilings;
  const vetoSet =
    ceilings.vetoedItemIds.length > 0 ? new Set(ceilings.vetoedItemIds) : null;

  const fw = policy.featureWeights;
  const rw = policy.runwayWeights;
  const iw = policy.interactionWeights;

  const invPrice = 1 / Math.max(1, catalog.maxPriceObserved);
  const invDur = 1 / Math.max(1, catalog.maxDurationObserved);
  const invDist = 1 / Math.max(1, catalog.maxDistanceObserved);

  const items = options.items;
  const constitution = options.constitution;
  const intent = options.parsedIntent;
  const votesByItem = options.votesByItem;
  const consensusViewMode = options.consensusViewMode ?? 'group';
  const participantCount = Math.max(1, options.participantCount ?? 1);
  const fairnessBoosts = options.fairnessBoostByItemId;

  const evaluations = new Array<CascadeItemEvaluation>(n);
  let feasibleCount = 0;

  // Scratch arrays for zero-alloc top-3 attribution extraction
  const dims: SalienceDimensionKey[] = [
    'effectiveCost',
    'rating',
    'durationHours',
    'avgTempF',
    'distanceToCenterMi',
    'perkValue',
    'pointEfficiency',
    'wifiMbps',
    'refundability',
    'groupConsensus',
  ];
  const contrib = new Float32Array(10);

  for (let i = 0; i < n; i++) {
    const id = catalog.ids[i];
    const mask = catalog.capabilityMask[i];

    // Stage 1: Bitwise Feasibility Masking + Numeric Ceilings
    let feasible = (mask & reqMask) === reqMask;
    if (feasible && vetoSet && vetoSet.has(id)) feasible = false;
    if (
      feasible &&
      typeof ceilings.maxEffectiveCost === 'number' &&
      catalog.effectiveCost[i] > ceilings.maxEffectiveCost
    ) {
      feasible = false;
    }
    if (
      feasible &&
      typeof ceilings.maxPrice === 'number' &&
      catalog.price[i] > ceilings.maxPrice
    ) {
      feasible = false;
    }
    if (
      feasible &&
      typeof ceilings.minGuests === 'number' &&
      catalog.maxGuests[i] < ceilings.minGuests
    ) {
      feasible = false;
    }
    if (
      feasible &&
      typeof ceilings.minWifiMbps === 'number' &&
      catalog.wifiMbps[i] < ceilings.minWifiMbps
    ) {
      feasible = false;
    }

    if (feasible) feasibleCount += 1;

    // Stage 2: Normalized Feature Dot Product + Runway & Non-Linear Interactions
    const normEffCost = 1 - Math.min(1, catalog.effectiveCost[i] * invPrice);
    const normRating = Math.max(0, Math.min(1, (catalog.rating[i] - 3.5) / 1.5));
    const normDuration = 1 - Math.min(1, catalog.durationHours[i] * invDur);
    const normTemp = Math.max(0, Math.min(1, (catalog.avgTempF[i] - 35) / 55));
    const normProx = 1 - Math.min(1, catalog.distanceToCenterMi[i] * invDist);
    const normPerk = Math.min(1, catalog.perkValue[i] / Math.max(250, catalog.price[i] * 0.35));
    const normPtEff = catalog.pointEfficiency[i];
    const normWifi = Math.min(1, catalog.wifiMbps[i] / 250);
    const isRef = (mask & CapabilityBit.REFUNDABLE) !== 0 ? 1 : 0;
    const isRing1 = (mask & CapabilityBit.MVC_RING_1) !== 0 ? 1 : 0;
    const isRing2 = (mask & CapabilityBit.BONVOY_RING_2) !== 0 ? 1 : 0;
    const isDirect = (mask & CapabilityBit.DIRECT_ROUTE) !== 0 ? 1 : 0;

    // Group consensus term
    let normGroup = 0.5;
    let vetoPenalty = 1;
    const itemVote = votesByItem?.[id];
    if (consensusViewMode === 'group' && itemVote && (itemVote.upvotes.length > 0 || itemVote.vetoes.length > 0)) {
      const baseFit = Math.min(8.5, Math.max(4, catalog.rating[i] * 1.4));
      const { memberScores, vetoes } = deriveMemberScoresFromVotes(
        baseFit,
        itemVote,
        Math.max(participantCount, itemVote.upvotes.length + itemVote.vetoes.length),
      );
      const groupRes = computeGroupConsensusWeight({
        memberScores,
        goalMultiplier: 1,
        vetoes,
      });
      normGroup = Math.min(1, groupRes.score / 9.5);
      if (vetoes > 0) vetoPenalty = 0.4;
    }

    contrib[0] = normEffCost * fw.effectiveCost;
    contrib[1] = normRating * fw.rating;
    contrib[2] = normDuration * fw.durationHours;
    contrib[3] = normTemp * fw.avgTempF;
    contrib[4] = normProx * fw.distanceToCenterMi;
    contrib[5] = normPerk * fw.perkValue;
    contrib[6] =
      normPtEff * fw.pointEfficiency +
      (isRing1 ? rw.scarcityAnchorBoost * 0.55 + rw.cliffUrgencyBoost * 0.45 : isRing2 ? rw.cliffUrgencyBoost * 0.25 : 0);
    contrib[7] = normWifi * fw.wifiMbps;
    contrib[8] = isRef * fw.refundability;
    contrib[9] = normGroup * fw.groupConsensus;

    // Non-linear pairwise cross-attribute interactions
    const hardEventPenalty =
      iw.hardEvent_x_connectionFragility * catalog.connectionFragility[i]; // negative penalty for fragile legs
    const fifoWeekendSynergy =
      iw.expiringFifoPoints_x_weekendCashSpike * catalog.weekendCashSpike[i];
    const groupLeastMiserySynergy =
      iw.groupDivergence_x_leastMisery * normGroup;
    const bleisureWifiSynergy =
      iw.bleisureWork_x_quietWifi * (normWifi * (0.45 + 0.55 * normProx));

    // Fold synergies into relevant attribution buckets so chips explain causal drivers cleanly
    contrib[2] += hardEventPenalty + (isDirect ? 0.08 * rw.refundabilityBoost : 0);
    contrib[6] += fifoWeekendSynergy;
    contrib[9] += groupLeastMiserySynergy;
    contrib[7] += bleisureWifiSynergy;

    let rawScore = catalog.basePriority[i] * 0.65;
    for (let k = 0; k < 10; k++) {
      rawScore += contrib[k];
    }

    // Optional rich metadata boosts (TripConstitution goals, pace, semantic keywords, social saves, fairness ledger)
    const item = items?.[i];
    if (item && constitution) {
      let goalHits = 0;
      for (let g = 0; g < item.goalTags.length; g++) {
        if (constitution.goals.includes(item.goalTags[g])) goalHits += 1;
      }
      if (goalHits > 0) {
        rawScore *= 1 + goalHits * 0.26;
      }
      if (item.isHero) rawScore *= 1.1;
      if (item.isSocialImport) rawScore *= 1.35;
    }
    if (item && intent && intent.semanticKeywords.length > 0) {
      const corpus = `${item.title} ${item.location} ${item.region} ${item.specs.style} ${item.vertical}`.toLowerCase();
      let kwHits = 0;
      for (let k = 0; k < intent.semanticKeywords.length; k++) {
        if (corpus.includes(intent.semanticKeywords[k].toLowerCase())) kwHits += 1;
      }
      if (kwHits > 0) rawScore *= 1 + kwHits * 0.35;
    }
    if (fairnessBoosts && fairnessBoosts[id]) {
      rawScore *= 1 + fairnessBoosts[id];
    }
    if (
      options.agencySalienceBoost &&
      options.agencySalienceBoost > 1 &&
      (mask & CapabilityBit.CURATED_PREFERRED) !== 0
    ) {
      rawScore *= options.agencySalienceBoost;
    }

    rawScore *= vetoPenalty;
    if (!feasible) {
      rawScore *= 0.32;
    }

    const clamped = rawScore < 0.45 ? 0.45 : rawScore > 5.2 ? 5.2 : rawScore;
    const finalScore = Math.round(clamped * 10000) * 0.0001;

    if (!feasible) {
      evaluations[i] = {
        index: i,
        id,
        isFeasible: false,
        score: finalScore,
        attributions: INFEASIBLE_ATTRIBUTIONS,
        portfolioRole: 'core_fit',
      };
      continue;
    }

    // Stage 3: Deterministic Top-3 Positive Signed Attribution Extraction (feasible items)
    let i1 = -1;
    let i2 = -1;
    let i3 = -1;
    let v1 = -Infinity;
    let v2 = -Infinity;
    let v3 = -Infinity;
    let posSum = 0;
    for (let k = 0; k < 10; k++) {
      const v = contrib[k];
      if (v > 0) posSum += v;
      if (v > v1) {
        v3 = v2;
        i3 = i2;
        v2 = v1;
        i2 = i1;
        v1 = v;
        i1 = k;
      } else if (v > v2) {
        v3 = v2;
        i3 = i2;
        v2 = v;
        i2 = k;
      } else if (v > v3) {
        v3 = v;
        i3 = k;
      }
    }

    const invNormSum = 1 / (posSum > 0.01 ? posSum : 0.01);
    const attributions: AttributionChip[] = [];
    if (i1 >= 0 && contrib[i1] > 0.01) {
      const d = dims[i1];
      attributions.push({
        key: DIM_KEYS[i1],
        label: item ? buildAttributionLabel(d, catalog, i, item) : DIM_LABEL_LIST[i1],
        dimension: d,
        weightShare: Math.round(contrib[i1] * invNormSum * 1000) * 0.001,
      });
    }
    if (i2 >= 0 && contrib[i2] > 0.01) {
      const d = dims[i2];
      attributions.push({
        key: DIM_KEYS[i2],
        label: item ? buildAttributionLabel(d, catalog, i, item) : DIM_LABEL_LIST[i2],
        dimension: d,
        weightShare: Math.round(contrib[i2] * invNormSum * 1000) * 0.001,
      });
    }
    if (i3 >= 0 && contrib[i3] > 0.01) {
      const d = dims[i3];
      attributions.push({
        key: DIM_KEYS[i3],
        label: item ? buildAttributionLabel(d, catalog, i, item) : DIM_LABEL_LIST[i3],
        dimension: d,
        weightShare: Math.round(contrib[i3] * invNormSum * 1000) * 0.001,
      });
    }

    evaluations[i] = {
      index: i,
      id,
      isFeasible: feasible,
      score: finalScore,
      attributions,
      portfolioRole: 'core_fit',
    };
  }

  return {
    evaluations,
    feasibleCount,
    durationMs: Number((performance.now() - t0).toFixed(3)),
  };
}

function buildAttributionLabel(
  dim: SalienceDimensionKey,
  catalog: ColumnarCatalog,
  idx: number,
  item?: TravelItem,
): string {
  switch (dim) {
    case 'effectiveCost':
      return item
        ? `Net $${item.effectiveCost.toLocaleString()} Value`
        : `${DIM_LABELS[dim]}`;
    case 'rating':
      return `${catalog.rating[idx].toFixed(2)}★ Guest Fit`;
    case 'durationHours':
      return `${catalog.durationHours[idx]}h Transit Fit`;
    case 'avgTempF':
      return `${Math.round(catalog.avgTempF[idx])}°F Climate`;
    case 'distanceToCenterMi':
      return `${catalog.distanceToCenterMi[idx].toFixed(1)}mi Central`;
    case 'perkValue':
      return `-$${Math.round(catalog.perkValue[idx])} Perks`;
    case 'pointEfficiency':
      return (catalog.capabilityMask[idx] & CapabilityBit.MVC_RING_1) !== 0
        ? 'Abound FIFO Villa'
        : (catalog.capabilityMask[idx] & CapabilityBit.BONVOY_RING_2) !== 0
          ? 'Bonvoy 5th-Nt Bridge'
          : 'High Point Yield';
    case 'wifiMbps':
      return `${Math.round(catalog.wifiMbps[idx])} Mbps Work-Ready`;
    case 'refundability':
      return 'Flexible Refundable';
    case 'groupConsensus':
      return 'Least-Misery Consensus';
  }
}

/**
 * Pairwise feature similarity (0..1) between two items in columnar space for MMR diversity.
 */
function itemSimilarity(catalog: ColumnarCatalog, a: number, b: number): number {
  const sameVertical = catalog.verticalIndex[a] === catalog.verticalIndex[b] ? 0.35 : 0;
  const sameRegion = catalog.regionHash[a] === catalog.regionHash[b] ? 0.25 : 0;
  const priceDiff =
    Math.abs(catalog.effectiveCost[a] - catalog.effectiveCost[b]) /
    Math.max(1, catalog.maxPriceObserved);
  const priceSim = Math.max(0, 1 - priceDiff * 4) * 0.2;
  const durDiff =
    Math.abs(catalog.durationHours[a] - catalog.durationHours[b]) /
    Math.max(1, catalog.maxDurationObserved);
  const durSim = Math.max(0, 1 - durDiff * 3) * 0.1;
  const ringMask = CapabilityBit.MVC_RING_1 | CapabilityBit.BONVOY_RING_2 | CapabilityBit.OPEN_RING_3;
  const sameRing = (catalog.capabilityMask[a] & ringMask) === (catalog.capabilityMask[b] & ringMask) ? 0.1 : 0;
  return Math.min(1, sameVertical + sameRegion + priceSim + durSim + sameRing);
}

export interface MmrBalancedEntry {
  index: number;
  id: string;
  adjustedScore: number;
  portfolioRole: PortfolioRole;
  maxSimilarityToCore: number;
}

/**
 * Stage 4: Maximal Marginal Relevance (MMR) Portfolio Ratio Balancing inside a spatial chunk:
 *   MMR(i) = eta * Score(i) - (1 - eta) * maxSimilarity(i, Selected)
 *
 * Ensures visible neighborhoods honor `portfolioQuotas` (`coreFitRatio`, `paretoContrastRatio`,
 * `opportunityProbeRatio`) so near-identical clones never monopolize all top slots.
 */
export function balanceChunkWithMmr(
  catalog: ColumnarCatalog,
  chunkCandidates: Array<{ index: number; id: string; score: number }>,
  quotas: SaliencePolicyVector['portfolioQuotas'],
  eta = 0.68,
): MmrBalancedEntry[] {
  const m = chunkCandidates.length;
  if (m === 0) return [];
  if (m === 1) {
    return [
      {
        index: chunkCandidates[0].index,
        id: chunkCandidates[0].id,
        adjustedScore: chunkCandidates[0].score,
        portfolioRole: 'core_fit',
        maxSimilarityToCore: 0,
      },
    ];
  }

  const maxScore = Math.max(0.01, ...chunkCandidates.map((c) => c.score));
  const coreSlots = Math.max(1, Math.round(m * quotas.coreFitRatio));
  const contrastSlots =
    m >= 3 ? Math.max(1, Math.round(m * quotas.paretoContrastRatio)) : 0;
  const probeSlots =
    quotas.opportunityProbeRatio >= 0.05 && m >= 4
      ? Math.max(1, Math.round(m * quotas.opportunityProbeRatio))
      : 0;

  const remaining = new Set<number>(chunkCandidates.map((_, idx) => idx));
  const selectedIndices: number[] = [];
  const results: MmrBalancedEntry[] = [];

  // Pick #1 highest score as anchor core_fit
  let bestStart = 0;
  for (let k = 1; k < m; k++) {
    if (chunkCandidates[k].score > chunkCandidates[bestStart].score) bestStart = k;
  }
  remaining.delete(bestStart);
  selectedIndices.push(bestStart);
  results.push({
    index: chunkCandidates[bestStart].index,
    id: chunkCandidates[bestStart].id,
    adjustedScore: chunkCandidates[bestStart].score,
    portfolioRole: 'core_fit',
    maxSimilarityToCore: 0,
  });

  // Interleave core_fit, pareto_contrast, and opportunity_probe slots in top-5 neighborhood order
  // so the 4-6 visible grid cards always contain balanced Core Fit + Pareto Contrast (+ Probe)
  const slotRoles: PortfolioRole[] = [];
  let cLeft = Math.max(0, coreSlots - 1);
  let pLeft = contrastSlots;
  let oLeft = probeSlots;
  while (slotRoles.length < m - 1) {
    if (cLeft > 0) {
      slotRoles.push('core_fit');
      cLeft -= 1;
    }
    if (slotRoles.length < m - 1 && pLeft > 0) {
      slotRoles.push('pareto_contrast');
      pLeft -= 1;
    }
    if (slotRoles.length < m - 1 && cLeft > 0) {
      slotRoles.push('core_fit');
      cLeft -= 1;
    }
    if (slotRoles.length < m - 1 && oLeft > 0) {
      slotRoles.push('opportunity_probe');
      oLeft -= 1;
    }
    if (cLeft === 0 && pLeft === 0 && oLeft === 0) {
      slotRoles.push('core_fit');
    }
  }

  for (let slot = 0; slot < slotRoles.length && remaining.size > 0; slot++) {
    const role = slotRoles[slot];
    // Core Fit prioritizes relevance (high eta); Pareto Contrast & Opportunity Probe use lower eta to pull diverse orthogonal alternatives!
    const roleEta =
      role === 'core_fit'
        ? Math.max(0.88, eta)
        : role === 'pareto_contrast'
          ? 0.38
          : 0.25;

    let bestLocalIdx = -1;
    let bestMmrVal = -Infinity;
    let bestSim = 0;

    for (const localIdx of remaining) {
      const cand = chunkCandidates[localIdx];
      const normRel = cand.score / maxScore;
      let maxSim = 0;
      for (let s = 0; s < selectedIndices.length; s++) {
        const sel = chunkCandidates[selectedIndices[s]];
        const sim = itemSimilarity(catalog, cand.index, sel.index);
        if (sim > maxSim) maxSim = sim;
      }

      const mmrVal = roleEta * normRel - (1 - roleEta) * maxSim;
      if (mmrVal > bestMmrVal) {
        bestMmrVal = mmrVal;
        bestLocalIdx = localIdx;
        bestSim = maxSim;
      }
    }

    if (bestLocalIdx < 0) break;
    remaining.delete(bestLocalIdx);
    selectedIndices.push(bestLocalIdx);

    const chosen = chunkCandidates[bestLocalIdx];
    // Give early-slot pareto_contrast / opportunity_probe items a gentle visual-size lift
    // so they remain legible in the 4-6 card treemap neighborhood without overpowering the #1 hero
    const roleWeightFloor =
      role === 'pareto_contrast' && slot < 4
        ? Math.max(chosen.score, maxScore * 0.72)
        : role === 'opportunity_probe' && slot < 5
          ? Math.max(chosen.score, maxScore * 0.62)
          : chosen.score;

    results.push({
      index: chosen.index,
      id: chosen.id,
      adjustedScore: Number(Math.min(5.2, roleWeightFloor).toFixed(4)),
      portfolioRole: role,
      maxSimilarityToCore: Number(bestSim.toFixed(3)),
    });
  }

  return results;
}
