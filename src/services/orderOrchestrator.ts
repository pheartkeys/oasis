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
