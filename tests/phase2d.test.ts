import { describe, expect, it } from 'vitest';
import { buildSpatialTreemapLayout } from '../src/core/treemapLayout';
import { TRAVEL_CATALOG, TRAVEL_CATALOG_BY_ID } from '../src/data/catalog';
import {
  parseConfirmationEmailOrPnr,
  parseIcsCalendar,
  parseSavedPlaces,
  parseSocialInspiration,
} from '../src/services/ingestionService';
import {
  burnAboundPointsFifo,
  computeLoyaltyEffectiveCost,
  evaluateBonvoyTradeDilution,
} from '../src/services/loyaltyEngine';
import { evaluateProactiveWatchers } from '../src/services/proactiveWatchers';
import { ABOUND_TIER_RULES } from '../src/services/splitStayArbitrage';
import type { AboundTier, TripDnaState, TripDockSegment } from '../src/types/oasis';

describe('Phase 2D — Multi-Channel Ingestion (Social, PNR, .ics, Saved Places)', () => {
  it('extracts social URLs, confirmation email PNRs, .ics busy windows, and CSV/JSON saved places', () => {
    const social = parseSocialInspiration(
      'https://www.instagram.com/reel/kyoto-ryokan-zen $1,890',
      'Kyoto Zen Ryokan',
    );
    expect(social.sourceAttribution).toBe('Instagram');
    expect(social.region).toBe('Asia');
    expect(social.price).toBe(1890);
    expect(social.isSocialImport).toBe(true);

    const pnrRes = parseConfirmationEmailOrPnr(
      "Marriott's Maui Ocean Club Confirmation #MVC9482\nCheck-In: 2027-03-14 Check-Out: 2027-03-19\nTotal: $195",
    );
    expect(pnrRes.segment.pnr).toBe('MVC9482');
    expect(pnrRes.segment.status).toBe('confirmed');
    expect(pnrRes.detectedRegion).toBe('Pacific');

    const ics = parseIcsCalendar(`BEGIN:VCALENDAR
BEGIN:VEVENT
DTSTART:20270316T140000Z
DTEND:20270317T180000Z
SUMMARY:Board Keynote
END:VEVENT
END:VCALENDAR`);
    expect(ics).toHaveLength(1);
    expect(ics[0].startDate).toBe('2027-03-16');
    expect(ics[0].summary).toBe('Board Keynote');

    const csvPlaces = parseSavedPlaces(`Name,Location,Category\nOsteria Positano,Amalfi Italy,Culinary`);
    expect(csvPlaces).toHaveLength(1);
    expect(csvPlaces[0].title).toBe('Osteria Positano');
    expect(csvPlaces[0].region).toBe('Mediterranean');
  });
});

