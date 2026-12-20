import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Ban, Compass, RotateCcw, ThumbsUp } from 'lucide-react';
import { commandBus } from '../core/commandBus';
import { useConciergeStore } from '../store/conciergeStore';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import {
  resolveCameraLodStage,
  resolveCardLodStage,
  SEMANTIC_ZOOM_THRESHOLDS,
  stageRank,
  type LodStage,
} from '../utils/lod';
import type { CameraState, LayoutRect, TravelItem, TreemapLayoutResult } from '../types/oasis';
import {
  OffscreenCollaboratorRadarPips,
  WorldCollaboratorCursors,
} from './CollaboratorLayer';
import { CardThreadPanel } from './CardThreadPanel';
import { FocusedLodOverlay, MosaicCard } from './MosaicCard';

const MIN_SCALE = 0.4;
const MAX_SCALE = 4.5;
const FRICTION = 0.91;
const MIN_VELOCITY = 0.15;
const COMMIT_SCALE_SETTLE_MS = 120;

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
  const viewport = useOasisStore((s) => s.viewport);
  const lodStage = useOasisStore((s) => s.lodStage);
  const effectiveCostMode = useOasisStore((s) => s.effectiveCostMode);
  const searchMode = useOasisStore((s) => s.searchMode);
  const parsedIntent = useOasisStore((s) => s.parsedIntent);
  const viewMode = useOasisStore((s) => s.viewMode);
  const tripDock = useOasisStore((s) => s.tripDock);
  const watchlistIds = useOasisStore((s) => s.watchlistIds);
  const focusedItemId = useOasisStore((s) => s.focusedItemId);
  const focusedLod = useOasisStore((s) => s.focusedLod);
  const pendingGlide = useOasisStore((s) => s.pendingGlide);
  const guideCallouts = useOasisStore((s) => s.guideCallouts);
  const guideModeActive = useOasisStore((s) => s.guideModeActive);

  const peers = useMultiplayerStore((s) => s.peers);
  const votesByItem = useMultiplayerStore((s) => s.votesByItem);
  const localUser = useMultiplayerStore((s) => s.localUser);
  const castVote = useMultiplayerStore((s) => s.castVote);
  const setFollowingPeerId = useMultiplayerStore((s) => s.setFollowingPeerId);

  const setCamera = useOasisStore((s) => s.setCamera);
  const setCommittedScale = useOasisStore((s) => s.setCommittedScale);
  const setViewport = useOasisStore((s) => s.setViewport);
  const setLodStage = useOasisStore((s) => s.setLodStage);
  const setFocusedItem = useOasisStore((s) => s.setFocusedItem);
  const toggleWatchlist = useOasisStore((s) => s.toggleWatchlist);
  const setHoveredItemId = useOasisStore((s) => s.setHoveredItemId);
  const pinToTrip = useOasisStore((s) => s.pinToTrip);
  const requestCameraGlide = useOasisStore((s) => s.requestCameraGlide);
  const clearPendingGlide = useOasisStore((s) => s.clearPendingGlide);
  const clearGuideCallouts = useOasisStore((s) => s.clearGuideCallouts);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);

  const cameraRef = useRef<CameraState>(camera);
  const committedScaleRef = useRef<number>(committedScale);
  const lodStageRef = useRef<LodStage>(lodStage);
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
   * Continuous Focal-Reticle Auto-Promotion & Peel-Back:
   * - Crossing >= 2.35x promotes the tile under the focal point to LOD 3 workbench
   * - Crossing >= 3.45x promotes the focal card to LOD 4 Spatial Inspection Deck
   * - Zooming back below 3.33x peels LOD 4 -> LOD 3, and below 2.23x peels LOD 3 -> LOD 2B
   */
  const syncSemanticStageAndFocalPromotion = useCallback(
    (cur: CameraState) => {
      const prevStage = lodStageRef.current;
      const nextStage = resolveCameraLodStage(cur.scale, prevStage);

      if (nextStage !== prevStage) {
        lodStageRef.current = nextStage;
        setLodStage(nextStage);
        // Immediately commit crisp screen-space geometry when crossing any semantic zoom threshold
        scheduleCommittedScaleSettle(true);

        const st = useOasisStore.getState();
        const fx = focalScreenRef.current.x;
        const fy = focalScreenRef.current.y;
        const worldX = (fx - cur.x) / cur.scale;
        const worldY = (fy - cur.y) / cur.scale;

        if (nextStage === 'LOD 3') {
          const targetId =
            st.focusedItemId ?? findFocalRectAtWorldPoint(st.layout, worldX, worldY)?.id ?? null;
          if (targetId) {
            setFocusedItem(targetId, 3, 'zoom');
          }
        } else if (nextStage === 'LOD 4') {
          const targetId =
            st.focusedItemId ?? findFocalRectAtWorldPoint(st.layout, worldX, worldY)?.id ?? null;
          if (targetId) {
            setFocusedItem(targetId, 4, 'zoom');
          }
        } else {
          // Peeled back to LOD 2B or lower: release zoom-promoted workbench smoothly
          if (st.focusedItemId && (st.focusSource === 'zoom' || cur.scale < SEMANTIC_ZOOM_THRESHOLDS.LOD3_ENTER - SEMANTIC_ZOOM_THRESHOLDS.HYSTERESIS_BAND)) {
            setFocusedItem(null);
          }
        }
      }
    },
    [scheduleCommittedScaleSettle, setFocusedItem, setLodStage],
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
    const updateSize = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      setViewport(w, h);
      focalScreenRef.current = { x: w / 2, y: h / 2 };
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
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
        velocityRef.current = { vx: 0, vy: 0 };
        focalScreenRef.current = { x: viewport.width / 2, y: viewport.height / 2 };
        glideAnimRef.current = {
          active: true,
          startTime: performance.now(),
          duration: g.durationMs ?? 500,
          from: { ...cameraRef.current },
          to: {
            x: g.x,
            y: g.y,
            scale: Math.max(MIN_SCALE, Math.min(MAX_SCALE, g.scale)),
          },
          arcZoom: Boolean(g.arcZoom),
          source: g.source,
        };
      },
      g,
    );
    clearPendingGlide();
  }, [pendingGlide, clearPendingGlide, viewport.height, viewport.width]);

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
    };
  }, [applyGpuTransform, scheduleCommittedScaleSettle, scheduleStoreSync]);

  // Shared cursor-centered zoom handler (used on canvas AND forwarded from LOD 3/4 overlays!)
  const handleZoomWheelEvent = useCallback(
    (e: WheelEvent) => {
      const el = containerRef.current;
      if (!el) return;
      commandBus.signalHumanInterrupt();
      glideAnimRef.current = null;

      const cur = cameraRef.current;
      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      focalScreenRef.current = { x: cursorX, y: cursorY };

      const zoomIntensity = e.deltaMode === 1 ? 0.08 : 0.0044;
      const zoomFactor = Math.exp(-e.deltaY * zoomIntensity);
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, cur.scale * zoomFactor));

      const worldX = (cursorX - cur.x) / cur.scale;
      const worldY = (cursorY - cur.y) / cur.scale;

      cameraRef.current = {
        x: cursorX - worldX * nextScale,
        y: cursorY - worldY * nextScale,
        scale: nextScale,
      };
      velocityRef.current = { vx: 0, vy: 0 };

      applyGpuTransform(cameraRef.current);
      scheduleCommittedScaleSettle(false);
      scheduleStoreSync();
    },
    [applyGpuTransform, scheduleCommittedScaleSettle, scheduleStoreSync],
  );

  // Wheel handler on main canvas
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (useOasisStore.getState().focusedItemId && !(e.ctrlKey || e.metaKey)) return;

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
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyGpuTransform, handleZoomWheelEvent, scheduleStoreSync, viewport.height, viewport.width]);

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
      const targetScale = Math.max(2.65, Math.min(3.15, cameraRef.current.scale));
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
          setFocusedItem(null);
          return;
        }
        const st = useOasisStore.getState();
        if (st.focusedLod === 4 && st.focusedItemId) {
          setFocusedItem(st.focusedItemId, 3);
          return;
        }
        if (st.focusedItemId) {
          setFocusedItem(null);
          if (cameraRef.current.scale >= SEMANTIC_ZOOM_THRESHOLDS.LOD3_ENTER) {
            const cur = cameraRef.current;
            const targetScale = 2.05;
            const cx = st.viewport.width / 2;
            const cy = st.viewport.height / 2;
            const wx = (cx - cur.x) / cur.scale;
            const wy = (cy - cur.y) / cur.scale;
            requestCameraGlide({
              x: cx - wx * targetScale,
              y: cy - wy * targetScale,
              scale: targetScale,
              source: 'human',
              durationMs: 320,
            });
          }
          return;
        }
        const cur = cameraRef.current;
        const targetScale =
          cur.scale > 1.85 ? 1.5 : cur.scale > 1.3 ? 1.0 : Math.max(MIN_SCALE, cur.scale * 0.72);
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
        const nextScale = Math.min(MAX_SCALE, cur.scale * 1.28);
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
        const cur = cameraRef.current;
        const nextScale = Math.max(MIN_SCALE, cur.scale / 1.28);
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
    focusedLod,
    focusedNeighbors,
    handleShiftNeighbor,
    requestCameraGlide,
    setFocusedItem,
    viewport.height,
    viewport.width,
  ]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || focusedItemId) return;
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
    dragRef.current.active = false;
  };

  // Click-to-advance: glides smoothly up the 6-stage semantic zoom ladder
  const handleCardClick = useCallback(
    (item: TravelItem, rect: LayoutRect) => {
      if (dragRef.current.moved) {
        dragRef.current.moved = false;
        return;
      }

      const cur = cameraRef.current;
      const centerX = rect.x + rect.width / 2;
      const centerY = rect.y + rect.height / 2;

      if (cur.scale < 1.35) {
        // Glide to LOD 2A
        const targetScale = 1.58;
        requestCameraGlide({
          x: viewport.width / 2 - centerX * targetScale,
          y: viewport.height / 2 - centerY * targetScale,
          scale: targetScale,
          source: 'human',
          durationMs: 380,
        });
      } else if (cur.scale < 1.85) {
        // Glide to LOD 2B
        const targetScale = 2.08;
        requestCameraGlide({
          x: viewport.width / 2 - centerX * targetScale,
          y: viewport.height / 2 - centerY * targetScale,
          scale: targetScale,
          source: 'human',
          durationMs: 360,
        });
      } else {
        // Already at LOD 2B+: promote cleanly into LOD 3 Live Workbench
        const targetScale = Math.max(cur.scale, 2.65);
        requestCameraGlide({
          x: viewport.width / 2 - centerX * targetScale,
          y: viewport.height / 2 - centerY * targetScale,
          scale: targetScale,
          source: 'human',
          durationMs: 340,
        });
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
      className="relative h-full w-full overflow-hidden bg-[#060709] cursor-grab active:cursor-grabbing touch-none"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(245,158,11,0.05),transparent_65%)]" />

      {viewMode === 'on_trip' && (
        <div className="pointer-events-none absolute inset-y-0 left-[32%] z-20 flex flex-col items-center">
          <div className="mt-14 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-black shadow-[0_0_24px_rgba(245,158,11,0.75)]">
            NOW · LIVE
          </div>
          <div className="h-full w-[2px] bg-gradient-to-b from-amber-400 via-amber-400/50 to-transparent" />
        </div>
      )}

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
                  isFocalDimmed={Boolean(focusedItemId && focusedItemId !== rect.id)}
                  viewMode={viewMode}
                  isPinned={pinnedIds.has(rect.id)}
                  isWatchlisted={watchlistSet.has(rect.id)}
                  onCardClick={handleCardClick}
                  onQuickPin={handleQuickPin}
                  onToggleWatchlist={toggleWatchlist}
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
