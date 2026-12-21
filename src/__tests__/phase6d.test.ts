import { beforeEach, describe, expect, it } from 'vitest';
import { TRAVEL_CATALOG } from '../data/catalog';
import { ALL_USER_ARCHETYPES } from '../types/archetypes';
import { getArchetypeProfile } from '../intelligence/archetypeRegistry';
import { delegateExecutionPlan, useModelGovernanceStore } from '../intelligence/modelGovernanceEngine';
import { allocateCardWidgets } from '../intelligence/widgetKnapsack';
import { analyticsService } from '../services/analyticsService';
import {
  evaluateCoordinatorRoster,
  evaluateVoCohortYield,
  exportSplitFolioCsv,
  summarizeOasisFleetOps,
  validatePartnerCartridgeSchema,
} from '../services/archetypeConsoleEngines';
import { useOasisStore } from '../store/oasisStore';
import {
  getLruCachedTripIds,
  prewarmTripLayoutCache,
  useWorkspaceStore,
} from '../store/workspaceStore';

describe('Phase 6D: 7-Archetype Consoles, Tailored Knapsack Modes & 3-Trip LRU Cache Eviction', () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetForTesting();
    useModelGovernanceStore.getState().clearTraces();
  });

  it('switches cleanly across all 7 standardized archetypes and adapts widgetKnapsack priorities with zero vertical overflow', () => {
    const mvcVilla = TRAVEL_CATALOG.find((i) => i.ring === 1) ?? TRAVEL_CATALOG[0];
    const policy = useOasisStore.getState().saliencePolicy;

    for (const archId of ALL_USER_ARCHETYPES) {
      useWorkspaceStore.getState().setActiveArchetype(archId);
      expect(useWorkspaceStore.getState().activeArchetype).toBe(archId);
      const profile = getArchetypeProfile(archId);
      expect(profile.id).toBe(archId);

      const alloc = allocateCardWidgets(420, 340, 'LOD 2B', mvcVilla, policy, {
        archetypeId: archId,
        hasActivePoll: true,
      });
      expect(alloc.usedHeightPx).toBeLessThanOrEqual(alloc.usableHeightPx);
      expect(alloc.widgets.length).toBeGreaterThan(0);
    }

    // VO Member strongly prioritizes MvcSplitStayPill on Ring 1 Villa
    const voAlloc = allocateCardWidgets(420, 340, 'LOD 2B', mvcVilla, policy, {
      archetypeId: 'vo_ts_vc_member',
    });
    expect(voAlloc.widgetIds.has('MvcSplitStayPill')).toBe(true);
  });

  it('computes accurate Travel Coordinator per-diem compliance, VO Company Member cohort cliffs, and Oasis Fleet Ops telemetry', async () => {
    // 1. Travel Coordinator Logistics Matrix (no agency commission clutter)
    const coord = evaluateCoordinatorRoster(undefined, 325);
    expect(coord.totalAttendees).toBe(12);
    expect(coord.compliantCount).toBe(10);
    expect(coord.exceptionCount).toBe(2);
    expect(coord.arrivalWaves.length).toBe(2);
    const csv = exportSplitFolioCsv(undefined, 325);
    expect(csv).toContain('Attendee,Department,Origin,RoomAssignment,NightlyRateUSD,PolicyStatus');
    expect(csv.toLowerCase()).not.toContain('commission');
    expect(csv).toContain('OVER_CAP_+$40');

    // 2. VO, TS, VC Company Member Enterprise Yield & Retention Console
    const voYield = evaluateVoCohortYield(undefined, 45);
    expect(voYield.totalMembersMonitored).toBeGreaterThan(2000);
    expect(voYield.totalExpiringPointsAtRisk).toBeGreaterThan(500_000);
    expect(voYield.urgentCliffCohorts.length).toBe(3);
    expect(voYield.total61DayChurnFillOpportunities).toBeGreaterThan(100);

    // 3. Oasis Company Member Platform & AI Fleet Ops Console
    await delegateExecutionPlan(
      {
        task: 'arbitrage_solve',
        targetSurface: 'omni_composer_inline',
        objective: 'max_constraint_accuracy',
        archetype: 'oasis_company_member',
        tripContext: { tripId: 'trip-ops' },
      },
      { topologyOverride: 'multi_model_dag', simulateNodeFailureId: 'node-2-score' },
    );

    const fleet = summarizeOasisFleetOps({
      analytics: analyticsService.getSummary(),
      traces: useModelGovernanceStore.getState().recentTraces,
    });
    expect(fleet.dagTracesCaptured).toBe(1);
    expect(fleet.fallbackRecoveries).toBe(1);
    expect(fleet.cartridgeValidation.valid).toBe(true);
    expect(validatePartnerCartridgeSchema('partner:mvc_abound').checksPassed).toBe(6);
  });

  it('enforces 3-Trip LRU cache capacity with clean eviction and lossless restoration on switch', () => {
    const store = useWorkspaceStore.getState();
    const initialTrips = store.getTripsForActiveUser();
    const t1 = initialTrips[0];
    const t2 = initialTrips[1];
    const t3 = store.createTrip({ title: 'Swiss Alps Ski', destination: 'Zermatt' });
    const t4 = store.createTrip({ title: 'Amalfi Sailing', destination: 'Positano' });

    // Prewarm & cycle through 4 trips -> LRU stays strictly capped at 3 entries
    prewarmTripLayoutCache(t1.tripId);
    prewarmTripLayoutCache(t2.tripId);
    prewarmTripLayoutCache(t3.tripId);
    prewarmTripLayoutCache(t4.tripId);

    const cachedIds = getLruCachedTripIds();
    expect(cachedIds.length).toBe(3);
    expect(cachedIds).not.toContain(t1.tripId); // Oldest evicted cleanly
    expect(cachedIds).toContain(t4.tripId);

    // Switching back to evicted t1 still restores cleanly and re-inserts into LRU
    const res = useWorkspaceStore.getState().switchTrip(t1.tripId);
    expect(res.switched).toBe(true);
    expect(useOasisStore.getState().roomId).toBe(t1.roomId);
    expect(getLruCachedTripIds()).toContain(t1.tripId);
    expect(getLruCachedTripIds().length).toBe(3);
  });
});
