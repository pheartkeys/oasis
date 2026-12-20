import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Film,
  Hash,
  Layers,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Plus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { getArchetypeProfile } from '../intelligence/archetypeRegistry';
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
  OASIS_CARD_DRAG_MIME,
  replyToBridgedCardComment,
  sendCardToChatChannel,
} from '../services/cardChatBridge';
import {
  ingestOmnichannelShare,
  SAMPLE_AI_CHAT_ITINERARY,
  SAMPLE_MAUI_REEL_SHARE,
} from '../services/omnichannelShareService';
import { useOasisStore } from '../store/oasisStore';
import { useWorkspaceStore } from '../store/workspaceStore';
import { dispatchVoiceUtterance } from '../voice/reflexGrammar';
import { ChatCardToken } from './ChatCardToken';

const TIER_BADGE: Record<string, string> = {
  tier_0_reflex_zero: 'Tier 0 · Reflex',
  tier_x_gem2_jev_extract: 'Tier X · Extract',
  tier_y_small_fast: 'Tier Y · Fast',
  tier_z_frontier_reasoning: 'Tier Z · Frontier',
};

/**
 * Phase 6B Single Unified Context-Aware Omni-Composer:
 * Unifies spatial grid steering (`CommandPill`), AI chat (`@oasis` / `@scout` / `@concierge`),
 * Group/Cohort channels, Private 1:1 DMs, Omnichannel sharing, Voice waveform control, and
 * Bi-Directional Card <-> Thread Drag-and-Drop in one bottom-center `oasis-ui` control bar.
 */
