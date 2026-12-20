import { create } from 'zustand';
import { TRAVEL_CATALOG_BY_ID } from '../data/catalog';
import {
  evaluateAutonomyGate,
  type AutonomyActionKind,
  type GateCallerSource,
} from '../services/autonomyGates';
import {
  advanceVoiceHoldSession,
  buildConciergeEmailTemplate,
  buildTraitVerificationQueue,
  stageOutboundAction,
  startVoiceHoldSession,
  type OutboundChannel,
  type OutboundDraftItem,
  type TraitVerificationTask,
  type VoiceCallSession,
} from '../services/outboundCommsService';
import type { TravelItem } from '../types/oasis';
import { useOasisStore } from './oasisStore';

export interface PendingTier3GateRequest {
  gateId: string;
  itemId: string;
  actionKind: AutonomyActionKind;
  callerSource: GateCallerSource;
  summary: string;
  details: string;
  createdAt: number;
}

interface ConciergeStoreState {
  drawerOpen: boolean;
  activeCall: VoiceCallSession | null;
  drafts: OutboundDraftItem[];
  verificationTasks: TraitVerificationTask[];
  pendingTier3: PendingTier3GateRequest | null;
  approvedTier3Ids: string[];

  setDrawerOpen: (open: boolean) => void;
  startHoldCall: (item: TravelItem, purpose?: string) => void;
  advanceActiveCall: (event: 'enter_hold' | 'agent_connected' | 'take_over' | 'complete') => void;
  stageTemplateDraft: (
    kind: 'mvc_room_continuity_email' | 'allergy_chef_brief_email' | 'eu261_claim_draft',
    item: TravelItem,
  ) => void;
  stageOutbound: (params: {
    itemId: string;
    channel: OutboundChannel;
    actionKind: AutonomyActionKind;
    recipient: string;
    subject: string;
    body: string;
    callerSource: GateCallerSource;
  }) => { ok: boolean; status: string; gateId?: string };
  approveTier2Draft: (draftId: string) => void;
  dismissDraft: (draftId: string) => void;
  syncTraitVerifications: (item: TravelItem) => void;
  markVerificationComplete: (taskId: string) => void;
  resolveTier3Gate: (approved: boolean) => void;
}

