import { describe, expect, it, beforeEach } from 'vitest';
import { OASIS_MCP_TOOLS, OasisMcpServer } from '../../electron/mcp/oasisMcpServer';
import { createOasisMcpBridge } from '../core/mcpBridge';
import { squarifyTile } from '../core/treemapLayout';
import {
  INITIAL_ADVISOR_PORTFOLIO,
  applyPortfolioIrregularOpsWave,
} from '../data/advisorPortfolio';
import { executeSupervisedAutopilotSignOff } from '../services/supervisedAutopilot';
import { useConciergeStore } from '../store/conciergeStore';
import { useOasisStore } from '../store/oasisStore';
import type { LayoutRect, TravelItem } from '../types/oasis';
import { computeMaxGridScale, countSubstantiallyVisibleCards } from '../utils/lod';
import { dispatchVoiceUtterance, matchReflexCommand } from '../voice/reflexGrammar';

describe('Phase 4D: Duty of Care Mission Control, Supervised Autopilot & v1.0 Voice/MCP Parity', () => {
  beforeEach(() => {
    useOasisStore.getState().resetAdvisorPortfolio();
    useOasisStore.getState().setViewMode('planning');
    useOasisStore.getState().setAdvisorSubView('closing_room');
    useOasisStore.getState().setAdvisorBackstageEnabled(true);
    useOasisStore.getState().clearDisruption();
    useConciergeStore.setState({ pendingTier3: null });
  });

  it('spikes disrupted client trips in irregular ops wave and honors >=4 tile Mission Control grid floor', () => {
    const base = INITIAL_ADVISOR_PORTFOLIO;
    expect(base.length).toBeGreaterThanOrEqual(12);

    const waved = applyPortfolioIrregularOpsWave(base);
    const criticalTrips = waved.filter((t) => t.severity === 'critical');
    const onTimeTrips = waved.filter((t) => t.severity === 'on_time');

    expect(criticalTrips.length).toBeGreaterThanOrEqual(3);
    expect(onTimeTrips.length).toBeGreaterThan(0);

    const minCriticalUrgency = Math.min(...criticalTrips.map((t) => t.urgencyWeight));
    const maxOnTimeUrgency = Math.max(...onTimeTrips.map((t) => t.urgencyWeight));
    expect(minCriticalUrgency).toBeGreaterThanOrEqual(4.1);
    expect(minCriticalUrgency).toBeGreaterThan(maxOnTimeUrgency * 3);

    // Lay out Mission Control mosaic and verify Phase 3F/3G >=4 tile computeMaxGridScale floor
    const containerW = 1280;
    const containerH = 680;
    const weighted = waved.map((trip) => ({
      item: { id: trip.tripId } as TravelItem,
      catalogIndex: 0,
      priorityScore: trip.urgencyWeight,
      scoreReasons: [trip.disruptionHeadline ?? trip.nextEventLabel],
      attributions: [],
      portfolioRole: 'core_fit' as const,
      isFeasible: true,
      matchesSearch: true,
    }));
    const cells = squarifyTile(weighted, 0, 0, containerW, containerH);
    const rects: LayoutRect[] = cells.map((cell) => ({
      id: cell.item.item.id,
      tileX: 0,
      tileY: 0,
      x: cell.cellX + 4,
      y: cell.cellY + 4,
      width: Math.max(40, cell.cellWidth - 8),
      height: Math.max(40, cell.cellHeight - 8),
      cellX: cell.cellX,
      cellY: cell.cellY,
      cellWidth: cell.cellWidth,
      cellHeight: cell.cellHeight,
      priorityScore: cell.item.priorityScore,
      scoreReasons: cell.item.scoreReasons,
      rank: 1,
      matchesSearch: true,
    }));

    const maxScale = computeMaxGridScale(
      containerW,
      containerH,
      { x: containerW / 2, y: containerH / 2 },
      rects,
      5,
    );
    const visibleAtCap = countSubstantiallyVisibleCards({
      viewportWidth: containerW,
      viewportHeight: containerH,
      focalWorldPoint: { x: containerW / 2, y: containerH / 2 },
      scale: maxScale,
      laidOutRects: rects,
    });
    expect(visibleAtCap).toBeGreaterThanOrEqual(4);
    expect(maxScale).toBeGreaterThan(0.5);
  });

  it('enforces advisor-pro-and-b2b Rule 4 in Supervised Autopilot (no autonomous dispatch, Tier 3 gate on paid deltas)', () => {
    const waved = applyPortfolioIrregularOpsWave(INITIAL_ADVISOR_PORTFOLIO);
    const chenTrip = waved.find((t) => t.tripId === 'client-chen-maui')!;
    expect(chenTrip.severity).toBe('critical');

    // 1. Automated callers (mcp_drive / watcher_daemon) MUST NEVER dispatch directly to clients
    const autoAttempt = executeSupervisedAutopilotSignOff({
      trip: chenTrip,
      audibleChoice: 'audible_a',
      callerSource: 'mcp_drive',
    });
    expect(autoAttempt.ok).toBe(false);
    expect(autoAttempt.status).toBe('awaiting_advisor_signoff');

    const daemonAttempt = executeSupervisedAutopilotSignOff({
      trip: chenTrip,
      audibleChoice: 'audible_a',
      callerSource: 'watcher_daemon',
    });
    expect(daemonAttempt.ok).toBe(false);
    expect(daemonAttempt.status).toBe('awaiting_advisor_signoff');

    // 2. Paid Audible B (fareDeltaUsd > 0) MUST route through Tier 3 Hard Human Gate even for human_ui
    expect(chenTrip.stagedRecovery.audibleBFareDeltaUsd).toBeGreaterThan(0);
    const paidAttempt = executeSupervisedAutopilotSignOff({
      trip: chenTrip,
      audibleChoice: 'audible_b',
      callerSource: 'human_ui',
    });
    expect(paidAttempt.ok).toBe(false);
    expect(paidAttempt.status).toBe('tier3_blocked');
    expect(useConciergeStore.getState().pendingTier3).not.toBeNull();
    expect(paidAttempt.updatedTrip?.stagedRecovery.approvalState).toBe('tier3_pending');

    // 3. $0-delta Audible A approved via explicit human_ui Advisor sign-off resolves trip cleanly
    const freeApproval = executeSupervisedAutopilotSignOff({
      trip: chenTrip,
      audibleChoice: 'audible_a',
      callerSource: 'human_ui',
    });
    expect(freeApproval.ok).toBe(true);
    expect(freeApproval.status).toBe('approved_and_dispatched');
    expect(freeApproval.updatedTrip?.severity).toBe('on_time');
    expect(freeApproval.updatedTrip?.stagedRecovery.approvalState).toBe('approved_and_dispatched');
  });

  it('matches and executes all 11 Phase 4 <50ms reflex voice commands', () => {
    const cases: Array<[string, string]> = [
      ['on-trip mode', 'SWITCH_ON_TRIP'],
      ['planning mode', 'SWITCH_PLANNING'],
      ['advisor mode', 'SWITCH_ADVISOR'],
      ['mission control', 'MISSION_CONTROL'],
      ['switch to map', 'SWITCH_TO_MAP'],
      ['switch to mosaic', 'SWITCH_TO_MOSAIC'],
      ['now locked', 'NOW_LOCKED'],
      ['client frontstage', 'CLIENT_FRONTSTAGE'],
      ['advisor backstage', 'ADVISOR_BACKSTAGE'],
      ['apply audible a', 'APPLY_AUDIBLE_A'],
      ['apply audible b', 'APPLY_AUDIBLE_B'],
    ];

    for (const [utterance, expectedAction] of cases) {
      const m = matchReflexCommand(utterance);
      expect(m.matched, `Expected "${utterance}" to match`).toBe(true);
      expect(m.action).toBe(expectedAction);
      expect(m.latencyMs).toBeLessThan(50);
    }

    dispatchVoiceUtterance('mission control');
    expect(useOasisStore.getState().viewMode).toBe('advisor_pro');
    expect(useOasisStore.getState().advisorSubView).toBe('mission_control');

    dispatchVoiceUtterance('client frontstage');
    expect(useOasisStore.getState().advisorBackstageEnabled).toBe(false);

    dispatchVoiceUtterance('advisor backstage');
    expect(useOasisStore.getState().advisorBackstageEnabled).toBe(true);
  });

  it('registers all 9 Phase 4 MCP tools and preserves un-bypassable approval gates over MCP', async () => {
    const server = new OasisMcpServer(async () => ({ ok: true }));
    const listResp = await server.handleJsonRpc({
      jsonrpc: '2.0',
      id: 42,
      method: 'tools/list',
    });
    const tools = (listResp?.result as { tools: typeof OASIS_MCP_TOOLS }).tools;
    const toolNames = new Set(tools.map((t) => t.name));

    const expectedPhase4Tools = [
      'set_view_mode',
      'toggle_vector_map',
      'set_now_locked',
      'simulate_disruption',
      'apply_audible',
      'toggle_advisor_backstage',
      'decode_gds_pnr',
      'get_mission_control_alerts',
      'approve_supervised_autopilot',
    ];
    for (const name of expectedPhase4Tools) {
      expect(toolNames.has(name), `Missing MCP tool ${name}`).toBe(true);
    }

    const bridge = createOasisMcpBridge();

    // View mode + Mission Control + Alerts
    const vmRes = bridge.set_view_mode({ mode: 'advisor_pro', advisorSubView: 'mission_control' });
    expect(vmRes.ok).toBe(true);
    expect(useOasisStore.getState().advisorSubView).toBe('mission_control');

    const alertsRes = bridge.get_mission_control_alerts();
    expect(alertsRes.ok).toBe(true);
    expect(alertsRes.totalClients).toBe(INITIAL_ADVISOR_PORTFOLIO.length);
    expect(alertsRes.alerts.length).toBeGreaterThan(0);

    // MCP approve_supervised_autopilot MUST NOT bypass Advisor UI Sign-Off
    const mcpAuto = bridge.approve_supervised_autopilot({
      tripId: 'client-vance-london',
      audibleChoice: 'audible_a',
    });
    expect(mcpAuto.ok).toBe(false);
    expect(mcpAuto.status).toBe('awaiting_advisor_signoff');

    // GDS PNR decoding over MCP
    const gdsRes = bridge.decode_gds_pnr({
      rawText: '1.1SMITH/JOHN\nAA 104 J 14MAY JFKFCO HK2 1730 0815+1\nHHL MC HK1 HNL 15MAY-20MAY',
      importToDock: true,
    });
    expect(gdsRes.ok).toBe(true);
    expect(gdsRes.decoded.segments.length).toBeGreaterThanOrEqual(2);
    expect(gdsRes.importedCount).toBe(gdsRes.decoded.segments.length);

    // Disruption + Paid Audible B over MCP MUST block behind Tier 3 gate
    const disRes = bridge.simulate_disruption({ kind: 'flight_delay_2h45' });
    expect(disRes.ok).toBe(true);
    expect(disRes.audibleCount).toBe(2);

    const paidAudible = bridge.apply_audible({ audibleId: 'audible_b' });
    expect(paidAudible.ok).toBe(false);
    expect(paidAudible.status).toBe('tier3_blocked');

    // Vector map, Now-Locked, and Backstage toggles
    expect(bridge.toggle_vector_map({ enabled: true }).enabled).toBe(true);
    expect(bridge.set_now_locked({ enabled: true }).enabled).toBe(true);
    expect(bridge.toggle_advisor_backstage({ enabled: false }).enabled).toBe(false);
  });
});