describe('Phase 2D — 7-Tier MVC Abound Rules, FIFO Burn Order & Effective Cost', () => {
  it('enforces strict FIFO bucket burn order: Holding -> Banked -> Current -> Borrowed', () => {
    const burn = burnAboundPointsFifo(4200, {
      holdingAccount: 500,
      bankedExpiring: 1000,
      currentUseYear: 2000,
      borrowableNextYear: 1500,
    });

    expect(burn.usedFromHolding).toBe(500);
    expect(burn.usedFromBanked).toBe(1000);
    expect(burn.usedFromCurrent).toBe(2000);
    expect(burn.usedFromBorrowed).toBe(700);
    expect(burn.totalCovered).toBe(4200);
    expect(burn.shortfall).toBe(0);
    expect(burn.maintenanceOpportunityCostUsd).toBe(Math.round(4200 * 0.8148));
  });

  it('defines all 7 Abound benefit tiers with linked Bonvoy status, discounts, banking deadlines, and Bonvoy dilution warnings', () => {
    const tiers: AboundTier[] = [
      'Owner',
      'Select',
      'Executive',
      'Presidential',
      'Chairmans_Club',
      'Reserve',
      'Pinnacle',
    ];
    expect(tiers.every((t) => Boolean(ABOUND_TIER_RULES[t]))).toBe(true);
    expect(ABOUND_TIER_RULES.Owner.linkedBonvoyStatus).toBe('Bonvoy_Gold');
    expect(ABOUND_TIER_RULES.Executive.linkedBonvoyStatus).toBe('Bonvoy_Platinum');
    expect(ABOUND_TIER_RULES.Pinnacle.linkedBonvoyStatus).toBe('Bonvoy_Titanium');
    expect(ABOUND_TIER_RULES.Owner.ownerCashDiscountPct).toBe(25);
    expect(ABOUND_TIER_RULES.Pinnacle.ownerCashDiscountPct).toBe(50);
    expect(ABOUND_TIER_RULES.Pinnacle.bankingDeadlineDaysBeforeEnd).toBe(14);

    const dilutionOwner = evaluateBonvoyTradeDilution('Owner');
    expect(dilutionOwner.dilutionPct).toBeGreaterThan(40);
    expect(dilutionOwner.warningMessage).toMatch(/dilutes/i);

    const maui = TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'];
    const breakdown = computeLoyaltyEffectiveCost(
      maui,
      {
        cards: ['Chase Sapphire Reserve'],
        hotelStatus: 'Bonvoy Platinum',
        airlineStatus: 'United Gold',
        freeNightAwards: 1,
        annualCreditsRemaining: 300,
        pointsBalance: 185000,
      },
      {
        overlayId: 'partner:mvc_abound',
        memberTier: 'Executive',
        linkedHotelTier: 'Bonvoy_Platinum',
        useYearEnd: '2027-12-31',
        pointBuckets: { holdingAccount: 500, bankedExpiring: 1000, currentUseYear: 5000 },
        canvasScope: 'open_market_plus_member',
      },
    );
    expect(breakdown.effectiveCost).toBeLessThan(breakdown.rawPrice);
    expect(breakdown.fifoBurn?.usedFromHolding).toBe(500);
  });

  it('re-buckets Effective Cost X-axis and supports Open Market vs Member Portfolio Only canvas scope', () => {
    const allMarket = buildSpatialTreemapLayout({
      requestId: 10,
      items: TRAVEL_CATALOG,
      xAxis: 'effectiveCost',
      yAxis: 'rating',
      effectiveCostMode: true,
      searchMode: 'reflow',
      parsedIntent: null,
      constitution: { goals: ['Anniversary'], pace: 35 },
      scopedRegion: null,
      canvasScope: 'open_market_plus_member',
      partnerOverlayActive: true,
    });

    const memberOnly = buildSpatialTreemapLayout({
      requestId: 11,
      items: TRAVEL_CATALOG,
      xAxis: 'effectiveCost',
      yAxis: 'rating',
      effectiveCostMode: true,
      searchMode: 'reflow',
      parsedIntent: null,
      constitution: { goals: ['Anniversary'], pace: 35 },
      scopedRegion: null,
      canvasScope: 'member_portfolio_only',
      partnerOverlayActive: true,
    });

    expect(allMarket.totalItems).toBe(TRAVEL_CATALOG.length);
    expect(memberOnly.totalItems).toBeGreaterThan(10);
    expect(memberOnly.totalItems).toBeLessThan(allMarket.totalItems);
    expect(memberOnly.rectsById['mvc-maui-ocean-club']).toBeDefined();
    expect(memberOnly.rectsById['mvc-maui-ocean-club'].scoreReasons[0]).toMatch(/Abound Villa/i);
  });
});

describe('Phase 2D — Proactive Concierge Watchers (Banking Cliff, Holding Rescue, Re-Pricing, Price Drop)', () => {
  it('triggers Banking Cliff (<=30d), Holding Account Rescue, 60d Re-Price, and Refundable Price-Drop alerts', () => {
    // Chairmans_Club has a 60-day banking deadline before useYearEnd (2027-12-31 -> deadline 2027-11-01)
    // Pick "now" = 2027-10-27 (5 days before banking cliff -> urgent!)
    const nowMs = Date.parse('2027-10-27T12:00:00Z');

    const tripDna: TripDnaState = {
      velocityMode: 'campaign',
      scarcityAnchor: 'club_or_villa_window',
      activeTraits: ['vacation_ownership', 'points_loyalty'],
      partnerOverlays: [
        {
          overlayId: 'partner:mvc_abound',
          memberTier: 'Chairmans_Club',
          linkedHotelTier: 'Bonvoy_Titanium',
          useYearEnd: '2027-12-31',
          pointBuckets: {
            holdingAccount: 800,
            currentUseYear: 6200,
          },
          canvasScope: 'open_market_plus_member',
        },
      ],
      tripConstitution: { goals: ['Anniversary'], pace: 0.4 },
    };

    const dock: TripDockSegment[] = [
      {
        segmentId: 'seg-watch-1',
        itemId: 'hero-alaskan-glacier-cruise', // priceHistory starts at 4620, ends at 4280 (-$340 drop!)
        title: 'Alaskan Glacier Voyage Balcony Suite',
        vertical: 'cruise',
        location: 'Alaska',
        region: 'Alaska',
        imageUrl: '',
        tierName: 'Deluxe Veranda Suite',
        adults: 2,
        children: 0,
        checkIn: '2027-11-25', // 29 days out -> within 60d last-minute discount window
        checkOut: '2027-12-02',
        refundable: true,
        price: 4280,
        effectiveCost: 3490,
        status: 'confirmed',
      },
    ];

    const alerts = evaluateProactiveWatchers({
      tripDna,
      tripDock: dock,
      catalogById: TRAVEL_CATALOG_BY_ID,
      nowMs,
    });

    const kinds = alerts.map((a) => a.kind);
    expect(kinds).toContain('banking_cliff');
    expect(kinds).toContain('holding_rescue');
    expect(kinds).toContain('last_minute_reprice');
    expect(kinds).toContain('price_drop_recapture');

    const cliff = alerts.find((a) => a.kind === 'banking_cliff');
    expect(cliff?.severity).toBe('urgent');
  });
});
