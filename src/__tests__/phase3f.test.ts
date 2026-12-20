import { describe, expect, it } from 'vitest';
import { OasisMcpServer } from '../../electron/mcp/oasisMcpServer';
import { createOasisMcpBridge } from '../core/mcpBridge';
import { TRAVEL_CATALOG, TRAVEL_CATALOG_BY_ID } from '../data/catalog';
import { TwoTierBookingGateway } from '../services/bookingGateway';
import { useOasisStore } from '../store/oasisStore';
import type { LayoutRect } from '../types/oasis';
import {
  computeGentleFrameNudge,
  computeMaxGridScale,
  countSubstantiallyVisibleCards,
  detectZoomDetentTarget,
  stepElasticZoomDetent,
} from '../utils/lod';
import { dispatchVoiceUtterance, matchReflexCommand } from '../voice/reflexGrammar';

function makeRect(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  rank = 1,
): LayoutRect {
  return {
    id,
    tileX: 0,
    tileY: 0,
    x: x + 4,
    y: y + 4,
    width: w - 8,
    height: h - 8,
    cellX: x,
    cellY: y,
    cellWidth: w,
    cellHeight: h,
    priorityScore: 1,
    rank,
    matchesSearch: true,
    scoreReasons: ['Test fit'],
  };
}

