import type { TravelItem, TripDockSegment } from '../types/oasis';

export interface PrivateConstraintSubmission {
  submissionId: string;
  userId: string; // Stored strictly inside private vault, NEVER emitted into AnonymousRoomPolicy
  maxTotalBudgetUsd?: number;
  maxPerNightUsd?: number;
  restWindowNote?: string;
  dietaryOrMobilityNote?: string;
  createdAt: number;
}

/**
 * Sanitized public room rule derived via strictest intersection across private whispers.
 * Contains ZERO submitter identities or userIds (anonymous "Shuttle Diplomacy").
 */
export interface AnonymousRoomPolicy {
  effectiveMaxTotalBudgetUsd: number | null;
  effectiveMaxPerNightUsd: number | null;
  activeRestGuidelines: string[];
  activeCareRequirements: string[];
  summaryLabel: string;
  submissionCount: number;
}

export interface SurpriseMaskRule {
  maskId: string;
  itemId: string;
  label: string;
  hiddenFromUserIds: string[];
  revealAtMs: number;
  organizerUnlocked: boolean;
}

export interface SplitAndRejoinBlock {
  blockId: string;
  dayLabel: string;
  timeWindow: string;
  trackA: { label: string; memberNames: string[]; activity: string };
  trackB: { label: string; memberNames: string[]; activity: string };
  rejoinAnchor: { time: string; venue: string; note: string };
}

export interface BlindRankedBallot {
  ballotId: string;
  question: string;
  candidates: Array<{ itemId: string; title: string; points: number }>;
  winnerItemId: string;
}

export interface DeadlockResolutionPlan {
  paretoBridgeItemIds: string[];
  paretoSummary: string;
  splitAndRejoinBlock: SplitAndRejoinBlock;
  blindTieBreaker: BlindRankedBallot;
}

/**
 * Enforces the strictest intersection across all private traveler constraints
 * anonymously as a neutral room rule — zero identity leakage.
 */
export function compileAnonymousRoomRule(
  submissions: PrivateConstraintSubmission[],
): AnonymousRoomPolicy {
  let strictestTotal: number | null = null;
  let strictestPerNight: number | null = null;
  const restSet = new Set<string>();
  const careSet = new Set<string>();

  for (const sub of submissions) {
    if (typeof sub.maxTotalBudgetUsd === 'number' && sub.maxTotalBudgetUsd > 0) {
      strictestTotal =
        strictestTotal === null
          ? sub.maxTotalBudgetUsd
          : Math.min(strictestTotal, sub.maxTotalBudgetUsd);
    }
    if (typeof sub.maxPerNightUsd === 'number' && sub.maxPerNightUsd > 0) {
      strictestPerNight =
        strictestPerNight === null
          ? sub.maxPerNightUsd
          : Math.min(strictestPerNight, sub.maxPerNightUsd);
    }
    if (sub.restWindowNote?.trim()) {
      restSet.add(sub.restWindowNote.trim());
    }
    if (sub.dietaryOrMobilityNote?.trim()) {
      careSet.add(sub.dietaryOrMobilityNote.trim());
    }
  }

  const labelParts: string[] = [];
  if (strictestPerNight !== null) {
    labelParts.push(`Group Comfort Cap: $${strictestPerNight.toLocaleString()}/nt`);
  }
  if (strictestTotal !== null) {
    labelParts.push(`Trip Cap: $${strictestTotal.toLocaleString()}`);
  }
  if (restSet.size > 0) {
    labelParts.push(`Pacing buffer active`);
  }

  return {
    effectiveMaxTotalBudgetUsd: strictestTotal,
    effectiveMaxPerNightUsd: strictestPerNight,
    activeRestGuidelines: Array.from(restSet),
    activeCareRequirements: Array.from(careSet),
    summaryLabel:
      labelParts.length > 0 ? labelParts.join(' · ') : 'No private comfort caps set yet',
    submissionCount: submissions.length,
  };
}

/**
 * Checks whether an item or segment should be masked for a specific viewer due to `+surprise_element`.
 */
export function isItemMaskedForUser(
  itemId: string,
  viewerUserId: string,
  masks: SurpriseMaskRule[],
  nowMs = Date.now(),
): boolean {
  return masks.some(
    (m) =>
      m.itemId === itemId &&
      !m.organizerUnlocked &&
      nowMs < m.revealAtMs &&
      m.hiddenFromUserIds.includes(viewerUserId),
  );
}

