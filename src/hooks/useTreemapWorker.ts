import { useEffect, useRef } from 'react';
import { buildSpatialTreemapLayout } from '../core/treemapLayout';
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
  const partnerOverlayActive = Boolean(
    tripDna.partnerOverlays && tripDna.partnerOverlays.length > 0,
  );

  const nextLayoutRequestId = useOasisStore((s) => s.nextLayoutRequestId);
  const setLayoutResult = useOasisStore((s) => s.setLayoutResult);

  const workerRef = useRef<Worker | null>(null);
  const latestReqIdRef = useRef<number>(1);
  const isFirstMountRef = useRef(true);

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
    latestReqIdRef.current = requestId;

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
    };

    if (workerRef.current) {
      workerRef.current.postMessage(payload);
    } else {
      const result = buildSpatialTreemapLayout(payload);
      setLayoutResult(result);
    }
  }, [
    canvasScope,
    effectiveCostMode,
    items,
    nextLayoutRequestId,
    parsedIntent,
    partnerOverlayActive,
    scopedRegion,
    searchMode,
    setLayoutResult,
    tripConstitution,
    xAxis,
    yAxis,
  ]);
}
