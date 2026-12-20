import { create } from 'zustand';
import {
  classifyObjectiveToTier,
  type ObjectiveTier,
} from '../intelligence/objectiveMatrix';
import { analyticsService } from '../services/analyticsService';
import { compileAnonymousRoomRule } from '../services/groupMediator';
import { useScoutBotStore } from '../services/scoutBotService';
import { useConciergeStore } from '../store/conciergeStore';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import type { TravelItem } from '../types/oasis';

export type MessengerChannelScope = 'group' | 'cohort' | 'dm';

export interface MessengerMember {
  id: string;
  name: string;
  handle: string;
  color: string;
  kind: 'human' | 'bot';
  roleLabel: string;
  originAirport?: string;
}

export interface ChatSpatialAttachment {
  itemId: string;
  title: string;
  location: string;
  price: number;
  effectiveCost: number;
  imageUrl?: string;
  badge?: string;
}

export interface SpatialChatMessage {
  id: string;
  tripId?: string;
  channelId: string;
  senderId: string;
  senderName: string;
  senderKind: 'human' | 'bot';
  senderColor: string;
  text: string;
  routedTier?: ObjectiveTier;
  messageKind?: 'standard' | 'card_comment' | 'dag_pipeline';
  linkedCardItemId?: string;
  linkedCardCommentId?: string;
  dagSteps?: Array<{ nodeId: string; tier: ObjectiveTier; label: string; status: 'done' | 'running' | 'fallback'; summary: string }>;
  attachments?: ChatSpatialAttachment[];
  /** Strictly populated for 1:1 DMs so non-participants can NEVER read the message */
  dmParticipantIds?: [string, string];
  timestamp: number;
}

export interface MessengerChannel {
  id: string;
  name: string;
  scope: MessengerChannelScope;
  description: string;
  dmParticipantIds?: [string, string];
  linkedSplitTrack?: string;
}

export const PARTY_AND_BOT_ROSTER: MessengerMember[] = [
  { id: 'user-local', name: 'You', handle: '@you', color: '#f59e0b', kind: 'human', roleLabel: 'Organizer', originAirport: 'JFK' },
  { id: 'peer-maya', name: 'Maya', handle: '@maya', color: '#ec4899', kind: 'human', roleLabel: 'Co-Planner', originAirport: 'LAX' },
  { id: 'peer-alex', name: 'Alex', handle: '@alex', color: '#38bdf8', kind: 'human', roleLabel: 'Co-Planner', originAirport: 'ORD' },
  { id: 'peer-sarah', name: 'Sarah', handle: '@sarah', color: '#34d399', kind: 'human', roleLabel: 'Co-Planner', originAirport: 'JFK' },
  { id: 'peer-marcus', name: 'Marcus', handle: '@marcus', color: '#a78bfa', kind: 'human', roleLabel: 'Co-Planner', originAirport: 'AUS' },
  { id: 'peer-elena', name: 'Elena (Advisor)', handle: '@elena', color: '#c084fc', kind: 'human', roleLabel: 'Travel Advisor', originAirport: 'MIA' },
  { id: 'bot-oasis', name: '@oasis', handle: '@oasis', color: '#fbbf24', kind: 'bot', roleLabel: 'Spatial Orchestrator Bot' },
  { id: 'bot-scout', name: '@scout', handle: '@scout', color: '#10b981', kind: 'bot', roleLabel: 'Browser Workbot' },
  { id: 'bot-concierge', name: '@concierge', handle: '@concierge', color: '#60a5fa', kind: 'bot', roleLabel: 'Outbound Comms Bot' },
];

export function makeDmChannelId(userA: string, userB: string): string {
  const [first, second] = [userA, userB].sort();
  return `dm:${first}__${second}`;
}

