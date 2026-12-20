import { getAxisValue } from '../data/catalog';
import {
  balanceChunkWithMmr,
  buildColumnarCatalog,
  evaluateRelationalCascade,
  type ColumnarCatalog,
} from '../intelligence/columnarCatalog';
import {
  compileSaliencePolicy,
  type AttributionChip,
  type PortfolioRole,
} from '../intelligence/salienceCompiler';
import {
  computeGroupConsensusWeight,
  deriveMemberScoresFromVotes,
} from '../multiplayer/consensusLayout';
import { createDefaultTripDna } from './tripDna';
import type {
  AxisBreakpoint,
  AxisKey,
  LayoutRect,
  ParsedSearchIntent,
  SearchMode,
  TileChunk,
  TravelItem,
  TreemapLayoutResult,
  TreemapWorkerRequest,
  TripConstitution,
} from '../types/oasis';

export const DEFAULT_TILE_WIDTH = 1280;
export const DEFAULT_TILE_HEIGHT = 960;
export const DEFAULT_GUTTER = 8;
export const DEFAULT_ITEMS_PER_TILE = 15;

interface WeightedItem {
  item: TravelItem;
  catalogIndex: number;
  priorityScore: number;
  scoreReasons: string[];
  attributions: AttributionChip[];
  portfolioRole: PortfolioRole;
  isFeasible: boolean;
  matchesSearch: boolean;
}

export function evaluateItemMatchesFilters(
  item: TravelItem,
  intent: ParsedSearchIntent | null,
  effectiveCostMode: boolean,
  scopedRegion: string | null,
  canvasScope: 'open_market_plus_member' | 'member_portfolio_only' = 'open_market_plus_member',
  anonymousMaxPriceCap?: number | null,
  hiddenSurpriseItemIds?: string[],
): boolean {
  if (hiddenSurpriseItemIds && hiddenSurpriseItemIds.includes(item.id)) {
    return false;
  }

  if (typeof anonymousMaxPriceCap === 'number' && anonymousMaxPriceCap > 0) {
    const cost = effectiveCostMode ? item.effectiveCost : item.price;
    if (cost > anonymousMaxPriceCap) return false;
  }

  if (canvasScope === 'member_portfolio_only' && item.ring !== 1 && item.ring !== 2) {
    return false;
  }

  if (scopedRegion) {
    const scopeLower = scopedRegion.toLowerCase();
    const matchesScope =
      item.region.toLowerCase().includes(scopeLower) ||
      item.location.toLowerCase().includes(scopeLower);
    if (!matchesScope) return false;
  }

  if (!intent) return true;
  const f = intent.filters;
  const cost = effectiveCostMode ? item.effectiveCost : item.price;

  if (f.verticals && f.verticals.length > 0 && !f.verticals.includes(item.vertical)) {
    return false;
  }
  if (typeof f.maxPrice === 'number' && cost > f.maxPrice) {
    return false;
  }
  if (typeof f.minPrice === 'number' && cost < f.minPrice) {
    return false;
  }
  if (typeof f.minTempF === 'number' && item.avgTempF < f.minTempF) {
    return false;
  }
  if (typeof f.minRating === 'number' && item.rating < f.minRating) {
    return false;
  }
  if (typeof f.maxDurationHours === 'number' && item.durationHours > f.maxDurationHours) {
    return false;
  }
  if (f.directFlight && !item.specs.directFlight) {
    return false;
  }
  if (typeof f.guests === 'number' && item.specs.maxGuests < f.guests) {
    return false;
  }
  if (f.regionOrLocation) {
    const target = f.regionOrLocation.toLowerCase();
    const haystack = `${item.location} ${item.region} ${item.title}`.toLowerCase();
    if (!haystack.includes(target)) return false;
  }
  if (f.styleKeyword) {
    const kw = f.styleKeyword.toLowerCase();
    const haystack =
      `${item.title} ${item.summary} ${item.specs.style} ${item.vertical} ${item.location}`.toLowerCase();
    if (!haystack.includes(kw)) return false;
  }

  return true;
}

