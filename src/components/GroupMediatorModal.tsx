import { useMemo, useState } from 'react';
import {
  EyeOff,
  Plane,
  Scale,
  Shield,
  Sparkles,
  Split,
  Users,
  X,
} from 'lucide-react';
import { createOasisMcpBridge } from '../core/mcpBridge';
import {
  computeMultiOriginConvergence,
  type TravelerOrigin,
} from '../services/convergenceAndEquity';
import {
  compileAnonymousRoomRule,
  computeFairnessLedger,
  resolveGroupDeadlock,
  type PrivateConstraintSubmission,
  type SplitAndRejoinBlock,
  type SurpriseMaskRule,
} from '../services/groupMediator';
import { useOasisStore } from '../store/oasisStore';

interface MediatorStoreBridge {
  open: boolean;
  onClose: () => void;
  submissions: PrivateConstraintSubmission[];
  onAddSubmission: (sub: PrivateConstraintSubmission) => void;
  surpriseMasks: SurpriseMaskRule[];
  onAddSurpriseMask: (mask: SurpriseMaskRule) => void;
  origins: TravelerOrigin[];
  onUpdateOrigins: (origins: TravelerOrigin[]) => void;
  splitBlocks: SplitAndRejoinBlock[];
  onAddSplitBlock: (block: SplitAndRejoinBlock) => void;
}

