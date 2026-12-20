import type { CameraState, LayoutRect, LodLevel } from '../types/oasis';

export type LodStage = 'LOD 0' | 'LOD 1' | 'LOD 2A' | 'LOD 2B' | 'LOD 3' | 'LOD 4';

export const LOD_STAGE_ORDER: readonly LodStage[] = [
  'LOD 0',
  'LOD 1',
  'LOD 2A',
  'LOD 2B',
  'LOD 3',
  'LOD 4',
];

export const SEMANTIC_ZOOM_THRESHOLDS = {
  LOD1_ENTER: 0.85,
  LOD2A_ENTER: 1.35,
  LOD2B_ENTER: 1.8,
  LOD3_ENTER: 2.35,
  LOD4_ENTER: 3.45,
  HYSTERESIS_BAND: 0.12,
} as const;

export const STAGE_MIN_FOOTPRINTS: Record<
  Exclude<LodStage, 'LOD 0' | 'LOD 3' | 'LOD 4'>,
  { minW: number; minH: number }
> = {
  'LOD 1': { minW: 170, minH: 120 },
  'LOD 2A': { minW: 250, minH: 185 },
  'LOD 2B': { minW: 330, minH: 250 },
};

export const LOD_STAGE_META: Record<
  LodStage,
  {
    short: LodStage;
    name: string;
    numericLod: LodLevel;
    targetScale: number;
    allowsLiveBookingApi: boolean;
  }
> = {
  'LOD 0': {
    short: 'LOD 0',
    name: 'Inspiration',
    numericLod: 0,
    targetScale: 0.65,
    allowsLiveBookingApi: false,
  },
  'LOD 1': {
    short: 'LOD 1',
    name: 'Browse',
    numericLod: 1,
    targetScale: 1.05,
    allowsLiveBookingApi: false,
  },
  'LOD 2A': {
    short: 'LOD 2A',
    name: 'Explore',
    numericLod: 2,
    targetScale: 1.55,
    allowsLiveBookingApi: false,
  },
  'LOD 2B': {
    short: 'LOD 2B',
    name: 'Compare',
    numericLod: 2,
    targetScale: 2.05,
    allowsLiveBookingApi: false,
  },
  'LOD 3': {
    short: 'LOD 3',
    name: 'Workbench',
    numericLod: 3,
    targetScale: 2.75,
    allowsLiveBookingApi: true,
  },
  'LOD 4': {
    short: 'LOD 4',
    name: 'Spatial Deck',
    numericLod: 4,
    targetScale: 3.85,
    allowsLiveBookingApi: true,
  },
};

export function stageToNumericLod(stage: LodStage): LodLevel {
  return LOD_STAGE_META[stage].numericLod;
}

export function stageRank(stage: LodStage): number {
  return LOD_STAGE_ORDER.indexOf(stage);
}

/**
 * Resolves the global camera semantic zoom stage (LOD 0 -> LOD 1 -> LOD 2A -> LOD 2B -> LOD 3 -> LOD 4)
 * with a 0.12x exit hysteresis dead-zone to prevent flicker across boundaries.
 */
export function resolveCameraLodStage(scale: number, currentStage: LodStage): LodStage {
  const h = SEMANTIC_ZOOM_THRESHOLDS.HYSTERESIS_BAND;
  let idx = stageRank(currentStage);

  // Step upward immediately when crossing an entry threshold
  if (scale >= SEMANTIC_ZOOM_THRESHOLDS.LOD4_ENTER) return 'LOD 4';
  if (scale >= SEMANTIC_ZOOM_THRESHOLDS.LOD3_ENTER && idx < 4) idx = 4;
  else if (scale >= SEMANTIC_ZOOM_THRESHOLDS.LOD2B_ENTER && idx < 3) idx = 3;
  else if (scale >= SEMANTIC_ZOOM_THRESHOLDS.LOD2A_ENTER && idx < 2) idx = 2;
  else if (scale >= SEMANTIC_ZOOM_THRESHOLDS.LOD1_ENTER && idx < 1) idx = 1;

  // Step downward only after clearing the 0.12x hysteresis band below each entry threshold
  while (idx > 0) {
    const exitThreshold =
      idx === 5
        ? SEMANTIC_ZOOM_THRESHOLDS.LOD4_ENTER - h
        : idx === 4
          ? SEMANTIC_ZOOM_THRESHOLDS.LOD3_ENTER - h
          : idx === 3
            ? SEMANTIC_ZOOM_THRESHOLDS.LOD2B_ENTER - h
            : idx === 2
              ? SEMANTIC_ZOOM_THRESHOLDS.LOD2A_ENTER - h
              : SEMANTIC_ZOOM_THRESHOLDS.LOD1_ENTER - h;

    if (scale < exitThreshold) {
      idx -= 1;
    } else {
      break;
    }
  }

  return LOD_STAGE_ORDER[idx];
}

