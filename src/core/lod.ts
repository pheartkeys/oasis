import type { LodLevel } from '../types/oasis';

export const LOD_THRESHOLDS = {
  LOD1_ENTER: 0.85,
  LOD2_ENTER: 1.45,
  LOD3_ENTER: 2.35,
  LOD4_ENTER: 3.4,
  HYSTERESIS_BAND: 0.12,
} as const;

/**
 * Discrete Semantic Zoom tier calculation with 0.12x exit hysteresis dead-zone
 * so hovering near a boundary never causes mount/unmount flicker.
 */
export function computeLodWithHysteresis(scale: number, currentLod: LodLevel): LodLevel {
  const h = LOD_THRESHOLDS.HYSTERESIS_BAND;
  let lod = currentLod;

  // Step upward immediately when crossing an entry threshold
  if (scale >= LOD_THRESHOLDS.LOD4_ENTER) return 4;
  if (scale >= LOD_THRESHOLDS.LOD3_ENTER && lod < 3) lod = 3;
  else if (scale >= LOD_THRESHOLDS.LOD2_ENTER && lod < 2) lod = 2;
  else if (scale >= LOD_THRESHOLDS.LOD1_ENTER && lod < 1) lod = 1;

  // Step downward only after crossing (threshold - hysteresis)
  while (lod > 0) {
    const exitThreshold =
      lod === 4
        ? LOD_THRESHOLDS.LOD4_ENTER - h
        : lod === 3
          ? LOD_THRESHOLDS.LOD3_ENTER - h
          : lod === 2
            ? LOD_THRESHOLDS.LOD2_ENTER - h
            : LOD_THRESHOLDS.LOD1_ENTER - h;

    if (scale < exitThreshold) {
      lod = (lod - 1) as LodLevel;
    } else {
      break;
    }
  }

  return lod;
}

export const LOD_LABELS: Record<LodLevel, { short: string; name: string }> = {
  0: { short: 'LOD 0', name: 'Inspiration' },
  1: { short: 'LOD 1', name: 'Browse' },
  2: { short: 'LOD 2', name: 'Compare' },
  3: { short: 'LOD 3', name: 'Select & Book' },
  4: { short: 'LOD 4', name: '360° Virtual Tour' },
};
