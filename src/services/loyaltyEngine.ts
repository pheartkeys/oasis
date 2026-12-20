import {
  ABOUND_MAINTENANCE_COST_PER_PT,
  ABOUND_TIER_RULES,
} from './splitStayArbitrage';
import type {
  AboundTier,
  LoyaltyWalletState,
  PartnerOverlayState,
  PartnerPointBuckets,
  TravelItem,
} from '../types/oasis';

export interface FifoBurnBreakdown {
  pointsRequested: number;
  usedFromHolding: number;
  usedFromBanked: number;
  usedFromCurrent: number;
  usedFromBorrowed: number;
  totalCovered: number;
  shortfall: number;
  maintenanceOpportunityCostUsd: number;
  burnOrderSummary: string;
}

/**
 * Enforces strict MVC Abound FIFO point-bucket burn order:
 *   1. Holding Account (most restricted / 60d or 120d expiry)
 *   2. Expiring Banked Points
 *   3. Current Use Year Points
 *   4. Borrowable Next Year Points (or Cash Discount fallback)
 */
export function burnAboundPointsFifo(
  pointsRequested: number,
  buckets: PartnerPointBuckets,
): FifoBurnBreakdown {
  let remaining = Math.max(0, Math.round(pointsRequested));

  const holdingAvail = Math.max(0, buckets.holdingAccount ?? 0);
  const bankedAvail = Math.max(0, buckets.bankedExpiring ?? 0);
  const currentAvail = Math.max(0, buckets.currentUseYear ?? 0);
  const borrowAvail = Math.max(0, buckets.borrowableNextYear ?? 0);

  const usedFromHolding = Math.min(remaining, holdingAvail);
  remaining -= usedFromHolding;

  const usedFromBanked = Math.min(remaining, bankedAvail);
  remaining -= usedFromBanked;

  const usedFromCurrent = Math.min(remaining, currentAvail);
  remaining -= usedFromCurrent;

  const usedFromBorrowed = Math.min(remaining, borrowAvail);
  remaining -= usedFromBorrowed;

  const totalCovered = usedFromHolding + usedFromBanked + usedFromCurrent + usedFromBorrowed;
  const parts: string[] = [];
  if (usedFromHolding > 0) parts.push(`${usedFromHolding.toLocaleString()} Holding`);
  if (usedFromBanked > 0) parts.push(`${usedFromBanked.toLocaleString()} Banked`);
  if (usedFromCurrent > 0) parts.push(`${usedFromCurrent.toLocaleString()} Current`);
  if (usedFromBorrowed > 0) parts.push(`${usedFromBorrowed.toLocaleString()} Borrowed`);

  return {
    pointsRequested: Math.max(0, Math.round(pointsRequested)),
    usedFromHolding,
    usedFromBanked,
    usedFromCurrent,
    usedFromBorrowed,
    totalCovered,
    shortfall: remaining,
    maintenanceOpportunityCostUsd: Math.round(totalCovered * ABOUND_MAINTENANCE_COST_PER_PT),
    burnOrderSummary: parts.length > 0 ? parts.join(' → ') : 'Cash / Owner Discount',
  };
}

export interface BonvoyTradeWarning {
  ratio: number;
  estimatedBonvoyValuePerClubPt: number;
  maintenanceCostPerClubPt: number;
  dilutionPct: number;
  warningMessage: string;
}

/**
 * Evaluates Marriott Bonvoy conversion value dilution against the $0.8148/pt
 * Abound maintenance-fee baseline (45:1 to 75:1 by tier).
 */
export function evaluateBonvoyTradeDilution(
  memberTier: AboundTier,
  bonvoyPointValueUsd = 0.008,
): BonvoyTradeWarning {
  const rule = ABOUND_TIER_RULES[memberTier] ?? ABOUND_TIER_RULES.Executive;
  const yieldPerClubPt = Number((rule.bonvoyTradeRatio * bonvoyPointValueUsd).toFixed(4));
  const dilutionPct = Math.max(
    0,
    Math.round(((ABOUND_MAINTENANCE_COST_PER_PT - yieldPerClubPt) / ABOUND_MAINTENANCE_COST_PER_PT) * 100),
  );

  return {
    ratio: rule.bonvoyTradeRatio,
    estimatedBonvoyValuePerClubPt: yieldPerClubPt,
    maintenanceCostPerClubPt: ABOUND_MAINTENANCE_COST_PER_PT,
    dilutionPct,
    warningMessage:
      dilutionPct > 15
        ? `Bonvoy trade (${rule.bonvoyTradeRatio}:1 ≈ $${yieldPerClubPt.toFixed(2)}/Club pt) dilutes ~${dilutionPct}% vs. $${ABOUND_MAINTENANCE_COST_PER_PT}/pt dues — use only to salvage unbankable expiring points.`
        : `Bonvoy trade (${rule.bonvoyTradeRatio}:1) approaches break-even vs. $${ABOUND_MAINTENANCE_COST_PER_PT}/pt dues.`,
  };
}