/**
 * Per-card Effective Footprint Guard:
 * Caps any individual mosaic card at the highest density tier its rendered screen-space
 * pixel box (`screenW = rectWidth * scale`, `screenH = rectHeight * scale`) can comfortably fit
 * without clipping or text overflow. Background tiles cap at `LOD 2B`; only the promoted
 * focal card enters `LOD 3` or `LOD 4`.
 */
export function resolveCardLodStage(params: {
  cameraStage: LodStage;
  scale: number;
  rectWidth: number;
  rectHeight: number;
  isFocalCard?: boolean;
  atGridCap?: boolean;
}): LodStage {
  const { cameraStage, scale, rectWidth, rectHeight, isFocalCard, atGridCap } = params;

  if (isFocalCard && (cameraStage === 'LOD 3' || cameraStage === 'LOD 4')) {
    return cameraStage;
  }

  const screenW = rectWidth * scale;
  const screenH = rectHeight * scale;

  // Non-focal cards on the grid cap at LOD 2B (never trigger LOD 3+ live booking APIs).
  // When resting at the dynamic 4-6 card grid cap, unlock LOD 2B density for cards whose footprint fits.
  const baseRank = atGridCap ? Math.max(stageRank(cameraStage), stageRank('LOD 2B')) : stageRank(cameraStage);
  const maxGridRank = Math.min(baseRank, stageRank('LOD 2B'));

  if (
    maxGridRank >= 3 &&
    screenW >= STAGE_MIN_FOOTPRINTS['LOD 2B'].minW &&
    screenH >= STAGE_MIN_FOOTPRINTS['LOD 2B'].minH
  ) {
    return 'LOD 2B';
  }
  if (
    maxGridRank >= 2 &&
    screenW >= STAGE_MIN_FOOTPRINTS['LOD 2A'].minW &&
    screenH >= STAGE_MIN_FOOTPRINTS['LOD 2A'].minH
  ) {
    return 'LOD 2A';
  }
  if (
    maxGridRank >= 1 &&
    screenW >= STAGE_MIN_FOOTPRINTS['LOD 1'].minW &&
    screenH >= STAGE_MIN_FOOTPRINTS['LOD 1'].minH
  ) {
    return 'LOD 1';
  }

  return 'LOD 0';
}

export const GRID_CAP_MIN_SCALE = 0.55;
export const GRID_CAP_MAX_SCALE = 2.35;
export const BOUNDARY_COMPARE_ZONE_RATIO = 0.24;

function normalizeRects(rects: readonly LayoutRect[] | Record<string, LayoutRect>): LayoutRect[] {
  return Array.isArray(rects) ? (rects as LayoutRect[]) : Object.values(rects);
}

/**
 * Counts how many cards are substantially visible in a world-space viewport box:
 * >= 55% of card area visible inside viewport OR >= 220x165px screen-space intersection.
 */
export function countSubstantiallyVisibleCards(params: {
  viewportWidth: number;
  viewportHeight: number;
  focalWorldPoint: { x: number; y: number };
  scale: number;
  laidOutRects: readonly LayoutRect[] | Record<string, LayoutRect>;
}): number {
  const { viewportWidth, viewportHeight, focalWorldPoint, scale, laidOutRects } = params;
  const rects = normalizeRects(laidOutRects);
  if (rects.length === 0 || scale <= 0) return 0;

  const halfW = viewportWidth / (2 * scale);
  const halfH = viewportHeight / (2 * scale);
  const viewMinX = focalWorldPoint.x - halfW;
  const viewMaxX = focalWorldPoint.x + halfW;
  const viewMinY = focalWorldPoint.y - halfH;
  const viewMaxY = focalWorldPoint.y + halfH;

  let count = 0;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.x + r.width <= viewMinX || r.x >= viewMaxX || r.y + r.height <= viewMinY || r.y >= viewMaxY) {
      continue;
    }
    const iw = Math.min(r.x + r.width, viewMaxX) - Math.max(r.x, viewMinX);
    const ih = Math.min(r.y + r.height, viewMaxY) - Math.max(r.y, viewMinY);
    if (iw <= 0 || ih <= 0) continue;

    const areaRatio = (iw * ih) / Math.max(1, r.width * r.height);
    const screenVisibleW = iw * scale;
    const screenVisibleH = ih * scale;
    if (areaRatio >= 0.55 || (areaRatio >= 0.35 && screenVisibleW >= 220 && screenVisibleH >= 165)) {
      count += 1;
    }
  }
  return count;
}

