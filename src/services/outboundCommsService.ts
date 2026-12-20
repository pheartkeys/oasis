import {
  evaluateAutonomyGate,
  type AutonomyActionKind,
  type AutonomyTier,
  type GateCallerSource,
} from './autonomyGates';
import type { TravelItem, TripTrait } from '../types/oasis';

export type OutboundChannel = 'voice' | 'sms' | 'email';

export type VoiceCallState =
  | 'idle'
  | 'dialing'
  | 'on_hold'
  | 'human_agent_connected'
  | 'human_taken_over'
  | 'completed';

export interface VoiceCallTranscriptLine {
  speaker: 'Oasis AI' | 'IVR / Hold' | 'Vendor Agent' | 'You';
  text: string;
  timestamp: number;
}

export interface VoiceCallSession {
  callId: string;
  itemId: string;
  vendorName: string;
  phoneNumber: string;
  purpose: string;
  state: VoiceCallState;
  transcript: VoiceCallTranscriptLine[];
  startedAt: number;
  takenOverAt?: number;
}

export interface OutboundDraftItem {
  draftId: string;
  itemId: string;
  channel: OutboundChannel;
  actionKind: AutonomyActionKind;
  tier: AutonomyTier;
  recipient: string;
  subject: string;
  body: string;
  localLanguageCard?: string; // Offline allergy card text for LOD 2B+
  status: 'staged' | 'sent' | 'blocked_tier3' | 'rejected';
  replyNote?: string;
  createdAt: number;
}

export interface TraitVerificationTask {
  taskId: string;
  itemId: string;
  trait: Extract<TripTrait, 'accessibility_care_family' | 'pets_cargo_gear'>;
  label: string;
  detail: string;
  status: 'pending_check' | 'verified_by_concierge';
  verifiedNote?: string;
}

/**
 * Deterministic Full-Duplex Call & Hold-Queue Sandbox transitions:
 *   dialing -> on_hold -> human_agent_connected -> human_taken_over -> completed
 */
export function startVoiceHoldSession(params: {
  itemId: string;
  vendorName: string;
  phoneNumber: string;
  purpose: string;
  now?: number;
}): VoiceCallSession {
  const now = params.now ?? Date.now();
  return {
    callId: `call-${now}-${Math.random().toString(36).slice(2, 6)}`,
    itemId: params.itemId,
    vendorName: params.vendorName,
    phoneNumber: params.phoneNumber,
    purpose: params.purpose,
    state: 'dialing',
    startedAt: now,
    transcript: [
      {
        speaker: 'Oasis AI',
        text: `Dialing ${params.vendorName} (${params.phoneNumber}) — Tier 1 auto-hold active for: ${params.purpose}.`,
        timestamp: now,
      },
    ],
  };
}

export function advanceVoiceHoldSession(
  session: VoiceCallSession,
  event: 'enter_hold' | 'agent_connected' | 'take_over' | 'complete',
  now = Date.now(),
): VoiceCallSession {
  if (event === 'enter_hold') {
    return {
      ...session,
      state: 'on_hold',
      transcript: [
        ...session.transcript,
        {
          speaker: 'IVR / Hold',
          text: 'Thank you for calling Priority Reservations. Estimated hold time: 11 minutes. Staying on line...',
          timestamp: now,
        },
      ],
    };
  }

  if (event === 'agent_connected') {
    return {
      ...session,
      state: 'human_agent_connected',
      transcript: [
        ...session.transcript,
        {
          speaker: 'Vendor Agent',
          text: `Hello, this is Jordan at ${session.vendorName} VIP Desk. How can I assist with your request?`,
          timestamp: now,
        },
        {
          speaker: 'Oasis AI',
          text: 'Live Human Agent Connected — disclosing AI assistant bridge and alerting traveler for 1-tap warm transfer.',
          timestamp: now + 50,
        },
      ],
    };
  }

  if (event === 'take_over') {
    return {
      ...session,
      state: 'human_taken_over',
      takenOverAt: now,
      transcript: [
        ...session.transcript,
        {
          speaker: 'You',
          text: 'Warm transfer completed — traveler microphone bridged directly to vendor agent.',
          timestamp: now,
        },
      ],
    };
  }

  return {
    ...session,
    state: 'completed',
    transcript: [
      ...session.transcript,
      {
        speaker: 'Oasis AI',
        text: 'Call completed & transcript archived to canonical SQLite comms_log_json.',
        timestamp: now,
      },
    ],
  };
}

