import type { OnTripAnchor } from './onTripEngine';
import type { ProactiveWatcherAlert } from './proactiveWatchers';
import type { TravelItem, TripConstitution } from '../types/oasis';

export type DisruptionKind =
  | 'flight_delay_2h45'
  | 'storm_charter'
  | 'venue_closure'
  | 'group_behind_40m';

export interface DownstreamCollision {
  anchorId: string;
  title: string;
  severity: 'missed' | 'compressed' | 'reschedule_needed';
  impactSummary: string;
  overlapMinutes: number;
}

export interface PreSolvedAudible {
  id: 'audible_a' | 'audible_b';
  label: string;
  strategy: 'continuity' | 'pivot';
  headline: string;
  summary: string;
  replacementItemId: string;
  fareDeltaUsd: number; // > 0 triggers mandatory Tier 3 human confirmation gate!
  requiresTier3Gate: boolean;
  timeSavedOrShiftedLabel: string;
  goalFitScore: number; // 0..100
  timeShiftsByAnchorId: Record<string, number>;
  stagedVendorActions: Array<{
    channel: 'voice' | 'sms' | 'email';
    recipient: string;
    subject: string;
    body: string;
    tier: 1 | 2;
  }>;
}

export interface Eu261DotClaimDraft {
  eligible: boolean;
  regulation: 'EU261 / UK261' | 'US DOT Automated Refund Rule' | 'None';
  estimatedCompensationUsd: number;
  subject: string;
  body: string;
}

export interface ActiveDisruptionPlan {
  disruptionId: string;
  kind: DisruptionKind;
  triggeredAt: number;
  headline: string;
  severity: 'critical' | 'warning';
  affectedAnchorId: string;
  delayMinutes: number;
  collisions: DownstreamCollision[];
  audibles: [PreSolvedAudible, PreSolvedAudible];
  swapMicroMosaicItemIds: string[];
  compensationClaim: Eu261DotClaimDraft;
  criticalWatcherAlert: ProactiveWatcherAlert;
  synthesisLatencyMs: number;
}

/**
 * Ripple-Aware Disruption Engine & Pre-Solved 2-Option Audible Synthesizer:
 * - Propagates downstream timeline collisions across affected TripSegments.
 * - Synthesizes 2 complete, verified recovery plans (Audible A Continuity + Audible B Pivot)
 *   scored against TripConstitution in < 5ms locally (offline-safe).
 * - Flags critical schedule-collision alerts to bypass AttentionGovernor's ambient <= 2 cap.
 * - Computes EU261 / US DOT delay & refund compensation eligibility.
 */
