import { commandBus } from './commandBus';
import { parse4DSearchIntent } from './intentParser';
import {
  sanitizePolicyForBoundary,
  type AttributionChip,
  type PortfolioRole,
  type SalienceDimensionKey,
  type SaliencePolicyVector,
} from '../intelligence/salienceCompiler';
import { compileAnonymousRoomRule, resolveGroupDeadlock } from '../services/groupMediator';
import type { AutonomyActionKind } from '../services/autonomyGates';
import type { DisruptionKind } from '../services/audibleEngine';
import { decodeRawGdsPnr, type GdsPnrDecodeResult } from '../services/gdsPnrDecoder';
import { useMessengerStore } from '../multiplayer/messengerSync';
import { postCardCommentBridged } from '../services/cardChatBridge';
import { ingestOmnichannelShare } from '../services/omnichannelShareService';
import type { OutboundChannel } from '../services/outboundCommsService';
import { useScoutBotStore } from '../services/scoutBotService';
import { executeSupervisedAutopilotSignOff } from '../services/supervisedAutopilot';
import { useConciergeStore } from '../store/conciergeStore';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import { LOD_STAGE_META, type LodStage } from '../utils/lod';
import type { AxisKey, GuideCallout, LodLevel, SearchMode, TripDnaState, ViewMode } from '../types/oasis';

export interface McpSetAxesArgs {
  x: AxisKey;
  y: AxisKey;
}

export interface McpPanToRegionArgs {
  worldX?: number;
  worldY?: number;
  scale?: number;
  region?: string;
}

export interface McpZoomToLodArgs {
  itemId: string;
  lod: LodLevel;
}

export interface McpSearchMosaicArgs {
  query: string;
  mode?: SearchMode;
}

export interface McpPinToTripArgs {
  itemId: string;
}

export interface McpGuideHighlightArgs {
  callouts: Array<{ itemId: string; label: string; note: string }>;
}

export interface McpSetTripDnaArgs {
  tripDna: TripDnaState;
}

