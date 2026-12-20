import { ChevronLeft, ChevronRight, Grid, QrCode, WifiOff } from 'lucide-react';
import {
  formatMinutesAsClock,
  type OnTripAnchor,
  type OnTripTimelineSnapshot,
} from '../services/onTripEngine';

interface NowLockedBarProps {
  timeline: OnTripTimelineSnapshot;
  activeIndex: number;
  offlineMode: boolean;
  pendingOfflineCount: number;
  onStepIndex: (nextIndex: number) => void;
  onOpenQrPass: (anchor: OnTripAnchor) => void;
  onUnlockGrid: () => void;
}

/**
 * Mobile One-Handed "Now-Locked" Ergonomic Controller:
 * Auto-engages on < 768px viewports in on_trip mode (or via HUD toggle on desktop/tablet).
 * Steps sequentially across timeline anchors without accidental 2D drift, opens LOD 2A/2B
 * QR & Taxi passes in 1 tap, and lets users unlock the full 4-6 card grid anytime.
 */
export function NowLockedBar({
  timeline,
  activeIndex,
  offlineMode,
  pendingOfflineCount,
  onStepIndex,
  onOpenQrPass,
  onUnlockGrid,
}: NowLockedBarProps) {
  const anchors = timeline.anchors;
  if (anchors.length === 0) return null;
  const safeIdx = Math.max(0, Math.min(anchors.length - 1, activeIndex));
  const current = anchors[safeIdx];

  return (
    <div
      data-testid="now-locked-bar"
      className="pointer-events-auto fixed inset-x-4 bottom-24 z-35 mx-auto max-w-lg oasis-glass rounded-2xl border border-amber-400/45 p-3 shadow-[0_18px_50px_rgba(0,0,0,0.75)] space-y-2"
    >
      <div className="flex items-center justify-between gap-2 text-[10.5px]">
        <div className="flex items-center gap-1.5">
          <span className="rounded-full bg-amber-400 px-2 py-0.5 font-bold text-black">
            Now-Locked ({safeIdx + 1}/{anchors.length})
          </span>
          {offlineMode && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/45 px-2 py-0.5 font-semibold text-emerald-200">
              <WifiOff className="h-2.5 w-2.5" /> Offline Ready
              {pendingOfflineCount > 0 ? ` · ${pendingOfflineCount} queued` : ''}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onUnlockGrid}
          className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-200 cursor-pointer"
        >
          <Grid className="h-3 w-3" /> Unlock 4–6 Grid
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Previous anchor"
          disabled={safeIdx <= 0}
          onClick={() => onStepIndex(safeIdx - 1)}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => onOpenQrPass(current)}
          className="flex-1 min-w-0 rounded-xl bg-black/55 border border-white/12 hover:border-amber-400/60 px-3 py-2 text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="font-mono-tabular font-bold text-amber-300">
              {formatMinutesAsClock(current.startMinute)} · {current.pnr}
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
              <QrCode className="h-3 w-3" /> Tap for QR &amp; Taxi
            </span>
          </div>
          <div className="truncate text-xs font-semibold text-white mt-0.5">{current.title}</div>
          <div className="truncate text-[10px] text-zinc-400">{current.gateOrRoom}</div>
        </button>

        <button
          type="button"
          aria-label="Up Next anchor"
          disabled={safeIdx >= anchors.length - 1}
          onClick={() => onStepIndex(safeIdx + 1)}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
