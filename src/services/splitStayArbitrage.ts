import type { AboundTier, TravelItem } from '../types/oasis';

export const ABOUND_MAINTENANCE_COST_PER_PT = 0.8148;

export interface AboundTierRule {
  tier: AboundTier;
  label: string;
  annualPointsLabel: string;
  linkedBonvoyStatus: 'Bonvoy_Gold' | 'Bonvoy_Platinum' | 'Bonvoy_Titanium';
  ownerCashDiscountPct: number; // 25%..50%
  lastMinutePointDiscountPct: number; // 0%..50% within 30-60d
  bankingDeadlineDaysBeforeEnd: number; // 6mo (~180d) down to 14d
  bonvoyTradeRatio: number; // 45:1 .. 75:1
  bonvoyTradeCapPct: number;
  holdingAccountWindowDays: number; // 60d (120d for Pinnacle)
}

export const ABOUND_TIER_RULES: Record<AboundTier, AboundTierRule> = {
  Owner: {
    tier: 'Owner',
    label: 'Owner',
    annualPointsLabel: '< 4,000 pts',
    linkedBonvoyStatus: 'Bonvoy_Gold',
    ownerCashDiscountPct: 25,
    lastMinutePointDiscountPct: 0,
    bankingDeadlineDaysBeforeEnd: 180,
    bonvoyTradeRatio: 45,
    bonvoyTradeCapPct: 50,
    holdingAccountWindowDays: 60,
  },
  Select: {
    tier: 'Select',
    label: 'Select',
    annualPointsLabel: '4,000–6,999 pts',
    linkedBonvoyStatus: 'Bonvoy_Platinum',
    ownerCashDiscountPct: 25,
    lastMinutePointDiscountPct: 25,
    bankingDeadlineDaysBeforeEnd: 180,
    bonvoyTradeRatio: 45,
    bonvoyTradeCapPct: 50,
    holdingAccountWindowDays: 60,
  },
  Executive: {
    tier: 'Executive',
    label: 'Executive',
    annualPointsLabel: '7,000–9,999 pts',
    linkedBonvoyStatus: 'Bonvoy_Platinum',
    ownerCashDiscountPct: 30,
    lastMinutePointDiscountPct: 30,
    bankingDeadlineDaysBeforeEnd: 120,
    bonvoyTradeRatio: 50,
    bonvoyTradeCapPct: 65,
    holdingAccountWindowDays: 60,
  },
  Presidential: {
    tier: 'Presidential',
    label: 'Presidential',
    annualPointsLabel: '10,000–14,999 pts',
    linkedBonvoyStatus: 'Bonvoy_Titanium',
    ownerCashDiscountPct: 35,
    lastMinutePointDiscountPct: 35,
    bankingDeadlineDaysBeforeEnd: 120,
    bonvoyTradeRatio: 55,
    bonvoyTradeCapPct: 65,
    holdingAccountWindowDays: 60,
  },
  Chairmans_Club: {
    tier: 'Chairmans_Club',
    label: "Chairman's Club",
    annualPointsLabel: '15,000–29,999 pts',
    linkedBonvoyStatus: 'Bonvoy_Titanium',
    ownerCashDiscountPct: 40,
    lastMinutePointDiscountPct: 40,
    bankingDeadlineDaysBeforeEnd: 60,
    bonvoyTradeRatio: 55,
    bonvoyTradeCapPct: 75,
    holdingAccountWindowDays: 60,
  },
  Reserve: {
    tier: 'Reserve',
    label: 'Reserve (2026+)',
    annualPointsLabel: '30,000–49,999 pts',
    linkedBonvoyStatus: 'Bonvoy_Titanium',
    ownerCashDiscountPct: 45,
    lastMinutePointDiscountPct: 45,
    bankingDeadlineDaysBeforeEnd: 30,
    bonvoyTradeRatio: 65,
    bonvoyTradeCapPct: 85,
    holdingAccountWindowDays: 60,
  },
  Pinnacle: {
    tier: 'Pinnacle',
    label: 'Pinnacle (2026+)',
    annualPointsLabel: '50,000+ pts',
    linkedBonvoyStatus: 'Bonvoy_Titanium',
    ownerCashDiscountPct: 50,
    lastMinutePointDiscountPct: 50,
    bankingDeadlineDaysBeforeEnd: 14,
    bonvoyTradeRatio: 75,
    bonvoyTradeCapPct: 100,
    holdingAccountWindowDays: 120,
  },
};

