import { describe, expect, it } from 'vitest';
import { HERO_SHOWCASE_ITEMS, TRAVEL_CATALOG } from '../src/data/catalog';
import {
  buildSpatialTreemapLayout,
  DEFAULT_GUTTER,
  DEFAULT_TILE_HEIGHT,
  DEFAULT_TILE_WIDTH,
} from '../src/core/treemapLayout';
import { parse4DSearchIntent } from '../src/core/intentParser';
import type { LayoutRect } from '../src/types/oasis';

function rectsOverlap(a: LayoutRect, b: LayoutRect, eps = 1e-6): boolean {
  const xOverlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const yOverlap = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return xOverlap > eps && yOverlap > eps;
}

function cellsOverlap(a: LayoutRect, b: LayoutRect, eps = 1e-6): boolean {
  const xOverlap =
    Math.min(a.cellX + a.cellWidth, b.cellX + b.cellWidth) - Math.max(a.cellX, b.cellX);
  const yOverlap =
    Math.min(a.cellY + a.cellHeight, b.cellY + b.cellHeight) - Math.max(a.cellY, b.cellY);
  return xOverlap > eps && yOverlap > eps;
}

describe('Oasis Multi-Vertical Travel Catalog', () => {
  it('generates 600+ deterministic items across all 6 verticals including all hero showcases', () => {
    expect(TRAVEL_CATALOG.length).toBeGreaterThanOrEqual(600);

    const verticals = new Set(TRAVEL_CATALOG.map((item) => item.vertical));
    expect(verticals).toEqual(
      new Set(['resort', 'hotel', 'cruise', 'private_jet', 'airbnb_cabin', 'experience']),
    );

    for (const hero of HERO_SHOWCASE_ITEMS) {
      expect(TRAVEL_CATALOG.some((i) => i.id === hero.id && i.title === hero.title)).toBe(true);
    }

    // Verify all required fields are populated and valid
    for (const item of TRAVEL_CATALOG) {
      expect(item.id).toBeTruthy();
      expect(item.price).toBeGreaterThan(0);
      expect(item.effectiveCost).toBeLessThanOrEqual(item.price);
      expect(item.rating).toBeGreaterThanOrEqual(4.0);
      expect(item.rating).toBeLessThanOrEqual(5.0);
      expect(item.goalTags.length).toBeGreaterThanOrEqual(2);
      expect(item.liveInventory.tiers.length).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('2D Quantile-Warped Squarified Treemap Engine', () => {
  it('achieves 100% tile coverage with zero overlapping rects and uniform 8px gutters across all 624 items', () => {
    const layout = buildSpatialTreemapLayout({
      requestId: 1,
      items: TRAVEL_CATALOG,
      xAxis: 'price',
      yAxis: 'rating',
      effectiveCostMode: false,
      searchMode: 'reflow',
      parsedIntent: null,
      constitution: { goals: ['Anniversary', 'Culinary'], pace: 40 },
      scopedRegion: null,
    });

    expect(layout.totalItems).toBe(TRAVEL_CATALOG.length);
    expect(layout.tiles.length).toBe(layout.cols * layout.rows);
    expect(layout.gutter).toBe(DEFAULT_GUTTER);
    expect(layout.xBreakpoints.length).toBe(layout.cols);
    expect(layout.yBreakpoints.length).toBe(layout.rows);

    const seenIds = new Set<string>();
    const expectedTileArea = DEFAULT_TILE_WIDTH * DEFAULT_TILE_HEIGHT;

    for (const tile of layout.tiles) {
      expect(tile.items.length).toBeGreaterThanOrEqual(10);
      expect(tile.items.length).toBeLessThanOrEqual(20);

      let sumCellArea = 0;

      for (let i = 0; i < tile.items.length; i++) {
        const rect = tile.items[i];
        expect(seenIds.has(rect.id)).toBe(false);
        seenIds.add(rect.id);

        // Cell stays strictly inside tile bounds
        expect(rect.cellX).toBeGreaterThanOrEqual(tile.originX - 1e-6);
        expect(rect.cellY).toBeGreaterThanOrEqual(tile.originY - 1e-6);
        expect(rect.cellX + rect.cellWidth).toBeLessThanOrEqual(tile.originX + tile.width + 1e-6);
        expect(rect.cellY + rect.cellHeight).toBeLessThanOrEqual(
          tile.originY + tile.height + 1e-6,
        );

        // Uniform 8px gutter inset check (4px on every side -> 8px between adjacent cards)
        expect(rect.x - rect.cellX).toBeCloseTo(DEFAULT_GUTTER / 2, 5);
        expect(rect.y - rect.cellY).toBeCloseTo(DEFAULT_GUTTER / 2, 5);
        expect(rect.cellWidth - rect.width).toBeCloseTo(DEFAULT_GUTTER, 5);
        expect(rect.cellHeight - rect.height).toBeCloseTo(DEFAULT_GUTTER, 5);

        // Readable aspect ratios (no degenerate slivers)
        const aspect = Math.max(rect.width / rect.height, rect.height / rect.width);
        expect(aspect).toBeLessThan(6.5);

        sumCellArea += rect.cellWidth * rect.cellHeight;

        // Zero overlapping visual rects or tessellation cells within the tile
        for (let j = i + 1; j < tile.items.length; j++) {
          expect(rectsOverlap(rect, tile.items[j])).toBe(false);
          expect(cellsOverlap(rect, tile.items[j])).toBe(false);
        }
      }

      // 100% tile coverage (zero dead voids!)
      expect(sumCellArea).toBeCloseTo(expectedTileArea, 2);
    }

    expect(seenIds.size).toBe(TRAVEL_CATALOG.length);
  });

  it('maintains strict quantile monotonicity along the X-axis breakpoints', () => {
    const layout = buildSpatialTreemapLayout({
      requestId: 2,
      items: TRAVEL_CATALOG,
      xAxis: 'price',
      yAxis: 'avgTempF',
      effectiveCostMode: false,
      searchMode: 'reflow',
      parsedIntent: null,
      constitution: { goals: ['Digital Detox'], pace: 20 },
      scopedRegion: null,
    });

    for (let i = 1; i < layout.xBreakpoints.length; i++) {
      expect(layout.xBreakpoints[i].minValue).toBeGreaterThanOrEqual(
        layout.xBreakpoints[i - 1].maxValue,
      );
    }
  });

  it('reflows filtered search matches into a fresh 100%-dense treemap with zero voids', () => {
    const intent = parse4DSearchIntent('warm beach resort under $2,500');
    const layout = buildSpatialTreemapLayout({
      requestId: 3,
      items: TRAVEL_CATALOG,
      xAxis: 'price',
      yAxis: 'avgTempF',
      effectiveCostMode: false,
      searchMode: 'reflow',
      parsedIntent: intent,
      constitution: { goals: ['Wellness & Spa'], pace: 25 },
      scopedRegion: null,
    });

    expect(layout.totalItems).toBeGreaterThan(0);
    expect(layout.totalItems).toBeLessThan(TRAVEL_CATALOG.length);
    for (const tile of layout.tiles) {
      const sumArea = tile.items.reduce((acc, r) => acc + r.cellWidth * r.cellHeight, 0);
      expect(sumArea).toBeCloseTo(tile.width * tile.height, 2);
    }
  });

  it('keeps full mosaic intact and flags matches in Spotlight mode', () => {
    const intent = parse4DSearchIntent('private jet charter');
    const layout = buildSpatialTreemapLayout({
      requestId: 4,
      items: TRAVEL_CATALOG,
      xAxis: 'price',
      yAxis: 'rating',
      effectiveCostMode: false,
      searchMode: 'spotlight',
      parsedIntent: intent,
      constitution: { goals: ['Client Hosting'], pace: 75 },
      scopedRegion: null,
    });

    expect(layout.totalItems).toBe(TRAVEL_CATALOG.length);
    expect(layout.matchedCount).toBeGreaterThan(0);
    expect(layout.matchedCount).toBeLessThan(TRAVEL_CATALOG.length);
  });

  it('boosts card area when Trip Constitution goals match item tags', () => {
    const heroId = 'hero-alaskan-glacier-cruise'; // tags: Anniversary, Adventure, Wellness & Spa
    const matched = buildSpatialTreemapLayout({
      requestId: 5,
      items: TRAVEL_CATALOG,
      xAxis: 'price',
      yAxis: 'rating',
      effectiveCostMode: false,
      searchMode: 'reflow',
      parsedIntent: null,
      constitution: { goals: ['Anniversary', 'Adventure', 'Wellness & Spa'], pace: 25 },
      scopedRegion: null,
    });

    const unmatched = buildSpatialTreemapLayout({
      requestId: 6,
      items: TRAVEL_CATALOG,
      xAxis: 'price',
      yAxis: 'rating',
      effectiveCostMode: false,
      searchMode: 'reflow',
      parsedIntent: null,
      constitution: { goals: ['Nightlife & Energy', 'Client Hosting'], pace: 85 },
      scopedRegion: null,
    });

    expect(matched.rectsById[heroId].priorityScore).toBeGreaterThan(
      unmatched.rectsById[heroId].priorityScore,
    );
  });
});