function hasOversizedHeroAtScale(params: {
  viewportWidth: number;
  viewportHeight: number;
  focalWorldPoint: { x: number; y: number };
  scale: number;
  rects: LayoutRect[];
}): boolean {
  const { viewportWidth, viewportHeight, focalWorldPoint, scale, rects } = params;
  const halfW = viewportWidth / (2 * scale);
  const halfH = viewportHeight / (2 * scale);
  const viewMinX = focalWorldPoint.x - halfW;
  const viewMaxX = focalWorldPoint.x + halfW;
  const viewMinY = focalWorldPoint.y - halfH;
  const viewMaxY = focalWorldPoint.y + halfH;
  const vpArea = Math.max(1, viewportWidth * viewportHeight);

  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.x + r.width <= viewMinX || r.x >= viewMaxX || r.y + r.height <= viewMinY || r.y >= viewMaxY) {
      continue;
    }
    const screenW = r.width * scale;
    const screenH = r.height * scale;
    const cardVpShare = (screenW * screenH) / vpArea;
    if (cardVpShare > 0.45 || screenW > viewportWidth * 0.78 || screenH > viewportHeight * 0.82) {
      return true;
    }
  }
  return false;
}

/**
 * Geometry-Aware 4-6 Card Grid Ceiling:
 * Runs a fast 10-step binary search (< 0.2ms) over candidate scales to find the largest
 * `maxGridScale` at which a viewport centered on `focalWorldPoint` still contains at least
 * `targetMinCards` (default 5 on desktop, 4 on narrow < 900px viewports) substantially visible cards
 * and no single hero card dominates the viewport.
 */
