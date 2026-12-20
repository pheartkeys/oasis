import { describe, expect, it } from 'vitest';
import { TRAVEL_CATALOG_BY_ID } from '../src/data/catalog';
import { LIVE_OFFER_TTL_MS, TwoTierBookingGateway } from '../src/services/bookingGateway';
import {
  executeAtomicMultiSegmentIssue,
  revalidateAndHoldSegments,
  tokenizePaymentIsolated,
} from '../src/services/orderOrchestrator';
import { computeVillaSplitStayArbitrage } from '../src/services/splitStayArbitrage';
import type { TripDockSegment } from '../src/types/oasis';

describe('Phase 2C — Two-Tier LOD 3+ Live Offer Gateway', () => {
  it('triggers ZERO live calls for LOD 0, LOD 1, and LOD 2 browsing', async () => {
    const gw = new TwoTierBookingGateway();
    const item = TRAVEL_CATALOG_BY_ID['hero-alaskan-glacier-cruise'];

    expect(await gw.hydrateLiveOffers(item, 0)).toBeNull();
    expect(await gw.hydrateLiveOffers(item, 1)).toBeNull();
    expect(await gw.hydrateLiveOffers(item, 2)).toBeNull();
    expect(gw.getLiveFetchCount()).toBe(0);
  });

  it('hydrates on LOD 3+, enforces 5-minute TTL cache, and aborts cleanly on zoom-out', async () => {
    const gw = new TwoTierBookingGateway();
    const item = TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'];
    const t0 = 1_700_000_000_000;

    const first = await gw.hydrateLiveOffers(item, 3, { simulatedLatencyMs: 0, now: t0 });
    expect(first).not.toBeNull();
    expect(gw.getLiveFetchCount()).toBe(1);

    // Within 5-minute TTL -> served from cache (0 additional live fetches)
    const cached = await gw.hydrateLiveOffers(item, 4, {
      simulatedLatencyMs: 0,
      now: t0 + LIVE_OFFER_TTL_MS - 1000,
    });
    expect(cached?.verifiedAt).toBe(t0);
    expect(gw.getLiveFetchCount()).toBe(1);

    // Past 5-minute TTL -> refreshes live offer
    await gw.hydrateLiveOffers(item, 3, {
      simulatedLatencyMs: 0,
      now: t0 + LIVE_OFFER_TTL_MS + 5000,
    });
    expect(gw.getLiveFetchCount()).toBe(2);

    // AbortController cancels in-flight hydration cleanly on zoom-out
    const controller = new AbortController();
    const other = TRAVEL_CATALOG_BY_ID['hero-amalfi-gulfstream-g650'];
    const pending = gw.hydrateLiveOffers(other, 3, {
      signal: controller.signal,
      simulatedLatencyMs: 200,
    });
    controller.abort();
    await expect(pending).rejects.toThrow(/abort/i);
  });
});

describe('Phase 2C — Three-Ring MVC Abound Split-Stay Arbitrage', () => {
  it('computes accurate Sun-Thu Club Points vs Same-Resort Cash Bridge vs Bonvoy Bridge across tiers', () => {
    const maui = TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'];
    expect(maui.ring).toBe(1);
    expect(maui.aboundVilla?.villaLayouts).toEqual(['Studio', '1BR', '2BR Lock-Off']);

    const ownerOpts = computeVillaSplitStayArbitrage(maui, 'Owner', 1.0);
    const pinnacleOpts = computeVillaSplitStayArbitrage(maui, 'Pinnacle', 1.0);

    expect(ownerOpts).toHaveLength(3);
    const pure = ownerOpts[0];
    const cashBridgeOwner = ownerOpts[1];
    const cashBridgePinnacle = pinnacleOpts[1];
    const bonvoyBridge = ownerOpts[2];

    // Pure 7 nights = 5*425 + 2*700 = 2125 + 1400 = 3525 pts
    expect(pure.clubPointsRequired).toBe(3525);
    expect(pure.roomMoveRequired).toBe(false);

    // Cash bridge saves 1,400 Fri-Sat Club Points and Pinnacle (50% off) beats Owner (25% off)
    expect(cashBridgeOwner.clubPointsRequired).toBe(2125);
    expect(cashBridgeOwner.clubPointsSavedVsPure).toBe(1400);
    expect(cashBridgePinnacle.outOfPocketCash).toBeLessThan(cashBridgeOwner.outOfPocketCash);

    // Bonvoy weekend bridge uses 2 nights at Ritz-Carlton Maui (144k Bonvoy pts) + 2,125 Club pts
    expect(bonvoyBridge.clubPointsRequired).toBe(2125);
    expect(bonvoyBridge.bonvoyPointsRequired).toBe(144000);
    expect(bonvoyBridge.roomMoveRequired).toBe(true);
  });
});

