import { beforeEach, describe, expect, it } from 'vitest';
import {
  classifyOmniComposerInput,
  executeOmniComposerInput,
  GRID_CONTEXT_ID,
} from '../intelligence/composerIntentRouter';
import {
  filterMessagesVisibleToViewer,
  makeDmChannelId,
  useMessengerStore,
} from '../multiplayer/messengerSync';
import {
  decodeCardDragPayload,
  dropCardToTripDock,
  encodeCardDragPayload,
  parseCardTransferCommand,
  postCardCommentBridged,
  pullCardFromChatToGrid,
  replyToBridgedCardComment,
  sendCardToChatChannel,
} from '../services/cardChatBridge';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import { useWorkspaceStore } from '../store/workspaceStore';
import { dispatchVoiceUtterance, matchReflexCommand } from '../voice/reflexGrammar';

describe('Phase 6B: Unified Omni-Composer, Bi-Directional Card <-> Thread Movement & Card-Comment Main Thread Bridge', () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetForTesting();
    useMessengerStore.getState().resetForTesting();
    useMultiplayerStore.setState({
      commentsByItem: {},
      privateSubmissions: [],
    });
  });

  it('routes unified Omni-Composer inputs across spatial steer, @oasis AI guide, private 1:1 DM Shuttle Diplomacy, and compound multi-model DAGs', async () => {
    // 1. Direct spatial steer
    const steerRoute = classifyOmniComposerInput('warm beach hotel under $2000 nonstop', GRID_CONTEXT_ID);
    expect(steerRoute.mode).toBe('direct_spatial_steer');
    const steerRes = await executeOmniComposerInput({
      input: 'warm beach hotel under $2000 nonstop',
      targetChannelId: GRID_CONTEXT_ID,
    });
    expect(steerRes.mode).toBe('direct_spatial_steer');
    expect(useOasisStore.getState().searchQuery).toContain('warm beach');

    // 2. Conversational AI + non-mutating Spatial Guide
    const aiRes = await executeOmniComposerInput({
      input: 'Which Maui resort has the best beachfront walkability?',
      targetChannelId: GRID_CONTEXT_ID,
    });
    expect(aiRes.mode).toBe('conversational_ai_guide');
    expect(aiRes.botReply?.senderName).toBe('@oasis');
    expect(useOasisStore.getState().guideCallouts.length).toBeGreaterThanOrEqual(1);

    // 3. Private 1:1 DM @oasis via `/dm` -> enforces anonymous Shuttle Diplomacy with zero identity leakage
    const dmRes = await executeOmniComposerInput({
      input: '/dm @oasis keep my max around $225/nt',
      targetChannelId: GRID_CONTEXT_ID,
    });
    expect(dmRes.mode).toBe('human_or_group_message');
    expect(dmRes.anonymousRuleApplied).toBe(true);
    const generalMsgs = filterMessagesVisibleToViewer(
      useMessengerStore.getState().messages,
      'group:trip-general',
      'peer-maya',
    );
    expect(generalMsgs.some((m) => m.text.includes('Group Comfort Cap'))).toBe(true);
    expect(generalMsgs.some((m) => m.text.includes('user-local') || m.text.includes('keep my max'))).toBe(false);

    // 4. Compound Multi-Model Delegation (Tier X -> Tier Y -> Scout -> Tier Z)
    const compoundInput =
      'https://instagram.com/reel/maui-top-villas and filter Maui villas under $2500 and audit hidden resort fees and compare winner and post to #trip-general';
    const dagRes = await executeOmniComposerInput({
      input: compoundInput,
      targetChannelId: GRID_CONTEXT_ID,
    });
    expect(dagRes.mode).toBe('compound_multi_model_dag');
    expect(dagRes.tiersExecuted).toContain('tier_x_gem2_jev_extract');
    expect(dagRes.tiersExecuted).toContain('tier_y_small_fast');
    expect(dagRes.tiersExecuted).toContain('tier_z_frontier_reasoning');
    expect(dagRes.dagSteps?.length).toBe(4);
  });

  it('moves cards bi-directionally between Grid, Chat Threads, and TripDock via drag-drop payloads, text commands, and <50ms voice grammar', async () => {
    const firstItem = useOasisStore.getState().items[0];
    expect(firstItem).toBeDefined();

    // 1. Drag-Drop payload serialization round-trip (Grid -> Chat & Chat -> Grid/TripDock)
    const encoded = encodeCardDragPayload({ itemId: firstItem.id, source: 'grid' });
    const decoded = decodeCardDragPayload(encoded);
    expect(decoded?.itemId).toBe(firstItem.id);
    expect(decoded?.source).toBe('grid');

    const sent = sendCardToChatChannel({ itemId: firstItem.id, channelId: 'group:trip-general' });
    expect(sent.ok).toBe(true);
    expect(sent.message?.attachments?.[0].itemId).toBe(firstItem.id);

    // Pull card OUT of chat onto the 4D grid (even when injected fresh)
    const pulled = pullCardFromChatToGrid({
      itemId: 'chat-external-venue-1',
      attachment: {
        itemId: 'chat-external-venue-1',
        title: 'Haleakala Sunrise Overlook Lodge',
        location: 'Upcountry, Maui',
        price: 1120,
        effectiveCost: 960,
        badge: 'From Chat Thread',
      },
    });
    expect(pulled.ok).toBe(true);
    expect(pulled.injected).toBe(true);
    expect(useOasisStore.getState().items.some((i) => i.id === 'chat-external-venue-1')).toBe(true);

    // Drop card straight onto TripDock
    const pinned = dropCardToTripDock(firstItem.id);
    expect(pinned.ok).toBe(true);
    expect(useOasisStore.getState().tripDock.some((s) => s.itemId === firstItem.id)).toBe(true);

    // 2. Text command parser & execution
    expect(parseCardTransferCommand('drop focused card into #trip-general')?.kind).toBe('grid_to_chat');
    expect(parseCardTransferCommand('move last chat card onto grid')?.kind).toBe('chat_to_grid');
    expect(parseCardTransferCommand('/share-card hero-alaskan-glacier-cruise')?.kind).toBe('grid_to_chat');
    expect(parseCardTransferCommand('/pull-to-grid')?.kind).toBe('chat_to_grid');

    const textDrop = await executeOmniComposerInput({
      input: 'drop focused card into #flights-and-stays',
      targetChannelId: GRID_CONTEXT_ID,
    });
    expect(textDrop.mode).toBe('card_transfer_command');
    expect(textDrop.targetChannelId).toBe('group:flights-and-stays');

    // 3. <50ms Reflex Voice Grammar commands
    const vSend = matchReflexCommand('send card to chat');
    expect(vSend.matched).toBe(true);
    expect(vSend.action).toBe('SEND_CARD_TO_CHAT');
    expect(vSend.latencyMs).toBeLessThan(50);

    const vPull = matchReflexCommand('move chat card to grid');
    expect(vPull.matched).toBe(true);
    expect(vPull.action).toBe('PULL_CARD_TO_GRID');

    const vComment = dispatchVoiceUtterance('comment on this card love the sunset lanai');
    expect(vComment.matched).toBe(true);
    expect(vComment.action).toBe('COMMENT_ON_CARD');
    expect(
      useMessengerStore
        .getState()
        .messages.some((m) => m.messageKind === 'card_comment' && m.text.includes('sunset lanai')),
    ).toBe(true);
  });

  it('automatically mirrors both human and @oasis card comments into #trip-general with bi-directional reply sync isolated per tripId', () => {
    const tripA = useWorkspaceStore.getState().activeTripId;
    const item = useOasisStore.getState().items[0];

    // Human comment on individual card -> persisted on card AND mirrored to #trip-general
    const humanRes = postCardCommentBridged({
      itemId: item.id,
      text: 'Can we check if the 2BR Lock-Off fits all 4 of us?',
      authorKind: 'human',
      tripId: tripA,
    });
    expect(humanRes.ok).toBe(true);
    expect(humanRes.threadMessage?.channelId).toBe('group:trip-general');
    expect(humanRes.threadMessage?.messageKind).toBe('card_comment');
    expect(humanRes.threadMessage?.linkedCardItemId).toBe(item.id);

    // @oasis AI model comment on individual card -> persisted on card AND mirrored to #trip-general
    const botRes = postCardCommentBridged({
      itemId: item.id,
      text: 'Verified: 2BR Lock-Off sleeps up to 8 and saves 1,450 Club Points Sun–Thu.',
      authorKind: 'bot',
      authorId: 'bot-oasis',
      authorName: '@oasis',
      tripId: tripA,
    });
    expect(botRes.ok).toBe(true);
    expect(botRes.threadMessage?.senderKind).toBe('bot');

    // Bi-directional reply from #trip-general appends back onto the card's comment thread
    const replyRes = replyToBridgedCardComment({
      itemId: item.id,
      replyText: 'Awesome, let us lock Sun-Thu!',
      authorKind: 'human',
      tripId: tripA,
    });
    expect(replyRes.ok).toBe(true);

    const cardComments = useMultiplayerStore.getState().commentsByItem[item.id] ?? [];
    expect(cardComments.length).toBe(3);
    expect(cardComments.some((c) => c.userName === '@oasis')).toBe(true);
    expect(cardComments.some((c) => c.text.includes('lock Sun-Thu'))).toBe(true);

    // Trip isolation: switching to Trip B does NOT show Trip A's bridged card comments
    const tripB = useWorkspaceStore.getState().getTripsForActiveUser()[1];
    const tripAMsgs = filterMessagesVisibleToViewer(
      useMessengerStore.getState().messages,
      'group:trip-general',
      'user-local',
      tripA,
    );
    const tripBMsgs = filterMessagesVisibleToViewer(
      useMessengerStore.getState().messages,
      'group:trip-general',
      'user-local',
      tripB.tripId,
    );
    expect(tripAMsgs.some((m) => m.id === humanRes.threadMessage?.id)).toBe(true);
    expect(tripBMsgs.some((m) => m.id === humanRes.threadMessage?.id)).toBe(false);
    expect(makeDmChannelId('user-local', 'bot-oasis')).toBe('dm:bot-oasis__user-local');
  });
});
