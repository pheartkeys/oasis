import * as Y from 'yjs';
import type { LodStage } from '../utils/lod';
import type { TripConstitution, TripDockSegment } from '../types/oasis';

export type ParticipantRole = 'Organizer' | 'Editor' | 'Viewer';

export interface RoomParticipant {
  userId: string;
  name: string;
  color: string;
  role: ParticipantRole;
  originAirport?: string;
}

export interface ItemVoteRecord {
  upvotes: string[]; // userIds
  vetoes: string[]; // userIds
}

export interface CardComment {
  id: string;
  itemId: string;
  userId: string;
  userName: string;
  userColor: string;
  text: string;
  reactions: Record<string, string[]>; // emoji -> userIds
  timestamp: number;
}

export interface CardPollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface CardPoll {
  id: string;
  itemId: string;
  question: string;
  options: CardPollOption[];
  createdBy: string;
  createdAt: number;
}

export interface PeerPresence {
  userId: string;
  name: string;
  color: string;
  role: ParticipantRole;
  cursor: { x: number; y: number }; // world coordinates
  viewportBounds: { minX: number; minY: number; maxX: number; maxY: number };
  currentLod: LodStage;
  focusedItemId: string | null;
  activeHoverItemId: string | null;
  isSimulated?: boolean;
  updatedAt: number;
}

export interface ExternalRoomProvider {
  connect: (roomCode: string, onUpdate: (u: Uint8Array) => void, onPresence: (p: PeerPresence) => void) => void;
  sendUpdate: (update: Uint8Array) => void;
  sendPresence: (presence: PeerPresence) => void;
  disconnect: () => void;
}

export interface RoomDurableSnapshot {
  roomCode: string;
  constitution: TripConstitution | null;
  sharedFilters: Record<string, unknown>;
  votes: Record<string, ItemVoteRecord>;
  comments: Record<string, CardComment[]>;
  polls: Record<string, CardPoll[]>;
  participants: Record<string, RoomParticipant>;
  dockSegments: TripDockSegment[];
}

export function canMutateRoom(role: ParticipantRole): { ok: boolean; reason?: string } {
  if (role === 'Viewer') {
    return { ok: false, reason: 'Viewer role is read-only' };
  }
  return { ok: true };
}

export function canCheckoutOrLockRoom(role: ParticipantRole): { ok: boolean; reason?: string } {
  if (role !== 'Organizer') {
    return { ok: false, reason: 'Only the room Organizer can lock or execute checkout' };
  }
  return { ok: true };
}

/**
 * Yjs CRDT Durable Room Sync & Throttled Ephemeral Presence Manager.
 * Supports zero-config multi-tab BroadcastChannel sync, optional Electron WS relay,
 * and pluggable ExternalRoomProvider backends.
 */
export class RoomSyncManager {
  public readonly doc: Y.Doc;
  public readonly roomCode: string;
  public readonly localUser: RoomParticipant;

  private readonly metaMap: Y.Map<unknown>;
  private readonly votesMap: Y.Map<ItemVoteRecord>;
  private readonly commentsMap: Y.Map<CardComment[]>;
  private readonly pollsMap: Y.Map<CardPoll[]>;
  private readonly membersMap: Y.Map<RoomParticipant>;
  private readonly dockMap: Y.Map<TripDockSegment>;

  private channel: BroadcastChannel | null = null;
  private ws: WebSocket | null = null;
  private externalProvider: ExternalRoomProvider | null = null;
  private peers = new Map<string, PeerPresence>();
  private stateListeners = new Set<(snap: RoomDurableSnapshot) => void>();
  private presenceListeners = new Set<(peers: PeerPresence[]) => void>();
  private lastPresenceSentAt = 0;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private snapshotPersister: ((snap: RoomDurableSnapshot) => void) | null = null;
  private persistDebounceMs = 300;

