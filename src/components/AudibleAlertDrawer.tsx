import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Compass,
  FileText,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { ActiveDisruptionPlan, PreSolvedAudible } from '../services/audibleEngine';

interface AudibleAlertDrawerProps {
  disruption: ActiveDisruptionPlan | null;
  open: boolean;
  appliedAudibleId: string | null;
  onClose: () => void;
  onApplyAudible: (audible: PreSolvedAudible) => void;
  onCompareAudibles: (itemIds: string[]) => void;
  onBrowseSwaps: (itemIds: string[]) => void;
  onClearDisruption: () => void;
}

/**
 * Ripple-Aware Pre-Solved 2-Option Audible Drawer:
 * Surfaces downstream timeline collisions + Audible A (Continuity) & Audible B (Pivot),
 * side-by-side Compare launch, EU261/DOT compensation staging, and atomic execution
 * (enforcing Tier 3 human confirmation whenever a fare delta applies).
 */
export function AudibleAlertDrawer({
  disruption,
  open,
  appliedAudibleId,
  onClose,
  onApplyAudible,
  onCompareAudibles,
  onBrowseSwaps,
  onClearDisruption,
}: AudibleAlertDrawerProps) {
  if (!disruption || !open) return null;

  return (
    <div
      data-testid="audible-alert-drawer"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xl p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-[24px] border border-rose-400/50 shadow-[0_32px_90px_rgba(0,0,0,0.88)]"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-rose-950/55 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                  Crisis Triage · Pre-Solved Audibles
                </span>
                <span className="font-mono-tabular text-[10px] text-rose-200">
                  Synthesized in {disruption.synthesisLatencyMs}ms
                </span>
              </div>
              <h2 className="mt-0.5 text-sm font-bold text-white">{disruption.headline}</h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onCompareAudibles([
                  disruption.audibles[0].replacementItemId,
                  disruption.audibles[1].replacementItemId,
                ])
              }
              className="inline-flex items-center gap-1.5 rounded-full bg-sky-400/20 hover:bg-sky-400 hover:text-black border border-sky-400/50 px-3 py-1 text-[11px] font-semibold text-sky-100 transition cursor-pointer"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" /> Compare Audible A vs. B
            </button>
            <button
              type="button"
              aria-label="Close Audible Drawer"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-4">
          {/* Downstream Collision Ripple Chain */}
          {disruption.collisions.length > 0 && (
            <div className="rounded-xl bg-black/55 border border-rose-400/30 p-3 space-y-2">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-rose-300">
                Downstream Schedule Collisions Propagated ({disruption.collisions.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {disruption.collisions.map((c) => (
                  <div
                    key={c.anchorId}
                    className="rounded-lg bg-rose-950/40 border border-rose-400/25 px-2.5 py-2 text-[11px]"
                  >
                    <div className="font-semibold text-white truncate">{c.title}</div>
                    <div className="mt-0.5 text-[10px] text-rose-200">{c.impactSummary}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2 Pre-Solved Audibles (Never Bare Alerts) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {disruption.audibles.map((aud) => {
              const isApplied = appliedAudibleId === aud.id;
              return (
                <div
                  key={aud.id}
                  data-testid={`audible-card-${aud.id}`}
                  className={`flex flex-col justify-between rounded-2xl border p-4 space-y-3 ${
                    isApplied
                      ? 'border-emerald-400 bg-emerald-950/35'
                      : aud.strategy === 'continuity'
                        ? 'border-amber-400/50 bg-amber-500/10'
                        : 'border-sky-400/45 bg-sky-500/10'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                          aud.strategy === 'continuity'
                            ? 'bg-amber-400 text-black'
                            : 'bg-sky-400 text-black'
                        }`}
                      >
                        <Sparkles className="h-3 w-3" /> {aud.label}
                      </span>
                      <span className="font-mono-tabular text-[11px] font-semibold text-emerald-300">
                        {aud.goalFitScore}% Goal Fit
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-white leading-snug">{aud.headline}</h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">{aud.summary}</p>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-zinc-200">
                        {aud.timeSavedOrShiftedLabel}
                      </span>
                      {aud.requiresTier3Gate && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/25 border border-rose-400/50 px-2 py-0.5 font-semibold text-rose-200">
                          <ShieldAlert className="h-2.5 w-2.5" /> Tier 3 Gate (+${aud.fareDeltaUsd})
                        </span>
                      )}
                    </div>

                    <div className="rounded-lg bg-black/45 border border-white/10 p-2 space-y-1 text-[10px] text-zinc-300">
                      <div className="text-[9.5px] uppercase tracking-wider text-zinc-400">
                        Atomic Outbound Cascade
                      </div>
                      {aud.stagedVendorActions.map((act, idx) => (
                        <div key={idx} className="truncate">
                          • [Tier {act.tier} {act.channel.toUpperCase()}] {act.recipient}: {act.subject}
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onApplyAudible(aud)}
                    className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition cursor-pointer ${
                      isApplied
                        ? 'bg-emerald-400 text-black'
                        : 'oasis-amber-btn'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {isApplied
                      ? 'Audible Applied & Synced to Room'
                      : aud.requiresTier3Gate
                        ? `Apply ${aud.label.split(' · ')[0]} (Open Tier 3 Approval)`
                        : `Apply ${aud.label.split(' · ')[0]} Atomically`}
                  </button>
                </div>
              );
            })}
          </div>

          {/* EU261 / DOT Compensation Staging + Browse More Swaps */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/[0.04] border border-white/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="h-4 w-4 text-emerald-300 shrink-0" />
              {disruption.compensationClaim.eligible ? (
                <span className="text-zinc-200">
                  <strong className="text-emerald-300">{disruption.compensationClaim.regulation}:</strong>{' '}
                  Est. ${disruption.compensationClaim.estimatedCompensationUsd} claim auto-staged in Concierge Comms.
                </span>
              ) : (
                <span className="text-zinc-400">
                  Need another indoor or nearby replacement? Browse verified swaps on the mosaic.
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onBrowseSwaps(disruption.swapMicroMosaicItemIds)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
              >
                <Compass className="h-3.5 w-3.5 text-amber-300" /> Browse More Swaps
              </button>
              <button
                type="button"
                onClick={onClearDisruption}
                className="rounded-lg bg-white/5 hover:bg-rose-500/25 px-3 py-1.5 text-[11px] text-zinc-400 hover:text-rose-200 cursor-pointer"
              >
                Clear Sim
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