export interface OasisMcpBridge {
  set_axes: (args: McpSetAxesArgs) => { ok: boolean; reason?: string };
  pan_to_region: (args: McpPanToRegionArgs) => { ok: boolean; reason?: string };
  zoom_to_lod: (args: McpZoomToLodArgs) => { ok: boolean; reason?: string };
  search_mosaic: (args: McpSearchMosaicArgs) => { ok: boolean; matchedCount: number };
  pin_to_trip: (args: McpPinToTripArgs) => { ok: boolean; reason?: string };
  guide_highlight: (args: McpGuideHighlightArgs) => { ok: boolean; count: number };
  clear_guide: () => { ok: boolean };
  get_visible_tiles: () => Array<{
    id: string;
    title: string;
    price: number;
    effectiveCost: number;
    rank: number;
    lod: LodLevel;
  }>;
  set_trip_dna: (args: McpSetTripDnaArgs) => { ok: boolean; errors?: string[] };
  zoom_to_stage: (args: { itemId?: string; stage: LodStage }) => { ok: boolean; stage?: LodStage; reason?: string };
  cast_vote: (args: { itemId: string; voteType: 'upvote' | 'veto' | 'clear' }) => { ok: boolean; reason?: string };
  add_card_comment: (args: { itemId: string; text: string }) => { ok: boolean; reason?: string };
  submit_private_constraint: (args: {
    maxPerNightUsd?: number;
    maxTotalBudgetUsd?: number;
    restWindowNote?: string;
  }) => { ok: boolean; summaryLabel?: string };
  mediate_group_split: (args?: { campADesire?: string; campBDesire?: string }) => {
    ok: boolean;
    paretoBridgeItemIds: string[];
  };
  set_agent_execution_mode: (args: { mode: 'guide' | 'drive' }) => { ok: boolean; mode: 'guide' | 'drive' };
  stage_outbound_comms: (args: {
    itemId: string;
    channel: OutboundChannel;
    actionKind: AutonomyActionKind;
    recipient: string;
    subject: string;
    body: string;
  }) => { ok: boolean; status: string; gateId?: string };
  approve_tier3_gate: (args: { approved: boolean }) => { ok: boolean; reason?: string };
  compare_items: (args: { itemIds: string[] }) => { ok: boolean; itemIds: string[]; reason?: string };
  clear_compare: () => { ok: boolean };
  get_salience_policy: () => { ok: boolean; policy: SaliencePolicyVector };
  nudge_salience_weight: (args: {
    dimension: SalienceDimensionKey;
    delta: number;
  }) => { ok: boolean; policy?: SaliencePolicyVector; reason?: string };
  explain_tile_salience: (args: { itemId: string }) => {
    ok: boolean;
    itemId: string;
    priorityScore?: number;
    portfolioRole?: PortfolioRole;
    attributions?: AttributionChip[];
    reason?: string;
  };
  set_view_mode: (args: {
    mode: ViewMode;
    advisorSubView?: 'closing_room' | 'mission_control';
  }) => { ok: boolean; mode: ViewMode; advisorSubView?: 'closing_room' | 'mission_control' };
  toggle_vector_map: (args: { enabled: boolean }) => { ok: boolean; enabled: boolean };
  set_now_locked: (args: { enabled: boolean }) => { ok: boolean; enabled: boolean };
  simulate_disruption: (args: { kind: DisruptionKind }) => {
    ok: boolean;
    disruptionId: string;
    headline: string;
    audibleCount: number;
  };
  apply_audible: (args: { audibleId: 'audible_a' | 'audible_b' }) => {
    ok: boolean;
    status: 'applied' | 'tier3_blocked' | 'not_found';
    gateId?: string;
  };
  toggle_advisor_backstage: (args: { enabled: boolean }) => { ok: boolean; enabled: boolean };
  decode_gds_pnr: (args: { rawText: string; importToDock?: boolean }) => {
    ok: boolean;
    decoded: GdsPnrDecodeResult;
    importedCount: number;
  };
  get_mission_control_alerts: () => {
    ok: boolean;
    totalClients: number;
    criticalCount: number;
    alerts: Array<{
      tripId: string;
      clientName: string;
      destination: string;
      severity: string;
      urgencyWeight: number;
      disruptionHeadline?: string;
      autopilotStatus: string;
    }>;
  };
  approve_supervised_autopilot: (args: {
    tripId: string;
    audibleChoice: 'audible_a' | 'audible_b';
  }) => {
    ok: boolean;
    status: 'approved_and_dispatched' | 'awaiting_advisor_signoff' | 'tier3_blocked' | 'not_found';
    reason: string;
    gateId?: string;
  };
  send_room_message: (args: {
    channelId: string;
    text: string;
    senderId?: string;
  }) => Promise<{ ok: boolean; messageId: string; botReplyId?: string }>;
  ingest_shared_media: (args: {
    kind: 'ai_chat_text' | 'video_reel' | 'image_screenshot' | 'url_link';
    rawText?: string;
    url?: string;
    fileName?: string;
    senderName?: string;
    targetChannelId?: string;
  }) => Promise<{ ok: boolean; extractedCount: number; itemIds: string[] }>;
  trigger_scout_audit: (args?: {
    itemIds?: string[];
  }) => Promise<{ ok: boolean; verifiedCount: number; badges: string[] }>;
}

const LOD_TARGET_SCALES: Record<LodLevel, number> = {
  0: 0.65,
  1: 1.05,
  2: 1.85,
  3: 2.55,
  4: 3.65,
};