export function computeMaxGridScale(
  viewportWidth: number,
  viewportHeight: number,
  focalWorldPoint: { x: number; y: number },
  laidOutRects: readonly LayoutRect[] | Record<string, LayoutRect>,
  targetMinCards?: number,
): number {
  const rects = normalizeRects(laidOutRects);
  if (rects.length === 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return 1.95;
  }

  const desiredMin = targetMinCards ?? (viewportWidth < 900 ? 4 : 5);
  const effectiveMinCards = Math.max(1, Math.min(Math.max(4, Math.min(6, desiredMin)), rects.length));

  const fitsAtScale = (s: number): boolean => {
    if (
      hasOversizedHeroAtScale({
        viewportWidth,
        viewportHeight,
        focalWorldPoint,
        scale: s,
        rects,
      })
    ) {
      return false;
    }
    return (
      countSubstantiallyVisibleCards({
        viewportWidth,
        viewportHeight,
        focalWorldPoint,
        scale: s,
        laidOutRects: rects,
      }) >= effectiveMinCards
    );
  };

  let lo = GRID_CAP_MIN_SCALE;
  let hi = GRID_CAP_MAX_SCALE;

  // Quick upper-bound check
  if (fitsAtScale(hi)) {
    return Number(hi.toFixed(4));
  }

  for (let step = 0; step < 10; step++) {
    const mid = (lo + hi) * 0.5;
    if (fitsAtScale(mid)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return Number(Math.max(GRID_CAP_MIN_SCALE, Math.min(GRID_CAP_MAX_SCALE, lo)).toFixed(4));
}

/**
 * Gentle Frame Settle:
 * When pan/wheel settles near `maxGridScale` (>= 0.92 * maxGridScale), computes a subtle
 * (<= 36px screen-space) magnetic pan nudge to avoid needlessly slicing a focal card in half
 * at the viewport edge.
 */
export function computeGentleFrameNudge(params: {
  camera: CameraState;
  viewportWidth: number;
  viewportHeight: number;
  laidOutRects: readonly LayoutRect[] | Record<string, LayoutRect>;
  maxGridScale: number;
  maxNudgePx?: number;
}): { dx: number; dy: number } {
  const { camera, viewportWidth, viewportHeight, laidOutRects, maxGridScale } = params;
  const maxNudge = params.maxNudgePx ?? 36;
  if (camera.scale < maxGridScale * 0.92) return { dx: 0, dy: 0 };

  const rects = normalizeRects(laidOutRects);
  const s = camera.scale;
  let bestSliceScore = 0;
  let nudgeX = 0;
  let nudgeY = 0;

  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const left = r.x * s + camera.x;
    const right = (r.x + r.width) * s + camera.x;
    const top = r.y * s + camera.y;
    const bottom = (r.y + r.height) * s + camera.y;

    if (right <= 0 || left >= viewportWidth || bottom <= 0 || top >= viewportHeight) continue;

    const iw = Math.min(right, viewportWidth) - Math.max(left, 0);
    const ih = Math.min(bottom, viewportHeight) - Math.max(top, 0);
    const areaRatio = (iw * ih) / Math.max(1, r.width * s * r.height * s);

    // Target cards awkwardly sliced near 38%-68% visibility
    if (areaRatio >= 0.38 && areaRatio <= 0.68) {
      const score = 1 - Math.abs(areaRatio - 0.52);
      if (score > bestSliceScore) {
        bestSliceScore = score;
        if (left < 12 && right > 0) nudgeX = Math.min(maxNudge, Math.max(0, 14 - left));
        else if (right > viewportWidth - 12 && left < viewportWidth) {
          nudgeX = -Math.min(maxNudge, Math.max(0, right - (viewportWidth - 14)));
        }
        if (top < 54 && bottom > 0) nudgeY = Math.min(maxNudge, Math.max(0, 56 - top));
        else if (bottom > viewportHeight - 68 && top < viewportHeight) {
          nudgeY = -Math.min(maxNudge, Math.max(0, bottom - (viewportHeight - 72)));
        }
      }
    }
  }

  return {
    dx: Math.max(-maxNudge, Math.min(maxNudge, Math.round(nudgeX))),
    dy: Math.max(-maxNudge, Math.min(maxNudge, Math.round(nudgeY))),
  };
}

export type ZoomDetentRoute =
  | {
      route: 'compare';
      itemIds: string[];
      reason: 'compare_tray' | 'boundary_zone';
      edge?: 'left' | 'right' | 'top' | 'bottom';
    }
  | {
      route: 'focus';
      itemId: string;
      reason: 'card_center';
    };

/**
 * Reticle-Aware Purpose Routing past the Elastic Zoom Detent:
 * - Route 1 (Compare Matrix): triggered if 2-3 items are queued in Compare Tray OR if the zoom
 *   reticle sits within `boundaryRatio` (24%) of a shared edge/gutter between two adjacent cards.
 * - Route 2 (1-Card Deep Focus): triggered when pushing past the detent squarely inside a single
 *   card's central interior (> 24% away from neighbor borders).
 */
export function detectZoomDetentTarget(params: {
  focalWorldPoint: { x: number; y: number };
  laidOutRects: readonly LayoutRect[] | Record<string, LayoutRect>;
  compareTrayIds: string[];
  boundaryRatio?: number;
}): ZoomDetentRoute | null {
  const { focalWorldPoint, laidOutRects, compareTrayIds } = params;
  const boundaryRatio = params.boundaryRatio ?? BOUNDARY_COMPARE_ZONE_RATIO;
  const rects = normalizeRects(laidOutRects);
  if (rects.length === 0) return null;

  const validTrayIds = compareTrayIds.filter((id) => rects.some((r) => r.id === id));
  if (validTrayIds.length >= 2) {
    return {
      route: 'compare',
      itemIds: validTrayIds.slice(0, 3),
      reason: 'compare_tray',
    };
  }

  // Locate primary cardA under focalWorldPoint (cell bounds first, then nearest center)
  let cardA: LayoutRect | null = null;
  let nearestDistSq = Infinity;
  for (const r of rects) {
    if (
      focalWorldPoint.x >= r.cellX &&
      focalWorldPoint.x <= r.cellX + r.cellWidth &&
      focalWorldPoint.y >= r.cellY &&
      focalWorldPoint.y <= r.cellY + r.cellHeight
    ) {
      cardA = r;
      break;
    }
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    const d2 = (focalWorldPoint.x - cx) ** 2 + (focalWorldPoint.y - cy) ** 2;
    if (d2 < nearestDistSq) {
      nearestDistSq = d2;
      cardA = r;
    }
  }

  if (!cardA) return null;

  // Measure normalized distance to each of cardA's 4 edges
  const relLeft = (focalWorldPoint.x - cardA.x) / Math.max(1, cardA.width);
  const relRight = (cardA.x + cardA.width - focalWorldPoint.x) / Math.max(1, cardA.width);
  const relTop = (focalWorldPoint.y - cardA.y) / Math.max(1, cardA.height);
  const relBottom = (cardA.y + cardA.height - focalWorldPoint.y) / Math.max(1, cardA.height);

  const rawEdges: Array<{ edge: 'left' | 'right' | 'top' | 'bottom'; margin: number }> = [
    { edge: 'left', margin: relLeft },
    { edge: 'right', margin: relRight },
    { edge: 'top', margin: relTop },
    { edge: 'bottom', margin: relBottom },
  ];
  const edgeCandidates = rawEdges
    .filter((c) => c.margin <= boundaryRatio)
    .sort((a, b) => a.margin - b.margin);

  const GUTTER_TOL = 32;
  for (const cand of edgeCandidates) {
    let bestNeighbor: LayoutRect | null = null;
    let bestNeighborScore = Infinity;

    for (const r of rects) {
      if (r.id === cardA.id) continue;

      if (cand.edge === 'right') {
        const gap = Math.abs(r.cellX - (cardA.cellX + cardA.cellWidth));
        const perpOverlap =
          Math.min(r.cellY + r.cellHeight, cardA.cellY + cardA.cellHeight) -
          Math.max(r.cellY, cardA.cellY);
        const nearY = focalWorldPoint.y >= r.cellY - 24 && focalWorldPoint.y <= r.cellY + r.cellHeight + 24;
        if (gap <= GUTTER_TOL && perpOverlap > 8 && nearY) {
          const score = gap + Math.abs(focalWorldPoint.y - (r.y + r.height / 2)) * 0.25;
          if (score < bestNeighborScore) {
            bestNeighborScore = score;
            bestNeighbor = r;
          }
        }
      } else if (cand.edge === 'left') {
        const gap = Math.abs(cardA.cellX - (r.cellX + r.cellWidth));
        const perpOverlap =
          Math.min(r.cellY + r.cellHeight, cardA.cellY + cardA.cellHeight) -
          Math.max(r.cellY, cardA.cellY);
        const nearY = focalWorldPoint.y >= r.cellY - 24 && focalWorldPoint.y <= r.cellY + r.cellHeight + 24;
        if (gap <= GUTTER_TOL && perpOverlap > 8 && nearY) {
          const score = gap + Math.abs(focalWorldPoint.y - (r.y + r.height / 2)) * 0.25;
          if (score < bestNeighborScore) {
            bestNeighborScore = score;
            bestNeighbor = r;
          }
        }
      } else if (cand.edge === 'bottom') {
        const gap = Math.abs(r.cellY - (cardA.cellY + cardA.cellHeight));
        const perpOverlap =
          Math.min(r.cellX + r.cellWidth, cardA.cellX + cardA.cellWidth) -
          Math.max(r.cellX, cardA.cellX);
        const nearX = focalWorldPoint.x >= r.cellX - 24 && focalWorldPoint.x <= r.cellX + r.cellWidth + 24;
        if (gap <= GUTTER_TOL && perpOverlap > 8 && nearX) {
          const score = gap + Math.abs(focalWorldPoint.x - (r.x + r.width / 2)) * 0.25;
          if (score < bestNeighborScore) {
            bestNeighborScore = score;
            bestNeighbor = r;
          }
        }
      } else if (cand.edge === 'top') {
        const gap = Math.abs(cardA.cellY - (r.cellY + r.cellHeight));
        const perpOverlap =
          Math.min(r.cellX + r.cellWidth, cardA.cellX + cardA.cellWidth) -
          Math.max(r.cellX, cardA.cellX);
        const nearX = focalWorldPoint.x >= r.cellX - 24 && focalWorldPoint.x <= r.cellX + r.cellWidth + 24;
        if (gap <= GUTTER_TOL && perpOverlap > 8 && nearX) {
          const score = gap + Math.abs(focalWorldPoint.x - (r.x + r.width / 2)) * 0.25;
          if (score < bestNeighborScore) {
            bestNeighborScore = score;
            bestNeighbor = r;
          }
        }
      }
    }

    if (bestNeighbor) {
      return {
        route: 'compare',
        itemIds: [cardA.id, bestNeighbor.id],
        reason: 'boundary_zone',
        edge: cand.edge,
      };
    }
  }

  return {
    route: 'focus',
    itemId: cardA.id,
    reason: 'card_center',
  };
}

export interface ElasticDetentStepInput {
  currentScale: number;
  maxGridScale: number;
  minScale: number;
  deltaY: number; // < 0 means zoom in, > 0 means zoom out
  currentImpulse: number; // 0..1
  focusedItemId: string | null;
  focusedLod: 3 | 4 | null;
  compareOverlayOpen: boolean;
  focalWorldPoint: { x: number; y: number };
  laidOutRects: readonly LayoutRect[] | Record<string, LayoutRect>;
  compareTrayIds: string[];
  zoomIntensity?: number;
}

export type ElasticDetentStepResult =
  | {
      kind: 'grid_zoom';
      nextScale: number;
      nextImpulse: number;
      detentLabel: string | null;
    }
  | {
      kind: 'detent_charge';
      nextScale: number;
      nextImpulse: number;
      detentLabel: string;
    }
  | {
      kind: 'trigger_compare';
      itemIds: string[];
      reason: 'compare_tray' | 'boundary_zone';
      nextScale: number;
    }
  | {
      kind: 'trigger_focus';
      itemId: string;
      lod: 3 | 4;
      nextScale: number;
    }
  | {
      kind: 'exit_to_lod3_focus';
      itemId: string;
      nextScale: number;
    }
  | {
      kind: 'exit_to_grid_cap';
      nextScale: number;
    };

/**
 * Pure state machine for the Phase 3F Elastic Zoom Detent & 1-Notch Clean Exit:
 * - Freeform grid zoom is strictly clamped to [minScale, maxGridScale] (4-6 card floor).
 * - Inward overscroll at maxGridScale charges impulse (0->1) then routes purposefully
 *   into either 2-3 card Compare Matrix (boundary zone / compare tray) or 1-card Focus (center).
 * - Outward zoom from LOD 4 -> LOD 3-Focus; outward zoom from LOD 3-Focus or LOD 3-Compare
 *   returns directly to `maxGridScale` (4-6 card LOD 2B grid) with zero 1-3 card raw states.
 */
export function stepElasticZoomDetent(input: ElasticDetentStepInput): ElasticDetentStepResult {
  const {
    currentScale,
    maxGridScale,
    minScale,
    deltaY,
    currentImpulse,
    focusedItemId,
    focusedLod,
    compareOverlayOpen,
    focalWorldPoint,
    laidOutRects,
    compareTrayIds,
  } = input;
  const intensity = input.zoomIntensity ?? 0.0044;

  // 1. Currently inside LOD 4 Spatial Inspection Deck
  if (focusedItemId && focusedLod === 4) {
    if (deltaY > 4) {
      return {
        kind: 'exit_to_lod3_focus',
        itemId: focusedItemId,
        nextScale: maxGridScale,
      };
    }
    return {
      kind: 'grid_zoom',
      nextScale: maxGridScale,
      nextImpulse: 0,
      detentLabel: null,
    };
  }

  // 2. Currently inside LOD 3-Focus Workbench
  if (focusedItemId && focusedLod === 3) {
    if (deltaY > 4) {
      return {
        kind: 'exit_to_grid_cap',
        nextScale: maxGridScale,
      };
    }
    if (deltaY < -2) {
      const impulseGain = Math.min(0.65, Math.abs(deltaY) * 0.0042);
      const nextImpulse = Math.min(1, currentImpulse + impulseGain);
      if (nextImpulse >= 1) {
        return {
          kind: 'trigger_focus',
          itemId: focusedItemId,
          lod: 4,
          nextScale: maxGridScale,
        };
      }
      return {
        kind: 'detent_charge',
        nextScale: maxGridScale,
        nextImpulse,
        detentLabel: '360° Spatial Deck (LOD 4)',
      };
    }
    return {
      kind: 'grid_zoom',
      nextScale: maxGridScale,
      nextImpulse: currentImpulse,
      detentLabel: null,
    };
  }

  // 3. Currently inside LOD 3-Compare Matrix
  if (compareOverlayOpen) {
    if (deltaY > 4) {
      return {
        kind: 'exit_to_grid_cap',
        nextScale: maxGridScale,
      };
    }
    return {
      kind: 'grid_zoom',
      nextScale: maxGridScale,
      nextImpulse: 0,
      detentLabel: null,
    };
  }

  // 4. Freeform grid zooming (strictly clamped to [minScale, maxGridScale])
  const zoomFactor = Math.exp(-deltaY * intensity);
  const uncappedScale = currentScale * zoomFactor;

  if (deltaY < 0 && currentScale >= maxGridScale - 0.015) {
    const target = detectZoomDetentTarget({
      focalWorldPoint,
      laidOutRects,
      compareTrayIds,
    });
    const impulseGain = Math.min(0.65, Math.abs(deltaY) * 0.0048);
    const nextImpulse = Math.min(1, currentImpulse + impulseGain);

    if (target) {
      const detentLabel =
        target.route === 'compare'
          ? `Compare ${target.itemIds.length} Cards`
          : 'Deep Focus (LOD 3)';

      if (nextImpulse >= 1) {
        if (target.route === 'compare') {
          return {
            kind: 'trigger_compare',
            itemIds: target.itemIds,
            reason: target.reason,
            nextScale: maxGridScale,
          };
        }
        return {
          kind: 'trigger_focus',
          itemId: target.itemId,
          lod: 3,
          nextScale: maxGridScale,
        };
      }

      return {
        kind: 'detent_charge',
        nextScale: maxGridScale,
        nextImpulse,
        detentLabel,
      };
    }
  }

  const clampedScale = Math.max(minScale, Math.min(maxGridScale, uncappedScale));
  return {
    kind: 'grid_zoom',
    nextScale: clampedScale,
    nextImpulse: 0,
    detentLabel: null,
  };
}

export type MonotonicStepDirection = -1 | 0 | 1;

export interface MonotonicStepPlan {
  direction: -1 | 1;
  startScale: number;
  startStage: LodStage;
  startRank: number;
  targetScale: number;
  targetStage: LodStage;
  targetRank: number;
  action: 'grid_glide' | 'enter_compare' | 'enter_focus_3' | 'enter_focus_4' | 'exit_to_focus_3' | 'exit_to_grid_cap';
}

const GRID_STAGE_TARGETS: ReadonlyArray<{ stage: LodStage; rank: number; scale: number }> = [
  { stage: 'LOD 0', rank: 0, scale: 0.65 },
  { stage: 'LOD 1', rank: 1, scale: 1.05 },
  { stage: 'LOD 2A', rank: 2, scale: 1.55 },
  { stage: 'LOD 2B', rank: 3, scale: 2.05 },
];

/**
 * Computes a strictly monotonic zoom/LOD step target for HUD `-` (`-1`) and `+` (`+1`) buttons.
 * Guarantees:
 * - Clicking `-` from level X strictly targets `< X` (never `> X`).
 * - Clicking `+` from level X strictly targets `> X` (never `< X`).
 */
export function computeMonotonicStepTarget(params: {
  direction: -1 | 1;
  startScale: number;
  startStage: LodStage;
  maxGridScale: number;
  minScale?: number;
  focusedItemId: string | null;
  focusedLod: 3 | 4 | null;
  compareOverlayOpen: boolean;
  compareTrayCount: number;
}): MonotonicStepPlan {
  const {
    direction,
    startScale,
    startStage,
    maxGridScale,
    focusedItemId,
    focusedLod,
    compareOverlayOpen,
    compareTrayCount,
  } = params;
  const minScale = params.minScale ?? 0.4;
  const safeMax = Math.max(minScale + 0.1, maxGridScale);
  const startRank = stageRank(startStage);

  if (direction === -1) {
    if (focusedItemId && focusedLod === 4) {
      return {
        direction: -1,
        startScale,
        startStage: 'LOD 4',
        startRank: 5,
        targetScale: safeMax,
        targetStage: 'LOD 3',
        targetRank: 4,
        action: 'exit_to_focus_3',
      };
    }
    if (focusedItemId || compareOverlayOpen) {
      return {
        direction: -1,
        startScale,
        startStage: 'LOD 3',
        startRank: 4,
        targetScale: safeMax,
        targetStage: 'LOD 2B',
        targetRank: 3,
        action: 'exit_to_grid_cap',
      };
    }

    // Step strictly down by 1 grid LOD tier (or factor if already at LOD 0)
    const nextRank = Math.max(0, Math.min(3, startRank) - 1);
    const desired = GRID_STAGE_TARGETS[nextRank];
    const cappedDesired = Math.min(safeMax, desired.scale);
    const rawTarget =
      startRank === 0
        ? Math.max(minScale, startScale * 0.78)
        : Math.max(minScale, Math.min(startScale - 0.06, cappedDesired));
    const targetScale = Number(Math.max(minScale, Math.min(startScale, rawTarget)).toFixed(4));
    const targetStage = LOD_STAGE_ORDER[nextRank];

    return {
      direction: -1,
      startScale,
      startStage,
      startRank,
      targetScale,
      targetStage,
      targetRank: nextRank,
      action: 'grid_glide',
    };
  }

  // direction === +1
  if (focusedItemId && focusedLod === 3) {
    return {
      direction: 1,
      startScale,
      startStage: 'LOD 3',
      startRank: 4,
      targetScale: safeMax,
      targetStage: 'LOD 4',
      targetRank: 5,
      action: 'enter_focus_4',
    };
  }
  if (focusedItemId && focusedLod === 4) {
    return {
      direction: 1,
      startScale,
      startStage: 'LOD 4',
      startRank: 5,
      targetScale: safeMax,
      targetStage: 'LOD 4',
      targetRank: 5,
      action: 'enter_focus_4',
    };
  }
  if (compareOverlayOpen) {
    return {
      direction: 1,
      startScale,
      startStage: 'LOD 3',
      startRank: 4,
      targetScale: safeMax,
      targetStage: 'LOD 3',
      targetRank: 4,
      action: 'enter_compare',
    };
  }

  // At LOD 2B or resting on grid cap -> promote cleanly into Compare (2-3) or Focus (LOD 3)
  if (startRank >= 3 || startScale >= safeMax - 0.025) {
    return {
      direction: 1,
      startScale,
      startStage,
      startRank,
      targetScale: safeMax,
      targetStage: 'LOD 3',
      targetRank: 4,
      action: compareTrayCount >= 2 ? 'enter_compare' : 'enter_focus_3',
    };
  }

  // Step strictly up by 1 grid LOD tier within [startScale, safeMax]
  const nextRank = Math.min(3, startRank + 1);
  const desired = GRID_STAGE_TARGETS[nextRank];
  const rawTarget = Math.min(safeMax, Math.max(startScale + 0.06, desired.scale));
  const targetScale = Number(Math.max(startScale, Math.min(safeMax, rawTarget)).toFixed(4));
  const targetStage = targetScale >= safeMax - 0.015 ? 'LOD 2B' : LOD_STAGE_ORDER[nextRank];

  return {
    direction: 1,
    startScale,
    startStage,
    startRank,
    targetScale,
    targetStage,
    targetRank: stageRank(targetStage),
    action: 'grid_glide',
  };
}

export interface MonotonicStepFrameOutput {
  scale: number;
  committedScale: number;
  gpuDeltaScale: number;
  lodStage: LodStage;
  lodRank: number;
  shouldCommitScale: boolean;
}

/**
 * Evaluates a single animation frame `t in [0, 1]` of a monotonic LOD step transition.
 * Enforces all 3 hard anti-flash invariants:
 * 1. `committedScale` stays pinned at `startScale` for `t < 1` so `camera.scale / committedScale`
 *    never inverts (>1 on `-` or <1 on `+`), committing atomically at `t >= 1`.
 * 2. Scale is strictly monotonic (`Math.min(startScale, raw)` on `-`, `Math.max(startScale, raw)` on `+`).
 * 3. Displayed LOD rank is monotonically latched (`Math.min(startRank, rawRank)` on `-`,
 *    `Math.max(startRank, rawRank)` on `+`) so hysteresis or focal clamping never flashes opposite.
 */
export function evaluateMonotonicStepFrame(params: {
  plan: MonotonicStepPlan;
  t: number; // 0..1
  maxGridScale: number;
}): MonotonicStepFrameOutput {
  const { plan, maxGridScale } = params;
  const t = Math.max(0, Math.min(1, params.t));
  const ease = 1 - Math.pow(1 - t, 3);

  const rawScale = plan.startScale + (plan.targetScale - plan.startScale) * ease;
  const monotonicScale =
    plan.direction === -1
      ? Math.min(plan.startScale, Math.max(plan.targetScale, rawScale))
      : Math.max(plan.startScale, Math.min(plan.targetScale, rawScale));

  const landed = t >= 1;
  const finalScale = landed ? plan.targetScale : monotonicScale;
  const committedScale = landed ? plan.targetScale : plan.startScale;
  const gpuDeltaScale = finalScale / Math.max(0.01, committedScale);

  // Resolve LOD stage with monotonic direction latch
  let rawStage = resolveCameraLodStage(finalScale, plan.startStage);
  if (finalScale >= maxGridScale * 0.92 && plan.direction === 1) {
    rawStage = 'LOD 2B';
  }
  const rawRank = Math.min(3, stageRank(rawStage));
  const clampedRank = landed
    ? plan.targetRank
    : plan.direction === -1
      ? Math.max(plan.targetRank, Math.min(plan.startRank, rawRank))
      : Math.min(plan.targetRank, Math.max(plan.startRank, rawRank));

  return {
    scale: Number(finalScale.toFixed(4)),
    committedScale: Number(committedScale.toFixed(4)),
    gpuDeltaScale: Number(gpuDeltaScale.toFixed(4)),
    lodStage: LOD_STAGE_ORDER[clampedRank],
    lodRank: clampedRank,
    shouldCommitScale: landed,
  };
}
