import type { ProactiveWatcherAlert } from '../services/proactiveWatchers';
import type { LodStage } from '../utils/lod';

export interface ReflowDamperState {
  isHoveringCard: boolean;
  lodStage: LodStage;
  isCompareOpen?: boolean;
  isUserInitiated: boolean;
}

export interface AmbientFocusState {
  isPanningOrZooming?: boolean;
  isVoiceActive?: boolean;
  nowMs?: number;
}

export interface GatedWatcherAlert extends ProactiveWatcherAlert {
  interruptionScore: number;
  isCriticalBypass: boolean;
}

/**
 * Attention Governor:
 * 1. Reflow Damper: suppresses background treemap geometry shifts unless at least one visible tile's
 *    normalized weight shifts by >= 10% (`0.10`), batches to 1600ms, and freezes during card hover or LOD 3+.
 * 2. Interruption Value Gate: scores background watcher events via `expectedValue * cliffUrgency - focusFriction`,
 *    enforces per-alert snooze cooldowns, passes critical schedule-collision alerts immediately,
 *    and strictly caps ambient HUD Opportunity Pills to <= 2 concurrent pills.
 */
export class AttentionGovernor {
  public static readonly WEIGHT_SHIFT_THRESHOLD = 0.1;
  public static readonly BACKGROUND_BATCH_MS = 1600;
  public static readonly MAX_AMBIENT_HUD_PILLS = 2;

  private snoozedUntilByAlertId = new Map<string, number>();

  public snoozeAlert(alertId: string, cooldownMs = 15 * 60 * 1000, nowMs = Date.now()): void {
    this.snoozedUntilByAlertId.set(alertId, nowMs + cooldownMs);
  }

  public isSnoozed(alertId: string, nowMs = Date.now()): boolean {
    const until = this.snoozedUntilByAlertId.get(alertId);
    if (!until) return false;
    if (nowMs >= until) {
      this.snoozedUntilByAlertId.delete(alertId);
      return false;
    }
    return true;
  }

  public clearSnoozes(): void {
    this.snoozedUntilByAlertId.clear();
  }

  /**
   * Computes max normalized weight delta across visible item IDs and decides whether
   * a background treemap reflow should commit or be damped.
   */
  public evaluateReflowDecision(params: {
    prevWeightsById: Record<string, number>;
    nextWeightsById: Record<string, number>;
    visibleItemIds: string[];
    state: ReflowDamperState;
  }): {
    shouldReflow: boolean;
    maxNormalizedDelta: number;
    reason: 'user_initiated' | 'frozen_interaction' | 'below_10pct_threshold' | 'threshold_exceeded';
  } {
    const { prevWeightsById, nextWeightsById, visibleItemIds, state } = params;

    if (state.isUserInitiated) {
      return { shouldReflow: true, maxNormalizedDelta: 1, reason: 'user_initiated' };
    }

    if (
      state.isHoveringCard ||
      state.isCompareOpen ||
      state.lodStage === 'LOD 3' ||
      state.lodStage === 'LOD 4'
    ) {
      return { shouldReflow: false, maxNormalizedDelta: 0, reason: 'frozen_interaction' };
    }

    const idsToCheck =
      visibleItemIds.length > 0 ? visibleItemIds : Object.keys(nextWeightsById);
    let maxDelta = 0;

    for (const id of idsToCheck) {
      const prev = prevWeightsById[id];
      const next = nextWeightsById[id];
      if (typeof prev !== 'number' || typeof next !== 'number') {
        maxDelta = Math.max(maxDelta, 1);
        continue;
      }
      const denom = Math.max(0.25, Math.abs(prev));
      const normDelta = Math.abs(next - prev) / denom;
      if (normDelta > maxDelta) maxDelta = normDelta;
    }

    if (maxDelta < AttentionGovernor.WEIGHT_SHIFT_THRESHOLD) {
      return {
        shouldReflow: false,
        maxNormalizedDelta: Number(maxDelta.toFixed(4)),
        reason: 'below_10pct_threshold',
      };
    }

    return {
      shouldReflow: true,
      maxNormalizedDelta: Number(maxDelta.toFixed(4)),
      reason: 'threshold_exceeded',
    };
  }

  /**
   * Interruption Value Gate for background watcher alerts:
   *   score = expectedValue * cliffUrgency - focusFriction
   * Critical schedule-collision alerts bypass the cap; ambient opportunity pills are capped at <= 2.
   */
  public gateAmbientAlerts(
    alerts: ProactiveWatcherAlert[],
    focus: AmbientFocusState = {},
  ): GatedWatcherAlert[] {
    const now = focus.nowMs ?? Date.now();
    const focusFriction =
      (focus.isPanningOrZooming ? 0.35 : 0) + (focus.isVoiceActive ? 0.45 : 0);

    const critical: GatedWatcherAlert[] = [];
    const ambient: GatedWatcherAlert[] = [];

    for (const alert of alerts) {
      const isCriticalScheduleCollision =
        alert.id.includes('collision') ||
        (alert.severity === 'urgent' && /collision|flight delay|gate change/i.test(alert.title));

      if (!isCriticalScheduleCollision && this.isSnoozed(alert.id, now)) {
        continue;
      }

      const expectedValue =
        alert.kind === 'holding_rescue'
          ? 0.95
          : alert.kind === 'banking_cliff'
            ? 0.92
            : alert.kind === 'price_drop_recapture'
              ? 0.85
              : alert.kind === 'last_minute_reprice'
                ? 0.78
                : 0.62;

      const cliffUrgency =
        alert.severity === 'urgent' ? 1.0 : alert.severity === 'opportunity' ? 0.78 : 0.55;

      const score = Number((expectedValue * cliffUrgency - focusFriction).toFixed(3));
      const gated: GatedWatcherAlert = {
        ...alert,
        interruptionScore: score,
        isCriticalBypass: isCriticalScheduleCollision,
      };

      if (isCriticalScheduleCollision) {
        critical.push(gated);
      } else if (score > 0.12) {
        ambient.push(gated);
      }
    }

    ambient.sort((a, b) => b.interruptionScore - a.interruptionScore);
    return [...critical, ...ambient.slice(0, AttentionGovernor.MAX_AMBIENT_HUD_PILLS)];
  }
}

export const attentionGovernor = new AttentionGovernor();
