import { describe, expect, it, beforeEach } from 'vitest';
import type { PooledAccountCandidate } from '../../electron/ai/accountPool';
import {
  escalateRouteIfNeeded,
  routeObjectiveToModel,
} from '../../electron/ai/objectiveRouter';
import { assembleOasisSkillPrompt } from '../../electron/ai/skillAssembler';
import { OasisSqliteStore } from '../../electron/db/sqliteStore';
import { createDefaultTripDna } from '../core/tripDna';
import {
  buildContextSlice,
  classifyObjectiveToTier,
} from '../intelligence/objectiveMatrix';
import { analyticsService, redactTelemetryValue } from '../services/analyticsService';

function makeCandidates(overrides?: Partial<Record<string, number>>): PooledAccountCandidate[] {
  const now = Date.now();
  return [
    {
      accountId: 'antigravity:default',
      provider: 'antigravity',
      model: 'gemini-2.5-flash-gem2',
      windows: [
        { label: '5h', windowMinutes: 300, remainingPct: overrides?.antigravity ?? 88, resetsAt: now + 3600_000 },
        { label: 'weekly', windowMinutes: 10080, remainingPct: overrides?.antigravity ?? 92, resetsAt: now + 86400_000 },
      ],
      activeAgents: 0,
    },
    {
      accountId: 'claude:default',
      provider: 'claude',
      model: 'claude-opus-4-thinking',
      windows: [
        { label: '5h', windowMinutes: 300, remainingPct: overrides?.claude ?? 80, resetsAt: now + 3600_000 },
        { label: 'weekly', windowMinutes: 10080, remainingPct: overrides?.claude ?? 85, resetsAt: now + 86400_000 },
      ],
      activeAgents: 0,
    },
    {
      accountId: 'codex:default',
      provider: 'codex',
      model: 'gpt-5-codex-reasoning',
      windows: [
        { label: '5h', windowMinutes: 300, remainingPct: overrides?.codex ?? 75, resetsAt: now + 3600_000 },
      ],
      activeAgents: 0,
    },
    {
      accountId: 'local_http:default',
      provider: 'local_http',
      model: 'gemma-3-vision-jev',
      windows: [],
      activeAgents: 0,
    },
  ];
}

