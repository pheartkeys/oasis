import { useEffect, useRef } from 'react';
import type { HorizonDirection } from '../../electron/search/agyBatchSearch';
import { squarifyTile } from '../core/treemapLayout';
import { runDirectionalHorizonPrefetch } from '../services/batchSearchOrchestrator';
import { useOasisStore } from '../store/oasisStore';
import type {
  CameraState,
  LayoutRect,
  TileChunk,
  TravelItem,
  TreemapLayoutResult,
} from '../types/oasis';

export const HORIZON_TRIGGER_THRESHOLD = 0.7;

/**
 * Pure 70% Velocity-Vector Horizon Detector:
 * Returns the outer boundary direction when the viewport center + pan velocity vector
 * reaches >= 70% of the distance from world center toward an unexpanded outer halo edge.
 */
export function detectHorizonPrefetchDirection(params: {
  camera: CameraState;
  viewport: { width: number; height: number };
  layout: TreemapLayoutResult;
  velocity?: { vx: number; vy: number };
  expandedDirections: ReadonlySet<HorizonDirection>;
}): HorizonDirection | null {
  const { camera, viewport, layout, velocity = { vx: 0, vy: 0 }, expandedDirections } = params;
  if (layout.tiles.length === 0 || camera.scale <= 0) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const t of layout.tiles) {
    if (t.originX < minX) minX = t.originX;
    if (t.originX + t.width > maxX) maxX = t.originX + t.width;
    if (t.originY < minY) minY = t.originY;
    if (t.originY + t.height > maxY) maxY = t.originY + t.height;
  }

  const worldCenterX = (minX + maxX) / 2;
  const worldCenterY = (minY + maxY) / 2;
  const halfSpanX = Math.max(1, (maxX - minX) / 2);
  const halfSpanY = Math.max(1, (maxY - minY) / 2);

  // Project viewport center slightly forward along pan velocity vector
  const viewCenterWorldX = (viewport.width / 2 - camera.x) / camera.scale - velocity.vx * 14 / camera.scale;
  const viewCenterWorldY = (viewport.height / 2 - camera.y) / camera.scale - velocity.vy * 14 / camera.scale;

  const progressX = (viewCenterWorldX - worldCenterX) / halfSpanX; // -1 (left edge) .. +1 (right edge)
  const progressY = (viewCenterWorldY - worldCenterY) / halfSpanY; // -1 (top edge) .. +1 (bottom edge)

  const candidates: Array<{ dir: HorizonDirection; score: number }> = [];
  if (progressX >= HORIZON_TRIGGER_THRESHOLD && !expandedDirections.has('right')) {
    candidates.push({ dir: 'right', score: progressX });
  }
  if (progressX <= -HORIZON_TRIGGER_THRESHOLD && !expandedDirections.has('left')) {
    candidates.push({ dir: 'left', score: Math.abs(progressX) });
  }
  if (progressY >= HORIZON_TRIGGER_THRESHOLD && !expandedDirections.has('down')) {
    candidates.push({ dir: 'down', score: progressY });
  }
  if (progressY <= -HORIZON_TRIGGER_THRESHOLD && !expandedDirections.has('up')) {
    candidates.push({ dir: 'up', score: Math.abs(progressY) });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].dir;
}

/**
 * Appends a prefetched outer-edge directional tile strip (+80-100 items) BEYOND the current
 * halo boundaries WITHOUT mutating or shifting a single coordinate of existing visible tiles!
 */
