import type { ObjectiveKind, ObjectiveTier } from '../intelligence/objectiveMatrix';

export type AnalyticsEventType =
  | 'model_routed'
  | 'search_haul_completed'
  | 'card_eliminated'
  | 'lod_dwell'
  | 'frame_pacing_sample'
  | 'audible_applied'
  | 'scout_task_completed';

export interface AnalyticsEventRecord {
  id: string;
  eventType: AnalyticsEventType;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface AnalyticsSummarySnapshot {
  totalEvents: number;
  tierCounts: Record<ObjectiveTier, number>;
  estimatedTokensUsed: number;
  estimatedTokensSaved: number;
  searchLatencyP50Ms: number;
  searchLatencyP95Ms: number;
  fpsP50: number;
  avgDroppedPct: number;
  eliminationStats: {
    total: number;
    learned: number;
    bareDismissals: number;
    autoClusterCount: number;
  };
  audiblesApplied: number;
  otlpWebhookEnabled: boolean;
  otlpEndpointUrl: string;
}

const STORAGE_KEY = 'oasis:telemetry-ring:v1';
const MAX_RING_EVENTS = 1000;
const FULL_FRONTIER_BASELINE_TOKENS = 8500;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}/g;
const OASIS_TOKEN_RE = /tok_oasis_[a-zA-Z0-9_-]+/g;
const CARD_DIGITS_RE = /\b(?:\d[ -]*?){13,19}\b/g;
const SECRET_KEYS = new Set([
  'email',
  'phone',
  'passport',
  'passportnumber',
  'ssn',
  'paymenttoken',
  'cardnumber',
  'cvv',
  'privateuserid',
  'whisperuserid',
  'apikey',
]);

/**
 * Strips PII, emails, phone numbers, raw payment tokens (`tok_oasis_*`),
 * and secret keys before any event enters local SQLite/localStorage or OTLP export.
 */
export function redactTelemetryValue(value: unknown, keyName?: string): unknown {
  if (keyName && SECRET_KEYS.has(keyName.toLowerCase())) {
    return '[REDACTED]';
  }
  if (typeof value === 'string') {
    return value
      .replace(OASIS_TOKEN_RE, '[REDACTED_TOKEN]')
      .replace(EMAIL_RE, '[REDACTED_EMAIL]')
      .replace(PHONE_RE, '[REDACTED_PHONE]')
      .replace(CARD_DIGITS_RE, '[REDACTED_PAN]')
      .slice(0, 220);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 24).map((v) => redactTelemetryValue(v));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactTelemetryValue(v, k);
    }
    return out;
  }
  return value;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(1));
}

class LocalFirstAnalyticsSpine {
  private events: AnalyticsEventRecord[] = [];
  private listeners = new Set<() => void>();
  private flushScheduled = false;
  private otlpWebhookEnabled = false;
  private otlpEndpointUrl = 'https://otlp.local.invalid/v1/logs';

  constructor() {
    this.hydrateFromStorage();
    if (this.events.length === 0) {
      // Seed realistic baseline telemetry so Analytics Inspector is informative out of the box
      const now = Date.now();
      this.events = [
        {
          id: 'seed-t0',
          eventType: 'model_routed',
          payload: {
            tier: 'tier_0_reflex_zero',
            objective: 'salience_compile',
            modelId: 'local-deterministic',
            ttftMs: 1.4,
            contextTokens: 0,
          },
          createdAt: now - 45_000,
        },
        {
          id: 'seed-ty',
          eventType: 'model_routed',
          payload: {
            tier: 'tier_y_small_fast',
            objective: 'command_pill_intent',
            modelId: 'gemini-2.5-flash-lite',
            ttftMs: 172,
            contextTokens: 740,
          },
          createdAt: now - 30_000,
        },
        {
          id: 'seed-tx',
          eventType: 'model_routed',
          payload: {
            tier: 'tier_x_gem2_jev_extract',
            objective: 'gds_pnr_extract',
            modelId: 'gemma-3-vision-jev',
            ttftMs: 188,
            contextTokens: 320,
          },
          createdAt: now - 20_000,
        },
        {
          id: 'seed-fps',
          eventType: 'frame_pacing_sample',
          payload: { fps: 60, droppedPct: 0.4 },
          createdAt: now - 10_000,
        },
      ];
    }
  }

