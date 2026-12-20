import { TRAVEL_CATALOG_BY_ID } from '../data/catalog';
import {
  useMessengerStore,
  type ChatSpatialAttachment,
  type SpatialChatMessage,
} from '../multiplayer/messengerSync';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import { useWorkspaceStore } from '../store/workspaceStore';
import type { TravelItem } from '../types/oasis';

export const OASIS_CARD_DRAG_MIME = 'application/x-oasis-card';

export interface CardDragPayload {
  itemId: string;
  source: 'grid' | 'thread';
  channelId?: string;
  tripId?: string;
  attachment?: ChatSpatialAttachment;
}

export function encodeCardDragPayload(payload: CardDragPayload): string {
  return JSON.stringify(payload);
}

export function decodeCardDragPayload(raw: string): CardDragPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CardDragPayload>;
    if (typeof parsed.itemId === 'string' && (parsed.source === 'grid' || parsed.source === 'thread')) {
      return parsed as CardDragPayload;
    }
    return null;
  } catch {
    return null;
  }
}

function itemToAttachment(item: TravelItem, badge?: string): ChatSpatialAttachment {
  return {
    itemId: item.id,
    title: item.title,
    location: item.location,
    price: item.price,
    effectiveCost: item.effectiveCost,
    imageUrl: item.imageUrl,
    badge:
      badge ??
      (item.ring === 1
        ? 'Ring 1 · Abound Villa'
        : item.ring === 2
          ? 'Ring 2 · Bonvoy Bridge'
          : item.vertical),
  };
}

function findItemByIdOrTitle(ref?: string): TravelItem | null {
  const oasis = useOasisStore.getState();
  if (!ref || /^(?:this|focused|current)(?:\s+card)?$/i.test(ref.trim())) {
    if (oasis.focusedItemId) {
      return (
        oasis.items.find((i) => i.id === oasis.focusedItemId) ??
        TRAVEL_CATALOG_BY_ID[oasis.focusedItemId] ??
        null
      );
    }
    if (oasis.hoveredItemId) {
      return oasis.items.find((i) => i.id === oasis.hoveredItemId) ?? null;
    }
    const topRect = Object.values(oasis.layout.rectsById).sort((a, b) => a.rank - b.rank)[0];
    if (topRect) {
      return oasis.items.find((i) => i.id === topRect.id) ?? oasis.items[0] ?? null;
    }
    return oasis.items[0] ?? null;
  }

  const clean = ref.trim().toLowerCase();
  const exact =
    oasis.items.find((i) => i.id.toLowerCase() === clean) ??
    TRAVEL_CATALOG_BY_ID[ref.trim()];
  if (exact) return exact;

  return (
    oasis.items.find((i) => i.title.toLowerCase().includes(clean)) ??
    Object.values(TRAVEL_CATALOG_BY_ID).find((i) => i.title.toLowerCase().includes(clean)) ??
    null
  );
}

/**
 * Grid -> Chat: drops a live spatial card token into the target channel (scoped to active tripId).
 */
export function sendCardToChatChannel(params: {
  itemId?: string;
  itemRef?: string;
  channelId?: string;
  note?: string;
  senderId?: string;
  tripId?: string;
}): { ok: boolean; message?: SpatialChatMessage; item?: TravelItem } {
  const item = findItemByIdOrTitle(params.itemId ?? params.itemRef);
  if (!item) return { ok: false };

  const messenger = useMessengerStore.getState();
  const activeTripId = params.tripId ?? useWorkspaceStore.getState().activeTripId;
  const targetChannel = params.channelId ?? messenger.activeChannelId ?? 'group:trip-general';
  const sender =
    messenger.roster.find((m) => m.id === (params.senderId ?? 'user-local')) ?? messenger.roster[0];
  const channel = messenger.channels.find((c) => c.id === targetChannel);

  const msg = messenger.appendMessage({
    tripId: activeTripId,
    channelId: targetChannel,
    senderId: sender.id,
    senderName: sender.name,
    senderKind: sender.kind,
    senderColor: sender.color,
    dmParticipantIds: channel?.scope === 'dm' ? channel.dmParticipantIds : undefined,
    text: params.note?.trim() || `Shared ${item.title} from the 4D grid into ${channel?.name ?? targetChannel}.`,
    attachments: [itemToAttachment(item, 'From 4D Grid')],
  });

  messenger.setDrawerOpen(true);
  messenger.setActiveChannelId(targetChannel);

  return { ok: true, message: msg, item };
}