export function OmniComposer() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState('');
  const [targetContext, setTargetContext] = useState<string>(GRID_CONTEXT_ID);
  const [contextPickerOpen, setContextPickerOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [dragHovering, setDragHovering] = useState(false);
  const [replyCardTarget, setReplyCardTarget] = useState<{ itemId: string; title: string } | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);

  const threadOpen = useMessengerStore((s) => s.drawerOpen);
  const setThreadOpen = useMessengerStore((s) => s.setDrawerOpen);
  const activeChannelId = useMessengerStore((s) => s.activeChannelId);
  const setActiveChannelId = useMessengerStore((s) => s.setActiveChannelId);
  const channels = useMessengerStore((s) => s.channels);
  const messages = useMessengerStore((s) => s.messages);

  const searchMode = useOasisStore((s) => s.searchMode);
  const setSearchMode = useOasisStore((s) => s.setSearchMode);
  const parsedIntent = useOasisStore((s) => s.parsedIntent);
  const removeSearchChip = useOasisStore((s) => s.removeSearchChip);
  const voiceListening = useOasisStore((s) => s.voiceListening);
  const setVoiceState = useOasisStore((s) => s.setVoiceState);
  const compareTrayIds = useOasisStore((s) => s.compareTrayIds);
  const openCompareOverlay = useOasisStore((s) => s.openCompareOverlay);
  const clearCompareTray = useOasisStore((s) => s.clearCompareTray);

  const activeTripId = useWorkspaceStore((s) => s.activeTripId);
  const activeArchetype = useWorkspaceStore((s) => s.activeArchetype);
  const archetypeProfile = useMemo(() => getArchetypeProfile(activeArchetype), [activeArchetype]);

  // Sync context chip when another part of the app switches active messenger channel (e.g. DM @oasis)
  useEffect(() => {
    if (threadOpen && activeChannelId) {
      setTargetContext(activeChannelId);
    }
  }, [activeChannelId, threadOpen]);

  // Global Cmd+K / `/` shortcut to focus Omni-Composer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (!inInput && e.key === '/') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const effectiveThreadChannel =
    targetContext === GRID_CONTEXT_ID ? activeChannelId || 'group:trip-general' : targetContext;

  const visibleMessages = useMemo(
    () =>
      filterMessagesVisibleToViewer(messages, effectiveThreadChannel, 'user-local', activeTripId),
    [messages, effectiveThreadChannel, activeTripId],
  );

  const previewRoute = useMemo(
    () => (draft.trim() ? classifyOmniComposerInput(draft, targetContext) : null),
    [draft, targetContext],
  );

  const activeChannelMeta = channels.find((c) => c.id === targetContext);
  const contextLabel =
    targetContext === GRID_CONTEXT_ID
      ? 'Grid + @oasis'
      : activeChannelMeta?.name ?? targetContext;

  const handleCycleContext = () => {
    const order = [GRID_CONTEXT_ID, ...channels.map((c) => c.id)];
    const idx = order.indexOf(targetContext);
    const next = order[(idx + 1) % order.length];
    setTargetContext(next);
    if (next !== GRID_CONTEXT_ID) {
      setActiveChannelId(next);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = draft.trim();
    if (!clean || isExecuting) return;

    setIsExecuting(true);
    setDraft('');

    try {
      if (replyCardTarget) {
        replyToBridgedCardComment({
          itemId: replyCardTarget.itemId,
          replyText: clean,
          authorKind: 'human',
          tripId: activeTripId,
        });
        setReplyCardTarget(null);
        setThreadOpen(true);
        setActiveChannelId('group:trip-general');
        return;
      }

      const res = await executeOmniComposerInput({
        input: clean,
        targetChannelId: targetContext,
      });

      if (res.targetChannelId !== GRID_CONTEXT_ID) {
        setActiveChannelId(res.targetChannelId);
        setTargetContext(res.targetChannelId);
        setThreadOpen(true);
      }
    } finally {
      setIsExecuting(false);
    }
  };

  const handleDropCard = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragHovering(false);
    const raw = e.dataTransfer.getData(OASIS_CARD_DRAG_MIME);
    const payload = decodeCardDragPayload(raw);
    if (payload?.itemId) {
      const ch = targetContext === GRID_CONTEXT_ID ? 'group:trip-general' : targetContext;
      sendCardToChatChannel({
        itemId: payload.itemId,
        channelId: ch,
        tripId: activeTripId,
      });
      setTargetContext(ch);
      setActiveChannelId(ch);
      setThreadOpen(true);
    }
  };

  const toggleVoiceDemo = () => {
    if (voiceListening) {
      setVoiceState(false, '');
    } else {
      setVoiceState(true, 'Listening for <50ms reflex or 4D command…');
      // Quick non-blocking simulation fallback if browser SpeechRecognition unavailable
      const sr =
        (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
          .SpeechRecognition ??
        (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
      if (!sr) {
        window.setTimeout(() => {
          dispatchVoiceUtterance('compare top two');
          setVoiceState(false, '');
        }, 700);
      }
    }
  };

  return (
    <div
      data-testid="omni-composer-root"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(OASIS_CARD_DRAG_MIME)) {
          e.preventDefault();
          setDragHovering(true);
        }
      }}
      onDragLeave={() => setDragHovering(false)}
      onDrop={handleDropCard}
      className="pointer-events-none fixed bottom-4 left-1/2 z-40 flex w-[min(780px,95vw)] -translate-x-1/2 flex-col items-center gap-2"
    >
      {/* Floating Compare Tray Pill when 1-3 cards queued */}
      {compareTrayIds.length > 0 && (
        <div className="pointer-events-auto oasis-glass flex items-center gap-2 rounded-full border border-sky-400/50 px-3 py-1 text-[11px]">
          <span className="font-semibold text-sky-200">
            Compare Tray ({compareTrayIds.length}/3)
          </span>
          {compareTrayIds.length >= 2 && (
            <button
              type="button"
              onClick={() => openCompareOverlay()}
              className="rounded-full bg-sky-400 px-2.5 py-0.5 text-[10px] font-bold text-black cursor-pointer"
            >
              Launch Side-by-Side
            </button>
          )}
          <button
            type="button"
            onClick={clearCompareTray}
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Expandable Liquid-Glass Thread Sheet above Omni-Composer */}
      {threadOpen && (
        <div
          data-testid="spatial-messenger-drawer"
          className={`pointer-events-auto oasis-glass flex w-full flex-col overflow-hidden rounded-3xl border bg-[#070a12]/95 shadow-[0_24px_80px_rgba(0,0,0,0.88)] transition ${
            dragHovering ? 'border-amber-400 ring-2 ring-amber-400/50' : 'border-white/15'
          }`}
        >
          {/* Channel Tabs & Omnichannel Share Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2">
            <div className="flex flex-wrap items-center gap-1">
              {channels.map((ch) => {
                const isActive = effectiveThreadChannel === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    data-testid={`channel-tab-${ch.id}`}
                    onClick={() => {
                      setActiveChannelId(ch.id);
                      setTargetContext(ch.id);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition cursor-pointer ${
                      isActive
                        ? ch.scope === 'dm'
                          ? 'bg-amber-400 text-black font-bold'
                          : 'bg-white/20 text-white font-semibold'
                        : 'bg-white/5 text-zinc-400 hover:bg-white/12 hover:text-zinc-200'
                    }`}
                  >
                    {ch.scope === 'dm' ? (
                      <Lock className="h-2.5 w-2.5" />
                    ) : (
                      <Hash className="h-2.5 w-2.5" />
                    )}
                    <span>{ch.name.replace(/^DM · /, '')}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="share-sample-ai-list-btn"
                onClick={() =>
                  void ingestOmnichannelShare({
                    kind: 'ai_chat_text',
                    rawText: SAMPLE_AI_CHAT_ITINERARY,
                    senderName: 'Maya',
                    targetChannelId: effectiveThreadChannel,
                  })
                }
                className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/40 px-2 py-0.5 text-[9.5px] font-semibold text-indigo-200 cursor-pointer"
              >
                <Sparkles className="h-2.5 w-2.5" /> Drop 4-Spot AI List
              </button>
              <button
                type="button"
                data-testid="share-sample-reel-btn"
                onClick={() =>
                  void ingestOmnichannelShare({
                    kind: 'video_reel',
                    url: SAMPLE_MAUI_REEL_SHARE.url,
                    rawText: SAMPLE_MAUI_REEL_SHARE.caption,
                    fileName: 'maui-reel.mp4',
                    senderName: 'Maya',
                    targetChannelId: effectiveThreadChannel,
                  })
                }
                className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 hover:bg-amber-400/35 border border-amber-400/40 px-2 py-0.5 text-[9.5px] font-semibold text-amber-200 cursor-pointer"
              >
                <Film className="h-2.5 w-2.5" /> Drop Maui Reel
              </button>
              <button
                type="button"
                aria-label="Collapse thread sheet"
                onClick={() => setThreadOpen(false)}
                className="rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Messages Stream */}
          <div className="oasis-scroll max-h-64 overflow-y-auto px-3.5 py-2.5 space-y-2.5 text-xs">
            {dragHovering && (
              <div className="rounded-xl border border-dashed border-amber-400 bg-amber-400/10 py-3 text-center text-[11px] font-semibold text-amber-200">
                Drop Spatial Card here to share into {contextLabel}
              </div>
            )}

            {visibleMessages.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-zinc-500">
                No messages yet in this trip channel. Drag any 4D card here, or whisper to @oasis.
              </div>
            ) : (
              visibleMessages.map((msg) => (
                <div
                  key={msg.id}
                  data-testid={msg.messageKind === 'card_comment' ? 'bridged-card-comment-msg' : undefined}
                  className={`rounded-2xl border p-2.5 space-y-1.5 ${
                    msg.messageKind === 'card_comment'
                      ? 'border-sky-400/35 bg-sky-500/[0.07]'
                      : msg.messageKind === 'dag_pipeline'
                        ? 'border-emerald-400/35 bg-emerald-500/[0.06]'
                        : msg.senderKind === 'bot'
                          ? 'border-amber-400/25 bg-amber-400/[0.05]'
                          : 'border-white/10 bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="font-bold"
                        style={{ color: msg.senderColor }}
                      >
                        {msg.senderName}
                      </span>
                      {msg.messageKind === 'card_comment' && (
                        <span className="rounded-full bg-sky-500/20 px-1.5 py-0.2 text-[9px] font-semibold text-sky-200">
                          Card Comment
                        </span>
                      )}
                      {msg.routedTier && (
                        <span className="rounded-full bg-white/10 px-1.5 py-0.2 text-[9px] font-mono-tabular text-zinc-300">
                          {TIER_BADGE[msg.routedTier] ?? msg.routedTier}
                        </span>
                      )}
                      {msg.dmParticipantIds && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/15 px-1.5 py-0.2 text-[9px] text-amber-200">
                          <Lock className="h-2.5 w-2.5" /> Private 1:1
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-[11.5px] leading-relaxed text-zinc-200">{msg.text}</p>

                  {/* Multi-Model DAG Step Breakdown */}
                  {msg.dagSteps && msg.dagSteps.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1">
                      {msg.dagSteps.map((step) => (
                        <div
                          key={step.nodeId}
                          className="rounded-lg border border-white/10 bg-black/45 px-2 py-1 text-[9.5px]"
                        >
                          <div className="font-semibold text-emerald-300">{step.label}</div>
                          <div className="text-zinc-400">{step.summary}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Draggable Interactive Spatial Card Tokens */}
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {msg.attachments.map((att) => (
                        <ChatCardToken
                          key={`${msg.id}-${att.itemId}`}
                          attachment={att}
                          channelId={msg.channelId}
                          onReplyToCard={(id, title) => {
                            setReplyCardTarget({ itemId: id, title });
                            inputRef.current?.focus();
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Active Search Filter Chips + Reply Banner */}
      {(parsedIntent?.chips.length || replyCardTarget) && (
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5">
          {replyCardTarget && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/50 bg-sky-500/20 px-2.5 py-0.5 text-[10.5px] text-sky-100 backdrop-blur-xl">
              <MessageSquare className="h-3 w-3" />
              <span>Replying to card: {replyCardTarget.title}</span>
              <button
                type="button"
                onClick={() => setReplyCardTarget(null)}
                className="cursor-pointer hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
          {parsedIntent?.chips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-black/70 px-2.5 py-0.5 text-[10.5px] text-amber-200 backdrop-blur-xl"
            >
              <span>{chip.label}</span>
              <button
                type="button"
                onClick={() => removeSearchChip(chip.key)}
                className="hover:text-white cursor-pointer"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Main Bottom-Center Unified Omni-Composer Pill */}
      <form
        onSubmit={handleSubmit}
        className={`pointer-events-auto oasis-glass relative flex w-full items-center gap-1.5 rounded-full border px-2.5 py-1.5 shadow-[0_18px_60px_rgba(0,0,0,0.85)] transition ${
          dragHovering
            ? 'border-amber-400 bg-amber-400/15'
            : 'border-white/15 bg-[#090c14]/92'
        }`}
      >
        {/* + Omnichannel Attachment & Quick Prompts */}
        <div className="relative">
          <button
            type="button"
            aria-label="Attachments and quick prompts"
            onClick={() => {
              setAttachMenuOpen((v) => !v);
              setContextPickerOpen(false);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/8 hover:bg-white/15 text-zinc-200 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>

          {attachMenuOpen && (
            <div className="oasis-glass absolute bottom-11 left-0 z-50 w-72 rounded-2xl border border-white/15 bg-[#090c14]/98 p-2.5 space-y-1.5 text-[11px] shadow-2xl">
              <div className="text-[10px] font-semibold text-amber-300 uppercase tracking-wider">
                {archetypeProfile.shortLabel} Quick Prompts
              </div>
              {archetypeProfile.quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => {
                    setDraft(prompt);
                    setAttachMenuOpen(false);
                    inputRef.current?.focus();
                  }}
                  className="block w-full truncate rounded-lg bg-white/5 hover:bg-white/12 px-2.5 py-1.5 text-left text-zinc-200 cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
              <div className="border-t border-white/10 pt-1.5 flex gap-1">
                <button
                  type="button"
                  onClick={() => {
                    void ingestOmnichannelShare({
                      kind: 'ai_chat_text',
                      rawText: SAMPLE_AI_CHAT_ITINERARY,
                      senderName: 'Maya',
                      targetChannelId: 'group:trip-general',
                    });
                    setThreadOpen(true);
                    setAttachMenuOpen(false);
                  }}
                  className="flex-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/35 px-2 py-1 text-[10px] font-semibold text-indigo-200 cursor-pointer"
                >
                  + AI Chat List
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetContext(makeDmChannelId('user-local', 'bot-oasis'));
                    setActiveChannelId(makeDmChannelId('user-local', 'bot-oasis'));
                    setThreadOpen(true);
                    setAttachMenuOpen(false);
                    inputRef.current?.focus();
                  }}
                  className="flex-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 px-2 py-1 text-[10px] font-semibold text-amber-200 cursor-pointer"
                >
                  DM @oasis
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Target Context Chip (Grid + @oasis | #channels | Private 1:1 DMs) */}
        <div className="relative shrink-0">
          <button
            type="button"
            data-testid="omni-context-chip"
            onClick={() => {
              setContextPickerOpen((v) => !v);
              setAttachMenuOpen(false);
            }}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition cursor-pointer ${
              targetContext.startsWith('dm:')
                ? 'bg-amber-400/20 text-amber-200 border border-amber-400/50'
                : targetContext === GRID_CONTEXT_ID
                  ? 'bg-white/10 text-zinc-100 border border-white/15'
                  : 'bg-sky-500/20 text-sky-200 border border-sky-400/45'
            }`}
          >
            {targetContext === GRID_CONTEXT_ID ? (
              <Layers className="h-3 w-3 text-amber-300" />
            ) : targetContext.startsWith('dm:') ? (
              <Lock className="h-3 w-3" />
            ) : (
              <Hash className="h-3 w-3" />
            )}
            <span className="max-w-[120px] truncate">{contextLabel}</span>
            <ChevronUp className="h-3 w-3 opacity-70" />
          </button>

          {contextPickerOpen && (
            <div className="oasis-glass absolute bottom-11 left-0 z-50 w-64 rounded-2xl border border-white/15 bg-[#090c14]/98 p-2 space-y-1 text-[11px] shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  setTargetContext(GRID_CONTEXT_ID);
                  setContextPickerOpen(false);
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left cursor-pointer ${
                  targetContext === GRID_CONTEXT_ID
                    ? 'bg-amber-400/20 text-white font-semibold'
                    : 'text-zinc-300 hover:bg-white/10'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                <span>Grid + @oasis (4D Steer &amp; AI)</span>
              </button>
              <div className="border-t border-white/10 my-1" />
              {channels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setTargetContext(ch.id);
                    setActiveChannelId(ch.id);
                    setThreadOpen(true);
                    setContextPickerOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left cursor-pointer ${
                    targetContext === ch.id
                      ? 'bg-white/15 text-white font-semibold'
                      : 'text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <span className="truncate">{ch.name}</span>
                  {ch.scope === 'dm' && <Lock className="h-3 w-3 text-amber-300 shrink-0" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Unified Natural-Language Input */}
        <input
          ref={inputRef}
          type="text"
          data-testid="messenger-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Tab' && !draft.trim()) {
              e.preventDefault();
              handleCycleContext();
            }
          }}
          placeholder={
            replyCardTarget
              ? `Reply to ${replyCardTarget.title}…`
              : targetContext === GRID_CONTEXT_ID
                ? 'Steer 4D grid, ask @oasis, drop a card, or press Tab for DMs… (⌘K)'
                : `Message ${contextLabel}… (/dm @oasis, drop card, or ask @scout)`
          }
          className="flex-1 bg-transparent px-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
        />

        {/* Live Route Preview Pill */}
        {previewRoute && (
          <span className="hidden md:inline-flex items-center gap-1 rounded-full bg-white/8 px-2 py-0.5 text-[9.5px] font-mono-tabular text-amber-300">
            <Bot className="h-2.5 w-2.5" />
            {previewRoute.mode === 'compound_multi_model_dag'
              ? 'DAG X→Y→Z'
              : previewRoute.mode === 'card_transfer_command'
                ? 'Card Bridge'
                : TIER_BADGE[previewRoute.tiers[0]] ?? 'Auto'}
          </span>
        )}

        {/* Reflow / Spotlight Toggle */}
        <button
          type="button"
          onClick={() => setSearchMode(searchMode === 'reflow' ? 'spotlight' : 'reflow')}
          title="Switch between Reflow (re-tessellate 100% density) and Spotlight (freeze coordinates)"
          className="hidden sm:inline-flex rounded-full bg-white/8 hover:bg-white/15 px-2 py-1 text-[10px] font-medium text-zinc-300 cursor-pointer"
        >
          {searchMode === 'reflow' ? 'Reflow' : 'Spotlight'}
        </button>

        {/* Thread Sheet Expand/Collapse Toggle */}
        <button
          type="button"
          data-testid="toggle-omni-thread-btn"
          onClick={() => setThreadOpen(!threadOpen)}
          title={threadOpen ? 'Hide thread sheet' : 'Expand thread sheet'}
          className={`flex h-8 w-8 items-center justify-center rounded-full transition cursor-pointer ${
            threadOpen ? 'bg-amber-400/20 text-amber-300' : 'bg-white/8 text-zinc-300 hover:bg-white/15'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
        </button>

        {/* Voice Push-to-Talk Waveform Button */}
        <button
          type="button"
          onClick={toggleVoiceDemo}
          aria-label="Toggle voice control"
          className={`flex h-8 w-8 items-center justify-center rounded-full transition cursor-pointer ${
            voiceListening
              ? 'bg-rose-500 text-white animate-pulse'
              : 'bg-white/8 hover:bg-white/15 text-zinc-300'
          }`}
        >
          {voiceListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
        </button>

        {/* Submit */}
        <button
          type="submit"
          data-testid="omni-submit-btn"
          disabled={!draft.trim() || isExecuting}
          className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black transition cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
