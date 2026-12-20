import { beforeEach, describe, expect, it } from 'vitest';
import { OasisSqliteStore } from '../../electron/db/sqliteStore';
import {
  ALL_USER_ARCHETYPES,
  type UserArchetypeId,
} from '../types/archetypes';
import {
  ARCHETYPE_REGISTRY,
  getArchetypeProfile,
  listAllArchetypes,
} from '../intelligence/archetypeRegistry';
import { useOasisStore } from '../store/oasisStore';
import {
  getLruCachedTripIds,
  useWorkspaceStore,
} from '../store/workspaceStore';
import {
  computeMonotonicStepTarget,
  evaluateMonotonicStepFrame,
  stageRank,
  type LodStage,
} from '../utils/lod';

describe('Phase 6A: Multi-User Multi-Trip Isolated Grids, 7 Standardized Archetypes & Monotonic LOD +/- Fix', () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetForTesting();
  });

  it('enforces strict per-trip grid isolation across multi-user & multi-trip CRUD and persists trip_workspaces in SQLite', () => {
    const wsStore = useWorkspaceStore.getState();
    const initialTrips = wsStore.getTripsForActiveUser();
    expect(initialTrips.length).toBe(2);
    const tripA = initialTrips[0];
    const tripB = initialTrips[1];
    expect(tripA.title).toContain('Maui');
    expect(tripB.title).toContain('Tokyo');
    expect(tripA.roomId).toBe(`oasis-trip-${tripA.tripId}`);
    expect(tripB.roomId).toBe(`oasis-trip-${tripB.tripId}`);

    // Mutate Trip A heavily (axes, camera, search, elimination, TripDock)
    const oasis = useOasisStore.getState();
    oasis.setAxes('price', 'avgTempF');
    oasis.setCamera({ x: -888, y: -444, scale: 1.42 });
    oasis.setSearchQuery('Maui beachfront villa');
    const firstItem = oasis.items[0];
    oasis.eliminateItem(firstItem.id);
    oasis.pinToTrip({
      itemId: oasis.items[1].id,
      title: oasis.items[1].title,
      vertical: oasis.items[1].vertical,
      location: oasis.items[1].location,
      region: oasis.items[1].region,
      imageUrl: oasis.items[1].imageUrl,
      tierName: 'Ocean View Villa',
      adults: 2,
      children: 0,
      checkIn: '2027-03-14',
      checkOut: '2027-03-21',
      refundable: true,
      price: oasis.items[1].price,
      effectiveCost: oasis.items[1].effectiveCost,
    });

    // Switch to Trip B -> ZERO bleed from Trip A!
    const switchToB = useWorkspaceStore.getState().switchTrip(tripB.tripId);
    expect(switchToB.switched).toBe(true);
    const oasisB = useOasisStore.getState();
    expect(oasisB.roomId).toBe(tripB.roomId);
    expect(oasisB.xAxis).toBe('effectiveCost');
    expect(oasisB.yAxis).toBe('durationHours');
    expect(oasisB.camera.x).toBe(-340);
    expect(oasisB.eliminationState.sessionEliminatedIds).not.toContain(firstItem.id);
    expect(oasisB.tripDock.length).toBe(0);

    // Switch back to Trip A -> LRU cache hit & full state preserved
    const switchBackA = useWorkspaceStore.getState().switchTrip(tripA.tripId);
    expect(switchBackA.switched).toBe(true);
    expect(switchBackA.cacheHit).toBe(true);
    expect(switchBackA.elapsedMs).toBeLessThan(100);
    const oasisA = useOasisStore.getState();
    expect(oasisA.camera.x).toBe(-888);
    expect(oasisA.yAxis).toBe('avgTempF');
    expect(oasisA.searchQuery).toBe('Maui beachfront villa');
    expect(oasisA.eliminationState.sessionEliminatedIds).toContain(firstItem.id);
    expect(oasisA.tripDock.length).toBe(1);

    // Duplicate + Rename + Delete + Undo
    const dup = useWorkspaceStore.getState().duplicateTrip(tripA.tripId);
    expect(dup).not.toBeNull();
    expect(dup!.title).toContain('(Copy)');
    expect(dup!.tripId).not.toBe(tripA.tripId);
    useWorkspaceStore.getState().updateTripMeta(dup!.tripId, { title: 'Maui Copy Renamed' });
    expect(useWorkspaceStore.getState().workspacesByTripId[dup!.tripId].title).toBe('Maui Copy Renamed');

    const delRes = useWorkspaceStore.getState().deleteTrip(dup!.tripId);
    expect(delRes.deleted).toBe(true);
    expect(delRes.fallbackTripId).toBe(tripA.tripId);
    expect(useWorkspaceStore.getState().deletedTripUndo?.workspace.tripId).toBe(dup!.tripId);

    const restored = useWorkspaceStore.getState().undoDeleteTrip();
    expect(restored?.tripId).toBe(dup!.tripId);
    expect(getLruCachedTripIds().length).toBeLessThanOrEqual(3);

    // Multi-user isolation: switch to Travel Agent Elena
    useWorkspaceStore.getState().switchUser('user-elena');
    expect(useWorkspaceStore.getState().activeArchetype).toBe('travel_agent');
    expect(useWorkspaceStore.getState().getTripsForActiveUser().every((t) => t.userId === 'user-elena')).toBe(true);

    // SQLite trip_workspaces CRUD persistence check
    const db = new OasisSqliteStore(':memory:');
    db.upsertTripWorkspace({
      tripId: tripA.tripId,
      userId: tripA.userId,
      title: tripA.title,
      destination: tripA.destination,
      dates: tripA.dates,
      roomId: tripA.roomId,
      snapshot: { xAxis: 'price', yAxis: 'avgTempF' },
      updatedAt: Date.now(),
    });
    expect(db.getTripWorkspace(tripA.tripId)?.title).toBe(tripA.title);
    expect(db.listTripWorkspaces(tripA.userId).length).toBe(1);
    db.deleteTripWorkspace(tripA.tripId);
    expect(db.getTripWorkspace(tripA.tripId)).toBeNull();
    db.close();
  });

  it('registers all 7 standardized UserArchetypeId profiles with valid permissions, axes, and knapsack boosts', () => {
    expect(ALL_USER_ARCHETYPES).toEqual([
      'solo_traveler',
      'solo_in_group',
      'travel_agent',
      'travel_coordinator',
      'vo_ts_vc_member',
      'vo_ts_vc_company_member',
      'oasis_company_member',
    ]);
    const list = listAllArchetypes();
    expect(list.length).toBe(7);

    for (const id of ALL_USER_ARCHETYPES as readonly UserArchetypeId[]) {
      const profile = getArchetypeProfile(id);
      expect(profile).toBe(ARCHETYPE_REGISTRY[id]);
      expect(profile.label.length).toBeGreaterThan(3);
      expect(profile.quickPrompts.length).toBeGreaterThanOrEqual(3);
      expect(Object.keys(profile.knapsackBoosts).length).toBeGreaterThanOrEqual(3);
    }

    // Spot-check key permission boundaries
    expect(getArchetypeProfile('solo_traveler').hudPolicy.minimalistChrome).toBe(true);
    expect(getArchetypeProfile('travel_agent').permissions.canViewAdvisorBackstage).toBe(true);
    expect(getArchetypeProfile('travel_coordinator').permissions.canViewAdvisorBackstage).toBe(false);
    expect(getArchetypeProfile('travel_coordinator').hudPolicy.showCoordinatorConsole).toBe(true);
    expect(getArchetypeProfile('vo_ts_vc_company_member').permissions.canViewVoEnterpriseYield).toBe(true);
    expect(getArchetypeProfile('oasis_company_member').permissions.canViewFleetOps).toBe(true);
  });

  it('guarantees strict frame-by-frame monotonicity on LOD + and - button steps with zero opposite-direction flash', () => {
    const startStates: Array<{ stage: LodStage; scale: number }> = [
      { stage: 'LOD 0', scale: 0.65 },
      { stage: 'LOD 1', scale: 1.05 },
      { stage: 'LOD 2A', scale: 1.55 },
      { stage: 'LOD 2B', scale: 1.98 },
    ];
    const maxGridScale = 2.05;

    // Test '+' button across every grid tier: never emits < startScale, never flashes < startRank, never inverts gpuDeltaScale < 1
    for (const st of startStates) {
      const plan = computeMonotonicStepTarget({
        direction: 1,
        startScale: st.scale,
        startStage: st.stage,
        maxGridScale,
        focusedItemId: null,
        focusedLod: null,
        compareOverlayOpen: false,
        compareTrayCount: 0,
      });

      if (plan.action === 'grid_glide') {
        expect(plan.targetScale).toBeGreaterThanOrEqual(st.scale);
        let prevScale = st.scale;
        let prevRank = stageRank(st.stage);
        for (let step = 0; step <= 20; step += 1) {
          const t = step / 20;
          const frame = evaluateMonotonicStepFrame({ plan, t, maxGridScale });
          expect(frame.scale).toBeGreaterThanOrEqual(st.scale);
          expect(frame.scale).toBeGreaterThanOrEqual(prevScale - 0.0001);
          expect(frame.lodRank).toBeGreaterThanOrEqual(stageRank(st.stage));
          expect(frame.lodRank).toBeGreaterThanOrEqual(prevRank);
          expect(frame.gpuDeltaScale).toBeGreaterThanOrEqual(1);
          if (t < 1) {
            expect(frame.committedScale).toBe(st.scale);
            expect(frame.shouldCommitScale).toBe(false);
          } else {
            expect(frame.committedScale).toBe(plan.targetScale);
            expect(frame.shouldCommitScale).toBe(true);
          }
          prevScale = frame.scale;
          prevRank = frame.lodRank;
        }
      }
    }

    // Test '-' button across every grid tier: never emits > startScale, never flashes > startRank, never inverts gpuDeltaScale > 1
    for (const st of startStates) {
      const plan = computeMonotonicStepTarget({
        direction: -1,
        startScale: st.scale,
        startStage: st.stage,
        maxGridScale,
        focusedItemId: null,
        focusedLod: null,
        compareOverlayOpen: false,
        compareTrayCount: 0,
      });

      expect(plan.action).toBe('grid_glide');
      expect(plan.targetScale).toBeLessThanOrEqual(st.scale);
      let prevScale = st.scale;
      let prevRank = stageRank(st.stage);
      for (let step = 0; step <= 20; step += 1) {
        const t = step / 20;
        const frame = evaluateMonotonicStepFrame({ plan, t, maxGridScale });
        expect(frame.scale).toBeLessThanOrEqual(st.scale);
        expect(frame.scale).toBeLessThanOrEqual(prevScale + 0.0001);
        expect(frame.lodRank).toBeLessThanOrEqual(stageRank(st.stage));
        expect(frame.lodRank).toBeLessThanOrEqual(prevRank);
        expect(frame.gpuDeltaScale).toBeLessThanOrEqual(1);
        if (t < 1) {
          expect(frame.committedScale).toBe(st.scale);
          expect(frame.shouldCommitScale).toBe(false);
        } else {
          expect(frame.committedScale).toBe(plan.targetScale);
          expect(frame.shouldCommitScale).toBe(true);
        }
        prevScale = frame.scale;
        prevRank = frame.lodRank;
      }
    }
  });
});
