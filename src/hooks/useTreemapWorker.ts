import { useEffect, useRef } from 'react';
import { buildSpatialTreemapLayout } from '../core/treemapLayout';
import { AntiJumpReflowQueue } from '../multiplayer/consensusLayout';
import { compileAnonymousRoomRule, isItemMaskedForUser } from '../services/groupMediator';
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
    antiJumpQueueRef.current?.setInteractionState(hoveredItemId !== null, lodStage);
  }, [hoveredItemId, lodStage]);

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

    const requestId = nextLayoutRequestId();
    const isVoteOnlyChange = prevVoteRevisionRef.current !== voteRevision;
    prevVoteRevisionRef.current = voteRevision;

    const policy = compileAnonymousRoomRule(privateSubmissions);
    const hiddenSurpriseItemIds = surpriseMasks
      .filter((m) => isItemMaskedForUser(m.itemId, localUser.userId, surpriseMasks))
      .map((m) => m.itemId);

    const payload: TreemapWorkerRequest = {
      requestId,
      items,
      xAxis,
      yAxis,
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
    };

    // Anti-Jump Consensus Guard: debounce multiplayer vote-triggered re-layouts by 1600ms
    // and pause while user hovers a card or inspects LOD 3 / LOD 4.
    if (isVoteOnlyChange && antiJumpQueueRef.current) {
      antiJumpQueueRef.current.enqueue(payload);
    } else {
      dispatchPayloadNow(payload);
    }
  }, [
    canvasScope,
    consensusViewMode,
    effectiveCostMode,
    items,
    nextLayoutRequestId,
    parsedIntent,
    participants,
    partnerOverlayActive,
    privateSubmissions,
    scopedRegion,
    searchMode,
    setLayoutResult,
    surpriseMasks,
    tripConstitution,
    voteRevision,
    votesByItem,
    xAxis,
    yAxis,
    localUser.userId,
  ]);
}
