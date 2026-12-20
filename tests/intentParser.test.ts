import { describe, expect, it } from 'vitest';
import { parse4DSearchIntent } from '../src/core/intentParser';

describe('4D Natural-Language Intent Parser', () => {
  it('splits complex queries into filters, spatial bounds, and semantic keywords', () => {
    const parsed = parse4DSearchIntent(
      'warm beach trip for 2 in March, direct flight, under $2,500, boutique hotel',
    );

    expect(parsed.filters.maxPrice).toBe(2500);
    expect(parsed.filters.guests).toBe(2);
    expect(parsed.filters.directFlight).toBe(true);
    expect(parsed.filters.minTempF).toBe(74);
    expect(parsed.filters.verticals).toContain('hotel');
    expect(parsed.filters.styleKeyword).toBe('boutique');

    expect(parsed.spatialBounds.suggestedXAxis).toBe('price');
    expect(parsed.spatialBounds.suggestedYAxis).toBe('avgTempF');
    expect(parsed.spatialBounds.targetXMax).toBe(2500);
    expect(parsed.spatialBounds.targetYMin).toBe(74);
    expect(parsed.chips.length).toBeGreaterThanOrEqual(4);
  });

  it('parses rating, flight duration, and destination regions', () => {
    const parsed = parse4DSearchIntent('4.8+ luxury resort in Amalfi under 10h');
    expect(parsed.filters.minRating).toBe(4.8);
    expect(parsed.filters.maxDurationHours).toBe(10);
    expect(parsed.filters.regionOrLocation).toBe('amalfi');
    expect(parsed.filters.verticals).toContain('resort');
  });
});
