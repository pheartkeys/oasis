import React from 'react';
import { Crosshair, GripVertical, MessageSquare, Pin, Scale, ThumbsUp } from 'lucide-react';
import type { ChatSpatialAttachment } from '../multiplayer/messengerSync';
import {
  dropCardToTripDock,
  encodeCardDragPayload,
  OASIS_CARD_DRAG_MIME,
  pullCardFromChatToGrid,
} from '../services/cardChatBridge';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';

interface ChatCardTokenProps {
  attachment: ChatSpatialAttachment;
  channelId: string;
  onReplyToCard?: (itemId: string, title: string) => void;
}

/**
 * Interactive, draggable spatial card token embedded inside chat threads.
 * Dragging this token OUT of chat onto `SpatialCanvas` moves/spotlights it on the 4D grid;
 * dragging onto `TripDock` pins it directly as a segment.
 */
export function ChatCardToken({ attachment, channelId, onReplyToCard }: ChatCardTokenProps) {
  const toggleCompareTrayItem = useOasisStore((s) => s.toggleCompareTrayItem);
  const castVote = useMultiplayerStore((s) => s.castVote);
  const votes = useMultiplayerStore((s) => s.votesByItem[attachment.itemId]);

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    e.dataTransfer.setData(
      OASIS_CARD_DRAG_MIME,
      encodeCardDragPayload({
        itemId: attachment.itemId,
        source: 'thread',
        channelId,
        attachment,
      }),
    );
    e.dataTransfer.effectAllowed = 'copyMove';
  };

  return (
    <div
      draggable
      onDragStart={handleDragStart}
      data-testid={`chat-card-token-${attachment.itemId}`}
      title="Drag onto 4D Grid or Trip Dock — or use quick actions"
      className="group flex items-center justify-between gap-2 rounded-xl border border-white/14 bg-black/55 px-2.5 py-2 hover:border-amber-400/55 transition cursor-grab active:cursor-grabbing"
    >
      <div className="flex items-center gap-2 min-w-0">
        <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-500 group-hover:text-amber-300" />
        <div className="min-w-0">
          <div className="truncate text-[11px] font-semibold text-white">{attachment.title}</div>
          <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] text-zinc-400">
            <span>{attachment.location}</span>
            {attachment.effectiveCost > 0 && (
              <span className="font-mono-tabular text-amber-300">
                ${attachment.effectiveCost.toLocaleString()}
              </span>
            )}
            {attachment.badge && (
              <span className="rounded bg-white/10 px-1 text-[8.5px] text-emerald-300">
                {attachment.badge}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          title="Upvote card"
          onClick={() => castVote(attachment.itemId, 'upvote')}
          className="inline-flex items-center gap-0.5 rounded-md bg-white/10 hover:bg-emerald-500/30 px-1.5 py-0.5 text-[9.5px] text-zinc-200 cursor-pointer"
        >
          <ThumbsUp className="h-2.5 w-2.5" />
          {votes?.upvotes.length ? <span>{votes.upvotes.length}</span> : null}
        </button>
        <button
          type="button"
          title="Add to 2-3 Card Compare Matrix"
          onClick={() => toggleCompareTrayItem(attachment.itemId)}
          className="rounded-md bg-white/10 hover:bg-sky-500/30 p-1 text-zinc-200 cursor-pointer"
        >
          <Scale className="h-2.5 w-2.5" />
        </button>
        <button
          type="button"
          data-testid={`pull-to-grid-${attachment.itemId}`}
          title="Move / Locate card on 4D Grid"
          onClick={() => pullCardFromChatToGrid({ itemId: attachment.itemId, attachment })}
          className="rounded-md bg-white/10 hover:bg-amber-400 hover:text-black p-1 text-zinc-200 cursor-pointer"
        >
          <Crosshair className="h-2.5 w-2.5" />
        </button>
        {onReplyToCard && (
          <button
            type="button"
            title="Reply directly to card comment thread"
            onClick={() => onReplyToCard(attachment.itemId, attachment.title)}
            className="rounded-md bg-white/10 hover:bg-indigo-500/35 p-1 text-zinc-200 cursor-pointer"
          >
            <MessageSquare className="h-2.5 w-2.5" />
          </button>
        )}
        <button
          type="button"
          title="Pin directly to Trip Dock"
          onClick={() => dropCardToTripDock(attachment.itemId)}
          className="rounded-md bg-amber-400/20 hover:bg-amber-400 hover:text-black px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-200 cursor-pointer"
        >
          <Pin className="inline h-2.5 w-2.5 mr-0.5" />
          Pin
        </button>
      </div>
    </div>
  );
}
