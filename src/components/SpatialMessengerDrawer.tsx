import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Bot,
  Compass,
  Hash,
  Lock,
  MessageSquare,
  Pin,
  Send,
  Share2,
  ThumbsUp,
  Users,
  X,
} from 'lucide-react';
import {
  filterMessagesVisibleToViewer,
  useMessengerStore,
  type ChatSpatialAttachment,
} from '../multiplayer/messengerSync';
import { TIER_DISPLAY_META } from '../intelligence/objectiveMatrix';
import {
  ingestOmnichannelShare,
  SAMPLE_AI_CHAT_ITINERARY,
  SAMPLE_MAUI_REEL_SHARE,
} from '../services/omnichannelShareService';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';

/**
 * Multi-Party Spatial Messenger Drawer (Group Channels, Cohort Channels, Private 1:1 DMs
 * with Humans + @oasis, @scout, @concierge) with Bi-Directional Live Spatial Cards & Share Presets.
 */
export function SpatialMessengerDrawer() {
  const open = useMessengerStore((s) => s.drawerOpen);
  const setOpen = useMessengerStore((s) => s.setDrawerOpen);
  const activeChannelId = useMessengerStore((s) => s.activeChannelId);
  const setActiveChannelId = useMessengerStore((s) => s.setActiveChannelId);
  const channels = useMessengerStore((s) => s.channels);
  const roster = useMessengerStore((s) => s.roster);
  const messages = useMessengerStore((s) => s.messages);
  const sendMessage = useMessengerStore((s) => s.sendMessage);

  const localUser = useMultiplayerStore((s) => s.localUser);
  const castVote = useMultiplayerStore((s) => s.castVote);
  const layout = useOasisStore((s) => s.layout);
  const items = useOasisStore((s) => s.items);
  const viewport = useOasisStore((s) => s.viewport);
  const maxGridScale = useOasisStore((s) => s.maxGridScale);
  const requestCameraGlide = useOasisStore((s) => s.requestCameraGlide);
  const toggleCompareTrayItem = useOasisStore((s) => s.toggleCompareTrayItem);
  const pinToTrip = useOasisStore((s) => s.pinToTrip);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) ?? channels[0],
    [activeChannelId, channels],
  );

  const visibleMessages = useMemo(
    () => filterMessagesVisibleToViewer(messages, activeChannel.id, localUser.userId),
    [activeChannel.id, localUser.userId, messages],
  );

  if (!open) return null;

  const groupChannels = channels.filter((c) => c.scope === 'group');
  const cohortChannels = channels.filter((c) => c.scope === 'cohort');
  const dmChannels = channels.filter((c) => c.scope === 'dm');
  const humanCount = roster.filter((m) => m.kind === 'human').length;
  const botCount = roster.filter((m) => m.kind === 'bot').length;

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true);
    const text = draft.trim();
    setDraft('');
    try {
      await sendMessage({ channelId: activeChannel.id, text, senderId: localUser.userId });
    } finally {
      setSending(false);
    }
  };

  const handleGlideToAttachment = (att: ChatSpatialAttachment) => {
    const rect = layout.rectsById[att.itemId];
    if (!rect) return;
    const scale = Math.max(1.2, maxGridScale);
    requestCameraGlide({
      x: viewport.width / 2 - (rect.x + rect.width / 2) * scale,
      y: viewport.height / 2 - (rect.y + rect.height / 2) * scale,
      scale,
      source: 'human',
      durationMs: 420,
      arcZoom: true,
    });
  };

  const handleQuickPinAttachment = (att: ChatSpatialAttachment) => {
    const item = items.find((i) => i.id === att.itemId);
    if (!item) return;
    const tier = item.liveInventory.tiers[0];
    pinToTrip({
      itemId: item.id,
      title: item.title,
      vertical: item.vertical,
      location: item.location,
      region: item.region,
      imageUrl: item.imageUrl,
      tierName: tier.name,
      adults: 2,
      children: 0,
      checkIn: '2027-03-14',
      checkOut: '2027-03-19',
      refundable: true,
      price: item.price,
      effectiveCost: item.effectiveCost,
    });
  };

  return (
    <div
      data-testid="spatial-messenger-drawer"
      role="dialog"
      aria-label="Oasis Multi-Party Spatial Messenger"
      className="fixed right-4 top-16 bottom-24 z-40 flex w-[min(640px,94vw)] overflow-hidden rounded-[22px] border border-white/15 bg-[#07090f]/94 shadow-[0_32px_90px_rgba(0,0,0,0.88)] backdrop-blur-2xl text-xs"
    >
      {/* Left Channel Rail */}
      <div className="w-48 shrink-0 border-r border-white/10 bg-black/50 p-3 flex flex-col gap-3 overflow-y-auto oasis-scroll">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-bold text-white">
            <MessageSquare className="h-3.5 w-3.5 text-amber-300" />
            <span>Spatial Chat</span>
          </div>
          <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono-tabular text-[9px] text-zinc-300">
            {humanCount}H · {botCount}B
          </span>
        </div>

        <div className="space-y-1">
          <div className="text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500 px-1">
            Group Channels
          </div>
          {groupChannels.map((c) => (
            <button
              key={c.id}
              type="button"
              data-testid={`channel-btn-${c.id}`}
              onClick={() => setActiveChannelId(c.id)}
              className={`flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] transition cursor-pointer ${
                activeChannel.id === c.id
                  ? 'bg-amber-400/20 text-amber-200 font-semibold border border-amber-400/35'
                  : 'text-zinc-300 hover:bg-white/8'
              }`}
            >
              <Hash className="h-3 w-3 shrink-0 opacity-70" />
              <span className="truncate">{c.name.replace(/^#/, '')}</span>
            </button>
          ))}
        </div>

        <div className="space-y-1">
          <div className="text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500 px-1">
            Split-and-Rejoin Cohorts
          </div>
          {cohortChannels.map((c) => (
            <button
              key={c.id}
              type="button"
              data-testid={`channel-btn-${c.id}`}
              onClick={() => setActiveChannelId(c.id)}
              className={`flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] transition cursor-pointer ${
                activeChannel.id === c.id
                  ? 'bg-sky-500/20 text-sky-200 font-semibold border border-sky-400/35'
                  : 'text-zinc-300 hover:bg-white/8'
              }`}
            >
              <Users className="h-3 w-3 shrink-0 opacity-70" />
              <span className="truncate">{c.name.replace(/^#/, '')}</span>
            </button>
          ))}
        </div>

        <div className="space-y-1">
          <div className="text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500 px-1">
            Private 1:1 DMs
          </div>
          {dmChannels.map((c) => (
            <button
              key={c.id}
              type="button"
              data-testid={`channel-btn-${c.id}`}
              onClick={() => setActiveChannelId(c.id)}
              className={`flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[10.5px] transition cursor-pointer ${
                activeChannel.id === c.id
                  ? 'bg-violet-500/25 text-violet-100 font-semibold border border-violet-400/40'
                  : 'text-zinc-300 hover:bg-white/8'
              }`}
            >
              {c.id.includes('bot-') ? (
                <Bot className="h-3 w-3 shrink-0 text-amber-300" />
              ) : (
                <Lock className="h-3 w-3 shrink-0 text-violet-300" />
              )}
              <span className="truncate">{c.name.replace(/^DM · /, '')}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Right Active Channel Stream */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Channel Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 bg-black/35">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-bold text-white text-xs">
              <span>{activeChannel.name}</span>
              {activeChannel.scope === 'dm' && (
                <span className="rounded-full bg-violet-500/25 border border-violet-400/40 px-2 py-0.5 text-[9.5px] font-semibold text-violet-200">
                  Private 1:1 Encrypted Partition
                </span>
              )}
            </div>
            <div className="truncate text-[10px] text-zinc-400">{activeChannel.description}</div>
          </div>
          <button
            type="button"
            aria-label="Close Spatial Messenger"
            onClick={() => setOpen(false)}
            className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* 1-Click Omnichannel Share Presets Bar */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/8 bg-white/[0.02] px-3 py-1.5 text-[10px]">
          <span className="inline-flex items-center gap-1 text-zinc-400 font-medium">
            <Share2 className="h-3 w-3 text-amber-300" /> Quick Share:
          </span>
          <button
            type="button"
            data-testid="share-sample-ai-list-btn"
            onClick={() =>
              void ingestOmnichannelShare({
                kind: 'ai_chat_text',
                rawText: SAMPLE_AI_CHAT_ITINERARY,
                senderName: 'Maya',
                targetChannelId: activeChannel.id,
              })
            }
            className="rounded-full bg-amber-400/15 hover:bg-amber-400/30 border border-amber-400/35 px-2 py-0.5 font-medium text-amber-200 cursor-pointer"
          >
            Drop 4-Spot AI Chat List
          </button>
          <button
            type="button"
            data-testid="share-sample-reel-btn"
            onClick={() =>
              void ingestOmnichannelShare({
                kind: 'video_reel',
                url: SAMPLE_MAUI_REEL_SHARE.url,
                rawText: SAMPLE_MAUI_REEL_SHARE.caption,
                senderName: 'Maya',
                targetChannelId: activeChannel.id,
              })
            }
            className="rounded-full bg-sky-400/15 hover:bg-sky-400/30 border border-sky-400/35 px-2 py-0.5 font-medium text-sky-200 cursor-pointer"
          >
            Drop Maui Video Reel
          </button>
        </div>

        {/* Messages Feed */}
        <div className="oasis-scroll flex-1 overflow-y-auto p-3.5 space-y-3">
          {visibleMessages.map((msg) => {
            const tierMeta = msg.routedTier ? TIER_DISPLAY_META[msg.routedTier] : null;
            return (
              <div key={msg.id} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span
                    style={{ backgroundColor: msg.senderColor }}
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[9.5px] font-bold text-black shrink-0"
                  >
                    {msg.senderKind === 'bot' ? '✦' : msg.senderName[0]}
                  </span>
                  <span className="font-semibold text-white text-[11px]">{msg.senderName}</span>
                  {tierMeta && (
                    <span
                      className={`rounded-full border px-1.5 py-0.2 text-[9px] font-semibold ${tierMeta.colorClass}`}
                    >
                      {tierMeta.badge}
                    </span>
                  )}
                </div>
                <div className="ml-7 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 text-[11.5px] leading-relaxed text-zinc-200">
                  {msg.text}
                </div>

                {/* Bi-Directional Live Spatial Mini-Cards */}
                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="ml-7 grid grid-cols-1 gap-1.5">
                    {msg.attachments.map((att) => (
                      <div
                        key={`${msg.id}-${att.itemId}`}
                        data-testid={`chat-spatial-card-${att.itemId}`}
                        className="flex items-center justify-between gap-2 rounded-xl bg-black/55 border border-white/12 px-2.5 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-semibold text-white text-[11px]">
                              {att.title}
                            </span>
                            {att.badge && (
                              <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.2 text-[9px] text-emerald-300 shrink-0">
                                {att.badge}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            {att.location} ·{' '}
                            <span className="font-mono-tabular text-amber-300">
                              ${att.effectiveCost.toLocaleString()} net
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            title="Vote up"
                            onClick={() => castVote(att.itemId, 'upvote')}
                            className="rounded-lg bg-white/10 hover:bg-emerald-500/30 p-1.5 text-zinc-200 cursor-pointer"
                          >
                            <ThumbsUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Glide camera to tile"
                            onClick={() => handleGlideToAttachment(att)}
                            className="rounded-lg bg-white/10 hover:bg-amber-400/30 p-1.5 text-amber-200 cursor-pointer"
                          >
                            <Compass className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Add to Compare"
                            onClick={() => toggleCompareTrayItem(att.itemId)}
                            className="rounded-lg bg-white/10 hover:bg-sky-400/30 p-1.5 text-sky-200 cursor-pointer"
                          >
                            <ArrowLeftRight className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Pin to Trip Dock"
                            onClick={() => handleQuickPinAttachment(att)}
                            className="rounded-lg bg-amber-400 hover:bg-amber-300 px-2 py-1 text-[10px] font-bold text-black cursor-pointer"
                          >
                            <Pin className="inline h-2.5 w-2.5 mr-0.5" />
                            Pin
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => void handleSend(e)}
          className="border-t border-white/10 bg-black/50 p-3 flex items-center gap-2"
        >
          <input
            type="text"
            data-testid="messenger-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              activeChannel.id.includes('bot-oasis')
                ? 'Whisper privately to @oasis (e.g. "keep my max around $230/nt")...'
                : 'Message group or mention @oasis, @scout, @concierge...'
            }
            className="flex-1 rounded-xl bg-white/[0.06] border border-white/12 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
          />
          <button
            type="submit"
            data-testid="messenger-send-btn"
            disabled={!draft.trim() || sending}
            className="oasis-amber-btn inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-40 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" /> Send
          </button>
        </form>
      </div>
    </div>
  );
}