describe('Phase 2C — 3-Stage Atomic Multi-Segment Checkout & Rollback', () => {
  const segments: TripDockSegment[] = [
    {
      segmentId: 'seg-a',
      itemId: 'mvc-maui-ocean-club',
      title: "Marriott's Maui Ocean Club",
      vertical: 'resort',
      location: 'Maui, Hawaii',
      region: 'Pacific',
      imageUrl: '',
      tierName: '1BR Oceanview Villa',
      adults: 2,
      children: 0,
      checkIn: '2027-03-14',
      checkOut: '2027-03-19',
      refundable: true,
      price: 3850,
      effectiveCost: 195,
      status: 'pinned',
    },
    {
      segmentId: 'seg-b',
      itemId: 'bonvoy-ritz-carlton-maui',
      title: 'The Ritz-Carlton Maui, Kapalua',
      vertical: 'hotel',
      location: 'Kapalua, Maui',
      region: 'Pacific',
      imageUrl: '',
      tierName: 'Ocean View King',
      adults: 2,
      children: 0,
      checkIn: '2027-03-19',
      checkOut: '2027-03-21',
      refundable: true,
      price: 1280,
      effectiveCost: 780,
      status: 'pinned',
    },
  ];

  it('enforces Tier 3 confirmation gate, PCI tok_oasis_* isolation, and full atomic rollback on partial failure', async () => {
    const holds = await revalidateAndHoldSegments(segments, {
      simulateDriftOnIndex: 1,
      driftAmount: 35,
    });
    expect(holds).toHaveLength(2);
    expect(holds[1].priceDrift).toBe(35);

    const token = tokenizePaymentIsolated({
      cardNumber: '4242-4242-4242-9876',
      expiry: '10/29',
      cvv: '999',
    });
    expect(token.token).toMatch(/^tok_oasis_/);
    expect(token.last4).toBe('9876');
    expect(JSON.stringify(token)).not.toContain('4242');

    // Tier 3 confirmation gate blocks without explicit humanConfirmed
    await expect(
      executeAtomicMultiSegmentIssue({
        holds,
        paymentToken: token,
        humanConfirmed: false,
      }),
    ).rejects.toThrow(/Tier 3/i);

    // Partial failure triggers complete rollback & voids prior leg
    const rollback = await executeAtomicMultiSegmentIssue({
      holds,
      paymentToken: token,
      humanConfirmed: true,
      simulatePartialFailure: true,
    });
    expect(rollback.ok).toBe(false);
    expect(rollback.confirmedSegments).toHaveLength(0);
    expect(rollback.voidedHolds).toHaveLength(2);
    expect(rollback.voidedHolds[0].reason).toMatch(/Auto-voided confirmed PNR/i);

    // Clean issuance succeeds atomically
    const issued = await executeAtomicMultiSegmentIssue({
      holds,
      paymentToken: token,
      humanConfirmed: true,
      simulatePartialFailure: false,
    });
    expect(issued.ok).toBe(true);
    expect(issued.confirmedSegments).toHaveLength(2);
    expect(issued.voidedHolds).toHaveLength(0);
  });
});