export function appendOuterEdgeStripWithoutShiftingVisible(params: {
  layout: TreemapLayoutResult;
  newItems: TravelItem[];
  direction: HorizonDirection;
}): TreemapLayoutResult {
  const { layout, newItems, direction } = params;
  if (newItems.length === 0 || layout.tiles.length === 0) return layout;

  const sampleTile = layout.tiles[0];
  const tileW = sampleTile.width;
  const tileH = sampleTile.height;

  let minTileX = Infinity;
  let maxTileX = -Infinity;
  let minTileY = Infinity;
  let maxTileY = -Infinity;
  for (const t of layout.tiles) {
    if (t.tileX < minTileX) minTileX = t.tileX;
    if (t.tileX > maxTileX) maxTileX = t.tileX;
    if (t.tileY < minTileY) minTileY = t.tileY;
    if (t.tileY > maxTileY) maxTileY = t.tileY;
  }

  const newTiles: TileChunk[] = [];
  const nextRectsById: Record<string, LayoutRect> = { ...layout.rectsById };
  let nextRank = Object.keys(nextRectsById).length + 1;

  const stripCount =
    direction === 'left' || direction === 'right'
      ? Math.max(1, maxTileY - minTileY + 1)
      : Math.max(1, maxTileX - minTileX + 1);

  const perTile = Math.max(1, Math.ceil(newItems.length / stripCount));

  for (let s = 0; s < stripCount; s += 1) {
    const slice = newItems.slice(s * perTile, (s + 1) * perTile);
    if (slice.length === 0) continue;

    const tileX =
      direction === 'left'
        ? minTileX - 1
        : direction === 'right'
          ? maxTileX + 1
          : minTileX + s;
    const tileY =
      direction === 'up'
        ? minTileY - 1
        : direction === 'down'
          ? maxTileY + 1
          : minTileY + s;

    const originX = tileX * tileW;
    const originY = tileY * tileH;

    const weighted = slice.map((item) => ({
      item,
      catalogIndex: 0,
      priorityScore: Math.max(0.4, item.basePriority + (item.ring === 1 ? 0.35 : 0.15)),
      scoreReasons: [`Horizon Prefetch (${direction})`],
      attributions: [],
      portfolioRole: 'core_fit' as const,
      isFeasible: true,
      matchesSearch: true,
    }));

    const cells = squarifyTile(weighted, originX, originY, tileW, tileH);
    const tileRects: LayoutRect[] = cells.map((cell) => {
      const r: LayoutRect = {
        id: cell.item.item.id,
        tileX,
        tileY,
        x: cell.cellX + 4,
        y: cell.cellY + 4,
        width: Math.max(24, cell.cellWidth - 8),
        height: Math.max(24, cell.cellHeight - 8),
        cellX: cell.cellX,
        cellY: cell.cellY,
        cellWidth: cell.cellWidth,
        cellHeight: cell.cellHeight,
        priorityScore: cell.item.priorityScore,
        scoreReasons: cell.item.scoreReasons,
        portfolioRole: 'core_fit',
        rank: nextRank++,
        matchesSearch: true,
      };
      nextRectsById[r.id] = r;
      return r;
    });

    newTiles.push({
      key: `prefetch-${direction}-${tileX}-${tileY}`,
      tileX,
      tileY,
      originX,
      originY,
      width: tileW,
      height: tileH,
      items: tileRects,
    });
  }

  return {
    ...layout,
    tiles: [...layout.tiles, ...newTiles],
    rectsById: nextRectsById,
    totalItems: layout.totalItems + newItems.length,
    matchedCount: layout.matchedCount + newItems.length,
  };
}

/**
 * Silent 70% Velocity-Vector Horizon Prefetch Hook:
 * Watches camera movement and appends directional outer strips (+90 items) seamlessly
 * without shifting visible viewport tiles.
 */
export function useHorizonPrefetch(): void {
  const camera = useOasisStore((s) => s.camera);
  const viewport = useOasisStore((s) => s.viewport);
  const layout = useOasisStore((s) => s.layout);
  const activeAnchor = useOasisStore((s) => s.activeLocationAnchor);
  const expandedDirections = useOasisStore((s) => s.expandedHorizonDirections);
  const isPrefetching = useOasisStore((s) => s.isPrefetchingHorizon);

  const prevCameraRef = useRef(camera);
  const stripIndexRef = useRef(1);

  useEffect(() => {
    const prev = prevCameraRef.current;
    const velocity = {
      vx: camera.x - prev.x,
      vy: camera.y - prev.y,
    };
    prevCameraRef.current = camera;

    if (!activeAnchor || isPrefetching) return;

    const dir = detectHorizonPrefetchDirection({
      camera,
      viewport,
      layout,
      velocity,
      expandedDirections: new Set(expandedDirections),
    });
    if (!dir) return;

    const store = useOasisStore.getState();
    store.setHorizonPrefetching(true);
    const nextIdx = stripIndexRef.current++;

    void runDirectionalHorizonPrefetch({
      anchor: activeAnchor,
      direction: dir,
      stripIndex: nextIdx,
      count: 90,
    })
      .then((newItems) => {
        const cur = useOasisStore.getState();
        const appended = appendOuterEdgeStripWithoutShiftingVisible({
          layout: cur.layout,
          newItems,
          direction: dir,
        });
        cur.commitHorizonStrip(dir, newItems, appended);
      })
      .catch(() => {
        useOasisStore.getState().setHorizonPrefetching(false);
      });
  }, [activeAnchor, camera, expandedDirections, isPrefetching, layout, viewport]);
}
