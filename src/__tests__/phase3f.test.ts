import { describe, expect, it } from 'vitest';
import { refineSaliencePolicyAsync } from '../../electron/ai/policyRefiner';
import { OasisMcpServer } from '../../electron/mcp/oasisMcpServer';
import { createOasisMcpBridge } from '../core/mcpBridge';
import { createDefaultTripDna } from '../core/tripDna';
import { TRAVEL_CATALOG, TRAVEL_CATALOG_BY_ID } from '../data/catalog';
import { AttentionGovernor } from '../intelligence/attentionGovernor';
import {
  balanceChunkWithMmr,
  buildColumnarCatalog,
  evaluateRelationalCascade,
} from '../intelligence/columnarCatalog';
import {
  applyEmaImplicitSignal,
  applyUserWeightNudge,
  CapabilityBit,
  compileSaliencePolicy,
  EMA_CLAMP_LIMIT,
} from '../intelligence/salienceCompiler';
import { allocateCardWidgets } from '../intelligence/widgetKnapsack';
import type { ProactiveWatcherAlert } from '../services/proactiveWatchers';
import { useOasisStore } from '../store/oasisStore';
import type { TravelItem, TripConstitution } from '../types/oasis';

const BASE_CONSTITUTION: TripConstitution = {
  goals: ['Anniversary', 'Culinary'],
  pace: 45,
};

function generateSyntheticCatalog(count: number): TravelItem[] {
  const base = TRAVEL_CATALOG;
  const out = new Array<TravelItem>(count);
  for (let i = 0; i < count; i++) {
    const src = base[i % base.length];
    out[i] = {
      ...src,
      id: `synth-${i}`,
      price: Math.max(250, src.price + ((i % 9) - 4) * 110),
      effectiveCost: Math.max(200, src.effectiveCost + ((i % 7) - 3) * 85),
      traitPhysics: src.traitPhysics
        ? {
            ...src.traitPhysics,
            wifiMbps: i % 3 === 0 ? 220 : i % 3 === 1 ? 140 : 60,
            stepFreeClearanceIn: i % 4 === 0 ? 36 : i % 4 === 1 ? 34 : 28,
            petMaxLbs: i % 5 === 0 ? 25 : 0,
          }
        : undefined,
    };
  }
  return out;
}

