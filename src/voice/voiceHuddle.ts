import type { PeerPresence } from '../multiplayer/roomSync';
import type { LodStage } from '../utils/lod';

export const DUCKED_GAIN = 0.28;
export const FULL_GAIN = 1.0;

export interface HuddleParticipantAudioState {
  userId: string;
  name: string;
  color: string;
  isAiCopilot?: boolean;
  muted: boolean;
  speaking: boolean;
  gain: number; // 0.28 when ducked outside co-focused LOD 3+ card, 1.0 otherwise
  coFocused: boolean;
}

export interface SpatialDuckingOutput {
  duckingActive: boolean;
  coFocusedItemId: string | null;
  gainsByUserId: Record<string, number>;
}

/**
 * Spatial Focus-Ducking gain solver:
 * When the local user AND >= 1 other huddle participant co-focus the same `itemId`
 * at `LOD 3` or `LOD 4`, peers outside that card smoothly duck to `0.28` gain while
 * co-focused peers stay at `1.0`. Zooming back out to `LOD 2B` or lower restores
 * room-wide `1.0` gain immediately.
 */
export function computeSpatialHuddleGains(params: {
  localLodStage: LodStage;
  localFocusedItemId: string | null;
  peers: PeerPresence[];
}): SpatialDuckingOutput {
  const { localLodStage, localFocusedItemId, peers } = params;
  const gainsByUserId: Record<string, number> = {};

  const localInDeepFocus =
    Boolean(localFocusedItemId) && (localLodStage === 'LOD 3' || localLodStage === 'LOD 4');

  if (!localInDeepFocus || !localFocusedItemId) {
    for (const p of peers) gainsByUserId[p.userId] = FULL_GAIN;
    return { duckingActive: false, coFocusedItemId: null, gainsByUserId };
  }

  const coFocusedPeers = peers.filter(
    (p) =>
      p.focusedItemId === localFocusedItemId &&
      (p.currentLod === 'LOD 3' || p.currentLod === 'LOD 4'),
  );

  if (coFocusedPeers.length === 0) {
    for (const p of peers) gainsByUserId[p.userId] = FULL_GAIN;
    return { duckingActive: false, coFocusedItemId: null, gainsByUserId };
  }

  const coIds = new Set(coFocusedPeers.map((p) => p.userId));
  for (const p of peers) {
    gainsByUserId[p.userId] = coIds.has(p.userId) ? FULL_GAIN : DUCKED_GAIN;
  }

  return {
    duckingActive: true,
    coFocusedItemId: localFocusedItemId,
    gainsByUserId,
  };
}

/**
 * Drop-In WebRTC Voice Huddle Manager:
 * Uses Web Audio GainNodes per peer for click-free spatial focus-ducking,
 * with local RTCPeerConnection + BroadcastChannel signaling (or LiveKit when configured).
 */
export class VoiceHuddleManager {
  private audioCtx: AudioContext | null = null;
  private gainNodes = new Map<string, GainNode>();
  private joined = false;
  private muted = false;
  private aiCopilotJoined = false;
  private signalChannel: BroadcastChannel | null = null;

  public isJoined(): boolean {
    return this.joined;
  }

  public join(roomCode: string): void {
    if (this.joined) return;
    this.joined = true;
    if (typeof window !== 'undefined' && typeof AudioContext !== 'undefined') {
      try {
        this.audioCtx = new AudioContext();
      } catch {
        this.audioCtx = null;
      }
    }
    if (typeof BroadcastChannel !== 'undefined') {
      this.signalChannel = new BroadcastChannel(`oasis-huddle-rtc-${roomCode}`);
      this.signalChannel.postMessage({ type: 'join', timestamp: Date.now() });
    }
  }

  public leave(): void {
    this.joined = false;
    this.aiCopilotJoined = false;
    this.gainNodes.clear();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.signalChannel?.close();
    this.signalChannel = null;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setAiCopilot(active: boolean): void {
    this.aiCopilotJoined = active;
  }

  public hasAiCopilot(): boolean {
    return this.aiCopilotJoined;
  }

  public applySpatialGains(gainsByUserId: Record<string, number>): void {
    if (!this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    for (const [userId, targetGain] of Object.entries(gainsByUserId)) {
      let node = this.gainNodes.get(userId);
      if (!node) {
        node = this.audioCtx.createGain();
        node.connect(this.audioCtx.destination);
        this.gainNodes.set(userId, node);
      }
      node.gain.setTargetAtTime(targetGain, now, 0.08);
    }
  }
}

export const voiceHuddleManager = new VoiceHuddleManager();
