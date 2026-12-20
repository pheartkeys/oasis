import { describe, expect, it, beforeEach, vi } from 'vitest';
import { resolveLocationAnchor } from '../../electron/search/agyBatchSearch';
import { buildSpatialTreemapLayout } from '../core/treemapLayout';
import { TRAVEL_CATALOG } from '../data/catalog';
import {
  appendOuterEdgeStripWithoutShiftingVisible,
  detectHorizonPrefetchDirection,
} from '../hooks/useHorizonPrefetch';
import {
  dismissOptionBare,
  teachEliminationReason,
  undoEliminationRecord,
  type EliminationEngineState,
} from '../intelligence/eliminationEngine';
import { createZeroDimensionRecord } from '../intelligence/salienceCompiler';
import { analyticsService } from '../services/analyticsService';
import {
  executeLocationFirstBatchSearch,
  runDirectionalHorizonPrefetch,
} from '../services/batchSearchOrchestrator';
import {
  animateFlipReflow,
  cancelActiveFlipAnimations,
  getActiveFlipAnimationCount,
} from '../utils/flipAnimator';
import { runViewTransition } from '../utils/viewTransitions';

describe('Phase 5B: Location-First 3x3 Halo Search, Horizon Prefetch, Scoped Elimination & FLIP/ViewTransitions', () => {
  beforeEach(() => {
    analyticsService.clearForTesting();
    cancelActiveFlipAnimations();
  });

  it('resolves location anchor in <25ms and runs 2-wave multi-ring batch fan-out returning 240-320 items in a 3x3 halo', async () => {
    const anchor = resolveLocationAnchor('Lisbon warm boutique trip');
    expect(anchor.cityName).toBe('Lisbon');
    expect(anchor.resolvedInMs).toBeLessThan(25);

    let wave1Seen = false;
    const res = await executeLocationFirstBatchSearch({
      query: 'Lisbon warm boutique trip',
      cachedCatalog: TRAVEL_CATALOG,
      targetTotal: 294,
      onWave1Ready: (items, anc, ms) => {
        wave1Seen = items.length > 0 && anc.cityName === 'Lisbon' && ms < 80;
      },
    });

    expect(wave1Seen).toBe(true);
    expect(res.chunkGrid).toBe('3x3');
    expect(res.totalItems).toBeGreaterThanOrEqual(240);
    expect(res.totalItems).toBeLessThanOrEqual(320);
    expect(res.centerChunkCount).toBeGreaterThanOrEqual(48);
    expect(res.haloRingCount).toBeGreaterThanOrEqual(192);

    // Must cover all 3 Inventory Rings (Ring 1 MVC, Ring 2 Bonvoy, Ring 3 Open Market) & zero undefined strings
    const rings = new Set(res.wave2Items.map((i) => i.ring));
    expect(rings.has(1)).toBe(true);
    expect(rings.has(2)).toBe(true);
    expect(rings.has(3)).toBe(true);
    expect(res.wave2Items.every((i) => !i.title.includes('undefined') && !i.location.includes('undefined'))).toBe(true);

    // Logged haul telemetry
    const summary = analyticsService.getSummary();
    expect(summary.searchLatencyP50Ms).toBeGreaterThan(0);
  });

  it('detects 70% horizon boundary and appends +80-100 directional items with ZERO shift to existing visible tile coordinates', async () => {
    const searchRes = await executeLocationFirstBatchSearch({
      query: 'Tokyo',
      cachedCatalog: TRAVEL_CATALOG,
      targetTotal: 288,
    });

    const layout = buildSpatialTreemapLayout({
      requestId: 1,
      items: searchRes.wave2Items,
      xAxis: 'price',
      yAxis: 'rating',
      effectiveCostMode: false,
      searchMode: 'reflow',
      parsedIntent: null,
      constitution: { goals: ['Culinary'], pace: 50 },
      scopedRegion: null,
    });

    // Place camera near right outer edge (>= 70% from center toward maxX)
    const viewport = { width: 1280, height: 800 };
    const scale = 1.0;
    const targetWorldX = layout.worldWidth * 0.92;
    const targetWorldY = layout.worldHeight * 0.5;
    const dir = detectHorizonPrefetchDirection({
      camera: {
        x: viewport.width / 2 - targetWorldX * scale,
        y: viewport.height / 2 - targetWorldY * scale,
        scale,
      },
      viewport,
      layout,
      velocity: { vx: -15, vy: 0 },
      expandedDirections: new Set(),
    });
    expect(dir).toBe('right');

    const stripItems = await runDirectionalHorizonPrefetch({
      anchor: searchRes.anchor,
      direction: 'right',
      stripIndex: 1,
      count: 90,
    });
    expect(stripItems.length).toBeGreaterThanOrEqual(80);
    expect(stripItems.length).toBeLessThanOrEqual(100);

    const beforeCoords = Object.entries(layout.rectsById).map(([id, r]) => [id, r.x, r.y, r.width, r.height] as const);
    const expanded = appendOuterEdgeStripWithoutShiftingVisible({
      layout,
      newItems: stripItems,
      direction: 'right',
    });

    expect(expanded.totalItems).toBe(layout.totalItems + stripItems.length);
    // Every single pre-existing tile MUST preserve its exact coordinates (zero jump!)
    for (const [id, x, y, w, h] of beforeCoords) {
      const after = expanded.rectsById[id];
      expect(after).toBeDefined();
      expect(after.x).toBe(x);
      expect(after.y).toBe(y);
      expect(after.width).toBe(w);
      expect(after.height).toBe(h);
    }
  });

  it('keeps bare elimination profile-drift-free, learns on explicit [Too pricey] or 3-item z-score cluster, and rolls back cleanly on [Undo]', () => {
    const emptyState: EliminationEngineState = {
      sessionEliminatedIds: [],
      history: [],
      activeToastId: null,
    };
    const zeroNudges = createZeroDimensionRecord();
    const zeroEma = createZeroDimensionRecord();

    // 1. Bare dismissal mutates ZERO persistent EMA or session nudges
    const firstItem = TRAVEL_CATALOG[0];
    const bare = dismissOptionBare({
      state: emptyState,
      item: firstItem,
      catalog: TRAVEL_CATALOG,
      userWeightNudges: zeroNudges,
      emaTendencies: zeroEma,
    });
    expect(bare.nextState.sessionEliminatedIds).toContain(firstItem.id);
    expect(bare.record.learned).toBe(false);
    expect(bare.nextEma).toEqual(zeroEma);
    expect(bare.nextUserNudges).toEqual(zeroNudges);

    // Clicking [Just this one] still mutates ZERO persistent EMA or session nudges
    const justOne = teachEliminationReason({
      state: bare.nextState,
      recordId: bare.record.id,
      reason: 'just_this_one',
      userWeightNudges: bare.nextUserNudges,
      emaTendencies: bare.nextEma,
    });
    expect(justOne.updatedRecord?.learned).toBe(false);
    expect(justOne.nextEma).toEqual(zeroEma);

    // 2. Explicit [Too pricey] applies -0.25 session nudge + -0.04 damped persistent EMA
    const bare2 = dismissOptionBare({
      state: emptyState,
      item: TRAVEL_CATALOG[1],
      catalog: TRAVEL_CATALOG,
      userWeightNudges: zeroNudges,
      emaTendencies: zeroEma,
    });
    const taught = teachEliminationReason({
      state: bare2.nextState,
      recordId: bare2.record.id,
      reason: 'too_pricey',
      userWeightNudges: bare2.nextUserNudges,
      emaTendencies: bare2.nextEma,
    });
    expect(taught.updatedRecord?.learned).toBe(true);
    expect(taught.nextUserNudges.effectiveCost).toBeCloseTo(-0.25, 3);
    expect(taught.nextEma.effectiveCost).toBeCloseTo(-0.04, 3);

    // 3. [Undo] restores item AND reverses both session nudge & persistent EMA cleanly
    const undone = undoEliminationRecord({
      state: taught.nextState,
      recordId: bare2.record.id,
      userWeightNudges: taught.nextUserNudges,
      emaTendencies: taught.nextEma,
    });
    expect(undone.nextState.sessionEliminatedIds).not.toContain(TRAVEL_CATALOG[1].id);
    expect(undone.nextUserNudges.effectiveCost).toBeCloseTo(0, 3);
    expect(undone.nextEma.effectiveCost).toBeCloseTo(0, 3);

    // 4. Tight z-score cluster (3 top-priced items dismissed bare) triggers auto-cluster learning
    const top3Expensive = [...TRAVEL_CATALOG].sort((a, b) => b.price - a.price).slice(0, 3);
    let curState = emptyState;
    let curNudges = zeroNudges;
    let curEma = zeroEma;
    let lastRec = bare.record;
    for (const item of top3Expensive) {
      const step = dismissOptionBare({
        state: curState,
        item,
        catalog: TRAVEL_CATALOG,
        userWeightNudges: curNudges,
        emaTendencies: curEma,
      });
      curState = step.nextState;
      curNudges = step.nextUserNudges;
      curEma = step.nextEma;
      lastRec = step.record;
    }
    expect(lastRec.autoClusterDetected).toBe(true);
    expect(lastRec.learned).toBe(true);
    expect(curNudges.effectiveCost).toBeCloseTo(-0.25, 3);
    expect(curEma.effectiveCost).toBeCloseTo(-0.04, 3);
  });

  it('safely runs GPU FLIP reflows, cancels mid-flight animations on gesture, and falls back cleanly in runViewTransition', () => {
    const cancelSpy = vi.fn();
    const fakeEl = {
      dataset: { itemId: 'card-1' },
      getBoundingClientRect: () => ({ left: 220, top: 180, width: 320, height: 240 }),
      animate: vi.fn(() => ({ cancel: cancelSpy, onfinish: null, oncancel: null })),
    };
    const fakeContainer = {
      querySelectorAll: () => [fakeEl],
    } as unknown as HTMLElement;

    const prevRects = new Map([
      ['card-1', { left: 100, top: 100, width: 300, height: 220 }],
    ]);

    const animated = animateFlipReflow(fakeContainer, prevRects, {
      durationMs: 280,
      respectReducedMotion: false,
    });
    expect(animated).toBe(1);
    expect(getActiveFlipAnimationCount()).toBe(1);

    const cancelled = cancelActiveFlipAnimations();
    expect(cancelled).toBe(1);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(getActiveFlipAnimationCount()).toBe(0);

    // Safe ViewTransition fallback in non-browser/test environment
    let updated = false;
    const vt = runViewTransition(() => {
      updated = true;
    });
    expect(updated).toBe(true);
    expect(typeof vt.usedNativeViewTransition).toBe('boolean');
  });
});
