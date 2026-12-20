import { useEffect, useMemo, useState } from 'react';
import { Bot, Headphones, Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import {
  computeSpatialHuddleGains,
  voiceHuddleManager,
} from '../voice/voiceHuddle';

/**
 * Compact Drop-In WebRTC Voice Huddle Bar with live Spatial Focus-Ducking indicator.
 */
export function VoiceHuddleBar() {
  const roomCode = useMultiplayerStore((s) => s.roomCode);
  const peers = useMultiplayerStore((s) => s.peers);
  const lodStage = useOasisStore((s) => s.lodStage);
  const focusedItemId = useOasisStore((s) => s.focusedItemId);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const [joined, setJoined] = useState(false);
  const [muted, setMuted] = useState(false);
  const [aiCopilot, setAiCopilot] = useState(false);

  const ducking = useMemo(
    () =>
      computeSpatialHuddleGains({
        localLodStage: lodStage,
        localFocusedItemId: focusedItemId,
        peers,
      }),
    [focusedItemId, lodStage, peers],
  );

  useEffect(() => {
    if (!joined) return;
    voiceHuddleManager.applySpatialGains(ducking.gainsByUserId);
  }, [ducking, joined]);

  const handleJoinToggle = () => {
    if (joined) {
      voiceHuddleManager.leave();
      setJoined(false);
      setAiCopilot(false);
      return;
    }
    voiceHuddleManager.join(roomCode);
    setJoined(true);
    pushNotification({
      title: `Joined Voice Huddle (${roomCode})`,
      body: 'Spatial focus-ducking armed: co-focusing a LOD 3+ card ducks outside peers to 0.28 gain.',
      channel: 'voice',
    });
  };

  if (!joined) {
    return (
      <button
        type="button"
        onClick={handleJoinToggle}
        title="Join Drop-In WebRTC Voice Huddle with Spatial Focus-Ducking"
        className="oasis-glass inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:text-white transition cursor-pointer"
      >
        <Headphones className="h-3.5 w-3.5 text-emerald-300" />
        <span className="hidden xl:inline">Huddle</span>
      </button>
    );
  }

  return (
    <div className="oasis-glass inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] border border-emerald-400/50">
      <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
      <span className="font-semibold text-emerald-200">Live</span>

      {ducking.duckingActive && (
        <span
          title="Spatial Focus-Ducking active: co-focused peers at 1.0 gain, outside peers ducked to 0.28"
          className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-1.5 py-0.5 font-mono-tabular text-[9.5px] text-amber-200 border border-amber-400/40"
        >
          <Volume2 className="h-2.5 w-2.5" /> Focus Duck 0.28×
        </span>
      )}

      <button
        type="button"
        aria-label={muted ? 'Unmute huddle mic' : 'Mute huddle mic'}
        onClick={() => {
          const next = !muted;
          setMuted(next);
          voiceHuddleManager.setMuted(next);
        }}
        className={`flex h-6 w-6 items-center justify-center rounded-full cursor-pointer ${
          muted ? 'bg-rose-500/30 text-rose-200' : 'bg-white/10 text-white hover:bg-white/20'
        }`}
      >
        {muted ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
      </button>

      <button
        type="button"
        title="Invite Oasis AI Copilot into Voice Huddle"
        onClick={() => {
          const next = !aiCopilot;
          setAiCopilot(next);
          voiceHuddleManager.setAiCopilot(next);
        }}
        className={`flex h-6 w-6 items-center justify-center rounded-full cursor-pointer ${
          aiCopilot ? 'bg-amber-400 text-black' : 'bg-white/10 text-zinc-300 hover:text-white'
        }`}
      >
        <Bot className="h-3 w-3" />
      </button>

      <button
        type="button"
        aria-label="Leave voice huddle"
        onClick={handleJoinToggle}
        className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-500/80 text-white hover:bg-rose-500 cursor-pointer"
      >
        <PhoneOff className="h-3 w-3" />
      </button>
    </div>
  );
}
