import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  MapPin,
  PawPrint,
  Pin,
  Plane,
  ShieldCheck,
  Sparkles,
  Star,
  ThumbsUp,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import type { LiveOfferHydrationResult } from '../../electron/travel/duffelAdapter';
import { VERTICAL_LABELS } from '../data/catalog';
import {
  computeGroupConsensusWeight,
  deriveMemberScoresFromVotes,
} from '../multiplayer/consensusLayout';
import {
  canViewAdvisorBackstage,
  deriveAdvisorFinancials,
} from '../services/advisorPartition';
import { bookingGateway } from '../services/bookingGateway';
import { computeMultiOriginConvergence } from '../services/convergenceAndEquity';
import {
  ABOUND_MAINTENANCE_COST_PER_PT,
  computeVillaSplitStayArbitrage,
} from '../services/splitStayArbitrage';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import type { AboundTier, TravelItem } from '../types/oasis';

interface CompareWorkbenchOverlayProps {
  /** Remaining visible 4-6 LOD 2B grid candidates for per-column Swap Candidate pickers */
  swapCandidates: TravelItem[];
  onExitToGrid: () => void;
  onInspect360: (itemId: string) => void;
}

function formatHoldClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function CompareWorkbenchOverlay({
  swapCandidates,
  onExitToGrid,
  onInspect360,
}: CompareWorkbenchOverlayProps) {
  const compareOverlayOpen = useOasisStore((s) => s.compareOverlayOpen);
  const compareItemIds = useOasisStore((s) => s.compareItemIds);
  const items = useOasisStore((s) => s.items);
  const layout = useOasisStore((s) => s.layout);
  const tripDna = useOasisStore((s) => s.tripDna);
  const viewMode = useOasisStore((s) => s.viewMode);
  const advisorBackstageEnabled = useOasisStore((s) => s.advisorBackstageEnabled);
  const swapCompareItem = useOasisStore((s) => s.swapCompareItem);
  const pinToTrip = useOasisStore((s) => s.pinToTrip);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const votesByItem = useMultiplayerStore((s) => s.votesByItem);
  const participants = useMultiplayerStore((s) => s.participants);
  const localRole = useMultiplayerStore((s) => s.localRole);
  const showBackstage = viewMode === 'advisor_pro' && canViewAdvisorBackstage(localRole, advisorBackstageEnabled);
  const travelerOrigins = useMultiplayerStore((s) => s.travelerOrigins);
  const createPoll = useMultiplayerStore((s) => s.createPoll);

  const comparedItems = useMemo(() => {
    const byId = new Map(items.map((it) => [it.id, it]));
    return compareItemIds
      .map((id) => byId.get(id))
      .filter((it): it is TravelItem => Boolean(it))
      .slice(0, 3);
  }, [compareItemIds, items]);

  const [liveOffersById, setLiveOffersById] = useState<Record<string, LiveOfferHydrationResult>>({});
  const [holdSecById, setHoldSecById] = useState<Record<string, number>>({});
  const [pollLaunched, setPollLaunched] = useState(false);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  // Non-passive native wheel listener for 1-Notch Clean Exit (avoids React passive listener error)
  useEffect(() => {
    const el = overlayRef.current;
    if (!el || !compareOverlayOpen) return;
    const onNativeWheel = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.deltaY > 4) {
        e.preventDefault();
        e.stopPropagation();
        onExitToGrid();
      }
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [compareOverlayOpen, onExitToGrid]);

  const memberTier: AboundTier =
    (tripDna.partnerOverlays?.find((o) => o.overlayId === 'partner:mvc_abound')
      ?.memberTier as AboundTier | undefined) ?? 'Executive';

  // Strictly hydrate live offers ONLY for the 2-3 items inside CompareWorkbenchOverlay (zero background calls)
  const compareIdsKey = comparedItems.map((c) => c.id).join('|');
  useEffect(() => {
    if (!compareOverlayOpen || comparedItems.length < 2) return;
    setPollLaunched(false);

    const controller = new AbortController();
    void Promise.all(
      comparedItems.map(async (item) => {
        try {
          const res = await bookingGateway.hydrateLiveOffers(item, 3, {
            signal: controller.signal,
            simulatedLatencyMs: 180,
          });
          if (res && !controller.signal.aborted) {
            setLiveOffersById((prev) => ({ ...prev, [item.id]: res }));
            setHoldSecById((prev) => ({
              ...prev,
              [item.id]: Math.max(0, Math.floor((res.holdExpiresAt - Date.now()) / 1000)),
            }));
          }
        } catch {
          // Ignore AbortError on close/swap
        }
      }),
    );

    return () => controller.abort();
  }, [compareOverlayOpen, compareIdsKey]);

  // Countdown tick for live rate holds
  useEffect(() => {
    if (!compareOverlayOpen) return;
    const t = window.setInterval(() => {
      setHoldSecById((prev) => {
        const next: Record<string, number> = {};
        let changed = false;
        for (const [k, v] of Object.entries(prev)) {
          next[k] = Math.max(0, v - 1);
          if (next[k] !== v) changed = true;
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [compareOverlayOpen]);

  // Precompute analytics + automatic winner/delta badges across the 2-3 candidates
  const analytics = useMemo(() => {
    if (comparedItems.length < 2) return null;
    const totalParticipants = Math.max(3, Object.keys(participants).length);

    const perItem = comparedItems.map((item, idx) => {
      const vote = votesByItem[item.id];
      const baseFit = Math.min(10, Math.max(4.5, item.rating * 1.95));
      const { memberScores, vetoes } = deriveMemberScoresFromVotes(
        baseFit,
        vote,
        totalParticipants,
      );
      const consensus = computeGroupConsensusWeight({
        memberScores,
        goalMultiplier: 1.0,
        vetoes,
      });

      const convergence = computeMultiOriginConvergence(
        travelerOrigins,
        item.location,
        idx * 19 + item.id.length,
      );

      const arbitrage =
        item.ring === 1 && item.aboundVilla
          ? computeVillaSplitStayArbitrage(item, memberTier, 1)
          : null;

      const aboundPtsNeeded =
        arbitrage && arbitrage.length > 0 ? arbitrage[0].clubPointsRequired : null;
      const walkMin = item.miniMap?.walkMin ?? Math.round(item.distanceToCenterMi * 14);
      const layoutRect = layout.rectsById[item.id];
      const salienceScore = layoutRect?.priorityScore ?? item.basePriority;
      const attributions = layoutRect?.attributions ?? [];
      const portfolioRole = layoutRect?.portfolioRole ?? 'core_fit';

      return {
        item,
        upvotes: vote?.upvotes.length ?? 0,
        vetoes,
        consensus,
        convergence,
        arbitrage,
        aboundPtsNeeded,
        walkMin,
        salienceScore,
        attributions,
        portfolioRole,
      };
    });

    const sortedSalience = [...perItem].sort((a, b) => b.salienceScore - a.salienceScore);
    const topSalienceId = sortedSalience[0].item.id;

    // Compute automatic winner/delta metrics
    const sortedNet = [...perItem].sort((a, b) => a.item.effectiveCost - b.item.effectiveCost);
    const bestNetId = sortedNet[0].item.id;
    const netDeltaUsd = Math.max(
      0,
      Math.round(sortedNet[1].item.effectiveCost - sortedNet[0].item.effectiveCost),
    );

    const withAbound = perItem.filter((p) => p.aboundPtsNeeded !== null);
    let bestAboundId: string | null = null;
    let aboundDeltaPts = 0;
    if (withAbound.length >= 2) {
      withAbound.sort((a, b) => (a.aboundPtsNeeded ?? 0) - (b.aboundPtsNeeded ?? 0));
      bestAboundId = withAbound[0].item.id;
      aboundDeltaPts = Math.max(
        0,
        (withAbound[1].aboundPtsNeeded ?? 0) - (withAbound[0].aboundPtsNeeded ?? 0),
      );
    } else if (withAbound.length === 1 && withAbound[0].arbitrage && withAbound[0].arbitrage.length >= 2) {
      bestAboundId = withAbound[0].item.id;
      aboundDeltaPts = Math.max(0, withAbound[0].arbitrage[1].clubPointsSavedVsPure);
    }

    const sortedWalk = [...perItem].sort((a, b) => a.walkMin - b.walkMin);
    const closestId = sortedWalk[0].item.id;
    const closerMinDelta = Math.max(0, sortedWalk[1].walkMin - sortedWalk[0].walkMin);

    const sortedConsensus = [...perItem].sort((a, b) => b.consensus.score - a.consensus.score);
    const strongestConsensusId = sortedConsensus[0].item.id;

    return {
      perItem,
      topSalienceId,
      bestNetId,
      netDeltaUsd,
      bestAboundId,
      aboundDeltaPts,
      closestId,
      closerMinDelta,
      strongestConsensusId,
    };
  }, [comparedItems, layout.rectsById, memberTier, participants, travelerOrigins, votesByItem]);

  if (!compareOverlayOpen || comparedItems.length < 2 || !analytics) return null;

  const colClass =
    comparedItems.length === 3 ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 md:grid-cols-2';

  const handleLaunchTieBreakerPoll = () => {
    const anchorItemId = comparedItems[0].id;
    const options = comparedItems.map(
      (c) => `${c.title} ($${c.effectiveCost.toLocaleString()} net)`,
    );
    createPoll(anchorItemId, 'Which one should we lock?', options);
    setPollLaunched(true);
    pushNotification({
      title: 'Group Tie-Breaker Poll Launched',
      body: `Dropped "Which one should we lock?" (${comparedItems.length} finalists) into the Yjs room.`,
      channel: 'system',
    });
  };

  const handlePinWinner = (item: TravelItem) => {
    const tier = item.liveInventory.tiers[0];
    pinToTrip({
      itemId: item.id,
      title: item.title,
      vertical: item.vertical,
      location: item.location,
      region: item.region,
      imageUrl: item.imageUrl,
      tierName: tier.name,
      adults: 2,
      children: 0,
      checkIn: '2027-03-14',
      checkOut: '2027-03-19',
      refundable: true,
      price: item.price,
      effectiveCost: item.effectiveCost,
    });
    pushNotification({
      title: 'Compare Winner Pinned to Trip Dock',
      body: `${item.title} locked ($${item.effectiveCost.toLocaleString()} net).`,
      channel: 'system',
    });
    onExitToGrid();
  };

  return (
    <div
      ref={overlayRef}
      data-testid="compare-workbench-overlay"
      onClick={onExitToGrid}
      className="fixed inset-0 z-45 flex items-center justify-center bg-black/72 backdrop-blur-xl p-4 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass relative flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-[24px] border border-white/18 shadow-[0_32px_90px_rgba(0,0,0,0.85)]"
      >
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-black/45 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-black">
              <ArrowLeftRight className="h-3.5 w-3.5" />
              LOD 3 · Head-to-Head Compare ({comparedItems.length})
            </span>
            <span className="text-xs text-zinc-300 hidden sm:inline">
              Live rates verified exclusively for these {comparedItems.length} finalists · Zoom out 1 notch or press Esc for 4–6 card grid
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLaunchTieBreakerPoll}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                pollLaunched
                  ? 'bg-emerald-500/25 border border-emerald-400/60 text-emerald-200'
                  : 'bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-100'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              {pollLaunched ? 'Tie-Breaker Poll Live in Room' : 'Launch Group Tie-Breaker Poll'}
            </button>
            <button
              type="button"
              aria-label="Exit Compare Matrix"
              onClick={onExitToGrid}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Synchronized 6-Row Matrix */}
        <div className="overflow-y-auto p-5 space-y-4">
          {/* ROW 1: Hero Media, Title, Three-Ring / Portfolio Role Badge & Live Hold Status */}
          <div className={`grid ${colClass} gap-4`}>
            {analytics.perItem.map(({ item, portfolioRole }) => {
              const offer = liveOffersById[item.id];
              const holdSec = holdSecById[item.id] ?? 899;
              const ringBadge =
                item.ring === 1
                  ? { label: 'Ring 1 · Abound Villa', cls: 'bg-amber-400 text-black' }
                  : item.ring === 2
                    ? { label: 'Ring 2 · Bonvoy Bridge', cls: 'bg-sky-400 text-black' }
                    : { label: 'Ring 3 · Open Market', cls: 'bg-white/15 text-zinc-100' };
              const roleBadge =
                portfolioRole === 'pareto_contrast'
                  ? { label: 'Pareto Contrast', cls: 'bg-indigo-500/90 text-white' }
                  : portfolioRole === 'opportunity_probe'
                    ? { label: 'Opportunity Probe', cls: 'bg-teal-400/90 text-black' }
                    : { label: 'Core Fit', cls: 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/35' };

              return (
                <div
                  key={`hero-${item.id}`}
                  data-compare-col={item.id}
                  className="overflow-hidden rounded-2xl border border-white/12 bg-black/50"
                >
                  <div className="relative h-36 w-full">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                    <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${ringBadge.cls}`}>
                        {ringBadge.label}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${roleBadge.cls}`}>
                        {roleBadge.label}
                      </span>
                      <span className="rounded-full bg-black/70 px-2 py-0.5 text-[10px] text-zinc-200 border border-white/15">
                        {VERTICAL_LABELS[item.vertical]}
                      </span>
                    </div>
                    <div className="absolute right-2.5 top-2.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                          offer
                            ? 'bg-emerald-500/90 text-black'
                            : 'bg-black/75 text-amber-300 border border-amber-400/40'
                        }`}
                      >
                        <Clock className="h-2.5 w-2.5" />
                        {offer ? `Hold ${formatHoldClock(holdSec)}` : 'Verifying Live...'}
                      </span>
                    </div>
                    <div className="absolute inset-x-3 bottom-2.5">
                      <h3 className="text-[15px] font-semibold leading-tight text-white">
                        {item.title}
                      </h3>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-300">
                        <MapPin className="h-3 w-3 text-amber-300" />
                        <span>{item.location}</span>
                        <span className="ml-auto inline-flex items-center gap-0.5 font-mono-tabular text-amber-300">
                          <Star className="h-3 w-3 fill-amber-300" />
                          {item.rating.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ROW 2: Pricing & Dual Valuation + Automatic Winner Badges */}
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
              Pricing &amp; Dual Valuation
            </div>
            <div className={`grid ${colClass} gap-4`}>
              {analytics.perItem.map(({ item, arbitrage }) => {
                const isBestNet = item.id === analytics.bestNetId && analytics.netDeltaUsd > 0;
                const isBestAbound =
                  item.id === analytics.bestAboundId && analytics.aboundDeltaPts > 0;
                const perkSavings = Math.max(0, item.price - item.effectiveCost);

                return (
                  <div
                    key={`price-${item.id}`}
                    className={`rounded-xl border p-3 space-y-2 ${
                      isBestNet
                        ? 'border-emerald-400/55 bg-emerald-500/10'
                        : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.id === analytics.topSalienceId && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500 px-2 py-0.5 text-[10px] font-bold text-white">
                          <Sparkles className="h-2.5 w-2.5" /> Top Salience Fit
                        </span>
                      )}
                      {isBestNet && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400 px-2 py-0.5 text-[10px] font-bold text-black">
                          <Sparkles className="h-2.5 w-2.5" /> Best Net Value -$
                          {analytics.netDeltaUsd.toLocaleString()}
                        </span>
                      )}
                      {isBestAbound && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-black">
                          <Award className="h-2.5 w-2.5" /> Saves{' '}
                          {analytics.aboundDeltaPts.toLocaleString()} Abound Pts
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between">
                      <div>
                        <div className="text-[10px] text-zinc-400">Sticker Cash</div>
                        <div className="font-mono-tabular text-sm text-zinc-300 line-through decoration-zinc-500/70">
                          ${item.price.toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-emerald-300">Effective Net Cost</div>
                        <div className="font-mono-tabular text-lg font-bold text-white">
                          ${item.effectiveCost.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <div className="text-[10.5px] text-zinc-400 flex justify-between border-t border-white/8 pt-1.5">
                      <span>Perk &amp; Points Offset</span>
                      <span className="font-mono-tabular text-emerald-300">
                        -${perkSavings.toLocaleString()}
                      </span>
                    </div>

                    {showBackstage && (
                      <div
                        data-testid="compare-backstage-economics"
                        className="rounded-lg bg-violet-500/15 border border-violet-400/40 p-2 text-[10px] text-violet-100 space-y-0.5"
                      >
                        {(() => {
                          const fin = deriveAdvisorFinancials(item);
                          return (
                            <>
                              <div className="flex justify-between font-semibold">
                                <span>{fin.consortiumProgram}</span>
                                <span className="font-mono-tabular text-violet-200">
                                  {fin.commissionPercent}% Comm · {fin.gdsBookingClass}
                                </span>
                              </div>
                              <div className="flex justify-between text-zinc-300">
                                <span>Net ${fin.netRate.toLocaleString()} / Client ${fin.grossClientRate.toLocaleString()}</span>
                                <span className="font-mono-tabular text-emerald-300">
                                  +${Math.round((fin.grossClientRate * fin.commissionPercent) / 100)}
                                </span>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}

                    {arbitrage && arbitrage.length > 0 && (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-400/30 p-2 space-y-1 text-[10px]">
                        <div className="font-semibold text-amber-200 flex items-center justify-between">
                          <span>MVC Split-Stay Arbitrage (A / B / C)</span>
                          <span className="font-mono-tabular">${ABOUND_MAINTENANCE_COST_PER_PT}/pt</span>
                        </div>
                        {arbitrage.map((opt) => (
                          <div key={opt.id} className="flex items-center justify-between text-zinc-200">
                            <span className="truncate pr-2">{opt.title}</span>
                            <span className="font-mono-tabular shrink-0 text-amber-200">
                              {opt.clubPointsRequired.toLocaleString()} pts + ${opt.outOfPocketCash}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ROW 3: Logistics & Geography */}
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
              Logistics, Geography &amp; Multi-Origin Convergence
            </div>
            <div className={`grid ${colClass} gap-4`}>
              {analytics.perItem.map(({ item, walkMin, convergence }) => {
                const isClosest = item.id === analytics.closestId && analytics.closerMinDelta > 0;
                return (
                  <div
                    key={`log-${item.id}`}
                    className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-zinc-300">
                        <Plane className="h-3.5 w-3.5 text-sky-300" />
                        Transit: <strong className="font-mono-tabular text-white">{item.durationHours}h</strong>
                      </span>
                      {isClosest && (
                        <span className="rounded-full bg-sky-400/25 border border-sky-400/50 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                          {analytics.closerMinDelta}m Closer
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <span>Anchor Proximity</span>
                      <span className="font-mono-tabular text-zinc-200">
                        {walkMin}m walk · {item.distanceToCenterMi.toFixed(1)} mi
                      </span>
                    </div>
                    <div className="rounded-lg bg-black/45 border border-white/8 px-2 py-1 text-[10.5px] text-sky-200 flex items-center justify-between">
                      <span>{travelerOrigins.map((o) => o.originAirport).join(' + ')}</span>
                      <span className="font-mono-tabular font-semibold">
                        {convergence.spreadMinutes}m spread
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ROW 4: Verified Trait Physics */}
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
              Verified Trait Physics &amp; Occupancy
            </div>
            <div className={`grid ${colClass} gap-4`}>
              {analytics.perItem.map(({ item }) => {
                const tp = item.traitPhysics;
                return (
                  <div
                    key={`phys-${item.id}`}
                    className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1.5 text-[11px]"
                  >
                    <div className="flex flex-wrap gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 border border-sky-400/30 px-2 py-0.5 text-sky-200">
                        <Wifi className="h-3 w-3" /> {tp?.wifiMbps ?? 160} Mbps ·{' '}
                        {tp?.workspaceType ?? 'Dedicated Desk'}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-emerald-200">
                        <ShieldCheck className="h-3 w-3" /> {tp?.stepFreeClearanceIn ?? 34}"{' '}
                        {tp?.rollInShower ? 'Roll-In' : 'Step-Free'}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 text-amber-200">
                        <PawPrint className="h-3 w-3" /> {tp?.petPolicy ?? 'Pets on Request'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-zinc-400 pt-1">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3" /> Capacity
                      </span>
                      <span className="font-medium text-zinc-200">
                        Up to {item.specs.maxGuests} guests ·{' '}
                        {item.aboundVilla ? 'Studio / 1BR / 2BR Lock-Off' : item.liveInventory.tiers[0].name}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ROW 5: Salience Contributors, Group Consensus & Micro-Poll */}
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
              Salience Contributors &amp; Group Consensus (Least-Misery Fit)
            </div>
            <div className={`grid ${colClass} gap-4`}>
              {analytics.perItem.map(({ item, upvotes, vetoes, consensus, attributions }) => {
                const isStrongest = item.id === analytics.strongestConsensusId;
                return (
                  <div
                    key={`cons-${item.id}`}
                    className={`rounded-xl border p-3 space-y-2 text-[11px] ${
                      isStrongest
                        ? 'border-amber-400/50 bg-amber-500/10'
                        : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    {attributions.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {attributions.slice(0, 3).map((chip) => (
                          <span
                            key={chip.key}
                            className="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-2 py-0.5 text-[9.5px] text-zinc-200"
                          >
                            <span>{chip.label}</span>
                            <span className="font-mono-tabular text-amber-300">
                              {Math.round(chip.weightShare * 100)}%
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-white">
                        <ThumbsUp className="h-3 w-3 text-emerald-300" /> {upvotes} Up · {vetoes} Veto
                      </span>
                      {isStrongest && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[9.5px] font-bold text-black">
                          <CheckCircle2 className="h-2.5 w-2.5" /> Strongest Group Consensus
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-zinc-300">
                      <span>Least-Misery Score</span>
                      <span className="font-mono-tabular font-bold text-amber-300">
                        {consensus.score.toFixed(2)} / 10
                      </span>
                    </div>
                    <div className="text-[10px] text-zinc-400">{consensus.explanation}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ROW 6: Action Row (Swap Candidate, Inspect 360 LOD 4, Pin Winner / Reserve) */}
          <div className={`grid ${colClass} gap-4 pt-2 border-t border-white/10`}>
            {analytics.perItem.map(({ item }) => {
              // Sort Swap Candidates so highest-MMR `pareto_contrast` neighbor appears FIRST!
              const availableSwaps = swapCandidates
                .filter((c) => c.id !== item.id && !compareItemIds.includes(c.id))
                .sort((a, b) => {
                  const ra = layout.rectsById[a.id]?.portfolioRole === 'pareto_contrast' ? 0 : 1;
                  const rb = layout.rectsById[b.id]?.portfolioRole === 'pareto_contrast' ? 0 : 1;
                  if (ra !== rb) return ra - rb;
                  return (layout.rectsById[b.id]?.priorityScore ?? 0) - (layout.rectsById[a.id]?.priorityScore ?? 0);
                });
              return (
                <div
                  key={`act-${item.id}`}
                  className="flex flex-col gap-2 rounded-xl border border-white/10 bg-black/45 p-3"
                >
                  <div className="flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                    <select
                      aria-label={`Swap candidate for ${item.title}`}
                      value=""
                      onChange={(e) => {
                        if (e.target.value) swapCompareItem(item.id, e.target.value);
                      }}
                      className="w-full rounded-lg bg-zinc-900 border border-white/15 px-2 py-1 text-[11px] text-zinc-200 focus:border-amber-400/60 focus:outline-none"
                    >
                      <option value="">Swap Candidate (MMR Pareto Contrast first)...</option>
                      {availableSwaps.map((cand) => {
                        const isContrast =
                          layout.rectsById[cand.id]?.portfolioRole === 'pareto_contrast';
                        return (
                          <option key={cand.id} value={cand.id}>
                            {isContrast ? '★ Pareto Contrast · ' : ''}
                            {cand.title} (${cand.effectiveCost.toLocaleString()})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onInspect360(item.id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 px-3 py-2 text-[11px] font-semibold text-white transition cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5 text-sky-300" />
                      Inspect 360°
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePinWinner(item)}
                      className="oasis-amber-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-bold cursor-pointer"
                    >
                      <Pin className="h-3.5 w-3.5" />
                      Pin Winner
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