export function computeItemPriority(
  item: TravelItem,
  constitution: TripConstitution,
  intent: ParsedSearchIntent | null,
  effectiveCostMode: boolean,
  matchesSearch: boolean,
  searchMode: SearchMode,
  partnerOverlayActive = false,
  consensusViewMode: 'group' | 'my' = 'group',
  itemVote?: { upvotes: string[]; vetoes: string[] },
  participantCount = 1,
): { score: number; reasons: string[] } {
  let score = item.basePriority;
  const reasons: string[] = [];

  if (partnerOverlayActive && item.ring === 1 && item.aboundVilla) {
    score *= 1.38;
    reasons.push(`Abound Villa · $0.8148/pt FIFO baseline`);
  } else if (partnerOverlayActive && item.ring === 2 && item.bonvoyBridge) {
    score *= 1.18;
    reasons.push(`Bonvoy Bridge · Linked Elite + 5th-Night-Free`);
  }

  if (consensusViewMode === 'group' && itemVote && (itemVote.upvotes.length > 0 || itemVote.vetoes.length > 0)) {
    const baseFit = Math.min(8.5, Math.max(4, item.rating * 1.4));
    const { memberScores, vetoes } = deriveMemberScoresFromVotes(
      baseFit,
      itemVote,
      Math.max(participantCount, itemVote.upvotes.length + itemVote.vetoes.length),
    );
    const groupRes = computeGroupConsensusWeight({
      memberScores,
      goalMultiplier: 1,
      vetoes,
    });
    if (vetoes > 0) {
      score *= 0.42;
      reasons.unshift(groupRes.explanation);
    } else {
      score *= Math.max(0.85, Math.min(1.85, groupRes.score / 5.2));
      reasons.unshift(`${itemVote.upvotes.length} upvoted · ${groupRes.explanation}`);
    }
  }

  if (item.isHero) {
    score *= 1.18;
    reasons.push('Signature Oasis showcase');
  }

  // Trip Constitution Goal Multiplier (G_goal)
  const matchedGoals = item.goalTags.filter((g) => constitution.goals.includes(g));
  if (matchedGoals.length > 0) {
    const goalBoost = 1 + matchedGoals.length * 0.34;
    score *= goalBoost;
    reasons.push(`Matches '${matchedGoals[0]}' goal`);
  }

  // Pace Alignment: Slow/Restorative favors resorts/cabins/cruises/spa; Packed favors hotels/experiences/jets
  const paceNorm = constitution.pace / 100;
  const isSlowVertical =
    item.vertical === 'resort' ||
    item.vertical === 'airbnb_cabin' ||
    item.vertical === 'cruise' ||
    item.goalTags.includes('Digital Detox') ||
    item.goalTags.includes('Wellness & Spa');
  const isFastVertical =
    item.vertical === 'experience' ||
    item.vertical === 'hotel' ||
    item.vertical === 'private_jet' ||
    item.goalTags.includes('Adventure') ||
    item.goalTags.includes('Nightlife & Energy');

  if (paceNorm < 0.4 && isSlowVertical) {
    score *= 1.18;
    reasons.push('Fits Slow restorative pace');
  } else if (paceNorm > 0.65 && isFastVertical) {
    score *= 1.18;
    reasons.push('Fits Packed itinerary pace');
  }

  // Effective Cost / Loyalty Perk Value boost
  const savingsPct = Math.round(((item.price - item.effectiveCost) / item.price) * 100);
  if (effectiveCostMode && savingsPct >= 18) {
    score *= 1.22;
    reasons.push(`Saves ${savingsPct}% net of perks`);
  } else if (item.perkBadges.length >= 3) {
    score *= 1.08;
    reasons.push(item.perkBadges[0]);
  }

  // Semantic keyword search relevance boost
  if (intent && intent.semanticKeywords.length > 0) {
    const corpus =
      `${item.title} ${item.location} ${item.region} ${item.summary} ${item.specs.style} ${item.goalTags.join(' ')} ${item.perkBadges.join(' ')} ${item.vertical}`.toLowerCase();
    let hits = 0;
    for (const kw of intent.semanticKeywords) {
      if (corpus.includes(kw.toLowerCase())) {
        hits += 1;
      }
    }
    if (hits > 0) {
      score *= 1 + hits * 0.42;
      reasons.push(`Matches "${intent.semanticKeywords[0]}"`);
    }
  }

  if (item.isSocialImport) {
    score *= 1.45;
    reasons.unshift(`Saved from ${item.sourceAttribution ?? 'Social'}`);
  }

  if (searchMode === 'spotlight' && intent && intent.rawQuery.trim().length > 0) {
    if (matchesSearch) {
      score *= 1.35;
    } else {
      score *= 0.72;
    }
  }

  if (reasons.length === 0) {
    reasons.push(`Rated ${item.rating.toFixed(2)}★ in ${item.region}`);
  }

  // Clamp score to maintain healthy visual hierarchy without creating razor-thin slivers
  const clampedScore = Math.max(0.5, Math.min(5.2, score));
  return {
    score: Number(clampedScore.toFixed(4)),
    reasons: reasons.slice(0, 3),
  };
}