/**
 * Chat -> Grid: injects an item from a chat card token into the active trip's 4D grid
 * if absent, or glides smoothly to it at LOD 2B and spotlights it if already present.
 */
export function pullCardFromChatToGrid(params: {
  itemId?: string;
  attachment?: ChatSpatialAttachment;
}): { ok: boolean; injected: boolean; itemId?: string } {
  const oasis = useOasisStore.getState();
  const messenger = useMessengerStore.getState();

  let targetId = params.itemId ?? params.attachment?.itemId;
  let att = params.attachment;
  if (!targetId) {
    // Fallback to the most recent card attachment in the active trip's chat threads
    const activeTripId = useWorkspaceStore.getState().activeTripId;
    const recent = [...messenger.messages]
      .reverse()
      .find((m) => (!m.tripId || m.tripId === activeTripId) && m.attachments && m.attachments.length > 0);
    att = recent?.attachments?.[0];
    targetId = att?.itemId;
  }
  if (!targetId) return { ok: false, injected: false };

  let existing = oasis.items.find((i) => i.id === targetId);
  let injected = false;

  if (!existing) {
    const fromCatalog = TRAVEL_CATALOG_BY_ID[targetId];
    if (fromCatalog) {
      oasis.addCustomItems([fromCatalog]);
      existing = fromCatalog;
      injected = true;
    } else if (att) {
      const synthetic: TravelItem = {
        id: att.itemId,
        title: att.title,
        vertical: 'hotel',
        ring: 3,
        location: att.location,
        region: att.location,
        price: att.price || 1250,
        effectiveCost: att.effectiveCost || att.price || 1100,
        rating: 4.8,
        durationHours: 4.2,
        avgTempF: 78,
        distanceToCenterMi: 1.4,
        basePriority: 1.25,
        goalTags: ['Culinary', 'Adventure'],
        perkBadges: ['Pulled from Chat', att.badge ?? 'Group Candidate'],
        summary: `Spatial card pulled directly from chat thread into the active 4D trip mosaic.`,
        imageUrl:
          att.imageUrl ??
          'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1000&q=85',
        galleryUrls: [
          att.imageUrl ??
            'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1000&q=85',
        ],
        panoramaUrl:
          'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=2200&q=85',
        fallbackGradient: 'linear-gradient(135deg, #102033 0%, #24405c 55%, #b47836 100%)',
        isHero: true,
        specs: {
          maxGuests: 4,
          bedrooms: 1,
          sqft: 980,
          directFlight: true,
          style: 'Chat Pull',
          priceHistory: [1300, 1280, 1250, 1240, 1220, 1250, 1250],
          commissionPct: 12,
          onTripTimeWindow: '15:00 Check-In',
          onTripStatus: 'Confirmed',
          onTripCountdownMin: 90,
          qrPassCode: `OAS-CHT-${Math.floor(1000 + Math.random() * 8999)}`,
          localTaxiAddress: att.location,
        },
        hotspots: [],
        liveInventory: {
          tiers: [{ id: 't1', name: 'Standard Featured Tier', priceDelta: 0, perks: ['Free Breakfast'], remaining: 3 }],
          refundableAvailable: true,
          refundableSurchargePct: 8,
          availabilityCount: 3,
          conciergeName: 'Oasis Desk',
          conciergePhone: '+1 (800) 555-0199',
        },
      };
      oasis.addCustomItems([synthetic]);
      existing = synthetic;
      injected = true;
    }
  }

  if (!existing) return { ok: false, injected: false };

  // Glide smoothly to the card at LOD 2B (grid cap) & spotlight with non-mutating guide callout
  const refreshed = useOasisStore.getState();
  const rect = refreshed.layout.rectsById[existing.id];
  if (rect) {
    const targetScale = Math.min(refreshed.maxGridScale, 1.95);
    refreshed.requestCameraGlide({
      x: refreshed.viewport.width / 2 - (rect.x + rect.width / 2) * targetScale,
      y: refreshed.viewport.height / 2 - (rect.y + rect.height / 2) * targetScale,
      scale: targetScale,
      source: 'human',
      durationMs: 420,
    });
  }
  refreshed.setGuideCallouts([
    {
      id: `pull-${existing.id}-${Date.now()}`,
      itemId: existing.id,
      label: injected ? 'Added from Chat' : 'Located from Chat',
      note: `${existing.title} is now spotlighted on the active trip grid.`,
      createdAt: Date.now(),
    },
  ]);

  return { ok: true, injected, itemId: existing.id };
}

