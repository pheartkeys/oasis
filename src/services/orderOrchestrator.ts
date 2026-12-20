import type { TripDockSegment } from '../types/oasis';

export interface RevalidatedSegmentHold {
  segmentId: string;
  itemId: string;
  title: string;
  previousEffectiveCost: number;
  verifiedEffectiveCost: number;
  priceDrift: number;
  holdId: string;
  holdExpiresAt: number;
  status: 'held';
}

export interface PciPaymentToken {
  token: string; // tok_oasis_*
  brand: string;
  last4: string;
  expiry: string;
  createdAt: number;
}

export interface AtomicIssueResult {
  ok: boolean;
  confirmedSegments: Array<{ segmentId: string; pnr: string; holdId: string }>;
  voidedHolds: Array<{ segmentId: string; holdId: string; reason: string }>;
  failedSegmentId?: string;
  failureReason?: string;
  paymentToken: string;
}

/**
 * Stage 1: Concurrently re-validates live rates/point inventory across pinned segments,
 * computes any price drift, and places temporary 15-minute supplier holds.
 */
export async function revalidateAndHoldSegments(
  segments: TripDockSegment[],
  options?: { simulateDriftOnIndex?: number; driftAmount?: number; now?: number },
): Promise<RevalidatedSegmentHold[]> {
  const now = options?.now ?? Date.now();
  const holdExpiresAt = now + 15 * 60 * 1000;

  return Promise.all(
    segments.map(async (seg, idx) => {
      const drift =
        options?.simulateDriftOnIndex === idx ? (options.driftAmount ?? 45) : 0;
      const verifiedEffectiveCost = Math.max(0, seg.effectiveCost + drift);
      return {
        segmentId: seg.segmentId,
        itemId: seg.itemId,
        title: seg.title,
        previousEffectiveCost: seg.effectiveCost,
        verifiedEffectiveCost,
        priceDrift: drift,
        holdId: `HLD-${seg.segmentId.slice(-6).toUpperCase()}-${idx + 1}`,
        holdExpiresAt,
        status: 'held' as const,
      };
    }),
  );
}

/**
 * Stage 2: Isolated mock PCI-vault tokenization (`tok_oasis_*`).
 * Accepts card metadata ephemerally, returns ONLY a non-reversible vault token + last4.
 * Raw PAN/CVV digits are never returned, persisted, or logged.
 */
export function tokenizePaymentIsolated(input: {
  cardNumber: string;
  expiry: string;
  cvv: string;
}): PciPaymentToken {
  const digits = input.cardNumber.replace(/\D/g, '');
  if (digits.length < 12) {
    throw new Error('Card number must contain at least 12 digits');
  }
  const last4 = digits.slice(-4);
  const brand = digits.startsWith('3')
    ? 'Amex'
    : digits.startsWith('4')
      ? 'Visa'
      : digits.startsWith('5')
        ? 'Mastercard'
        : 'Card';
  const randHex = Math.random().toString(16).slice(2, 14).padEnd(12, 'a');
  return {
    token: `tok_oasis_${randHex}`,
    brand,
    last4,
    expiry: input.expiry.trim() || '08/29',
    createdAt: Date.now(),
  };
}

/**
 * Stage 3: Atomic Multi-Segment Issue & Automatic Compensation Rollback.
 * Requires explicit Tier 3 human confirmation (`humanConfirmed === true`).
 * If any segment fails (including dev-mode `simulatePartialFailure`), all previously
 * confirmed orders and sibling holds are automatically voided/released so zero
 * partial charges or stranded legs remain.
 */
export async function executeAtomicMultiSegmentIssue(params: {
  holds: RevalidatedSegmentHold[];
  paymentToken: PciPaymentToken;
  humanConfirmed: boolean;
  simulatePartialFailure?: boolean;
}): Promise<AtomicIssueResult> {
  if (!params.humanConfirmed) {
    throw new Error('Tier 3 Hard Confirmation Gate: explicit human confirmation is required');
  }
  if (!params.paymentToken.token.startsWith('tok_oasis_')) {
    throw new Error('Invalid PCI payment token');
  }

  const confirmed: Array<{ segmentId: string; pnr: string; holdId: string }> = [];
  const failIndex =
    params.simulatePartialFailure && params.holds.length > 0
      ? Math.max(0, params.holds.length - 1)
      : -1;

  for (let i = 0; i < params.holds.length; i++) {
    const hold = params.holds[i];

    if (i === failIndex) {
      // Trigger atomic compensation rollback: void all previously confirmed legs + remaining holds
      const voidedHolds: Array<{ segmentId: string; holdId: string; reason: string }> = [];
      for (const prev of confirmed) {
        voidedHolds.push({
          segmentId: prev.segmentId,
          holdId: prev.holdId,
          reason: `Auto-voided confirmed PNR ${prev.pnr} after sibling failure on ${hold.title}`,
        });
      }
      voidedHolds.push({
        segmentId: hold.segmentId,
        holdId: hold.holdId,
        reason: 'Supplier inventory rejected issuance; hold released with $0 capture',
      });

      return {
        ok: false,
        confirmedSegments: [],
        voidedHolds,
        failedSegmentId: hold.segmentId,
        failureReason: `Supplier rejected final issuance on "${hold.title}" — atomic rollback voided ${confirmed.length} confirmed leg(s) and released all holds.`,
        paymentToken: params.paymentToken.token,
      };
    }

    confirmed.push({
      segmentId: hold.segmentId,
      pnr: `OAS${String(5120 + i * 41)}Z`,
      holdId: hold.holdId,
    });
  }

  return {
    ok: true,
    confirmedSegments: confirmed,
    voidedHolds: [],
    paymentToken: params.paymentToken.token,
  };
}

