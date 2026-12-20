import {
  executeAgyBatchFanOut,
  fetchDirectionalHorizonStrip,
  resolveLocationAnchor,
  type HorizonDirection,
  type LocationAnchor,
} from '../../electron/search/agyBatchSearch';
import { classifyObjectiveToTier } from '../intelligence/objectiveMatrix';
import type { TravelItem } from '../types/oasis';
import { analyticsService } from './analyticsService';

export interface TwoWaveSearchResult {
  anchor: LocationAnchor;
  wave1Items: TravelItem[];
  wave1Ms: number;
  wave2Items: TravelItem[];
  wave2Ms: number;
  centerChunkCount: number;
  haloRingCount: number;
  totalItems: number;
  chunkGrid: '3x3';
}

/**
 * Location-First Two-Wave Parallel Batch Search Orchestrator:
 * - Resolves LocationAnchor in <25ms.
 * - Wave 1 (<80ms): Instant in-memory geohash/region seed from existing catalog so zero blank screens appear.
 * - Wave 2: Concurrent multi-vertical + 3-ring fan-out returning 240-320 items structured into a 3x3 Spatial Halo.
 */
export async function executeLocationFirstBatchSearch(params: {
  query: string;
  cachedCatalog: TravelItem[];
  targetTotal?: number;
  onWave1Ready?: (wave1Items: TravelItem[], anchor: LocationAnchor, wave1Ms: number) => void;
}): Promise<TwoWaveSearchResult> {
  const tStart = performance.now();
  const anchor = resolveLocationAnchor(params.query);

  // Route query expansion via Tier Y small_fast (recorded cleanly to local analytics)
  const routeTierY = classifyObjectiveToTier({ objective: 'location_search_expand' });
  analyticsService.recordModelRouted({
    tier: routeTierY.assignedTier,
    objective: 'location_search_expand',
    modelId: 'gemini-2.5-flash-lite',
    ttftMs: routeTierY.latencyMs,
    contextTokens: Math.min(1200, Math.ceil(params.query.length / 4) + 220),
  });

  // Wave 1 (<80ms): Instant Geohash / Region Seed from cached catalog
  const cityLower = anchor.cityName.toLowerCase();
  const regionLower = anchor.regionName.toLowerCase();
  const wave1Seed = params.cachedCatalog.filter(
    (item) =>
      item.location.toLowerCase().includes(cityLower) ||
      item.region.toLowerCase().includes(regionLower) ||
      item.title.toLowerCase().includes(cityLower),
  );
  const wave1Items = wave1Seed.length >= 12 ? wave1Seed : params.cachedCatalog.slice(0, 36);
  const wave1Ms = Number((performance.now() - tStart).toFixed(2));
  params.onWave1Ready?.(wave1Items, anchor, wave1Ms);

  // Wave 2: Concurrent 6-vertical / 3-ring fan-out (240-320 total in 3x3 Halo)
  const tWave2 = performance.now();
  const fanOut = await executeAgyBatchFanOut(anchor, params.targetTotal ?? 294);

  // Merge unique cached Wave 1 matches cleanly into center without breaking 240-320 target window
  const existingIds = new Set(fanOut.allItems.map((i) => i.id));
  const extraSeed = wave1Seed.filter((i) => !existingIds.has(i.id)).slice(0, 18);
  const merged = [...extraSeed, ...fanOut.allItems].slice(0, 320);

  const wave2Ms = Number((performance.now() - tWave2).toFixed(2));
  const totalMs = Number((performance.now() - tStart).toFixed(2));

  // Record Tier X structured grounding + haul telemetry
  analyticsService.recordModelRouted({
    tier: 'tier_x_gem2_jev_extract',
    objective: 'dom_json_distill',
    modelId: 'gemini-2.5-flash-gem2',
    ttftMs: wave2Ms,
    contextTokens: 340,
  });
  analyticsService.record('search_haul_completed', {
    region: anchor.regionName,
    itemCount: merged.length,
    wave1Ms,
    wave2Ms,
    totalMs,
    haloChunks: 9,
  });

  return {
    anchor,
    wave1Items,
    wave1Ms,
    wave2Items: merged,
    wave2Ms,
    centerChunkCount: fanOut.centerItems.length + extraSeed.length,
    haloRingCount: fanOut.haloItems.length,
    totalItems: merged.length,
    chunkGrid: '3x3',
  };
}

export async function runDirectionalHorizonPrefetch(params: {
  anchor: LocationAnchor;
  direction: HorizonDirection;
  stripIndex: number;
  count?: number;
}): Promise<TravelItem[]> {
  return fetchDirectionalHorizonStrip(params);
}
