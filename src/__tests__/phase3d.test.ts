import { describe, expect, it, vi } from 'vitest';
import { createOasisMcpBridge } from '../core/mcpBridge';
import { RoomSyncManager, type PeerPresence } from '../multiplayer/roomSync';
import { useOasisStore } from '../store/oasisStore';
import { SpeculativeTranscriptStabilizer } from '../voice/reflexGrammar';
import { computeSpatialHuddleGains, DUCKED_GAIN, FULL_GAIN } from '../voice/voiceHuddle';

describe('Phase 3D — Progressive Threads/Polls CRDT Sync & Spatial Focus-Ducking', () => {
  it('syncs card-anchored comments, emoji reactions, and micro-poll votes across Yjs peers', () => {
    const a = new RoomSyncManager(
      'THREAD-ROOM',
      { userId: 'u1', name: 'You', color: '#f59e0b', role: 'Organizer' },
      { enableBroadcastChannel: false },
    );
    const b = new RoomSyncManager(
      'THREAD-ROOM',
      { userId: 'u2', name: 'Sarah', color: '#38bdf8', role: 'Editor' },
      { enableBroadcastChannel: false },
    );

    const cRes = a.addComment('mvc-maui-ocean-club', 'Option B saves 1,400 Club Points!');
    expect(cRes.ok).toBe(true);
    const pRes = a.createPoll('mvc-maui-ocean-club', 'Book Option B?', ['Yes', 'No']);
    expect(pRes.ok).toBe(true);

    b.applyRemoteUpdate(a.encodeStateAsUpdate());
    b.toggleCommentReaction('mvc-maui-ocean-club', cRes.comment!.id, '🔥');
    b.votePoll('mvc-maui-ocean-club', pRes.poll!.id, 'opt-1');

    a.applyRemoteUpdate(b.encodeStateAsUpdate());
    const snap = a.getSnapshot();
    expect(snap.comments['mvc-maui-ocean-club'][0].reactions['🔥']).toContain('u2');
    expect(snap.polls['mvc-maui-ocean-club'][0].options[0].voterIds).toContain('u2');

    a.destroy();
    b.destroy();
  });

  it('ducks outside huddle peers to 0.28 gain on LOD 3+ co-focus and restores 1.0 on zoom-out to LOD 2B', () => {
    const peers: PeerPresence[] = [
      {
        userId: 'peer-sarah',
        name: 'Sarah',
        color: '#38bdf8',
        role: 'Editor',
        cursor: { x: 100, y: 100 },
        viewportBounds: { minX: 0, minY: 0, maxX: 500, maxY: 500 },
        currentLod: 'LOD 3',
        focusedItemId: 'mvc-maui-ocean-club',
        activeHoverItemId: 'mvc-maui-ocean-club',
        updatedAt: Date.now(),
      },
      {
        userId: 'peer-marcus',
        name: 'Marcus',
        color: '#a78bfa',
        role: 'Editor',
        cursor: { x: 900, y: 200 },
        viewportBounds: { minX: 600, minY: 0, maxX: 1200, maxY: 500 },
        currentLod: 'LOD 1',
        focusedItemId: 'hero-alaskan-glacier-cruise',
        activeHoverItemId: null,
        updatedAt: Date.now(),
      },
    ];

    // Co-focusing same card at LOD 3 -> Sarah stays 1.0, Marcus ducks to 0.28!
    const coFocused = computeSpatialHuddleGains({
      localLodStage: 'LOD 3',
      localFocusedItemId: 'mvc-maui-ocean-club',
      peers,
    });
    expect(coFocused.duckingActive).toBe(true);
    expect(coFocused.gainsByUserId['peer-sarah']).toBe(FULL_GAIN);
    expect(coFocused.gainsByUserId['peer-marcus']).toBe(DUCKED_GAIN);

    // Zooming back out to LOD 2B -> restores room-wide 1.0 gain for everyone!
    const zoomedOut = computeSpatialHuddleGains({
      localLodStage: 'LOD 2B',
      localFocusedItemId: null,
      peers,
    });
    expect(zoomedOut.duckingActive).toBe(false);
    expect(zoomedOut.gainsByUserId['peer-sarah']).toBe(FULL_GAIN);
    expect(zoomedOut.gainsByUserId['peer-marcus']).toBe(FULL_GAIN);
  });
});

describe('Phase 3D — 250ms Speculative Transcript Stabilization & MCP Guide vs Drive Mode', () => {
  it('pre-warms silently on partial speech and commits exactly one reflow after 250ms stabilization', () => {
    vi.useFakeTimers();
    const prewarmSpy = vi.fn();
    const commitSpy = vi.fn();
    const stabilizer = new SpeculativeTranscriptStabilizer(prewarmSpy, commitSpy, 250);

    stabilizer.pushPartial('warm beach');
    vi.advanceTimersByTime(100);
    stabilizer.pushPartial('warm beach resort');
    vi.advanceTimersByTime(100);
    stabilizer.pushPartial('warm beach resort under $2,500');

    expect(prewarmSpy).toHaveBeenCalledTimes(3);
    expect(commitSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(260);
    expect(commitSpy).toHaveBeenCalledTimes(1);
    expect(commitSpy).toHaveBeenCalledWith('warm beach resort under $2,500');

    stabilizer.cancel();
    vi.useRealTimers();
  });

  it('respects Guide Mode (non-mutating callout) vs Drive Mode (direct focus) in zoom_to_stage MCP tool', () => {
    const bridge = createOasisMcpBridge();
    useOasisStore.getState().setFocusedItem(null);

    bridge.set_agent_execution_mode({ mode: 'guide' });
    const guideRes = bridge.zoom_to_stage({ itemId: 'mvc-maui-ocean-club', stage: 'LOD 3' });
    expect(guideRes.ok).toBe(true);
    expect(useOasisStore.getState().focusedItemId).toBeNull();
    expect(useOasisStore.getState().guideModeActive).toBe(true);

    bridge.set_agent_execution_mode({ mode: 'drive' });
    const driveRes = bridge.zoom_to_stage({ itemId: 'mvc-maui-ocean-club', stage: 'LOD 3' });
    expect(driveRes.ok).toBe(true);
    expect(useOasisStore.getState().focusedItemId).toBe('mvc-maui-ocean-club');
    expect(useOasisStore.getState().focusedLod).toBe(3);

    useOasisStore.getState().setFocusedItem(null);
    bridge.set_agent_execution_mode({ mode: 'guide' });
  });
});
