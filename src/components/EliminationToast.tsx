import { useEffect, useState } from 'react';
import { RotateCcw, Sparkles, X } from 'lucide-react';
import { useOasisStore } from '../store/oasisStore';

/**
 * Non-blocking 3.5s Floating HUD Pill for Scoped Option Elimination:
 *   Removed "[Title]" · [Undo] · Teach Oasis: [Too pricey] [Too far] [Too crowded / wrong vibe] [Just this one]
 * Standalone App sibling with narrow Zustand selectors so toast ticks never re-render SpatialCanvas.
 */
export function EliminationToast() {
  const activeToastId = useOasisStore((s) => s.eliminationState.activeToastId);
  const history = useOasisStore((s) => s.eliminationState.history);
  const undoElimination = useOasisStore((s) => s.undoElimination);
  const applyEliminationReason = useOasisStore((s) => s.applyEliminationReason);
  const dismissEliminationToast = useOasisStore((s) => s.dismissEliminationToast);

  const [hovered, setHovered] = useState(false);

  const activeRecord = activeToastId
    ? history.find((r) => r.id === activeToastId) ?? null
    : null;

  useEffect(() => {
    if (!activeRecord || hovered) return;
    const t = window.setTimeout(() => {
      dismissEliminationToast();
    }, 3500);
    return () => window.clearTimeout(t);
  }, [activeRecord, dismissEliminationToast, hovered]);

  if (!activeRecord) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="elimination-toast"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 max-w-[94vw] oasis-glass flex flex-wrap items-center gap-2 rounded-2xl border border-amber-400/45 bg-black/85 px-3.5 py-2 text-[11px] text-zinc-100 shadow-[0_18px_50px_rgba(0,0,0,0.75)] backdrop-blur-2xl"
    >
      <span className="font-medium text-white truncate max-w-[200px]">
        Removed &ldquo;{activeRecord.itemTitle}&rdquo;
      </span>

      <button
        type="button"
        data-testid="elimination-undo-btn"
        onClick={() => undoElimination(activeRecord.id)}
        className="inline-flex items-center gap-1 rounded-full bg-amber-400 hover:bg-amber-300 px-2.5 py-0.5 text-[10.5px] font-bold text-black transition cursor-pointer"
      >
        <RotateCcw className="h-3 w-3" /> Undo
      </button>

      {activeRecord.autoClusterDetected ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
          <Sparkles className="h-3 w-3" /> Pattern learned (3x cluster → -0.25 session nudge)
        </span>
      ) : (
        <div className="flex flex-wrap items-center gap-1 border-l border-white/15 pl-2">
          <span className="text-[10px] text-zinc-400 font-medium">Teach Oasis:</span>
          <button
            type="button"
            data-testid="teach-too-pricey-btn"
            onClick={() => applyEliminationReason(activeRecord.id, 'too_pricey')}
            className="rounded-full bg-white/10 hover:bg-amber-400/25 hover:text-amber-200 border border-white/10 px-2 py-0.5 text-[10px] font-medium transition cursor-pointer"
          >
            Too pricey
          </button>
          <button
            type="button"
            data-testid="teach-too-far-btn"
            onClick={() => applyEliminationReason(activeRecord.id, 'too_far')}
            className="rounded-full bg-white/10 hover:bg-amber-400/25 hover:text-amber-200 border border-white/10 px-2 py-0.5 text-[10px] font-medium transition cursor-pointer"
          >
            Too far
          </button>
          <button
            type="button"
            data-testid="teach-wrong-vibe-btn"
            onClick={() => applyEliminationReason(activeRecord.id, 'too_crowded_wrong_vibe')}
            className="rounded-full bg-white/10 hover:bg-amber-400/25 hover:text-amber-200 border border-white/10 px-2 py-0.5 text-[10px] font-medium transition cursor-pointer"
          >
            Too crowded / wrong vibe
          </button>
          <button
            type="button"
            data-testid="teach-just-this-one-btn"
            onClick={() => applyEliminationReason(activeRecord.id, 'just_this_one')}
            className="rounded-full bg-white/5 hover:bg-white/15 border border-white/10 px-2 py-0.5 text-[10px] text-zinc-300 transition cursor-pointer"
          >
            Just this one
          </button>
        </div>
      )}

      <button
        type="button"
        aria-label="Dismiss toast"
        onClick={dismissEliminationToast}
        className="rounded-full p-0.5 text-zinc-400 hover:text-white cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
