import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Ban, Compass, RotateCcw, ThumbsUp } from 'lucide-react';
import { commandBus } from '../core/commandBus';
import { useHorizonPrefetch } from '../hooks/useHorizonPrefetch';
import {
  animateFlipReflow,
  cancelActiveFlipAnimations,
  captureCardRects,
  type FlipRectSnapshot,
} from '../utils/flipAnimator';
import { useConciergeStore } from '../store/conciergeStore';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import {
  computeGentleFrameNudge,
  computeMaxGridScale,
  evaluateMonotonicStepFrame,
  resolveCameraLodStage,
  resolveCardLodStage,
  stageRank,
  stepElasticZoomDetent,
  type LodStage,
  type MonotonicStepDirection,
  type MonotonicStepPlan,
} from '../utils/lod';
import type { CameraState, LayoutRect, TravelItem, TreemapLayoutResult } from '../types/oasis';
import { canViewAdvisorBackstage } from '../services/advisorPartition';
import {
  decodeCardDragPayload,
  OASIS_CARD_DRAG_MIME,
  pullCardFromChatToGrid,
} from '../services/cardChatBridge';
import { buildOnTripTimeline } from '../services/onTripEngine';
import {
  OffscreenCollaboratorRadarPips,
  WorldCollaboratorCursors,
} from './CollaboratorLayer';
import { AudibleAlertDrawer } from './AudibleAlertDrawer';
import { CardThreadPanel } from './CardThreadPanel';
import { CompareWorkbenchOverlay } from './CompareWorkbenchOverlay';
import { FocusedLodOverlay, MosaicCard } from './MosaicCard';
import { MissionControlMosaic } from './MissionControlMosaic';
import { NowLockedBar } from './NowLockedBar';
import { OnTripTimelineOverlay } from './OnTripTimelineOverlay';
import { OnTripVectorMap } from './OnTripVectorMap';

const MIN_SCALE = 0.4;
const FRICTION = 0.91;
const MIN_VELOCITY = 0.15;
const COMMIT_SCALE_SETTLE_MS = 120;
const DETENT_DECAY_MS = 420;

/**
 * Pure helper locating the focal card beneath a world-space reticle point.
 * Falls back to the nearest card center if the reticle sits on an 8px gutter.
 */
export function findFocalRectAtWorldPoint(
  layout: TreemapLayoutResult,
  worldX: number,
  worldY: number,
): LayoutRect | null {
  let nearest: LayoutRect | null = null;
  let nearestDistSq = Infinity;

  for (const rect of Object.values(layout.rectsById)) {
    if (
      worldX >= rect.cellX &&
      worldX <= rect.cellX + rect.cellWidth &&
      worldY >= rect.cellY &&
      worldY <= rect.cellY + rect.cellHeight
    ) {
      return rect;
    }
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    const d2 = (worldX - cx) ** 2 + (worldY - cy) ** 2;
    if (d2 < nearestDistSq) {
      nearestDistSq = d2;
      nearest = rect;
    }
  }

  return nearest;
}

