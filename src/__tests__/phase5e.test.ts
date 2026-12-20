import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  assertLod3LiveSupplierAllowed,
  runLiveSupplierDiagnostics,
} from '../../electron/travel/liveSupplierBridge';
import {
  DIRECTOR_ACTS,
  DIRECTOR_DURATION_SEC,
  resolveActForTime,
  useDirectorStore,
} from '../demo/directorChoreographer';
import { useMessengerStore } from '../multiplayer/messengerSync';
import { useScoutBotStore } from '../services/scoutBotService';
import { useOasisStore } from '../store/oasisStore';

describe('Phase 5E: Live Supplier Boundaries, macOS Packaging Config & 120s Showcase Director Mode', () => {
  beforeEach(() => {
    useDirectorStore.getState().stopShowcase();
    useMessengerStore.getState().resetForTesting();
    useScoutBotStore.setState({ pipOpen: false, paused: false, recentFindings: [], findingsByItemId: {} });
    useOasisStore.getState().setViewMode('planning');
    useOasisStore.getState().clearDisruption();
  });

  it('strictly enforces LOD 0-2B zero live Duffel boundary and supports live vs deterministic sandbox diagnostics', async () => {
    expect(assertLod3LiveSupplierAllowed(0).allowed).toBe(false);
    expect(assertLod3LiveSupplierAllowed(1).allowed).toBe(false);
    expect(assertLod3LiveSupplierAllowed(2).allowed).toBe(false);
    expect(assertLod3LiveSupplierAllowed(3).allowed).toBe(true);
    expect(assertLod3LiveSupplierAllowed(4).allowed).toBe(true);

    // Without keys -> deterministic sandbox fallback (zero network fetch)
    const mockFetch = vi.fn();
    const sandboxDiag = await runLiveSupplierDiagnostics({
      getSecret: () => null,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(sandboxDiag.duffel.mode).toBe('sandbox_fallback');
    expect(sandboxDiag.googleMapsGrounding.mode).toBe('sandbox_fallback');
    expect(mockFetch).not.toHaveBeenCalled();

    // With encrypted Duffel + Maps keys -> live smoke check passes cleanly
    const okFetch = vi.fn(async () => ({ ok: true, status: 200 }));
    const liveDiag = await runLiveSupplierDiagnostics({
      getSecret: (k) => (k === 'DUFFEL_ACCESS_TOKEN' ? 'duffel_test_ok' : k === 'GOOGLE_MAPS_API_KEY' ? 'AIzaTest' : null),
      fetchImpl: okFetch as unknown as typeof fetch,
    });
    expect(liveDiag.duffel.mode).toBe('live_connected');
    expect(liveDiag.googleMapsGrounding.mode).toBe('live_connected');
    expect(okFetch).toHaveBeenCalledTimes(1);
  });

  it('progresses cleanly across all 6 Director Mode acts (0s -> 120s) and honors clean-chrome & human barge-in pause', async () => {
    expect(DIRECTOR_ACTS.length).toBe(6);
    expect(DIRECTOR_DURATION_SEC).toBe(120);
    expect(resolveActForTime(0).actNumber).toBe(1);
    expect(resolveActForTime(25).actNumber).toBe(2);
    expect(resolveActForTime(50).actNumber).toBe(3);
    expect(resolveActForTime(70).actNumber).toBe(4);
    expect(resolveActForTime(90).actNumber).toBe(5);
    expect(resolveActForTime(112).actNumber).toBe(6);

    const dir = useDirectorStore.getState();

    // Walk all 6 acts explicitly
    await dir.jumpToAct(1);
    expect(useMessengerStore.getState().drawerOpen).toBe(true);

    await dir.jumpToAct(2);
    expect(useOasisStore.getState().lastSearchHaulCount).toBeGreaterThanOrEqual(240);

    await dir.jumpToAct(3);
    expect(useScoutBotStore.getState().pipOpen).toBe(true);
    expect(useOasisStore.getState().compareOverlayOpen).toBe(true);

    await dir.jumpToAct(4);
    expect(useOasisStore.getState().tripDock.length).toBeGreaterThanOrEqual(1);

    await dir.jumpToAct(5);
    expect(useOasisStore.getState().viewMode).toBe('on_trip');
    expect(useOasisStore.getState().vectorMapMode).toBe(true);
    expect(useOasisStore.getState().activeDisruption?.kind).toBe('storm_charter');

    await dir.jumpToAct(6);
    expect(useOasisStore.getState().viewMode).toBe('advisor_pro');
    expect(useOasisStore.getState().advisorSubView).toBe('mission_control');
    expect(useOasisStore.getState().analyticsModalOpen).toBe(true);

    // Clean Chrome toggle (Cmd+Shift+H) & human barge-in pause (commandBus priority)
    useDirectorStore.getState().setPlaying(true);
    useDirectorStore.getState().toggleCleanChrome();
    expect(useDirectorStore.getState().cleanChromeHidden).toBe(true);

    useDirectorStore.getState().cancelOnHumanBargeIn();
    expect(useDirectorStore.getState().playing).toBe(false);
  });
});
