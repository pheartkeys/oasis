import { ArrowLeftRight, Clock, Compass, MapPin, Pin, Sparkles, Split } from 'lucide-react';
import {
  formatMinutesAsClock,
  type GapFillerCandidate,
  type OnTripAnchor,
  type OnTripTimelineSnapshot,
} from '../services/onTripEngine';

interface OnTripTimelineOverlayProps {
  timeline: OnTripTimelineSnapshot;
  compareTrayIds: string[];
  onFocusAnchor: (anchor: OnTripAnchor) => void;
  onCompareGapCandidates: (candidates: GapFillerCandidate[]) => void;
  onToggleCompareItem: (itemId: string) => void;
  onSlotGapCandidate: (candidate: GapFillerCandidate) => void;
}

export function OnTripTimelineOverlay({
  timeline,
  compareTrayIds,
  onFocusAnchor,
  onCompareGapCandidates,
  onToggleCompareItem,
  onSlotGapCandidate,
}: OnTripTimelineOverlayProps) {
  return (
    <div
      data-testid="ontrip-timeline-overlay"
      className="pointer-events-none fixed inset-x-4 top-[116px] z-25 flex flex-col gap-2"
    >
      {/* Chronological Ribbon around Glowing "NOW" Playhead */}
      <div className="pointer-events-auto oasis-glass flex items-stretch gap-2 overflow-x-auto rounded-2xl border border-amber-400/25 bg-black/72 p-2.5 backdrop-blur-xl">
        {/* Completed Past Events (Compressed Left of NOW) */}
        {timeline.completedAnchors.length > 0 && (
          <div className="flex shrink-0 items-center gap-1.5 pr-2 border-r border-white/10 opacity-65">
            {timeline.completedAnchors.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => onFocusAnchor(a)}
                className="flex flex-col justify-between rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-1.5 text-left w-36 hover:border-white/25 transition cursor-pointer"
              >
                <span className="font-mono-tabular text-[9.5px] text-zinc-400">
                  {formatMinutesAsClock(a.startMinute)} · Done
                </span>
                <span className="truncate text-[11px] font-medium text-zinc-300">{a.title}</span>
              </button>
            ))}
          </div>
        )}

        {/* Glowing Vertical NOW Playhead */}
        <div
          data-testid="ontrip-now-playhead"
          className="flex shrink-0 flex-col items-center justify-center px-1.5"
        >
          <span className="rounded-full bg-amber-400 px-2 py-0.5 font-mono-tabular text-[9.5px] font-bold uppercase tracking-wider text-black shadow-[0_0_18px_rgba(245,158,11,0.75)]">
            NOW · {timeline.nowLabel}
          </span>
          <div className="mt-1 h-full min-h-[28px] w-[2px] rounded-full bg-gradient-to-b from-amber-400 via-amber-400/60 to-transparent" />
        </div>

        {/* Upcoming Anchors + Interleaved Fluid Gap-Filler Mini-Treemaps */}
        <div className="flex items-stretch gap-2">
          {timeline.activeOrUpcomingAnchors.map((anchor) => {
            const matchingGap = timeline.gaps.find((g) => g.afterAnchorId === anchor.id);
            const isHeroUrgent =
              anchor.status === 'imminent' ||
              anchor.status === 'active' ||
              anchor.status === 'disrupted';

            return (
              <div key={anchor.id} className="flex items-stretch gap-2">
                <button
                  type="button"
                  data-testid={`ontrip-anchor-${anchor.id}`}
                  onClick={() => onFocusAnchor(anchor)}
                  className={`flex flex-col justify-between rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                    anchor.status === 'disrupted'
                      ? 'w-60 bg-rose-950/70 border-rose-400/80 shadow-[0_0_24px_rgba(244,63,94,0.35)]'
                      : isHeroUrgent
                        ? 'w-56 bg-amber-500/18 border-amber-400/70 shadow-[0_0_22px_rgba(245,158,11,0.22)]'
                        : 'w-44 bg-white/[0.04] border-white/12 hover:border-amber-300/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[9.5px]">
                    <span className="font-mono-tabular font-semibold text-amber-300">
                      {formatMinutesAsClock(anchor.startMinute)}
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-semibold ${
                        anchor.status === 'disrupted'
                          ? 'bg-rose-500 text-white'
                          : isHeroUrgent
                            ? 'bg-amber-400 text-black'
                            : 'bg-white/10 text-zinc-300'
                      }`}
                    >
                      {anchor.countdownMin <= 0
                        ? 'LIVE NOW'
                        : `T-${anchor.countdownMin}m`}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[12px] font-semibold text-white">
                    {anchor.title}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-zinc-300">
                    <span className="truncate">{anchor.gateOrRoom}</span>
                    <span className="shrink-0 font-mono-tabular text-sky-300">
                      {anchor.gpsWalkMin}m {anchor.transitMode}
                    </span>
                  </div>
                </button>

                {/* Embedded Fluid Gap-Filler Mini-Treemap for unscheduled windows >= 60m */}
                {matchingGap && matchingGap.candidates.length > 0 && (
                  <div
                    data-testid={`ontrip-gap-${matchingGap.id}`}
                    className="flex flex-col justify-between rounded-xl border border-dashed border-teal-400/55 bg-teal-950/35 px-2.5 py-1.5 w-72 shrink-0"
                  >
                    <div className="flex items-center justify-between gap-1 text-[9.5px]">
                      <span className="inline-flex items-center gap-1 font-semibold text-teal-200">
                        <Sparkles className="h-3 w-3 text-teal-300" />
                        Open Gap · {matchingGap.durationMin}m Free
                      </span>
                      {matchingGap.candidates.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => onCompareGapCandidates(matchingGap.candidates.slice(0, 3))}
                          className="inline-flex items-center gap-0.5 rounded-full bg-sky-400/20 hover:bg-sky-400 hover:text-black border border-sky-400/45 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200 transition cursor-pointer"
                        >
                          <ArrowLeftRight className="h-2.5 w-2.5" /> Compare Top 2
                        </button>
                      )}
                    </div>

                    {/* Mini Priority-Weighted Treemap Grid of Nearby Open Candidates */}
                    <div className="mt-1 grid grid-cols-2 gap-1">
                      {matchingGap.candidates.slice(0, 2).map((cand) => {
                        const inTray = compareTrayIds.includes(cand.item.id);
                        return (
                          <div
                            key={cand.item.id}
                            className="flex flex-col justify-between rounded-lg bg-black/55 border border-white/10 p-1.5"
                          >
                            <div className="truncate text-[10px] font-semibold text-white">
                              {cand.item.title}
                            </div>
                            <div className="flex items-center justify-between text-[9px] text-zinc-400">
                              <span className="inline-flex items-center gap-0.5">
                                <MapPin className="h-2.5 w-2.5 text-teal-300" /> {cand.walkMin}m
                              </span>
                              <span className="font-mono-tabular text-emerald-300">
                                ${cand.item.effectiveCost}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onSlotGapCandidate(cand)}
                                className="flex-1 inline-flex items-center justify-center gap-0.5 rounded bg-amber-400 hover:bg-amber-300 px-1.5 py-0.5 text-[9px] font-bold text-black cursor-pointer"
                              >
                                <Pin className="h-2.5 w-2.5" /> Slot Into Gap
                              </button>
                              <button
                                type="button"
                                aria-label={`Compare gap candidate ${cand.item.title}`}
                                onClick={() => onToggleCompareItem(cand.item.id)}
                                className={`rounded px-1 py-0.5 text-[9px] border cursor-pointer ${
                                  inTray
                                    ? 'bg-sky-400 text-black border-sky-300 font-bold'
                                    : 'bg-white/10 text-zinc-200 border-white/15 hover:border-sky-400'
                                }`}
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Phase 3C Split-and-Rejoin Parallel Group Tracks */}
          {timeline.splitTrackAnchors.length > 0 && (
            <div className="flex shrink-0 flex-col justify-between rounded-xl border border-indigo-400/45 bg-indigo-950/40 px-2.5 py-1.5 w-56">
              <div className="flex items-center gap-1 text-[9.5px] font-semibold text-indigo-200">
                <Split className="h-3 w-3 text-indigo-300" />
                Split-and-Rejoin Parallel Tracks
              </div>
              <div className="mt-1 space-y-1">
                {timeline.splitTrackAnchors.slice(0, 2).map((st) => (
                  <div
                    key={st.id}
                    className="rounded bg-black/50 px-2 py-1 text-[9.5px] text-zinc-200 flex items-center justify-between gap-1"
                  >
                    <span className="truncate font-medium">{st.title}</span>
                    <span className="shrink-0 text-indigo-300 font-mono-tabular">
                      <Clock className="inline h-2.5 w-2.5 mr-0.5" />
                      {formatMinutesAsClock(st.startMinute)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Live GPS Proximity Subtitle */}
      <div className="flex items-center justify-between px-1 text-[10px] text-zinc-400">
        <span className="inline-flex items-center gap-1 rounded-full bg-black/70 border border-white/10 px-2.5 py-0.5">
          <Compass className="h-3 w-3 text-amber-300" />
          Live GPS: <strong className="text-zinc-200">{timeline.travelerGps.label}</strong> · Y-Axis ordered by live walk/transit ETA
        </span>
      </div>
    </div>
  );
}
