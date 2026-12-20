import { describe, expect, it } from 'vitest';
import { computeAdvisorLedger, exportAdvisorLedgerCsv } from '../components/AdvisorLedgerModal';
import { createDefaultTripDna } from '../core/tripDna';
import { TRAVEL_CATALOG, TRAVEL_CATALOG_BY_ID } from '../data/catalog';
import {
  buildColumnarCatalog,
  evaluateRelationalCascade,
} from '../intelligence/columnarCatalog';
import { CapabilityBit, compileSaliencePolicy } from '../intelligence/salienceCompiler';
import {
  canViewAdvisorBackstage,
  deriveAdvisorFinancials,
  formatAttributionChipForAudience,
  sanitizeForClientFrontstage,
} from '../services/advisorPartition';
import { decodeRawGdsPnr, SAMPLE_SABRE_PNR } from '../services/gdsPnrDecoder';
import type { TripDockSegment } from '../types/oasis';

describe('Phase 4C — Travel Advisor Pro Enclave Partitioning, Curated Libraries, GDS Decoder & Ledger', () => {
  it('enforces strict Backstage/Frontstage enclave partitioning with zero leakage to Client/Viewer payloads or attribution chips', () => {
    const item = TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'];
    const fin = deriveAdvisorFinancials(item, 80);

    // Backstage Organizer/Advisor with backstageEnabled=true sees full B2B economics
    expect(canViewAdvisorBackstage('Organizer', true)).toBe(true);
    expect(canViewAdvisorBackstage('Viewer', true)).toBe(false);
    expect(canViewAdvisorBackstage('Organizer', false)).toBe(false);

    const payload = {
      itemId: item.id,
      title: item.title,
      advisorFinancials: fin,
      exportSummary: '15% commission and Net $1,920 rate with GDS Class J',
    };

    const frontstageForClient = sanitizeForClientFrontstage(payload, 'Client', false);
    const frontstageForViewerEvenIfFlagOn = sanitizeForClientFrontstage(payload, 'Viewer', true);

    for (const sanitized of [frontstageForClient, frontstageForViewerEvenIfFlagOn]) {
      const json = JSON.stringify(sanitized);
      expect(json).not.toContain('commissionPercent');
      expect(json).not.toContain('netRate');
      expect(json).not.toContain('agencyMarkup');
      expect(json).not.toContain('hostSplitPercent');
      expect(json).not.toContain('gdsBookingClass');
      expect(json).not.toContain('internalSupplierNotes');
      expect(json).not.toContain('15% commission');
      // Client-facing consortium perks MUST be preserved!
      expect(sanitized.advisorFinancials.clientConsortiumPerks.length).toBeGreaterThanOrEqual(2);
    }

    // Attribution chips switch cleanly to client-benefit phrasing in Frontstage
    const chip = {
      key: 'attr-perkValue',
      label: '16% Comm · Net $1,800 Preferred',
      dimension: 'perkValue' as const,
      weightShare: 0.42,
    };
    const clientChip = formatAttributionChipForAudience(chip, false, true, item);
    expect(clientChip.label).toContain('Agency Vetted');
    expect(clientChip.label).not.toMatch(/comm|net \$/i);
  });

  it('sets CURATED_PREFERRED bitmask and boosts agency-vetted properties by agencySalienceBoost in columnar cascade', () => {
    const curatedId = 'mvc-maui-ocean-club';
    const subset = TRAVEL_CATALOG.slice(0, 30);
    const colUnboosted = buildColumnarCatalog(subset);
    const colCurated = buildColumnarCatalog(subset, [curatedId]);

    const idx = subset.findIndex((i) => i.id === curatedId);
    expect(idx).toBeGreaterThanOrEqual(0);
    expect((colCurated.capabilityMask[idx] & CapabilityBit.CURATED_PREFERRED) !== 0).toBe(true);
    expect((colUnboosted.capabilityMask[idx] & CapabilityBit.CURATED_PREFERRED) !== 0).toBe(false);

    const policy = compileSaliencePolicy({
      tripDna: createDefaultTripDna(['Anniversary'], 0.45),
      constitution: { goals: ['Anniversary'], pace: 45 },
      viewMode: 'advisor_pro',
    });

    const baseEval = evaluateRelationalCascade(colUnboosted, policy);
    const boostedEval = evaluateRelationalCascade(colCurated, policy, {
      agencySalienceBoost: 1.5,
    });
    expect(boostedEval.evaluations[idx].score).toBeGreaterThan(baseEval.evaluations[idx].score);
  });

  it('decodes raw multi-segment Sabre / Amadeus / Travelport GDS PNRs into structured TripDock segments', () => {
    const decoded = decodeRawGdsPnr(SAMPLE_SABRE_PNR);
    expect(decoded.locator).toBe('OAS74K');
    expect(decoded.sourceSystem).toBe('Sabre');
    expect(decoded.passengers.length).toBe(2);
    expect(decoded.passengers[0]).toEqual({ index: '1.1', lastName: 'SMITH', firstName: 'JOHN' });
    expect(decoded.segments.length).toBe(2);

    const air = decoded.segments[0];
    expect(air.kind).toBe('air');
    expect(air.flightOrCode).toBe('AA 104');
    expect(air.bookingClass).toBe('J');
    expect(air.routeOrCity).toBe('JFK → FCO');
    expect(air.passengerCount).toBe(2);

    const hotel = decoded.segments[1];
    expect(hotel.kind).toBe('villa');
    expect(hotel.carrierOrChain).toBe('MC');
    expect(hotel.pnrLocator).toBe('MVC9921');
    expect(hotel.tripDockSegment.checkIn).toBe('2027-05-15');
    expect(hotel.tripDockSegment.checkOut).toBe('2027-05-20');
  });

  it('computes agency commission, host splits (80/20 vs 90/10), planning fees, and exports QuickBooks/Xero CSV', () => {
    const maui = TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'];
    const segs: TripDockSegment[] = [
      {
        segmentId: 'seg-adv-1',
        itemId: maui.id,
        title: maui.title,
        vertical: maui.vertical,
        location: maui.location,
        region: maui.region,
        imageUrl: maui.imageUrl,
        tierName: '1BR Oceanview',
        adults: 2,
        children: 0,
        checkIn: '2027-05-15',
        checkOut: '2027-05-20',
        refundable: true,
        price: 3000,
        effectiveCost: 2400,
        status: 'confirmed',
        pnr: 'MVC9921',
      },
    ];

    const l80 = computeAdvisorLedger({
      tripDock: segs,
      itemsById: TRAVEL_CATALOG_BY_ID,
      hostSplitPercent: 80,
      planningFeeUsd: 450,
    });
    const l90 = computeAdvisorLedger({
      tripDock: segs,
      itemsById: TRAVEL_CATALOG_BY_ID,
      hostSplitPercent: 90,
      planningFeeUsd: 450,
    });

    expect(l80.totalGrossUsd).toBe(3000);
    expect(l80.totalCommissionUsd).toBeGreaterThan(0);
    expect(l90.totalAdvisorNetUsd).toBeGreaterThan(l80.totalAdvisorNetUsd);
    expect(l80.totalAdvisorNetUsd + l80.totalHostShareUsd).toBe(l80.totalCommissionUsd + 450);

    const csv = exportAdvisorLedgerCsv(l80);
    expect(csv).toContain('SegmentID,Title,PNR,GrossClientUSD');
    expect(csv).toContain('MVC9921');
    expect(csv).toContain('PLANNING-FEE');
  });
});
