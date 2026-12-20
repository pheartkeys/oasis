import type { ProviderId } from './accountStore';

export interface RateLimitWindow {
  label: string;
  windowMinutes: number;
  remainingPct: number; // 0..100
  resetsAt: number; // epoch ms
}

export interface PooledAccountCandidate {
  accountId: string;
  provider: ProviderId;
  model: string;
  windows: RateLimitWindow[];
  activeAgents: number;
  disabled?: boolean;
}

export interface BackupModelTarget {
  provider: ProviderId;
  model: string;
}

export type PoolStrategy = 'fillFirst' | 'spread';

export interface PoolSelectionResult {
  selected: PooledAccountCandidate | null;
  usedFailover: boolean;
  migratedFromCurrent: boolean;
  reason: string;
}

/**
 * Required reserve floor by window length:
 * - 15% reserve for windows <= 1440 mins (e.g. 5h / daily)
 * - 5% reserve for windows > 1440 mins (e.g. weekly / monthly)
 */
export function getReservePctForWindow(windowMinutes: number): number {
  return windowMinutes <= 1440 ? 15 : 5;
}

export function isAccountUsable(candidate: PooledAccountCandidate): boolean {
  if (candidate.disabled) return false;
  if (candidate.windows.length === 0) return true;
  return candidate.windows.every(
    (w) => w.remainingPct >= getReservePctForWindow(w.windowMinutes),
  );
}

export function getMinHeadroomPct(candidate: PooledAccountCandidate): number {
  if (candidate.windows.length === 0) return 100;
  return Math.min(...candidate.windows.map((w) => w.remainingPct));
}

export function getSpreadScore(candidate: PooledAccountCandidate): number {
  const hMin = getMinHeadroomPct(candidate);
  return hMin / (Math.max(0, candidate.activeAgents) + 1);
}

function getLongestWindowReset(candidate: PooledAccountCandidate): number {
  if (candidate.windows.length === 0) return Number.MAX_SAFE_INTEGER;
  let longest = candidate.windows[0];
  for (const w of candidate.windows) {
    if (w.windowMinutes > longest.windowMinutes) {
      longest = w;
    }
  }
  return longest.resetsAt;
}

function selectWithinProvider(
  candidates: PooledAccountCandidate[],
  strategy: PoolStrategy,
  currentAccountId?: string,
): { chosen: PooledAccountCandidate | null; migrated: boolean; reason: string } {
  const usable = candidates.filter(isAccountUsable);
  if (usable.length === 0) {
    return { chosen: null, migrated: false, reason: 'All accounts below reserve floor' };
  }

  if (strategy === 'fillFirst') {
    // Pick usable account with earliest-resetting longest window to drain soonest-expiring quota first
    const sorted = [...usable].sort((a, b) => {
      const resetDiff = getLongestWindowReset(a) - getLongestWindowReset(b);
      if (resetDiff !== 0) return resetDiff;
      return a.accountId.localeCompare(b.accountId);
    });
    const best = sorted[0];
    return {
      chosen: best,
      migrated: Boolean(currentAccountId && currentAccountId !== best.accountId),
      reason: `fillFirst selected ${best.accountId} (earliest longest-window reset)`,
    };
  }

  // Spread strategy: H_min / (N_agents + 1) with 1.25x hysteresis gain required to migrate
  const sortedByScore = [...usable].sort((a, b) => {
    const scoreDiff = getSpreadScore(b) - getSpreadScore(a);
    if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
    return a.accountId.localeCompare(b.accountId);
  });

  const best = sortedByScore[0];
  const current = currentAccountId
    ? usable.find((c) => c.accountId === currentAccountId)
    : undefined;

  if (current && current.accountId !== best.accountId) {
    const currentScore = getSpreadScore(current);
    const bestScore = getSpreadScore(best);
    if (bestScore < currentScore * 1.25) {
      return {
        chosen: current,
        migrated: false,
        reason: `spread retained ${current.accountId} (best ${bestScore.toFixed(1)} < 1.25x current ${currentScore.toFixed(1)})`,
      };
    }
    return {
      chosen: best,
      migrated: true,
      reason: `spread migrated to ${best.accountId} (${bestScore.toFixed(1)} >= 1.25x ${currentScore.toFixed(1)})`,
    };
  }

  return {
    chosen: best,
    migrated: false,
    reason: `spread selected ${best.accountId} (score ${getSpreadScore(best).toFixed(1)})`,
  };
}