export const useConciergeStore = create<ConciergeStoreState>((set, get) => ({
  drawerOpen: false,
  activeCall: null,
  drafts: [],
  verificationTasks: [],
  pendingTier3: null,
  approvedTier3Ids: [],

  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),

  startHoldCall: (item, purpose) => {
    const session = startVoiceHoldSession({
      itemId: item.id,
      vendorName: item.liveInventory.conciergeName,
      phoneNumber: item.liveInventory.conciergePhone,
      purpose: purpose ?? `Verify ${item.title} perks, suite continuity & early check-in`,
    });
    set({ activeCall: session, drawerOpen: true });

    // Stream realistic hold-queue progression automatically in sandbox
    window.setTimeout(() => {
      const cur = get().activeCall;
      if (cur && cur.callId === session.callId && cur.state === 'dialing') {
        set({ activeCall: advanceVoiceHoldSession(cur, 'enter_hold') });
      }
    }, 900);

    window.setTimeout(() => {
      const cur = get().activeCall;
      if (cur && cur.callId === session.callId && cur.state === 'on_hold') {
        set({ activeCall: advanceVoiceHoldSession(cur, 'agent_connected') });
        useOasisStore.getState().pushNotification({
          title: 'Live Human Agent Connected',
          body: `${cur.vendorName} answered — tap "Take Over Call" for instant warm transfer.`,
          channel: 'voice',
        });
      }
    }, 2200);
  },

  advanceActiveCall: (event) => {
    const cur = get().activeCall;
    if (!cur) return;
    set({ activeCall: advanceVoiceHoldSession(cur, event) });
  },

  stageTemplateDraft: (kind, item) => {
    const draft = buildConciergeEmailTemplate(kind, item);
    set((s) => ({
      drafts: [draft, ...s.drafts],
      drawerOpen: true,
    }));
  },

  stageOutbound: (params) => {
    const { draft, gate } = stageOutboundAction(params);

    if (gate.requiresTier3Modal) {
      const gateId = `t3-${Date.now()}`;
      set((s) => ({
        drafts: [draft, ...s.drafts],
        pendingTier3: {
          gateId,
          itemId: params.itemId,
          actionKind: params.actionKind,
          callerSource: params.callerSource,
          summary: params.subject,
          details: params.body,
          createdAt: Date.now(),
        },
      }));
      return { ok: false, status: gate.status, gateId };
    }

    set((s) => ({ drafts: [draft, ...s.drafts] }));
    return { ok: gate.allowed, status: gate.status };
  },

  approveTier2Draft: (draftId) => {
    const target = get().drafts.find((d) => d.draftId === draftId);
    if (!target) return;
    const gate = evaluateAutonomyGate({
      actionKind: target.actionKind,
      callerSource: 'human_ui',
      humanExplicitClick: true,
    });
    if (!gate.allowed) return;
    set((s) => ({
      drafts: s.drafts.map((d) =>
        d.draftId === draftId
          ? {
              ...d,
              status: 'sent',
              replyNote: 'Dispatched & logged to canonical SQLite comms_log_json.',
            }
          : d,
      ),
    }));
    useOasisStore.getState().pushNotification({
      title: `Sent ${target.channel.toUpperCase()} to Vendor`,
      body: `${target.subject}`,
      channel: 'system',
    });
  },

  dismissDraft: (draftId) =>
    set((s) => ({
      drafts: s.drafts.filter((d) => d.draftId !== draftId),
    })),

  syncTraitVerifications: (item) => {
    const traits = useOasisStore.getState().tripDna.activeTraits;
    const generated = buildTraitVerificationQueue(traits, item);
    if (generated.length === 0) return;
    set((s) => {
      const existingIds = new Set(s.verificationTasks.map((t) => t.taskId));
      const fresh = generated.filter((g) => !existingIds.has(g.taskId));
      return fresh.length > 0 ? { verificationTasks: [...fresh, ...s.verificationTasks] } : s;
    });
  },

  markVerificationComplete: (taskId) => {
    set((s) => ({
      verificationTasks: s.verificationTasks.map((t) =>
        t.taskId === taskId
          ? {
              ...t,
              status: 'verified_by_concierge',
              verifiedNote: 'Confirmed directly with property desk (logged in comms_log_json).',
            }
          : t,
      ),
    }));
  },

  resolveTier3Gate: (approved) => {
    const pending = get().pendingTier3;
    if (!pending) return;

    if (approved) {
      set((s) => ({
        pendingTier3: null,
        approvedTier3Ids: [...s.approvedTier3Ids, pending.gateId],
        drafts: s.drafts.map((d) =>
          d.itemId === pending.itemId && d.actionKind === pending.actionKind
            ? { ...d, status: 'sent', replyNote: 'Cleared Tier 3 Hard Human Gate & executed.' }
            : d,
        ),
      }));
      useOasisStore.getState().pushNotification({
        title: 'Tier 3 Gate Approved',
        body: `Executed "${pending.summary}" after explicit human confirmation.`,
        channel: 'system',
      });
    } else {
      set((s) => ({
        pendingTier3: null,
        drafts: s.drafts.map((d) =>
          d.itemId === pending.itemId && d.actionKind === pending.actionKind
            ? { ...d, status: 'rejected' }
            : d,
        ),
      }));
      useOasisStore.getState().pushNotification({
        title: 'Tier 3 Action Blocked',
        body: `Human rejected "${pending.summary}" — zero irreversible changes applied.`,
        channel: 'system',
      });
    }
  },
}));

export function getShowcaseItemForComms(): TravelItem {
  const focusedId = useOasisStore.getState().focusedItemId;
  return (
    (focusedId ? TRAVEL_CATALOG_BY_ID[focusedId] : undefined) ??
    TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club']
  );
}