/**
 * Chat -> TripDock: pins a chat card token straight into the active trip's Trip Dock.
 */
export function dropCardToTripDock(itemId: string): { ok: boolean; itemId?: string } {
  const item = findItemByIdOrTitle(itemId);
  if (!item) return { ok: false };
  const oasis = useOasisStore.getState();
  oasis.pinToTrip({
    itemId: item.id,
    title: item.title,
    vertical: item.vertical,
    location: item.location,
    region: item.region,
    imageUrl: item.imageUrl,
    tierName: item.liveInventory.tiers[0]?.name ?? 'Featured Tier',
    adults: 2,
    children: 0,
    checkIn: '2027-03-14',
    checkOut: '2027-03-21',
    refundable: item.liveInventory.refundableAvailable,
    price: item.price,
    effectiveCost: item.effectiveCost,
  });
  oasis.setTripDockOpen(true);
  return { ok: true, itemId: item.id };
}

/**
 * Card Comment -> Main Thread Bridge:
 * Atomically persists a human or AI model (`@oasis` / `@scout`) comment onto the individual card
 * AND mirrors a linked `card_comment` message into `#trip-general` scoped to active `tripId`.
 */
export function postCardCommentBridged(params: {
  itemId: string;
  text: string;
  authorKind?: 'human' | 'bot';
  authorId?: string;
  authorName?: string;
  authorColor?: string;
  tripId?: string;
}): { ok: boolean; commentId?: string; threadMessage?: SpatialChatMessage } {
  const clean = params.text.trim();
  if (!clean) return { ok: false };

  const item = findItemByIdOrTitle(params.itemId);
  if (!item) return { ok: false };

  const activeTripId = params.tripId ?? useWorkspaceStore.getState().activeTripId;
  const mp = useMultiplayerStore.getState();
  const isBot = params.authorKind === 'bot';
  const authorId = params.authorId ?? (isBot ? 'bot-oasis' : mp.localUser.userId);
  const authorName = params.authorName ?? (isBot ? '@oasis' : mp.localUser.name);
  const authorColor = params.authorColor ?? (isBot ? '#fbbf24' : mp.localUser.color);

  // 1. Persist onto the individual card's CRDT / store comment list
  let commentId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const beforeCount = (useMultiplayerStore.getState().commentsByItem[item.id] ?? []).length;
  if (!isBot) {
    const res = mp.addComment(item.id, clean);
    if (!res.ok) return { ok: false };
    const afterList = useMultiplayerStore.getState().commentsByItem[item.id] ?? [];
    if (afterList.length > beforeCount) {
      commentId = afterList[afterList.length - 1].id;
    } else {
      // Fallback when CRDT roomSync listener is not mounted (e.g., isolated unit test)
      useMultiplayerStore.setState((s) => ({
        commentsByItem: {
          ...s.commentsByItem,
          [item.id]: [
            ...(s.commentsByItem[item.id] ?? []),
            {
              id: commentId,
              itemId: item.id,
              userId: authorId,
              userName: authorName,
              userColor: authorColor,
              text: clean,
              timestamp: Date.now(),
              reactions: {},
            },
          ],
        },
      }));
    }
  } else {
    // Allow participating chat models (@oasis / @scout) to comment on cards directly
    useMultiplayerStore.setState((s) => {
      const prev = s.commentsByItem[item.id] ?? [];
      return {
        commentsByItem: {
          ...s.commentsByItem,
          [item.id]: [
            ...prev,
            {
              id: commentId,
              itemId: item.id,
              userId: authorId,
              userName: authorName,
              userColor: authorColor,
              text: clean,
              timestamp: Date.now(),
              reactions: {},
            },
          ],
        },
      };
    });
  }

  // 2. Atomically publish linked `card_comment` message into `#trip-general`
  const threadMessage = useMessengerStore.getState().appendMessage({
    tripId: activeTripId,
    channelId: 'group:trip-general',
    senderId: authorId,
    senderName: authorName,
    senderKind: isBot ? 'bot' : 'human',
    senderColor: authorColor,
    messageKind: 'card_comment',
    linkedCardItemId: item.id,
    linkedCardCommentId: commentId,
    text: clean,
    attachments: [itemToAttachment(item, isBot ? `${authorName} Card Note` : 'Card Comment')],
  });

  return { ok: true, commentId, threadMessage };
}