describe('Phase 3F — Dynamic 4-6 Card Grid Density Floor, Elastic Detent & Head-to-Head Compare', () => {
  it('dynamically caps maxGridScale so >= 4 (typically 4-6) cards stay visible across hero-skewed and uniform chunks', () => {
    // 1. Uniform 3x3 chunk (9 equal 320x240 cells = 960x720)
    const uniformRects: LayoutRect[] = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        uniformRects.push(makeRect(`u-${r}-${c}`, c * 320, r * 240, 320, 240, r * 3 + c + 1));
      }
    }
    const uniformFocal = { x: 480, y: 360 };
    const uniformCap = computeMaxGridScale(1440, 900, uniformFocal, uniformRects, 5);
    const uniformVisible = countSubstantiallyVisibleCards({
      viewportWidth: 1440,
      viewportHeight: 900,
      focalWorldPoint: uniformFocal,
      scale: uniformCap,
      laidOutRects: uniformRects,
    });
    expect(uniformVisible).toBeGreaterThanOrEqual(5);
    expect(uniformCap).toBeGreaterThanOrEqual(0.55);
    expect(uniformCap).toBeLessThanOrEqual(2.35);

    // 2. Hero-skewed treemap chunk (1 giant 560x420 hero + 6 surrounding cards)
    const skewedRects: LayoutRect[] = [
      makeRect('hero-big', 0, 0, 560, 420, 1),
      makeRect('side-1', 560, 0, 280, 210, 2),
      makeRect('side-2', 560, 210, 280, 210, 3),
      makeRect('side-3', 840, 0, 280, 210, 4),
      makeRect('side-4', 840, 210, 280, 210, 5),
      makeRect('bot-1', 0, 420, 370, 240, 6),
      makeRect('bot-2', 370, 420, 370, 240, 7),
      makeRect('bot-3', 740, 420, 380, 240, 8),
    ];
    const skewedFocal = { x: 420, y: 300 };
    const skewedCap = computeMaxGridScale(1440, 900, skewedFocal, skewedRects, 5);
    const skewedVisible = countSubstantiallyVisibleCards({
      viewportWidth: 1440,
      viewportHeight: 900,
      focalWorldPoint: skewedFocal,
      scale: skewedCap,
      laidOutRects: skewedRects,
    });
    expect(skewedVisible).toBeGreaterThanOrEqual(5);
    // Hero-skewed chunk must cap lower than uniform chunk so the giant hero never fills the whole screen alone
    expect(skewedCap).toBeLessThan(uniformCap);

    // 3. Narrow (< 900px) viewport adapts targetMinCards gracefully to 4
    const narrowCap = computeMaxGridScale(760, 640, uniformFocal, uniformRects);
    const narrowVisible = countSubstantiallyVisibleCards({
      viewportWidth: 760,
      viewportHeight: 640,
      focalWorldPoint: uniformFocal,
      scale: narrowCap,
      laidOutRects: uniformRects,
    });
    expect(narrowVisible).toBeGreaterThanOrEqual(4);

    // 4. Real Oasis catalog layout keeps >= 5 visible cards at maxGridScale
    const layout = useOasisStore.getState().layout;
    const first = Object.values(layout.rectsById)[0];
    const focalReal = { x: first.x + first.width / 2, y: first.y + first.height / 2 };
    const realCap = computeMaxGridScale(1440, 900, focalReal, layout.rectsById, 5);
    const realVisible = countSubstantiallyVisibleCards({
      viewportWidth: 1440,
      viewportHeight: 900,
      focalWorldPoint: focalReal,
      scale: realCap,
      laidOutRects: layout.rectsById,
    });
    expect(realVisible).toBeGreaterThanOrEqual(5);
  });

  it('routes elastic detent on shared neighbor boundary to LOD 3-Compare [cardA, cardB] and card center to LOD 3-Focus', () => {
    const rects: LayoutRect[] = [
      makeRect('card-a', 0, 0, 320, 240, 1),
      makeRect('card-b', 320, 0, 320, 240, 2),
      makeRect('card-c', 0, 240, 320, 240, 3),
      makeRect('card-d', 320, 240, 320, 240, 4),
    ];
    const maxGridScale = 1.65;

    // Boundary zone: near right edge of card-a (within 24% of width from border with card-b)
    const boundaryPoint = { x: 295, y: 120 };
    const boundaryTarget = detectZoomDetentTarget({
      focalWorldPoint: boundaryPoint,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(boundaryTarget?.route).toBe('compare');
    if (boundaryTarget?.route === 'compare') {
      expect(boundaryTarget.reason).toBe('boundary_zone');
      expect(boundaryTarget.itemIds).toEqual(['card-a', 'card-b']);
    }

    // Charge elastic detent past threshold at boundary -> triggers LOD 3-Compare without magnifying grid past maxGridScale
    const step1 = stepElasticZoomDetent({
      currentScale: maxGridScale,
      maxGridScale,
      minScale: 0.4,
      deltaY: -120,
      currentImpulse: 0,
      focusedItemId: null,
      focusedLod: null,
      compareOverlayOpen: false,
      focalWorldPoint: boundaryPoint,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(step1.kind).toBe('detent_charge');
    expect(step1.nextScale).toBe(maxGridScale);

    const step2 = stepElasticZoomDetent({
      currentScale: maxGridScale,
      maxGridScale,
      minScale: 0.4,
      deltaY: -160,
      currentImpulse: step1.kind === 'detent_charge' ? step1.nextImpulse : 0,
      focusedItemId: null,
      focusedLod: null,
      compareOverlayOpen: false,
      focalWorldPoint: boundaryPoint,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(step2.kind).toBe('trigger_compare');
    if (step2.kind === 'trigger_compare') {
      expect(step2.itemIds).toEqual(['card-a', 'card-b']);
      expect(step2.nextScale).toBe(maxGridScale);
    }

    // Card center (> 24% away from all borders) -> launches LOD 3-Focus
    const centerPoint = { x: 160, y: 120 };
    const centerTarget = detectZoomDetentTarget({
      focalWorldPoint: centerPoint,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(centerTarget).toEqual({
      route: 'focus',
      itemId: 'card-a',
      reason: 'card_center',
    });

    const centerTrigger = stepElasticZoomDetent({
      currentScale: maxGridScale,
      maxGridScale,
      minScale: 0.4,
      deltaY: -220,
      currentImpulse: 0.6,
      focusedItemId: null,
      focusedLod: null,
      compareOverlayOpen: false,
      focalWorldPoint: centerPoint,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(centerTrigger).toEqual({
      kind: 'trigger_focus',
      itemId: 'card-a',
      lod: 3,
      nextScale: maxGridScale,
    });

    // Compare Tray override: if 2+ items are queued, pushing past detent at card center still opens Compare Matrix
    const trayTarget = detectZoomDetentTarget({
      focalWorldPoint: centerPoint,
      laidOutRects: rects,
      compareTrayIds: ['card-a', 'card-d'],
    });
    expect(trayTarget).toEqual({
      route: 'compare',
      itemIds: ['card-a', 'card-d'],
      reason: 'compare_tray',
    });
  });

  it('exits LOD 3-Compare and LOD 3-Focus cleanly in 1 notch directly back to maxGridScale with zero 1-2 card grid states', () => {
    const rects = [makeRect('card-a', 0, 0, 320, 240, 1)];
    const maxGridScale = 1.62;

    // Outward zoom from LOD 4 -> LOD 3-Focus
    const fromLod4 = stepElasticZoomDetent({
      currentScale: maxGridScale,
      maxGridScale,
      minScale: 0.4,
      deltaY: 40,
      currentImpulse: 0,
      focusedItemId: 'card-a',
      focusedLod: 4,
      compareOverlayOpen: false,
      focalWorldPoint: { x: 160, y: 120 },
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(fromLod4).toEqual({
      kind: 'exit_to_lod3_focus',
      itemId: 'card-a',
      nextScale: maxGridScale,
    });

    // Outward zoom from LOD 3-Focus -> directly back to maxGridScale (LOD 2B 4-6 card grid)
    const fromLod3Focus = stepElasticZoomDetent({
      currentScale: maxGridScale,
      maxGridScale,
      minScale: 0.4,
      deltaY: 40,
      currentImpulse: 0,
      focusedItemId: 'card-a',
      focusedLod: 3,
      compareOverlayOpen: false,
      focalWorldPoint: { x: 160, y: 120 },
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(fromLod3Focus).toEqual({
      kind: 'exit_to_grid_cap',
      nextScale: maxGridScale,
    });

    // Outward zoom from LOD 3-Compare -> directly back to maxGridScale (LOD 2B 4-6 card grid)
    const fromCompare = stepElasticZoomDetent({
      currentScale: maxGridScale,
      maxGridScale,
      minScale: 0.4,
      deltaY: 40,
      currentImpulse: 0,
      focusedItemId: null,
      focusedLod: null,
      compareOverlayOpen: true,
      focalWorldPoint: { x: 160, y: 120 },
      laidOutRects: rects,
      compareTrayIds: ['card-a', 'card-b'],
    });
    expect(fromCompare).toEqual({
      kind: 'exit_to_grid_cap',
      nextScale: maxGridScale,
    });

    // Gentle frame settle nudge never exceeds 36px screen-space
    const nudge = computeGentleFrameNudge({
      camera: { x: -120, y: 0, scale: maxGridScale },
      viewportWidth: 1440,
      viewportHeight: 900,
      laidOutRects: rects,
      maxGridScale,
    });
    expect(Math.abs(nudge.dx)).toBeLessThanOrEqual(36);
    expect(Math.abs(nudge.dy)).toBeLessThanOrEqual(36);
  });

  it('hydrates live booking API offers ONLY for the 2-3 items in CompareWorkbenchOverlay and zero background tiles', async () => {
    const gw = new TwoTierBookingGateway();
    const comparePair = [
      TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'],
      TRAVEL_CATALOG_BY_ID['hero-alaskan-glacier-cruise'],
    ];
    const backgroundGridTiles = TRAVEL_CATALOG.slice(4, 12);

    // Background grid tiles at LOD 0, LOD 1, LOD 2 (including LOD 2B cap) trigger ZERO live fetches
    for (const bg of backgroundGridTiles) {
      expect(await gw.hydrateLiveOffers(bg, 0, { simulatedLatencyMs: 0 })).toBeNull();
      expect(await gw.hydrateLiveOffers(bg, 1, { simulatedLatencyMs: 0 })).toBeNull();
      expect(await gw.hydrateLiveOffers(bg, 2, { simulatedLatencyMs: 0 })).toBeNull();
    }
    expect(gw.getLiveFetchCount()).toBe(0);

    // CompareWorkbenchOverlay hydrates live offers exclusively for its 2 finalists at LOD 3
    const offers = await Promise.all(
      comparePair.map((it) => gw.hydrateLiveOffers(it, 3, { simulatedLatencyMs: 0 })),
    );
    expect(offers.every((o) => o !== null && o.tiers.length > 0)).toBe(true);
    expect(gw.getLiveFetchCount()).toBe(2);
  });

  it('supports <50ms reflex voice compare commands and MCP compare_items / clear_compare tools', async () => {
    const st = useOasisStore.getState();
    st.clearCompareTray();

    const m1 = matchReflexCommand('compare top two');
    const m2 = matchReflexCommand('compare selected');
    const m3 = matchReflexCommand('exit compare');
    const m4 = matchReflexCommand('grid cap');
    expect(m1.action).toBe('COMPARE_TOP_TWO');
    expect(m2.action).toBe('COMPARE_SELECTED');
    expect(m3.action).toBe('EXIT_COMPARE');
    expect(m4.action).toBe('GRID_CAP');
    expect(m1.latencyMs).toBeLessThan(50);

    dispatchVoiceUtterance('compare top two');
    expect(useOasisStore.getState().compareOverlayOpen).toBe(true);
    expect(useOasisStore.getState().compareItemIds.length).toBe(2);

    dispatchVoiceUtterance('exit compare');
    expect(useOasisStore.getState().compareOverlayOpen).toBe(false);

    // MCP bridge compare_items + clear_compare
    const bridge = createOasisMcpBridge();
    const res = bridge.compare_items({
      itemIds: ['mvc-maui-ocean-club', 'hero-alaskan-glacier-cruise', 'hero-overwater-bungalow'],
    });
    expect(res.ok).toBe(true);
    expect(useOasisStore.getState().compareOverlayOpen).toBe(true);
    expect(useOasisStore.getState().compareItemIds).toEqual([
      'mvc-maui-ocean-club',
      'hero-alaskan-glacier-cruise',
      'hero-overwater-bungalow',
    ]);

    expect(bridge.clear_compare().ok).toBe(true);
    expect(useOasisStore.getState().compareOverlayOpen).toBe(false);
    expect(useOasisStore.getState().compareTrayIds).toEqual([]);

    // Electron MCP server JSON-RPC tools/list exposes compare_items and clear_compare
    const server = new OasisMcpServer(async (name, args) => ({ name, args }));
    const listResp = await server.handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const tools = (listResp?.result as { tools: Array<{ name: string }> }).tools.map((t) => t.name);
    expect(tools).toContain('compare_items');
    expect(tools).toContain('clear_compare');
  });
});