export function createOasisMcpBridge(): OasisMcpBridge {
  return {
    set_axes({ x, y }) {
      const decision = commandBus.dispatch(
        'ai_mcp',
        'SET_AXES',
        () => {
          useOasisStore.getState().setAxes(x, y);
          useOasisStore.getState().pushNotification({
            title: 'MCP: Axes Updated',
            body: `Bound X → ${x}, Y → ${y}`,
            channel: 'mcp',
          });
        },
        { x, y },
      );
      return { ok: decision.accepted, reason: decision.reason };
    },

    pan_to_region({ worldX, worldY, scale, region }) {
      const store = useOasisStore.getState();
      let targetX = worldX ?? store.layout.worldWidth / 2;
      let targetY = worldY ?? store.layout.worldHeight / 2;

      if (region) {
        const lower = region.toLowerCase();
        const match = store.items.find(
          (i) =>
            i.region.toLowerCase().includes(lower) || i.location.toLowerCase().includes(lower),
        );
        if (match && store.layout.rectsById[match.id]) {
          const r = store.layout.rectsById[match.id];
          targetX = r.x + r.width / 2;
          targetY = r.y + r.height / 2;
        }
      }

      const targetScale = scale ?? store.camera.scale;
      const decision = commandBus.dispatch(
        'ai_mcp',
        'CAMERA_GLIDE',
        () => {
          store.requestCameraGlide({
            x: store.viewport.width / 2 - targetX * targetScale,
            y: store.viewport.height / 2 - targetY * targetScale,
            scale: targetScale,
            source: 'ai_mcp',
            durationMs: 520,
            arcZoom: true,
          });
        },
        { worldX: targetX, worldY: targetY, scale: targetScale, region },
      );

      return { ok: decision.accepted, reason: decision.reason };
    },

    zoom_to_lod({ itemId, lod }) {
      const store = useOasisStore.getState();
      const rect = store.layout.rectsById[itemId];
      if (!rect) {
        return { ok: false, reason: `Item "${itemId}" not found in active layout` };
      }

      const targetScale = LOD_TARGET_SCALES[lod];
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;

      const decision = commandBus.dispatch(
        'ai_mcp',
        'ZOOM_TO_LOD',
        () => {
          store.requestCameraGlide({
            x: store.viewport.width / 2 - cx * targetScale,
            y: store.viewport.height / 2 - cy * targetScale,
            scale: targetScale,
            source: 'ai_mcp',
            durationMs: 480,
          });
          if (lod >= 3) {
            store.setFocusedItem(itemId, lod === 4 ? 4 : 3);
          } else {
            store.setFocusedItem(null);
          }
        },
        { itemId, lod },
      );

      return { ok: decision.accepted, reason: decision.reason };
    },

    search_mosaic({ query, mode }) {
      const store = useOasisStore.getState();
      const intent = parse4DSearchIntent(query);

      commandBus.dispatch(
        'ai_mcp',
        'SEARCH',
        () => {
          if (mode) store.setSearchMode(mode);
          store.setSearchQuery(query);
          store.applyParsedIntent(intent);
          if (intent.spatialBounds.suggestedYAxis) {
            store.setYAxis(intent.spatialBounds.suggestedYAxis);
          }
          store.pushNotification({
            title: 'MCP: 4D Mosaic Search',
            body: `Executed "${query}" (${mode ?? store.searchMode} mode)`,
            channel: 'mcp',
          });
        },
        { query, mode },
      );

      return { ok: true, matchedCount: useOasisStore.getState().layout.matchedCount };
    },

    pin_to_trip({ itemId }) {
      const store = useOasisStore.getState();
      const item = store.items.find((i) => i.id === itemId);
      if (!item) {
        return { ok: false, reason: `Item "${itemId}" not found` };
      }
      const tier = item.liveInventory.tiers[0];
      const decision = commandBus.dispatch(
        'ai_mcp',
        'PIN_TO_TRIP',
        () => {
          store.pinToTrip({
            itemId: item.id,
            title: item.title,
            vertical: item.vertical,
            location: item.location,
            region: item.region,
            imageUrl: item.imageUrl,
            tierName: tier.name,
            adults: 2,
            children: 0,
            checkIn: '2027-03-14',
            checkOut: '2027-03-19',
            refundable: true,
            price: item.price,
            effectiveCost: item.effectiveCost,
          });
          store.pushNotification({
            title: 'MCP: Pinned to Trip Dock',
            body: `Added ${item.title} ($${item.effectiveCost.toLocaleString()} net)`,
            channel: 'mcp',
          });
        },
        { itemId },
      );
      return { ok: decision.accepted, reason: decision.reason };
    },

    guide_highlight({ callouts }) {
      const now = Date.now();
      const formatted: GuideCallout[] = callouts.map((c, idx) => ({
        id: `mcp-guide-${now}-${idx}`,
        itemId: c.itemId,
        label: c.label,
        note: c.note,
        createdAt: now,
      }));
      useOasisStore.getState().setGuideCallouts(formatted);
      return { ok: true, count: formatted.length };
    },

    clear_guide() {
      useOasisStore.getState().clearGuideCallouts();
      return { ok: true };
    },

    get_visible_tiles() {
      const st = useOasisStore.getState();
      const viewMinX = -st.camera.x / st.camera.scale;
      const viewMinY = -st.camera.y / st.camera.scale;
      const viewMaxX = (st.viewport.width - st.camera.x) / st.camera.scale;
      const viewMaxY = (st.viewport.height - st.camera.y) / st.camera.scale;
      const itemsById = new Map(st.items.map((i) => [i.id, i]));

      const out: Array<{
        id: string;
        title: string;
        price: number;
        effectiveCost: number;
        rank: number;
        lod: LodLevel;
      }> = [];

      for (const rect of Object.values(st.layout.rectsById)) {
        if (
          rect.x + rect.width >= viewMinX &&
          rect.x <= viewMaxX &&
          rect.y + rect.height >= viewMinY &&
          rect.y <= viewMaxY
        ) {
          const item = itemsById.get(rect.id);
          if (!item) continue;
          out.push({
            id: item.id,
            title: item.title,
            price: item.price,
            effectiveCost: item.effectiveCost,
            rank: rect.rank,
            lod: st.lod,
          });
        }
      }

      return out.sort((a, b) => a.rank - b.rank);
    },

    set_trip_dna({ tripDna }) {
      let res: { ok: boolean; errors: string[] } = { ok: false, errors: ['Blocked by commandBus'] };
      const decision = commandBus.dispatch(
        'ai_mcp',
        'UI_TOGGLE',
        () => {
          res = useOasisStore.getState().setTripDna(tripDna);
          if (res.ok) {
            useOasisStore.getState().pushNotification({
              title: 'MCP: Trip DNA Updated',
              body: `Velocity: ${tripDna.velocityMode} · Traits: ${tripDna.activeTraits.join(', ') || 'none'}`,
              channel: 'mcp',
            });
          }
        },
        { tripDna },
      );
      return decision.accepted ? res : { ok: false, errors: [decision.reason ?? 'Preempted'] };
    },

    zoom_to_stage({ itemId, stage }) {
      const store = useOasisStore.getState();
      const meta = LOD_STAGE_META[stage];
      if (!meta) return { ok: false, reason: `Unknown stage: ${stage}` };

      const targetRect = itemId ? store.layout.rectsById[itemId] : undefined;
      const cx = targetRect ? targetRect.x + targetRect.width / 2 : (store.viewport.width / 2 - store.camera.x) / store.camera.scale;
      const cy = targetRect ? targetRect.y + targetRect.height / 2 : (store.viewport.height / 2 - store.camera.y) / store.camera.scale;

      // In Guide Mode, highlight the target item instead of mutating deep booking focus unless Drive Mode is enabled
      if (store.agentExecutionMode === 'guide' && targetRect && meta.numericLod >= 3) {
        store.setGuideCallouts([
          {
            id: `guide-stage-${Date.now()}`,
            itemId: targetRect.id,
            label: `Guide -> ${stage}`,
            note: 'Switch to Drive Mode to auto-open workbench',
            createdAt: Date.now(),
          },
        ]);
        return { ok: true, stage };
      }

      const decision = commandBus.dispatch('ai_mcp', 'ZOOM_TO_LOD', () => {
        store.requestCameraGlide({
          x: store.viewport.width / 2 - cx * meta.targetScale,
          y: store.viewport.height / 2 - cy * meta.targetScale,
          scale: meta.targetScale,
          source: 'ai_mcp',
          durationMs: 440,
        });
        store.setLodStage(stage);
        if (targetRect && meta.numericLod >= 3) {
          store.setFocusedItem(targetRect.id, meta.numericLod === 4 ? 4 : 3, 'mcp');
        } else if (meta.numericLod < 3) {
          store.setFocusedItem(null);
        }
      });
      return { ok: decision.accepted, stage, reason: decision.reason };
    },

    cast_vote({ itemId, voteType }) {
      return useMultiplayerStore.getState().castVote(itemId, voteType);
    },

    add_card_comment({ itemId, text }) {
      const res = postCardCommentBridged({ itemId, text, authorKind: 'human' });
      return { ok: res.ok, reason: res.ok ? undefined : 'Unable to post bridged card comment' };
    },

    submit_private_constraint(args) {
      const mp = useMultiplayerStore.getState();
      mp.addPrivateSubmission({
        submissionId: `mcp-whisp-${Date.now()}`,
        userId: mp.localUser.userId,
        maxPerNightUsd: args.maxPerNightUsd,
        maxTotalBudgetUsd: args.maxTotalBudgetUsd,
        restWindowNote: args.restWindowNote,
        createdAt: Date.now(),
      });
      const policy = compileAnonymousRoomRule(useMultiplayerStore.getState().privateSubmissions);
      return { ok: true, summaryLabel: policy.summaryLabel };
    },

    mediate_group_split(args) {
      const oasis = useOasisStore.getState();
      const mp = useMultiplayerStore.getState();
      const policy = compileAnonymousRoomRule(mp.privateSubmissions);
      const plan = resolveGroupDeadlock({
        catalog: oasis.items,
        policy,
        memberNames: mp.travelerOrigins.map((o) => o.name),
        campADesire: args?.campADesire,
        campBDesire: args?.campBDesire,
      });
      mp.addSplitBlock(plan.splitAndRejoinBlock);
      oasis.setGuideCallouts(
        plan.paretoBridgeItemIds.slice(0, 2).map((id, idx) => ({
          id: `mcp-pareto-${idx}`,
          itemId: id,
          label: `Pareto Bridge #${idx + 1}`,
          note: plan.paretoSummary,
          createdAt: Date.now(),
        })),
      );
      return { ok: true, paretoBridgeItemIds: plan.paretoBridgeItemIds };
    },

    set_agent_execution_mode({ mode }) {
      useOasisStore.getState().setAgentExecutionMode(mode);
      return { ok: true, mode };
    },

    stage_outbound_comms(args) {
      const mode = useOasisStore.getState().agentExecutionMode;
      return useConciergeStore.getState().stageOutbound({
        ...args,
        callerSource: mode === 'drive' ? 'mcp_drive' : 'mcp_guide',
      });
    },

    approve_tier3_gate() {
      // MCP agents CANNOT self-approve Tier 3 gates — must be clicked by a human in Tier3ApprovalModal!
      return {
        ok: false,
        reason: 'Tier 3 Hard Human Gate cannot be approved via MCP or Drive Mode — explicit human UI click required.',
      };
    },

    compare_items({ itemIds }) {
      const store = useOasisStore.getState();
      const validIds = Array.from(new Set(itemIds ?? []))
        .filter((id) => store.items.some((it) => it.id === id))
        .slice(0, 3);
      if (validIds.length < 2) {
        return {
          ok: false,
          itemIds: validIds,
          reason: 'compare_items requires 2 or 3 valid catalog itemIds.',
        };
      }
      const decision = commandBus.dispatch(
        'ai_mcp',
        'UI_TOGGLE',
        () => {
          store.openCompareOverlay(validIds);
          store.pushNotification({
            title: `MCP: Head-to-Head Compare (${validIds.length})`,
            body: `Opened side-by-side matrix for ${validIds.length} finalists.`,
            channel: 'mcp',
          });
        },
        { itemIds: validIds },
      );
      return { ok: decision.accepted, itemIds: validIds, reason: decision.reason };
    },

    clear_compare() {
      const store = useOasisStore.getState();
      const decision = commandBus.dispatch('ai_mcp', 'UI_TOGGLE', () => {
        store.clearCompareTray();
      });
      return { ok: decision.accepted };
    },

    get_salience_policy() {
      const policy = sanitizePolicyForBoundary(useOasisStore.getState().saliencePolicy);
      return { ok: true, policy };
    },

    nudge_salience_weight({ dimension, delta }) {
      let updated: SaliencePolicyVector | undefined;
      const decision = commandBus.dispatch(
        'ai_mcp',
        'UI_TOGGLE',
        () => {
          updated = useOasisStore.getState().nudgeSalienceWeight(dimension, delta);
          useOasisStore.getState().pushNotification({
            title: 'MCP: Salience Steered',
            body: `${delta >= 0 ? 'Boosted' : 'De-emphasized'} ${dimension} (${delta >= 0 ? '+' : ''}${delta.toFixed(2)})`,
            channel: 'mcp',
          });
        },
        { dimension, delta },
      );
      return { ok: decision.accepted, policy: updated, reason: decision.reason };
    },

    explain_tile_salience({ itemId }) {
      const rect = useOasisStore.getState().layout.rectsById[itemId];
      if (!rect) {
        return { ok: false, itemId, reason: `Tile "${itemId}" not found in active layout` };
      }
      return {
        ok: true,
        itemId,
        priorityScore: rect.priorityScore,
        portfolioRole: rect.portfolioRole ?? 'core_fit',
        attributions: rect.attributions ?? [],
      };
    },

    set_view_mode({ mode, advisorSubView }) {
      const store = useOasisStore.getState();
      const decision = commandBus.dispatch('ai_mcp', 'UI_TOGGLE', () => {
        store.setViewMode(mode);
        if (advisorSubView && mode === 'advisor_pro') {
          store.setAdvisorSubView(advisorSubView);
        }
      });
      return {
        ok: decision.accepted,
        mode: useOasisStore.getState().viewMode,
        advisorSubView: useOasisStore.getState().advisorSubView,
      };
    },

    toggle_vector_map({ enabled }) {
      const store = useOasisStore.getState();
      const decision = commandBus.dispatch('ai_mcp', 'UI_TOGGLE', () => {
        if (enabled && store.viewMode !== 'on_trip') {
          store.setViewMode('on_trip');
        }
        store.setVectorMapMode(enabled);
      });
      return { ok: decision.accepted, enabled: useOasisStore.getState().vectorMapMode };
    },

    set_now_locked({ enabled }) {
      const store = useOasisStore.getState();
      const decision = commandBus.dispatch('ai_mcp', 'UI_TOGGLE', () => {
        if (enabled && store.viewMode !== 'on_trip') {
          store.setViewMode('on_trip');
        }
        store.setNowLockedMode(enabled);
      });
      return { ok: decision.accepted, enabled: useOasisStore.getState().nowLockedMode };
    },

    simulate_disruption({ kind }) {
      const store = useOasisStore.getState();
      if (store.viewMode !== 'on_trip') {
        store.setViewMode('on_trip');
      }
      const plan = store.triggerDisruption(kind);
      return {
        ok: true,
        disruptionId: plan.disruptionId,
        headline: plan.headline,
        audibleCount: plan.audibles.length,
      };
    },

    apply_audible({ audibleId }) {
      // Automated MCP caller can NEVER bypass Tier 3 financial gates
      return useOasisStore.getState().applyAudiblePlan(audibleId, { callerSource: 'mcp_drive' });
    },

    toggle_advisor_backstage({ enabled }) {
      const store = useOasisStore.getState();
      const decision = commandBus.dispatch('ai_mcp', 'UI_TOGGLE', () => {
        store.setAdvisorBackstageEnabled(enabled);
      });
      return { ok: decision.accepted, enabled: useOasisStore.getState().advisorBackstageEnabled };
    },

    decode_gds_pnr({ rawText, importToDock }) {
      const decoded = decodeRawGdsPnr(rawText);
      let importedCount = 0;
      if (importToDock && decoded.segments.length > 0) {
        const store = useOasisStore.getState();
        for (const seg of decoded.segments) {
          store.importConfirmedSegment(seg.tripDockSegment);
          importedCount += 1;
        }
      }
      return { ok: decoded.segments.length > 0, decoded, importedCount };
    },

    get_mission_control_alerts() {
      const trips = useOasisStore.getState().advisorPortfolioTrips;
      const sorted = [...trips]
        .filter((t) => t.severity !== 'on_time')
        .sort((a, b) => b.urgencyWeight - a.urgencyWeight);
      return {
        ok: true,
        totalClients: trips.length,
        criticalCount: trips.filter(
          (t) => t.severity === 'critical' || t.severity === 'disrupted',
        ).length,
        alerts: sorted.map((t) => ({
          tripId: t.tripId,
          clientName: t.clientName,
          destination: t.destination,
          severity: t.severity,
          urgencyWeight: t.urgencyWeight,
          disruptionHeadline: t.disruptionHeadline,
          autopilotStatus: t.stagedRecovery.approvalState,
        })),
      };
    },

    approve_supervised_autopilot({ tripId, audibleChoice }) {
      const trip = useOasisStore
        .getState()
        .advisorPortfolioTrips.find((t) => t.tripId === tripId);
      if (!trip) {
        return {
          ok: false,
          status: 'not_found',
          reason: `Portfolio trip "${tripId}" not found.`,
        };
      }
      // Rule 4 of advisor-pro-and-b2b.md: MCP automated callers NEVER bypass Advisor UI sign-off
      const res = executeSupervisedAutopilotSignOff({
        trip,
        audibleChoice,
        callerSource: 'mcp_drive',
      });
      return {
        ok: res.ok,
        status: res.status,
        reason: res.reason,
        gateId: res.gateId,
      };
    },

    async send_room_message({ channelId, text, senderId }) {
      const res = await useMessengerStore.getState().sendMessage({
        channelId,
        text,
        senderId,
      });
      return {
        ok: true,
        messageId: res.sentMessage.id,
        botReplyId: res.botReply?.id,
      };
    },

    async ingest_shared_media(args) {
      const res = await ingestOmnichannelShare(args);
      return {
        ok: res.extractedCount > 0,
        extractedCount: res.extractedCount,
        itemIds: res.createdItems.map((i) => i.id),
      };
    },

    async trigger_scout_audit(args) {
      const st = useOasisStore.getState();
      const targets =
        args?.itemIds && args.itemIds.length > 0
          ? st.items.filter((i) => args.itemIds!.includes(i.id))
          : st.items.slice(0, 3);
      const findings = await useScoutBotStore
        .getState()
        .verifyShortlistNow(targets, st.tripDna, st.offlineMode);
      return {
        ok: findings.length > 0,
        verifiedCount: findings.length,
        badges: findings.map((f) => f.badgeLabel),
      };
    },
  };
}