export function SpatialCanvas() {
  const layout = useOasisStore((s) => s.layout);
  const items = useOasisStore((s) => s.items);
  const camera = useOasisStore((s) => s.camera);
  const committedScale = useOasisStore((s) => s.committedScale);
  const maxGridScale = useOasisStore((s) => s.maxGridScale);
  const viewport = useOasisStore((s) => s.viewport);
  const lodStage = useOasisStore((s) => s.lodStage);
  const effectiveCostMode = useOasisStore((s) => s.effectiveCostMode);
  const searchMode = useOasisStore((s) => s.searchMode);
  const parsedIntent = useOasisStore((s) => s.parsedIntent);
  const viewMode = useOasisStore((s) => s.viewMode);
  const onTripNowMinute = useOasisStore((s) => s.onTripNowMinute);
  const vectorMapMode = useOasisStore((s) => s.vectorMapMode);
  const nowLockedMode = useOasisStore((s) => s.nowLockedMode);
  const offlineMode = useOasisStore((s) => s.offlineMode);
  const pendingOfflineQueueCount = useOasisStore((s) => s.pendingOfflineQueueCount);
  const activeDisruption = useOasisStore((s) => s.activeDisruption);
  const advisorBackstageEnabled = useOasisStore((s) => s.advisorBackstageEnabled);
  const curatedLibraryIds = useOasisStore((s) => s.curatedLibraryIds);
  const audibleDrawerOpen = useOasisStore((s) => s.audibleDrawerOpen);
  const appliedAudibleId = useOasisStore((s) => s.appliedAudibleId);
  const onTripTimeShifts = useOasisStore((s) => s.onTripTimeShifts);
  const tripConstitution = useOasisStore((s) => s.tripConstitution);
  const tripDock = useOasisStore((s) => s.tripDock);
  const setVectorMapMode = useOasisStore((s) => s.setVectorMapMode);
  const setNowLockedMode = useOasisStore((s) => s.setNowLockedMode);
  const setAudibleDrawerOpen = useOasisStore((s) => s.setAudibleDrawerOpen);
  const applyAudiblePlan = useOasisStore((s) => s.applyAudiblePlan);
  const clearDisruption = useOasisStore((s) => s.clearDisruption);
  const setGuideCallouts = useOasisStore((s) => s.setGuideCallouts);
  const [nowLockedIdx, setNowLockedIdx] = React.useState(0);
  const watchlistIds = useOasisStore((s) => s.watchlistIds);
  const compareTrayIds = useOasisStore((s) => s.compareTrayIds);
  const compareOverlayOpen = useOasisStore((s) => s.compareOverlayOpen);
  const zoomDetentProgress = useOasisStore((s) => s.zoomDetentProgress);
  const zoomDetentLabel = useOasisStore((s) => s.zoomDetentLabel);
  const zoomDetentCursor = useOasisStore((s) => s.zoomDetentCursor);
  const saliencePolicy = useOasisStore((s) => s.saliencePolicy);
  const focusedItemId = useOasisStore((s) => s.focusedItemId);
  const focusedLod = useOasisStore((s) => s.focusedLod);
  const pendingGlide = useOasisStore((s) => s.pendingGlide);
  const guideCallouts = useOasisStore((s) => s.guideCallouts);
  const guideModeActive = useOasisStore((s) => s.guideModeActive);

  const peers = useMultiplayerStore((s) => s.peers);
  const votesByItem = useMultiplayerStore((s) => s.votesByItem);
  const pollsByItem = useMultiplayerStore((s) => s.pollsByItem);
  const splitBlocks = useMultiplayerStore((s) => s.splitBlocks);
  const localUser = useMultiplayerStore((s) => s.localUser);
  const localRole = useMultiplayerStore((s) => s.localRole);
  const castVote = useMultiplayerStore((s) => s.castVote);
  const setFollowingPeerId = useMultiplayerStore((s) => s.setFollowingPeerId);

  const setCamera = useOasisStore((s) => s.setCamera);
  const setCommittedScale = useOasisStore((s) => s.setCommittedScale);
  const setMaxGridScale = useOasisStore((s) => s.setMaxGridScale);
  const setViewport = useOasisStore((s) => s.setViewport);
  const setLodStage = useOasisStore((s) => s.setLodStage);
  const setFocusedItem = useOasisStore((s) => s.setFocusedItem);
  const toggleWatchlist = useOasisStore((s) => s.toggleWatchlist);
  const toggleCompareTrayItem = useOasisStore((s) => s.toggleCompareTrayItem);
  const openCompareOverlay = useOasisStore((s) => s.openCompareOverlay);
  const closeCompareOverlay = useOasisStore((s) => s.closeCompareOverlay);
  const setZoomDetent = useOasisStore((s) => s.setZoomDetent);
  const nudgeSalienceWeight = useOasisStore((s) => s.nudgeSalienceWeight);
  const recordImplicitSignal = useOasisStore((s) => s.recordImplicitSignal);
  const setHoveredItemId = useOasisStore((s) => s.setHoveredItemId);
  const pinToTrip = useOasisStore((s) => s.pinToTrip);
  const requestCameraGlide = useOasisStore((s) => s.requestCameraGlide);
  const clearPendingGlide = useOasisStore((s) => s.clearPendingGlide);
  const clearGuideCallouts = useOasisStore((s) => s.clearGuideCallouts);
  const pushNotification = useOasisStore((s) => s.pushNotification);
  const advisorSubView = useOasisStore((s) => s.advisorSubView);
  const setAdvisorSubView = useOasisStore((s) => s.setAdvisorSubView);
  const setScopedRegion = useOasisStore((s) => s.setScopedRegion);
  const eliminateItem = useOasisStore((s) => s.eliminateItem);
  const hoveredItemId = useOasisStore((s) => s.hoveredItemId);

  // Silent 70% Velocity-Vector Horizon Prefetch
  useHorizonPrefetch();

  // GPU FLIP Treemap Reflow Snapshot & Animator
  const prevFlipRectsRef = useRef<Map<string, FlipRectSnapshot>>(new Map());
  const prevLayoutReqRef = useRef<number>(layout.requestId);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (prevLayoutReqRef.current === layout.requestId) return;
    prevLayoutReqRef.current = layout.requestId;
    if (prevFlipRectsRef.current.size > 0) {
      animateFlipReflow(worldRef.current, prevFlipRectsRef.current, { durationMs: 280 });
      prevFlipRectsRef.current = new Map();
    }
  }, [layout.requestId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const cancelOnHumanGesture = () => {
      cancelActiveFlipAnimations();
    };
    el.addEventListener('pointerdown', cancelOnHumanGesture, { passive: true });
    el.addEventListener('wheel', cancelOnHumanGesture, { passive: true });
    return () => {
      el.removeEventListener('pointerdown', cancelOnHumanGesture);
      el.removeEventListener('wheel', cancelOnHumanGesture);
    };
  }, []);

  const cameraRef = useRef<CameraState>(camera);
  const committedScaleRef = useRef<number>(committedScale);
  const maxGridScaleRef = useRef<number>(maxGridScale);
  const lodStageRef = useRef<LodStage>(lodStage);
  const overscrollImpulseRef = useRef<number>(0);
  const detentDecayTimerRef = useRef<number | null>(null);
  const settleNudgeTimerRef = useRef<number | null>(null);
  const focalScreenRef = useRef<{ x: number; y: number }>({
    x: viewport.width / 2,
    y: viewport.height / 2,
  });
  const commitTimerRef = useRef<number | null>(null);
  const velocityRef = useRef({ vx: 0, vy: 0 });
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
  });

  const glideAnimRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
    from: CameraState;
    to: CameraState;
    arcZoom: boolean;
    source: 'human' | 'voice' | 'ai_mcp' | 'background';
    stepDirection: MonotonicStepDirection;
    stepPlan?: MonotonicStepPlan;
  } | null>(null);

  const rafRef = useRef<number | null>(null);
  const storeSyncRafRef = useRef<number | null>(null);

  const itemsById = useMemo(() => {
    const map = new Map<string, TravelItem>();
    for (const item of items) map.set(item.id, item);
    return map;
  }, [items]);

  const pinnedIds = useMemo(() => new Set(tripDock.map((s) => s.itemId)), [tripDock]);
  const watchlistSet = useMemo(() => new Set(watchlistIds), [watchlistIds]);
  const compareTraySet = useMemo(() => new Set(compareTrayIds), [compareTrayIds]);
  const curatedSet = useMemo(() => new Set(curatedLibraryIds), [curatedLibraryIds]);
  const advisorBackstageAllowed = canViewAdvisorBackstage(localRole, advisorBackstageEnabled);

  // Hybrid GPU Gesture Scale: pan runs at scale(1) with native crisp Retina typography;
  // active wheel/pinch frames composite at scale(camera.scale / committedScale) on the GPU.
  const applyGpuTransform = useCallback((cam: CameraState) => {
    if (worldRef.current) {
      const deltaScale = cam.scale / Math.max(0.01, committedScaleRef.current);
      worldRef.current.style.transform = `translate3d(${cam.x.toFixed(2)}px, ${cam.y.toFixed(2)}px, 0) scale(${deltaScale.toFixed(4)})`;
    }
  }, []);

  const scheduleCommittedScaleSettle = useCallback(
    (immediate = false) => {
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
      const commitNow = () => {
        const nextScale = cameraRef.current.scale;
        if (Math.abs(nextScale - committedScaleRef.current) > 0.002) {
          committedScaleRef.current = nextScale;
          setCommittedScale(nextScale);
          applyGpuTransform(cameraRef.current);
        }
      };
      if (immediate) {
        commitNow();
      } else {
        commitTimerRef.current = window.setTimeout(commitNow, COMMIT_SCALE_SETTLE_MS);
      }
    },
    [applyGpuTransform, setCommittedScale],
  );

  /**
   * Recomputes dynamic 4-6 card maxGridScale for the current viewport center with smooth
   * interpolation during lateral panning so moving between hero and uniform chunks never jolts.
   */
  const syncDynamicGridCap = useCallback(
    (cur: CameraState, immediate = false) => {
      const st = useOasisStore.getState();
      if (st.layout.totalItems === 0 || st.viewport.width <= 0 || st.viewport.height <= 0) return;

      const centerWorld = {
        x: (st.viewport.width / 2 - cur.x) / Math.max(0.01, cur.scale),
        y: (st.viewport.height / 2 - cur.y) / Math.max(0.01, cur.scale),
      };
      const targetCap = computeMaxGridScale(
        st.viewport.width,
        st.viewport.height,
        centerWorld,
        st.layout.rectsById,
      );
      const prevCap = maxGridScaleRef.current;
      const smoothedCap = immediate ? targetCap : prevCap + (targetCap - prevCap) * 0.22;

      if (Math.abs(smoothedCap - prevCap) > 0.004) {
        maxGridScaleRef.current = smoothedCap;
        setMaxGridScale(Number(smoothedCap.toFixed(4)));
      }

      // If freeform grid camera exceeds updated cap during lateral pan, ease it gently back onto cap
      if (!st.focusedItemId && !st.compareOverlayOpen && cur.scale > smoothedCap + 0.005) {
        const cx = st.viewport.width / 2;
        const cy = st.viewport.height / 2;
        const wx = (cx - cur.x) / cur.scale;
        const wy = (cy - cur.y) / cur.scale;
        cameraRef.current = {
          x: cx - wx * smoothedCap,
          y: cy - wy * smoothedCap,
          scale: smoothedCap,
        };
        applyGpuTransform(cameraRef.current);
      }
    },
    [applyGpuTransform, setMaxGridScale],
  );

  /**
   * Gentle Frame Settle:
   * When wheel/drag settles near maxGridScale (>= 0.92 * maxGridScale), applies a subtle
   * (<= 36px) magnetic pan nudge so none of the 4-6 primary cards is needlessly sliced in half.
   */
  const scheduleGentleFrameSettle = useCallback(() => {
    if (settleNudgeTimerRef.current !== null) {
      window.clearTimeout(settleNudgeTimerRef.current);
      settleNudgeTimerRef.current = null;
    }
    settleNudgeTimerRef.current = window.setTimeout(() => {
      settleNudgeTimerRef.current = null;
      const st = useOasisStore.getState();
      if (st.focusedItemId || st.compareOverlayOpen || dragRef.current.active || glideAnimRef.current?.active) {
        return;
      }
      const cur = cameraRef.current;
      const { dx, dy } = computeGentleFrameNudge({
        camera: cur,
        viewportWidth: st.viewport.width,
        viewportHeight: st.viewport.height,
        laidOutRects: st.layout.rectsById,
        maxGridScale: maxGridScaleRef.current,
        maxNudgePx: 36,
      });
      if (Math.abs(dx) >= 4 || Math.abs(dy) >= 4) {
        requestCameraGlide({
          x: cur.x + dx,
          y: cur.y + dy,
          scale: cur.scale,
          source: 'background',
          durationMs: 220,
        });
      }
    }, 240);
  }, [requestCameraGlide]);

  /**
   * Semantic Stage Sync (capped at LOD 2B on the freeform 4-6 card grid; LOD 3 / LOD 4
   * are entered purposefully via elastic detent, Compare Matrix, or explicit focus).
   */
  const syncSemanticStageAndFocalPromotion = useCallback(
    (cur: CameraState) => {
      // During a monotonic LOD +/- button step glide, the tick loop strictly owns
      // lodStage and committedScale so intermediate frames never flash opposite directions.
      const activeGlide = glideAnimRef.current;
      if (activeGlide?.active && activeGlide.stepDirection !== 0) {
        return;
      }

      syncDynamicGridCap(cur, false);
      const st = useOasisStore.getState();
      const prevStage = lodStageRef.current;
      let nextStage: LodStage;

      if (st.focusedItemId && st.focusedLod === 4) {
        nextStage = 'LOD 4';
      } else if ((st.focusedItemId && st.focusedLod === 3) || st.compareOverlayOpen) {
        nextStage = 'LOD 3';
      } else {
        const rawStage = resolveCameraLodStage(cur.scale, prevStage);
        const cappedRank = Math.min(stageRank(rawStage), stageRank('LOD 2B'));
        nextStage =
          cur.scale >= maxGridScaleRef.current * 0.92
            ? 'LOD 2B'
            : (['LOD 0', 'LOD 1', 'LOD 2A', 'LOD 2B'][cappedRank] as LodStage);
      }

      if (nextStage !== prevStage) {
        lodStageRef.current = nextStage;
        setLodStage(nextStage);
        scheduleCommittedScaleSettle(true);
      }
    },
    [scheduleCommittedScaleSettle, setLodStage, syncDynamicGridCap],
  );

  const scheduleStoreSync = useCallback(() => {
    if (storeSyncRafRef.current !== null) return;
    storeSyncRafRef.current = window.requestAnimationFrame(() => {
      storeSyncRafRef.current = null;
      const cur = cameraRef.current;
      setCamera({ ...cur });
      syncSemanticStageAndFocalPromotion(cur);
    });
  }, [setCamera, syncSemanticStageAndFocalPromotion]);

  useEffect(() => {
    cameraRef.current = camera;
    applyGpuTransform(camera);
  }, [camera, applyGpuTransform]);

  useEffect(() => {
    committedScaleRef.current = committedScale;
    applyGpuTransform(cameraRef.current);
  }, [committedScale, applyGpuTransform]);

  useEffect(() => {
    lodStageRef.current = lodStage;
  }, [lodStage]);

  useEffect(() => {
    maxGridScaleRef.current = maxGridScale;
  }, [maxGridScale]);

  // Keep LOD stage synced whenever focus or compare overlay opens/closes
  useEffect(() => {
    if (focusedItemId && focusedLod === 4) {
      setLodStage('LOD 4');
    } else if ((focusedItemId && focusedLod === 3) || compareOverlayOpen) {
      setLodStage('LOD 3');
    } else {
      syncSemanticStageAndFocalPromotion(cameraRef.current);
    }
  }, [compareOverlayOpen, focusedItemId, focusedLod, setLodStage, syncSemanticStageAndFocalPromotion]);

  // Recompute dynamic 4-6 card maxGridScale immediately on viewport or layout change
  useEffect(() => {
    syncDynamicGridCap(cameraRef.current, true);
  }, [layout.requestId, syncDynamicGridCap, viewport.height, viewport.width]);

  useEffect(() => {
    return commandBus.onCancelGlide((reason) => {
      glideAnimRef.current = null;
      velocityRef.current = { vx: 0, vy: 0 };
      clearPendingGlide();
      if (reason.includes('Double-Esc')) {
        clearGuideCallouts();
        pushNotification({
          title: 'Human Override Engaged',
          body: 'Double-Esc halted active agent navigation immediately.',
          channel: 'system',
        });
      }
    });
  }, [clearPendingGlide, clearGuideCallouts, pushNotification]);

  useEffect(() => {
    let resizeRaf: number | null = null;
    const updateSize = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      setViewport(w, h);
      focalScreenRef.current = { x: w / 2, y: h / 2 };
    };
    const scheduleUpdate = () => {
      if (resizeRaf !== null) return;
      resizeRaf = window.requestAnimationFrame(() => {
        resizeRaf = null;
        updateSize();
      });
    };
    updateSize();
    window.addEventListener('resize', scheduleUpdate);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(scheduleUpdate);
      ro.observe(containerRef.current);
    }
    return () => {
      window.removeEventListener('resize', scheduleUpdate);
      ro?.disconnect();
      if (resizeRaf !== null) window.cancelAnimationFrame(resizeRaf);
    };
  }, [setViewport]);

  // Keep camera inside world bounds whenever a Reflow or region scope shrinks the grid
  const lastBoundedLayoutIdRef = useRef<number>(layout.requestId);
  useEffect(() => {
    if (layout.requestId === lastBoundedLayoutIdRef.current || layout.totalItems === 0) return;
    lastBoundedLayoutIdRef.current = layout.requestId;

    const cur = cameraRef.current;
    const viewCenterWorldX = (viewport.width / 2 - cur.x) / cur.scale;
    const viewCenterWorldY = (viewport.height / 2 - cur.y) / cur.scale;
    const outOfBounds =
      viewCenterWorldX < 0 ||
      viewCenterWorldX > layout.worldWidth ||
      viewCenterWorldY < 0 ||
      viewCenterWorldY > layout.worldHeight;

    if (outOfBounds) {
      const topRect = Object.values(layout.rectsById).sort((a, b) => a.rank - b.rank)[0];
      if (!topRect) return;
      const cx = topRect.x + topRect.width / 2;
      const cy = topRect.y + topRect.height / 2;
      const targetScale = Math.min(1.15, Math.max(0.85, cur.scale));
      requestCameraGlide({
        x: viewport.width / 2 - cx * targetScale,
        y: viewport.height / 2 - cy * targetScale,
        scale: targetScale,
        source: 'background',
        durationMs: 420,
      });
    }
  }, [layout, requestCameraGlide, viewport.height, viewport.width]);

  // Trigger camera glides dispatched through the store
  useEffect(() => {
    if (!pendingGlide) return;
    const g = pendingGlide;
    commandBus.dispatch(
      g.source,
      'CAMERA_GLIDE',
      () => {
        // Invariant 1: Cancel active momentum, commit timers, and settle nudges immediately before reading startScale
        velocityRef.current = { vx: 0, vy: 0 };
        if (commitTimerRef.current !== null) {
          window.clearTimeout(commitTimerRef.current);
          commitTimerRef.current = null;
        }
        if (settleNudgeTimerRef.current !== null) {
          window.clearTimeout(settleNudgeTimerRef.current);
          settleNudgeTimerRef.current = null;
        }

        const startCam = { ...cameraRef.current };
        const clampedTargetScale = Math.max(MIN_SCALE, Math.min(maxGridScaleRef.current, g.scale));
        const stepDirection: MonotonicStepDirection = g.stepDirection ?? 0;

        // Invariant 2: Never mutate committedScale ahead of camera.scale on frame 0;
        // anchor committedScale to startCam.scale only if it drifted while idle.
        if (stepDirection !== 0 && Math.abs(committedScaleRef.current - startCam.scale) > 0.002) {
          committedScaleRef.current = startCam.scale;
          setCommittedScale(startCam.scale);
          applyGpuTransform(startCam);
        }

        const startStage = g.startStage ?? lodStageRef.current;
        const targetStage =
          g.targetStage ??
          (clampedTargetScale >= maxGridScaleRef.current * 0.92
            ? 'LOD 2B'
            : resolveCameraLodStage(clampedTargetScale, startStage));

        const stepPlan: MonotonicStepPlan | undefined =
          stepDirection !== 0
            ? {
                direction: stepDirection,
                startScale: startCam.scale,
                startStage,
                startRank: Math.min(3, stageRank(startStage)),
                targetScale: clampedTargetScale,
                targetStage,
                targetRank: Math.min(3, stageRank(targetStage)),
                action: 'grid_glide',
              }
            : undefined;

        focalScreenRef.current = { x: viewport.width / 2, y: viewport.height / 2 };
        glideAnimRef.current = {
          active: true,
          startTime: performance.now(),
          duration: g.durationMs ?? 500,
          from: startCam,
          to: {
            x: g.x,
            y: g.y,
            scale: clampedTargetScale,
          },
          arcZoom: Boolean(g.arcZoom),
          source: g.source,
          stepDirection,
          stepPlan,
        };
      },
      g,
    );
    clearPendingGlide();
  }, [pendingGlide, applyGpuTransform, clearPendingGlide, setCommittedScale, viewport.height, viewport.width]);

  // Main 60-120fps physics loop: smooth momentum inertia & curved camera glides
  useEffect(() => {
    let running = true;

    const tick = (now: number) => {
      if (!running) return;
      let dirty = false;

      if (glideAnimRef.current?.active) {
        const anim = glideAnimRef.current;
        const tRaw = Math.min(1, (now - anim.startTime) / anim.duration);
        const ease = 1 - Math.pow(1 - tRaw, 3);

        if (anim.stepDirection !== 0 && anim.stepPlan) {
          // Invariants 2 & 3: Monotonic scale & LOD latch; commit committedScale atomically only at landing (tRaw >= 1)
          const frame = evaluateMonotonicStepFrame({
            plan: anim.stepPlan,
            t: tRaw,
            maxGridScale: maxGridScaleRef.current,
          });
          cameraRef.current = {
            x: anim.from.x + (anim.to.x - anim.from.x) * ease,
            y: anim.from.y + (anim.to.y - anim.from.y) * ease,
            scale: frame.scale,
          };
          if (frame.lodStage !== lodStageRef.current) {
            lodStageRef.current = frame.lodStage;
            setLodStage(frame.lodStage);
          }
          if (frame.shouldCommitScale) {
            cameraRef.current = { ...anim.to, scale: frame.scale };
            committedScaleRef.current = frame.committedScale;
            setCommittedScale(frame.committedScale);
            setCamera({ ...cameraRef.current });
            applyGpuTransform(cameraRef.current);
            glideAnimRef.current = null;
            commandBus.setActiveGlide(null);
          } else {
            applyGpuTransform(cameraRef.current);
          }
          dirty = true;
        } else {
          let scale = anim.from.scale + (anim.to.scale - anim.from.scale) * ease;
          if (anim.arcZoom) {
            const arcDip = Math.sin(tRaw * Math.PI) * 0.2;
            scale = Math.max(MIN_SCALE, scale * (1 - arcDip));
          }

          cameraRef.current = {
            x: anim.from.x + (anim.to.x - anim.from.x) * ease,
            y: anim.from.y + (anim.to.y - anim.from.y) * ease,
            scale,
          };
          applyGpuTransform(cameraRef.current);
          dirty = true;

          if (tRaw >= 1) {
            cameraRef.current = { ...anim.to };
            applyGpuTransform(cameraRef.current);
            glideAnimRef.current = null;
            commandBus.setActiveGlide(null);
            scheduleCommittedScaleSettle(true);
          }
        }
      } else if (!dragRef.current.active) {
        const { vx, vy } = velocityRef.current;
        if (Math.abs(vx) > MIN_VELOCITY || Math.abs(vy) > MIN_VELOCITY) {
          cameraRef.current = {
            ...cameraRef.current,
            x: cameraRef.current.x + vx,
            y: cameraRef.current.y + vy,
          };
          velocityRef.current = {
            vx: vx * FRICTION,
            vy: vy * FRICTION,
          };
          applyGpuTransform(cameraRef.current);
          dirty = true;
        }
      }

      if (dirty) {
        scheduleStoreSync();
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      running = false;
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (storeSyncRafRef.current !== null) window.cancelAnimationFrame(storeSyncRafRef.current);
      if (commitTimerRef.current !== null) window.clearTimeout(commitTimerRef.current);
      if (detentDecayTimerRef.current !== null) window.clearTimeout(detentDecayTimerRef.current);
      if (settleNudgeTimerRef.current !== null) window.clearTimeout(settleNudgeTimerRef.current);
    };
  }, [applyGpuTransform, scheduleCommittedScaleSettle, scheduleStoreSync]);

  // Clean 1-Notch Return to 4-6 Card LOD 2B Grid Cap (eliminating any 1-3 card raw grid states)
  const exitOverlaysToGridCap = useCallback(() => {
    const st = useOasisStore.getState();
    const cur = cameraRef.current;
    const cap = maxGridScaleRef.current;
    setFocusedItem(null);
    closeCompareOverlay();
    overscrollImpulseRef.current = 0;
    setZoomDetent(0, null, null);

    const cx = st.viewport.width / 2;
    const cy = st.viewport.height / 2;
    const wx = (cx - cur.x) / Math.max(0.01, cur.scale);
    const wy = (cy - cur.y) / Math.max(0.01, cur.scale);
    cameraRef.current = {
      x: cx - wx * cap,
      y: cy - wy * cap,
      scale: cap,
    };
    committedScaleRef.current = cap;
    setCommittedScale(cap);
    setCamera({ ...cameraRef.current });
    applyGpuTransform(cameraRef.current);
    setLodStage('LOD 2B');
  }, [applyGpuTransform, closeCompareOverlay, setCamera, setCommittedScale, setFocusedItem, setLodStage, setZoomDetent]);

  // Shared cursor-centered zoom handler with Dynamic 4-6 Card Grid Ceiling & Elastic Detent
  const handleZoomWheelEvent = useCallback(
    (e: WheelEvent) => {
      const el = containerRef.current;
      if (!el) return;
      commandBus.signalHumanInterrupt();
      glideAnimRef.current = null;

      const cur = cameraRef.current;
      const st = useOasisStore.getState();
      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      focalScreenRef.current = { x: cursorX, y: cursorY };

      const worldX = (cursorX - cur.x) / Math.max(0.01, cur.scale);
      const worldY = (cursorY - cur.y) / Math.max(0.01, cur.scale);

      const step = stepElasticZoomDetent({
        currentScale: cur.scale,
        maxGridScale: maxGridScaleRef.current,
        minScale: MIN_SCALE,
        deltaY: e.deltaY,
        currentImpulse: overscrollImpulseRef.current,
        focusedItemId: st.focusedItemId,
        focusedLod: st.focusedLod,
        compareOverlayOpen: st.compareOverlayOpen,
        focalWorldPoint: { x: worldX, y: worldY },
        laidOutRects: st.layout.rectsById,
        compareTrayIds: st.compareTrayIds,
        zoomIntensity: e.deltaMode === 1 ? 0.08 : 0.0044,
      });

      if (detentDecayTimerRef.current !== null) {
        window.clearTimeout(detentDecayTimerRef.current);
        detentDecayTimerRef.current = null;
      }

      if (step.kind === 'exit_to_lod3_focus') {
        overscrollImpulseRef.current = 0;
        setZoomDetent(0, null, null);
        setFocusedItem(step.itemId, 3, 'zoom');
        return;
      }

      if (step.kind === 'exit_to_grid_cap') {
        exitOverlaysToGridCap();
        return;
      }

      if (step.kind === 'trigger_compare') {
        overscrollImpulseRef.current = 0;
        setZoomDetent(0, null, null);
        openCompareOverlay(step.itemIds);
        pushNotification({
          title:
            step.reason === 'boundary_zone'
              ? 'Boundary-Zoom 2-Card Compare'
              : `Side-by-Side Compare (${step.itemIds.length})`,
          body: 'Live rates verified exclusively for your finalists · Zoom out 1 notch to return to 4–6 card grid.',
          channel: 'system',
        });
        return;
      }

      if (step.kind === 'trigger_focus') {
        overscrollImpulseRef.current = 0;
        setZoomDetent(0, null, null);
        setFocusedItem(step.itemId, step.lod, 'zoom');
        return;
      }

      if (step.kind === 'detent_charge') {
        overscrollImpulseRef.current = step.nextImpulse;
        setZoomDetent(step.nextImpulse, step.detentLabel, { x: cursorX, y: cursorY });
        detentDecayTimerRef.current = window.setTimeout(() => {
          overscrollImpulseRef.current = 0;
          setZoomDetent(0, null, null);
        }, DETENT_DECAY_MS);
        return;
      }

      // Standard clamped freeform grid zoom ([MIN_SCALE, maxGridScale])
      overscrollImpulseRef.current = 0;
      if (st.zoomDetentProgress > 0) setZoomDetent(0, null, null);

      const nextScale = step.nextScale;
      cameraRef.current = {
        x: cursorX - worldX * nextScale,
        y: cursorY - worldY * nextScale,
        scale: nextScale,
      };
      velocityRef.current = { vx: 0, vy: 0 };

      applyGpuTransform(cameraRef.current);
      scheduleCommittedScaleSettle(false);
      scheduleStoreSync();
      scheduleGentleFrameSettle();
    },
    [
      applyGpuTransform,
      exitOverlaysToGridCap,
      openCompareOverlay,
      pushNotification,
      scheduleCommittedScaleSettle,
      scheduleGentleFrameSettle,
      scheduleStoreSync,
      setFocusedItem,
      setZoomDetent,
    ],
  );

  // Wheel handler on main canvas
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      const st = useOasisStore.getState();
      if ((st.focusedItemId || st.compareOverlayOpen) && !(e.ctrlKey || e.metaKey)) return;

      e.preventDefault();
      setFollowingPeerId(null);
      if (e.ctrlKey || e.metaKey) {
        handleZoomWheelEvent(e);
        return;
      }

      commandBus.signalHumanInterrupt();
      glideAnimRef.current = null;
      const cur = cameraRef.current;
      cameraRef.current = {
        ...cur,
        x: cur.x - e.deltaX,
        y: cur.y - e.deltaY,
      };
      velocityRef.current = {
        vx: -e.deltaX * 0.16,
        vy: -e.deltaY * 0.16,
      };
      focalScreenRef.current = { x: viewport.width / 2, y: viewport.height / 2 };

      applyGpuTransform(cameraRef.current);
      scheduleStoreSync();
      scheduleGentleFrameSettle();
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [
    applyGpuTransform,
    handleZoomWheelEvent,
    scheduleGentleFrameSettle,
    scheduleStoreSync,
    setFollowingPeerId,
    viewport.height,
    viewport.width,
  ]);

  // Lateral Neighbor Shifting for LOD 3 Workbench
  const focusedNeighbors = useMemo(() => {
    if (!focusedItemId || focusedLod !== 3) return [];
    const currentRect = layout.rectsById[focusedItemId];
    if (!currentRect) return [];
    const curCx = currentRect.x + currentRect.width / 2;
    const curCy = currentRect.y + currentRect.height / 2;

    let bestPrev: { item: TravelItem; rect: LayoutRect; dist: number } | null = null;
    let bestNext: { item: TravelItem; rect: LayoutRect; dist: number } | null = null;

    for (const r of Object.values(layout.rectsById)) {
      if (r.id === focusedItemId) continue;
      const it = itemsById.get(r.id);
      if (!it) continue;
      const rx = r.x + r.width / 2;
      const ry = r.y + r.height / 2;
      const dx = rx - curCx;
      const dy = ry - curCy;
      const dist = Math.hypot(dx, dy * 1.4);
      if (dx < -20 && (!bestPrev || dist < bestPrev.dist)) {
        bestPrev = { item: it, rect: r, dist };
      } else if (dx > 20 && (!bestNext || dist < bestNext.dist)) {
        bestNext = { item: it, rect: r, dist };
      }
    }

    const out: Array<{ direction: 'prev' | 'next'; item: TravelItem; rect: LayoutRect }> = [];
    if (bestPrev) out.push({ direction: 'prev', item: bestPrev.item, rect: bestPrev.rect });
    if (bestNext) out.push({ direction: 'next', item: bestNext.item, rect: bestNext.rect });
    return out;
  }, [focusedItemId, focusedLod, itemsById, layout.rectsById]);

  const handleShiftNeighbor = useCallback(
    (neighborItemId: string) => {
      const rect = layout.rectsById[neighborItemId];
      if (!rect) return;
      const targetScale = maxGridScaleRef.current;
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;
      requestCameraGlide({
        x: viewport.width / 2 - cx * targetScale,
        y: viewport.height / 2 - cy * targetScale,
        scale: targetScale,
        source: 'human',
        durationMs: 360,
      });
      setFocusedItem(neighborItemId, 3, 'zoom');
    },
    [layout.rectsById, requestCameraGlide, setFocusedItem, viewport.height, viewport.width],
  );

  // Keyboard shortcuts: Esc step-out, double-Esc halt, +/- zoom, Left/Right neighbor shift at LOD 3
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        setFollowingPeerId(null);
        const { isDoubleEsc } = commandBus.handleEscapePress();
        if (isDoubleEsc) {
          exitOverlaysToGridCap();
          return;
        }
        const st = useOasisStore.getState();
        if (st.focusedLod === 4 && st.focusedItemId) {
          setFocusedItem(st.focusedItemId, 3);
          return;
        }
        if (st.focusedItemId || st.compareOverlayOpen) {
          exitOverlaysToGridCap();
          return;
        }
        const cur = cameraRef.current;
        const targetScale =
          cur.scale > 1.55 ? 1.25 : cur.scale > 1.05 ? 0.92 : Math.max(MIN_SCALE, cur.scale * 0.72);
        const cx = st.viewport.width / 2;
        const cy = st.viewport.height / 2;
        const worldX = (cx - cur.x) / cur.scale;
        const worldY = (cy - cur.y) / cur.scale;
        requestCameraGlide({
          x: cx - worldX * targetScale,
          y: cy - worldY * targetScale,
          scale: targetScale,
          source: 'human',
          durationMs: 340,
        });
        return;
      }

      if (inInput) return;

      // Backspace / Delete dismisses hovered card via Scoped Option Elimination (0 profile drift)
      if ((e.key === 'Backspace' || e.key === 'Delete') && hoveredItemId) {
        e.preventDefault();
        prevFlipRectsRef.current = captureCardRects(worldRef.current);
        eliminateItem(hoveredItemId);
        return;
      }

      if (focusedLod === 3 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const dir = e.key === 'ArrowLeft' ? 'prev' : 'next';
        const nb = focusedNeighbors.find((n) => n.direction === dir);
        if (nb) {
          e.preventDefault();
          handleShiftNeighbor(nb.item.id);
        }
        return;
      }

      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        const cur = cameraRef.current;
        const cap = maxGridScaleRef.current;
        const st = useOasisStore.getState();
        if (st.focusedItemId && st.focusedLod === 3) {
          setFocusedItem(st.focusedItemId, 4, 'zoom');
          return;
        }
        if (cur.scale >= cap - 0.02) {
          const cx = viewport.width / 2;
          const cy = viewport.height / 2;
          const wx = (cx - cur.x) / cur.scale;
          const wy = (cy - cur.y) / cur.scale;
          if (st.compareTrayIds.length >= 2) {
            openCompareOverlay();
          } else {
            const focal = findFocalRectAtWorldPoint(st.layout, wx, wy);
            if (focal) setFocusedItem(focal.id, 3, 'zoom');
          }
          return;
        }
        const nextScale = Math.min(cap, cur.scale * 1.25);
        const cx = viewport.width / 2;
        const cy = viewport.height / 2;
        focalScreenRef.current = { x: cx, y: cy };
        const wx = (cx - cur.x) / cur.scale;
        const wy = (cy - cur.y) / cur.scale;
        requestCameraGlide({
          x: cx - wx * nextScale,
          y: cy - wy * nextScale,
          scale: nextScale,
          source: 'human',
          durationMs: 280,
        });
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        const st = useOasisStore.getState();
        if (st.focusedItemId && st.focusedLod === 4) {
          setFocusedItem(st.focusedItemId, 3, 'zoom');
          return;
        }
        if (st.focusedItemId || st.compareOverlayOpen) {
          exitOverlaysToGridCap();
          return;
        }
        const cur = cameraRef.current;
        const nextScale = Math.max(MIN_SCALE, cur.scale / 1.25);
        const cx = viewport.width / 2;
        const cy = viewport.height / 2;
        focalScreenRef.current = { x: cx, y: cy };
        const wx = (cx - cur.x) / cur.scale;
        const wy = (cy - cur.y) / cur.scale;
        requestCameraGlide({
          x: cx - wx * nextScale,
          y: cy - wy * nextScale,
          scale: nextScale,
          source: 'human',
          durationMs: 280,
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    exitOverlaysToGridCap,
    focusedLod,
    focusedNeighbors,
    handleShiftNeighbor,
    openCompareOverlay,
    requestCameraGlide,
    setFocusedItem,
    setFollowingPeerId,
    viewport.height,
    viewport.width,
  ]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || focusedItemId || compareOverlayOpen) return;
    setFollowingPeerId(null);
    commandBus.signalHumanInterrupt();
    glideAnimRef.current = null;
    velocityRef.current = { vx: 0, vy: 0 };
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: performance.now(),
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    const totalMove =
      Math.abs(e.clientX - dragRef.current.startX) + Math.abs(e.clientY - dragRef.current.startY);
    if (totalMove > 5) {
      dragRef.current.moved = true;
    }

    const now = performance.now();
    const dt = Math.max(8, now - dragRef.current.lastTime);
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    dragRef.current.lastTime = now;

    cameraRef.current = {
      ...cameraRef.current,
      x: cameraRef.current.x + dx,
      y: cameraRef.current.y + dy,
    };
    velocityRef.current = {
      vx: (dx / dt) * 15,
      vy: (dy / dt) * 15,
    };

    applyGpuTransform(cameraRef.current);
    scheduleStoreSync();
  };

  const onPointerUp = () => {
    const wasDragging = dragRef.current.active;
    dragRef.current.active = false;
    if (wasDragging) scheduleGentleFrameSettle();
  };

  // Click-to-advance: glides up to the 4-6 card LOD 2B cap, then promotes cleanly to LOD 3 Focus
  const handleCardClick = useCallback(
    (item: TravelItem, rect: LayoutRect) => {
      if (dragRef.current.moved) {
        dragRef.current.moved = false;
        return;
      }

      const cur = cameraRef.current;
      const cap = maxGridScaleRef.current;
      const centerX = rect.x + rect.width / 2;
      const centerY = rect.y + rect.height / 2;

      if (cur.scale < Math.min(1.28, cap * 0.82)) {
        // Glide to LOD 2A shortlist density
        const targetScale = Math.min(cap, 1.38);
        requestCameraGlide({
          x: viewport.width / 2 - centerX * targetScale,
          y: viewport.height / 2 - centerY * targetScale,
          scale: targetScale,
          source: 'human',
          durationMs: 360,
        });
      } else if (cur.scale < cap * 0.94) {
        // Glide cleanly to the dynamic 4-6 card LOD 2B cap
        requestCameraGlide({
          x: viewport.width / 2 - centerX * cap,
          y: viewport.height / 2 - centerY * cap,
          scale: cap,
          source: 'human',
          durationMs: 340,
        });
      } else {
        // Already at the 4-6 card LOD 2B cap: promote cleanly into LOD 3 Live Workbench
        setFocusedItem(item.id, 3, 'click');
      }
    },
    [requestCameraGlide, setFocusedItem, viewport.height, viewport.width],
  );

  const handleQuickPin = useCallback(
    (item: TravelItem) => {
      const tier = item.liveInventory.tiers[0];
      pinToTrip({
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
      pushNotification({
        title: 'Quick-Pinned to Trip Dock',
        body: `${item.title} added ($${item.effectiveCost.toLocaleString()} net).`,
        channel: 'system',
      });
    },
    [pinToTrip, pushNotification],
  );

  // 2D Tile Virtualizer: mount ONLY spatial chunks intersecting viewport + 1-tile overscan buffer
  const visibleTiles = useMemo(() => {
    if (layout.tiles.length === 0) return [];
    const viewWorldMinX = -camera.x / camera.scale;
    const viewWorldMinY = -camera.y / camera.scale;
    const viewWorldMaxX = (viewport.width - camera.x) / camera.scale;
    const viewWorldMaxY = (viewport.height - camera.y) / camera.scale;

    const minCol = Math.floor(viewWorldMinX / layout.tileWidth) - 1;
    const maxCol = Math.floor(viewWorldMaxX / layout.tileWidth) + 1;
    const minRow = Math.floor(viewWorldMinY / layout.tileHeight) - 1;
    const maxRow = Math.floor(viewWorldMaxY / layout.tileHeight) + 1;

    return layout.tiles.filter(
      (tile) =>
        tile.tileX >= minCol &&
        tile.tileX <= maxCol &&
        tile.tileY >= minRow &&
        tile.tileY <= maxRow,
    );
  }, [
    camera.scale,
    camera.x,
    camera.y,
    layout.tileHeight,
    layout.tileWidth,
    layout.tiles,
    viewport.height,
    viewport.width,
  ]);

  // Spotlight Mode off-screen radar pips
  const radarPips = useMemo(() => {
    if (searchMode !== 'spotlight' || !parsedIntent || !parsedIntent.rawQuery.trim()) return [];
    const margin = 44;
    const pips: Array<{
      id: string;
      x: number;
      y: number;
      worldX: number;
      worldY: number;
      label: string;
    }> = [];

    for (const rect of Object.values(layout.rectsById)) {
      if (!rect.matchesSearch) continue;
      const sx = rect.x * camera.scale + camera.x + (rect.width * camera.scale) / 2;
      const sy = rect.y * camera.scale + camera.y + (rect.height * camera.scale) / 2;
      const offscreen =
        sx < margin ||
        sx > viewport.width - margin ||
        sy < margin ||
        sy > viewport.height - margin;

      if (offscreen) {
        const clampedX = Math.max(52, Math.min(viewport.width - 52, sx));
        const clampedY = Math.max(64, Math.min(viewport.height - 92, sy));
        const item = itemsById.get(rect.id);
        pips.push({
          id: rect.id,
          x: clampedX,
          y: clampedY,
          worldX: rect.x + rect.width / 2,
          worldY: rect.y + rect.height / 2,
          label: item?.title ?? rect.id,
        });
      }
      if (pips.length >= 14) break;
    }
    return pips;
  }, [
    camera.scale,
    camera.x,
    camera.y,
    itemsById,
    layout.rectsById,
    parsedIntent,
    searchMode,
    viewport.height,
    viewport.width,
  ]);

  // Visible 4-6 grid candidates for CompareWorkbenchOverlay's Swap Candidate picker
  const visibleGridCandidates = useMemo(() => {
    const viewMinX = -camera.x / Math.max(0.01, camera.scale);
    const viewMinY = -camera.y / Math.max(0.01, camera.scale);
    const viewMaxX = (viewport.width - camera.x) / Math.max(0.01, camera.scale);
    const viewMaxY = (viewport.height - camera.y) / Math.max(0.01, camera.scale);

    const matched: Array<{ item: TravelItem; rank: number }> = [];
    for (const tile of visibleTiles) {
      for (const rect of tile.items) {
        if (
          rect.x + rect.width >= viewMinX &&
          rect.x <= viewMaxX &&
          rect.y + rect.height >= viewMinY &&
          rect.y <= viewMaxY
        ) {
          const item = itemsById.get(rect.id);
          if (item) matched.push({ item, rank: rect.rank });
        }
      }
    }
    return matched
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 8)
      .map((m) => m.item);
  }, [camera.scale, camera.x, camera.y, itemsById, viewport.height, viewport.width, visibleTiles]);

  // Auto-engage one-handed Now-Locked camera on mobile (< 768px) in on_trip mode
  useEffect(() => {
    if (viewMode === 'on_trip' && viewport.width > 0 && viewport.width < 768) {
      setNowLockedMode(true);
    }
  }, [setNowLockedMode, viewMode, viewport.width]);

  const onTripTimeline = useMemo(() => {
    if (viewMode !== 'on_trip') return null;
    return buildOnTripTimeline({
      nowMinute: onTripNowMinute,
      tripDock,
      catalog: items,
      constitution: tripConstitution,
      saliencePolicy,
      splitBlocks,
      disruptedAnchorIds: activeDisruption ? [activeDisruption.affectedAnchorId] : [],
      timeShiftByAnchorId: onTripTimeShifts,
    });
  }, [
    activeDisruption,
    items,
    onTripNowMinute,
    onTripTimeShifts,
    saliencePolicy,
    splitBlocks,
    tripConstitution,
    tripDock,
    viewMode,
  ]);

  const atGridCap = camera.scale >= maxGridScale * 0.92;

  const isSpotlightQueryActive =
    searchMode === 'spotlight' && Boolean(parsedIntent && parsedIntent.rawQuery.trim().length > 0);
  const deltaScale = camera.scale / Math.max(0.01, committedScale);

  return (
    <div
      ref={containerRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(OASIS_CARD_DRAG_MIME)) {
          e.preventDefault();
        }
      }}
      onDrop={(e) => {
        const raw = e.dataTransfer.getData(OASIS_CARD_DRAG_MIME);
        const payload = decodeCardDragPayload(raw);
        if (payload && payload.source === 'thread') {
          e.preventDefault();
          pullCardFromChatToGrid({
            itemId: payload.itemId,
            attachment: payload.attachment,
          });
        }
      }}
      className="relative h-full w-full overflow-hidden bg-[#060709] cursor-grab active:cursor-grabbing touch-none"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(245,158,11,0.05),transparent_65%)]" />

      {viewMode === 'on_trip' && onTripTimeline && !vectorMapMode && (
        <OnTripTimelineOverlay
          timeline={onTripTimeline}
          compareTrayIds={compareTrayIds}
          onFocusAnchor={(anchor) => setFocusedItem(anchor.itemId, 3, 'click')}
          onCompareGapCandidates={(cands) => openCompareOverlay(cands.map((c) => c.item.id))}
          onToggleCompareItem={toggleCompareTrayItem}
          onSlotGapCandidate={(cand) => {
            handleQuickPin(cand.item);
            pushNotification({
              title: 'Slotted Into Free Gap',
              body: `${cand.item.title} (${cand.walkMin}m walk) added to Trip Dock.`,
              channel: 'system',
            });
          }}
        />
      )}

      {viewMode === 'on_trip' && onTripTimeline && vectorMapMode && (
        <OnTripVectorMap
          timeline={onTripTimeline}
          peers={peers}
          offlineMode={offlineMode}
          onSelectAnchor={(anchor) => setFocusedItem(anchor.itemId, 3, 'click')}
          onSlotGapCandidate={(cand) => handleQuickPin(cand.item)}
          onCompareGapCandidates={(cands) => openCompareOverlay(cands.map((c) => c.item.id))}
          onBackToMosaic={() => setVectorMapMode(false)}
        />
      )}

      {/* Phase 4B Mobile / One-Handed Now-Locked Controller */}
      {viewMode === 'on_trip' && onTripTimeline && nowLockedMode && !vectorMapMode && (
        <NowLockedBar
          timeline={onTripTimeline}
          activeIndex={nowLockedIdx}
          offlineMode={offlineMode}
          pendingOfflineCount={pendingOfflineQueueCount}
          onStepIndex={(nextIdx) => {
            setNowLockedIdx(nextIdx);
            const anchor = onTripTimeline.anchors[nextIdx];
            const rect = anchor ? layout.rectsById[anchor.itemId] : undefined;
            if (rect) {
              const targetScale = maxGridScaleRef.current;
              requestCameraGlide({
                x: viewport.width / 2 - (rect.x + rect.width / 2) * targetScale,
                y: viewport.height / 2 - (rect.y + rect.height / 2) * targetScale,
                scale: targetScale,
                source: 'human',
                durationMs: 320,
              });
            }
          }}
          onOpenQrPass={(anchor) => setFocusedItem(anchor.itemId, 3, 'click')}
          onUnlockGrid={() => setNowLockedMode(false)}
        />
      )}

      {/* Phase 4B Pre-Solved Disruption Audibles Drawer */}
      <AudibleAlertDrawer
        disruption={activeDisruption}
        open={audibleDrawerOpen}
        appliedAudibleId={appliedAudibleId}
        onClose={() => setAudibleDrawerOpen(false)}
        onApplyAudible={(aud) => {
          applyAudiblePlan(aud.id, { callerSource: 'human_ui' });
        }}
        onCompareAudibles={(ids) => {
          setAudibleDrawerOpen(false);
          openCompareOverlay(ids);
        }}
        onBrowseSwaps={(ids) => {
          setAudibleDrawerOpen(false);
          setGuideCallouts(
            ids.slice(0, 3).map((id, i) => ({
              id: `audible-swap-${i}`,
              itemId: id,
              label: `Verified Swap #${i + 1}`,
              note: 'Crisis-triage refundable replacement',
              createdAt: Date.now(),
            })),
          );
        }}
        onClearDisruption={clearDisruption}
      />

      {/* Hybrid GPU-Composited World Layer (panning runs at scale(1) with native Retina crispness!) */}
      <div
        ref={worldRef}
        style={{
          transformOrigin: '0 0',
          transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${deltaScale})`,
          willChange: 'transform',
        }}
        className="absolute left-0 top-0"
      >
        {visibleTiles.map((tile) => (
          <div key={tile.key} data-tile-key={tile.key} className="absolute left-0 top-0">
            {tile.items.map((rect) => {
              const item = itemsById.get(rect.id);
              if (!item) return null;
              const vote = votesByItem[rect.id];
              const upCount = vote?.upvotes.length ?? 0;
              const vetoCount = vote?.vetoes.length ?? 0;
              const hasUpvoted = vote?.upvotes.includes(localUser.userId) ?? false;
              const hasVetoed = vote?.vetoes.includes(localUser.userId) ?? false;
              const coViewers = peers.filter(
                (p) => p.focusedItemId === rect.id || p.activeHoverItemId === rect.id,
              );
              const cardStage = resolveCardLodStage({
                cameraStage: lodStage,
                scale: committedScale,
                rectWidth: rect.width,
                rectHeight: rect.height,
                isFocalCard: false,
                atGridCap,
              });
              const cRank = stageRank(cardStage);

              const voteSummarySlot =
                cRank >= 1 ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center justify-between gap-1.5 text-[10px]"
                  >
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Upvote ${item.title}`}
                        onClick={() => castVote(item.id, hasUpvoted ? 'clear' : 'upvote')}
                        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 border transition cursor-pointer ${
                          hasUpvoted
                            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                            : 'bg-black/55 border-white/15 text-zinc-300 hover:border-emerald-400/60'
                        }`}
                      >
                        <ThumbsUp className="h-2.5 w-2.5" />
                        <span className="font-mono-tabular">{upCount}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Veto ${item.title}`}
                        onClick={() => castVote(item.id, hasVetoed ? 'clear' : 'veto')}
                        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 border transition cursor-pointer ${
                          hasVetoed
                            ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                            : 'bg-black/55 border-white/15 text-zinc-300 hover:border-rose-400/60'
                        }`}
                      >
                        <Ban className="h-2.5 w-2.5" />
                        {vetoCount > 0 && <span className="font-mono-tabular">{vetoCount}</span>}
                      </button>
                    </div>
                    {coViewers.length > 0 && (
                      <div className="flex items-center -space-x-1">
                        {coViewers.map((p) => (
                          <span
                            key={p.userId}
                            title={`${p.name} viewing (${p.currentLod})`}
                            style={{ backgroundColor: p.color }}
                            className="flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-black ring-1 ring-black"
                          >
                            {p.name[0]}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null;

              return (
                <MosaicCard
                  key={rect.id}
                  item={item}
                  rect={rect}
                  committedScale={committedScale}
                  cameraStage={lodStage}
                  effectiveCostMode={effectiveCostMode}
                  dimmed={isSpotlightQueryActive && !rect.matchesSearch}
                  isFocalDimmed={Boolean(
                    (focusedItemId && focusedItemId !== rect.id) || compareOverlayOpen,
                  )}
                  viewMode={viewMode}
                  isPinned={pinnedIds.has(rect.id)}
                  isWatchlisted={watchlistSet.has(rect.id)}
                  isInCompareTray={compareTraySet.has(rect.id)}
                  atGridCap={atGridCap}
                  saliencePolicy={saliencePolicy}
                  hasActivePoll={(pollsByItem[rect.id]?.length ?? 0) > 0}
                  advisorBackstageAllowed={advisorBackstageAllowed}
                  isCuratedPreferred={curatedSet.has(rect.id)}
                  onCardClick={handleCardClick}
                  onQuickPin={handleQuickPin}
                  onToggleWatchlist={toggleWatchlist}
                  onToggleCompare={(id) => {
                    toggleCompareTrayItem(id);
                    const topDim = rect.attributions?.[0]?.dimension ?? 'effectiveCost';
                    recordImplicitSignal(topDim, 1);
                  }}
                  onEliminate={(id) => {
                    prevFlipRectsRef.current = captureCardRects(worldRef.current);
                    eliminateItem(id);
                  }}
                  onSteerSalience={(dim, delta, label) => {
                    nudgeSalienceWeight(dim, delta);
                    pushNotification({
                      title: delta > 0 ? 'Boosted Preference Signal' : 'De-Emphasized Signal',
                      body: `${label} (${delta > 0 ? '+' : ''}${Math.round(delta * 100)}%) — mosaic re-weighting live.`,
                      channel: 'system',
                    });
                  }}
                  onImplicitSignal={recordImplicitSignal}
                  onHoverChange={setHoveredItemId}
                  voteSummarySlot={voteSummarySlot}
                  threadSlot={<CardThreadPanel itemId={item.id} stage={cardStage} />}
                />
              );
            })}
          </div>
        ))}

        {/* Collaborator World-Space Cursors */}
        <WorldCollaboratorCursors peers={peers} committedScale={committedScale} />

        {/* Visual Guide Mode Overlay (counter-scaled world positions) */}
        {guideModeActive &&
          guideCallouts.map((callout) => {
            const rect = layout.rectsById[callout.itemId];
            if (!rect) return null;
            return (
              <div
                key={callout.id}
                style={{
                  left: `${rect.x * committedScale - 4}px`,
                  top: `${rect.y * committedScale - 4}px`,
                  width: `${rect.width * committedScale + 8}px`,
                  height: `${rect.height * committedScale + 8}px`,
                }}
                className="guide-spotlight-ring pointer-events-none absolute z-30 rounded-[18px] border-2 border-amber-400"
              >
                <div className="absolute -top-10 left-3 flex items-center gap-2 whitespace-nowrap rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-black shadow-[0_8px_28px_rgba(245,158,11,0.55)]">
                  <Compass className="h-3.5 w-3.5" />
                  <span>{callout.label}</span>
                  <span className="font-normal opacity-80">· {callout.note}</span>
                </div>
              </div>
            );
          })}
      </div>

      {layout.totalItems === 0 && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-6">
          <div className="oasis-glass max-w-md rounded-2xl p-6 text-center space-y-3">
            <h3 className="text-base font-semibold text-white">No inventory matches all hard facets</h3>
            <p className="text-xs text-zinc-400">
              Switch to Spotlight Mode to keep the full spatial mosaic visible, or clear active query chips.
            </p>
            <button
              type="button"
              onClick={() => {
                useOasisStore.getState().setSearchQuery('');
                useOasisStore.getState().applyParsedIntent(null);
                useOasisStore.getState().setScopedRegion(null);
              }}
              className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Filters
            </button>
          </div>
        </div>
      )}

      {radarPips.map((pip) => (
        <button
          key={pip.id}
          type="button"
          title={`Fly to ${pip.label}`}
          onClick={(e) => {
            e.stopPropagation();
            const targetScale = Math.max(1.25, cameraRef.current.scale);
            requestCameraGlide({
              x: viewport.width / 2 - pip.worldX * targetScale,
              y: viewport.height / 2 - pip.worldY * targetScale,
              scale: targetScale,
              source: 'human',
              durationMs: 500,
              arcZoom: true,
            });
          }}
          style={{ left: `${pip.x}px`, top: `${pip.y}px` }}
          className="fixed z-25 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 rounded-full bg-amber-400/95 px-2.5 py-1 text-[10px] font-bold text-black shadow-[0_0_24px_rgba(245,158,11,0.7)] hover:scale-110 transition cursor-pointer"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-black animate-ping" />
          <span className="max-w-[110px] truncate">{pip.label}</span>
        </button>
      ))}

      {/* Off-Screen Collaborator Avatar Radar Pips */}
      <OffscreenCollaboratorRadarPips
        peers={peers}
        camera={camera}
        viewport={viewport}
        onTeleportToPeer={(peer) => {
          const targetScale = Math.max(1.15, cameraRef.current.scale);
          requestCameraGlide({
            x: viewport.width / 2 - peer.cursor.x * targetScale,
            y: viewport.height / 2 - peer.cursor.y * targetScale,
            scale: targetScale,
            source: 'human',
            durationMs: 420,
            arcZoom: true,
          });
        }}
      />

      {/* Subtle Radial Progress Elastic Zoom Detent Ring at Cursor */}
      {zoomDetentProgress > 0.04 && zoomDetentCursor && (
        <div
          data-testid="zoom-detent-ring"
          style={{
            left: `${zoomDetentCursor.x}px`,
            top: `${zoomDetentCursor.y}px`,
          }}
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1"
        >
          <svg width="56" height="56" viewBox="0 0 56 56" className="-rotate-90 drop-shadow-[0_0_14px_rgba(245,158,11,0.55)]">
            <circle
              cx="28"
              cy="28"
              r="22"
              fill="rgba(6,7,9,0.65)"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="3.5"
            />
            <circle
              cx="28"
              cy="28"
              r="22"
              fill="none"
              stroke={zoomDetentLabel?.includes('Compare') ? '#38bdf8' : '#f59e0b'}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 22}
              strokeDashoffset={2 * Math.PI * 22 * (1 - zoomDetentProgress)}
            />
          </svg>
          {zoomDetentLabel && (
            <span className="rounded-full bg-black/85 border border-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-white whitespace-nowrap shadow-lg">
              Keep zooming → {zoomDetentLabel}
            </span>
          )}
        </div>
      )}

      {/* Phase 4D: Portfolio-Wide Duty of Care Mission Control Mosaic */}
      {viewMode === 'advisor_pro' && advisorSubView === 'mission_control' && (
        <MissionControlMosaic
          onExitToClosingRoom={() => setAdvisorSubView('closing_room')}
          onJumpToClientRoom={(trip) => {
            setAdvisorSubView('closing_room');
            setScopedRegion(trip.destination.split(',')[0]);
            setFocusedItem(trip.primaryCatalogItemId, 3, 'click');
          }}
        />
      )}

      {/* 2-3 Card Head-to-Head Compare Matrix (LOD 3-Compare) */}
      <CompareWorkbenchOverlay
        swapCandidates={visibleGridCandidates}
        onExitToGrid={exitOverlaysToGridCap}
        onInspect360={(itemId) => {
          closeCompareOverlay();
          setFocusedItem(itemId, 4, 'click');
        }}
      />

      {/* LOD 3 Live Workbench & LOD 4 Spatial Inspection Deck */}
      <FocusedLodOverlay
        neighbors={focusedNeighbors}
        onShiftNeighbor={handleShiftNeighbor}
        onContinuousZoomWheel={handleZoomWheelEvent}
        lod3ExtraPanel={(activeItem) => <CardThreadPanel itemId={activeItem.id} stage="LOD 3" />}
        onConciergeTrigger={(activeItem, channel) => {
          const cs = useConciergeStore.getState();
          if (channel === 'voice') {
            cs.startHoldCall(activeItem);
          } else {
            cs.stageOutbound({
              itemId: activeItem.id,
              channel,
              actionKind: channel === 'sms' ? 'vendor_sms' : 'vendor_email',
              recipient: activeItem.liveInventory.conciergeName,
              subject: `Guest Preference & Arrival Note — ${activeItem.title}`,
              body: `Requesting priority room assignment & arrival transfer confirmation for ${activeItem.title}.`,
              callerSource: 'human_ui',
            });
            cs.setDrawerOpen(true);
          }
        }}
      />
    </div>
  );
}
