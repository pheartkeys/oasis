import { describe, expect, it } from 'vitest';
import { TRAVEL_CATALOG } from '../data/catalog';
import {
  computeMultiOriginConvergence,
  computeVillaBedroomEquity,
} from '../services/convergenceAndEquity';
import {
  compileAnonymousRoomRule,
  computeFairnessLedger,
  isItemMaskedForUser,
  resolveGroupDeadlock,
} from '../services/groupMediator';
import {
  authorizeTravelerSplitShare,
  createGroupSplitPaySession,
  finalizeGroupSplitPaySession,
  revalidateAndHoldSegments,
} from '../services/orderOrchestrator';
import type { TripDockSegment } from '../types/oasis';

describe('Phase 3C — Neutral Group Mediator ("Shuttle Diplomacy") & Surprise Masking', () => {
  it('enforces strictest anonymous budget cap with ZERO identity leakage', () => {
    const policy = compileAnonymousRoomRule([
      {
        submissionId: 's1',
        userId: 'secret-user-sarah-123',
        maxPerNightUsd: 450,
        maxTotalBudgetUsd: 4200,
        createdAt: 1,
      },
      {
        submissionId: 's2',
        userId: 'secret-user-marcus-456',
        maxPerNightUsd: 220,
        maxTotalBudgetUsd: 2400,
        restWindowNote: 'Need 2h afternoon downtime',
        createdAt: 2,
      },
    ]);

    expect(policy.effectiveMaxPerNightUsd).toBe(220);
    expect(policy.effectiveMaxTotalBudgetUsd).toBe(2400);
    expect(policy.summaryLabel).toContain('Group Comfort Cap: $220/nt');
    // Zero submitter identity leakage anywhere in serialized public policy
    const serialized = JSON.stringify(policy);
    expect(serialized).not.toContain('sarah');
    expect(serialized).not.toContain('marcus');
    expect(serialized).not.toContain('secret-user');
  });

  it('masks +surprise_element tiles for target recipients until reveal or organizer unlock', () => {
    const t0 = 1_700_000_000_000;
    const masks = [
      {
        maskId: 'm1',
        itemId: 'hero-alaskan-glacier-cruise',
        label: '40th Birthday Surprise',
        hiddenFromUserIds: ['peer-sarah'],
        revealAtMs: t0 + 86_400_000,
        organizerUnlocked: false,
      },
    ];

    expect(isItemMaskedForUser('hero-alaskan-glacier-cruise', 'peer-sarah', masks, t0)).toBe(true);
    expect(isItemMaskedForUser('hero-alaskan-glacier-cruise', 'user-local', masks, t0)).toBe(false);
    // Past reveal timestamp -> unmasked automatically
    expect(
      isItemMaskedForUser('hero-alaskan-glacier-cruise', 'peer-sarah', masks, t0 + 90_000_000),
    ).toBe(false);
  });

  it('computes Fairness Ledger turn-taking boosts and generates Pareto Bridge + Split-and-Rejoin tracks', () => {
    const segs: TripDockSegment[] = [
      {
        segmentId: 'seg-1',
        itemId: 'mvc-maui-ocean-club',
        title: 'Maui',
        vertical: 'resort',
        location: 'Maui',
        region: 'Pacific',
        imageUrl: '',
        tierName: '1BR',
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
        segmentId: 'seg-2',
        itemId: 'hero-alaskan-glacier-cruise',
        title: 'Alaska',
        vertical: 'cruise',
        location: 'Alaska',
        region: 'Alaska',
        imageUrl: '',
        tierName: 'Suite',
        adults: 2,
        children: 0,
        checkIn: '2027-03-20',
        checkOut: '2027-03-27',
        refundable: true,
        price: 4280,
        effectiveCost: 3490,
        status: 'pinned',
      },
    ];

    const ledger = computeFairnessLedger({
      members: [
        { userId: 'u1', name: 'Sarah' },
        { userId: 'u2', name: 'Marcus' },
      ],
      anchorWinnersBySegment: { 'seg-1': 'u1', 'seg-2': 'u1' },
      pinnedSegments: segs,
    });

    const sarah = ledger.find((e) => e.userId === 'u1')!;
    const marcus = ledger.find((e) => e.userId === 'u2')!;
    expect(sarah.anchorsWon).toBe(2);
    expect(marcus.anchorsWon).toBe(0);
    expect(marcus.nextDayBoostMultiplier).toBeGreaterThan(sarah.nextDayBoostMultiplier);

    const plan = resolveGroupDeadlock({
      catalog: TRAVEL_CATALOG,
      policy: compileAnonymousRoomRule([]),
      memberNames: ['Sarah', 'Marcus', 'Alex'],
    });
    expect(plan.paretoBridgeItemIds.length).toBeGreaterThanOrEqual(2);
    expect(plan.splitAndRejoinBlock.rejoinAnchor.venue).toBeTruthy();
    expect(plan.blindTieBreaker.winnerItemId).toBe(plan.paretoBridgeItemIds[0]);
  });
});