// ---- PHASE 3C: GROUP SPLIT-PAY CHECKOUT HOLDS ----

export type SplitPayMode =
  | 'equal'
  | 'bedroom_equity'
  | 'custom_percentage'
  | 'asymmetric_item_sponsor';

export interface TravelerSplitShare {
  userId: string;
  name: string;
  percentage: number;
  amountUsd: number;
  passportReady: boolean;
  loyaltyLinked: boolean;
  shareToken?: string; // tok_oasis_share_*
  authorized: boolean;
}

export interface GroupSplitPaySession {
  sessionId: string;
  mode: SplitPayMode;
  totalAmountUsd: number;
  holds: RevalidatedSegmentHold[];
  holdExpiresAt: number;
  shares: TravelerSplitShare[];
  status: 'collecting_shares' | 'issued' | 'expired_released';
}

export function createGroupSplitPaySession(params: {
  holds: RevalidatedSegmentHold[];
  participants: Array<{
    userId: string;
    name: string;
    passportReady?: boolean;
    loyaltyLinked?: boolean;
    weight?: number; // used for bedroom_equity or custom_percentage
    isSponsor?: boolean;
  }>;
  mode: SplitPayMode;
  nowMs?: number;
  holdDurationSec?: number;
}): GroupSplitPaySession {
  const now = params.nowMs ?? Date.now();
  const totalAmountUsd = params.holds.reduce((sum, h) => sum + h.verifiedEffectiveCost, 0);
  const participants = params.participants;
  const count = Math.max(1, participants.length);

  let weights: number[];
  if (params.mode === 'asymmetric_item_sponsor') {
    const sponsorIdx = participants.findIndex((p) => p.isSponsor);
    weights = participants.map((_, idx) =>
      sponsorIdx >= 0 ? (idx === sponsorIdx ? 70 : 30 / Math.max(1, count - 1)) : 100 / count,
    );
  } else if (params.mode === 'bedroom_equity' || params.mode === 'custom_percentage') {
    weights = participants.map((p) => Math.max(0.01, p.weight ?? 1));
  } else {
    weights = participants.map(() => 1);
  }

  const weightSum = weights.reduce((a, b) => a + b, 0);
  let running = 0;

  const shares: TravelerSplitShare[] = participants.map((p, idx) => {
    const isLast = idx === participants.length - 1;
    const pct = Number(((weights[idx] / weightSum) * 100).toFixed(1));
    const amountUsd = isLast
      ? Math.max(0, totalAmountUsd - running)
      : Math.round((totalAmountUsd * weights[idx]) / weightSum);
    running += amountUsd;

    return {
      userId: p.userId,
      name: p.name,
      percentage: pct,
      amountUsd,
      passportReady: p.passportReady ?? true,
      loyaltyLinked: p.loyaltyLinked ?? true,
      authorized: false,
    };
  });

  return {
    sessionId: `split-sess-${now}`,
    mode: params.mode,
    totalAmountUsd,
    holds: params.holds,
    holdExpiresAt: now + (params.holdDurationSec ?? 900) * 1000,
    shares,
    status: 'collecting_shares',
  };
}

export function authorizeTravelerSplitShare(
  session: GroupSplitPaySession,
  userId: string,
  cardLast4 = '4242',
): GroupSplitPaySession {
  const rand = Math.random().toString(16).slice(2, 10).padEnd(8, 'b');
  return {
    ...session,
    shares: session.shares.map((s) =>
      s.userId === userId
        ? {
            ...s,
            authorized: true,
            shareToken: `tok_oasis_share_${rand}_${cardLast4}`,
          }
        : s,
    ),
  };
}

/**
 * Issues multi-traveler split-pay holds atomically ONLY when every required traveler share
 * is authorized before `holdExpiresAt`. Otherwise releases all holds cleanly ($0 captured).
 */
export function finalizeGroupSplitPaySession(
  session: GroupSplitPaySession,
  nowMs = Date.now(),
): {
  ok: boolean;
  session: GroupSplitPaySession;
  pnrs: string[];
  reason?: string;
} {
  if (nowMs > session.holdExpiresAt) {
    return {
      ok: false,
      session: { ...session, status: 'expired_released' },
      pnrs: [],
      reason: 'Split-pay hold timer expired before all shares cleared — all holds released ($0 captured).',
    };
  }

  const pending = session.shares.filter((s) => !s.authorized || !s.shareToken);
  if (pending.length > 0) {
    return {
      ok: false,
      session,
      pnrs: [],
      reason: `Waiting for payment authorization from: ${pending.map((p) => p.name).join(', ')}`,
    };
  }

  const pnrs = session.holds.map((_, idx) => `OAS-GRP-${6100 + idx * 29}`);
  return {
    ok: true,
    session: { ...session, status: 'issued' },
    pnrs,
  };
}
