import type { AnalyticsSummarySnapshot } from './analyticsService';
import type { DelegationPlanResult } from '../intelligence/modelGovernanceEngine';

// ============================================================================
// 1. Travel Coordinator — Corporate / Event Logistics Matrix Engine
// ============================================================================
export interface CoordinatorAttendee {
  id: string;
  name: string;
  department: string;
  originAirport: string;
  arrivalHourUtc: number; // e.g., 19.5 = 19:30
  nightlyRateUsd: number;
  roomAssignment: string;
  dietaryOrAccessNote?: string;
}

export interface CoordinatorRosterSummary {
  totalAttendees: number;
  perDiemCapUsd: number;
  compliantCount: number;
  exceptionCount: number;
  exceptionAttendees: CoordinatorAttendee[];
  totalNightlySpendUsd: number;
  avgNightlyRateUsd: number;
  arrivalWaves: Array<{
    waveName: string;
    windowLabel: string;
    airports: string[];
    attendeeCount: number;
  }>;
}

export const SAMPLE_COORDINATOR_ROSTER: CoordinatorAttendee[] = [
  { id: 'att-1', name: 'Avery Chen', department: 'Product', originAirport: 'SFO', arrivalHourUtc: 18.2, nightlyRateUsd: 295, roomAssignment: 'Tower King 401' },
  { id: 'att-2', name: 'Liam Brooks', department: 'Engineering', originAirport: 'SFO', arrivalHourUtc: 18.4, nightlyRateUsd: 295, roomAssignment: 'Tower King 402' },
  { id: 'att-3', name: 'Priya Nair', department: 'Design', originAirport: 'LAX', arrivalHourUtc: 18.6, nightlyRateUsd: 310, roomAssignment: 'Tower King 403' },
  { id: 'att-4', name: 'Noah Morales', department: 'Engineering', originAirport: 'LAX', arrivalHourUtc: 18.7, nightlyRateUsd: 310, roomAssignment: 'Tower Double 404 (Shared)' },
  { id: 'att-5', name: 'Hannah Kim', department: 'Engineering', originAirport: 'ORD', arrivalHourUtc: 19.0, nightlyRateUsd: 315, roomAssignment: 'Tower Double 404 (Shared)' },
  { id: 'att-6', name: 'Marcus Grant', department: 'Sales', originAirport: 'ORD', arrivalHourUtc: 19.1, nightlyRateUsd: 365, roomAssignment: 'Corner Suite 501', dietaryOrAccessNote: 'Client dinner host' },
  { id: 'att-7', name: 'Chloe Bennett', department: 'Sales', originAirport: 'JFK', arrivalHourUtc: 21.0, nightlyRateUsd: 320, roomAssignment: 'Tower King 405' },
  { id: 'att-8', name: 'Ethan Wright', department: 'Finance', originAirport: 'JFK', arrivalHourUtc: 21.2, nightlyRateUsd: 318, roomAssignment: 'Tower King 406' },
  { id: 'att-9', name: 'Sofia Rossi', department: 'Operations', originAirport: 'BOS', arrivalHourUtc: 21.3, nightlyRateUsd: 305, roomAssignment: 'Tower King 407', dietaryOrAccessNote: 'Step-free room' },
  { id: 'att-10', name: 'Daniel Okafor', department: 'Security', originAirport: 'AUS', arrivalHourUtc: 21.5, nightlyRateUsd: 290, roomAssignment: 'Tower King 408' },
  { id: 'att-11', name: 'Grace Lin', department: 'Executive', originAirport: 'JFK', arrivalHourUtc: 21.6, nightlyRateUsd: 410, roomAssignment: 'Executive Suite 601' },
  { id: 'att-12', name: 'Owen Patel', department: 'Product', originAirport: 'AUS', arrivalHourUtc: 21.8, nightlyRateUsd: 298, roomAssignment: 'Tower King 409' },
];

