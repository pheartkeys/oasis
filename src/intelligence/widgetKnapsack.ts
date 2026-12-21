import type { UserArchetypeId } from '../types/archetypes';
import type { TravelItem } from '../types/oasis';
import type { LodStage } from '../utils/lod';
import { getArchetypeProfile } from './archetypeRegistry';
import type { MicroWidgetId, SaliencePolicyVector } from './salienceCompiler';

export interface AllocatedWidget {
  id: MicroWidgetId;
  pixelHeightCost: number;
  utility: number;
  utilityPerPixel: number;
}

export interface WidgetAllocationResult {
  usableWidthPx: number;
  usableHeightPx: number;
  usableAreaPx: number;
  usedHeightPx: number;
  widgets: AllocatedWidget[];
  widgetIds: Set<MicroWidgetId>;
}

interface WidgetCandidateSpec {
  id: MicroWidgetId;
  minLod: 'LOD 2A' | 'LOD 2B';
  pixelHeightCost: number;
  minWidthPx: number;
  computeItemSignal: (item: TravelItem, hasActivePoll: boolean) => number;
}

const WIDGET_SPECS: readonly WidgetCandidateSpec[] = [
  {
    id: 'AttributionSteeringBar',
    minLod: 'LOD 2A',
    pixelHeightCost: 26,
    minWidthPx: 220,
    computeItemSignal: () => 1.0,
  },
  {
    id: 'ScrubbablePhotoStrip',
    minLod: 'LOD 2A',
    pixelHeightCost: 28,
    minWidthPx: 230,
    computeItemSignal: (item) => ((item.galleryUrls?.length ?? 0) >= 2 ? 0.88 : 0),
  },
  {
    id: 'DateFlexSparkline',
    minLod: 'LOD 2A',
    pixelHeightCost: 56,
    minWidthPx: 240,
    computeItemSignal: (item) => ((item.dateFlexCurve?.length ?? 0) >= 7 ? 0.92 : 0),
  },
  {
    id: 'MvcSplitStayPill',
    minLod: 'LOD 2A',
    pixelHeightCost: 34,
    minWidthPx: 240,
    computeItemSignal: (item) =>
      item.ring === 1 && item.aboundVilla ? 1.15 : item.ring === 2 && item.bonvoyBridge ? 0.72 : 0,
  },
  {
    id: 'DualValuationLedger',
    minLod: 'LOD 2B',
    pixelHeightCost: 34,
    minWidthPx: 250,
    computeItemSignal: (item) => {
      const savings = item.price - item.effectiveCost;
      return item.ring === 1 ? 1.05 : savings > 120 ? 0.95 : 0.72;
    },
  },
  {
    id: 'TraitPhysicsRow',
    minLod: 'LOD 2B',
    pixelHeightCost: 32,
    minWidthPx: 250,
    computeItemSignal: (item) => {
      if (!item.traitPhysics) return 0;
      const highWifi = item.traitPhysics.wifiMbps >= 160 ? 0.2 : 0;
      const rollIn = item.traitPhysics.rollInShower ? 0.22 : 0.08;
      const pet = item.traitPhysics.petMaxLbs > 0 ? 0.14 : 0;
      return 0.78 + highWifi + rollIn + pet;
    },
  },
  {
    id: 'MiniNeighborhoodMap',
    minLod: 'LOD 2B',
    pixelHeightCost: 76,
    minWidthPx: 270,
    computeItemSignal: (item) => (item.miniMap ? 0.88 : 0),
  },
  {
    id: 'MultiOriginSpreadBadge',
    minLod: 'LOD 2B',
    pixelHeightCost: 26,
    minWidthPx: 250,
    computeItemSignal: (item) =>
      item.vertical === 'private_jet' || item.specs.directFlight ? 0.92 : 0.65,
  },
  {
    id: 'VillaBedroomEquityBadge',
    minLod: 'LOD 2B',
    pixelHeightCost: 28,
    minWidthPx: 260,
    computeItemSignal: (item) =>
      item.ring === 1 && item.aboundVilla
        ? 1.08
        : (item.specs.bedrooms ?? 1) >= 2 || item.specs.maxGuests >= 4
          ? 0.82
          : 0,
  },
  {
    id: 'InlineMicroPoll',
    minLod: 'LOD 2B',
    pixelHeightCost: 54,
    minWidthPx: 260,
    computeItemSignal: (_item, hasActivePoll) => (hasActivePoll ? 1.1 : 0.35),
  },
  // Phase 4A On-Trip Execution Micro-Widgets
  {
    id: 'LiveCountdownEtaRow',
    minLod: 'LOD 2A',
    pixelHeightCost: 26,
    minWidthPx: 210,
    computeItemSignal: () => 1.05,
  },
  {
    id: 'ScannableQrPassWidget',
    minLod: 'LOD 2A',
    pixelHeightCost: 62,
    minWidthPx: 220,
    computeItemSignal: (item) => (item.specs.qrPassCode ? 1.12 : 0),
  },
  {
    id: 'LocalLanguageTaxiCard',
    minLod: 'LOD 2B',
    pixelHeightCost: 46,
    minWidthPx: 250,
    computeItemSignal: (item) => (item.specs.localTaxiAddress ? 1.04 : 0),
  },
  {
    id: 'MultilingualAllergyCard',
    minLod: 'LOD 2B',
    pixelHeightCost: 34,
    minWidthPx: 250,
    computeItemSignal: () => 0.96,
  },
  {
    id: 'MvcVillaUtilityNote',
    minLod: 'LOD 2B',
    pixelHeightCost: 32,
    minWidthPx: 250,
    computeItemSignal: (item) => (item.ring === 1 && item.aboundVilla ? 1.08 : 0),
  },
];

