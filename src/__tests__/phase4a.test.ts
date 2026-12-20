import { describe, expect, it } from 'vitest';
import { buildSpatialTreemapLayout } from '../core/treemapLayout';
import { createDefaultTripDna } from '../core/tripDna';
import { TRAVEL_CATALOG, TRAVEL_CATALOG_BY_ID } from '../data/catalog';
import { compileSaliencePolicy } from '../intelligence/salienceCompiler';
import { allocateCardWidgets } from '../intelligence/widgetKnapsack';
import {
  buildOnTripTimeline,
  computeOnTripUrgencyWeight,
  generateDeterministicQrMatrix,
} from '../services/onTripEngine';
import { useOasisStore } from '../store/oasisStore';
import { computeMaxGridScale, countSubstantiallyVisibleCards } from '../utils/lod';
import { dispatchVoiceUtterance, matchReflexCommand } from '../voice/reflexGrammar';

describe('Phase 4A — On-Trip Execution Mode, Gap-Fillers, Vector Map Morph & Knapsack QR Cards', () => {
  it('orders anchors chronologically around NOW and weights imminent/active/disrupted items above past & far-upcoming items', () => {
    // 09:05 AM = 545m -> Flight at 09:30 (570m) is imminent (25m away); Dinner at 19:30 (1170m) is far upcoming
    const morning = buildOnTripTimeline({
      nowMinute: 9 * 60 + 5,
      tripDock: [],
      catalog: TRAVEL_CATALOG,
      constitution: { goals: ['Anniversary', 'Culinary'], pace: 40 },
    });

    for (let i = 1; i < morning.anchors.length; i++) {
      expect(morning.anchors[i].startMinute).toBeGreaterThanOrEqual(
        morning.anchors[i - 1].startMinute,
      );
    }

    const flight = morning.anchors[0];
    const dinner = morning.anchors[morning.anchors.length - 1];
    expect(flight.status).toBe('imminent');
    expect(flight.urgencyWeight).toBeGreaterThan(dinner.urgencyWeight);

    // Scrub forward to 14:20 PM (860m): Flight (09:30-11:45) and Check-In (12:30-13:30) compress as completed!
    const afternoon = buildOnTripTimeline({
      nowMinute: 14 * 60 + 20,
      tripDock: [],
      catalog: TRAVEL_CATALOG,
      constitution: { goals: ['Anniversary', 'Culinary'], pace: 40 },
    });
    expect(afternoon.completedAnchors.length).toBeGreaterThanOrEqual(2);
    expect(afternoon.completedAnchors[0].urgencyWeight).toBeLessThan(0.7);

    // Disrupted anchor spikes above normal imminent urgency
    const disrupted = computeOnTripUrgencyWeight({
      startMinute: 600,
      endMinute: 720,
      nowMinute: 560,
      isDisrupted: true,
    });
    const normal = computeOnTripUrgencyWeight({
      startMinute: 600,
      endMinute: 720,
      nowMinute: 560,
      isDisrupted: false,
    });
    expect(disrupted.urgencyWeight).toBeGreaterThan(normal.urgencyWeight);
  });

  it('detects >= 60m Fluid Free Gaps and filters Gap-Filler candidates by round-trip transit + stay duration', () => {
    const timeline = buildOnTripTimeline({
      nowMinute: 13 * 60 + 40,
      tripDock: [],
      catalog: TRAVEL_CATALOG,
      constitution: { goals: ['Culinary', 'Wellness & Spa'], pace: 45 },
    });

    expect(timeline.gaps.length).toBeGreaterThanOrEqual(1);
    for (const gap of timeline.gaps) {
      expect(gap.durationMin).toBeGreaterThanOrEqual(60);
      expect(gap.candidates.length).toBeGreaterThanOrEqual(2);
      for (const cand of gap.candidates) {
        expect(cand.roundTripMin + cand.recommendedStayMin).toBeLessThanOrEqual(gap.durationMin);
      }
    }

    // Deterministic offline SVG QR matrix is 17x17 with stable finder corners
    const qr1 = generateDeterministicQrMatrix('OAS4910X');
    const qr2 = generateDeterministicQrMatrix('OAS4910X');
    expect(qr1.length).toBe(17);
    expect(qr1).toEqual(qr2);
    expect(qr1[0][0]).toBe(true);
    expect(qr1[0][16]).toBe(true);
  });

  it('packs On-Trip QR, Countdown, Taxi, Allergy, and MVC Villa Utility widgets with zero vertical overflow', () => {
    const mvcVilla = TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'];
    const dna = createDefaultTripDna(['Family Bonding'], 0.4);
    dna.activeTraits = ['vacation_ownership', 'accessibility_care_family'];
    dna.partnerOverlays = [
      {
        overlayId: 'partner:mvc_abound',
        memberTier: 'Executive',
        useYearEnd: '2027-12-31',
        pointBuckets: { currentUseYear: 7500 },
        canvasScope: 'open_market_plus_member',
      },
    ];

    const onTripPolicy = compileSaliencePolicy({
      tripDna: dna,
      constitution: { goals: ['Family Bonding'], pace: 40 },
      viewMode: 'on_trip',
    });

    const lod2a = allocateCardWidgets(340, 250, 'LOD 2A', mvcVilla, onTripPolicy);
    expect(lod2a.usedHeightPx).toBeLessThanOrEqual(lod2a.usableHeightPx);
    expect(lod2a.widgetIds.has('LiveCountdownEtaRow')).toBe(true);
    expect(lod2a.widgetIds.has('ScannableQrPassWidget')).toBe(true);

    const lod2b = allocateCardWidgets(400, 390, 'LOD 2B', mvcVilla, onTripPolicy);
    expect(lod2b.usedHeightPx).toBeLessThanOrEqual(lod2b.usableHeightPx);
    expect(lod2b.widgetIds.has('ScannableQrPassWidget')).toBe(true);
    expect(lod2b.widgetIds.has('LocalLanguageTaxiCard')).toBe(true);
    expect(lod2b.widgetIds.has('MultilingualAllergyCard')).toBe(true);
    expect(lod2b.widgetIds.has('MvcVillaUtilityNote')).toBe(true);
  });

  it('preserves the >= 4 card computeMaxGridScale floor in on_trip mode and supports map/mosaic reflex voice', () => {
    const timeline = buildOnTripTimeline({
      nowMinute: 9 * 60 + 5,
      tripDock: [],
      catalog: TRAVEL_CATALOG,
      constitution: { goals: ['Anniversary', 'Culinary'], pace: 40 },
    });

    const onTripLayout = buildSpatialTreemapLayout({
      requestId: 401,
      items: TRAVEL_CATALOG,
      xAxis: 'price',
      yAxis: 'distanceToCenterMi',
      effectiveCostMode: false,
      searchMode: 'reflow',
      parsedIntent: null,
      constitution: { goals: ['Anniversary', 'Culinary'], pace: 40 },
      scopedRegion: null,
      viewMode: 'on_trip',
      onTripUrgencyByItemId: timeline.urgencyByItemId,
    });

    const first = Object.values(onTripLayout.rectsById)[0];
    const focal = { x: first.x + first.width / 2, y: first.y + first.height / 2 };
    const cap = computeMaxGridScale(1440, 900, focal, onTripLayout.rectsById, 5);
    const visible = countSubstantiallyVisibleCards({
      viewportWidth: 1440,
      viewportHeight: 900,
      focalWorldPoint: focal,
      scale: cap,
      laidOutRects: onTripLayout.rectsById,
    });
    expect(visible).toBeGreaterThanOrEqual(4);

    // Reflex voice map/mosaic toggle
    expect(matchReflexCommand('switch to map').action).toBe('SWITCH_TO_MAP');
    expect(matchReflexCommand('switch to mosaic').action).toBe('SWITCH_TO_MOSAIC');
    dispatchVoiceUtterance('switch to map');
    expect(useOasisStore.getState().viewMode).toBe('on_trip');
    expect(useOasisStore.getState().vectorMapMode).toBe(true);
    dispatchVoiceUtterance('switch to mosaic');
    expect(useOasisStore.getState().vectorMapMode).toBe(false);
    useOasisStore.getState().setViewMode('planning');
  });
});