export const DEFAULT_CHANNELS: MessengerChannel[] = [
  {
    id: 'group:trip-general',
    name: '#trip-general',
    scope: 'group',
    description: 'Main trip room · All travelers + @oasis, @scout, @concierge',
  },
  {
    id: 'group:flights-and-stays',
    name: '#flights-and-stays',
    scope: 'group',
    description: 'Multi-origin flights, MVC Abound villas & Bonvoy bridges',
  },
  {
    id: 'cohort:dawn-hike-crew',
    name: '#dawn-hike-crew',
    scope: 'cohort',
    description: 'Split-and-Rejoin Track A: Haleakalā sunrise & coastal hike',
    linkedSplitTrack: 'Track A',
  },
  {
    id: 'cohort:spa-brunch-crew',
    name: '#spa-brunch-crew',
    scope: 'cohort',
    description: 'Split-and-Rejoin Track B: Slow morning spa & oceanfront brunch',
    linkedSplitTrack: 'Track B',
  },
  {
    id: makeDmChannelId('user-local', 'bot-oasis'),
    name: 'DM · @oasis (Private Mediator)',
    scope: 'dm',
    description: 'Private 1:1 DM · Whisper anonymous budget/accessibility constraints',
    dmParticipantIds: ['bot-oasis', 'user-local'],
  },
  {
    id: makeDmChannelId('user-local', 'bot-scout'),
    name: 'DM · @scout (Workbot)',
    scope: 'dm',
    description: 'Private 1:1 DM · Direct fee parity & 61d churn audits',
    dmParticipantIds: ['bot-scout', 'user-local'],
  },
  {
    id: makeDmChannelId('user-local', 'peer-maya'),
    name: 'DM · Maya (Surprise Coord)',
    scope: 'dm',
    description: 'Private 1:1 DM · Coordinate +surprise_element plans privately',
    dmParticipantIds: ['peer-maya', 'user-local'],
  },
  {
    id: makeDmChannelId('user-local', 'peer-elena'),
    name: 'DM · Elena (Advisor)',
    scope: 'dm',
    description: 'Private 1:1 DM · VIP STARS / Virtuoso requests',
    dmParticipantIds: ['peer-elena', 'user-local'],
  },
];

/**
 * Strict 1:1 DM Privacy Partition Guard:
 * A DM message is visible ONLY to its two exact participants. Never leaks into group channels
 * or to third-party peers.
 */
export function filterMessagesVisibleToViewer(
  messages: SpatialChatMessage[],
  channelId: string,
  viewerUserId: string,
  activeTripId?: string,
): SpatialChatMessage[] {
  return messages.filter((m) => {
    if (m.channelId !== channelId) return false;
    if (activeTripId && m.tripId && m.tripId !== activeTripId) return false;
    if (m.dmParticipantIds) {
      return m.dmParticipantIds.includes(viewerUserId);
    }
    return true;
  });
}

function parsePrivateConstraintFromDm(text: string): {
  maxPerNightUsd?: number;
  needsStepFree?: boolean;
  restWindowNote?: string;
} | null {
  const perNightMatch = text.match(/(?:max|under|below|around|cap)[^$\d]{0,16}\$?(\d{2,4})\s*(?:\/?\s*n(?:t|ight))?/i);
  const needsStepFree = /step[- ]free|roll[- ]in|wheelchair|mobility|accessible/i.test(text);
  const restMatch = text.match(/(?:rest|downtime|no alarms|slow morning|nap)[^.!?]{0,60}/i);

  if (!perNightMatch && !needsStepFree && !restMatch) return null;
  return {
    maxPerNightUsd: perNightMatch ? Number(perNightMatch[1]) : undefined,
    needsStepFree,
    restWindowNote: restMatch
      ? restMatch[0].trim()
      : needsStepFree
        ? 'Step-free / roll-in shower clearance verified'
        : undefined,
  };
}