export interface SplitStayComparisonOption {
  id: 'pure_club_points' | 'same_resort_cash_bridge' | 'bonvoy_weekend_bridge';
  title: string;
  subtitle: string;
  clubPointsRequired: number;
  clubPointsSavedVsPure: number;
  bonvoyPointsRequired: number;
  outOfPocketCash: number;
  maintenanceOpportunityCost: number;
  roomMoveRequired: boolean;
  highlightBadge: string;
}

/**
 * Computes the 3-way MVC Abound Sun–Thu Arbitrage & Weekend Split-Stay comparison
 * for a 7-night (5 Sun–Thu + 2 Fri–Sat) stay at a Ring 1 Club Villa.
 */
export function computeVillaSplitStayArbitrage(
  item: TravelItem,
  memberTier: AboundTier = 'Executive',
  layoutMultiplier = 1, // Studio=0.72, 1BR=1.0, 2BR Lock-Off=1.35
): SplitStayComparisonOption[] {
  const villa = item.aboundVilla;
  if (!villa) return [];

  const rule = ABOUND_TIER_RULES[memberTier] ?? ABOUND_TIER_RULES.Executive;
  const sunThu5Nts = Math.round(villa.sunThuPtsPerNight * 5 * layoutMultiplier);
  const friSat2Nts = Math.round(villa.friSatPtsPerNight * 2 * layoutMultiplier);
  const purePoints = sunThu5Nts + friSat2Nts;
  const tax7Nts = Math.round(villa.marginalTaxPerNight * 7);
  const tax5Nts = Math.round(villa.marginalTaxPerNight * 5);

  // Option A: Pure Club Points (7 nights, zero room move)
  const optionA: SplitStayComparisonOption = {
    id: 'pure_club_points',
    title: 'Option A · Pure Club Points (7 Nts)',
    subtitle: 'All 7 nights on Abound Club Points · Zero room move',
    clubPointsRequired: purePoints,
    clubPointsSavedVsPure: 0,
    bonvoyPointsRequired: 0,
    outOfPocketCash: tax7Nts,
    maintenanceOpportunityCost: Math.round(purePoints * ABOUND_MAINTENANCE_COST_PER_PT),
    roomMoveRequired: false,
    highlightBadge: 'No Room Move',
  };

  // Option B: Same-Resort Owner Cash Bridge (Sun-Thu Points + Fri-Sat Owner Rental Discount)
  const weekendRack2Nts = Math.round(villa.cashRackRateFriSat * 2 * layoutMultiplier);
  const discountedWeekendCash = Math.round(
    weekendRack2Nts * (1 - rule.ownerCashDiscountPct / 100),
  );
  const optionB: SplitStayComparisonOption = {
    id: 'same_resort_cash_bridge',
    title: `Option B · Same-Resort Cash Bridge (${rule.ownerCashDiscountPct}% Off)`,
    subtitle: `5 nts Sun–Thu Club Points + 2 nts Fri–Sat ${rule.label} Owner Rental Discount`,
    clubPointsRequired: sunThu5Nts,
    clubPointsSavedVsPure: friSat2Nts,
    bonvoyPointsRequired: 0,
    outOfPocketCash: tax5Nts + discountedWeekendCash,
    maintenanceOpportunityCost: Math.round(sunThu5Nts * ABOUND_MAINTENANCE_COST_PER_PT),
    roomMoveRequired: false,
    highlightBadge: `Saves ${friSat2Nts.toLocaleString()} Club pts`,
  };

  // Option C: Bonvoy Weekend Bridge (5 nts Sun-Thu Club Villa + 2 nts nearby Bonvoy sister hotel)
  const bonvoy2Nts = villa.nearbyBonvoyPtsPerNight * 2;
  const optionC: SplitStayComparisonOption = {
    id: 'bonvoy_weekend_bridge',
    title: 'Option C · Bonvoy Weekend Bridge',
    subtitle: `5 nts Sun–Thu Villa + 2 nts at ${villa.nearbyBonvoyHotelName} (${rule.linkedBonvoyStatus.replace('_', ' ')})`,
    clubPointsRequired: sunThu5Nts,
    clubPointsSavedVsPure: friSat2Nts,
    bonvoyPointsRequired: bonvoy2Nts,
    outOfPocketCash: tax5Nts,
    maintenanceOpportunityCost: Math.round(sunThu5Nts * ABOUND_MAINTENANCE_COST_PER_PT),
    roomMoveRequired: true,
    highlightBadge: `Linked ${rule.linkedBonvoyStatus.replace('Bonvoy_', '')} Breakfast`,
  };

  return [optionA, optionB, optionC];
}
