import { describe, expect, it } from 'vitest';
import { TRAVEL_CATALOG } from '../data/catalog';
import { AttentionGovernor } from '../intelligence/attentionGovernor';
import { evaluateDisruptionAndSynthesizeAudibles } from '../services/audibleEngine';
import { OfflineVaultService } from '../services/offlineVault';
import { buildOnTripTimeline } from '../services/onTripEngine';
import type { ProactiveWatcherAlert } from '../services/proactiveWatchers';
import { useConciergeStore } from '../store/conciergeStore';
import { useOasisStore } from '../store/oasisStore';

describe('Phase 4B — Mobile Now-Locked, Offline Pass/CRDT Vault & Ripple-Aware Disruption Audibles', () => {
  it('caches LOD 0-2B QR passes and route geometry for offline access and reconciles queued CRDT mutations in order', () => {
    const vault = new OfflineVaultService();
    const timeline = buildOnTripTimeline({
      nowMinute: 9 * 60 + 5,
      tripDock: [],
      catalog: TRAVEL_CATALOG,
      constitution: { goals: ['Anniversary', 'Culinary'], pace: 40 },
    });

    const cached = vault.cacheActiveTrip('room-offline-test', timeline.anchors, 10_000);
    expect(cached.passes.length).toBe(timeline.anchors.length);
    expect(cached.routePoints.length).toBe(timeline.anchors.length);

    const villaPass = vault.getCachedPass('room-offline-test', 'mvc-maui-ocean-club');
    expect(villaPass).not.toBeNull();
    expect(villaPass!.pnr).toBe('MVC8842');
    expect(villaPass!.localTaxiAddress).toContain('Lahaina');

    // Enqueue offline CRDT edits out of causal order
    vault.enqueueOfflineMutation({ kind: 'comment', itemId: 'mvc-maui-ocean-club', payload: { text: 'Checked in!' } }, 2000);
    vault.enqueueOfflineMutation({ kind: 'vote', itemId: 'mvc-maui-ocean-club', payload: { vote: 'upvote' } }, 1000);
    vault.enqueueOfflineMutation({ kind: 'checkin', itemId: 'ontrip-villa-checkin', payload: { room: '402' } }, 3000);
    expect(vault.getPendingMutations().length).toBe(3);

    const appliedKinds: string[] = [];
    const res = vault.reconcileOfflineQueue((m) => appliedKinds.push(m.kind));
    expect(res.reconciledCount).toBe(3);
    expect(appliedKinds).toEqual(['vote', 'comment', 'checkin']);
    expect(vault.getPendingMutations().length).toBe(0);
  });

  it('propagates 3 downstream schedule collisions, bypasses ambient <=2 cap in AttentionGovernor, and synthesizes 2 Audibles < 5s', () => {
    const timeline = buildOnTripTimeline({
      nowMinute: 9 * 60 + 5,
      tripDock: [],
      catalog: TRAVEL_CATALOG,
      constitution: { goals: ['Anniversary', 'Culinary'], pace: 40 },
    });

    const plan = evaluateDisruptionAndSynthesizeAudibles({
      kind: 'flight_delay_2h45',
      anchors: timeline.anchors,
      catalog: TRAVEL_CATALOG,
      constitution: { goals: ['Anniversary', 'Culinary'], pace: 40 },
      nowMs: 50_000,
    });

    expect(plan.collisions.length).toBeGreaterThanOrEqual(3);
    expect(plan.audibles.length).toBe(2);
    expect(plan.audibles[0].strategy).toBe('continuity');
    expect(plan.audibles[1].strategy).toBe('pivot');
    expect(plan.synthesisLatencyMs).toBeLessThan(5000);
    expect(plan.compensationClaim.eligible).toBe(true);
    expect(plan.compensationClaim.estimatedCompensationUsd).toBeGreaterThan(0);

    // AttentionGovernor MUST pass critical schedule collision immediately even alongside 3 ambient pills
    const gov = new AttentionGovernor();
    const ambient: ProactiveWatcherAlert[] = [
      { id: 'amb-1', kind: 'banking_cliff', severity: 'urgent', title: 'Banking Cliff', summary: 's', actionLabel: 'Act' },
      { id: 'amb-2', kind: 'price_drop_recapture', severity: 'opportunity', title: 'Price Drop', summary: 's', actionLabel: 'Act' },
      { id: 'amb-3', kind: 'churn_61d', severity: 'info', title: '61d Churn', summary: 's', actionLabel: 'Act' },
    ];
    const gated = gov.gateAmbientAlerts([plan.criticalWatcherAlert, ...ambient], { nowMs: 50_000 });
    expect(gated[0].id).toBe(plan.criticalWatcherAlert.id);
    expect(gated[0].isCriticalBypass).toBe(true);
    // 1 critical bypass + at most 2 ambient pills = 3 total
    expect(gated.filter((g) => !g.isCriticalBypass).length).toBeLessThanOrEqual(2);
  });

  it('shifts SaliencePolicyVector to crisis_triage on disruption, blocks paid Audible B behind Tier 3 Gate, and stages EU261/DOT claim', () => {
    const oasis = useOasisStore.getState();
    const plan = oasis.triggerDisruption('flight_delay_2h45');

    const afterTrigger = useOasisStore.getState();
    expect(afterTrigger.saliencePolicy.runwayMode).toBe('crisis_triage');
    expect(afterTrigger.saliencePolicy.portfolioQuotas.opportunityProbeRatio).toBeLessThanOrEqual(0.05);
    expect(afterTrigger.activeDisruption?.disruptionId).toBe(plan.disruptionId);

    // EU261/DOT compensation draft auto-staged in Concierge Comms
    const drafts = useConciergeStore.getState().drafts;
    expect(drafts.some((d) => d.actionKind === 'eu261_claim_draft')).toBe(true);

    // Audible B carries +$145 fare delta -> MUST block behind Tier 3 Human Confirmation Gate!
    const paidRes = useOasisStore
      .getState()
      .applyAudiblePlan('audible_b', { callerSource: 'mcp_drive' });
    expect(paidRes.ok).toBe(false);
    expect(paidRes.status).toBe('tier3_blocked');
    expect(useConciergeStore.getState().pendingTier3).not.toBeNull();

    // Reject Tier 3 modal cleanly and execute $0-delta Audible A atomically
    useConciergeStore.getState().resolveTier3Gate(false);
    const freeRes = useOasisStore.getState().applyAudiblePlan('audible_a', { callerSource: 'human_ui' });
    expect(freeRes.ok).toBe(true);
    expect(freeRes.status).toBe('applied');
    expect(useOasisStore.getState().appliedAudibleId).toBe('audible_a');

    // Clean up for subsequent tests
    useOasisStore.getState().clearDisruption();
    useOasisStore.getState().setViewMode('planning');
  });
});
