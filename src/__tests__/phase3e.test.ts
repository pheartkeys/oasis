import { describe, expect, it } from 'vitest';
import { OasisWatcherDaemon } from '../../electron/watchers/watcherDaemon';
import { createOasisMcpBridge } from '../core/mcpBridge';
import { createDefaultTripDna } from '../core/tripDna';
import { TRAVEL_CATALOG_BY_ID } from '../data/catalog';
import { evaluateAutonomyGate } from '../services/autonomyGates';
import {
  advanceVoiceHoldSession,
  buildConciergeEmailTemplate,
  buildTraitVerificationQueue,
  startVoiceHoldSession,
} from '../services/outboundCommsService';
import { useConciergeStore } from '../store/conciergeStore';
import { useOasisStore } from '../store/oasisStore';
import type { TripDockSegment } from '../types/oasis';

describe('Phase 3E — Strict Tier 1-3 Autonomy Gates (Voice & MCP Drive Mode Cannot Bypass Tier 3)', () => {
  it('auto-executes Tier 1, stages Tier 2 for 1-tap approval, and strictly blocks Tier 3 from Voice and MCP Drive Mode', () => {
    const t1 = evaluateAutonomyGate({
      actionKind: 'hold_queue_wait',
      callerSource: 'mcp_drive',
    });
    expect(t1.tier).toBe(1);
    expect(t1.allowed).toBe(true);
    expect(t1.status).toBe('auto_executed');

    const t2Draft = evaluateAutonomyGate({
      actionKind: 'mvc_room_continuity_email',
      callerSource: 'mcp_drive',
    });
    expect(t2Draft.tier).toBe(2);
    expect(t2Draft.allowed).toBe(false);
    expect(t2Draft.status).toBe('staged_for_1tap_approval');

    const t2Approved = evaluateAutonomyGate({
      actionKind: 'mvc_room_continuity_email',
      callerSource: 'human_ui',
      humanExplicitClick: true,
    });
    expect(t2Approved.allowed).toBe(true);

    // Tier 3 MUST block even when callerSource is mcp_drive or voice!
    for (const caller of ['mcp_drive', 'voice', 'watcher_daemon'] as const) {
      const blocked = evaluateAutonomyGate({
        actionKind: 'abound_banking_election',
        callerSource: caller,
        humanExplicitClick: true, // Non-human callers CANNOT forge humanExplicitClick!
      });
      expect(blocked.tier).toBe(3);
      expect(blocked.allowed).toBe(false);
      expect(blocked.requiresTier3Modal).toBe(true);
      expect(blocked.status).toBe('blocked_tier3_gate');
    }

    // Via MCP bridge in Drive Mode: stage_outbound_comms opens Tier 3 gate & MCP cannot self-approve
    const bridge = createOasisMcpBridge();
    bridge.set_agent_execution_mode({ mode: 'drive' });
    const stageRes = bridge.stage_outbound_comms({
      itemId: 'mvc-maui-ocean-club',
      channel: 'email',
      actionKind: 'pnr_cancellation',
      recipient: 'reservations@resort.example',
      subject: 'Cancel PNR',
      body: 'Cancel reservation',
    });
    expect(stageRes.ok).toBe(false);
    expect(stageRes.status).toBe('blocked_tier3_gate');
    expect(useConciergeStore.getState().pendingTier3).not.toBeNull();

    const mcpSelfApprove = bridge.approve_tier3_gate({ approved: true });
    expect(mcpSelfApprove.ok).toBe(false);
    expect(mcpSelfApprove.reason).toMatch(/explicit human UI click required/i);

    // Human UI resolution clears the modal cleanly
    useConciergeStore.getState().resolveTier3Gate(false);
    expect(useConciergeStore.getState().pendingTier3).toBeNull();
  });
});

