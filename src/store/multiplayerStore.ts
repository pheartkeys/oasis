import { create } from 'zustand';
import {
  RoomSyncManager,
  type CardComment,
  type CardPoll,
  type ItemVoteRecord,
  type ParticipantRole,
  type PeerPresence,
  type RoomParticipant,
} from '../multiplayer/roomSync';
import type { TravelerOrigin } from '../services/convergenceAndEquity';
import type {
  PrivateConstraintSubmission,
  SplitAndRejoinBlock,
  SurpriseMaskRule,
} from '../services/groupMediator';
import { useOasisStore } from './oasisStore';

const LOCAL_USER: RoomParticipant = {
  userId: 'user-local',
  name: 'You',
  color: '#f59e0b',
  role: 'Organizer',
  originAirport: 'JFK',
};

let roomManagerSingleton: RoomSyncManager | null = null;
let simIntervalId: ReturnType<typeof setInterval> | null = null;

export function getRoomSyncManager(): RoomSyncManager {
  if (!roomManagerSingleton) {
    roomManagerSingleton = new RoomSyncManager('OASIS-2027', LOCAL_USER, {
      enableBroadcastChannel: typeof BroadcastChannel !== 'undefined',
    });
  }
  return roomManagerSingleton;
}

interface MultiplayerStoreState {
  roomCode: string;
  localUser: RoomParticipant;
  localRole: ParticipantRole;
  consensusViewMode: 'group' | 'my';
  followingPeerId: string | null;
  simulateCoPlanners: boolean;
  multiplayerDrawerOpen: boolean;
  mediatorOpen: boolean;
  privateSubmissions: PrivateConstraintSubmission[];
  surpriseMasks: SurpriseMaskRule[];
  travelerOrigins: TravelerOrigin[];
  splitBlocks: SplitAndRejoinBlock[];
  peers: PeerPresence[];
  participants: Record<string, RoomParticipant>;
  votesByItem: Record<string, ItemVoteRecord>;
  commentsByItem: Record<string, CardComment[]>;
  pollsByItem: Record<string, CardPoll[]>;
  /** Incremented on vote updates so treemap worker applies Anti-Jump 1600ms debounce */
  voteRevision: number;

  initRoomSync: () => () => void;
  setLocalRole: (role: ParticipantRole) => void;
  setConsensusViewMode: (mode: 'group' | 'my') => void;
  setFollowingPeerId: (peerId: string | null) => void;
  setMultiplayerDrawerOpen: (open: boolean) => void;
  setMediatorOpen: (open: boolean) => void;
  addPrivateSubmission: (sub: PrivateConstraintSubmission) => void;
  addSurpriseMask: (mask: SurpriseMaskRule) => void;
  setTravelerOrigins: (origins: TravelerOrigin[]) => void;
  addSplitBlock: (block: SplitAndRejoinBlock) => void;
  toggleSimulateCoPlanners: (force?: boolean) => void;
  castVote: (itemId: string, voteType: 'upvote' | 'veto' | 'clear') => { ok: boolean; reason?: string };
  addComment: (itemId: string, text: string) => { ok: boolean; reason?: string };
  toggleCommentReaction: (itemId: string, commentId: string, emoji: string) => { ok: boolean; reason?: string };
  createPoll: (itemId: string, question: string, options: string[]) => { ok: boolean; reason?: string };
  votePoll: (itemId: string, pollId: string, optionId: string) => { ok: boolean; reason?: string };
}

