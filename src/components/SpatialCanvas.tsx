import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Compass, RotateCcw } from 'lucide-react';
import { commandBus } from '../core/commandBus';
import { computeLodWithHysteresis } from '../core/lod';
import { useOasisStore } from '../store/oasisStore';
import type { CameraState, LayoutRect, TravelItem } from '../types/oasis';
import { FocusedLodOverlay, MosaicCard } from './MosaicCard';

const MIN_SCALE = 0.4;
const MAX_SCALE = 4.5;
const FRICTION = 0.91;
const MIN_VELOCITY = 0.15;

export function SpatialCanvas() {
  const layout = useOasisStore((s) => s.layout);
  const items = useOasisStore((s) => s.items);
  const camera = useOasisStore((s) => s.camera);
  const viewport = useOasisStore((s) => s.viewport);
  const lod = useOasisStore((s) => s.lod);
  const effectiveCostMode = useOasisStore((s) => s.effectiveCostMode);
  const searchMode = useOasisStore((s) => s.searchMode);
  const parsedIntent = useOasisStore((s) => s.parsedIntent);
  const viewMode = useOasisStore((s) => s.viewMode);
  const tripDock = useOasisStore((s) => s.tripDock);
  const focusedItemId = useOasisStore((s) => s.focusedItemId);
  const pendingGlide = useOasisStore((s) => s.pendingGlide);
  const guideCallouts = useOasisStore((s) => s.guideCallouts);
  const guideModeActive = useOasisStore((s) => s.guideModeActive);

  const setCamera = useOasisStore((s) => s.setCamera);
  const setViewport = useOasisStore((s) => s.setViewport);
  const setLod = useOasisStore((s) => s.setLod);
  const setFocusedItem = useOasisStore((s) => s.setFocusedItem);
  const requestCameraGlide = useOasisStore((s) => s.requestCameraGlide);
  const clearPendingGlide = useOasisStore((s) => s.clearPendingGlide);
  const clearGuideCallouts = useOasisStore((s) => s.clearGuideCallouts);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);

  // Mutable camera ref for 60-120fps direct GPU transform writes without React re-render overhead per frame
  const cameraRef = useRef<CameraState>(camera);
  const lodRef = useRef(lod);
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

  const applyGpuTransform = useCallback((cam: CameraState) => {
    if (worldRef.current) {
      worldRef.current.style.transform = `translate3d(${cam.x.toFixed(2)}px, ${cam.y.toFixed(2)}px, 0) scale(${cam.scale.toFixed(4)})`;
    }
  }, []);

  const scheduleStoreSync = useCallback(() => {
    if (storeSyncRafRef.current !== null) return;
    storeSyncRafRef.current = window.requestAnimationFrame(() => {
      storeSyncRafRef.current = null;
      const cur = cameraRef.current;
      setCamera({ ...cur });
      const nextLod = computeLodWithHysteresis(cur.scale, lodRef.current);
      if (nextLod !== lodRef.current) {
        lodRef.current = nextLod;
        setLod(nextLod);
      }
    });
  }, [setCamera, setLod]);

  // Keep cameraRef synced when store resets externally
  useEffect(() => {
    cameraRef.current = camera;
    applyGpuTransform(camera);
  }, [camera, applyGpuTransform]);

  useEffect(() => {
    lodRef.current = lod;
  }, [lod]);

  // Subscribe to CommandBus cancellations (instant <16ms human override or double-Esc)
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

  // Viewport resize observer
  useEffect(() => {
    const updateSize = () => {
      if (!containerRef.current) return;
      setViewport(containerRef.current.clientWidth, containerRef.current.clientHeight);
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

  // Trigger camera glides dispatched through the store (search arcs, voice reflex, MCP, click-to-focus)
  useEffect(() => {
    if (!pendingGlide) return;
    const g = pendingGlide;
    commandBus.dispatch(
      g.source,
      'CAMERA_GLIDE',
      () => {
        velocityRef.current = { vx: 0, vy: 0 };
        glideAnimRef.current = {
          active: true,
          startTime: performance.now(),
          duration: g.durationMs ?? 520,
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
  }, [pendingGlide, clearPendingGlide]);

  // Main 60-120fps physics loop: handles smooth momentum inertia & curved camera glides
  useEffect(() => {
    let running = true;

    const tick = (now: number) => {
      if (!running) return;
      let dirty = false;

      if (glideAnimRef.current?.active) {
        const anim = glideAnimRef.current;
        const tRaw = Math.min(1, (now - anim.startTime) / anim.duration);
        // Smooth cubic ease-out
        const ease = 1 - Math.pow(1 - tRaw, 3);
        let scale = anim.from.scale + (anim.to.scale - anim.from.scale) * ease;
        if (anim.arcZoom) {
          // Subtle cinematic zoom-out arc mid-flight
          const arcDip = Math.sin(tRaw * Math.PI) * 0.22;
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
    };
  }, [applyGpuTransform, scheduleStoreSync]);

  // Wheel handler: two-finger scroll pans X/Y; pinch or Ctrl/Cmd+Wheel zooms cursor-centered Z
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      // Allow native scrolling inside LOD 3+ focus modal
      if (useOasisStore.getState().focusedItemId) return;

      e.preventDefault();
      commandBus.signalHumanInterrupt();
      glideAnimRef.current = null;

      const cur = cameraRef.current;

      if (e.ctrlKey || e.metaKey) {
        // Cursor-centered Z-zoom
        const rect = el.getBoundingClientRect();
        const cursorX = e.clientX - rect.left;
        const cursorY = e.clientY - rect.top;

        const zoomIntensity = e.deltaMode === 1 ? 0.08 : 0.0042;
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
      } else {
        // Two-finger trackpad / wheel X/Y pan
        cameraRef.current = {
          ...cur,
          x: cur.x - e.deltaX,
          y: cur.y - e.deltaY,
        };
        velocityRef.current = {
          vx: -e.deltaX * 0.16,
          vy: -e.deltaY * 0.16,
        };
      }

      applyGpuTransform(cameraRef.current);
      scheduleStoreSync();
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyGpuTransform, scheduleStoreSync]);

  // Keyboard shortcuts: Esc step-out & double-Esc emergency agent halt, +/- zoom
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
          return;
        }
        // Step back out one LOD tier smoothly
        const cur = cameraRef.current;
        const targetScale =
          cur.scale > 2.2 ? 1.65 : cur.scale > 1.3 ? 1.0 : Math.max(MIN_SCALE, cur.scale * 0.72);
        const cx = st.viewport.width / 2;
        const cy = st.viewport.height / 2;
        const worldX = (cx - cur.x) / cur.scale;
        const worldY = (cy - cur.y) / cur.scale;
        requestCameraGlide({
          x: cx - worldX * targetScale,
          y: cy - worldY * targetScale,
          scale: targetScale,
          source: 'human',
          durationMs: 360,
        });
        return;
      }

      if (inInput) return;

      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        const cur = cameraRef.current;
        const nextScale = Math.min(MAX_SCALE, cur.scale * 1.28);
        const cx = viewport.width / 2;
        const cy = viewport.height / 2;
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
  }, [requestCameraGlide, setFocusedItem, viewport.height, viewport.width]);

  // Pointer drag-to-pan with momentum inertia
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || focusedItemId) return;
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

  // Click-to-focus: smoothly glides camera to next LOD tier or opens LOD 3 liquid-glass focus overlay
  const handleCardClick = useCallback(
    (item: TravelItem, rect: LayoutRect) => {
      if (dragRef.current.moved) {
        dragRef.current.moved = false;
        return;
      }

      const cur = cameraRef.current;
      const centerX = rect.x + rect.width / 2;
      const centerY = rect.y + rect.height / 2;

      if (cur.scale < 1.55) {
        // Glide smoothly into LOD 2 centered on card
        const targetScale = 1.85;
        requestCameraGlide({
          x: viewport.width / 2 - centerX * targetScale,
          y: viewport.height / 2 - centerY * targetScale,
          scale: targetScale,
          source: 'human',
          durationMs: 420,
        });
      } else {
        // Already at LOD 2+: glide tightly and elevate LOD 3 liquid-glass booking overlay
        const targetScale = Math.max(cur.scale, 2.45);
        requestCameraGlide({
          x: viewport.width / 2 - centerX * targetScale,
          y: viewport.height / 2 - centerY * targetScale,
          scale: targetScale,
          source: 'human',
          durationMs: 360,
        });
        setFocusedItem(item.id, 3);
      }
    },
    [requestCameraGlide, setFocusedItem, viewport.height, viewport.width],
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
  }, [camera.scale, camera.x, camera.y, layout.tileHeight, layout.tileWidth, layout.tiles, viewport.height, viewport.width]);

  // Spotlight Mode: compute off-screen radar pips pointing toward matched card clusters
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

  return (
    <div
      ref={containerRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className="relative h-full w-full overflow-hidden bg-[#060709] cursor-grab active:cursor-grabbing touch-none"
    >
      {/* Subtle radial atmosphere behind tile edges */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(245,158,11,0.05),transparent_65%)]" />

      {/* On-Trip "Now" Chronology Playhead overlay */}
      {viewMode === 'on_trip' && (
        <div className="pointer-events-none absolute inset-y-0 left-[32%] z-20 flex flex-col items-center">
          <div className="mt-14 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-black shadow-[0_0_24px_rgba(245,158,11,0.75)]">
            NOW · LIVE
          </div>
          <div className="h-full w-[2px] bg-gradient-to-b from-amber-400 via-amber-400/50 to-transparent" />
        </div>
      )}

      {/* GPU-Composited Infinite 2D World Layer */}
      <div
        ref={worldRef}
        style={{
          transformOrigin: '0 0',
          transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.scale})`,
          willChange: 'transform',
        }}
        className="absolute left-0 top-0"
      >
        {visibleTiles.map((tile) => (
          <div
            key={tile.key}
            data-tile-key={tile.key}
            className="absolute left-0 top-0"
          >
            {tile.items.map((rect) => {
              const item = itemsById.get(rect.id);
              if (!item) return null;
              return (
                <MosaicCard
                  key={rect.id}
                  item={item}
                  rect={rect}
                  lod={lod}
                  effectiveCostMode={effectiveCostMode}
                  dimmed={isSpotlightQueryActive && !rect.matchesSearch}
                  viewMode={viewMode}
                  isPinned={pinnedIds.has(rect.id)}
                  onCardClick={handleCardClick}
                />
              );
            })}
          </div>
        ))}

        {/* Visual Guide Mode Overlay (rendered in world-space right over recommended tiles without mutating state) */}
        {guideModeActive &&
          guideCallouts.map((callout) => {
            const rect = layout.rectsById[callout.itemId];
            if (!rect) return null;
            return (
              <div
                key={callout.id}
                style={{
                  left: `${rect.x - 4}px`,
                  top: `${rect.y - 4}px`,
                  width: `${rect.width + 8}px`,
                  height: `${rect.height + 8}px`,
                }}
                className="guide-spotlight-ring pointer-events-none absolute z-30 rounded-[18px] border-2 border-amber-400"
              >
                <div className="absolute -top-11 left-3 flex items-center gap-2 whitespace-nowrap rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-black shadow-[0_8px_28px_rgba(245,158,11,0.55)]">
                  <Compass className="h-3.5 w-3.5" />
                  <span>{callout.label}</span>
                  <span className="font-normal opacity-80">· {callout.note}</span>
                </div>
              </div>
            );
          })}
      </div>

      {/* Empty Filter State */}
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

      {/* Spotlight Mode Off-Screen Radar Pips */}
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

      {/* LOD 3 Focus Card & LOD 4 360° Virtual Tour Overlay */}
      <FocusedLodOverlay />
    </div>
  );
}