describe('Phase 3E — Hold-Queue Warm Transfer, Concierge Templates & Trait Verification Progression', () => {
  it('transitions voice hold-queue cleanly through dialing -> on_hold -> human_agent_connected -> human_taken_over -> completed', () => {
    let call = startVoiceHoldSession({
      itemId: 'hero-alaskan-glacier-cruise',
      vendorName: 'Alaska Air Irregular Ops',
      phoneNumber: '+1-800-555-0199',
      purpose: 'Wait on airline hold & protect cruise embarkation',
      now: 1000,
    });
    expect(call.state).toBe('dialing');

    call = advanceVoiceHoldSession(call, 'enter_hold', 2000);
    expect(call.state).toBe('on_hold');

    call = advanceVoiceHoldSession(call, 'agent_connected', 3000);
    expect(call.state).toBe('human_agent_connected');
    expect(call.transcript.some((l) => l.text.includes('Live Human Agent Connected'))).toBe(true);

    call = advanceVoiceHoldSession(call, 'take_over', 4000);
    expect(call.state).toBe('human_taken_over');
    expect(call.takenOverAt).toBe(4000);

    call = advanceVoiceHoldSession(call, 'complete', 5000);
    expect(call.state).toBe('completed');
  });

  it('generates Allergy Chef Brief offline cards and progresses trait-triggered accessibility/pet verification badges', () => {
    const maui = TRAVEL_CATALOG_BY_ID['mvc-maui-ocean-club'];
    const allergyDraft = buildConciergeEmailTemplate('allergy_chef_brief_email', maui);
    expect(allergyDraft.tier).toBe(2);
    expect(allergyDraft.localLanguageCard).toContain('OFFLINE ALLERGY CARD');

    const tasks = buildTraitVerificationQueue(
      ['accessibility_care_family', 'pets_cargo_gear'],
      maui,
    );
    expect(tasks).toHaveLength(2);
    expect(tasks.every((t) => t.status === 'pending_check')).toBe(true);

    // Sync into conciergeStore and complete verification -> Verified by Concierge
    useOasisStore.getState().setTripDna({
      ...createDefaultTripDna(),
      activeTraits: ['accessibility_care_family', 'pets_cargo_gear'],
    });
    useConciergeStore.getState().syncTraitVerifications(maui);
    const syncedTask = useConciergeStore
      .getState()
      .verificationTasks.find((t) => t.itemId === maui.id);
    expect(syncedTask?.status).toBe('pending_check');

    useConciergeStore.getState().markVerificationComplete(syncedTask!.taskId);
    const updatedTask = useConciergeStore
      .getState()
      .verificationTasks.find((t) => t.taskId === syncedTask!.taskId);
    expect(updatedTask?.status).toBe('verified_by_concierge');
  });

  it('runs Lane 4 OasisWatcherDaemon to emit price-drop recapture and 61-day Abound watchlist sniper alerts', () => {
    const daemon = new OasisWatcherDaemon();
    const dock: TripDockSegment[] = [
      {
        segmentId: 'seg-daemon-1',
        itemId: 'hero-alaskan-glacier-cruise',
        title: 'Alaskan Glacier Voyage Balcony Suite',
        vertical: 'cruise',
        location: 'Alaska',
        region: 'Alaska',
        imageUrl: '',
        tierName: 'Deluxe Veranda Suite',
        adults: 2,
        children: 0,
        checkIn: '2027-06-15',
        checkOut: '2027-06-22',
        refundable: true,
        price: 4280,
        effectiveCost: 3490,
        status: 'confirmed',
      },
    ];

    const alerts = daemon.runTick({
      tripDna: createDefaultTripDna(),
      tripDock: dock,
      watchlistIds: ['mvc-maui-ocean-club'],
      catalogById: TRAVEL_CATALOG_BY_ID,
    });

    expect(alerts.some((a) => a.kind === 'price_drop_recapture')).toBe(true);
    expect(alerts.some((a) => a.id === 'sniper-abound-mvc-maui-ocean-club')).toBe(true);
    daemon.stop();
  });
});
