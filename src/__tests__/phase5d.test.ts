import { describe, expect, it, beforeEach } from 'vitest';
import { OASIS_MCP_TOOLS } from '../../electron/mcp/oasisMcpServer';
import { createOasisMcpBridge } from '../core/mcpBridge';
import {
  filterMessagesVisibleToViewer,
  makeDmChannelId,
  PARTY_AND_BOT_ROSTER,
  useMessengerStore,
} from '../multiplayer/messengerSync';
import {
  ingestOmnichannelShare,
  parseOasisShareUrl,
  SAMPLE_AI_CHAT_ITINERARY,
  SAMPLE_MAUI_REEL_SHARE,
} from '../services/omnichannelShareService';
import { useScoutBotStore } from '../services/scoutBotService';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import { matchReflexCommand } from '../voice/reflexGrammar';

describe('Phase 5D: Multi-Party Spatial Messenger, Private Bot DMs & Omnichannel Video/AI-Chat Sharing', () => {
  beforeEach(() => {
    useMessengerStore.getState().resetForTesting();
    useMultiplayerStore.setState({ privateSubmissions: [] });
    useScoutBotStore.setState({ paused: false, queue: [], recentFindings: [], findingsByItemId: {} });
  });

  it('supports 5+ human party members + 3 bots and strictly partitions private 1:1 @oasis DM Shuttle Diplomacy with zero identity leakage', async () => {
    const humans = PARTY_AND_BOT_ROSTER.filter((m) => m.kind === 'human');
    const bots = PARTY_AND_BOT_ROSTER.filter((m) => m.kind === 'bot');
    expect(humans.length).toBeGreaterThanOrEqual(5);
    expect(bots.map((b) => b.handle)).toEqual(['@oasis', '@scout', '@concierge']);

    // Alex whispers confidential budget cap in private 1:1 DM with @oasis
    const alexDmChannel = makeDmChannelId('peer-alex', 'bot-oasis');
    const dmRes = await useMessengerStore.getState().sendMessage({
      channelId: alexDmChannel,
      senderId: 'peer-alex',
      text: 'Please keep my max around $230/nt and need step-free access',
    });

    expect(dmRes.anonymousRuleApplied).toBe(true);

    // 1. Third party (Maya) MUST see ZERO messages inside Alex's private DM channel
    const allMsgs = useMessengerStore.getState().messages;
    const mayaPeek = filterMessagesVisibleToViewer(allMsgs, alexDmChannel, 'peer-maya');
    expect(mayaPeek.length).toBe(0);

    // Alex himself sees both his whisper and @oasis's private confirmation
    const alexView = filterMessagesVisibleToViewer(allMsgs, alexDmChannel, 'peer-alex');
    expect(alexView.length).toBe(2);

    // 2. #trip-general receives ONLY an anonymized neutral comfort-cap update (zero Alex name/ID/text leak!)
    const publicMsgs = filterMessagesVisibleToViewer(allMsgs, 'group:trip-general', 'peer-maya');
    const lastPublic = publicMsgs[publicMsgs.length - 1];
    expect(lastPublic.text).toContain('$230/nt');
    expect(lastPublic.text.toLowerCase()).not.toContain('alex');
    expect(lastPublic.text).not.toContain('peer-alex');
    expect(lastPublic.text).not.toContain('keep my max');

    // Anonymous private submission persisted in groupMediator store
    expect(useMultiplayerStore.getState().privateSubmissions.some((s) => s.maxPerNightUsd === 230)).toBe(true);
  });

  it('routes @oasis mentions dynamically (Tier Y fast vs Tier Z frontier on trade-offs) and @scout mentions to sandboxed audit cards', async () => {
    const fastRes = await useMessengerStore.getState().sendMessage({
      channelId: 'group:trip-general',
      senderId: 'peer-sarah',
      text: '@oasis show sunset dining near Ka’anapali',
    });
    expect(fastRes.botReply?.senderName).toBe('@oasis');
    expect(fastRes.botReply?.routedTier).toBe('tier_y_small_fast');

    const complexRes = await useMessengerStore.getState().sendMessage({
      channelId: 'group:trip-general',
      senderId: 'peer-maya',
      text: '@oasis mediate our group split-stay Abound points trade-off across LAX, ORD, and JFK origins',
    });
    expect(complexRes.botReply?.routedTier).toBe('tier_z_frontier_reasoning');

    const scoutRes = await useMessengerStore.getState().sendMessage({
      channelId: 'group:trip-general',
      senderId: 'user-local',
      text: '@scout check resort fees on top 3',
    });
    expect(scoutRes.botReply?.senderName).toBe('@scout');
    expect(scoutRes.botReply?.routedTier).toBe('tier_x_gem2_jev_extract');
    expect(scoutRes.botReply?.attachments?.length).toBeGreaterThanOrEqual(1);
  });

  it('fans out 4 venues from pasted AI-chat itinerary and keyframes from a video reel via Tier X into mosaic + chat bundle', async () => {
    const beforeCount = useOasisStore.getState().items.length;

    const aiListRes = await ingestOmnichannelShare({
      kind: 'ai_chat_text',
      rawText: SAMPLE_AI_CHAT_ITINERARY,
      senderName: 'Maya',
      targetChannelId: 'group:trip-general',
    });
    expect(aiListRes.extractedCount).toBe(4);
    expect(aiListRes.routedTier).toBe('tier_x_gem2_jev_extract');
    expect(aiListRes.createdItems.every((i) => i.sourceAttribution === 'Shared by Maya')).toBe(true);
    expect(useOasisStore.getState().items.length).toBe(beforeCount + 4);

    // Video reel share extracts up to 4 keyframes & fans out spots
    const reelRes = await ingestOmnichannelShare({
      kind: 'video_reel',
      url: SAMPLE_MAUI_REEL_SHARE.url,
      rawText: SAMPLE_MAUI_REEL_SHARE.caption,
      fileName: 'maui-sunset-reel.mp4',
      senderName: 'Maya',
      targetChannelId: 'group:trip-general',
    });
    expect(reelRes.keyframes.length).toBe(4);
    expect(reelRes.extractedCount).toBe(3);

    // Chat channel received attributed interactive bundle card
    const msgs = useMessengerStore.getState().messages;
    const latest = msgs[msgs.length - 1];
    expect(latest.attachments?.length).toBe(3);
  });

  it('sanitizes oasis://share deep links and exposes Phase 5D reflex voice & MCP tools', async () => {
    const good = parseOasisShareUrl(
      'oasis://share?url=https%3A%2F%2Fwww.instagram.com%2Freel%2Fabc123&text=Maui%20Spots&channel=group:trip-general&sender=Maya',
    );
    expect(good.valid).toBe(true);
    expect(good.url).toBe('https://www.instagram.com/reel/abc123');
    expect(good.sender).toBe('Maya');

    const unsafe = parseOasisShareUrl('oasis://share?url=javascript:alert(1)');
    expect(unsafe.valid).toBe(false);

    // Voice reflex commands
    expect(matchReflexCommand('open chat').action).toBe('OPEN_CHAT');
    expect(matchReflexCommand('dm oasis').action).toBe('DM_OASIS');
    expect(matchReflexCommand('share clipboard').action).toBe('SHARE_CLIPBOARD');

    // MCP tools registered & executable
    const toolNames = new Set(OASIS_MCP_TOOLS.map((t) => t.name));
    expect(toolNames.has('send_room_message')).toBe(true);
    expect(toolNames.has('ingest_shared_media')).toBe(true);
    expect(toolNames.has('trigger_scout_audit')).toBe(true);

    const bridge = createOasisMcpBridge();
    const msgRes = await bridge.send_room_message({
      channelId: 'group:trip-general',
      text: '@oasis quick check',
    });
    expect(msgRes.ok).toBe(true);
    expect(msgRes.botReplyId).toBeTruthy();

    const scoutMcp = await bridge.trigger_scout_audit({});
    expect(scoutMcp.ok).toBe(true);
    expect(scoutMcp.verifiedCount).toBeGreaterThanOrEqual(1);
  });
});