  constructor(
    roomCode: string,
    localUser: RoomParticipant,
    options?: {
      enableBroadcastChannel?: boolean;
      wsRelayUrl?: string;
      externalProvider?: ExternalRoomProvider;
    },
  ) {
    this.roomCode = roomCode;
    this.localUser = { ...localUser };
    this.doc = new Y.Doc();

    this.metaMap = this.doc.getMap('meta');
    this.votesMap = this.doc.getMap('votes');
    this.commentsMap = this.doc.getMap('comments');
    this.pollsMap = this.doc.getMap('polls');
    this.membersMap = this.doc.getMap('members');
    this.dockMap = this.doc.getMap('dock');

    this.membersMap.set(localUser.userId, { ...localUser });

    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin !== 'remote') {
        this.broadcastUpdate(update);
      }
      this.emitState();
    });

    if (options?.enableBroadcastChannel !== false && typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`oasis-room-${roomCode}`);
      this.channel.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as
          | { kind: 'yjs'; update: number[]; senderId: string }
          | { kind: 'presence'; presence: PeerPresence };
        if (!msg) return;
        if (msg.kind === 'yjs' && msg.senderId !== this.localUser.userId) {
          this.applyRemoteUpdate(new Uint8Array(msg.update));
        } else if (msg.kind === 'presence' && msg.presence.userId !== this.localUser.userId) {
          this.peers.set(msg.presence.userId, msg.presence);
          this.emitPresence();
        }
      };
    }

    if (options?.wsRelayUrl && typeof WebSocket !== 'undefined') {
      this.connectWebSocketRelay(options.wsRelayUrl);
    }

    if (options?.externalProvider) {
      this.externalProvider = options.externalProvider;
      this.externalProvider.connect(
        roomCode,
        (u) => this.applyRemoteUpdate(u),
        (p) => {
          if (p.userId !== this.localUser.userId) {
            this.peers.set(p.userId, p);
            this.emitPresence();
          }
        },
      );
    }
  }

  private connectWebSocketRelay(wsUrl: string): void {
    try {
      const socket = new WebSocket(`${wsUrl}?room=${encodeURIComponent(this.roomCode)}`);
      socket.binaryType = 'arraybuffer';
      socket.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          this.applyRemoteUpdate(new Uint8Array(ev.data));
        } else if (typeof ev.data === 'string') {
          try {
            const parsed = JSON.parse(ev.data) as { kind: 'presence'; presence: PeerPresence };
            if (parsed.kind === 'presence' && parsed.presence.userId !== this.localUser.userId) {
              this.peers.set(parsed.presence.userId, parsed.presence);
              this.emitPresence();
            }
          } catch {
            // ignore malformed frame
          }
        }
      };
      this.ws = socket;
    } catch {
      // Optional LAN relay unavailable
    }
  }

  private broadcastUpdate(update: Uint8Array): void {
    if (this.channel) {
      this.channel.postMessage({
        kind: 'yjs',
        senderId: this.localUser.userId,
        update: Array.from(update),
      });
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(update);
    }
    this.externalProvider?.sendUpdate(update);
  }

  public applyRemoteUpdate(update: Uint8Array): void {
    Y.applyUpdate(this.doc, update, 'remote');
  }

  public encodeStateAsUpdate(): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc);
  }

  public setLocalRole(role: ParticipantRole): void {
    this.localUser.role = role;
    this.membersMap.set(this.localUser.userId, { ...this.localUser });
  }

  public getLocalRole(): ParticipantRole {
    return this.localUser.role;
  }

  public setConstitution(constitution: TripConstitution): { ok: boolean; reason?: string } {
    const guard = canMutateRoom(this.localUser.role);
    if (!guard.ok) return guard;
    this.metaMap.set('constitution', constitution);
    return { ok: true };
  }

  public setSharedFilters(filters: Record<string, unknown>): { ok: boolean; reason?: string } {
    const guard = canMutateRoom(this.localUser.role);
    if (!guard.ok) return guard;
    this.metaMap.set('sharedFilters', filters);
    return { ok: true };
  }

  public castVote(
    itemId: string,
    voteType: 'upvote' | 'veto' | 'clear',
    actorUserId = this.localUser.userId,
    bypassRoleCheck = false,
  ): { ok: boolean; reason?: string } {
    if (!bypassRoleCheck) {
      const guard = canMutateRoom(this.localUser.role);
      if (!guard.ok) return guard;
    }

    const current = this.votesMap.get(itemId) ?? { upvotes: [], vetoes: [] };
    const upvotes = current.upvotes.filter((id) => id !== actorUserId);
    const vetoes = current.vetoes.filter((id) => id !== actorUserId);

    if (voteType === 'upvote') {
      if (!current.upvotes.includes(actorUserId)) upvotes.push(actorUserId);
    } else if (voteType === 'veto') {
      if (!current.vetoes.includes(actorUserId)) vetoes.push(actorUserId);
    }

    this.votesMap.set(itemId, { upvotes, vetoes });
    return { ok: true };
  }

  public addComment(
    itemId: string,
    text: string,
    actor?: { userId: string; name: string; color: string },
    bypassRoleCheck = false,
  ): { ok: boolean; reason?: string; comment?: CardComment } {
    if (!bypassRoleCheck) {
      const guard = canMutateRoom(this.localUser.role);
      if (!guard.ok) return guard;
    }
    const clean = text.trim();
    if (!clean) return { ok: false, reason: 'Empty comment' };

    const sender = actor ?? this.localUser;
    const comment: CardComment = {
      id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      itemId,
      userId: sender.userId,
      userName: sender.name,
      userColor: sender.color,
      text: clean,
      reactions: {},
      timestamp: Date.now(),
    };
    const prev = this.commentsMap.get(itemId) ?? [];
    this.commentsMap.set(itemId, [...prev, comment]);
    return { ok: true, comment };
  }

  public toggleCommentReaction(
    itemId: string,
    commentId: string,
    emoji: string,
    actorUserId = this.localUser.userId,
  ): { ok: boolean; reason?: string } {
    const guard = canMutateRoom(this.localUser.role);
    if (!guard.ok) return guard;
    const prev = this.commentsMap.get(itemId) ?? [];
    const next = prev.map((c) => {
      if (c.id !== commentId) return c;
      const list = c.reactions[emoji] ?? [];
      const updated = list.includes(actorUserId)
        ? list.filter((u) => u !== actorUserId)
        : [...list, actorUserId];
      return {
        ...c,
        reactions: { ...c.reactions, [emoji]: updated },
      };
    });
    this.commentsMap.set(itemId, next);
    return { ok: true };
  }

  public createPoll(
    itemId: string,
    question: string,
    optionLabels: string[],
    actorName = this.localUser.name,
    bypassRoleCheck = false,
  ): { ok: boolean; reason?: string; poll?: CardPoll } {
    if (!bypassRoleCheck) {
      const guard = canMutateRoom(this.localUser.role);
      if (!guard.ok) return guard;
    }
    const cleanOptions = optionLabels.map((l) => l.trim()).filter(Boolean);
    if (!question.trim() || cleanOptions.length < 2) {
      return { ok: false, reason: 'Poll requires a question and at least 2 options' };
    }
    const poll: CardPoll = {
      id: `poll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      itemId,
      question: question.trim(),
      options: cleanOptions.map((label, idx) => ({
        id: `opt-${idx + 1}`,
        label,
        voterIds: [],
      })),
      createdBy: actorName,
      createdAt: Date.now(),
    };
    const prev = this.pollsMap.get(itemId) ?? [];
    this.pollsMap.set(itemId, [...prev, poll]);
    return { ok: true, poll };
  }

  public votePoll(
    itemId: string,
    pollId: string,
    optionId: string,
    actorUserId = this.localUser.userId,
    bypassRoleCheck = false,
  ): { ok: boolean; reason?: string } {
    if (!bypassRoleCheck) {
      const guard = canMutateRoom(this.localUser.role);
      if (!guard.ok) return guard;
    }
    const prev = this.pollsMap.get(itemId) ?? [];
    const next = prev.map((poll) => {
      if (poll.id !== pollId) return poll;
      return {
        ...poll,
        options: poll.options.map((opt) => {
          const without = opt.voterIds.filter((id) => id !== actorUserId);
          return opt.id === optionId ? { ...opt, voterIds: [...without, actorUserId] } : { ...opt, voterIds: without };
        }),
      };
    });
    this.pollsMap.set(itemId, next);
    return { ok: true };
  }

  public upsertDockSegment(segment: TripDockSegment): { ok: boolean; reason?: string } {
    const guard = canMutateRoom(this.localUser.role);
    if (!guard.ok) return guard;
    this.dockMap.set(segment.segmentId, segment);
    return { ok: true };
  }

  public broadcastPresence(presence: PeerPresence, force = false): void {
    const now = Date.now();
    // 30Hz throttle (33ms) so presence streams smoothly without saturating channels
    if (!force && now - this.lastPresenceSentAt < 33) return;
    this.lastPresenceSentAt = now;

    if (this.channel) {
      this.channel.postMessage({ kind: 'presence', presence });
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ kind: 'presence', presence }));
    }
    this.externalProvider?.sendPresence(presence);
  }

  public setSimulatedPeer(peer: PeerPresence): void {
    this.peers.set(peer.userId, peer);
    this.membersMap.set(peer.userId, {
      userId: peer.userId,
      name: peer.name,
      color: peer.color,
      role: peer.role,
    });
    this.emitPresence();
  }

  public clearSimulatedPeers(): void {
    for (const [id, p] of this.peers.entries()) {
      if (p.isSimulated) {
        this.peers.delete(id);
      }
    }
    this.emitPresence();
  }

  public getPeers(): PeerPresence[] {
    return Array.from(this.peers.values());
  }

  public getSnapshot(): RoomDurableSnapshot {
    const votes: Record<string, ItemVoteRecord> = {};
    this.votesMap.forEach((v, k) => {
      votes[k] = v;
    });
    const comments: Record<string, CardComment[]> = {};
    this.commentsMap.forEach((v, k) => {
      comments[k] = v;
    });
    const polls: Record<string, CardPoll[]> = {};
    this.pollsMap.forEach((v, k) => {
      polls[k] = v;
    });
    const participants: Record<string, RoomParticipant> = {};
    this.membersMap.forEach((v, k) => {
      participants[k] = v;
    });
    const dockSegments: TripDockSegment[] = [];
    this.dockMap.forEach((v) => dockSegments.push(v));

    return {
      roomCode: this.roomCode,
      constitution: (this.metaMap.get('constitution') as TripConstitution | undefined) ?? null,
      sharedFilters: (this.metaMap.get('sharedFilters') as Record<string, unknown> | undefined) ?? {},
      votes,
      comments,
      polls,
      participants,
      dockSegments,
    };
  }

  public onStateChange(listener: (snap: RoomDurableSnapshot) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  public onPresenceChange(listener: (peers: PeerPresence[]) => void): () => void {
    this.presenceListeners.add(listener);
    return () => this.presenceListeners.delete(listener);
  }

  public attachSnapshotPersistence(
    persister: (snap: RoomDurableSnapshot) => void,
    debounceMs = 300,
  ): () => void {
    this.snapshotPersister = persister;
    this.persistDebounceMs = Math.max(50, debounceMs);
    return () => {
      if (this.persistTimer) {
        clearTimeout(this.persistTimer);
        this.persistTimer = null;
      }
      this.snapshotPersister = null;
    };
  }

  private scheduleDurableSnapshot(): void {
    if (!this.snapshotPersister) return;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      if (this.snapshotPersister) {
        this.snapshotPersister(this.getSnapshot());
      }
    }, this.persistDebounceMs);
  }

  private emitState(): void {
    const snap = this.getSnapshot();
    for (const l of this.stateListeners) l(snap);
    this.scheduleDurableSnapshot();
  }

  private emitPresence(): void {
    const list = this.getPeers();
    for (const l of this.presenceListeners) l(list);
  }

  public destroy(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.channel?.close();
    this.ws?.close();
    this.externalProvider?.disconnect();
    this.doc.destroy();
  }
}