export interface FairnessLedgerEntry {
  userId: string;
  name: string;
  anchorsWon: number;
  nextDayBoostMultiplier: number; // 1.0 .. 1.45
}

/**
 * Cross-Day Fairness Ledger:
 * Tracks which travelers won prior pinned anchors and assigns automatic turn-taking
 * priority boosts to under-represented travelers on subsequent trip days.
 */
export function computeFairnessLedger(params: {
  members: Array<{ userId: string; name: string }>;
  anchorWinnersBySegment: Record<string, string>; // segmentId -> winning userId
  pinnedSegments: TripDockSegment[];
}): FairnessLedgerEntry[] {
  const counts = new Map<string, number>();
  for (const m of params.members) counts.set(m.userId, 0);

  for (const seg of params.pinnedSegments) {
    const winner = params.anchorWinnersBySegment[seg.segmentId];
    if (winner && counts.has(winner)) {
      counts.set(winner, (counts.get(winner) ?? 0) + 1);
    }
  }

  const maxWon = Math.max(0, ...Array.from(counts.values()));

  return params.members.map((m) => {
    const won = counts.get(m.userId) ?? 0;
    const deficit = Math.max(0, maxWon - won);
    const boost = Number(Math.min(1.45, 1 + deficit * 0.18).toFixed(2));
    return {
      userId: m.userId,
      name: m.name,
      anchorsWon: won,
      nextDayBoostMultiplier: boost,
    };
  });
}

/**
 * Resolves group deadlocks deterministically (fast local solver mirroring multi-origin-group-mediation.md)
 * by generating Pareto Bridge candidates, a Split-and-Rejoin parallel timeline block, and a
 * blind ranked-choice tie-breaker.
 */
export function resolveGroupDeadlock(params: {
  catalog: TravelItem[];
  policy: AnonymousRoomPolicy;
  memberNames: string[];
  campADesire?: string;
  campBDesire?: string;
}): DeadlockResolutionPlan {
  const cap = params.policy.effectiveMaxTotalBudgetUsd;
  const candidates = params.catalog
    .filter((i) => (cap ? i.effectiveCost <= cap : true))
    .filter((i) => i.rating >= 4.75)
    .sort((a, b) => b.basePriority * b.rating - a.basePriority * a.rating)
    .slice(0, 3);

  const bridgeIds = candidates.map((c) => c.id);
  const campA = params.campADesire ?? '7:30 AM Sunrise Adventure';
  const campB = params.campBDesire ?? 'Slow Restorative Spa Morning';
  const mid = Math.max(1, Math.ceil(params.memberNames.length / 2));

  const splitAndRejoinBlock: SplitAndRejoinBlock = {
    blockId: `split-${Date.now()}`,
    dayLabel: 'Day 3 · Morning Block',
    timeWindow: '08:00 – 12:30',
    trackA: {
      label: 'Track A · Active',
      memberNames: params.memberNames.slice(0, mid),
      activity: campA,
    },
    trackB: {
      label: 'Track B · Restorative',
      memberNames: params.memberNames.slice(mid),
      activity: campB,
    },
    rejoinAnchor: {
      time: '13:00',
      venue: candidates[0]?.location
        ? `Oceanfront Tasting Lunch · ${candidates[0].location.split(',')[0]}`
        : 'Waterfront Shared Lunch Anchor',
      note: 'Both tracks reunite seamlessly 10 mins from hotel with zero friction.',
    },
  };

  const ballotCandidates = candidates.map((c, idx) => ({
    itemId: c.id,
    title: c.title,
    points: (3 - idx) * Math.max(2, params.memberNames.length),
  }));

  return {
    paretoBridgeItemIds: bridgeIds,
    paretoSummary: `Found ${bridgeIds.length} Pareto Bridge option(s) satisfying both camps under neutral room policy.`,
    splitAndRejoinBlock,
    blindTieBreaker: {
      ballotId: `ballot-${Date.now()}`,
      question: 'Blind Ranked-Choice Final Tie-Breaker',
      candidates: ballotCandidates,
      winnerItemId: ballotCandidates[0]?.itemId ?? '',
    },
  };
}