export interface EffectiveCostBreakdown {
  rawPrice: number;
  effectiveCost: number;
  perkValueUsd: number;
  attributionNote: string;
  fifoBurn?: FifoBurnBreakdown;
  bonvoyWarning?: BonvoyTradeWarning;
}

/**
 * Computes itemized Effective Cost & perk value across Ring 1 (Abound Villas),
 * Ring 2 (Marriott Bonvoy Bridges), and Ring 3 (Open-Market inventory).
 */
export function computeLoyaltyEffectiveCost(
  item: TravelItem,
  wallet: LoyaltyWalletState,
  aboundOverlay?: PartnerOverlayState,
): EffectiveCostBreakdown {
  // Ring 1: Abound Club Villa with active MVC overlay
  if (item.ring === 1 && item.aboundVilla && aboundOverlay) {
    const tier = (aboundOverlay.memberTier as AboundTier) ?? 'Executive';
    const pts5Nts = item.aboundVilla.sunThuPtsPerNight * 5;
    const fifo = burnAboundPointsFifo(pts5Nts, aboundOverlay.pointBuckets ?? {});
    const marginalTax = item.aboundVilla.marginalTaxPerNight * 5;
    const shortfallCash = Math.round(fifo.shortfall * ABOUND_MAINTENANCE_COST_PER_PT);
    const effectiveCost = marginalTax + shortfallCash;
    const bonvoyWarning = evaluateBonvoyTradeDilution(tier);
    return {
      rawPrice: item.price,
      effectiveCost,
      perkValueUsd: Math.max(0, item.price - effectiveCost),
      attributionNote:
        fifo.usedFromHolding > 0
          ? `Abound Villa · Holding Rescue (${fifo.burnOrderSummary})`
          : `Abound Villa · ${tier.replace('_', ' ')} (${fifo.burnOrderSummary})`,
      fifoBurn: fifo,
      bonvoyWarning,
    };
  }

  // Ring 2: Marriott Bonvoy Sister Bridge
  if (item.ring === 2 && item.bonvoyBridge) {
    const hasElite =
      Boolean(aboundOverlay) || /platinum|titanium|ambassador/i.test(wallet.hotelStatus);
    const breakfastCredit = hasElite && item.bonvoyBridge.eliteBreakfastIncluded ? 140 : 0;
    const fnaCredit = wallet.freeNightAwards > 0 ? Math.min(450, Math.round(item.price * 0.25)) : 0;
    const cardCredit = wallet.cards.some((c) => /sapphire|platinum|brilliant/i.test(c)) ? 100 : 0;
    const perkValue = breakfastCredit + fnaCredit + cardCredit;
    const effectiveCost = Math.max(80, Math.min(item.effectiveCost, item.price - perkValue));
    return {
      rawPrice: item.price,
      effectiveCost,
      perkValueUsd: Math.max(0, item.price - effectiveCost),
      attributionNote: hasElite
        ? `Bonvoy Bridge · Linked Elite Breakfast & 5th-Night-Free`
        : `Bonvoy Bridge · ${item.bonvoyBridge.pointsPerNight.toLocaleString()} pts/nt`,
    };
  }

  // Ring 3: Open-Market with Credit Card & Travel Loyalty credits
  const cardBoost = wallet.cards.length >= 2 ? 120 : wallet.cards.length === 1 ? 60 : 0;
  const creditOffset = Math.min(wallet.annualCreditsRemaining, Math.round(item.price * 0.12));
  const effectiveCost = Math.max(60, Math.min(item.effectiveCost, item.price - cardBoost - creditOffset));
  return {
    rawPrice: item.price,
    effectiveCost,
    perkValueUsd: Math.max(0, item.price - effectiveCost),
    attributionNote:
      wallet.cards.length > 0
        ? `${wallet.cards[0]} perks (-$${Math.max(0, item.price - effectiveCost).toLocaleString()})`
        : 'Open-market rate',
  };
}
