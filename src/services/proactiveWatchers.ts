import { ABOUND_TIER_RULES } from './splitStayArbitrage';
import type {
  AboundTier,
  TravelItem,
  TripDnaState,
  TripDockSegment,
} from '../types/oasis';

export type WatcherSeverity = 'urgent' | 'opportunity' | 'info';

export interface ProactiveWatcherAlert {
  id: string;
  kind:
    | 'banking_cliff'
    | 'holding_rescue'
    | 'last_minute_reprice'
    | 'churn_61d'
    | 'price_drop_recapture';
  severity: WatcherSeverity;
  title: string;
  summary: string;
  actionLabel: string;
  suggestedQuery?: string;
}

const MS_PER_DAY = 86_400_000;

/**
 * Evaluates active TripDna, MVC Abound partner overlays, and pinned TripDock segments
 * to produce calm, actionable Opportunity & Cliff Pills.
 */
export function evaluateProactiveWatchers(params: {
  tripDna: TripDnaState;
  tripDock: TripDockSegment[];
  catalogById: Record<string, TravelItem>;
  nowMs?: number;
}): ProactiveWatcherAlert[] {
  const now = params.nowMs ?? Date.now();
  const alerts: ProactiveWatcherAlert[] = [];

  const abound = params.tripDna.partnerOverlays?.find(
    (o) => o.overlayId === 'partner:mvc_abound',
  );

  if (abound) {
    const tier = (abound.memberTier as AboundTier) ?? 'Executive';
    const rule = ABOUND_TIER_RULES[tier] ?? ABOUND_TIER_RULES.Executive;
    const buckets = abound.pointBuckets ?? {};

    // 1. Abound Banking Cliff Alert (30d / 7d before tier banking deadline prior to useYearEnd)
    if (abound.useYearEnd && (buckets.currentUseYear ?? 0) > 0) {
      const useYearEndMs = Date.parse(`${abound.useYearEnd}T23:59:59Z`);
      if (Number.isFinite(useYearEndMs)) {
        const bankingDeadlineMs = useYearEndMs - rule.bankingDeadlineDaysBeforeEnd * MS_PER_DAY;
        const daysUntilCliff = Math.ceil((bankingDeadlineMs - now) / MS_PER_DAY);

        if (daysUntilCliff >= 0 && daysUntilCliff <= 30) {
          alerts.push({
            id: `watcher-banking-cliff-${tier}`,
            kind: 'banking_cliff',
            severity: daysUntilCliff <= 7 ? 'urgent' : 'opportunity',
            title:
              daysUntilCliff <= 7
                ? `URGENT: ${daysUntilCliff}d to Abound Banking Cliff`
                : `Abound Banking Cliff in ${daysUntilCliff} Days`,
            summary: `${(buckets.currentUseYear ?? 0).toLocaleString()} current-year Club Points must be banked or booked before your ${rule.label} deadline (${rule.bankingDeadlineDaysBeforeEnd}d prior to ${abound.useYearEnd}).`,
            actionLabel: 'Book or Bank Points',
            suggestedQuery: 'Abound Marriott Vacation Club villa',
          });
        }
      }
    }

    // 2. Holding Account Rescue (short-notice getaways before forfeiture)
    if ((buckets.holdingAccount ?? 0) > 0) {
      alerts.push({
        id: 'watcher-holding-rescue',
        kind: 'holding_rescue',
        severity: 'urgent',
        title: `Holding Account Rescue: ${(buckets.holdingAccount ?? 0).toLocaleString()} pts`,
        summary: `Restricted ${rule.holdingAccountWindowDays}-day Holding Account points burn first (FIFO). Surface eligible short-notice Ring 1 villas before Use Year expiration.`,
        actionLabel: 'View Short-Notice Villas',
        suggestedQuery: 'Abound villa',
      });
    }

    // 3. 60-Day Last-Minute Point Discount Re-Pricing Sniping
    if (rule.lastMinutePointDiscountPct > 0) {
      for (const seg of params.tripDock) {
        const checkInMs = Date.parse(`${seg.checkIn}T00:00:00Z`);
        const daysOut = Math.ceil((checkInMs - now) / MS_PER_DAY);
        if (daysOut >= 1 && daysOut <= 60) {
          alerts.push({
            id: `watcher-reprice-${seg.segmentId}`,
            kind: 'last_minute_reprice',
            severity: 'opportunity',
            title: `${rule.lastMinutePointDiscountPct}% Last-Minute Point Re-Price Window`,
            summary: `"${seg.title}" is ${daysOut}d out — ${rule.label} discount (${rule.lastMinutePointDiscountPct}% off) is active for non-locked inventory.`,
            actionLabel: 'Check Re-Price',
          });
        } else if (daysOut >= 61 && daysOut <= 75) {
          // 4. 61-Day Cancellation-Churn Watchlist
          alerts.push({
            id: `watcher-churn61-${seg.segmentId}`,
            kind: 'churn_61d',
            severity: 'info',
            title: `61-Day Cancellation Churn Watch (${daysOut}d out)`,
            summary: `Monitoring "${seg.title}" right at day 61 when owners cancel to avoid Holding Account penalties.`,
            actionLabel: 'Arm Waitlist',
          });
        }
      }
    }
  }

  // 5. Refundable Cash Price-Drop Recapture Watcher
  for (const seg of params.tripDock) {
    if (!seg.refundable) continue;
    const item = params.catalogById[seg.itemId];
    if (!item) continue;
    const hist = item.specs.priceHistory;
    if (hist.length >= 2 && hist[hist.length - 1] < hist[0]) {
      const drop = hist[0] - hist[hist.length - 1];
      if (drop >= 60) {
        alerts.push({
          id: `watcher-pricedrop-${seg.segmentId}`,
          kind: 'price_drop_recapture',
          severity: 'opportunity',
          title: `Price-Drop Recapture: Save $${drop.toLocaleString()}`,
          summary: `Refundable segment "${seg.title}" dropped $${drop.toLocaleString()} from recent 7-day peak. Stage 1-tap re-fare.`,
          actionLabel: 'Stage Re-Fare',
        });
      }
    }
  }

  return alerts;
}