export function GroupMediatorModal({
  open,
  onClose,
  submissions,
  onAddSubmission,
  surpriseMasks,
  onAddSurpriseMask,
  origins,
  onUpdateOrigins,
  splitBlocks,
  onAddSplitBlock,
}: MediatorStoreBridge) {
  const items = useOasisStore((s) => s.items);
  const tripDock = useOasisStore((s) => s.tripDock);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const [whisperPerNight, setWhisperPerNight] = useState('320');
  const [whisperTotal, setWhisperTotal] = useState('3500');
  const [whisperRest, setWhisperRest] = useState('Need 2h afternoon downtime');
  const [whisperCare, setWhisperCare] = useState('');
  const [surpriseItemId, setSurpriseItemId] = useState('hero-alaskan-glacier-cruise');

  const policy = useMemo(() => compileAnonymousRoomRule(submissions), [submissions]);
  const convergence = useMemo(
    () => computeMultiOriginConvergence(origins, 'Maui / Destination Hub', 7),
    [origins],
  );
  const fairness = useMemo(
    () =>
      computeFairnessLedger({
        members: origins.map((o) => ({ userId: o.userId, name: o.name })),
        anchorWinnersBySegment: Object.fromEntries(
          tripDock.map((s, idx) => [s.segmentId, origins[idx % origins.length]?.userId ?? 'user-local']),
        ),
        pinnedSegments: tripDock,
      }),
    [origins, tripDock],
  );

  if (!open) return null;

  const handleSubmitWhisper = () => {
    const perNight = Number(whisperPerNight);
    const total = Number(whisperTotal);
    onAddSubmission({
      submissionId: `whisp-${Date.now()}`,
      userId: 'user-local',
      maxPerNightUsd: perNight > 0 ? perNight : undefined,
      maxTotalBudgetUsd: total > 0 ? total : undefined,
      restWindowNote: whisperRest.trim() || undefined,
      dietaryOrMobilityNote: whisperCare.trim() || undefined,
      createdAt: Date.now(),
    });
    pushNotification({
      title: 'Private Whisper Applied Anonymously',
      body: 'Strictest room comfort cap enforced with zero personal attribution.',
      channel: 'system',
    });
  };

  const handleResolveDeadlock = () => {
    const plan = resolveGroupDeadlock({
      catalog: items,
      policy,
      memberNames: origins.map((o) => o.name),
    });
    onAddSplitBlock(plan.splitAndRejoinBlock);
    const bridge = createOasisMcpBridge();
    bridge.guide_highlight({
      callouts: plan.paretoBridgeItemIds.slice(0, 2).map((id, i) => ({
        itemId: id,
        label: i === 0 ? 'Pareto Bridge #1' : 'Pareto Bridge #2',
        note: 'Satisfies both group camps anonymously',
      })),
    });
    pushNotification({
      title: 'Group Deadlock Mediated',
      body: `${plan.paretoSummary} Split-and-Rejoin block added.`,
      channel: 'system',
    });
  };

  const handleAddSurprise = () => {
    onAddSurpriseMask({
      maskId: `mask-${Date.now()}`,
      itemId: surpriseItemId,
      label: '+surprise_element (Anniversary Reveal)',
      hiddenFromUserIds: ['peer-sarah'],
      revealAtMs: Date.now() + 7 * 86_400_000,
      organizerUnlocked: false,
    });
    pushNotification({
      title: '+surprise_element Mask Active',
      body: 'Masked from Sarah across mosaic cards & TripDock until reveal.',
      channel: 'system',
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Neutral Group Mediator — Shuttle Diplomacy"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-2xl p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-[24px]"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-300">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Neutral Group Mediator (“Shuttle Diplomacy”)
              </h2>
              <p className="text-xs text-zinc-400">
                Anonymous comfort caps · Surprise masking · Multi-origin convergence · Fairness Ledger
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Group Mediator"
            onClick={onClose}
            className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="oasis-scroll flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {/* Active Anonymous Room Policy Banner */}
          <div className="rounded-2xl bg-emerald-950/40 border border-emerald-400/35 p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-semibold text-emerald-200">
                <Shield className="h-4 w-4 text-emerald-400" /> Neutral Anonymous Room Policy
              </span>
              <span className="font-mono-tabular text-[10.5px] text-emerald-300">
                {policy.submissionCount} private whisper(s) · 0 identities exposed
              </span>
            </div>
            <div className="font-semibold text-white">{policy.summaryLabel}</div>
            {policy.activeRestGuidelines.length > 0 && (
              <div className="text-[11px] text-zinc-300">
                Pacing rules: {policy.activeRestGuidelines.join(' · ')}
              </div>
            )}
          </div>

          {/* Whisper to Oasis Mediator Form */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
            <div className="font-semibold text-white">
              Whisper Confidential Limit to Oasis Mediator
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="rounded-xl bg-black/45 border border-white/10 p-2.5">
                <span className="text-[10px] uppercase text-zinc-400">Private Max / Night ($)</span>
                <input
                  type="number"
                  value={whisperPerNight}
                  onChange={(e) => setWhisperPerNight(e.target.value)}
                  className="mt-0.5 w-full bg-transparent font-mono-tabular text-white focus:outline-none"
                />
              </label>
              <label className="rounded-xl bg-black/45 border border-white/10 p-2.5">
                <span className="text-[10px] uppercase text-zinc-400">Private Trip Cap ($)</span>
                <input
                  type="number"
                  value={whisperTotal}
                  onChange={(e) => setWhisperTotal(e.target.value)}
                  className="mt-0.5 w-full bg-transparent font-mono-tabular text-white focus:outline-none"
                />
              </label>
              <label className="rounded-xl bg-black/45 border border-white/10 p-2.5">
                <span className="text-[10px] uppercase text-zinc-400">Rest / Pacing Need</span>
                <input
                  type="text"
                  value={whisperRest}
                  onChange={(e) => setWhisperRest(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-white focus:outline-none"
                />
              </label>
              <label className="rounded-xl bg-black/45 border border-white/10 p-2.5">
                <span className="text-[10px] uppercase text-zinc-400">Dietary / Mobility Note</span>
                <input
                  type="text"
                  value={whisperCare}
                  onChange={(e) => setWhisperCare(e.target.value)}
                  placeholder="e.g., severe peanut allergy, step-free"
                  className="mt-0.5 w-full bg-transparent text-white placeholder:text-zinc-500 focus:outline-none"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleResolveDeadlock}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/18 px-3.5 py-2 text-xs font-semibold text-amber-200 cursor-pointer"
              >
                <Split className="h-3.5 w-3.5" /> Mediate Deadlock (Pareto + Split-and-Rejoin)
              </button>
              <button
                type="button"
                onClick={handleSubmitWhisper}
                className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" /> Apply Anonymous Cap
              </button>
            </div>
          </div>

          {/* Multi-Origin Flight Convergence */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-semibold text-white">
                <Plane className="h-3.5 w-3.5 text-sky-300" /> Multi-Origin Arrival Convergence
              </span>
              <span className="rounded-full bg-sky-500/20 px-2.5 py-0.5 font-mono-tabular text-[10.5px] text-sky-200">
                {convergence.badgeLabel}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {origins.map((o, idx) => {
                const leg = convergence.legs[idx];
                return (
                  <div
                    key={o.userId}
                    className="rounded-xl bg-black/45 border border-white/10 p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{o.name}</span>
                      <input
                        type="text"
                        maxLength={3}
                        aria-label={`Origin airport for ${o.name}`}
                        value={o.originAirport}
                        onChange={(e) => {
                          const code = e.target.value.toUpperCase();
                          onUpdateOrigins(
                            origins.map((x) =>
                              x.userId === o.userId ? { ...x, originAirport: code } : x,
                            ),
                          );
                        }}
                        className="w-12 rounded bg-white/10 px-1.5 py-0.5 text-center font-mono-tabular text-[11px] font-bold text-amber-300 uppercase"
                      />
                    </div>
                    {leg && (
                      <div className="font-mono-tabular text-[10px] text-zinc-400">
                        {leg.flightNumber} · Arr {leg.arrivalLabel}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Cross-Day Fairness Ledger & +surprise_element Masking */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <Users className="h-3.5 w-3.5 text-amber-300" /> Cross-Day Fairness Ledger
              </div>
              {fairness.map((f) => (
                <div
                  key={f.userId}
                  className="flex items-center justify-between rounded-lg bg-black/40 px-2.5 py-1.5"
                >
                  <span className="text-zinc-200">
                    {f.name} ({f.anchorsWon} won)
                  </span>
                  <span className="font-mono-tabular text-emerald-300">
                    Next-day boost {f.nextDayBoostMultiplier}×
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <EyeOff className="h-3.5 w-3.5 text-amber-300" /> +surprise_element Masking
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Select item to mask as surprise"
                  value={surpriseItemId}
                  onChange={(e) => setSurpriseItemId(e.target.value)}
                  className="flex-1 rounded-lg bg-zinc-900 border border-white/15 px-2 py-1 text-[11px] text-white"
                >
                  <option value="hero-alaskan-glacier-cruise">Alaskan Glacier Balcony Suite</option>
                  <option value="hero-overwater-bungalow">Overwater Step-In Bungalow</option>
                  <option value="mvc-maui-ocean-club">Marriott&apos;s Maui Ocean Club</option>
                </select>
                <button
                  type="button"
                  onClick={handleAddSurprise}
                  className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-semibold text-black cursor-pointer"
                >
                  Mask
                </button>
              </div>
              <div className="text-[10.5px] text-zinc-400">
                {surpriseMasks.length} active surprise mask(s) hidden from recipients until reveal.
              </div>
            </div>
          </div>

          {splitBlocks.length > 0 && (
            <div className="rounded-2xl bg-amber-400/10 border border-amber-400/35 p-3.5 space-y-1.5">
              <div className="font-semibold text-amber-200">
                Active Split-and-Rejoin Track ({splitBlocks[splitBlocks.length - 1].timeWindow})
              </div>
              <div className="text-[11px] text-zinc-200">
                <strong>{splitBlocks[splitBlocks.length - 1].trackA.label}:</strong>{' '}
                {splitBlocks[splitBlocks.length - 1].trackA.activity} |{' '}
                <strong>{splitBlocks[splitBlocks.length - 1].trackB.label}:</strong>{' '}
                {splitBlocks[splitBlocks.length - 1].trackB.activity}
              </div>
              <div className="text-[11px] text-emerald-300">
                Rejoin {splitBlocks[splitBlocks.length - 1].rejoinAnchor.time} at{' '}
                {splitBlocks[splitBlocks.length - 1].rejoinAnchor.venue}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