/**
 * Computes the worst aspect ratio for placing a strip of item areas along a side of length `sideLength`.
 * Lower is closer to 1:1 square.
 */
function worstAspectRatio(rowAreas: number[], sideLength: number): number {
  if (rowAreas.length === 0 || sideLength <= 0) return Infinity;
  let sum = 0;
  let minA = Infinity;
  let maxA = -Infinity;
  for (let i = 0; i < rowAreas.length; i++) {
    const a = rowAreas[i];
    sum += a;
    if (a < minA) minA = a;
    if (a > maxA) maxA = a;
  }
  if (sum <= 0 || minA <= 0) return Infinity;
  const s2 = sideLength * sideLength;
  const sum2 = sum * sum;
  return Math.max((s2 * maxA) / sum2, sum2 / (s2 * minA));
}

interface RawCellRect {
  item: WeightedItem;
  cellX: number;
  cellY: number;
  cellWidth: number;
  cellHeight: number;
}

/**
 * Bruls-Huizing-van Wijk Squarified Treemap solver.
 * Guarantees 100% area coverage of [originX, originX+width] x [originY, originY+height]
 * with zero overlapping rects and readable aspect ratios.
 */
export function squarifyTile(
  items: WeightedItem[],
  originX: number,
  originY: number,
  width: number,
  height: number,
): RawCellRect[] {
  if (items.length === 0) return [];

  // Sort descending by weight for optimal squarification (stable tie-breaker by id)
  const sorted = [...items].sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    return a.item.id.localeCompare(b.item.id);
  });

  const totalArea = width * height;
  const totalWeight = sorted.reduce((acc, w) => acc + w.priorityScore, 0);
  const scaledAreas = sorted.map((w) => (w.priorityScore / totalWeight) * totalArea);

  const results: RawCellRect[] = [];
  let rx = originX;
  let ry = originY;
  let rw = width;
  let rh = height;

  let idx = 0;
  const n = sorted.length;

  const commitRow = (rowIndices: number[], rowAreas: number[], isFinal: boolean) => {
    const rowSum = rowAreas.reduce((a, b) => a + b, 0);
    const horizontalCut = rw >= rh; // lay out vertically along left edge of remaining rect

    if (horizontalCut) {
      const stripW = isFinal ? rw : rowSum / rh;
      let cursorY = ry;
      for (let i = 0; i < rowIndices.length; i++) {
        const isLastInRow = i === rowIndices.length - 1;
        const cellH = isLastInRow ? ry + rh - cursorY : rowAreas[i] / stripW;
        results.push({
          item: sorted[rowIndices[i]],
          cellX: rx,
          cellY: cursorY,
          cellWidth: stripW,
          cellHeight: cellH,
        });
        cursorY += cellH;
      }
      rx += stripW;
      rw -= stripW;
    } else {
      const stripH = isFinal ? rh : rowSum / rw;
      let cursorX = rx;
      for (let i = 0; i < rowIndices.length; i++) {
        const isLastInRow = i === rowIndices.length - 1;
        const cellW = isLastInRow ? rx + rw - cursorX : rowAreas[i] / stripH;
        results.push({
          item: sorted[rowIndices[i]],
          cellX: cursorX,
          cellY: ry,
          cellWidth: cellW,
          cellHeight: stripH,
        });
        cursorX += cellW;
      }
      ry += stripH;
      rh -= stripH;
    }
  };

  while (idx < n) {
    const shortSide = Math.min(rw, rh);
    const rowIndices: number[] = [idx];
    const rowAreas: number[] = [scaledAreas[idx]];
    let currentWorst = worstAspectRatio(rowAreas, shortSide);
    idx += 1;

    while (idx < n) {
      const candidateAreas = [...rowAreas, scaledAreas[idx]];
      const candidateWorst = worstAspectRatio(candidateAreas, shortSide);
      if (candidateWorst <= currentWorst) {
        rowIndices.push(idx);
        rowAreas.push(scaledAreas[idx]);
        currentWorst = candidateWorst;
        idx += 1;
      } else {
        break;
      }
    }

    commitRow(rowIndices, rowAreas, idx >= n);
  }

  return results;
}