describe('Phase 3F — Two-Speed Salience Compiler, Columnar SoA Cascade, MMR & Pixel Knapsack', () => {
  it('evaluates 5,000 items in columnar Float32Array + Uint32Array in < 25ms with exact bitwise Tier 1 pruning', () => {
    const synthetic = generateSyntheticCatalog(5000);
    const columnar = buildColumnarCatalog(synthetic);
    expect(columnar.count).toBe(5000);
    expect(columnar.price).toBeInstanceOf(Float32Array);
    expect(columnar.capabilityMask).toBeInstanceOf(Uint32Array);

    const dna = createDefaultTripDna(['Culinary'], 0.5);
    dna.activeTraits = ['accessibility_care_family', 'pets_cargo_gear', 'bleisure_corporate'];

    const policy = compileSaliencePolicy({
      tripDna: dna,
      constitution: BASE_CONSTITUTION,
      effectiveCostMode: true,
    });
    expect((policy.requiredBitmask & CapabilityBit.STEP_FREE) !== 0).toBe(true);
    expect((policy.requiredBitmask & CapabilityBit.CABIN_PET_OK) !== 0).toBe(true);
    expect((policy.requiredBitmask & CapabilityBit.FAST_WIFI) !== 0).toBe(true);

    // Measure best of 2 runs to eliminate cold V8 JIT / parallel Vitest GC pause noise
    const run1 = evaluateRelationalCascade(columnar, policy);
    const run2 = evaluateRelationalCascade(columnar, policy);
    const result = run1.durationMs <= run2.durationMs ? run1 : run2;
    expect(result.evaluations.length).toBe(5000);
    // Vectorized evaluation across 5,000 items must execute well within < 25ms
    expect(result.durationMs).toBeLessThan(25);
    expect(result.feasibleCount).toBeGreaterThan(0);
    expect(result.feasibleCount).toBeLessThan(5000);

    // Every feasible item must satisfy the exact requiredBitmask and minWifiMbps
    for (let i = 0; i < 5000; i++) {
      const ev = result.evaluations[i];
      const expectedBitOk =
        (columnar.capabilityMask[i] & policy.requiredBitmask) === policy.requiredBitmask &&
        columnar.wifiMbps[i] >= (policy.numericCeilings.minWifiMbps ?? 0);
      expect(ev.isFeasible).toBe(expectedBitOk);
      expect(ev.attributions.length).toBeGreaterThanOrEqual(1);
      expect(ev.attributions.length).toBeLessThanOrEqual(3);
    }
  });

  it('shifts rankings causally across dual-clock runways (330d scarcity vs 45d cliff vs <24h crisis) and hardEvent_x_connectionFragility', () => {
    const mvcVilla = TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'];
    const baseItem = TRAVEL_CATALOG_BY_ID['hero-alaskan-glacier-cruise'];

    // Create two controlled transport/stay items: one fragile (long indirect non-refundable) vs one direct refundable central
    const fragileLeg: TravelItem = {
      ...baseItem,
      id: 'test-fragile-leg',
      durationHours: 14,
      distanceToCenterMi: 9.5,
      basePriority: 2.2,
      specs: { ...baseItem.specs, directFlight: false },
      liveInventory: { ...baseItem.liveInventory, refundableAvailable: false },
    };
    const resilientLeg: TravelItem = {
      ...baseItem,
      id: 'test-resilient-leg',
      durationHours: 2.5,
      distanceToCenterMi: 0.6,
      basePriority: 2.0,
      specs: { ...baseItem.specs, directFlight: true },
      liveInventory: { ...baseItem.liveInventory, refundableAvailable: true },
    };

    const items = [mvcVilla, fragileLeg, resilientLeg];
    const columnar = buildColumnarCatalog(items);

    // 1. Long horizon (330d) with Abound overlay -> long_horizon_scarcity boosts scarcity anchors
    const dnaLong = createDefaultTripDna(['Anniversary'], 0.35);
    dnaLong.activeTraits = ['vacation_ownership'];
    dnaLong.partnerOverlays = [
      {
        overlayId: 'partner:mvc_abound',
        memberTier: 'Executive',
        useYearEnd: '2028-12-31',
        pointBuckets: { currentUseYear: 7500 },
        canvasScope: 'open_market_plus_member',
      },
    ];
    const longPolicy = compileSaliencePolicy({
      tripDna: dnaLong,
      constitution: BASE_CONSTITUTION,
      daysToDeparture: 330,
    });
    expect(longPolicy.runwayMode).toBe('long_horizon_scarcity');
    expect(longPolicy.runwayWeights.scarcityAnchorBoost).toBeGreaterThan(0.5);

    // 2. Mid horizon (45d) with expiring FIFO points -> mid_horizon_cliff boosts FIFO + weekend arbitrage
    const dnaMid = createDefaultTripDna(['Anniversary'], 0.45);
    dnaMid.activeTraits = ['vacation_ownership'];
    dnaMid.partnerOverlays = [
      {
        overlayId: 'partner:mvc_abound',
        memberTier: 'Executive',
        useYearEnd: '2027-06-30',
        pointBuckets: { holdingAccount: 1800, currentUseYear: 5000 },
        canvasScope: 'open_market_plus_member',
      },
    ];
    const midPolicy = compileSaliencePolicy({
      tripDna: dnaMid,
      constitution: BASE_CONSTITUTION,
      daysToDeparture: 45,
      nowMs: Date.parse('2027-02-01T12:00:00Z'),
    });
    expect(midPolicy.runwayMode).toBe('mid_horizon_cliff');
    expect(midPolicy.runwayWeights.cliffUrgencyBoost).toBeGreaterThan(0.5);
    expect(midPolicy.interactionWeights.expiringFifoPoints_x_weekendCashSpike).toBeGreaterThan(0.6);

    // 3. Imminent crisis triage (< 24h) + hard_anchor_crisis -> tapers probe near 0 & penalizes fragile legs
    const dnaCrisis = createDefaultTripDna(['Client Hosting'], 0.7);
    dnaCrisis.velocityMode = 'crisis_triage';
    dnaCrisis.activeTraits = ['hard_anchor_crisis'];
    const crisisPolicy = compileSaliencePolicy({
      tripDna: dnaCrisis,
      constitution: BASE_CONSTITUTION,
      daysToDeparture: 0.5,
    });
    expect(crisisPolicy.runwayMode).toBe('crisis_triage');
    expect(crisisPolicy.portfolioQuotas.opportunityProbeRatio).toBeLessThanOrEqual(0.05);
    expect(crisisPolicy.interactionWeights.hardEvent_x_connectionFragility).toBeLessThan(-0.8);

    const crisisEval = evaluateRelationalCascade(columnar, crisisPolicy);
    const fragileScore = crisisEval.evaluations.find((e) => e.id === 'test-fragile-leg')!.score;
    const resilientScore = crisisEval.evaluations.find((e) => e.id === 'test-resilient-leg')!.score;
    expect(resilientScore).toBeGreaterThan(fragileScore);
    expect(crisisEval.evaluations.find((e) => e.id === 'test-fragile-leg')!.isFeasible).toBe(false);
  });

  it('uses MMR portfolio balancing to prevent 5 near-identical clones from monopolizing a chunk and labels pareto_contrast', () => {
    const template = TRAVEL_CATALOG_BY_ID['hero-overwater-bungalow'];
    const contrastVilla = TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'];
    const contrastJet = TRAVEL_CATALOG.find((i) => i.vertical === 'private_jet')!;

    // 5 near-identical resort clones with slightly higher raw score + 2 orthogonal contrasts
    const items: TravelItem[] = [
      { ...template, id: 'clone-1', price: 2200, effectiveCost: 1900 },
      { ...template, id: 'clone-2', price: 2220, effectiveCost: 1910 },
      { ...template, id: 'clone-3', price: 2240, effectiveCost: 1920 },
      { ...template, id: 'clone-4', price: 2260, effectiveCost: 1930 },
      { ...template, id: 'clone-5', price: 2280, effectiveCost: 1940 },
      { ...contrastVilla, id: 'contrast-villa' },
      { ...contrastJet, id: 'probe-jet' },
    ];

    const columnar = buildColumnarCatalog(items);
    const candidates = [
      { index: 0, id: 'clone-1', score: 4.1 },
      { index: 1, id: 'clone-2', score: 4.05 },
      { index: 2, id: 'clone-3', score: 4.0 },
      { index: 3, id: 'clone-4', score: 3.95 },
      { index: 4, id: 'clone-5', score: 3.9 },
      { index: 5, id: 'contrast-villa', score: 3.55 },
      { index: 6, id: 'probe-jet', score: 3.2 },
    ];

    const balanced = balanceChunkWithMmr(columnar, candidates, {
      coreFitRatio: 0.65,
      paretoContrastRatio: 0.22,
      opportunityProbeRatio: 0.13,
    });

    // Top 5 slots MUST NOT be monopolized by the 5 identical clones
    const top5Ids = balanced.slice(0, 5).map((b) => b.id);
    const cloneCountInTop5 = top5Ids.filter((id) => id.startsWith('clone-')).length;
    expect(cloneCountInTop5).toBeLessThan(5);

    const contrastItem = balanced.find((b) => b.portfolioRole === 'pareto_contrast');
    expect(contrastItem).toBeDefined();
    expect(contrastItem!.id).not.toMatch(/^clone-/);
    expect(balanced.some((b) => b.portfolioRole === 'opportunity_probe')).toBe(true);
  });

  it('packs sub-card widgets strictly within usableHeightPx (zero overflow) and swaps widgets by context policy', () => {
    const mvcVilla = TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'];

    // Policy A: Bleisure corporate traveler
    const bleisureDna = createDefaultTripDna(['Client Hosting'], 0.65);
    bleisureDna.activeTraits = ['bleisure_corporate'];
    const bleisurePolicy = compileSaliencePolicy({
      tripDna: bleisureDna,
      constitution: { goals: ['Client Hosting'], pace: 65 },
    });

    // Policy B: MVC Abound member + accessibility care family
    const mvcDna = createDefaultTripDna(['Family Bonding'], 0.35);
    mvcDna.activeTraits = ['vacation_ownership', 'accessibility_care_family', 'group_mediation'];
    mvcDna.partnerOverlays = [
      {
        overlayId: 'partner:mvc_abound',
        memberTier: 'Chairmans_Club',
        useYearEnd: '2027-12-31',
        pointBuckets: { holdingAccount: 1200, currentUseYear: 15000 },
        canvasScope: 'open_market_plus_member',
      },
    ];
    const mvcPolicy = compileSaliencePolicy({
      tripDna: mvcDna,
      constitution: { goals: ['Family Bonding'], pace: 35 },
      participantCount: 4,
    });

    // Tight LOD 2B card box (360x295px -> usableHeightPx = 163px)
    const allocBleisure = allocateCardWidgets(360, 295, 'LOD 2B', mvcVilla, bleisurePolicy);
    const allocMvc = allocateCardWidgets(360, 295, 'LOD 2B', mvcVilla, mvcPolicy);

    expect(allocBleisure.usedHeightPx).toBeLessThanOrEqual(allocBleisure.usableHeightPx);
    expect(allocMvc.usedHeightPx).toBeLessThanOrEqual(allocMvc.usableHeightPx);

    // MVC policy must prioritize MvcSplitStayPill & DualValuationLedger / VillaBedroomEquityBadge
    expect(allocMvc.widgetIds.has('MvcSplitStayPill')).toBe(true);
    // Bleisure policy does not allocate MvcSplitStayPill (low salience) and packs TraitPhysicsRow / MiniNeighborhoodMap / AttributionSteeringBar
    expect(allocBleisure.widgetIds.has('MvcSplitStayPill')).toBe(false);
    expect(allocBleisure.widgetIds.has('TraitPhysicsRow')).toBe(true);
    expect(allocBleisure.widgetIds.has('AttributionSteeringBar')).toBe(true);
  });

  it('sanitizes private enclave inputs, enforces AttentionGovernor caps/cooldowns, and exposes MCP salience tools', async () => {
    const dna = createDefaultTripDna(['Anniversary'], 0.4);
    const rawPolicy = compileSaliencePolicy({
      tripDna: dna,
      constitution: BASE_CONSTITUTION,
      privateSubmissions: [
        {
          userId: 'user-secret-maya-42',
          maxPerNightUsd: 240,
          medicalOrClinicalNote: 'severe peanut anaphylaxis & knee surgery recovery',
        },
      ],
      vetoedItemIds: ['tok_oasis_secret_999', 'user-secret-maya-42', 'item-veto-1'],
      paymentTokens: ['tok_oasis_visa_4242'],
      advisorBackstageMargins: { secretMarkupPct: 18.5 },
    });

    const serialized = JSON.stringify(rawPolicy);
    expect(serialized.length).toBeLessThan(4096);
    expect(serialized).not.toContain('user-secret-maya-42');
    expect(serialized).not.toContain('peanut');
    expect(serialized).not.toContain('tok_oasis_');
    expect(serialized).not.toContain('secretMarkupPct');
    expect(rawPolicy.numericCeilings.maxPrice).toBe(1200); // anonymized 240 * 5
    expect(rawPolicy.numericCeilings.vetoedItemIds).toEqual(['item-veto-1']);

    // EMA tendencies clamp strictly within [-0.18, +0.18]
    let ema = applyEmaImplicitSignal({}, { dimension: 'wifiMbps', direction: 1, alpha: 0.5 });
    for (let k = 0; k < 10; k++) {
      ema = applyEmaImplicitSignal(ema, { dimension: 'wifiMbps', direction: 1, alpha: 0.5 });
    }
    expect(ema.wifiMbps).toBeLessThanOrEqual(EMA_CLAMP_LIMIT);
    expect(ema.wifiMbps).toBeGreaterThan(0.15);

    const nudged = applyUserWeightNudge({}, 'effectiveCost', 0.25);
    expect(nudged.effectiveCost).toBe(0.25);

    // Optional async policy refiner stays sanitized and falls back deterministically offline
    const refined = await refineSaliencePolicyAsync({ query: 'quiet work hotel', basePolicy: rawPolicy });
    expect(refined.refinedBy).toBe('deterministic_passthrough');

    // AttentionGovernor: Reflow Damper (10% threshold + hover/LOD3 freeze) & Ambient <= 2 cap + snooze
    const gov = new AttentionGovernor();
    const damped = gov.evaluateReflowDecision({
      prevWeightsById: { a: 2.0, b: 1.5 },
      nextWeightsById: { a: 2.1, b: 1.55 }, // 5% shift < 10%
      visibleItemIds: ['a', 'b'],
      state: { isHoveringCard: false, lodStage: 'LOD 2B', isUserInitiated: false },
    });
    expect(damped.shouldReflow).toBe(false);
    expect(damped.reason).toBe('below_10pct_threshold');

    const frozen = gov.evaluateReflowDecision({
      prevWeightsById: { a: 2.0 },
      nextWeightsById: { a: 3.5 }, // huge shift, but hovering
      visibleItemIds: ['a'],
      state: { isHoveringCard: true, lodStage: 'LOD 2B', isUserInitiated: false },
    });
    expect(frozen.shouldReflow).toBe(false);
    expect(frozen.reason).toBe('frozen_interaction');

    const alerts: ProactiveWatcherAlert[] = [
      { id: 'a1', kind: 'banking_cliff', severity: 'urgent', title: 'Banking Cliff', summary: 's', actionLabel: 'Act' },
      { id: 'a2', kind: 'holding_rescue', severity: 'urgent', title: 'Holding Rescue', summary: 's', actionLabel: 'Act' },
      { id: 'a3', kind: 'price_drop_recapture', severity: 'opportunity', title: 'Price Drop', summary: 's', actionLabel: 'Act' },
      { id: 'a4', kind: 'churn_61d', severity: 'info', title: '61d Churn', summary: 's', actionLabel: 'Act' },
    ];
    const gated = gov.gateAmbientAlerts(alerts, { nowMs: 1000 });
    expect(gated.length).toBeLessThanOrEqual(2);

    // Snooze top alert -> next alert surfaces, snoozed one suppressed during cooldown
    gov.snoozeAlert(gated[0].id, 60_000, 1000);
    const afterSnooze = gov.gateAmbientAlerts(alerts, { nowMs: 5000 });
    expect(afterSnooze.some((a) => a.id === gated[0].id)).toBe(false);
    expect(afterSnooze.length).toBeLessThanOrEqual(2);

    // MCP Salience tools on bridge & Electron MCP server
    const bridge = createOasisMcpBridge();
    const beforeW = bridge.get_salience_policy().policy.featureWeights.effectiveCost;
    const nudgeRes = bridge.nudge_salience_weight({ dimension: 'effectiveCost', delta: 0.2 });
    expect(nudgeRes.ok).toBe(true);
    expect(nudgeRes.policy!.featureWeights.effectiveCost).toBeGreaterThan(beforeW);

    const firstId = Object.keys(useOasisStore.getState().layout.rectsById)[0];
    const explain = bridge.explain_tile_salience({ itemId: firstId });
    expect(explain.ok).toBe(true);
    expect((explain.attributions?.length ?? 0)).toBeGreaterThanOrEqual(1);

    const server = new OasisMcpServer(async (name, args) => ({ name, args }));
    const listResp = await server.handleJsonRpc({ jsonrpc: '2.0', id: 9, method: 'tools/list' });
    const toolNames = (listResp?.result as { tools: Array<{ name: string }> }).tools.map((t) => t.name);
    expect(toolNames).toContain('get_salience_policy');
    expect(toolNames).toContain('nudge_salience_weight');
    expect(toolNames).toContain('explain_tile_salience');

    useOasisStore.getState().resetLearnedTendencies();
  });
});