export const useMultiplayerStore = create<MultiplayerStoreState>((set, get) => ({
  roomCode: 'OASIS-2027',
  localUser: LOCAL_USER,
  localRole: 'Organizer',
  consensusViewMode: 'group',
  followingPeerId: null,
  simulateCoPlanners: false,
  multiplayerDrawerOpen: false,
  mediatorOpen: false,
  privateSubmissions: [],
  surpriseMasks: [],
  travelerOrigins: [
    { userId: 'user-local', name: 'You', originAirport: 'JFK' },
    { userId: 'peer-sarah', name: 'Sarah', originAirport: 'ORD' },
    { userId: 'peer-marcus', name: 'Marcus', originAirport: 'AUS' },
  ],
  splitBlocks: [],
  peers: [],
  participants: { [LOCAL_USER.userId]: LOCAL_USER },
  votesByItem: {},
  commentsByItem: {},
  pollsByItem: {},
  voteRevision: 0,

  initRoomSync: () => {
    const mgr = getRoomSyncManager();
    const unsubState = mgr.onStateChange((snap) => {
      set((prev) => ({
        votesByItem: snap.votes,
        commentsByItem: snap.comments,
        pollsByItem: snap.polls,
        participants: snap.participants,
        voteRevision: prev.voteRevision + 1,
      }));
    });
    const unsubPresence = mgr.onPresenceChange((peers) => {
      set({ peers });
    });

    // Seed initial showcase thread & micro-poll on Maui Ocean Club so progressive LOD 1->3 cards shine immediately
    const snap = mgr.getSnapshot();
    if (!snap.comments['mvc-maui-ocean-club']) {
      mgr.addComment(
        'mvc-maui-ocean-club',
        'Sun–Thu Club Points + Kapalua weekend bridge saves 1,400 pts!',
        { userId: 'peer-sarah', name: 'Sarah', color: '#38bdf8' },
        true,
      );
      mgr.addComment(
        'mvc-maui-ocean-club',
        '2BR Lock-Off fits grandparents + kids with zero hallway noise.',
        { userId: 'peer-marcus', name: 'Marcus', color: '#a78bfa' },
        true,
      );
      mgr.createPoll(
        'mvc-maui-ocean-club',
        'Book Option B Split-Stay?',
        ['Option B (Cash Bridge)', 'Option C (Ritz Bonvoy)', 'Pure 7-Nt Points'],
        'Sarah',
        true,
      );
      const seededPoll = mgr.getSnapshot().polls['mvc-maui-ocean-club']?.[0];
      if (seededPoll) {
        mgr.votePoll('mvc-maui-ocean-club', seededPoll.id, 'opt-1', 'peer-sarah', true);
        mgr.votePoll('mvc-maui-ocean-club', seededPoll.id, 'opt-1', 'peer-marcus', true);
      }
      mgr.castVote('mvc-maui-ocean-club', 'upvote', 'peer-sarah', true);
      mgr.castVote('hero-alaskan-glacier-cruise', 'upvote', 'peer-marcus', true);
    }

    const unsubPersist = mgr.attachSnapshotPersistence((durableSnap) => {
      if (typeof window === 'undefined') return;
      try {
        window.localStorage?.setItem(
          `oasis:yjs-room:${durableSnap.roomCode}`,
          JSON.stringify({
            votes: durableSnap.votes,
            comments: durableSnap.comments,
            polls: durableSnap.polls,
            updatedAt: Date.now(),
          }),
        );
      } catch {
        // Non-fatal in private browsing
      }
    }, 350);

    return () => {
      unsubState();
      unsubPresence();
      unsubPersist();
    };
  },

  setLocalRole: (role) => {
    const mgr = getRoomSyncManager();
    mgr.setLocalRole(role);
    set((s) => ({
      localRole: role,
      localUser: { ...s.localUser, role },
    }));
    useOasisStore.getState().pushNotification({
      title: `Room Role: ${role}`,
      body:
        role === 'Viewer'
          ? 'Read-only guard active: voting, editing & checkout disabled.'
          : role === 'Editor'
            ? 'Can vote, comment, and pin; checkout requires Organizer.'
            : 'Full Organizer privileges enabled.',
      channel: 'system',
    });
  },

  setConsensusViewMode: (consensusViewMode) => set({ consensusViewMode }),

  setFollowingPeerId: (followingPeerId) => set({ followingPeerId }),

  setMultiplayerDrawerOpen: (multiplayerDrawerOpen) => set({ multiplayerDrawerOpen }),
  setMediatorOpen: (mediatorOpen) => set({ mediatorOpen }),
  addPrivateSubmission: (sub) =>
    set((s) => ({ privateSubmissions: [...s.privateSubmissions, sub] })),
  addSurpriseMask: (mask) => set((s) => ({ surpriseMasks: [...s.surpriseMasks, mask] })),
  setTravelerOrigins: (travelerOrigins) => set({ travelerOrigins }),
  addSplitBlock: (block) => set((s) => ({ splitBlocks: [...s.splitBlocks, block] })),

  toggleSimulateCoPlanners: (force) => {
    const next = typeof force === 'boolean' ? force : !get().simulateCoPlanners;
    const mgr = getRoomSyncManager();

    if (simIntervalId) {
      clearInterval(simIntervalId);
      simIntervalId = null;
    }

    if (!next) {
      mgr.clearSimulatedPeers();
      set({ simulateCoPlanners: false, followingPeerId: null });
      return;
    }

    set({ simulateCoPlanners: true });
    let tick = 0;

    const pushSimPeers = () => {
      tick += 1;
      const oasis = useOasisStore.getState();
      const layout = oasis.layout;
      const maui = layout.rectsById['mvc-maui-ocean-club'] ?? layout.tiles[0]?.items[0];
      const alaska =
        layout.rectsById['hero-alaskan-glacier-cruise'] ??
        layout.tiles[Math.min(1, layout.tiles.length - 1)]?.items[0];

      const sarahBaseX = maui ? maui.x + maui.width * 0.5 : 800;
      const sarahBaseY = maui ? maui.y + maui.height * 0.5 : 520;
      const marcusBaseX = alaska ? alaska.x + alaska.width * 0.5 : 1900;
      const marcusBaseY = alaska ? alaska.y + alaska.height * 0.5 : 640;

      const sarahX = sarahBaseX + Math.cos(tick * 0.45) * 140;
      const sarahY = sarahBaseY + Math.sin(tick * 0.35) * 90;
      const marcusX = marcusBaseX + Math.sin(tick * 0.4) * 160;
      const marcusY = marcusBaseY + Math.cos(tick * 0.3) * 110;

      const sarahPeer: PeerPresence = {
        userId: 'peer-sarah',
        name: 'Sarah',
        color: '#38bdf8',
        role: 'Editor',
        cursor: { x: sarahX, y: sarahY },
        viewportBounds: {
          minX: sarahX - 520,
          minY: sarahY - 340,
          maxX: sarahX + 520,
          maxY: sarahY + 340,
        },
        currentLod: oasis.focusedItemId === maui?.id && oasis.focusedLod === 3 ? 'LOD 3' : 'LOD 2A',
        focusedItemId:
          oasis.focusedItemId && oasis.focusedLod && oasis.focusedLod >= 3
            ? oasis.focusedItemId
            : maui?.id ?? null,
        activeHoverItemId: maui?.id ?? null,
        isSimulated: true,
        updatedAt: Date.now(),
      };

      const marcusPeer: PeerPresence = {
        userId: 'peer-marcus',
        name: 'Marcus',
        color: '#a78bfa',
        role: 'Editor',
        cursor: { x: marcusX, y: marcusY },
        viewportBounds: {
          minX: marcusX - 600,
          minY: marcusY - 380,
          maxX: marcusX + 600,
          maxY: marcusY + 380,
        },
        currentLod: 'LOD 1',
        focusedItemId: alaska?.id ?? null,
        activeHoverItemId: alaska?.id ?? null,
        isSimulated: true,
        updatedAt: Date.now(),
      };

      mgr.setSimulatedPeer(sarahPeer);
      mgr.setSimulatedPeer(marcusPeer);

      // Follow presenter mode: smoothly glide local camera toward followed peer
      const followId = get().followingPeerId;
      if (followId) {
        const targetPeer = followId === sarahPeer.userId ? sarahPeer : followId === marcusPeer.userId ? marcusPeer : null;
        if (targetPeer) {
          const st = useOasisStore.getState();
          const scale = st.camera.scale;
          st.requestCameraGlide({
            x: st.viewport.width / 2 - targetPeer.cursor.x * scale,
            y: st.viewport.height / 2 - targetPeer.cursor.y * scale,
            scale,
            source: 'background',
            durationMs: 420,
          });
        }
      }
    };

    pushSimPeers();
    simIntervalId = setInterval(pushSimPeers, 650);
  },

  castVote: (itemId, voteType) => {
    const res = getRoomSyncManager().castVote(itemId, voteType);
    if (!res.ok) {
      useOasisStore.getState().pushNotification({
        title: 'Action Blocked',
        body: res.reason ?? 'Permission denied',
        channel: 'system',
      });
    }
    return res;
  },

  addComment: (itemId, text) => {
    const res = getRoomSyncManager().addComment(itemId, text);
    if (!res.ok && res.reason) {
      useOasisStore.getState().pushNotification({
        title: 'Comment Blocked',
        body: res.reason,
        channel: 'system',
      });
    }
    return res;
  },

  toggleCommentReaction: (itemId, commentId, emoji) =>
    getRoomSyncManager().toggleCommentReaction(itemId, commentId, emoji),

  createPoll: (itemId, question, options) =>
    getRoomSyncManager().createPoll(itemId, question, options),

  votePoll: (itemId, pollId, optionId) =>
    getRoomSyncManager().votePoll(itemId, pollId, optionId),
}));