export function buildConciergeEmailTemplate(
  templateKind: 'mvc_room_continuity_email' | 'allergy_chef_brief_email' | 'eu261_claim_draft',
  item: TravelItem,
): OutboundDraftItem {
  const now = Date.now();
  if (templateKind === 'mvc_room_continuity_email') {
    return {
      draftId: `draft-${now}-mvc`,
      itemId: item.id,
      channel: 'email',
      actionKind: 'mvc_room_continuity_email',
      tier: 2,
      recipient: `ownerservices@${item.location.split(',')[0].toLowerCase().replace(/[^a-z]/g, '') || 'resort'}.marriottvacationclub.com`,
      subject: `Room Continuity Link Request — Sun–Thu Abound Points + Fri–Sat Owner Cash Bridge (${item.title})`,
      body: `Dear ${item.liveInventory.conciergeName},\n\nPlease link our back-to-back Sun–Thu Abound Club Points reservation and Fri–Sat Owner Cash Discount stay at ${item.title} so our family can remain in the same villa without a Friday morning room move.\n\nThank you!`,
      status: 'staged',
      createdAt: now,
    };
  }

  if (templateKind === 'allergy_chef_brief_email') {
    return {
      draftId: `draft-${now}-allergy`,
      itemId: item.id,
      channel: 'email',
      actionKind: 'allergy_chef_brief_email',
      tier: 2,
      recipient: `chef-concierge@${item.id}.oasis-vendor.example`,
      subject: `Severe Allergy Chef Brief — Pre-Arrival Dietary Notice (${item.title})`,
      body: `Dear Culinary Team at ${item.title},\n\nOne guest in our party has a severe anaphylactic tree-nut & shellfish allergy. Please note cross-contamination protocols on our reservation and confirm safe breakfast/tasting menu options prior to arrival.`,
      localLanguageCard:
        'OFFLINE ALLERGY CARD (EN/IT/JP): Severe Tree-Nut & Shellfish Allergy · Allergia grave a frutta a guscio e crostacei · 重度のナッツ・甲殻類アレルギーがあります。',
      status: 'staged',
      createdAt: now,
    };
  }

  return {
    draftId: `draft-${now}-eu261`,
    itemId: item.id,
    channel: 'email',
    actionKind: 'eu261_claim_draft',
    tier: 2,
    recipient: 'claims@carrier-support.example',
    subject: `EU261 / DOT Delay Compensation Claim — Flight Disruption (${item.title})`,
    body: `To Airline Customer Relations,\n\nPursuant to EU Regulation 261/2004 and US DOT passenger refund rules, we request €600 statutory delay compensation and documented meal/hotel duty-of-care reimbursement for our >3-hour arrival delay.`,
    status: 'staged',
    createdAt: now,
  };
}

export function stageOutboundAction(params: {
  itemId: string;
  channel: OutboundChannel;
  actionKind: AutonomyActionKind;
  recipient: string;
  subject: string;
  body: string;
  callerSource: GateCallerSource;
  humanExplicitClick?: boolean;
}): {
  draft: OutboundDraftItem;
  gate: ReturnType<typeof evaluateAutonomyGate>;
} {
  const gate = evaluateAutonomyGate({
    actionKind: params.actionKind,
    callerSource: params.callerSource,
    humanExplicitClick: params.humanExplicitClick,
  });

  const draft: OutboundDraftItem = {
    draftId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    itemId: params.itemId,
    channel: params.channel,
    actionKind: params.actionKind,
    tier: gate.tier,
    recipient: params.recipient,
    subject: params.subject,
    body: params.body,
    status:
      gate.status === 'auto_executed' || gate.status === 'approved_sent'
        ? 'sent'
        : gate.status === 'blocked_tier3_gate'
          ? 'blocked_tier3'
          : 'staged',
    createdAt: Date.now(),
  };

  return { draft, gate };
}

/**
 * Generates Trait-Triggered Pre-Booking Verification tasks when `accessibility_care_family`
 * or `pets_cargo_gear` is active in Trip DNA.
 */
export function buildTraitVerificationQueue(
  activeTraits: TripTrait[],
  item: TravelItem,
): TraitVerificationTask[] {
  const tasks: TraitVerificationTask[] = [];
  if (activeTraits.includes('accessibility_care_family')) {
    tasks.push({
      taskId: `verify-a11y-${item.id}`,
      itemId: item.id,
      trait: 'accessibility_care_family',
      label: 'Step-Free & Battery Wh Verification',
      detail: `Confirming ${item.traitPhysics?.stepFreeClearanceIn ?? 36}" door clearance, roll-in shower, and mobility-aid lithium Wh approval at ${item.title}.`,
      status: 'pending_check',
    });
  }
  if (activeTraits.includes('pets_cargo_gear')) {
    tasks.push({
      taskId: `verify-pet-${item.id}`,
      itemId: item.id,
      trait: 'pets_cargo_gear',
      label: 'Cabin Pet Quota & Kennel Clearance',
      detail: `Confirming live per-flight cabin pet quota & kennel dimensions (${item.traitPhysics?.petPolicy ?? 'Pet Policy Check'}) for ${item.title}.`,
      status: 'pending_check',
    });
  }
  return tasks;
}
