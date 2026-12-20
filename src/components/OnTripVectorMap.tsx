import { ArrowLeftRight, Compass, Navigation, Pin, Sparkles } from 'lucide-react';
import type { PeerPresence } from '../multiplayer/roomSync';
import {
  formatMinutesAsClock,
  type GapFillerCandidate,
  type OnTripAnchor,
  type OnTripTimelineSnapshot,
} from '../services/onTripEngine';

interface OnTripVectorMapProps {
  timeline: OnTripTimelineSnapshot;
  peers: PeerPresence[];
  offlineMode?: boolean;
  onSelectAnchor: (anchor: OnTripAnchor) => void;
  onSlotGapCandidate: (candidate: GapFillerCandidate) => void;
  onCompareGapCandidates: (candidates: GapFillerCandidate[]) => void;
  onBackToMosaic: () => void;
}

/**
 * 1-Tap Animated Live Vector Map Morph:
 * Smoothly transitions active On-Trip day cards onto a dark oasis-ui vector route map
 * with chronological SVG route polylines, transit ETA pills, live traveler + co-planner
 * GPS pins, and nearby Gap-Filler pins.
 */
export function OnTripVectorMap({
  timeline,
  peers,
  offlineMode = false,
  onSelectAnchor,
  onSlotGapCandidate,
  onCompareGapCandidates,
  onBackToMosaic,
}: OnTripVectorMapProps) {
  const anchors = timeline.anchors;
  const firstGap = timeline.gaps[0] ?? null;

  return (
    <div
      data-testid="ontrip-vector-map"
      className="fixed inset-0 z-20 flex flex-col bg-[#060911] transition-all duration-500 ease-out"
    >
      {/* Topographic / Coastal Dark Vector Grid SVG Layer */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <radialGradient id="oasisMapGlow" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="rgba(56,189,248,0.14)" />
            <stop offset="55%" stopColor="rgba(15,23,42,0.55)" />
            <stop offset="100%" stopColor="rgba(6,7,9,0.98)" />
          </radialGradient>
        </defs>
        <rect x="0" y="0" width="100" height="100" fill="url(#oasisMapGlow)" />

        {/* Vector Roads & Coastal Contour Lines */}
        {[15, 30, 45, 60, 75, 90].map((v) => (
          <g key={`grid-${v}`}>
            <line x1="0" y1={v} x2="100" y2={v} stroke="rgba(255,255,255,0.045)" strokeWidth="0.16" />
            <line x1={v} y1="0" x2={v} y2="100" stroke="rgba(255,255,255,0.045)" strokeWidth="0.16" />
          </g>
        ))}
        <path
          d="M 0 72 Q 25 60 48 68 T 100 58 L 100 100 L 0 100 Z"
          fill="rgba(14,165,233,0.09)"
          stroke="rgba(56,189,248,0.28)"
          strokeWidth="0.25"
        />

        {/* Chronological Curved Route Polylines */}
        {anchors.slice(0, -1).map((a, idx) => {
          const b = anchors[idx + 1];
          const mx = (a.gpsCoords.xPct + b.gpsCoords.xPct) / 2;
          const my = (a.gpsCoords.yPct + b.gpsCoords.yPct) / 2 - 7;
          const isCompletedLeg = a.status === 'completed' && b.status === 'completed';
          return (
            <path
              key={`leg-${a.id}-${b.id}`}
              d={`M ${a.gpsCoords.xPct} ${a.gpsCoords.yPct} Q ${mx} ${my} ${b.gpsCoords.xPct} ${b.gpsCoords.yPct}`}
              fill="none"
              stroke={
                b.status === 'disrupted'
                  ? '#fb7185'
                  : isCompletedLeg
                    ? 'rgba(148,163,184,0.35)'
                    : '#f59e0b'
              }
              strokeWidth={b.status === 'imminent' || b.status === 'active' ? '0.55' : '0.38'}
              strokeDasharray={b.transitMode === 'flight' ? '1.4 1.0' : 'none'}
            />
          );
        })}
      </svg>

      {/* Route Leg Transit Mode / ETA Pills */}
      {anchors.slice(0, -1).map((a, idx) => {
        const b = anchors[idx + 1];
        const mx = (a.gpsCoords.xPct + b.gpsCoords.xPct) / 2;
        const my = (a.gpsCoords.yPct + b.gpsCoords.yPct) / 2 - 4;
        return (
          <div
            key={`eta-${a.id}-${b.id}`}
            style={{ left: `${mx}%`, top: `${my}%` }}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/80 border border-amber-400/40 px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-amber-200 backdrop-blur-md"
          >
            {b.transitBufferMin}m {b.transitMode}
          </div>
        );
      })}

      {/* Live Traveler GPS Beacon */}
      <div
        style={{
          left: `${timeline.travelerGps.xPct}%`,
          top: `${timeline.travelerGps.yPct}%`,
        }}
        className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1"
      >
        <div className="relative flex h-5 w-5 items-center justify-center">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
          <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-sky-400 ring-2 ring-white" />
        </div>
        <span className="rounded-full bg-sky-500/90 px-2 py-0.5 text-[9.5px] font-bold text-black shadow-lg whitespace-nowrap">
          You · Live GPS
        </span>
      </div>

      {/* Live Co-Planner GPS Avatar Pins from Multiplayer Store */}
      {peers.map((peer, idx) => {
        const px = Math.min(88, Math.max(12, timeline.travelerGps.xPct + 8 + idx * 14));
        const py = Math.min(82, Math.max(20, timeline.travelerGps.yPct + (idx % 2 === 0 ? -9 : 11)));
        return (
          <div
            key={`map-peer-${peer.userId}`}
            style={{ left: `${px}%`, top: `${py}%` }}
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 rounded-full bg-black/80 border border-white/20 px-2 py-0.5 text-[10px] text-white shadow-lg"
          >
            <span
              style={{ backgroundColor: peer.color }}
              className="flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-black"
            >
              {peer.name[0]}
            </span>
            <span>{peer.name} · {4 + idx * 3}m away</span>
          </div>
        );
      })}

      {/* Morphed Chronological Anchor Map Cards */}
      {anchors.map((anchor, idx) => {
        const isHero =
          anchor.status === 'imminent' ||
          anchor.status === 'active' ||
          anchor.status === 'disrupted';
        return (
          <button
            key={`map-pin-${anchor.id}`}
            type="button"
            onClick={() => onSelectAnchor(anchor)}
            style={{
              left: `${anchor.gpsCoords.xPct}%`,
              top: `${anchor.gpsCoords.yPct}%`,
            }}
            className={`absolute z-25 -translate-x-1/2 -translate-y-1/2 flex flex-col gap-0.5 rounded-2xl border px-3 py-2 text-left transition-all duration-300 hover:scale-105 cursor-pointer backdrop-blur-xl ${
              anchor.status === 'disrupted'
                ? 'w-56 bg-rose-950/90 border-rose-400 shadow-[0_0_28px_rgba(244,63,94,0.45)]'
                : isHero
                  ? 'w-56 bg-zinc-950/92 border-amber-400 shadow-[0_0_26px_rgba(245,158,11,0.35)]'
                  : 'w-48 bg-zinc-950/85 border-white/18 hover:border-amber-300'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-[9.5px]">
              <span className="inline-flex items-center gap-1 font-mono-tabular font-bold text-amber-300">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[9px] text-black">
                  {idx + 1}
                </span>
                {formatMinutesAsClock(anchor.startMinute)}
              </span>
              <span className="font-mono-tabular text-sky-300">{anchor.gpsWalkMin}m walk</span>
            </div>
            <div className="truncate text-xs font-semibold text-white">{anchor.title}</div>
            <div className="flex items-center justify-between text-[10px] text-zinc-400">
              <span className="truncate">{anchor.gateOrRoom}</span>
              <span className="font-mono-tabular text-emerald-300">{anchor.pnr}</span>
            </div>
          </button>
        );
      })}

      {/* Nearby Gap-Filler Map Pins */}
      {firstGap &&
        firstGap.candidates.slice(0, 2).map((cand, idx) => (
          <div
            key={`map-gap-${cand.item.id}`}
            style={{
              left: `${52 + idx * 14}%`,
              top: `${36 + idx * 18}%`,
            }}
            className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-xl border border-teal-400/60 bg-teal-950/85 px-2.5 py-1.5 backdrop-blur-md shadow-xl w-44"
          >
            <div className="flex items-center gap-1 text-[9px] font-semibold text-teal-200">
              <Sparkles className="h-2.5 w-2.5 text-teal-300" />
              Gap Pin · {cand.walkMin}m walk
            </div>
            <div className="truncate text-[11px] font-semibold text-white">{cand.item.title}</div>
            <div className="mt-1 flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSlotGapCandidate(cand)}
                className="flex-1 inline-flex items-center justify-center gap-0.5 rounded bg-amber-400 hover:bg-amber-300 px-1.5 py-0.5 text-[9.5px] font-bold text-black cursor-pointer"
              >
                <Pin className="h-2.5 w-2.5" /> Slot
              </button>
              {idx === 0 && firstGap.candidates.length >= 2 && (
                <button
                  type="button"
                  onClick={() => onCompareGapCandidates(firstGap.candidates.slice(0, 2))}
                  className="inline-flex items-center gap-0.5 rounded bg-sky-400/25 border border-sky-400/50 px-1.5 py-0.5 text-[9.5px] text-sky-200 cursor-pointer"
                >
                  <ArrowLeftRight className="h-2.5 w-2.5" />
                </button>
              )}
            </div>
          </div>
        ))}

      {/* Bottom Floating Vector Map Legend & Morph-Back Pill */}
      <div className="fixed bottom-24 left-1/2 z-30 -translate-x-1/2 flex items-center gap-2 rounded-full oasis-glass border border-white/15 px-3.5 py-1.5 text-[11px] text-zinc-200">
        <Navigation className="h-3.5 w-3.5 text-amber-300" />
        <span>
          Live Route Map · {anchors.length} Anchors
          {offlineMode ? ' · Cached Offline Vector Tiles' : ''}
        </span>
        <button
          type="button"
          onClick={onBackToMosaic}
          className="ml-1 inline-flex items-center gap-1 rounded-full bg-amber-400 hover:bg-amber-300 px-2.5 py-0.5 text-[10.5px] font-bold text-black cursor-pointer"
        >
          <Compass className="h-3 w-3" /> Morph to Mosaic
        </button>
      </div>
    </div>
  );
}