  private hydrateFromStorage(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as AnalyticsEventRecord[];
      if (Array.isArray(parsed)) {
        this.events = parsed.slice(-MAX_RING_EVENTS);
      }
    } catch {
      // Ignore storage parse failure
    }
  }

  private scheduleAsyncFlush(latest: AnalyticsEventRecord): void {
    // Strictly off Lane 1: requestIdleCallback (with setTimeout fallback) so 60-120fps canvas frames never stall
    const scheduleIdle = (fn: () => void) => {
      if (typeof window !== 'undefined' && typeof (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback === 'function') {
        (window as unknown as { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(fn);
      } else {
        setTimeout(fn, 0);
      }
    };

    if (typeof window !== 'undefined' && window.oasisDesktop?.db?.appendTelemetry) {
      scheduleIdle(() => {
        void window.oasisDesktop?.db?.appendTelemetry?.(latest).catch(() => {});
      });
    }
    if (this.flushScheduled || typeof window === 'undefined' || !window.localStorage) return;
    this.flushScheduled = true;
    scheduleIdle(() => {
      this.flushScheduled = false;
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.events.slice(-MAX_RING_EVENTS)));
      } catch {
        // Ignore private-mode quota error
      }
    });
  }

  public record(
    eventType: AnalyticsEventType,
    rawPayload: Record<string, unknown>,
  ): AnalyticsEventRecord {
    const safePayload = redactTelemetryValue(rawPayload) as Record<string, unknown>;
    const rec: AnalyticsEventRecord = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      eventType,
      payload: safePayload,
      createdAt: Date.now(),
    };
    this.events.push(rec);
    if (this.events.length > MAX_RING_EVENTS) {
      this.events.splice(0, this.events.length - MAX_RING_EVENTS);
    }
    this.scheduleAsyncFlush(rec);
    for (const l of this.listeners) l();
    return rec;
  }

  public recordModelRouted(params: {
    tier: ObjectiveTier;
    objective: ObjectiveKind;
    modelId: string;
    ttftMs: number;
    contextTokens: number;
    escalatedReason?: string;
  }): AnalyticsEventRecord {
    return this.record('model_routed', params);
  }

  public listEvents(limit = 100): AnalyticsEventRecord[] {
    return this.events.slice(-Math.max(1, limit)).reverse();
  }

  public setOtlpExportConfig(enabled: boolean, endpointUrl?: string): void {
    this.otlpWebhookEnabled = enabled;
    if (endpointUrl !== undefined) this.otlpEndpointUrl = endpointUrl.trim();
    for (const l of this.listeners) l();
  }

  public buildAnonymizedOtlpPayload(): Record<string, unknown> {
    return {
      schema: 'oasis.otlp.v1',
      exportedAt: new Date().toISOString(),
      piiRedacted: true,
      summary: this.getSummary(),
      recentEvents: this.listEvents(50),
    };
  }

  public getSummary(): AnalyticsSummarySnapshot {
    const tierCounts: Record<ObjectiveTier, number> = {
      tier_0_reflex_zero: 0,
      tier_x_gem2_jev_extract: 0,
      tier_y_small_fast: 0,
      tier_z_frontier_reasoning: 0,
    };

    let estimatedTokensUsed = 0;
    let estimatedTokensSaved = 0;
    const searchLatencies: number[] = [];
    const fpsSamples: number[] = [];
    const droppedSamples: number[] = [];
    let elimTotal = 0;
    let elimLearned = 0;
    let elimBare = 0;
    let elimAutoCluster = 0;
    let audiblesApplied = 0;

    for (const ev of this.events) {
      const p = ev.payload;
      if (ev.eventType === 'model_routed') {
        const tier = p.tier as ObjectiveTier;
        if (tier in tierCounts) tierCounts[tier] += 1;
        const used = typeof p.contextTokens === 'number' ? p.contextTokens : 0;
        estimatedTokensUsed += used;
        estimatedTokensSaved += Math.max(0, FULL_FRONTIER_BASELINE_TOKENS - used);
      } else if (ev.eventType === 'search_haul_completed') {
        const ms =
          typeof p.totalMs === 'number'
            ? p.totalMs
            : typeof p.wave1Ms === 'number'
              ? p.wave1Ms
              : 0;
        if (ms > 0) searchLatencies.push(ms);
      } else if (ev.eventType === 'frame_pacing_sample') {
        if (typeof p.fps === 'number') fpsSamples.push(p.fps);
        if (typeof p.droppedPct === 'number') droppedSamples.push(p.droppedPct);
      } else if (ev.eventType === 'card_eliminated') {
        elimTotal += 1;
        if (p.learned === true) elimLearned += 1;
        else elimBare += 1;
        if (p.autoClusterDetected === true) elimAutoCluster += 1;
      } else if (ev.eventType === 'audible_applied') {
        audiblesApplied += 1;
      }
    }

    return {
      totalEvents: this.events.length,
      tierCounts,
      estimatedTokensUsed,
      estimatedTokensSaved,
      searchLatencyP50Ms: percentile(searchLatencies, 50),
      searchLatencyP95Ms: percentile(searchLatencies, 95),
      fpsP50: fpsSamples.length > 0 ? percentile(fpsSamples, 50) : 60,
      avgDroppedPct:
        droppedSamples.length > 0
          ? Number(
              (droppedSamples.reduce((a, b) => a + b, 0) / droppedSamples.length).toFixed(2),
            )
          : 0,
      eliminationStats: {
        total: elimTotal,
        learned: elimLearned,
        bareDismissals: elimBare,
        autoClusterCount: elimAutoCluster,
      },
      audiblesApplied,
      otlpWebhookEnabled: this.otlpWebhookEnabled,
      otlpEndpointUrl: this.otlpEndpointUrl,
    };
  }

  public clearForTesting(): void {
    this.events = [];
    for (const l of this.listeners) l();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const analyticsService = new LocalFirstAnalyticsSpine();
