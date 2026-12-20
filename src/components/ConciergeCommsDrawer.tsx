import {
  CheckCircle2,
  Mail,
  MessageSquare,
  PhoneCall,
  PhoneForwarded,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getShowcaseItemForComms,
  useConciergeStore,
} from '../store/conciergeStore';

export function ConciergeCommsDrawer() {
  const open = useConciergeStore((s) => s.drawerOpen);
  const setOpen = useConciergeStore((s) => s.setDrawerOpen);
  const activeCall = useConciergeStore((s) => s.activeCall);
  const drafts = useConciergeStore((s) => s.drafts);
  const verificationTasks = useConciergeStore((s) => s.verificationTasks);

  const startHoldCall = useConciergeStore((s) => s.startHoldCall);
  const advanceActiveCall = useConciergeStore((s) => s.advanceActiveCall);
  const stageTemplateDraft = useConciergeStore((s) => s.stageTemplateDraft);
  const stageOutbound = useConciergeStore((s) => s.stageOutbound);
  const approveTier2Draft = useConciergeStore((s) => s.approveTier2Draft);
  const dismissDraft = useConciergeStore((s) => s.dismissDraft);
  const markVerificationComplete = useConciergeStore((s) => s.markVerificationComplete);

  if (!open) return null;

  const targetItem = getShowcaseItemForComms();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Outbound Concierge Communications Engine"
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-md"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass flex h-full w-full max-w-md flex-col border-l border-white/15"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-bold text-white">
              <PhoneCall className="h-4 w-4 text-amber-300" />
              Outbound Concierge Engine
            </div>
            <div className="text-[11px] text-zinc-400">
              Tier 1 Auto-Hold · Tier 2 Drafts · Tier 3 Hard Human Gate
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Concierge Drawer"
            onClick={() => setOpen(false)}
            className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="oasis-scroll flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Quick Outbound Triggers */}
          <div className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Launch Concierge Action ({targetItem.title})
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  startHoldCall(targetItem, 'Wait on airline/resort hold & confirm roll-in clearance')
                }
                className="flex items-center gap-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 px-3 py-2 text-left text-[11px] font-semibold text-emerald-200 cursor-pointer"
              >
                <PhoneCall className="h-3.5 w-3.5 shrink-0" /> Tier 1 Hold Call
              </button>
              <button
                type="button"
                onClick={() => stageTemplateDraft('mvc_room_continuity_email', targetItem)}
                className="flex items-center gap-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 px-3 py-2 text-left text-[11px] font-semibold text-amber-200 cursor-pointer"
              >
                <Mail className="h-3.5 w-3.5 shrink-0" /> MVC Room Link
              </button>
              <button
                type="button"
                onClick={() => stageTemplateDraft('allergy_chef_brief_email', targetItem)}
                className="flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/15 px-3 py-2 text-left text-[11px] font-medium text-zinc-200 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-300 shrink-0" /> Allergy Chef Brief
              </button>
              <button
                type="button"
                onClick={() => stageTemplateDraft('eu261_claim_draft', targetItem)}
                className="flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/15 px-3 py-2 text-left text-[11px] font-medium text-zinc-200 cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5 text-sky-300 shrink-0" /> EU261 Delay Claim
              </button>
            </div>

            {/* Tier 3 Gate Demonstration Trigger */}
            <button
              type="button"
              onClick={() =>
                stageOutbound({
                  itemId: targetItem.id,
                  channel: 'email',
                  actionKind: 'abound_banking_election',
                  recipient: 'abound-elections@marriottvacationclub.com',
                  subject: 'Irreversible Abound Club Points Banking Election (Tier 3)',
                  body: 'Elect 2,500 Current Use Year Club Points into next Use Year (irreversible once processed).',
                  callerSource: 'mcp_drive',
                })
              }
              className="flex w-full items-center justify-between rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/40 px-3 py-2 text-[11px] font-semibold text-rose-200 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5" /> Test Tier 3 Hard Gate (MCP Drive Mode)
              </span>
              <span className="font-mono-tabular text-[10px]">Blocks Auto</span>
            </button>
          </div>

          {/* Live Full-Duplex Voice Call & Hold-Queue Monitor */}
          {activeCall && (
            <div className="rounded-2xl bg-black/55 border border-emerald-400/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="font-semibold text-white">{activeCall.vendorName}</span>
                </div>
                <span className="rounded-full bg-amber-400/20 px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-amber-200">
                  {activeCall.state.replace(/_/g, ' ')}
                </span>
              </div>

              <div className="oasis-scroll max-h-40 overflow-y-auto space-y-1.5 rounded-xl bg-black/50 p-2.5">
                {activeCall.transcript.map((line, idx) => (
                  <div key={idx} className="text-[11px] leading-snug">
                    <span className="font-semibold text-amber-300">{line.speaker}: </span>
                    <span className="text-zinc-200">{line.text}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {activeCall.state === 'human_agent_connected' && (
                  <button
                    type="button"
                    onClick={() => advanceActiveCall('take_over')}
                    className="oasis-amber-btn flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs cursor-pointer"
                  >
                    <PhoneForwarded className="h-3.5 w-3.5" /> Take Over Call (Warm Transfer)
                  </button>
                )}
                {activeCall.state !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => advanceActiveCall('complete')}
                    className="rounded-xl bg-white/10 hover:bg-white/18 px-3 py-2 text-[11px] text-zinc-200 cursor-pointer"
                  >
                    End &amp; Archive
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Trait-Triggered Pre-Booking Verification Queue */}
          {verificationTasks.length > 0 && (
            <div className="space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Trait-Triggered Pre-Booking Verification
              </div>
              {verificationTasks.map((t) => (
                <div
                  key={t.taskId}
                  className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{t.label}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${
                        t.status === 'verified_by_concierge'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-400/20 text-amber-200'
                      }`}
                    >
                      {t.status === 'verified_by_concierge'
                        ? 'Verified by Concierge'
                        : 'Pending Check'}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">{t.detail}</p>
                  {t.status === 'pending_check' && (
                    <button
                      type="button"
                      onClick={() => markVerificationComplete(t.taskId)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-200 cursor-pointer"
                    >
                      <ShieldCheck className="h-3 w-3" /> Complete Tier 1 Verification
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Tier 2 Staged Drafts & Sent Outbox */}
          <div className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Staged Drafts &amp; Outbox ({drafts.length})
            </div>
            {drafts.length === 0 ? (
              <div className="rounded-xl bg-white/[0.03] border border-dashed border-white/10 p-4 text-center text-[11px] text-zinc-500">
                No outbound drafts yet — launch a template above or click Call/SMS inside LOD 3.
              </div>
            ) : (
              drafts.map((d) => (
                <div
                  key={d.draftId}
                  className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono-tabular text-[9.5px] text-amber-300">
                        Tier {d.tier} · {d.channel.toUpperCase()}
                      </span>
                      <div className="mt-1 font-semibold text-white">{d.subject}</div>
                      <div className="truncate text-[10px] text-zinc-400">To: {d.recipient}</div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${
                        d.status === 'sent'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : d.status === 'blocked_tier3'
                            ? 'bg-rose-500/25 text-rose-200'
                            : 'bg-amber-400/20 text-amber-200'
                      }`}
                    >
                      {d.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 whitespace-pre-line line-clamp-4">
                    {d.body}
                  </p>
                  {d.localLanguageCard && (
                    <div className="rounded-lg bg-amber-950/45 border border-amber-400/35 p-2 text-[10px] text-amber-200">
                      {d.localLanguageCard}
                    </div>
                  )}
                  {d.status === 'staged' && (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => dismissDraft(d.draftId)}
                        className="rounded-lg bg-white/10 px-2.5 py-1 text-[10.5px] text-zinc-300 cursor-pointer"
                      >
                        Discard
                      </button>
                      <button
                        type="button"
                        onClick={() => approveTier2Draft(d.draftId)}
                        className="oasis-amber-btn inline-flex items-center gap-1 rounded-lg px-3 py-1 text-[10.5px] cursor-pointer"
                      >
                        <CheckCircle2 className="h-3 w-3" /> 1-Tap Approve &amp; Send
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
