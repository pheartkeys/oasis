import { useState } from 'react';
import { BarChart3, MessageCircle, Plus, Send } from 'lucide-react';
import type { CardComment, CardPoll } from '../multiplayer/roomSync';
import { postCardCommentBridged } from '../services/cardChatBridge';
import { useMultiplayerStore } from '../store/multiplayerStore';
import type { LodStage } from '../utils/lod';

const EMPTY_COMMENTS: CardComment[] = [];
const EMPTY_POLLS: CardPoll[] = [];

interface CardThreadPanelProps {
  itemId: string;
  stage: LodStage;
}

const REACTION_EMOJIS = ['🔥', '❤️', '👍'];

/**
 * LOD-Progressive Card-Anchored Threads & Micro-Polls:
 * - LOD 1: Compact unread thread / poll pill
 * - LOD 2A: 1-line top comment snippet or active poll leading choice pill
 * - LOD 2B: Interactive inline 1-tap Micro-Poll voting bar + latest 2 comments
 * - LOD 3: Full scrollable discussion thread, emoji reactions, comment & poll composer
 */
export function CardThreadPanel({ itemId, stage }: CardThreadPanelProps) {
  const comments = useMultiplayerStore((s) => s.commentsByItem[itemId] ?? EMPTY_COMMENTS);
  const polls = useMultiplayerStore((s) => s.pollsByItem[itemId] ?? EMPTY_POLLS);
  const localUser = useMultiplayerStore((s) => s.localUser);
  const toggleCommentReaction = useMultiplayerStore((s) => s.toggleCommentReaction);
  const createPoll = useMultiplayerStore((s) => s.createPoll);
  const votePoll = useMultiplayerStore((s) => s.votePoll);

  const [draftComment, setDraftComment] = useState('');
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptA, setPollOptA] = useState('Oceanfront Villa');
  const [pollOptB, setPollOptB] = useState('Garden View + Cash Savings');

  if (stage === 'LOD 0') return null;

  const activePoll = polls[polls.length - 1] ?? null;

  // LOD 1: Compact unread thread/poll pill
  if (stage === 'LOD 1') {
    if (comments.length === 0 && polls.length === 0) return null;
    return (
      <div className="flex items-center gap-1.5 text-[10px] text-zinc-200">
        {comments.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 border border-white/15">
            <MessageCircle className="h-2.5 w-2.5 text-sky-300" />
            <span className="font-mono-tabular">{comments.length}</span>
          </span>
        )}
        {polls.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-amber-200 border border-amber-400/35">
            <BarChart3 className="h-2.5 w-2.5" /> Poll
          </span>
        )}
      </div>
    );
  }

  // LOD 2A: 1-line top comment snippet or active poll leading choice
  if (stage === 'LOD 2A') {
    if (!activePoll && comments.length === 0) return null;
    const leader = activePoll
      ? [...activePoll.options].sort((a, b) => b.voterIds.length - a.voterIds.length)[0]
      : null;
    const latest = comments[comments.length - 1];
    return (
      <div className="rounded-lg bg-black/55 border border-white/10 px-2 py-1 text-[10px] text-zinc-200 truncate">
        {leader ? (
          <span>
            <strong className="text-amber-300">Poll:</strong> {activePoll?.question} →{' '}
            <span className="text-emerald-300">{leader.label}</span> ({leader.voterIds.length})
          </span>
        ) : latest ? (
          <span>
            <strong style={{ color: latest.userColor }}>{latest.userName}:</strong> {latest.text}
          </span>
        ) : null}
      </div>
    );
  }

  // LOD 2B: Interactive inline 1-tap Micro-Poll voting bar + latest 2 comments
  if (stage === 'LOD 2B') {
    if (!activePoll && comments.length === 0) return null;
    const totalVotes = activePoll
      ? activePoll.options.reduce((s, o) => s + o.voterIds.length, 0)
      : 0;
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="rounded-lg bg-black/65 border border-white/12 p-2 space-y-1.5 text-[10px]"
      >
        {activePoll && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-amber-200 font-semibold">
              <span className="truncate">{activePoll.question}</span>
              <span className="font-mono-tabular text-[9.5px] text-zinc-400">
                {totalVotes} vote{totalVotes === 1 ? '' : 's'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {activePoll.options.map((opt) => {
                const voted = opt.voterIds.includes(localUser.userId);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => votePoll(itemId, activePoll.id, opt.id)}
                    className={`rounded-md px-2 py-0.5 text-[9.5px] border transition cursor-pointer ${
                      voted
                        ? 'bg-amber-400 text-black border-amber-300 font-semibold'
                        : 'bg-white/10 text-zinc-200 border-white/15 hover:border-amber-400/60'
                    }`}
                  >
                    {opt.label} ({opt.voterIds.length})
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {comments.slice(-2).map((c) => (
          <div key={c.id} className="truncate text-[10px] text-zinc-300">
            <strong style={{ color: c.userColor }}>{c.userName}:</strong> {c.text}
          </div>
        ))}
      </div>
    );
  }

  // LOD 3: Full scrollable discussion thread, emoji reactions, comment & poll composer
  return (
    <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 font-semibold text-white">
          <MessageCircle className="h-3.5 w-3.5 text-sky-300" />
          Card Thread &amp; Micro-Polls ({comments.length})
        </span>
        <button
          type="button"
          onClick={() => setPollOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/18 px-2 py-1 text-[10.5px] text-amber-200 cursor-pointer"
        >
          <Plus className="h-3 w-3" /> New Poll
        </button>
      </div>

      {/* Micro-Poll Composer */}
      {pollOpen && (
        <div className="rounded-lg bg-black/50 border border-amber-400/35 p-2.5 space-y-2">
          <input
            type="text"
            value={pollQuestion}
            onChange={(e) => setPollQuestion(e.target.value)}
            placeholder="Poll question (e.g., Oceanfront vs. Garden View?)"
            className="w-full rounded bg-white/10 px-2.5 py-1 text-[11px] text-white placeholder:text-zinc-500"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              value={pollOptA}
              onChange={(e) => setPollOptA(e.target.value)}
              className="rounded bg-white/10 px-2 py-1 text-[11px] text-white"
            />
            <input
              type="text"
              value={pollOptB}
              onChange={(e) => setPollOptB(e.target.value)}
              className="rounded bg-white/10 px-2 py-1 text-[11px] text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              const res = createPoll(itemId, pollQuestion || 'Preferred Option?', [pollOptA, pollOptB]);
              if (res.ok) {
                setPollQuestion('');
                setPollOpen(false);
              }
            }}
            className="oasis-amber-btn w-full rounded-lg py-1 text-[11px] cursor-pointer"
          >
            Launch Micro-Poll
          </button>
        </div>
      )}

      {/* Active Polls */}
      {polls.map((poll) => {
        const total = Math.max(
          1,
          poll.options.reduce((s, o) => s + o.voterIds.length, 0),
        );
        return (
          <div key={poll.id} className="rounded-lg bg-black/45 border border-white/10 p-2.5 space-y-1.5">
            <div className="font-semibold text-amber-200 text-[11px]">{poll.question}</div>
            {poll.options.map((opt) => {
              const pct = Math.round((opt.voterIds.length / total) * 100);
              const voted = opt.voterIds.includes(localUser.userId);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => votePoll(itemId, poll.id, opt.id)}
                  className={`relative w-full overflow-hidden rounded-md border px-2.5 py-1.5 text-left text-[11px] cursor-pointer ${
                    voted ? 'border-amber-400 text-white' : 'border-white/10 text-zinc-200'
                  }`}
                >
                  <div
                    style={{ width: `${pct}%` }}
                    className="pointer-events-none absolute inset-y-0 left-0 bg-amber-400/20"
                  />
                  <div className="relative flex justify-between">
                    <span>{opt.label}</span>
                    <span className="font-mono-tabular text-[10px] text-amber-300">
                      {opt.voterIds.length} ({pct}%)
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        );
      })}

      {/* Scrollable Comments + Emoji Reactions */}
      <div className="oasis-scroll max-h-36 overflow-y-auto space-y-2">
        {comments.length === 0 ? (
          <div className="text-[11px] text-zinc-500">No comments on this tile yet.</div>
        ) : (
          comments.map((c) => (
            <div key={c.id} className="rounded-lg bg-black/40 border border-white/10 p-2 space-y-1">
              <div className="flex items-center justify-between text-[10.5px]">
                <strong style={{ color: c.userColor }}>{c.userName}</strong>
                <div className="flex items-center gap-1">
                  {REACTION_EMOJIS.map((emoji) => {
                    const count = c.reactions[emoji]?.length ?? 0;
                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => toggleCommentReaction(itemId, c.id, emoji)}
                        className={`rounded px-1 py-0.5 text-[10px] cursor-pointer ${
                          count > 0 ? 'bg-amber-400/20 text-amber-200' : 'bg-white/5 text-zinc-400 hover:bg-white/15'
                        }`}
                      >
                        {emoji}
                        {count > 0 ? ` ${count}` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
              <p className="text-[11px] text-zinc-200">{c.text}</p>
            </div>
          ))
        )}
      </div>

      {/* Add Comment Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!draftComment.trim()) return;
          const res = postCardCommentBridged({
            itemId,
            text: draftComment,
            authorKind: 'human',
          });
          if (res.ok) setDraftComment('');
        }}
        className="flex items-center gap-1.5"
      >
        <input
          type="text"
          value={draftComment}
          onChange={(e) => setDraftComment(e.target.value)}
          placeholder="Add comment to this card..."
          className="flex-1 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-[11px] text-white placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Send card comment"
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400 text-black hover:bg-amber-300 cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