declare global {
  interface Window {
    __OASIS_MCP__?: OasisMcpBridge;
  }
}

export function installMcpBridge(): () => void {
  const bridge = createOasisMcpBridge();
  if (typeof window !== 'undefined') {
    window.__OASIS_MCP__ = bridge;

    const onCustomAction = (e: Event) => {
      const detail = (e as CustomEvent<{ tool: keyof OasisMcpBridge; args?: unknown }>).detail;
      if (!detail || !detail.tool || typeof bridge[detail.tool] !== 'function') return;
      (bridge[detail.tool] as (arg: unknown) => unknown)(detail.args);
    };

    window.addEventListener('oasis:mcp', onCustomAction);

    // Forward Electron main-process MCP server JSON-RPC calls into window.__OASIS_MCP__
    const unsubscribeDesktopMcp = window.oasisDesktop?.mcp.onToolCall(({ callId, tool, args }) => {
      try {
        const fn = bridge[tool as keyof OasisMcpBridge] as ((a: unknown) => unknown) | undefined;
        if (typeof fn !== 'function') {
          window.oasisDesktop?.mcp.sendToolResult({
            callId,
            ok: false,
            error: `Unknown tool: ${tool}`,
          });
          return;
        }
        const result = fn(args);
        window.oasisDesktop?.mcp.sendToolResult({ callId, ok: true, result });
      } catch (err) {
        window.oasisDesktop?.mcp.sendToolResult({
          callId,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });

    return () => {
      window.removeEventListener('oasis:mcp', onCustomAction);
      unsubscribeDesktopMcp?.();
      delete window.__OASIS_MCP__;
    };
  }
  return () => {};
}
