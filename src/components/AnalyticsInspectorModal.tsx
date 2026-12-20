import { useEffect, useState } from 'react';
import { Activity, BarChart3, Download, ShieldCheck, X } from 'lucide-react';
import { TIER_DISPLAY_META, type ObjectiveTier } from '../intelligence/objectiveMatrix';
import {
  analyticsService,
  type AnalyticsEventRecord,
  type AnalyticsSummarySnapshot,
} from '../services/analyticsService';
import { useOasisStore } from '../store/oasisStore';

/**
 * Standalone Narrow-Selector Analytics & Objective Routing Inspector Modal.
 * Mounted at App root so analytics refreshes never re-render SpatialCanvas.
 */
export function AnalyticsInspectorModal() {
  const open = useOasisStore((s) => s.analyticsModalOpen);
  const setOpen = useOasisStore((s) => s.setAnalyticsModalOpen);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const [summary, setSummary] = useState<AnalyticsSummarySnapshot>(() =>
    analyticsService.getSummary(),
  );
  const [recentEvents, setRecentEvents] = useState<AnalyticsEventRecord[]>(() =>
    analyticsService.listEvents(25),
  );
  const [endpointDraft, setEndpointDraft] = useState(summary.otlpEndpointUrl);

  useEffect(() => {
    if (!open) return;
    const refresh = () => {
      const s = analyticsService.getSummary();
      setSummary(s);
      setRecentEvents(analyticsService.listEvents(25));
    };
    refresh();
    return analyticsService.subscribe(refresh);
  }, [open]);

  if (!open) return null;

  const totalRouted =
    summary.tierCounts.tier_0_reflex_zero +
    summary.tierCounts.tier_x_gem2_jev_extract +
    summary.tierCounts.tier_y_small_fast +
    summary.tierCounts.tier_z_frontier_reasoning;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Local-First Analytics & Objective Routing Telemetry"
      data-testid="analytics-inspector-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-2xl p-4"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-[24px] border border-sky-400/35"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-300">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                Local-First Analytics &amp; 4-Tier Routing Spine
              </h2>
              <p className="text-[11px] text-zinc-400">
                Append-only SQLite / 1,000-event ring buffer · Automatic PII &amp; payment-token redaction
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Analytics Inspector"
            onClick={() => setOpen(false)}
            className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="oasis-scroll flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Top Telemetry KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                Tokens Saved (Slicing)
              </div>
              <div className="mt-1 font-mono-tabular text-lg font-bold text-emerald-300">
                {summary.estimatedTokensSaved.toLocaleString()}
              </div>
              <div className="text-[10px] text-zinc-400">
                vs. {summary.estimatedTokensUsed.toLocaleString()} used
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                Search Latency P50 / P95
              </div>
              <div className="mt-1 font-mono-tabular text-lg font-bold text-amber-300">
                {summary.searchLatencyP50Ms}ms / {summary.searchLatencyP95Ms}ms
              </div>
              <div className="text-[10px] text-zinc-400">2-Wave Halo Engine</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                Frame Pacing P50
              </div>
              <div className="mt-1 font-mono-tabular text-lg font-bold text-sky-300">
                {summary.fpsP50} fps
              </div>
              <div className="text-[10px] text-zinc-400">
                {summary.avgDroppedPct}% dropped frames
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                Eliminations (Learned)
              </div>
              <div className="mt-1 font-mono-tabular text-lg font-bold text-white">
                {summary.eliminationStats.total}{' '}
                <span className="text-xs text-emerald-300">
                  ({summary.eliminationStats.learned} taught)
                </span>
              </div>
              <div className="text-[10px] text-zinc-400">
                {summary.eliminationStats.bareDismissals} bare (0 drift)
              </div>
            </div>
          </div>

          {/* Tier 0 / X / Y / Z Routing Distribution */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <Activity className="h-3.5 w-3.5 text-amber-300" />
                Live Objective Routing Breakdown ({totalRouted} routed calls)
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                <ShieldCheck className="h-3 w-3" /> Enclave PII-Redacted
              </span>
            </div>
            <div className="space-y-2">
              {(Object.keys(TIER_DISPLAY_META) as ObjectiveTier[]).map((tier) => {
                const count = summary.tierCounts[tier];
                const pct = totalRouted > 0 ? Math.round((count / totalRouted) * 100) : 0;
                const meta = TIER_DISPLAY_META[tier];
                return (
                  <div key={tier} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-zinc-200">
                        {meta.badge} · {meta.title}{' '}
                        <span className="text-zinc-500">({meta.sliceLabel})</span>
                      </span>
                      <span className="font-mono-tabular text-zinc-300">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        style={{ width: `${Math.max(pct, count > 0 ? 6 : 0)}%` }}
                        className={`h-full rounded-full ${
                          tier === 'tier_0_reflex_zero'
                            ? 'bg-zinc-300'
                            : tier === 'tier_x_gem2_jev_extract'
                              ? 'bg-sky-400'
                              : tier === 'tier_y_small_fast'
                                ? 'bg-emerald-400'
                                : 'bg-amber-400'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional Anonymized OTLP / PostHog Export Toggle */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={summary.otlpWebhookEnabled}
                  onChange={(e) =>
                    analyticsService.setOtlpExportConfig(e.target.checked, endpointDraft)
                  }
                  className="accent-sky-400"
                />
                Optional Anonymized OTLP / PostHog Webhook Export (Off by Default)
              </label>
              <button
                type="button"
                onClick={() => {
                  const payload = analyticsService.buildAnonymizedOtlpPayload();
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    void navigator.clipboard
                      .writeText(JSON.stringify(payload, null, 2))
                      .catch(() => {});
                  }
                  pushNotification({
                    title: 'Anonymized OTLP Snapshot Copied',
                    body: `Prepared ${recentEvents.length} PII-redacted telemetry events.`,
                    channel: 'system',
                  });
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer"
              >
                <Download className="h-3 w-3 text-sky-300" /> Copy Anonymized JSON
              </button>
            </div>
            <input
              type="url"
              aria-label="OTLP Webhook Endpoint"
              value={endpointDraft}
              onChange={(e) => {
                setEndpointDraft(e.target.value);
                analyticsService.setOtlpExportConfig(summary.otlpWebhookEnabled, e.target.value);
              }}
              className="w-full rounded-lg bg-black/50 border border-white/12 px-3 py-1.5 font-mono-tabular text-[11px] text-zinc-200 focus:border-sky-400/60 focus:outline-none"
            />
          </div>

          {/* Recent Append-Only Telemetry Stream */}
          <div className="rounded-2xl bg-black/45 border border-white/10 p-4 space-y-2">
            <div className="font-semibold text-white">
              Recent Local Telemetry Events ({summary.totalEvents} stored)
            </div>
            <div className="max-h-44 overflow-y-auto oasis-scroll space-y-1 font-mono-tabular text-[10.5px]">
              {recentEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5 border border-white/5"
                >
                  <span className="font-semibold text-sky-300 shrink-0">{ev.eventType}</span>
                  <span className="truncate text-zinc-300">{JSON.stringify(ev.payload)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