const INITIAL_MESSAGES: SpatialChatMessage[] = [
  {
    id: 'msg-seed-1',
    channelId: 'group:trip-general',
    senderId: 'peer-maya',
    senderName: 'Maya',
    senderKind: 'human',
    senderColor: '#ec4899',
    text: 'Flying in from LAX — let’s sync arrivals with Alex (ORD) and Sarah (JFK) and use the family MVC Abound points for Sun–Thu!',
    timestamp: Date.now() - 180_000,
  },
  {
    id: 'msg-seed-2',
    channelId: 'group:trip-general',
    senderId: 'bot-oasis',
    senderName: '@oasis',
    senderKind: 'bot',
    senderColor: '#fbbf24',
    routedTier: 'tier_y_small_fast',
    text: 'Ready! Mention @oasis for spatial steering or trade-offs, @scout to verify resort fees/specs, or DM me privately for anonymous Shuttle Diplomacy caps.',
    attachments: [
      {
        itemId: 'mvc-maui-ocean-club',
        title: "Marriott's Maui Ocean Club",
        location: "Ka'anapali, Maui",
        price: 2940,
        effectiveCost: 1080,
        badge: 'Ring 1 · Abound Villa',
      },
    ],
    timestamp: Date.now() - 120_000,
  },
  {
    id: 'msg-seed-3',
    channelId: makeDmChannelId('user-local', 'bot-oasis'),
    senderId: 'bot-oasis',
    senderName: '@oasis',
    senderKind: 'bot',
    senderColor: '#fbbf24',
    dmParticipantIds: ['bot-oasis', 'user-local'],
    text: 'This is a private 1:1 Shuttle Diplomacy channel. Tell me your personal nightly cap (e.g. "keep my max around $230/nt") or accessibility/rest needs — I will enforce them anonymously in #trip-general without ever revealing your name.',
    timestamp: Date.now() - 90_000,
  },
];

interface MessengerStoreState {
  drawerOpen: boolean;
  activeChannelId: string;
  roster: MessengerMember[];
  channels: MessengerChannel[];
  messages: SpatialChatMessage[];

  setDrawerOpen: (open: boolean) => void;
  setActiveChannelId: (channelId: string) => void;
  openDmWithBot: (botId: 'bot-oasis' | 'bot-scout' | 'bot-concierge') => void;
  appendMessage: (msg: Omit<SpatialChatMessage, 'id' | 'timestamp'>) => SpatialChatMessage;
  sendMessage: (params: {
    channelId: string;
    text: string;
    senderId?: string;
    tripId?: string;
    attachments?: ChatSpatialAttachment[];
  }) => Promise<{
    sentMessage: SpatialChatMessage;
    botReply?: SpatialChatMessage;
    anonymousRuleApplied?: boolean;
  }>;
  resetForTesting: () => void;
}

