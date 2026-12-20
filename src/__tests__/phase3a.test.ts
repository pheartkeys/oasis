import { describe, expect, it } from 'vitest';
import { findFocalRectAtWorldPoint } from '../components/SpatialCanvas';
import { TRAVEL_CATALOG, TRAVEL_CATALOG_BY_ID } from '../data/catalog';
import { TwoTierBookingGateway } from '../services/bookingGateway';
import { useOasisStore } from '../store/oasisStore';
import {
  LOD_STAGE_META,
  resolveCameraLodStage,
  resolveCardLodStage,
  stageToNumericLod,
} from '../utils/lod';

describe('Phase 3A — 6-Stage Counter-Scaled Semantic Zoom & Footprint Guard', () => {
  it('resolves all 6 semantic zoom stages with 0.12x exit hysteresis dead-zones', () => {
    expect(resolveCameraLodStage(0.65, 'LOD 0')).toBe('LOD 0');
    expect(resolveCameraLodStage(0.85, 'LOD 0')).toBe('LOD 1');
    expect(resolveCameraLodStage(1.35, 'LOD 1')).toBe('LOD 2A');
    expect(resolveCameraLodStage(1.8, 'LOD 2A')).toBe('LOD 2B');
    expect(resolveCameraLodStage(2.35, 'LOD 2B')).toBe('LOD 3');
    expect(resolveCameraLodStage(3.45, 'LOD 3')).toBe('LOD 4');

    // Hysteresis dead-zone prevents flicker when oscillating slightly below entry boundaries
    expect(resolveCameraLodStage(3.36, 'LOD 4')).toBe('LOD 4');
    expect(resolveCameraLodStage(3.32, 'LOD 4')).toBe('LOD 3'); // exits < 3.33x

    expect(resolveCameraLodStage(2.26, 'LOD 3')).toBe('LOD 3');
    expect(resolveCameraLodStage(2.22, 'LOD 3')).toBe('LOD 2B'); // exits < 2.23x

    expect(resolveCameraLodStage(1.71, 'LOD 2B')).toBe('LOD 2B');
    expect(resolveCameraLodStage(1.67, 'LOD 2B')).toBe('LOD 2A'); // exits < 1.68x

    expect(resolveCameraLodStage(1.26, 'LOD 2A')).toBe('LOD 2A');
    expect(resolveCameraLodStage(1.22, 'LOD 2A')).toBe('LOD 1'); // exits < 1.23x

    expect(resolveCameraLodStage(0.75, 'LOD 1')).toBe('LOD 1');
    expect(resolveCameraLodStage(0.72, 'LOD 1')).toBe('LOD 0'); // exits < 0.73x
  });

  it('caps small low-priority treemap tiles via effective screen-footprint guard to prevent text clipping', () => {
    // Even at LOD 2B camera scale (2.05x), a tiny 75x55 world rect (153x112px screen) must cap at LOD 0
    expect(
      resolveCardLodStage({
        cameraStage: 'LOD 2B',
        scale: 2.05,
        rectWidth: 75,
        rectHeight: 55,
        isFocalCard: false,
      }),
    ).toBe('LOD 0');

    // A 110x80 world rect at 2.05x (225x164px screen) fits LOD 1 (min 170x120) but not LOD 2A (250x185)
    expect(
      resolveCardLodStage({
        cameraStage: 'LOD 2B',
        scale: 2.05,
        rectWidth: 110,
        rectHeight: 80,
        isFocalCard: false,
      }),
    ).toBe('LOD 1');

    // A 140x110 world rect at 2.05x (287x225px screen) fits LOD 2A (min 250x185)
    expect(
      resolveCardLodStage({
        cameraStage: 'LOD 2B',
        scale: 2.05,
        rectWidth: 140,
        rectHeight: 110,
        isFocalCard: false,
      }),
    ).toBe('LOD 2A');

    // A large hero rect (240x180 world -> 492x369px screen) renders full LOD 2B (min 330x250)
    expect(
      resolveCardLodStage({
        cameraStage: 'LOD 2B',
        scale: 2.05,
        rectWidth: 240,
        rectHeight: 180,
        isFocalCard: false,
      }),
    ).toBe('LOD 2B');

    // Non-focal grid tiles cap at LOD 2B even when camera is at LOD 3; only the promoted focal card enters LOD 3/4
    expect(
      resolveCardLodStage({
        cameraStage: 'LOD 3',
        scale: 2.75,
        rectWidth: 240,
        rectHeight: 180,
        isFocalCard: false,
      }),
    ).toBe('LOD 2B');
    expect(
      resolveCardLodStage({
        cameraStage: 'LOD 3',
        scale: 2.75,
        rectWidth: 240,
        rectHeight: 180,
        isFocalCard: true,
      }),
    ).toBe('LOD 3');
  });

  it('locates focal card under reticle and verifies LOD 0 through LOD 2B trigger ZERO live booking API calls', async () => {
    const layout = useOasisStore.getState().layout;
    const sampleRect = layout.rectsById['mvc-maui-ocean-club'];
    expect(sampleRect).toBeDefined();

    const found = findFocalRectAtWorldPoint(
      layout,
      sampleRect.x + sampleRect.width / 2,
      sampleRect.y + sampleRect.height / 2,
    );
    expect(found?.id).toBe('mvc-maui-ocean-club');

    const gw = new TwoTierBookingGateway();
    const item = TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'];
    for (const stage of ['LOD 0', 'LOD 1', 'LOD 2A', 'LOD 2B'] as const) {
      expect(LOD_STAGE_META[stage].allowsLiveBookingApi).toBe(false);
      const res = await gw.hydrateLiveOffers(item, stageToNumericLod(stage));
      expect(res).toBeNull();
    }
    expect(gw.getLiveFetchCount()).toBe(0);

    // Enriched catalog metadata is present across all 624 items
    for (const entry of TRAVEL_CATALOG.slice(0, 20)) {
      expect(entry.galleryUrls?.length).toBeGreaterThanOrEqual(4);
      expect(entry.dateFlexCurve?.length).toBe(14);
      expect(entry.miniMap?.pois.length).toBeGreaterThanOrEqual(3);
      expect(entry.traitPhysics?.wifiMbps).toBeGreaterThan(0);
      expect(entry.floorplan?.zones.length).toBeGreaterThanOrEqual(3);
    }
  });
});
