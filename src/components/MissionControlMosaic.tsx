import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Compass,
  PhoneCall,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { squarifyTile } from '../core/treemapLayout';
import type { AdvisorClientTrip } from '../data/advisorPortfolio';
import { executeSupervisedAutopilotSignOff } from '../services/supervisedAutopilot';
import { useConciergeStore } from '../store/conciergeStore';
import { useOasisStore } from '../store/oasisStore';
import type { LayoutRect, TravelItem } from '../types/oasis';
import { computeMaxGridScale } from '../utils/lod';

interface MissionControlMosaicProps {
  onExitToClosingRoom: () => void;
  onJumpToClientRoom: (trip: AdvisorClientTrip) => void;
}

/**
 * Portfolio-Wide Duty of Care "Mission Control" Mosaic:
 * - X-Axis: Next Event / Departure Timestamp (Now -> +72h)
 * - Y-Axis: Active Client Service Tier / Disruption Risk
 * - Card Area: Driven by Duty-of-Care Severity & Action Urgency via squarifyTile
 *   (honoring Phase 3F/3G's 4-6 tile computeMaxGridScale grid floor).
 * - Click any client tile -> LOD 3 Supervised Autopilot Workbench (Advisor Sign-Off).
 */
export function MissionControlMosaic({
  onExitToClosingRoom,
  onJumpToClientRoom,
}: MissionControlMosaicProps) {
  const portfolioTrips = useOasisStore((s) => s.advisorPortfolioTrips);
  const simulatePortfolioIrregularOps = useOasisStore((s) => s.simulatePortfolioIrregularOps);
  const updatePortfolioTrip = useOasisStore((s) => s.updatePortfolioTrip);
  const viewport = useOasisStore((s) => s.viewport);
  const pushNotification = useOasisStore((s) => s.pushNotification);
  const openCompareOverlay = useOasisStore((s) => s.openCompareOverlay);

  const [focusedTripId, setFocusedTripId] = useState<string | null>(null);
  const [compareTripIds, setCompareTripIds] = useState<string[]>([]);

  // Lay out all 14 client trips via squarifyTile weighted by Duty-of-Care urgency
  const containerW = Math.max(900, viewport.width - 48);
  const containerH = Math.max(520, viewport.height - 210);

  const laidOutCells = useMemo(() => {
    const weighted = portfolioTrips.map((trip) => ({
      item: { id: trip.tripId } as TravelItem,
      catalogIndex: 0,
      priorityScore: trip.urgencyWeight,
      scoreReasons: [trip.disruptionHeadline ?? trip.nextEventLabel],
      attributions: [],
      portfolioRole: 'core_fit' as const,
      isFeasible: true,
      matchesSearch: true,
    }));
    const raw = squarifyTile(weighted, 0, 0, containerW, containerH);
    const byId = new Map(portfolioTrips.map((t) => [t.tripId, t]));
    return raw.map((cell) => ({
      trip: byId.get(cell.item.item.id)!,
      rect: {
        id: cell.item.item.id,
        tileX: 0,
        tileY: 0,
        x: cell.cellX + 4,
        y: cell.cellY + 4,
        width: Math.max(40, cell.cellWidth - 8),
        height: Math.max(40, cell.cellHeight - 8),
        cellX: cell.cellX,
        cellY: cell.cellY,
        cellWidth: cell.cellWidth,
        cellHeight: cell.cellHeight,
        priorityScore: cell.item.priorityScore,
        scoreReasons: cell.item.scoreReasons,
        rank: 1,
        matchesSearch: true,
      } satisfies LayoutRect,
    }));
  }, [containerH, containerW, portfolioTrips]);

  // Verify 4-6 tile grid ceiling is computed for Mission Control telemetry
  const missionGridCap = useMemo(() => {
    const rects = laidOutCells.map((c) => c.rect);
    return computeMaxGridScale(
      containerW,
      containerH,
      { x: containerW / 2, y: containerH / 2 },
      rects,
      5,
    );
  }, [containerH, containerW, laidOutCells]);

  const criticalCount = portfolioTrips.filter(
    (t) => t.severity === 'critical' || t.severity === 'disrupted',
  ).length;
  const focusedTrip = portfolioTrips.find((t) => t.tripId === focusedTripId) ?? null;

  const handleAdvisorApprove = (trip: AdvisorClientTrip, choice: 'audible_a' | 'audible_b') => {
    const res = executeSupervisedAutopilotSignOff({
      trip,
      audibleChoice: choice,
      callerSource: 'human_ui',
    });
    if (res.updatedTrip) {
      updatePortfolioTrip(res.updatedTrip);
    }
    pushNotification({
      title:
        res.status === 'approved_and_dispatched'
          ? 'Supervised Autopilot Approved'
          : 'Tier 3 Gate Required',
      body: res.reason,
      channel: 'system',
    });
    if (res.ok) setFocusedTripId(null);
  };

  return (
    <>
      <div
        data-testid="mission-control-mosaic"
        className="fixed inset-0 z-25 flex flex-col bg-[#06070c] pt-[112px] pb-20 px-6"
      >
      {/* Top Duty-of-Care Telemetry & Irregular Ops Wave Bar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl oasis-glass border border-violet-400/35 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-bold text-white">
            <ShieldCheck className="h-4 w-4 text-violet-300" />
            Portfolio Mission Control · Duty of Care ({portfolioTrips.length} Active Trips)
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono-tabular text-[10.5px] font-bold ${
              criticalCount > 0
                ? 'bg-rose-500 text-white'
                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
            }`}
          >
            {criticalCount} Disrupted / Critical
          </span>
          <span className="hidden lg:inline font-mono-tabular text-[10px] text-zinc-400">
            X: Now → +72h · Y: Client Tier / Risk · Grid Cap {missionGridCap.toFixed(2)}×
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="simulate-irops-wave-btn"
            onClick={() => {
              simulatePortfolioIrregularOps();
              pushNotification({
                title: 'Portfolio Irregular Ops Wave Triggered',
                body: 'Heathrow Fog + Maui Squall hit 3 active client trips — affected tiles expanded with pre-staged recoveries.',
                channel: 'system',
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 hover:bg-rose-400 px-3 py-1 text-[11px] font-bold text-white shadow-[0_0_20px_rgba(244,63,94,0.45)] transition cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5" /> Simulate Portfolio Irregular Ops Wave
          </button>

          {compareTripIds.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                const itemIds = compareTripIds
                  .map((tid) => portfolioTrips.find((t) => t.tripId === tid)?.primaryCatalogItemId)
                  .filter((id): id is string => Boolean(id));
                if (itemIds.length >= 2) openCompareOverlay(itemIds);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-sky-400 px-3 py-1 text-[11px] font-bold text-black cursor-pointer"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" /> Compare ({compareTripIds.length})
            </button>
          )}

          <button
            type="button"
            onClick={onExitToClosingRoom}
            className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1 text-[11px] font-semibold text-zinc-200 cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5" /> Single Client Closing Room
          </button>
        </div>
      </div>

      {/* 100%-Dense Urgency-Weighted Squarified Client Treemap */}
      <div
        className="relative flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black/60"
        style={{ minHeight: `${containerH}px` }}
      >
        {laidOutCells.map(({ trip, rect }) => {
          const isCrit = trip.severity === 'critical';
          const isDisrupt = trip.severity === 'disrupted';
          const isWatch = trip.severity === 'watch';
          const isQueued = compareTripIds.includes(trip.tripId);

          return (
            <div
              key={trip.tripId}
              data-mission-trip-id={trip.tripId}
              data-severity={trip.severity}
              onClick={() => setFocusedTripId(trip.tripId)}
              style={{
                position: 'absolute',
                left: `${rect.x}px`,
                top: `${rect.y}px`,
                width: `${rect.width}px`,
                height: `${rect.height}px`,
              }}
              className={`flex flex-col justify-between overflow-hidden rounded-xl border p-2.5 transition-all duration-300 cursor-pointer ${
                isCrit
                  ? 'bg-gradient-to-br from-rose-950/95 via-rose-900/65 to-zinc-950 border-rose-400 shadow-[0_0_28px_rgba(244,63,94,0.35)]'
                  : isDisrupt
                    ? 'bg-gradient-to-br from-amber-950/90 via-amber-900/50 to-zinc-950 border-amber-400/80'
                    : isWatch
                      ? 'bg-gradient-to-br from-amber-950/45 to-zinc-950 border-amber-400/40'
                      : 'bg-gradient-to-br from-emerald-950/35 to-zinc-950/95 border-white/12 hover:border-violet-400/60'
              }`}
            >
              <div className="flex items-start justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1 min-w-0">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase ${
                      isCrit
                        ? 'bg-rose-500 text-white'
                        : isDisrupt
                          ? 'bg-amber-400 text-black'
                          : isWatch
                            ? 'bg-amber-500/30 text-amber-200'
                            : 'bg-emerald-500/25 text-emerald-200'
                    }`}
                  >
                    {trip.severity.replace('_', ' ')}
                  </span>
                  <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9.5px] text-zinc-200">
                    {trip.tier}
                  </span>
                  <span className="font-mono-tabular text-[9.5px] text-zinc-400">
                    +{trip.nextEventHoursFromNow}h
                  </span>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCompareTripIds((prev) =>
                      prev.includes(trip.tripId)
                        ? prev.filter((id) => id !== trip.tripId)
                        : [...prev.slice(-1), trip.tripId],
                    );
                  }}
                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold border cursor-pointer ${
                    isQueued
                      ? 'bg-sky-400 text-black border-sky-300'
                      : 'bg-black/50 text-zinc-300 border-white/15 hover:border-sky-400'
                  }`}
                >
                  {isQueued ? 'Comparing' : '+ Compare'}
                </button>
              </div>

              <div className="min-w-0 space-y-1">
                <div className="truncate text-xs font-bold text-white">{trip.clientName}</div>
                <div className="truncate text-[10.5px] text-zinc-300">
                  {trip.liveCity} · {trip.nextEventLabel}
                </div>
                {trip.disruptionHeadline && rect.height >= 120 && (
                  <div className="line-clamp-2 rounded-lg bg-black/55 border border-rose-400/35 px-2 py-1 text-[10px] text-rose-100">
                    <AlertTriangle className="inline h-3 w-3 text-rose-400 mr-1" />
                    {trip.disruptionHeadline}
                  </div>
                )}
                {rect.height >= 150 && (
                  <div className="flex items-center justify-between gap-1 text-[9.5px] text-zinc-400">
                    <span className="font-mono-tabular truncate">PNRs: {trip.pnrs.join(', ')}</span>
                    {trip.stagedRecovery.holdQueueStatus !== 'idle' && (
                      <span className="shrink-0 rounded-full bg-amber-400/20 px-1.5 py-0.5 font-semibold text-amber-200">
                        {trip.stagedRecovery.holdQueueStatus === 'live_agent_ready'
                          ? 'Live Agent Ready'
                          : 'AI On Hold'}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      </div>

      {/* LOD 3-Focus: Advisor-in-the-Loop Supervised Autopilot Workbench */}
      {focusedTrip && (
        <div
          data-testid="supervised-autopilot-workbench"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-xl p-4"
          onClick={() => setFocusedTripId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="oasis-glass flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-[24px] border border-violet-400/50"
          >
            <div className="flex items-center justify-between border-b border-white/10 bg-violet-950/50 px-5 py-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-violet-500 px-2.5 py-0.5 text-[10px] font-bold text-white">
                    Supervised Autopilot · Advisor Approval Required
                  </span>
                  <span className="font-mono-tabular text-[10.5px] text-zinc-300">
                    PNRs: {focusedTrip.pnrs.join(', ')}
                  </span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-white">
                  {focusedTrip.clientName} — {focusedTrip.tripTitle}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close Supervised Autopilot"
                onClick={() => setFocusedTripId(null)}
                className="rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4 text-xs">
              {focusedTrip.disruptionHeadline && (
                <div className="rounded-xl bg-rose-950/45 border border-rose-400/45 p-3 text-rose-100">
                  <div className="font-bold">{focusedTrip.disruptionHeadline}</div>
                  <div className="mt-0.5 text-[11px] text-rose-200">
                    {focusedTrip.collidedSegmentSummary}
                  </div>
                </div>
              )}

              {/* Pre-Drafted White-Glove Client Notification */}
              <div className="rounded-xl bg-black/55 border border-white/12 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] font-semibold text-violet-200">
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5" /> Pre-Drafted White-Glove Client Update (Held for Advisor Sign-Off)
                  </span>
                  <span className="text-zinc-400">{focusedTrip.stagedRecovery.supplierActionSummary}</span>
                </div>
                <p className="italic text-zinc-200 leading-relaxed">
                  “{focusedTrip.stagedRecovery.whiteGloveClientDraft}”
                </p>
              </div>

              {/* Audible A vs Audible B 1-Click Advisor Sign-Off */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-amber-400/45 bg-amber-500/10 p-3.5 space-y-2.5">
                  <div className="font-bold text-amber-200">
                    Audible A · {focusedTrip.stagedRecovery.audibleAHeadline}
                  </div>
                  <p className="text-[11px] text-zinc-300">
                    {focusedTrip.stagedRecovery.audibleASummary}
                  </p>
                  <button
                    type="button"
                    data-testid="approve-autopilot-a-btn"
                    onClick={() => handleAdvisorApprove(focusedTrip, 'audible_a')}
                    className="w-full oasis-amber-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Advisor Sign-Off &amp; Dispatch ($0)
                  </button>
                </div>

                <div className="rounded-xl border border-sky-400/45 bg-sky-500/10 p-3.5 space-y-2.5">
                  <div className="font-bold text-sky-200">
                    Audible B · {focusedTrip.stagedRecovery.audibleBHeadline}
                  </div>
                  <p className="text-[11px] text-zinc-300">
                    {focusedTrip.stagedRecovery.audibleBSummary}
                  </p>
                  <button
                    type="button"
                    data-testid="approve-autopilot-b-btn"
                    onClick={() => handleAdvisorApprove(focusedTrip, 'audible_b')}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-400 hover:bg-sky-300 px-3 py-2 text-xs font-bold text-black cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Sign Off (+$
                    {focusedTrip.stagedRecovery.audibleBFareDeltaUsd} · Tier 3 Gate)
                  </button>
                </div>
              </div>

              {/* Warm Transfer Hold-Queue + LOD 4 Jump to Full Client Trip Room */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    useConciergeStore.getState().setDrawerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <PhoneCall className="h-3.5 w-3.5 text-amber-300" /> Take Over Airline Hold Call
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFocusedTripId(null);
                    onJumpToClientRoom(focusedTrip);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500 hover:bg-violet-400 px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  Jump Into Full Client Trip Room (LOD 4) →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