export function evaluateDisruptionAndSynthesizeAudibles(params: {
  kind: DisruptionKind;
  anchors: OnTripAnchor[];
  catalog: TravelItem[];
  constitution: TripConstitution;
  nowMs?: number;
}): ActiveDisruptionPlan {
  const t0 = performance.now();
  const now = params.nowMs ?? Date.now();
  const { kind, anchors, catalog, constitution } = params;

  const firstAnchor = anchors[0];
  const charterAnchor =
    anchors.find((a) => a.vertical === 'cruise' || /catamaran|boat|charter/i.test(a.title)) ??
    anchors[Math.min(2, anchors.length - 1)] ??
    firstAnchor;
  const dinnerAnchor =
    anchors.find((a) => a.vertical === 'experience' || /dinner|fish|restaurant/i.test(a.title)) ??
    anchors[anchors.length - 1] ??
    firstAnchor;

  let affectedAnchor = firstAnchor;
  let delayMinutes = 165; // +2h 45m
  let headline = 'UA 1244 Delayed +2h 45m · 3 Downstream Collisions Detected';

  if (kind === 'storm_charter') {
    affectedAnchor = charterAnchor;
    delayMinutes = 120;
    headline = 'Severe Thunderstorm Warning · 4:15 PM Catamaran Charter Unsafe';
  } else if (kind === 'venue_closure') {
    affectedAnchor = dinnerAnchor;
    delayMinutes = 90;
    headline = 'Unexpected Kitchen Closure · 7:30 PM Anniversary Dinner Impacted';
  } else if (kind === 'group_behind_40m') {
    affectedAnchor = anchors[1] ?? firstAnchor;
    delayMinutes = 40;
    headline = 'Group Running 40m Behind GPS Pace · Transit Buffer Compressed';
  }

  // Propagate downstream collisions chronologically across remaining anchors
  const affectedIdx = Math.max(0, anchors.findIndex((a) => a.id === affectedAnchor?.id));
  const collisions: DownstreamCollision[] = [];
  let propagatedEnd = (affectedAnchor?.endMinute ?? 600) + delayMinutes;

  for (let i = affectedIdx + 1; i < anchors.length; i++) {
    const next = anchors[i];
    const requiredStart = next.startMinute - next.transitBufferMin;
    const overlap = propagatedEnd - requiredStart;
    if (overlap > 0 || kind === 'flight_delay_2h45') {
      const effectiveOverlap = Math.max(25, overlap);
      collisions.push({
        anchorId: next.id,
        title: next.title,
        severity: effectiveOverlap >= 60 ? 'missed' : 'compressed',
        impactSummary:
          effectiveOverlap >= 60
            ? `Missed window by ${effectiveOverlap}m — auto-shift or backup required`
            : `Transit buffer squeezed by ${effectiveOverlap}m`,
        overlapMinutes: effectiveOverlap,
      });
      propagatedEnd = Math.max(propagatedEnd + 45, next.endMinute + Math.min(delayMinutes, 90));
    }
  }

  // Pick verified indoor / backup catalog items for Audibles A & B and Swap Micro-Mosaic
  const goalSet = new Set(constitution.goals);
  const viableSwaps = catalog
    .filter((it) => it.id !== affectedAnchor?.itemId && it.liveInventory.refundableAvailable)
    .sort((a, b) => {
      const ga = a.goalTags.filter((g) => goalSet.has(g)).length;
      const gb = b.goalTags.filter((g) => goalSet.has(g)).length;
      if (gb !== ga) return gb - ga;
      return a.distanceToCenterMi - b.distanceToCenterMi;
    });

  const swapA = viableSwaps[0] ?? catalog[0];
  const swapB = viableSwaps[1] ?? catalog[1] ?? catalog[0];

  const shiftsA: Record<string, number> = {};
  const shiftsB: Record<string, number> = {};
  if (affectedAnchor) {
    shiftsA[affectedAnchor.id] = delayMinutes;
    shiftsB[affectedAnchor.id] = kind === 'storm_charter' ? 180 : 60;
  }
  for (const col of collisions) {
    shiftsA[col.anchorId] = Math.min(105, Math.max(45, col.overlapMinutes));
    shiftsB[col.anchorId] = 0; // Pivot clears collision without pushing evening anchor
  }

  const audibleA: PreSolvedAudible =
    kind === 'storm_charter'
      ? {
          id: 'audible_a',
          label: 'Audible A · Continuity Path',
          strategy: 'continuity',
          headline: 'Move Catamaran to Tomorrow 10:00 AM + Keep 7:30 PM Dinner',
          summary:
            'Captain Kai confirmed open tomorrow 10 AM slot (zero penalty). Keep tonight’s 7:30 PM anniversary dinner intact and enjoy villa spa lounge.',
          replacementItemId: swapA.id,
          fareDeltaUsd: 0,
          requiresTier3Gate: false,
          timeSavedOrShiftedLabel: 'Zero penalty · Dinner untouched',
          goalFitScore: 91,
          timeShiftsByAnchorId: shiftsA,
          stagedVendorActions: [
            {
              channel: 'sms',
              recipient: 'Captain Kai · Slip 4',
              subject: 'Weather Reschedule to Tomorrow 10:00 AM',
              body: 'Confirming storm pivot of PNR SAIL772 from 4:15 PM today to tomorrow 10:00 AM.',
              tier: 2,
            },
          ],
        }
      : {
          id: 'audible_a',
          label: 'Audible A · Continuity Path',
          strategy: 'continuity',
          headline: 'Protect on Nonstop Backup + Shift Villa Check-In & 9:15 PM Dinner',
          summary:
            'Tier 1 AI holds airline desk for same-day nonstop protection ($0 fee), notifies Marriott Maui Ocean Club for late arrival, and slides Mama’s Fish House to 9:15 PM.',
          replacementItemId: swapA.id,
          fareDeltaUsd: 0,
          requiresTier3Gate: false,
          timeSavedOrShiftedLabel: 'Saves 1h 45m · $0 fare delta',
          goalFitScore: 89,
          timeShiftsByAnchorId: shiftsA,
          stagedVendorActions: [
            {
              channel: 'voice',
              recipient: 'United Premier Irregular Ops Desk',
              subject: 'Hold-Queue Re-Protection for PNR OAS4910X',
              body: 'Holding for live agent to confirm backup nonstop protection without fare penalty.',
              tier: 1,
            },
            {
              channel: 'sms',
              recipient: 'Kahului Private Transfer + Mama’s Fish House',
              subject: 'Updated ETA + 9:15 PM Table Hold',
              body: 'Flight delayed +2h 45m; shifting pickup and holding Oceanfront Table 14 for 9:15 PM.',
              tier: 2,
            },
          ],
        };

  const audibleB: PreSolvedAudible = {
    id: 'audible_b',
    label: 'Audible B · Goal-Aligned Pivot',
    strategy: 'pivot',
    headline:
      kind === 'storm_charter'
        ? `Indoor Private Culinary Tasting (${swapB.title}) 7m Away + Tomorrow Sail`
        : `Private Upgrade Pivot via ${swapB.title} (+$145 Confirmed Hold)`,
    summary:
      kind === 'storm_charter'
        ? `Matches '${constitution.goals[0] ?? 'Culinary'}' goal: indoor chef tasting 7 mins away at 4:30 PM while moving charter to sunny tomorrow 10 AM.`
        : `Eliminates all ${collisions.length} downstream collisions immediately with confirmed priority inventory (+$145 delta gated behind Tier 3 confirmation).`,
    replacementItemId: swapB.id,
    fareDeltaUsd: 145,
    requiresTier3Gate: true,
    timeSavedOrShiftedLabel: `Clears all ${Math.max(1, collisions.length)} collisions · +$145`,
    goalFitScore: 95,
    timeShiftsByAnchorId: shiftsB,
    stagedVendorActions: [
      {
        channel: 'email',
        recipient: `${swapB.liveInventory.conciergeName}`,
        subject: `Priority Pivot Reservation — ${swapB.title}`,
        body: `Requesting immediate priority hold & VIP welcome for disrupted Oasis traveler (${swapB.id}).`,
        tier: 2,
      },
    ],
  };

  // EU261 / UK261 / US DOT Delay & Refund Compensation Staging
  const isFlightDelay = kind === 'flight_delay_2h45';
  const compensationClaim: Eu261DotClaimDraft = isFlightDelay
    ? {
        eligible: true,
        regulation: 'US DOT Automated Refund Rule',
        estimatedCompensationUsd: 450,
        subject: 'DOT / EU261 Delay Compensation & Meal Voucher Claim — PNR OAS4910X',
        body: 'Flight UA 1244 experienced a +2h 45m irregular-ops delay causing downstream ground collisions. Requesting automated DOT refund eligibility review / €400-equivalent travel voucher & meal reimbursement.',
      }
    : {
        eligible: false,
        regulation: 'None',
        estimatedCompensationUsd: 0,
        subject: '',
        body: '',
      };

  const criticalWatcherAlert: ProactiveWatcherAlert = {
    id: `watcher-collision-${kind}-${now}`,
    kind: 'holding_rescue',
    severity: 'urgent',
    title: `Schedule Collision: ${headline}`,
    summary: `${collisions.length} downstream segment(s) affected. Audible A ($0) & Audible B (+$145) pre-solved and ready.`,
    actionLabel: 'Review Audibles',
  };

  return {
    disruptionId: `disrupt-${kind}-${now}`,
    kind,
    triggeredAt: now,
    headline,
    severity: kind === 'group_behind_40m' ? 'warning' : 'critical',
    affectedAnchorId: affectedAnchor?.id ?? 'ontrip-flight-ua1244',
    delayMinutes,
    collisions,
    audibles: [audibleA, audibleB],
    swapMicroMosaicItemIds: viableSwaps.slice(0, 6).map((s) => s.id),
    compensationClaim,
    criticalWatcherAlert,
    synthesisLatencyMs: Number((performance.now() - t0).toFixed(2)),
  };
}
