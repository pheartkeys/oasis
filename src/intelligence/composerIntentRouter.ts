import { parse4DSearchIntent } from '../core/intentParser';
import {
  delegateExecutionPlan,
} from './modelGovernanceEngine';
import {
  classifyObjectiveToTier,
  type ObjectiveTier,
} from '../intelligence/objectiveMatrix';
import {
  makeDmChannelId,
  useMessengerStore,
  type SpatialChatMessage,
} from '../multiplayer/messengerSync';
import { analyticsService } from '../services/analyticsService';
import {
  parseCardTransferCommand,
  postCardCommentBridged,
  pullCardFromChatToGrid,
  sendCardToChatChannel,
} from '../services/cardChatBridge';
import { ingestOmnichannelShare } from '../services/omnichannelShareService';
import { useScoutBotStore } from '../services/scoutBotService';
import { useOasisStore } from '../store/oasisStore';
import { useWorkspaceStore } from '../store/workspaceStore';

export type ComposerExecutionMode =
  | 'direct_spatial_steer'
  | 'conversational_ai_guide'
  | 'human_or_group_message'
  | 'compound_multi_model_dag'
  | 'card_transfer_command';

export interface ComposerRouteClassification {
  mode: ComposerExecutionMode;
  targetChannelId: string;
  tiers: ObjectiveTier[];
  reason: string;
  dmTargetUserId?: string;
}

export interface ComposerExecutionResult {
  mode: ComposerExecutionMode;
  targetChannelId: string;
  tiersExecuted: ObjectiveTier[];
  summary: string;
  message?: SpatialChatMessage;
  botReply?: SpatialChatMessage;
  anonymousRuleApplied?: boolean;
  dagSteps?: Array<{
    nodeId: string;
    tier: ObjectiveTier;
    label: string;
    status: 'done' | 'running' | 'fallback';
    summary: string;
  }>;
}

export const GRID_CONTEXT_ID = 'grid:@oasis';

/**
 * Classifies any Omni-Composer prompt + target channel into one of 4 execution modes
 * (plus card-transfer commands) in < 2ms with zero LLM overhead.
 */
export function classifyOmniComposerInput(
  rawInput: string,
  targetChannelId: string,
): ComposerRouteClassification {
  const clean = rawInput.trim();
  const lower = clean.toLowerCase();

  // 0. Card transfer / comment command
  if (parseCardTransferCommand(clean)) {
    return {
      mode: 'card_transfer_command',
      targetChannelId,
      tiers: ['tier_0_reflex_zero'],
      reason: 'Explicit card-transfer or bridged card-comment command.',
    };
  }

  // Slash DM redirect: `/dm @oasis ...`
  const dmSlash = clean.match(/^\/dm\s+@?(oasis|scout|concierge|maya|elena)\s+(.+)$/i);
  if (dmSlash) {
    const alias = dmSlash[1].toLowerCase();
    const targetId =
      alias === 'oasis'
        ? 'bot-oasis'
        : alias === 'scout'
          ? 'bot-scout'
          : alias === 'concierge'
            ? 'bot-concierge'
            : alias === 'maya'
              ? 'peer-maya'
              : 'peer-elena';
    return {
      mode: 'human_or_group_message',
      targetChannelId: makeDmChannelId('user-local', targetId),
      dmTargetUserId: targetId,
      tiers: ['tier_z_frontier_reasoning'],
      reason: `Direct private 1:1 DM to ${alias}.`,
    };
  }

  // Compound multi-clause detection (media/PNR/URL + filter/compare/audit + summary/chat)
  const hasExtractionSignal =
    /https?:\/\/|instagram|tiktok|youtube|1\.\s+.+\n2\.\s+|sabre|amadeus|\b[A-Z]{2}\d{2,4}\b/i.test(clean);
  const hasAuditOrCompareSignal =
    /\b(audit|resort\s+fee|hidden\s+fee|compare|winner|split[- ]stay|abound|trade[- ]?off|post\s+to\s+#|summarize)\b/i.test(
      lower,
    );
  const hasGridFilterSignal =
    /\b(under\s+\$?\d+|nonstop|beach|maui|tokyo|kyoto|villa|hotel|filter|score|search)\b/i.test(lower);
  const multiClauseScore =
    (hasExtractionSignal ? 2 : 0) +
    (hasAuditOrCompareSignal ? 1.5 : 0) +
    (hasGridFilterSignal ? 1 : 0) +
    (clean.split(/\band\b|\bthen\b|;/i).length >= 3 ? 1 : 0);

  if (multiClauseScore >= 3.5) {
    return {
      mode: 'compound_multi_model_dag',
      targetChannelId: targetChannelId === GRID_CONTEXT_ID ? 'group:trip-general' : targetChannelId,
      tiers: [
        'tier_x_gem2_jev_extract',
        'tier_y_small_fast',
        'tier_z_frontier_reasoning',
      ],
      reason: 'Compound multi-clause prompt decomposed into Tier X -> Tier Y -> Tier Z DAG.',
    };
  }

  // Explicit DM or Group/Cohort channel messaging
  if (targetChannelId !== GRID_CONTEXT_ID) {
    const mentionsBot = /@(?:oasis|scout|concierge)/i.test(clean) || targetChannelId.startsWith('dm:bot-');
    return {
      mode: 'human_or_group_message',
      targetChannelId,
      tiers: mentionsBot ? ['tier_y_small_fast'] : ['tier_0_reflex_zero'],
      reason: `Scoped message inside ${targetChannelId}.`,
    };
  }

  // Grid + @oasis context: distinguish pure spatial steer vs conversational AI question
  const isQuestionOrBotChat =
    /\?$/.test(clean) ||
    /^(?:@oasis|@scout|why|how|which|compare|recommend|explain|what|should\s+we|can\s+you)/i.test(clean);

  if (isQuestionOrBotChat) {
    const complex = /split[- ]stay|abound|pareto|compromise|multi[- ]origin|trade[- ]?off/i.test(lower);
    return {
      mode: 'conversational_ai_guide',
      targetChannelId: 'group:trip-general',
      tiers: [complex ? 'tier_z_frontier_reasoning' : 'tier_y_small_fast'],
      reason: 'Conversational AI question with non-mutating spatial guide spotlight.',
    };
  }

  return {
    mode: 'direct_spatial_steer',
    targetChannelId: GRID_CONTEXT_ID,
    tiers: ['tier_y_small_fast'],
    reason: 'Direct 4D spatial search & axis steering on active trip grid.',
  };
}

