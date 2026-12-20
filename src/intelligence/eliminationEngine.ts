import {
  applyUserWeightNudge,
  type SalienceDimensionKey,
} from './salienceCompiler';
import type { TravelItem } from '../types/oasis';

export type EliminationReason =
  | 'bare_dismissal'
  | 'just_this_one'
  | 'too_pricey'
  | 'too_far'
  | 'too_crowded_wrong_vibe'
  | 'auto_cluster';

export interface EliminationRecord {
  id: string;
  itemId: string;
  itemTitle: string;
  price: number;
  distanceToCenterMi: number;
  durationHours: number;
  rating: number;
  reason: EliminationReason;
  learned: boolean;
  autoClusterDetected: boolean;
  appliedDimension?: SalienceDimensionKey;
  sessionNudgeDelta: number;
  emaDelta: number;
  timestamp: number;
}

export interface EliminationEngineState {
  sessionEliminatedIds: string[];
  history: EliminationRecord[];
  activeToastId: string | null;
}

export const EXPLICIT_SESSION_NUDGE_DELTA = -0.25;
export const DAMPED_PERSISTENT_EMA_DELTA = -0.04;
export const EMA_CLAMP_BOUND = 0.18;

function clampEma(v: number): number {
  return Number(Math.max(-EMA_CLAMP_BOUND, Math.min(EMA_CLAMP_BOUND, v)).toFixed(4));
}

function mapReasonToDimension(reason: EliminationReason): SalienceDimensionKey | null {
  if (reason === 'too_pricey') return 'effectiveCost';
  if (reason === 'too_far') return 'distanceToCenterMi';
  if (reason === 'too_crowded_wrong_vibe') return 'rating';
  return null;
}

/**
 * Checks whether >= 3 dismissals in the same session share a tight feature z-score cluster
 * (e.g. 3 dismissed items all sitting >= +1.05 std devs above catalog mean price or distance).
 */
export function detectTightFeatureCluster(
  history: EliminationRecord[],
  catalog: TravelItem[],
): { detected: boolean; dimension?: SalienceDimensionKey; reasonLabel?: string } {
  if (history.length < 3 || catalog.length < 5) return { detected: false };

  const recent3 = history.slice(-3);
  const meanAndStd = (vals: number[]) => {
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
    return { mean, std: Math.max(1e-3, Math.sqrt(variance)) };
  };

  const priceStats = meanAndStd(catalog.map((i) => i.price));
  const distStats = meanAndStd(catalog.map((i) => i.distanceToCenterMi));
  const durStats = meanAndStd(catalog.map((i) => i.durationHours));

  const allHighPrice = recent3.every(
    (r) => (r.price - priceStats.mean) / priceStats.std >= 0.95,
  );
  if (allHighPrice) {
    return { detected: true, dimension: 'effectiveCost', reasonLabel: 'high-price cluster (3x)' };
  }

  const allFar = recent3.every(
    (r) => (r.distanceToCenterMi - distStats.mean) / distStats.std >= 0.95,
  );
  if (allFar) {
    return { detected: true, dimension: 'distanceToCenterMi', reasonLabel: 'far-distance cluster (3x)' };
  }

  const allLongFlight = recent3.every(
    (r) => (r.durationHours - durStats.mean) / durStats.std >= 0.95,
  );
  if (allLongFlight) {
    return { detected: true, dimension: 'durationHours', reasonLabel: 'long-transit cluster (3x)' };
  }

  return { detected: false };
}

/**
 * Bare dismissal (`X` click or Backspace/Delete):
 * Immediately removes `item.id` from session layout with ZERO persistent profile drift,
 * unless >= 3 dismissals in this session form a tight feature z-score cluster.
 */
