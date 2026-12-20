import { describe, expect, it, vi } from 'vitest';
import {
  AntiJumpReflowQueue,
  computeGroupConsensusWeight,
} from '../multiplayer/consensusLayout';
import {
  canCheckoutOrLockRoom,
  canMutateRoom,
  RoomSyncManager,
} from '../multiplayer/roomSync';

describe('Phase 3B — Yjs CRDT Two-Peer Convergence & Role Guards', () => {
  it('converges concurrent votes, comments, polls, and TripConstitution across two Yjs peers conflict-free', () => {
    const peerA = new RoomSyncManager(
      'ROOM-SYNC-TEST',
      { userId: 'u-sarah', name: 'Sarah', color: '#38bdf8', role: 'Organizer' },
      { enableBroadcastChannel: false },
    );
    const peerB = new RoomSyncManager(
      'ROOM-SYNC-TEST',
      { userId: 'u-marcus', name: 'Marcus', color: '#a78bfa', role: 'Editor' },
      { enableBroadcastChannel: false },
    );

    // Concurrent edits while partitioned
    peerA.setConstitution({ goals: ['Anniversary', 'Culinary'], pace: 35 });
    peerA.castVote('mvc-maui-ocean-club', 'upvote');
    peerA.addComment('mvc-maui-ocean-club', 'Love the 2BR Lock-Off layout!');

    peerB.castVote('hero-alaskan-glacier-cruise', 'upvote');
    peerB.createPoll('mvc-maui-ocean-club', 'Split stay?', ['Option B', 'Option C']);

    // Exchange Yjs binary updates bidirectionally
    const updateA = peerA.encodeStateAsUpdate();
    const updateB = peerB.encodeStateAsUpdate();
    peerA.applyRemoteUpdate(updateB);
    peerB.applyRemoteUpdate(updateA);

    const snapA = peerA.getSnapshot();
    const snapB = peerB.getSnapshot();

    expect(snapA.constitution).toEqual(snapB.constitution);
    expect(snapA.votes['mvc-maui-ocean-club']?.upvotes).toContain('u-sarah');
    expect(snapB.votes['mvc-maui-ocean-club']?.upvotes).toContain('u-sarah');
    expect(snapA.votes['hero-alaskan-glacier-cruise']?.upvotes).toContain('u-marcus');
    expect(snapB.comments['mvc-maui-ocean-club']).toHaveLength(1);
    expect(snapA.polls['mvc-maui-ocean-club']).toHaveLength(1);

    peerA.destroy();
    peerB.destroy();
  });

  it('enforces Viewer (read-only), Editor (mutate, no checkout), and Organizer (full) permission guards', () => {
    expect(canMutateRoom('Viewer').ok).toBe(false);
    expect(canMutateRoom('Editor').ok).toBe(true);
    expect(canMutateRoom('Organizer').ok).toBe(true);

    expect(canCheckoutOrLockRoom('Viewer').ok).toBe(false);
    expect(canCheckoutOrLockRoom('Editor').ok).toBe(false);
    expect(canCheckoutOrLockRoom('Organizer').ok).toBe(true);

    const viewer = new RoomSyncManager(
      'ROOM-GUARD',
      { userId: 'u-view', name: 'Guest', color: '#999', role: 'Viewer' },
      { enableBroadcastChannel: false },
    );
    expect(viewer.castVote('mvc-maui-ocean-club', 'upvote').ok).toBe(false);
    expect(viewer.addComment('mvc-maui-ocean-club', 'Trying to edit').ok).toBe(false);
    expect(viewer.getSnapshot().votes['mvc-maui-ocean-club']).toBeUndefined();
    viewer.destroy();
  });
});

describe('Phase 3B — Least-Misery Consensus & Anti-Jump Debounce Guard', () => {
  it('scores harmonious consensus [8, 8, 7] higher than polarizing [10, 10, 1] and demotes vetoes', () => {
    const harmonious = computeGroupConsensusWeight({
      memberScores: [8, 8, 7],
      goalMultiplier: 1.2,
      vetoes: 0,
    });
    const polarizing = computeGroupConsensusWeight({
      memberScores: [10, 10, 1],
      goalMultiplier: 1.2,
      vetoes: 0,
    });
    const vetoed = computeGroupConsensusWeight({
      memberScores: [8, 8, 7],
      goalMultiplier: 1.2,
      vetoes: 1,
    });

    expect(harmonious.score).toBeGreaterThan(polarizing.score);
    expect(vetoed.score).toBeLessThan(harmonious.score);
    expect(vetoed.explanation).toMatch(/Demoted by 1 veto/i);
  });

  it('debounces multiplayer reflows (1600ms) and pauses committing while hovering or inspecting LOD 3/4', () => {
    vi.useFakeTimers();
    const commitSpy = vi.fn();
    const queue = new AntiJumpReflowQueue<string>(commitSpy, 1600);

    // User is hovering a card when remote vote triggers reflow
    queue.setInteractionState(true, 'LOD 2A');
    queue.enqueue('layout-v2');
    vi.advanceTimersByTime(1700);
    // Must stay paused while hovering!
    expect(commitSpy).not.toHaveBeenCalled();
    expect(queue.hasPending()).toBe(true);

    // User enters LOD 3 (un-hovers grid but opens workbench) -> still paused!
    queue.setInteractionState(false, 'LOD 3');
    expect(commitSpy).not.toHaveBeenCalled();

    // User exits back to LOD 2B -> queued layout commits smoothly right away!
    queue.setInteractionState(false, 'LOD 2B');
    expect(commitSpy).toHaveBeenCalledTimes(1);
    expect(commitSpy).toHaveBeenCalledWith('layout-v2');

    queue.dispose();
    vi.useRealTimers();
  });
});