describe('Phase 5A: 4-Tier Objective Router (0/X/Y/Z), Context Slicing & Local-First Analytics', () => {
  beforeEach(() => {
    analyticsService.clearForTesting();
  });

  it('classifies Tier 0 / X / Y / Z objectives deterministically in <2ms and promotes high-coupling Tier Y to Tier Z', () => {
    const t0 = classifyObjectiveToTier({ objective: 'reflex_voice' });
    const tX = classifyObjectiveToTier({ objective: 'vision_ocr', hasVisionInput: true });
    const tY = classifyObjectiveToTier({ objective: 'command_pill_intent' });
    const tZ = classifyObjectiveToTier({ objective: 'mvc_split_stay_arbitrage' });

    expect(t0.assignedTier).toBe('tier_0_reflex_zero');
    expect(t0.maxContextTokens).toBe(0);
    expect(tX.assignedTier).toBe('tier_x_gem2_jev_extract');
    expect(tX.contextSlice).toBe('schema_only');
    expect(tY.assignedTier).toBe('tier_y_small_fast');
    expect(tY.contextSlice).toBe('compact_hud');
    expect(tY.maxContextTokens).toBe(1200);
    expect(tZ.assignedTier).toBe('tier_z_frontier_reasoning');
    expect(tZ.contextSlice).toBe('full_skill_and_traits');
    expect(t0.latencyMs).toBeLessThan(2);
    expect(tX.latencyMs).toBeLessThan(2);
    expect(tY.latencyMs).toBeLessThan(2);
    expect(tZ.latencyMs).toBeLessThan(2);

    // Combinatorial complexity promotion: Tier Y -> Tier Z when coupling >= 4.5
    const complexDna = createDefaultTripDna(['Anniversary', 'Culinary'], 0.4);
    complexDna.velocityMode = 'crisis_triage';
    complexDna.activeTraits = ['vacation_ownership', 'group_mediation', 'hard_anchor_crisis'];
    complexDna.partnerOverlays = [
      {
        overlayId: 'partner:mvc_abound',
        memberTier: 'Executive',
        canvasScope: 'open_market_plus_member',
        pointBuckets: {
          holdingAccount: 600,
          bankedExpiring: 1200,
          currentUseYear: 4500,
          borrowableNextYear: 2000,
          enrolledWeeksAvailable: 1,
          hotelLoyaltyPoints: 185000,
        },
        useYearEnd: '2026-12-31',
      },
    ];

    const promoted = classifyObjectiveToTier({
      objective: 'command_pill_intent',
      tripDna: complexDna,
      multiOriginCount: 3,
      collidedSegmentCount: 2,
    });
    expect(promoted.complexityScore).toBeGreaterThanOrEqual(4.5);
    expect(promoted.promotedToFrontier).toBe(true);
    expect(promoted.assignedTier).toBe('tier_z_frontier_reasoning');
    expect(promoted.thinkingEffort).toBe('high');
    expect(promoted.fireSpeculativeTierYPreview).toBe(true);
  });

  it('escalates Tier X / Tier Y turns to Tier Z via confidence cascade on hasConstraintConflict or low confidence', () => {
    const candidates = makeCandidates();
    const initialInput = {
      objective: 'command_pill_intent' as const,
      requiresStructuredJson: true,
    };
    const initialDecision = routeObjectiveToModel({
      input: initialInput,
      candidates,
      poolStrategy: 'fillFirst',
    });
    expect(initialDecision.classification.assignedTier).toBe('tier_y_small_fast');

    const conflictRes = escalateRouteIfNeeded({
      previousDecision: initialDecision,
      signal: { hasConstraintConflict: true, confidence: 0.88 },
      input: initialInput,
      candidates,
      poolStrategy: 'fillFirst',
    });
    expect(conflictRes.escalated).toBe(true);
    expect(conflictRes.decision.classification.assignedTier).toBe('tier_z_frontier_reasoning');
    expect(conflictRes.decision.selectedModel?.tier).toBe('tier_z_frontier_reasoning');

    const lowConfRes = escalateRouteIfNeeded({
      previousDecision: initialDecision,
      signal: { confidence: 0.42 },
      input: initialInput,
      candidates,
      poolStrategy: 'fillFirst',
    });
    expect(lowConfRes.escalated).toBe(true);
    expect(lowConfRes.escalatedReason).toContain('0.65');
  });

  it('trims context slices (schema_only omits chat history, compact_hud <= 1200 tok) and enforces requireLocalEnclave + quota failover', () => {
    const dna = createDefaultTripDna(['Anniversary'], 0.5);
    dna.activeTraits = ['vacation_ownership'];

    const schemaBundle = assembleOasisSkillPrompt(dna, undefined, 'schema_only');
    const compactBundle = assembleOasisSkillPrompt(dna, undefined, 'compact_hud');
    const fullBundle = assembleOasisSkillPrompt(dna, undefined, 'full_skill_and_traits');

    expect(schemaBundle.tokenEstimate).toBeLessThan(150);
    expect(compactBundle.tokenEstimate).toBeLessThanOrEqual(1200);
    expect(fullBundle.tokenEstimate).toBeGreaterThan(compactBundle.tokenEstimate);

    const slicedX = buildContextSlice({
      mode: 'schema_only',
      schemaPrompt: '{"type":"pnr_extract"}',
      chatHistory: 'SECRET_PRIOR_CHAT_SHOULD_NOT_APPEAR',
    });
    expect(slicedX.omittedChatHistory).toBe(true);
    expect(slicedX.text).not.toContain('SECRET_PRIOR_CHAT_SHOULD_NOT_APPEAR');

    // Local enclave filtering strictly excludes cloud models
    const localRoute = routeObjectiveToModel({
      input: {
        objective: 'vision_ocr',
        hasVisionInput: true,
        requireLocalEnclave: true,
      },
      candidates: makeCandidates(),
      poolStrategy: 'fillFirst',
    });
    expect(localRoute.selectedModel?.isLocal).toBe(true);
    expect(localRoute.selectedModel?.provider).toBe('local_http');

    // Quota reserve failover: drain Claude & Antigravity below 15% 5h floor -> fails over to Codex for Tier Z
    const drainedCandidates = makeCandidates({ claude: 8, antigravity: 10, codex: 82 });
    const failoverRoute = routeObjectiveToModel({
      input: { objective: 'group_pareto_mediation' },
      candidates: drainedCandidates,
      poolStrategy: 'fillFirst',
    });
    expect(failoverRoute.selectedAccount?.provider).toBe('codex');
    expect(failoverRoute.selectedModel?.tier).toBe('tier_z_frontier_reasoning');
  });

  it('records PII-redacted telemetry events in analyticsService and SQLite telemetry_events with accurate Tier 0/X/Y/Z aggregation', () => {
    const redacted = redactTelemetryValue({
      query: 'book for jane.doe@example.com phone 415-555-0199 token tok_oasis_secret999',
      paymentToken: 'tok_oasis_live123',
      privateUserId: 'user-whisper-42',
    }) as Record<string, unknown>;

    expect(String(redacted.query)).not.toContain('jane.doe@example.com');
    expect(String(redacted.query)).not.toContain('415-555-0199');
    expect(String(redacted.query)).not.toContain('tok_oasis_secret999');
    expect(redacted.paymentToken).toBe('[REDACTED]');
    expect(redacted.privateUserId).toBe('[REDACTED]');

    analyticsService.recordModelRouted({
      tier: 'tier_0_reflex_zero',
      objective: 'reflex_voice',
      modelId: 'local-reflex',
      ttftMs: 1.2,
      contextTokens: 0,
    });
    analyticsService.recordModelRouted({
      tier: 'tier_x_gem2_jev_extract',
      objective: 'gds_pnr_extract',
      modelId: 'gemma-3-vision-jev',
      ttftMs: 190,
      contextTokens: 280,
    });
    analyticsService.record('search_haul_completed', { totalMs: 65, itemCount: 288 });
    analyticsService.record('search_haul_completed', { totalMs: 112, itemCount: 310 });
    analyticsService.record('frame_pacing_sample', { fps: 59.8, droppedPct: 0.5 });

    const summary = analyticsService.getSummary();
    expect(summary.tierCounts.tier_0_reflex_zero).toBe(1);
    expect(summary.tierCounts.tier_x_gem2_jev_extract).toBe(1);
    expect(summary.estimatedTokensSaved).toBeGreaterThan(15000);
    expect(summary.searchLatencyP50Ms).toBe(65);
    expect(summary.searchLatencyP95Ms).toBe(112);
    expect(summary.fpsP50).toBe(59.8);

    // SQLite append-only telemetry_events verification
    const db = new OasisSqliteStore(':memory:');
    db.appendTelemetryEvent({
      id: 'tel-1',
      eventType: 'model_routed',
      payload: { tier: 'tier_y_small_fast', tokens: 640 },
      createdAt: Date.now(),
    });
    const rows = db.listTelemetryEvents(10, 'model_routed');
    expect(rows.length).toBe(1);
    expect(rows[0].payload.tier).toBe('tier_y_small_fast');
    db.close();
  });
});
