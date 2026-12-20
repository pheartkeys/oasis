import { useEffect, useRef } from 'react';
import { buildSpatialTreemapLayout } from '../core/treemapLayout';
import { attentionGovernor } from '../intelligence/attentionGovernor';
import { compileSaliencePolicy } from '../intelligence/salienceCompiler';
import { AntiJumpReflowQueue } from '../multiplayer/consensusLayout';
import { compileAnonymousRoomRule, isItemMaskedForUser } from '../services/groupMediator';
import { buildOnTripTimeline } from '../services/onTripEngine';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import type { TreemapLayoutResult, TreemapWorkerRequest } from '../types/oasis';

/**
 * Dedicated Lane-2 Web Worker Bridge:
 * Offloads all 2D quantile re-bucketing and squarified treemap tessellation
 * off the 60fps main thread, and drops stale requestIds so out-of-order responses
 * never overwrite fresh layouts.
 */
export function useTreemapWorker() {
  const items = useOasisStore((s) => s.items);
  const xAxis = useOasisStore((s) => s.xAxis);
  const yAxis = useOasisStore((s) => s.yAxis);
  const effectiveCostMode = useOasisStore((s) => s.effectiveCostMode);
  const searchMode = useOasisStore((s) => s.searchMode);
  const parsedIntent = useOasisStore((s) => s.parsedIntent);
  const tripConstitution = useOasisStore((s) => s.tripConstitution);
  const scopedRegion = useOasisStore((s) => s.scopedRegion);
  const canvasScope = useOasisStore((s) => s.canvasScope);
  const tripDna = useOasisStore((s) => s.tripDna);
  const hoveredItemId = useOasisStore((s) => s.hoveredItemId);
  const lodStage = useOasisStore((s) => s.lodStage);
  const compareOverlayOpen = useOasisStore((s) => s.compareOverlayOpen);
  const loyaltyWallet = useOasisStore((s) => s.loyaltyWallet);
  const tripDock = useOasisStore((s) => s.tripDock);
  const emaTendencies = useOasisStore((s) => s.emaTendencies);
  const userWeightNudges = useOasisStore((s) => s.userWeightNudges);
  const salienceChangeSource = useOasisStore((s) => s.salienceChangeSource);
  const viewMode = useOasisStore((s) => s.viewMode);
  const onTripNowMinute = useOasisStore((s) => s.onTripNowMinute);
  const curatedLibraryIds = useOasisStore((s) => s.curatedLibraryIds);
  const agencySalienceBoost = useOasisStore((s) => s.agencySalienceBoost);
  const sessionEliminatedIds = useOasisStore((s) => s.eliminationState.sessionEliminatedIds);
  const horizonStripRevision = useOasisStore((s) => s.horizonStripRevision);
  const consensusViewMode = useMultiplayerStore((s) => s.consensusViewMode);
  const votesByItem = useMultiplayerStore((s) => s.votesByItem);
  const participants = useMultiplayerStore((s) => s.participants);
  const voteRevision = useMultiplayerStore((s) => s.voteRevision);
  const privateSubmissions = useMultiplayerStore((s) => s.privateSubmissions);
  const surpriseMasks = useMultiplayerStore((s) => s.surpriseMasks);
  const localUser = useMultiplayerStore((s) => s.localUser);
  const partnerOverlayActive = Boolean(
    tripDna.partnerOverlays && tripDna.partnerOverlays.length > 0,
  );

  const nextLayoutRequestId = useOasisStore((s) => s.nextLayoutRequestId);
  const setLayoutResult = useOasisStore((s) => s.setLayoutResult);

  const workerRef = useRef<Worker | null>(null);
  const latestReqIdRef = useRef<number>(1);
  const isFirstMountRef = useRef(true);
  const prevVoteRevisionRef = useRef<number>(voteRevision);
  const prevHorizonStripRef = useRef<number>(horizonStripRevision);
  const antiJumpQueueRef = useRef<AntiJumpReflowQueue<TreemapWorkerRequest> | null>(null);

  const dispatchPayloadNow = (payload: TreemapWorkerRequest) => {
    latestReqIdRef.current = payload.requestId;
    if (workerRef.current) {
      workerRef.current.postMessage(payload);
    } else {
      const result = buildSpatialTreemapLayout(payload);
      setLayoutResult(result);
    }
  };

  useEffect(() => {
    const queue = new AntiJumpReflowQueue<TreemapWorkerRequest>(
      (payload) => dispatchPayloadNow(payload),
      1600,
    );
    antiJumpQueueRef.current = queue;
    return () => {
      queue.dispose();
      antiJumpQueueRef.current = null;
    };
  }, []);

  useEffect(() => {
    antiJumpQueueRef.current?.setInteractionState(
      hoveredItemId !== null || compareOverlayOpen,
      lodStage,
    );
  }, [compareOverlayOpen, hoveredItemId, lodStage]);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    const worker = new Worker(new URL('../workers/treemapWorker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<TreemapLayoutResult>) => {
      const result = event.data;
      // Abort / ignore stale responses whenever a newer requestId has been dispatched
      if (result.requestId < latestReqIdRef.current) return;
      setLayoutResult(result);
    };

    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [setLayoutResult]);

  useEffect(() => {
    // Skip redundant worker roundtrip on initial mount since INITIAL_LAYOUT is already hydrated
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }

    // Preserve visible card coordinates when a silent 70% horizon prefetch appended outer tiles
    if (prevHorizonStripRef.current !== horizonStripRevision) {
      prevHorizonStripRef.current = horizonStripRevision;
      return;
    }

    const eliminatedSet = new Set(sessionEliminatedIds);
    const activeItems =
      eliminatedSet.size > 0 ? items.filter((it) => !eliminatedSet.has(it.id)) : items;

    const requestId = nextLayoutRequestId();
    const isVoteOnlyChange = prevVoteRevisionRef.current !== voteRevision;
    prevVoteRevisionRef.current = voteRevision;

    const policy = compileAnonymousRoomRule(privateSubmissions);
    const hiddenSurpriseItemIds = surpriseMasks
      .filter((m) => isItemMaskedForUser(m.itemId, localUser.userId, surpriseMasks))
      .map((m) => m.itemId);

    const vetoedItemIds = Object.entries(votesByItem)
      .filter(([, v]) => (v.vetoes?.length ?? 0) > 0)
      .map(([id]) => id);

    // Speed 1: Compile privacy-sanitized SaliencePolicyVector (< 5ms)
    const compiledSalience = compileSaliencePolicy({
      tripDna,
      constitution: tripConstitution,
      viewMode,
      parsedIntent,
      loyaltyWallet,
      tripDock,
      effectiveCostMode,
      privateSubmissions,
      vetoedItemIds,
      participantCount: Math.max(1, Object.keys(participants).length),
      emaTendencies,
      userWeightNudges,
    });
    useOasisStore.setState({ saliencePolicy: compiledSalience });

    const onTripUrgencyByItemId =
      viewMode === 'on_trip'
        ? buildOnTripTimeline({
            nowMinute: onTripNowMinute,
            tripDock,
            catalog: activeItems,
            constitution: tripConstitution,
            saliencePolicy: compiledSalience,
          }).urgencyByItemId
        : undefined;

    const payload: TreemapWorkerRequest = {
      requestId,
      items: activeItems,
      xAxis,
      yAxis: viewMode === 'on_trip' ? 'distanceToCenterMi' : yAxis,
      effectiveCostMode,
      searchMode,
      parsedIntent,
      constitution: tripConstitution,
      scopedRegion,
      canvasScope,
      partnerOverlayActive,
      consensusViewMode,
      votesByItem,
      participantCount: Math.max(1, Object.keys(participants).length),
      anonymousMaxPriceCap: policy.effectiveMaxTotalBudgetUsd,
      hiddenSurpriseItemIds,
      saliencePolicy: compiledSalience,
      viewMode,
      onTripUrgencyByItemId,
      curatedLibraryIds: viewMode === 'advisor_pro' ? curatedLibraryIds : undefined,
      agencySalienceBoost: viewMode === 'advisor_pro' ? agencySalienceBoost : undefined,
    };

    // Attention Governor Reflow Damper: debounce background vote/implicit EMA re-layouts (1600ms)
    // and freeze geometry while hovering a card or inspecting LOD 3 / LOD 4 / Compare.
    const isBackgroundUpdate = isVoteOnlyChange || salienceChangeSource === 'implicit';
    if (isBackgroundUpdate && antiJumpQueueRef.current) {
      const currentRects = useOasisStore.getState().layout.rectsById;
      const prevWeights: Record<string, number> = {};
      for (const [id, r] of Object.entries(currentRects)) prevWeights[id] = r.priorityScore;
      const decision = attentionGovernor.evaluateReflowDecision({
        prevWeightsById: prevWeights,
        nextWeightsById: prevWeights, // batched via queue; hover/LOD3 guard enforced
        visibleItemIds: Object.keys(currentRects).slice(0, 20),
        state: {
          isHoveringCard: hoveredItemId !== null,
          lodStage,
          isCompareOpen: compareOverlayOpen,
          isUserInitiated: false,
        },
      });
      if (decision.reason === 'frozen_interaction' || isVoteOnlyChange || salienceChangeSource === 'implicit') {
        antiJumpQueueRef.current.enqueue(payload);
      } else {
        dispatchPayloadNow(payload);
      }
    } else {
      dispatchPayloadNow(payload);
    }
  }, [
    canvasScope,
    consensusViewMode,
    effectiveCostMode,
    emaTendencies,
    items,
    loyaltyWallet,
    nextLayoutRequestId,
    parsedIntent,
    participants,
    partnerOverlayActive,
    privateSubmissions,
    salienceChangeSource,
    scopedRegion,
    searchMode,
    setLayoutResult,
    surpriseMasks,
    tripConstitution,
    tripDna,
    tripDock,
    userWeightNudges,
    viewMode,
    onTripNowMinute,
    curatedLibraryIds,
    agencySalienceBoost,
    sessionEliminatedIds,
    horizonStripRevision,
    voteRevision,
    votesByItem,
    xAxis,
    yAxis,
    localUser.userId,
  ]);
}