/**
 * Bi-Directional Reply Sync:
 * Replying to a bridged `card_comment` in `#trip-general` appends back onto the card's comment thread.
 */
export function replyToBridgedCardComment(params: {
  itemId: string;
  replyText: string;
  authorKind?: 'human' | 'bot';
  authorName?: string;
  tripId?: string;
}): { ok: boolean; commentId?: string; threadMessage?: SpatialChatMessage } {
  return postCardCommentBridged({
    itemId: params.itemId,
    text: params.replyText,
    authorKind: params.authorKind ?? 'human',
    authorName: params.authorName,
    tripId: params.tripId,
  });
}

export type ParsedCardTransferCommand =
  | { kind: 'grid_to_chat'; itemRef?: string; channelId: string }
  | { kind: 'chat_to_grid'; itemRef?: string }
  | { kind: 'card_comment'; itemRef?: string; text: string };

/**
 * Parses natural & slash card-transfer and card-comment commands entered in Omni-Composer.
 */
export function parseCardTransferCommand(input: string): ParsedCardTransferCommand | null {
  const clean = input.trim();

  // /share-card [itemId] [#channel]
  const slashShare = clean.match(/^\/share-card(?:\s+(\S+))?(?:\s+(#[\w-]+))?/i);
  if (slashShare) {
    const ch = slashShare[2] ? `group:${slashShare[2].slice(1)}` : 'group:trip-general';
    return { kind: 'grid_to_chat', itemRef: slashShare[1], channelId: ch };
  }

  // drop [card] into [#channel / group chat]
  const dropMatch = clean.match(
    /^(?:drop|send|share)\s+(.+?)\s+(?:into|to|in)\s+(#[\w-]+|group\s+chat|chat|trip\s+general)$/i,
  );
  if (dropMatch) {
    const rawTarget = dropMatch[2].toLowerCase();
    const channelId = rawTarget.startsWith('#')
      ? rawTarget.includes('hike') || rawTarget.includes('spa')
        ? `cohort:${rawTarget.slice(1)}`
        : `group:${rawTarget.slice(1)}`
      : 'group:trip-general';
    return { kind: 'grid_to_chat', itemRef: dropMatch[1].trim(), channelId };
  }

  // /pull-to-grid [itemId]
  const slashPull = clean.match(/^\/pull-to-grid(?:\s+(.+))?$/i);
  if (slashPull) {
    return { kind: 'chat_to_grid', itemRef: slashPull[1]?.trim() };
  }

  // move/pull [card] onto/to grid
  const moveGridMatch = clean.match(
    /^(?:move|pull|bring)\s+(?:(.+?)\s+)?(?:onto|to|back\s+to)\s+(?:the\s+)?grid$/i,
  );
  if (moveGridMatch) {
    const ref = moveGridMatch[1]?.trim();
    const isLastChat = !ref || /^(?:last\s+chat\s+card|chat\s+card|that\s+card)$/i.test(ref);
    return { kind: 'chat_to_grid', itemRef: isLastChat ? undefined : ref };
  }

  // comment on [card]: [text]
  const commentMatch = clean.match(/^comment\s+on\s+([^:]+):\s*(.+)$/i);
  if (commentMatch) {
    return {
      kind: 'card_comment',
      itemRef: commentMatch[1].trim(),
      text: commentMatch[2].trim(),
    };
  }

  return null;
}