describe('Phase 3C — Multi-Origin Convergence, MVC Villa Equity & Atomic Split-Pay Holds', () => {
  it('scores multi-origin <= 90m arrival spread and computes fair bedroom equity + asymmetric family subsidies', () => {
    const conv = computeMultiOriginConvergence(
      [
        { userId: 'u1', name: 'You', originAirport: 'JFK' },
        { userId: 'u2', name: 'Sarah', originAirport: 'ORD' },
        { userId: 'u3', name: 'Marcus', originAirport: 'AUS' },
      ],
      'Maui',
      0,
    );
    expect(conv.spreadMinutes).toBeLessThanOrEqual(90);
    expect(conv.optimalConvergence).toBe(true);
    expect(conv.sharedTransferEligible).toBe(true);
    expect(conv.priorityBoost).toBeGreaterThan(1.2);

    const equity = computeVillaBedroomEquity({
      totalStayCostUsd: 3050,
      assignments: [
        { userId: 'u1', name: 'Couple A', roomTier: 'master_king' },
        { userId: 'u2', name: 'Couple B', roomTier: 'guest_queen' },
        { userId: 'u3', name: 'Solo C', roomTier: 'lockoff_studio' },
      ],
    });
    expect(equity.reduce((acc, e) => acc + e.amountUsd, 0)).toBe(3050);
    expect(equity[0].amountUsd).toBeGreaterThan(equity[1].amountUsd);
    expect(equity[1].amountUsd).toBeGreaterThan(equity[2].amountUsd);

    const subsidy = computeVillaBedroomEquity({
      totalStayCostUsd: 3000,
      nonVillaGroupCostUsd: 1200,
      asymmetricSponsorSubsidy: true,
      assignments: [
        { userId: 'gp', name: 'Grandparents', roomTier: 'master_king', isSponsor: true },
        { userId: 'k1', name: 'Adult Kid 1', roomTier: 'guest_queen' },
        { userId: 'k2', name: 'Adult Kid 2', roomTier: 'lockoff_studio' },
      ],
    });
    expect(subsidy[0].amountUsd).toBe(3000);
    expect(subsidy[1].amountUsd).toBe(600);
    expect(subsidy[2].amountUsd).toBe(600);
  });

  it('issues group split-pay holds atomically only when all shares authorize before hold expiration', async () => {
    const now = 1_700_000_000_000;
    const holds = await revalidateAndHoldSegments(
      [
        {
          segmentId: 'seg-split',
          itemId: 'mvc-maui-ocean-club',
          title: 'Maui Ocean Club',
          vertical: 'resort',
          location: 'Maui',
          region: 'Pacific',
          imageUrl: '',
          tierName: '2BR Lock-Off',
          adults: 4,
          children: 0,
          checkIn: '2027-03-14',
          checkOut: '2027-03-19',
          refundable: true,
          price: 3850,
          effectiveCost: 1200,
          status: 'pinned',
        },
      ],
      { now },
    );

    let session = createGroupSplitPaySession({
      holds,
      mode: 'bedroom_equity',
      participants: [
        { userId: 'u1', name: 'You', weight: 1.35 },
        { userId: 'u2', name: 'Sarah', weight: 1.0 },
      ],
      nowMs: now,
      holdDurationSec: 600,
    });

    // Partial authorization -> cannot issue yet
    session = authorizeTravelerSplitShare(session, 'u1', '1111');
    const partialRes = finalizeGroupSplitPaySession(session, now + 10_000);
    expect(partialRes.ok).toBe(false);
    expect(partialRes.reason).toContain('Sarah');

    // Expired hold -> releases cleanly with $0 captured
    const expiredRes = finalizeGroupSplitPaySession(session, now + 700_000);
    expect(expiredRes.ok).toBe(false);
    expect(expiredRes.session.status).toBe('expired_released');

    // All shares authorized before expiry -> issues atomically!
    session = authorizeTravelerSplitShare(session, 'u2', '2222');
    const okRes = finalizeGroupSplitPaySession(session, now + 20_000);
    expect(okRes.ok).toBe(true);
    expect(okRes.session.status).toBe('issued');
    expect(okRes.pnrs).toHaveLength(1);
  });
});
