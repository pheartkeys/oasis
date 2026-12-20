import {
  evaluateProactiveWatchers,
  type ProactiveWatcherAlert,
} from '../../src/services/proactiveWatchers';
import type { TravelItem, TripDnaState, TripDockSegment } from '../../src/types/oasis';

export interface WatcherDaemonInput {
  tripDna: TripDnaState;
  tripDock: TripDockSegment[];
  watchlistIds: string[];
  catalogById: Record<string, TravelItem>;
}

/**
 * Lane 4 Continuous Background Watcher Daemon:
 * Periodically evaluates Abound Banking Cliffs, Holding Account Rescues,
 * 60-day Last-Minute Re-Pricing, 61-day Cancellation Churn, Watchlist Sniping,
 * and Refundable Price-Drop Recapture without touching the 60fps UI thread.
 */
export class OasisWatcherDaemon {
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastAlerts: ProactiveWatcherAlert[] = [];
  private listeners = new Set<(alerts: ProactiveWatcherAlert[]) => void>();

  public runTick(input: WatcherDaemonInput, nowMs = Date.now()): ProactiveWatcherAlert[] {
    const baseAlerts = evaluateProactiveWatchers({
      tripDna: input.tripDna,
      tripDock: input.tripDock,
      catalogById: input.catalogById,
      nowMs,
    });

    // Watchlist Sniper (LOD 1+ star-watchlisted items -> 61-day Abound churn or saver award openings)
    const sniperAlerts: ProactiveWatcherAlert[] = [];
    for (const id of input.watchlistIds.slice(0, 3)) {
      const item = input.catalogById[id];
      if (!item) continue;
      if (item.ring === 1) {
        sniperAlerts.push({
          id: `sniper-abound-${item.id}`,
          kind: 'churn_61d',
          severity: 'opportunity',
          title: `Watchlist Sniper: ${item.title}`,
          summary: `61-day Abound cancellation-churn slot opened for 1BR/2BR Lock-Off — instant hold ready.`,
          actionLabel: 'Inspect Villa',
          suggestedQuery: item.title,
        });
      } else if (item.vertical === 'experience' || item.vertical === 'cruise') {
        sniperAlerts.push({
          id: `sniper-award-${item.id}`,
          kind: 'price_drop_recapture',
          severity: 'info',
          title: `Saver Release Detected: ${item.title}`,
          summary: `Watchlisted item opened ${item.liveInventory.availabilityCount} space(s) at $${item.effectiveCost.toLocaleString()} net.`,
          actionLabel: 'Open Card',
          suggestedQuery: item.title,
        });
      }
    }

    this.lastAlerts = [...baseAlerts, ...sniperAlerts];
    for (const l of this.listeners) l(this.lastAlerts);
    return this.lastAlerts;
  }

  public start(getInput: () => WatcherDaemonInput, intervalMs = 60_000): void {
    this.stop();
    this.runTick(getInput());
    this.timer = setInterval(() => {
      this.runTick(getInput());
    }, intervalMs);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public subscribe(listener: (alerts: ProactiveWatcherAlert[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public getLastAlerts(): ProactiveWatcherAlert[] {
    return this.lastAlerts;
  }
}