/**
 * Selects the optimal account for a primary provider using `fillFirst` or `spread`,
 * with automatic cross-provider `backupModels` failover when primary quota is exhausted.
 */
export function selectPooledAccount(params: {
  primaryProvider: ProviderId;
  strategy: PoolStrategy;
  allCandidates: PooledAccountCandidate[];
  currentAccountId?: string;
  backupModels?: BackupModelTarget[];
}): PoolSelectionResult {
  const primaryPool = params.allCandidates.filter((c) => c.provider === params.primaryProvider);
  const primaryRes = selectWithinProvider(primaryPool, params.strategy, params.currentAccountId);

  if (primaryRes.chosen) {
    return {
      selected: primaryRes.chosen,
      usedFailover: false,
      migratedFromCurrent: primaryRes.migrated,
      reason: primaryRes.reason,
    };
  }

  // Cross-provider failover through backupModels in priority order
  for (const backup of params.backupModels ?? []) {
    const backupPool = params.allCandidates.filter((c) => c.provider === backup.provider);
    const backupRes = selectWithinProvider(backupPool, params.strategy);
    if (backupRes.chosen) {
      return {
        selected: { ...backupRes.chosen, model: backup.model },
        usedFailover: true,
        migratedFromCurrent: true,
        reason: `Primary ${params.primaryProvider} exhausted -> failed over to ${backup.provider}/${backup.model} (${backupRes.chosen.accountId})`,
      };
    }
  }

  return {
    selected: null,
    usedFailover: false,
    migratedFromCurrent: false,
    reason: `No usable accounts on ${params.primaryProvider} or backup models`,
  };
}

/**
 * Phase 6C Opportunity- & Archetype-Weighted Frontier Quota Reserve Guard:
 * Protects a 20% Tier Z frontier reserve for high-urgency opportunities
 * (crisis_triage Audibles, >=500 expiring Abound points, $400+ savings, or live Closing Rooms).
 */
export function evaluateFrontierReservePolicy(params: {
  frontierRemainingPct: number;
  isHighUrgencyOpportunity: boolean;
  requestedTier: 'tier_0_reflex_zero' | 'tier_x_gem2_jev_extract' | 'tier_y_small_fast' | 'tier_z_frontier_reasoning';
}): {
  approvedTier: 'tier_0_reflex_zero' | 'tier_x_gem2_jev_extract' | 'tier_y_small_fast' | 'tier_z_frontier_reasoning';
  reserveProtected: boolean;
  downgraded: boolean;
  reason: string;
} {
  if (params.requestedTier !== 'tier_z_frontier_reasoning') {
    return {
      approvedTier: params.requestedTier,
      reserveProtected: false,
      downgraded: false,
      reason: 'Non-frontier tier unaffected by 20% frontier reserve.',
    };
  }
  if (params.frontierRemainingPct < 25 && !params.isHighUrgencyOpportunity) {
    return {
      approvedTier: 'tier_y_small_fast',
      reserveProtected: true,
      downgraded: true,
      reason: `Frontier headroom ${params.frontierRemainingPct}% < 25%; downgraded low-ROI task to Tier Y to protect 20% crisis reserve.`,
    };
  }
  return {
    approvedTier: 'tier_z_frontier_reasoning',
    reserveProtected: params.frontierRemainingPct <= 20,
    downgraded: false,
    reason: params.isHighUrgencyOpportunity
      ? 'High-urgency opportunity cleared for frontier execution.'
      : 'Frontier pool headroom healthy (>=25%).',
  };
}