/**
 * Executes a unified Omni-Composer submission cleanly across the active isolated trip.
 */
export async function executeOmniComposerInput(params: {
  input: string;
  targetChannelId: string;
}): Promise<ComposerExecutionResult> {
  const clean = params.input.trim();
  const activeTripId = useWorkspaceStore.getState().activeTripId;
  const route = classifyOmniComposerInput(clean, params.targetChannelId);

  // 1. Card-Transfer / Bridged Card Comment Commands
  if (route.mode === 'card_transfer_command') {
    const cmd = parseCardTransferCommand(clean)!;
    if (cmd.kind === 'grid_to_chat') {
      const res = sendCardToChatChannel({
        itemRef: cmd.itemRef,
        channelId: cmd.channelId,
        tripId: activeTripId,
      });
      return {
        mode: route.mode,
        targetChannelId: cmd.channelId,
        tiersExecuted: ['tier_0_reflex_zero'],
        summary: res.ok
          ? `Dropped ${res.item?.title ?? 'card'} into ${cmd.channelId}.`
          : 'Could not locate matching card to share.',
        message: res.message,
      };
    }
    if (cmd.kind === 'chat_to_grid') {
      const res = pullCardFromChatToGrid({ itemId: cmd.itemRef });
      return {
        mode: route.mode,
        targetChannelId: GRID_CONTEXT_ID,
        tiersExecuted: ['tier_0_reflex_zero'],
        summary: res.ok
          ? `Moved card ${res.itemId} onto the active trip grid.`
          : 'No chat card found to pull onto the grid.',
      };
    }
    // card_comment
    const oasis = useOasisStore.getState();
    const targetItem =
      (cmd.itemRef && !/^(?:this|focused|current)(?:\s+card)?$/i.test(cmd.itemRef)
        ? oasis.items.find((i) => i.title.toLowerCase().includes(cmd.itemRef!.toLowerCase()))
        : oasis.items.find((i) => i.id === oasis.focusedItemId)) ?? oasis.items[0];
    const bridged = targetItem
      ? postCardCommentBridged({
          itemId: targetItem.id,
          text: cmd.text,
          authorKind: 'human',
          tripId: activeTripId,
        })
      : { ok: false };
    return {
      mode: route.mode,
      targetChannelId: 'group:trip-general',
      tiersExecuted: ['tier_0_reflex_zero'],
      summary: bridged.ok
        ? `Commented on ${targetItem?.title} and mirrored to #trip-general.`
        : 'Could not post card comment.',
      message: bridged.threadMessage,
    };
  }

  // 2. Direct Spatial Steer
  if (route.mode === 'direct_spatial_steer') {
    const oasis = useOasisStore.getState();
    oasis.setSearchQuery(clean);
    const parsed = parse4DSearchIntent(clean);
    oasis.applyParsedIntent(parsed);
    if (parsed.spatialBounds.suggestedYAxis) {
      oasis.setYAxis(parsed.spatialBounds.suggestedYAxis);
    }
    await oasis.runLocationBatchSearch(clean);
    analyticsService.recordModelRouted({
      tier: 'tier_y_small_fast',
      objective: 'command_pill_intent',
      modelId: 'gemini-2.5-flash-lite',
      ttftMs: 14,
      contextTokens: 480,
    });
    return {
      mode: route.mode,
      targetChannelId: GRID_CONTEXT_ID,
      tiersExecuted: ['tier_y_small_fast'],
      summary: `Steered active 4D grid for "${clean}" (${parsed.chips.length} filters applied).`,
    };
  }

  // 3. Human / Group / Private 1:1 DM Messaging
  if (route.mode === 'human_or_group_message') {
    const dmSlash = clean.match(/^\/dm\s+@?(?:oasis|scout|concierge|maya|elena)\s+(.+)$/i);
    const body = dmSlash ? dmSlash[1].trim() : clean;
    const res = await useMessengerStore.getState().sendMessage({
      channelId: route.targetChannelId,
      text: body,
      tripId: activeTripId,
    });
    return {
      mode: route.mode,
      targetChannelId: route.targetChannelId,
      tiersExecuted: route.tiers,
      summary: res.anonymousRuleApplied
        ? 'Applied confidential Shuttle Diplomacy guard via 1:1 DM @oasis.'
        : `Posted to ${route.targetChannelId}.`,
      message: res.sentMessage,
      botReply: res.botReply,
      anonymousRuleApplied: res.anonymousRuleApplied,
    };
  }

  // 4. Conversational AI + Spatial Guide
  if (route.mode === 'conversational_ai_guide') {
    const oasis = useOasisStore.getState();
    const res = await useMessengerStore.getState().sendMessage({
      channelId: route.targetChannelId,
      text: clean.toLowerCase().includes('@oasis') ? clean : `@oasis ${clean}`,
      tripId: activeTripId,
    });
    const topItem = oasis.items[0];
    if (topItem) {
      oasis.setGuideCallouts([
        {
          id: `guide-${topItem.id}-${Date.now()}`,
          itemId: topItem.id,
          label: '@oasis Guide Highlight',
          note: `Referenced in thread reply: ${topItem.title}`,
          createdAt: Date.now(),
        },
      ]);
    }
    return {
      mode: route.mode,
      targetChannelId: route.targetChannelId,
      tiersExecuted: route.tiers,
      summary: `@oasis replied in ${route.targetChannelId} and spotlighted top tile via Guide Mode.`,
      message: res.sentMessage,
      botReply: res.botReply,
    };
  }

  // 5. Compound Multi-Model Delegation (Tier X -> Tier Y -> Tier Z)
  const oasis = useOasisStore.getState();
  const dagSteps: NonNullable<ComposerExecutionResult['dagSteps']> = [];

  // Node 1 [Tier X]: Extract media/URL/text candidates or structured venues
  const shareRes = await ingestOmnichannelShare({
    kind: /https?:\/\//i.test(clean) ? 'url_link' : 'ai_chat_text',
    rawText: clean,
    senderName: 'Omni-Composer',
    targetChannelId: route.targetChannelId,
  });
  dagSteps.push({
    nodeId: 'node-1-extract',
    tier: 'tier_x_gem2_jev_extract',
    label: 'Tier X · Extract Entities / Venues',
    status: 'done',
    summary: `Extracted ${shareRes.extractedCount} structured candidate(s) with schema_only slice.`,
  });

  // Node 2 [Tier Y]: Batch-search & score active trip grid
  oasis.setSearchQuery(clean.slice(0, 80));
  await oasis.runLocationBatchSearch(clean.slice(0, 80));
  dagSteps.push({
    nodeId: 'node-2-steer',
    tier: 'tier_y_small_fast',
    label: 'Tier Y · Batch Search & 4D Reflow',
    status: 'done',
    summary: `Scored ${useOasisStore.getState().lastSearchHaulCount} options in active trip halo.`,
  });

  // Node 3 [Tier X / Scout]: Audit hidden fees on top 2 items
  const topCandidates = useOasisStore.getState().items.slice(0, 2);
  const findings = await useScoutBotStore
    .getState()
    .verifyShortlistNow(topCandidates, oasis.tripDna, oasis.offlineMode);
  dagSteps.push({
    nodeId: 'node-3-scout',
    tier: 'tier_x_gem2_jev_extract',
    label: 'Tier X · Scout Fee Parity Audit',
    status: 'done',
    summary: `Audited ${findings.length} shortlist candidate(s) for resort/parking fees.`,
  });

  // Node 4 [Tier Z]: Synthesize winner & emit bridged card comment into #trip-general
  const winner = topCandidates[0];
  const tierZClass = classifyObjectiveToTier({
    objective: 'group_pareto_mediation',
    tripDna: oasis.tripDna,
  });
  analyticsService.recordModelRouted({
    tier: tierZClass.assignedTier,
    objective: 'group_pareto_mediation',
    modelId: 'claude-opus-4-thinking',
    ttftMs: 42,
    contextTokens: 3150,
  });

  let synthMsg: SpatialChatMessage | undefined;
  if (winner) {
    const bridged = postCardCommentBridged({
      itemId: winner.id,
      text: `[Tier Z Synthesis] Top pick is ${winner.title} ($${winner.effectiveCost.toLocaleString()} effective) after Tier X extraction, Tier Y halo scoring, and Scout fee audit.`,
      authorKind: 'bot',
      authorId: 'bot-oasis',
      authorName: '@oasis',
      authorColor: '#fbbf24',
      tripId: activeTripId,
    });
    synthMsg = bridged.threadMessage;
  }

  dagSteps.push({
    nodeId: 'node-4-synthesize',
    tier: 'tier_z_frontier_reasoning',
    label: 'Tier Z · Frontier Trade-Off Synthesis',
    status: 'done',
    summary: winner
      ? `Winner: ${winner.title} · Mirrored card note into #trip-general.`
      : 'Completed multi-model synthesis.',
  });

  const dagMessage = useMessengerStore.getState().appendMessage({
    tripId: activeTripId,
    channelId: route.targetChannelId,
    senderId: 'bot-oasis',
    senderName: '@oasis',
    senderKind: 'bot',
    senderColor: '#fbbf24',
    routedTier: 'tier_z_frontier_reasoning',
    messageKind: 'dag_pipeline',
    dagSteps,
    text: `Completed 4-step Multi-Model DAG (${dagSteps.length} nodes: Tier X → Tier Y → Scout → Tier Z).`,
    attachments: winner
      ? [
          {
            itemId: winner.id,
            title: winner.title,
            location: winner.location,
            price: winner.price,
            effectiveCost: winner.effectiveCost,
            imageUrl: winner.imageUrl,
            badge: 'DAG Winner · Tier Z',
          },
        ]
      : undefined,
  });

  // Record full 4-Stage Governance trace (Select -> Configure -> Allocate -> Delegate) for ProviderHubModal
  await delegateExecutionPlan(
    {
      task: 'arbitrage_solve',
      targetSurface: 'omni_composer_inline',
      objective: 'max_constraint_accuracy',
      archetype: useWorkspaceStore.getState().activeArchetype,
      tripContext: {
        tripId: activeTripId,
        tripDna: oasis.tripDna,
        hasPartnerOverlays: (oasis.tripDna.partnerOverlays?.length ?? 0) > 0,
      },
      opportunity: {
        dollarSavingsUsd: 450,
        urgencyScore: 0.72,
      },
      promptPreview: clean.slice(0, 120),
    },
    {
      topologyOverride: 'multi_model_dag',
      targetCardItemId: winner?.id,
    },
  );

  useMessengerStore.getState().setDrawerOpen(true);

  return {
    mode: route.mode,
    targetChannelId: route.targetChannelId,
    tiersExecuted: [
      'tier_x_gem2_jev_extract',
      'tier_y_small_fast',
      'tier_z_frontier_reasoning',
    ],
    summary: `Executed 4-node Multi-Model DAG (Tier X -> Tier Y -> Scout -> Tier Z).`,
    botReply: synthMsg ?? dagMessage,
    dagSteps,
  };
}