/**
 * Sub-Card Pixel-Knapsack Solver:
 * Computes exact usable interior pixel capacity after subtracting card chrome/header/title,
 * then packs candidate micro-widgets via greedy utility-per-pixel (`salience * itemSignal / heightCost`)
 * so zero vertical overflow occurs while adapting cards dynamically to active context.
 */
export function allocateCardWidgets(
  cardScreenWidth: number,
  cardScreenHeight: number,
  lodStage: LodStage,
  item: TravelItem,
  policy: SaliencePolicyVector,
  options?: { hasActivePoll?: boolean; archetypeId?: UserArchetypeId },
): WidgetAllocationResult {
  const horizontalChromePx = 20;
  // Reserve space for top badge bar (~36px), title+location (~46px), rating/meta row (~24px), padding (~24px)
  const verticalChromePx = lodStage === 'LOD 2B' ? 132 : 124;

  const usableWidthPx = Math.max(0, Math.floor(cardScreenWidth - horizontalChromePx));
  const usableHeightPx = Math.max(0, Math.floor(cardScreenHeight - verticalChromePx));
  const usableAreaPx = usableWidthPx * usableHeightPx;

  if (lodStage === 'LOD 0' || lodStage === 'LOD 1' || usableHeightPx < 24) {
    return {
      usableWidthPx,
      usableHeightPx,
      usableAreaPx,
      usedHeightPx: 0,
      widgets: [],
      widgetIds: new Set(),
    };
  }

  const allowLod2B = lodStage === 'LOD 2B' || lodStage === 'LOD 3' || lodStage === 'LOD 4';
  const hasActivePoll = Boolean(options?.hasActivePoll);
  const archetypeBoosts = options?.archetypeId
    ? getArchetypeProfile(options.archetypeId).knapsackBoosts
    : undefined;

  const scored: AllocatedWidget[] = [];
  for (const spec of WIDGET_SPECS) {
    if (spec.minLod === 'LOD 2B' && !allowLod2B) continue;
    if (usableWidthPx < spec.minWidthPx) continue;
    const itemSignal = spec.computeItemSignal(item, hasActivePoll);
    if (itemSignal <= 0) continue;

    const baseSalience = policy.widgetSalience[spec.id] ?? 0.5;
    const archetypeBoost = archetypeBoosts?.[spec.id] ?? 0;
    const salience = baseSalience + archetypeBoost;
    if (salience <= 0.1) continue;

    const utility = Number((salience * itemSignal).toFixed(4));
    const utilityPerPixel = Number((utility / spec.pixelHeightCost).toFixed(6));
    scored.push({
      id: spec.id,
      pixelHeightCost: spec.pixelHeightCost,
      utility,
      utilityPerPixel,
    });
  }

  // Deterministic greedy sort by utility-per-pixel descending (stable tie-break by utility then id)
  scored.sort((a, b) => {
    if (b.utilityPerPixel !== a.utilityPerPixel) return b.utilityPerPixel - a.utilityPerPixel;
    if (b.utility !== a.utility) return b.utility - a.utility;
    return a.id.localeCompare(b.id);
  });

  const packed: AllocatedWidget[] = [];
  let usedHeightPx = 0;
  const gapPx = 4;

  for (const cand of scored) {
    const incrementalCost = cand.pixelHeightCost + (packed.length > 0 ? gapPx : 0);
    if (usedHeightPx + incrementalCost <= usableHeightPx) {
      packed.push(cand);
      usedHeightPx += incrementalCost;
    }
  }

  return {
    usableWidthPx,
    usableHeightPx,
    usableAreaPx,
    usedHeightPx,
    widgets: packed,
    widgetIds: new Set(packed.map((w) => w.id)),
  };
}
