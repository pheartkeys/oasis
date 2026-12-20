import { beforeEach, describe, expect, it } from 'vitest';
import { evaluateFrontierReservePolicy } from '../../electron/ai/accountPool';
import { assembleOasisSkillPrompt } from '../../electron/ai/skillAssembler';
import { createDefaultTripDna } from '../core/tripDna';
import {
  allocateQuotaAndTokenBudget,
  configureModelInvocation,
  delegateExecutionPlan,
  selectOptimalModels,
  useModelGovernanceStore,
} from '../intelligence/modelGovernanceEngine';
import { useMessengerStore } from '../multiplayer/messengerSync';
import { postCardCommentBridged } from '../services/cardChatBridge';
import { useWorkspaceStore } from '../store/workspaceStore';

describe('Phase 6C: 4-Stage Model Governance Engine (Selected -> Configured -> Allocated -> Delegated)', () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetForTesting();
    useMessengerStore.getState().resetForTesting();
    useModelGovernanceStore.getState().clearTraces();
  });

  it('Stage 1 & 2: shifts model selection and invocation config across all 6 dimensions and 7 user archetypes', () => {
    const tripDna = createDefaultTripDna(['Anniversary', 'Culinary'], 0.45);

    // Vision / PNR extraction -> Tier X gem2/jev with schema_only + low temperature
    const extractCtx = {
      task: 'pnr_gds_decode' as const,
      targetSurface: 'omni_composer_inline' as const,
      objective: 'strict_schema' as const,
      archetype: 'travel_agent' as const,
      tripContext: { tripId: 'trip-1', tripDna },
    };
    const extractSel = selectOptimalModels(extractCtx);
    expect(extractSel.tier).toBe('tier_x_gem2_jev_extract');
    const extractCfg = configureModelInvocation(extractSel, extractCtx);
    expect(extractCfg.contextSlice).toBe('schema_only');
    expect(extractCfg.temperature).toBeLessThanOrEqual(0.1);
    expect(extractCfg.enclaveFilters.stripRawPaymentTokens).toBe(true);

    // Local Enclave enforcement forces local model
    const localSel = selectOptimalModels({ ...extractCtx, requireLocalEnclave: true });
    expect(localSel.primary.isLocal).toBe(true);

    // Client Frontstage redaction enforced for Travel Agent on client/group surface
    const agentGroupCfg = configureModelInvocation(
      selectOptimalModels({
        task: 'chat_qa',
        targetSurface: 'group_thread',
        objective: 'balanced_interactive',
        archetype: 'travel_agent',
        tripContext: { tripId: 'trip-1', tripDna },
      }),
      {
        task: 'chat_qa',
        targetSurface: 'group_thread',
        objective: 'balanced_interactive',
        archetype: 'travel_agent',
        tripContext: { tripId: 'trip-1', tripDna },
      },
    );
    expect(agentGroupCfg.enclaveFilters.redactClientFrontstage).toBe(true);

    // VO Member arbitrage with partner overlay -> Tier Z frontier with full_skill_and_traits + high thinkingEffort
    const voCtx = {
      task: 'arbitrage_solve' as const,
      targetSurface: 'omni_composer_inline' as const,
      objective: 'max_constraint_accuracy' as const,
      archetype: 'vo_ts_vc_member' as const,
      tripContext: { tripId: 'trip-1', tripDna, hasPartnerOverlays: true },
      opportunity: { dollarSavingsUsd: 680, pointsAtRisk: 1100 },
    };
    const voSel = selectOptimalModels(voCtx);
    expect(voSel.tier).toBe('tier_z_frontier_reasoning');
    const voCfg = configureModelInvocation(voSel, voCtx);
    expect(voCfg.contextSlice).toBe('full_skill_and_traits');
    expect(voCfg.thinkingEffort).toBe('high');
    expect(voCfg.archetypeFraming).toContain('VO, TS, VC Member');

    // Skill assembler injects archetype framing cleanly
    const assembled = assembleOasisSkillPrompt(tripDna, undefined, 'full_skill_and_traits', 'travel_coordinator');
    expect(assembled.assembledPrompt).toContain('Travel Coordinator');
  });

  it('Stage 3: protects the 20% frontier quota reserve by downgrading low-ROI tasks below 25% while letting crisis Audibles through', () => {
    const tripDna = createDefaultTripDna(['Adventure'], 0.5);
    const lowPool = { frontierRemainingPct: 18, fastRemainingPct: 90, extractRemainingPct: 95 };

    // Low-ROI routine Tier Z request -> gracefully downgraded to Tier Y
    const lowRoiCtx = {
      task: 'group_mediation' as const,
      targetSurface: 'group_thread' as const,
      objective: 'balanced_interactive' as const,
      archetype: 'solo_in_group' as const,
      tripContext: { tripId: 'trip-low', tripDna },
      opportunity: { dollarSavingsUsd: 40, urgencyScore: 0.25 },
    };
    const lowSel = selectOptimalModels(lowRoiCtx);
    const lowCfg = configureModelInvocation(lowSel, lowRoiCtx);
    const lowAlloc = allocateQuotaAndTokenBudget(lowSel, lowCfg, lowRoiCtx, lowPool);
    expect(lowAlloc.approvedTier).toBe('tier_y_small_fast');
    expect(lowAlloc.downgradedFromTier).toBe('tier_z_frontier_reasoning');
    expect(lowAlloc.frontierReserveProtected).toBe(true);

    // Crisis Audible on the exact same 18% pool -> allowed through protected 20% reserve!
    const crisisCtx = {
      task: 'audible_recovery' as const,
      targetSurface: 'mission_control' as const,
      objective: 'max_constraint_accuracy' as const,
      archetype: 'travel_agent' as const,
      tripContext: { tripId: 'trip-crisis', tripDna },
      opportunity: { isDisruptionCrisis: true, urgencyScore: 0.98 },
    };
    const crisisSel = selectOptimalModels(crisisCtx);
    const crisisCfg = configureModelInvocation(crisisSel, crisisCtx);
    const crisisAlloc = allocateQuotaAndTokenBudget(crisisSel, crisisCfg, crisisCtx, lowPool);
    expect(crisisAlloc.approvedTier).toBe('tier_z_frontier_reasoning');
    expect(crisisAlloc.downgradedFromTier).toBeUndefined();

    // AccountPool reserve policy mirrors the same rule
    expect(
      evaluateFrontierReservePolicy({
        frontierRemainingPct: 19,
        isHighUrgencyOpportunity: false,
        requestedTier: 'tier_z_frontier_reasoning',
      }).downgraded,
    ).toBe(true);
    expect(
      evaluateFrontierReservePolicy({
        frontierRemainingPct: 19,
        isHighUrgencyOpportunity: true,
        requestedTier: 'tier_z_frontier_reasoning',
      }).approvedTier,
    ).toBe('tier_z_frontier_reasoning');
  });

  it('Stage 4: executes a 3-node Tier X -> Tier Y -> Tier Z Multi-Model DAG with cross-provider recovery and bridged card comment emission', async () => {
    const tripId = useWorkspaceStore.getState().activeTripId;
    const emitted: Array<{ itemId: string; text: string }> = [];

    const result = await delegateExecutionPlan(
      {
        task: 'arbitrage_solve',
        targetSurface: 'omni_composer_inline',
        objective: 'max_constraint_accuracy',
        archetype: 'vo_ts_vc_member',
        tripContext: { tripId, hasPartnerOverlays: true },
        opportunity: { dollarSavingsUsd: 540, pointsAtRisk: 1200 },
      },
      {
        topologyOverride: 'multi_model_dag',
        simulateNodeFailureId: 'node-2-score',
        targetCardItemId: 'mvc-maui-ocean-club',
        onEmitCardComment: (itemId, text) => {
          emitted.push({ itemId, text });
          postCardCommentBridged({
            itemId,
            text,
            authorKind: 'bot',
            authorId: 'bot-oasis',
            authorName: '@oasis',
            tripId,
          });
        },
      },
    );

    expect(result.topology).toBe('multi_model_dag');
    expect(result.nodes.length).toBe(3);
    expect(result.nodes[0].tier).toBe('tier_x_gem2_jev_extract');
    expect(result.nodes[1].tier).toBe('tier_y_small_fast');
    expect(result.nodes[1].status).toBe('recovered_via_fallback');
    expect(result.nodes[1].usedFallbackModelId).toBe('claude-haiku-4.5');
    expect(result.nodes[2].tier).toBe('tier_z_frontier_reasoning');
    expect(result.nodes[2].outputPayload.winnerItemId).toBe('mvc-maui-ocean-club');
    expect(emitted.length).toBe(1);
    expect(useModelGovernanceStore.getState().recentTraces.length).toBe(1);
    expect(
      useMessengerStore
        .getState()
        .messages.some((m) => m.messageKind === 'card_comment' && m.linkedCardItemId === 'mvc-maui-ocean-club'),
    ).toBe(true);
  });
});