export const useMessengerStore = create<MessengerStoreState>((set, get) => ({
  drawerOpen: false,
  activeChannelId: 'group:trip-general',
  roster: PARTY_AND_BOT_ROSTER,
  channels: DEFAULT_CHANNELS,
  messages: INITIAL_MESSAGES,

  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  setActiveChannelId: (activeChannelId) => set({ activeChannelId }),
  openDmWithBot: (botId) => {
    const dmId = makeDmChannelId('user-local', botId);
    set({ drawerOpen: true, activeChannelId: dmId });
  },

  appendMessage: (msg) => {
    const created: SpatialChatMessage = {
      ...msg,
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    };
    set((s) => ({ messages: [...s.messages, created] }));
    return created;
  },

  sendMessage: async ({ channelId, text, senderId = 'user-local', tripId, attachments }) => {
    const clean = text.trim();
    const st = get();
    const sender = st.roster.find((m) => m.id === senderId) ?? st.roster[0];
    const channel = st.channels.find((c) => c.id === channelId);

    const dmParticipants: [string, string] | undefined =
      channel?.scope === 'dm'
        ? channel.dmParticipantIds
        : channelId.startsWith('dm:')
          ? (channelId.slice(3).split('__') as [string, string])
          : undefined;

    const sentMessage = st.appendMessage({
      tripId,
      channelId,
      senderId: sender.id,
      senderName: sender.name,
      senderKind: sender.kind,
      senderColor: sender.color,
      text: clean,
      attachments,
      dmParticipantIds: dmParticipants,
    });

    const lower = clean.toLowerCase();
    const isPrivateOasisDm =
      Boolean(dmParticipants) && dmParticipants!.includes('bot-oasis') && sender.id !== 'bot-oasis';
    const isPrivateScoutDm =
      Boolean(dmParticipants) && dmParticipants!.includes('bot-scout') && sender.id !== 'bot-scout';

    // 1. Private 1:1 DM with @oasis -> Confidential Shuttle Diplomacy intake (ZERO identity leakage!)
    if (isPrivateOasisDm) {
      const parsedConstraint = parsePrivateConstraintFromDm(clean);
      if (parsedConstraint) {
        const mp = useMultiplayerStore.getState();
        mp.addPrivateSubmission({
          submissionId: `dm-sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: sender.id,
          maxPerNightUsd: parsedConstraint.maxPerNightUsd,
          restWindowNote: parsedConstraint.restWindowNote,
          createdAt: Date.now(),
        });
        const compiled = compileAnonymousRoomRule(useMultiplayerStore.getState().privateSubmissions);

        // Enforce accessibility trait silently if requested
        if (parsedConstraint.needsStepFree) {
          const oasis = useOasisStore.getState();
          if (!oasis.tripDna.activeTraits.includes('accessibility_care_family')) {
            oasis.setTripDna({
              ...oasis.tripDna,
              activeTraits: [...oasis.tripDna.activeTraits, 'accessibility_care_family'],
            });
          }
        }

        // Post ONLY neutral anonymized room update in #trip-general (NEVER sender name, ID, or DM text)
        st.appendMessage({
          tripId,
          channelId: 'group:trip-general',
          senderId: 'bot-oasis',
          senderName: '@oasis',
          senderKind: 'bot',
          senderColor: '#fbbf24',
          routedTier: 'tier_z_frontier_reasoning',
          text: `Shuttle Diplomacy updated neutral room filter: ${compiled.summaryLabel}. All traveler whispers remain strictly confidential.`,
        });

        const botReply = st.appendMessage({
          tripId,
          channelId,
          senderId: 'bot-oasis',
          senderName: '@oasis',
          senderKind: 'bot',
          senderColor: '#fbbf24',
          routedTier: 'tier_z_frontier_reasoning',
          dmParticipantIds: dmParticipants,
          text: `Got it privately! Applied anonymous room guard (${compiled.summaryLabel}) without disclosing your name or whisper in #trip-general.`,
        });
        return { sentMessage, botReply, anonymousRuleApplied: true };
      }
    }

    // 2. @scout mention or Scout DM -> Run Sandboxed Workbot Audit & post verified mini-cards
    if (lower.includes('@scout') || isPrivateScoutDm) {
      const oasis = useOasisStore.getState();
      const top3 = Object.values(oasis.layout.rectsById)
        .sort((a, b) => a.rank - b.rank)
        .slice(0, 3)
        .map((r) => oasis.items.find((i) => i.id === r.id))
        .filter((x): x is TravelItem => Boolean(x));
      const findings = await useScoutBotStore
        .getState()
        .verifyShortlistNow(top3.length > 0 ? top3 : oasis.items.slice(0, 3), oasis.tripDna, oasis.offlineMode);

      const botReply = st.appendMessage({
        channelId,
        senderId: 'bot-scout',
        senderName: '@scout',
        senderKind: 'bot',
        senderColor: '#10b981',
        routedTier: 'tier_x_gem2_jev_extract',
        dmParticipantIds: dmParticipants,
        text:
          findings.length > 0
            ? `Audited ${findings.length} top shortlist properties via sandboxed Tier X distiller (${findings.map((f) => `${f.itemTitle}: ${f.badgeLabel}`).join(' · ')}).`
            : 'Scout Workbot is currently paused or offline — resume in the PIP monitor to run live audits.',
        attachments: findings.map((f) => {
          const it = oasis.items.find((i) => i.id === f.itemId);
          return {
            itemId: f.itemId,
            title: f.itemTitle,
            location: it?.location ?? f.domain,
            price: it?.price ?? 0,
            effectiveCost: it?.effectiveCost ?? 0,
            imageUrl: it?.imageUrl,
            badge: f.badgeLabel,
          };
        }),
      });
      return { sentMessage, botReply };
    }

    // 3. @concierge mention -> Outbound comms & hold queue summary
    if (lower.includes('@concierge')) {
      const cs = useConciergeStore.getState();
      const botReply = st.appendMessage({
        channelId,
        senderId: 'bot-concierge',
        senderName: '@concierge',
        senderKind: 'bot',
        senderColor: '#60a5fa',
        routedTier: 'tier_y_small_fast',
        dmParticipantIds: dmParticipants,
        text: `Concierge Desk standing by: ${cs.drafts.length} staged vendor drafts, ${
          cs.activeCall ? '1 active hold call' : '0 active hold calls'
        }. Tier 3 confirmations always require explicit human approval.`,
      });
      return { sentMessage, botReply };
    }

    // 4. @oasis mention or general DM to @oasis -> Tier Y (fast) vs Tier Z (high-complexity promotion)
    if (lower.includes('@oasis') || isPrivateOasisDm) {
      const oasis = useOasisStore.getState();
      const isComplexTradeoff =
        /split[- ]stay|abound|pareto|compromise|deadlock|rejoin|mediate|multi[- ]origin|trade[- ]?off/i.test(
          clean,
        );
      const classification = classifyObjectiveToTier({
        objective: isComplexTradeoff ? 'group_pareto_mediation' : 'short_oasis_reply',
        tripDna: isComplexTradeoff ? oasis.tripDna : undefined,
        multiOriginCount: isComplexTradeoff
          ? useMultiplayerStore.getState().travelerOrigins.length
          : 1,
      });

      analyticsService.recordModelRouted({
        tier: classification.assignedTier,
        objective: classification.objective,
        modelId:
          classification.assignedTier === 'tier_z_frontier_reasoning'
            ? 'claude-opus-4-thinking'
            : 'gemini-2.5-flash-lite',
        ttftMs: classification.latencyMs,
        contextTokens: classification.assignedTier === 'tier_z_frontier_reasoning' ? 4200 : 680,
      });

      const topItem = oasis.items[0];
      const botReply = st.appendMessage({
        tripId,
        channelId,
        senderId: 'bot-oasis',
        senderName: '@oasis',
        senderKind: 'bot',
        senderColor: '#fbbf24',
        routedTier: classification.assignedTier,
        dmParticipantIds: dmParticipants,
        text:
          classification.assignedTier === 'tier_z_frontier_reasoning'
            ? `[Tier Z Frontier · ${classification.thinkingEffort}] Synthesized Pareto compromise across LAX/ORD/JFK origins + MVC Sun–Thu split-stay options. Click below to glide or compare.`
            : `[Tier Y Fast · compact_hud] Scoped active mosaic view around your note. Tap the card below to glide straight there or add to Compare.`,
        attachments: topItem
          ? [
              {
                itemId: topItem.id,
                title: topItem.title,
                location: topItem.location,
                price: topItem.price,
                effectiveCost: topItem.effectiveCost,
                imageUrl: topItem.imageUrl,
                badge:
                  classification.assignedTier === 'tier_z_frontier_reasoning'
                    ? 'Tier Z Pareto Pick'
                    : 'Tier Y Fast Match',
              },
            ]
          : undefined,
      });
      return { sentMessage, botReply };
    }

    return { sentMessage };
  },

  resetForTesting: () =>
    set({
      drawerOpen: false,
      activeChannelId: 'group:trip-general',
      channels: DEFAULT_CHANNELS,
      messages: INITIAL_MESSAGES,
    }),
}));
