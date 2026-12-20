import type { LodLevel } from '../types/oasis';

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
}): LodStage {
  const { cameraStage, scale, rectWidth, rectHeight, isFocalCard } = params;

  if (isFocalCard && (cameraStage === 'LOD 3' || cameraStage === 'LOD 4')) {
    return cameraStage;
  }

  const screenW = rectWidth * scale;
  const screenH = rectHeight * scale;

  // Non-focal cards on the grid cap at LOD 2B (never trigger LOD 3+ live booking APIs)
  const maxGridRank = Math.min(stageRank(cameraStage), stageRank('LOD 2B'));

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
