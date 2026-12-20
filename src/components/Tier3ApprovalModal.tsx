import { ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { useConciergeStore } from '../store/conciergeStore';

/**
 * Tier 3 Hard Human Confirmation Gate Modal:
 * Blocks ALL high-risk or irreversible actions (payment capture, non-refundable bookings,
 * irreversible loyalty/Abound point transfers or banking elections, PNR cancellations,
 * or passport/PII sharing) even when triggered by Voice or MCP Drive Mode.
 */
export function Tier3ApprovalModal() {
  const pending = useConciergeStore((s) => s.pendingTier3);
  const resolveTier3Gate = useConciergeStore((s) => s.resolveTier3Gate);

  if (!pending) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Tier 3 Hard Human Confirmation Gate"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-2xl p-4"
    >
      <div className="oasis-glass w-full max-w-md rounded-[24px] border border-rose-400/50 p-6 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-300">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                Tier 3 Hard Human Confirmation Gate
              </div>
              <h2 className="text-base font-bold text-white">{pending.summary}</h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Reject Tier 3 action"
            onClick={() => resolveTier3Gate(false)}
            className="rounded-full bg-white/10 p-1 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl bg-black/50 border border-white/10 p-3.5 text-xs space-y-2">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Requested By</span>
            <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono-tabular text-rose-200">
              {pending.callerSource}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Action Kind</span>
            <span className="font-mono-tabular text-amber-300">{pending.actionKind}</span>
          </div>
          <p className="pt-1 border-t border-white/10 text-zinc-200 leading-relaxed">
            {pending.details}
          </p>
        </div>

        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Autonomous execution is strictly prohibited for Tier 3 operations—even in Voice or MCP
          Drive Mode. Click below only if you explicitly authorize this action.
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => resolveTier3Gate(false)}
            className="rounded-xl bg-white/10 hover:bg-white/18 px-4 py-2 text-xs font-semibold text-zinc-200 cursor-pointer"
          >
            Block &amp; Cancel
          </button>
          <button
            type="button"
            onClick={() => resolveTier3Gate(true)}
            className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" /> Explicitly Approve Tier 3
          </button>
        </div>
      </div>
    </div>
  );
}