export function dismissOptionBare(params: {
  state: EliminationEngineState;
  item: TravelItem;
  catalog: TravelItem[];
  userWeightNudges: Record<SalienceDimensionKey, number>;
  emaTendencies: Record<SalienceDimensionKey, number>;
}): {
  nextState: EliminationEngineState;
  nextUserNudges: Record<SalienceDimensionKey, number>;
  nextEma: Record<SalienceDimensionKey, number>;
  record: EliminationRecord;
} {
  const { state, item, catalog, userWeightNudges, emaTendencies } = params;
  const recordId = `elim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const baseRecord: EliminationRecord = {
    id: recordId,
    itemId: item.id,
    itemTitle: item.title,
    price: item.price,
    distanceToCenterMi: item.distanceToCenterMi,
    durationHours: item.durationHours,
    rating: item.rating,
    reason: 'bare_dismissal',
    learned: false,
    autoClusterDetected: false,
    sessionNudgeDelta: 0,
    emaDelta: 0,
    timestamp: Date.now(),
  };

  const nextHistory = [...state.history, baseRecord];
  let nextUserNudges = { ...userWeightNudges };
  let nextEma = { ...emaTendencies };
  let finalRecord = baseRecord;

  // Check if the last 3 unlearned bare dismissals share a tight feature z-score cluster
  const unlearnedBare = nextHistory.filter((h) => !h.learned);
  const cluster = detectTightFeatureCluster(unlearnedBare, catalog);
  if (cluster.detected && cluster.dimension) {
    const dim = cluster.dimension;
    nextUserNudges = applyUserWeightNudge(nextUserNudges, dim, EXPLICIT_SESSION_NUDGE_DELTA);
    const prevEmaVal = nextEma[dim] ?? 0;
    const updatedEmaVal = clampEma(prevEmaVal + DAMPED_PERSISTENT_EMA_DELTA);
    const actualEmaDelta = Number((updatedEmaVal - prevEmaVal).toFixed(4));
    nextEma[dim] = updatedEmaVal;

    finalRecord = {
      ...baseRecord,
      reason: 'auto_cluster',
      learned: true,
      autoClusterDetected: true,
      appliedDimension: dim,
      sessionNudgeDelta: EXPLICIT_SESSION_NUDGE_DELTA,
      emaDelta: actualEmaDelta,
    };
    nextHistory[nextHistory.length - 1] = finalRecord;
  }

  const nextEliminated = state.sessionEliminatedIds.includes(item.id)
    ? state.sessionEliminatedIds
    : [...state.sessionEliminatedIds, item.id];

  return {
    nextState: {
      sessionEliminatedIds: nextEliminated,
      history: nextHistory,
      activeToastId: recordId,
    },
    nextUserNudges,
    nextEma,
    record: finalRecord,
  };
}

/**
 * Explicit reason chip clicked on the 3.5s Elimination Toast:
 * - `just_this_one`: mutates ZERO weights (`learned: false`).
 * - `too_pricey` | `too_far` | `too_crowded_wrong_vibe`: applies -0.25 session nudge
 *   and damped -0.04 persistent EMA update (clamped within [-0.18, +0.18]).
 */
export function teachEliminationReason(params: {
  state: EliminationEngineState;
  recordId: string;
  reason: 'just_this_one' | 'too_pricey' | 'too_far' | 'too_crowded_wrong_vibe';
  userWeightNudges: Record<SalienceDimensionKey, number>;
  emaTendencies: Record<SalienceDimensionKey, number>;
}): {
  nextState: EliminationEngineState;
  nextUserNudges: Record<SalienceDimensionKey, number>;
  nextEma: Record<SalienceDimensionKey, number>;
  updatedRecord: EliminationRecord | null;
} {
  const { state, recordId, reason, userWeightNudges, emaTendencies } = params;
  const idx = state.history.findIndex((r) => r.id === recordId);
  if (idx < 0) {
    return {
      nextState: { ...state, activeToastId: null },
      nextUserNudges: userWeightNudges,
      nextEma: emaTendencies,
      updatedRecord: null,
    };
  }

  const existing = state.history[idx];
  if (reason === 'just_this_one') {
    const updated: EliminationRecord = {
      ...existing,
      reason: 'just_this_one',
      learned: false,
    };
    const nextHistory = state.history.map((r, i) => (i === idx ? updated : r));
    return {
      nextState: { ...state, history: nextHistory, activeToastId: null },
      nextUserNudges: userWeightNudges,
      nextEma: emaTendencies,
      updatedRecord: updated,
    };
  }

  const dim = mapReasonToDimension(reason);
  if (!dim || existing.learned) {
    return {
      nextState: { ...state, activeToastId: null },
      nextUserNudges: userWeightNudges,
      nextEma: emaTendencies,
      updatedRecord: existing,
    };
  }

  const nextUserNudges = applyUserWeightNudge(userWeightNudges, dim, EXPLICIT_SESSION_NUDGE_DELTA);
  const nextEma = { ...emaTendencies };
  const prevEmaVal = nextEma[dim] ?? 0;
  const updatedEmaVal = clampEma(prevEmaVal + DAMPED_PERSISTENT_EMA_DELTA);
  const actualEmaDelta = Number((updatedEmaVal - prevEmaVal).toFixed(4));
  nextEma[dim] = updatedEmaVal;

  const updated: EliminationRecord = {
    ...existing,
    reason,
    learned: true,
    appliedDimension: dim,
    sessionNudgeDelta: EXPLICIT_SESSION_NUDGE_DELTA,
    emaDelta: actualEmaDelta,
  };
  const nextHistory = state.history.map((r, i) => (i === idx ? updated : r));

  return {
    nextState: { ...state, history: nextHistory, activeToastId: null },
    nextUserNudges,
    nextEma,
    updatedRecord: updated,
  };
}

/**
 * 1-Tap Undo: restores the dismissed tile into the spatial neighborhood AND
 * cleanly rolls back any session nudge and persistent EMA delta it wrote.
 */
export function undoEliminationRecord(params: {
  state: EliminationEngineState;
  recordId?: string;
  userWeightNudges: Record<SalienceDimensionKey, number>;
  emaTendencies: Record<SalienceDimensionKey, number>;
}): {
  nextState: EliminationEngineState;
  nextUserNudges: Record<SalienceDimensionKey, number>;
  nextEma: Record<SalienceDimensionKey, number>;
  restoredRecord: EliminationRecord | null;
} {
  const { state, recordId, userWeightNudges, emaTendencies } = params;
  const target = recordId
    ? state.history.find((r) => r.id === recordId)
    : state.history[state.history.length - 1];
  if (!target) {
    return {
      nextState: { ...state, activeToastId: null },
      nextUserNudges: userWeightNudges,
      nextEma: emaTendencies,
      restoredRecord: null,
    };
  }

  let nextUserNudges = { ...userWeightNudges };
  const nextEma = { ...emaTendencies };

  if (target.learned && target.appliedDimension) {
    const dim = target.appliedDimension;
    nextUserNudges = applyUserWeightNudge(nextUserNudges, dim, -target.sessionNudgeDelta);
    nextEma[dim] = clampEma((nextEma[dim] ?? 0) - target.emaDelta);
  }

  return {
    nextState: {
      sessionEliminatedIds: state.sessionEliminatedIds.filter((id) => id !== target.itemId),
      history: state.history.filter((r) => r.id !== target.id),
      activeToastId: null,
    },
    nextUserNudges,
    nextEma,
    restoredRecord: target,
  };
}