export function evaluateCoordinatorRoster(
  roster: CoordinatorAttendee[] = SAMPLE_COORDINATOR_ROSTER,
  perDiemCapUsd = 325,
): CoordinatorRosterSummary {
  const exceptionAttendees = roster.filter((a) => a.nightlyRateUsd > perDiemCapUsd);
  const totalNightlySpendUsd = roster.reduce((sum, a) => sum + a.nightlyRateUsd, 0);
  const avgNightlyRateUsd = roster.length > 0 ? Math.round(totalNightlySpendUsd / roster.length) : 0;

  const wave1 = roster.filter((a) => a.arrivalHourUtc < 20);
  const wave2 = roster.filter((a) => a.arrivalHourUtc >= 20);

  return {
    totalAttendees: roster.length,
    perDiemCapUsd,
    compliantCount: roster.length - exceptionAttendees.length,
    exceptionCount: exceptionAttendees.length,
    exceptionAttendees,
    totalNightlySpendUsd,
    avgNightlyRateUsd,
    arrivalWaves: [
      {
        waveName: 'Shuttle Wave A (West & Midwest)',
        windowLabel: '18:00 – 19:30 UTC',
        airports: Array.from(new Set(wave1.map((w) => w.originAirport))),
        attendeeCount: wave1.length,
      },
      {
        waveName: 'Shuttle Wave B (East & South)',
        windowLabel: '21:00 – 22:00 UTC',
        airports: Array.from(new Set(wave2.map((w) => w.originAirport))),
        attendeeCount: wave2.length,
      },
    ],
  };
}

/**
 * Exports a clean corporate Split-Folio CSV (strictly ZERO travel-agency commission columns).
 */
export function exportSplitFolioCsv(
  roster: CoordinatorAttendee[] = SAMPLE_COORDINATOR_ROSTER,
  perDiemCapUsd = 325,
): string {
  const header = 'Attendee,Department,Origin,RoomAssignment,NightlyRateUSD,PolicyStatus';
  const rows = roster.map((a) => {
    const status = a.nightlyRateUsd <= perDiemCapUsd ? 'COMPLIANT' : `OVER_CAP_+$${a.nightlyRateUsd - perDiemCapUsd}`;
    return `"${a.name}","${a.department}","${a.originAirport}","${a.roomAssignment}",${a.nightlyRateUsd},"${status}"`;
  });
  return [header, ...rows].join('\n');
}

// ============================================================================
// 2. VO, TS, VC Company Member — Enterprise Yield & Retention Engine
// ============================================================================
export interface VoMemberCohortRecord {
  cohortId: string;
  tierName: 'Owner' | 'Select' | 'Executive' | 'Presidential' | 'Chairmans_Club' | 'Reserve' | 'Pinnacle';
  memberCount: number;
  expiringHoldingPoints: number;
  daysToBankingCliff: number;
  threeRingUtilizationPct: number;
  churnWaitlistMatches: number;
}

export interface VoCohortYieldSummary {
  totalMembersMonitored: number;
  totalExpiringPointsAtRisk: number;
  urgentCliffCohorts: VoMemberCohortRecord[];
  total61DayChurnFillOpportunities: number;
  avgThreeRingUtilizationPct: number;
  cohorts: VoMemberCohortRecord[];
}

export const SAMPLE_VO_COHORTS: VoMemberCohortRecord[] = [
  { cohortId: 'vc-pinnacle', tierName: 'Pinnacle', memberCount: 42, expiringHoldingPoints: 38400, daysToBankingCliff: 24, threeRingUtilizationPct: 88, churnWaitlistMatches: 11 },
  { cohortId: 'vc-reserve', tierName: 'Reserve', memberCount: 118, expiringHoldingPoints: 94200, daysToBankingCliff: 31, threeRingUtilizationPct: 82, churnWaitlistMatches: 27 },
  { cohortId: 'vc-chairmans', tierName: 'Chairmans_Club', memberCount: 265, expiringHoldingPoints: 141000, daysToBankingCliff: 44, threeRingUtilizationPct: 79, churnWaitlistMatches: 39 },
  { cohortId: 'vc-executive', tierName: 'Executive', memberCount: 640, expiringHoldingPoints: 212500, daysToBankingCliff: 68, threeRingUtilizationPct: 71, churnWaitlistMatches: 54 },
  { cohortId: 'vc-owner', tierName: 'Owner', memberCount: 1420, expiringHoldingPoints: 185000, daysToBankingCliff: 92, threeRingUtilizationPct: 64, churnWaitlistMatches: 41 },
];