/**
 * Main 2D Elastic Quantile Chunking + Squarified Treemap layout builder.
 * Pure, deterministic, and runs inside the dedicated Web Worker (or directly in unit tests).
 */
export function buildSpatialTreemapLayout(
  req: TreemapWorkerRequest,
  cachedColumnar?: ColumnarCatalog | null,
): TreemapLayoutResult {
  const tileWidth = req.tileWidth ?? DEFAULT_TILE_WIDTH;
  const tileHeight = req.tileHeight ?? DEFAULT_TILE_HEIGHT;
  const gutter = req.gutter ?? DEFAULT_GUTTER;
  const itemsPerTile = req.itemsPerTile ?? DEFAULT_ITEMS_PER_TILE;
  const halfGutter = gutter / 2;

  const effectiveXAxis: AxisKey =
    req.xAxis === 'price' && req.effectiveCostMode ? 'effectiveCost' : req.xAxis;

  const canvasScope = req.canvasScope ?? 'open_market_plus_member';
  const partnerOverlayActive = Boolean(req.partnerOverlayActive);
  const consensusViewMode = req.consensusViewMode ?? 'group';
  const votesByItem = req.votesByItem ?? {};
  const participantCount = req.participantCount ?? 1;

  // Speed 2 Columnar SoA Cascade (reusing worker-cached typed arrays when catalog is unchanged)
  const hasCurated = Boolean(req.curatedLibraryIds && req.curatedLibraryIds.length > 0);
  const columnar =
    cachedColumnar && cachedColumnar.count === req.items.length && !hasCurated
      ? cachedColumnar
      : buildColumnarCatalog(req.items, req.curatedLibraryIds);

  const policy =
    req.saliencePolicy ??
    compileSaliencePolicy({
      tripDna: createDefaultTripDna(req.constitution.goals, req.constitution.pace / 100),
      constitution: req.constitution,
      parsedIntent: req.parsedIntent,
      effectiveCostMode: req.effectiveCostMode,
      participantCount,
    });

  const cascade = evaluateRelationalCascade(columnar, policy, {
    items: req.items,
    constitution: req.constitution,
    parsedIntent: req.parsedIntent,
    searchMode: req.searchMode,
    effectiveCostMode: req.effectiveCostMode,
    consensusViewMode,
    votesByItem,
    participantCount,
    agencySalienceBoost: req.viewMode === 'advisor_pro' ? req.agencySalienceBoost : undefined,
  });

  // Evaluate filter matches + Stage 1 bitwise feasibility
  let matchedCount = 0;
  const activePool: { item: TravelItem; catalogIndex: number; matchesSearch: boolean; isFeasible: boolean }[] = [];

  for (let i = 0; i < req.items.length; i++) {
    const item = req.items[i];
    const evalItem = cascade.evaluations[i];
    const filterMatch = evaluateItemMatchesFilters(
      item,
      req.parsedIntent,
      req.effectiveCostMode,
      req.scopedRegion,
      canvasScope,
      req.anonymousMaxPriceCap,
      req.hiddenSurpriseItemIds,
    );
    const isFeasible = evalItem ? evalItem.isFeasible : true;
    const matches = filterMatch && isFeasible;
    if (matches) matchedCount += 1;

    if (req.searchMode === 'reflow') {
      if (matches) {
        activePool.push({ item, catalogIndex: i, matchesSearch: true, isFeasible });
      }
    } else {
      activePool.push({ item, catalogIndex: i, matchesSearch: matches, isFeasible });
    }
  }

  // Fallback gracefully if filters excluded 100% of items in reflow mode: return empty layout cleanly
  if (activePool.length === 0) {
    return {
      requestId: req.requestId,
      tiles: [],
      rectsById: {},
      worldWidth: tileWidth,
      worldHeight: tileHeight,
      cols: 0,
      rows: 0,
      tileWidth,
      tileHeight,
      gutter,
      xBreakpoints: [],
      yBreakpoints: [],
      totalItems: 0,
      matchedCount: 0,
    };
  }

  // Score every active item blending deterministic Phase 1-3E priority with Phase 3F columnar salience & attributions
  const weighted: WeightedItem[] = activePool.map(({ item, catalogIndex, matchesSearch, isFeasible }) => {
    const legacy = computeItemPriority(
      item,
      req.constitution,
      req.parsedIntent,
      req.effectiveCostMode,
      matchesSearch,
      req.searchMode,
      partnerOverlayActive,
      consensusViewMode,
      votesByItem[item.id],
      participantCount,
    );
    const cEval = cascade.evaluations[catalogIndex];
    let blendedScore = cEval
      ? Number(Math.max(0.45, Math.min(5.2, legacy.score * 0.55 + cEval.score * 0.45)).toFixed(4))
      : legacy.score;

    // In On-Trip Execution Mode, real-time urgency & actionability drives card area
    const urgencyOverride = req.onTripUrgencyByItemId?.[item.id];
    if (req.viewMode === 'on_trip' && typeof urgencyOverride === 'number') {
      blendedScore = Number(
        Math.max(0.45, Math.min(5.2, blendedScore * 0.35 + urgencyOverride * 0.85)).toFixed(4),
      );
    }

    const attributions = cEval?.attributions ?? [];
    const reasons =
      legacy.reasons.length > 0
        ? legacy.reasons
        : attributions.map((a) => a.label).slice(0, 3);

    return {
      item,
      catalogIndex,
      priorityScore: blendedScore,
      scoreReasons: reasons,
      attributions,
      portfolioRole: 'core_fit',
      isFeasible,
      matchesSearch,
    };
  });

  // Global priority rank for accessibility / telemetry
  const rankOrder = [...weighted].sort((a, b) => b.priorityScore - a.priorityScore);
  const rankById = new Map<string, number>();
  rankOrder.forEach((w, index) => rankById.set(w.item.id, index + 1));

  // Determine balanced 2D quantile grid dimensions (cols x rows)
  const n = weighted.length;
  const targetTiles = Math.max(1, Math.round(n / itemsPerTile));
  // Aim for slightly wider grid than tall (1.35:1) to match widescreen monitors
  let cols = Math.max(1, Math.round(Math.sqrt(targetTiles * 1.35)));
  let rows = Math.max(1, Math.ceil(targetTiles / cols));
  // Ensure every bucket gets at least 1 item (never create empty quantile tiles)
  while (cols * rows > n && (cols > 1 || rows > 1)) {
    if (cols >= rows && cols > 1) cols -= 1;
    else if (rows > 1) rows -= 1;
  }

  // Stage 1: Elastic Quantile Chunking along X (ascending left-to-right)
  const sortedByX = [...weighted].sort((a, b) => {
    const ax = getAxisValue(a.item, effectiveXAxis, req.effectiveCostMode);
    const bx = getAxisValue(b.item, effectiveXAxis, req.effectiveCostMode);
    if (ax !== bx) return ax - bx;
    return a.item.id.localeCompare(b.item.id);
  });

  const xBreakpoints: AxisBreakpoint[] = [];
  const yRowMin: number[] = Array(rows).fill(Infinity);
  const yRowMax: number[] = Array(rows).fill(-Infinity);

  const tiles: TileChunk[] = [];
  const rectsById: Record<string, LayoutRect> = {};

  for (let c = 0; c < cols; c++) {
    const colStart = Math.floor((c * n) / cols);
    const colEnd = Math.floor(((c + 1) * n) / cols);
    const colItems = sortedByX.slice(colStart, colEnd);
    if (colItems.length === 0) continue;

    const colXMin = getAxisValue(colItems[0].item, effectiveXAxis, req.effectiveCostMode);
    const colXMax = getAxisValue(
      colItems[colItems.length - 1].item,
      effectiveXAxis,
      req.effectiveCostMode,
    );
    xBreakpoints.push({
      index: c,
      pixelStart: c * tileWidth,
      pixelEnd: (c + 1) * tileWidth,
      minValue: colXMin,
      maxValue: colXMax,
    });

    // Stage 1b: Within column c, sort descending by Y (top = highest Y, bottom = lowest Y)
    const sortedByY = [...colItems].sort((a, b) => {
      const ay = getAxisValue(a.item, req.yAxis, req.effectiveCostMode);
      const by = getAxisValue(b.item, req.yAxis, req.effectiveCostMode);
      if (by !== ay) return by - ay;
      return a.item.id.localeCompare(b.item.id);
    });

    const colCount = sortedByY.length;
    for (let r = 0; r < rows; r++) {
      const rowStart = Math.floor((r * colCount) / rows);
      const rowEnd = Math.floor(((r + 1) * colCount) / rows);
      const tileItems = sortedByY.slice(rowStart, rowEnd);
      if (tileItems.length === 0) continue;

      for (const ti of tileItems) {
        const yv = getAxisValue(ti.item, req.yAxis, req.effectiveCostMode);
        if (yv < yRowMin[r]) yRowMin[r] = yv;
        if (yv > yRowMax[r]) yRowMax[r] = yv;
      }

      // Stage 4: MMR Portfolio Ratio Balancing within spatial chunk (Core Fit / Pareto Contrast / Opportunity Probe)
      const mmrBalanced = balanceChunkWithMmr(
        columnar,
        tileItems.map((ti) => ({
          index: ti.catalogIndex,
          id: ti.item.id,
          score: ti.priorityScore,
        })),
        policy.portfolioQuotas,
      );
      const mmrById = new Map(mmrBalanced.map((m) => [m.id, m]));
      const mmrTileItems: WeightedItem[] = tileItems.map((ti) => {
        const mmr = mmrById.get(ti.item.id);
        return mmr
          ? {
              ...ti,
              priorityScore: mmr.adjustedScore,
              portfolioRole: mmr.portfolioRole,
            }
          : ti;
      });

      const originX = c * tileWidth;
      const originY = r * tileHeight;

      // Stage 2: Squarified Treemap Tessellation (100% tile coverage, uniform 8px gutter)
      const rawCells = squarifyTile(mmrTileItems, originX, originY, tileWidth, tileHeight);
      const layoutRects: LayoutRect[] = rawCells.map((cell) => {
        const visualW = Math.max(4, cell.cellWidth - gutter);
        const visualH = Math.max(4, cell.cellHeight - gutter);
        const rect: LayoutRect = {
          id: cell.item.item.id,
          tileX: c,
          tileY: r,
          x: cell.cellX + halfGutter,
          y: cell.cellY + halfGutter,
          width: visualW,
          height: visualH,
          cellX: cell.cellX,
          cellY: cell.cellY,
          cellWidth: cell.cellWidth,
          cellHeight: cell.cellHeight,
          priorityScore: cell.item.priorityScore,
          scoreReasons: cell.item.scoreReasons,
          attributions: cell.item.attributions,
          portfolioRole: cell.item.portfolioRole,
          isFeasible: cell.item.isFeasible,
          rank: rankById.get(cell.item.item.id) ?? 999,
          matchesSearch: cell.item.matchesSearch,
        };
        rectsById[rect.id] = rect;
        return rect;
      });

      tiles.push({
        key: `${c}:${r}`,
        tileX: c,
        tileY: r,
        originX,
        originY,
        width: tileWidth,
        height: tileHeight,
        items: layoutRects,
      });
    }
  }

  const yBreakpoints: AxisBreakpoint[] = [];
  for (let r = 0; r < rows; r++) {
    if (yRowMin[r] <= yRowMax[r]) {
      yBreakpoints.push({
        index: r,
        pixelStart: r * tileHeight,
        pixelEnd: (r + 1) * tileHeight,
        minValue: yRowMin[r],
        maxValue: yRowMax[r],
      });
    }
  }

  return {
    requestId: req.requestId,
    tiles,
    rectsById,
    worldWidth: cols * tileWidth,
    worldHeight: rows * tileHeight,
    cols,
    rows,
    tileWidth,
    tileHeight,
    gutter,
    xBreakpoints,
    yBreakpoints,
    totalItems: weighted.length,
    matchedCount,
  };
}