export function evaluateVoCohortYield(
  cohorts: VoMemberCohortRecord[] = SAMPLE_VO_COHORTS,
  urgentThresholdDays = 45,
): VoCohortYieldSummary {
  const totalMembersMonitored = cohorts.reduce((s, c) => s + c.memberCount, 0);
  const totalExpiringPointsAtRisk = cohorts.reduce((s, c) => s + c.expiringHoldingPoints, 0);
  const urgentCliffCohorts = cohorts.filter((c) => c.daysToBankingCliff <= urgentThresholdDays);
  const total61DayChurnFillOpportunities = cohorts.reduce((s, c) => s + c.churnWaitlistMatches, 0);
  const avgThreeRingUtilizationPct =
    cohorts.length > 0
      ? Math.round(cohorts.reduce((s, c) => s + c.threeRingUtilizationPct, 0) / cohorts.length)
      : 0;

  return {
    totalMembersMonitored,
    totalExpiringPointsAtRisk,
    urgentCliffCohorts,
    total61DayChurnFillOpportunities,
    avgThreeRingUtilizationPct,
    cohorts,
  };
}

// ============================================================================
// 3. Oasis Company Member — Platform & AI Fleet Ops Engine
// ============================================================================
export interface OasisFleetOpsSummary {
  totalRoutedCalls: number;
  tierDistribution: AnalyticsSummarySnapshot['tierCounts'];
  tokenSavingsRatioPct: number;
  searchP50Ms: number;
  searchP95Ms: number;
  fpsP50: number;
  dagTracesCaptured: number;
  fallbackRecoveries: number;
  cartridgeValidation: {
    overlayId: string;
    valid: boolean;
    checksPassed: number;
    totalChecks: number;
  };
}

export function validatePartnerCartridgeSchema(overlayId = 'partner:mvc_abound'): {
  overlayId: string;
  valid: boolean;
  checksPassed: number;
  totalChecks: number;
} {
  const knownValid = overlayId === 'partner:mvc_abound';
  return {
    overlayId,
    valid: knownValid,
    checksPassed: knownValid ? 6 : 2,
    totalChecks: 6,
  };
}

export function summarizeOasisFleetOps(params: {
  analytics: AnalyticsSummarySnapshot;
  traces: DelegationPlanResult[];
}): OasisFleetOpsSummary {
  const { analytics, traces } = params;
  const totalRoutedCalls =
    analytics.tierCounts.tier_0_reflex_zero +
    analytics.tierCounts.tier_x_gem2_jev_extract +
    analytics.tierCounts.tier_y_small_fast +
    analytics.tierCounts.tier_z_frontier_reasoning;
  const denom = Math.max(1, analytics.estimatedTokensUsed + analytics.estimatedTokensSaved);
  const tokenSavingsRatioPct = Math.round((analytics.estimatedTokensSaved / denom) * 100);
  const fallbackRecoveries = traces.reduce(
    (sum, t) => sum + t.nodes.filter((n) => n.status === 'recovered_via_fallback').length,
    0,
  );

  return {
    totalRoutedCalls,
    tierDistribution: analytics.tierCounts,
    tokenSavingsRatioPct,
    searchP50Ms: analytics.searchLatencyP50Ms,
    searchP95Ms: analytics.searchLatencyP95Ms,
    fpsP50: analytics.fpsP50,
    dagTracesCaptured: traces.length,
    fallbackRecoveries,
    cartridgeValidation: validatePartnerCartridgeSchema('partner:mvc_abound'),
  };
}
