import { create } from 'zustand';
import { TRAVEL_CATALOG } from '../data/catalog';
import { buildSpatialTreemapLayout } from '../core/treemapLayout';
import { parse4DSearchIntent } from '../core/intentParser';
import type {
  AxisKey,
  CameraState,
  ConciergeNotification,
  GuideCallout,
  LodLevel,
  ParsedSearchIntent,
  SearchMode,
  TravelItem,
  TreemapLayoutResult,
  TripConstitution,
  TripDockSegment,
  TripGoal,
  ViewMode,
} from '../types/oasis';

export interface CameraTargetGlide {
  x: number;
  y: number;
  scale: number;
  source: 'human' | 'voice' | 'ai_mcp' | 'background';
  durationMs?: number;
  arcZoom?: boolean;
  nonce: number;
}

interface OasisStoreState {
  items: TravelItem[];
  camera: CameraState;
  viewport: { width: number; height: number };
  lod: LodLevel;
  xAxis: AxisKey;
  yAxis: AxisKey;
  effectiveCostMode: boolean;
  searchQuery: string;
  parsedIntent: ParsedSearchIntent | null;
  searchMode: SearchMode;
  tripConstitution: TripConstitution;
  tripDock: TripDockSegment[];
  scopedRegion: string | null;
  focusedItemId: string | null;
  focusedLod: 3 | 4 | null;
  viewMode: ViewMode;
  layout: TreemapLayoutResult;
  layoutRequestId: number;
  isLayoutComputing: boolean;
  pendingGlide: CameraTargetGlide | null;
  tripDockOpen: boolean;
  constitutionOpen: boolean;
  minimapOpen: boolean;
  guideModeActive: boolean;
  guideCallouts: GuideCallout[];
  voiceListening: boolean;
  voiceTranscript: string;
  notifications: ConciergeNotification[];

  // Actions
  setCamera: (camera: CameraState) => void;
  setViewport: (width: number, height: number) => void;
  setLod: (lod: LodLevel) => void;
  requestCameraGlide: (glide: Omit<CameraTargetGlide, 'nonce'>) => void;
  clearPendingGlide: () => void;
  setAxes: (xAxis: AxisKey, yAxis: AxisKey) => void;
  setXAxis: (xAxis: AxisKey) => void;
  setYAxis: (yAxis: AxisKey) => void;
  toggleEffectiveCostMode: (val?: boolean) => void;
  setSearchQuery: (query: string) => void;
  applyParsedIntent: (intent: ParsedSearchIntent | null) => void;
  removeSearchChip: (chipKey: string) => void;
  setSearchMode: (mode: SearchMode) => void;
  toggleTripGoal: (goal: TripGoal) => void;
  setTripPace: (pace: number) => void;
  setTripConstitution: (goals: TripGoal[], pace: number) => void;
  pinToTrip: (segment: Omit<TripDockSegment, 'segmentId' | 'status'>) => void;
  unpinFromTrip: (segmentId: string) => void;
  confirmAllTripSegments: () => void;
  setScopedRegion: (region: string | null) => void;
  setFocusedItem: (itemId: string | null, lod?: 3 | 4 | null) => void;
  setViewMode: (mode: ViewMode) => void;
  setLayoutResult: (result: TreemapLayoutResult) => void;
  setLayoutComputing: (computing: boolean) => void;
  nextLayoutRequestId: () => number;
  setTripDockOpen: (open: boolean) => void;
  setConstitutionOpen: (open: boolean) => void;
  setMinimapOpen: (open: boolean) => void;
  setGuideModeActive: (active: boolean) => void;
  setGuideCallouts: (callouts: GuideCallout[]) => void;
  clearGuideCallouts: () => void;
  setVoiceState: (listening: boolean, transcript?: string) => void;
  importSocialItem: (url: string, label?: string) => TravelItem;
  pushNotification: (n: Omit<ConciergeNotification, 'id' | 'timestamp'>) => void;
  dismissNotification: (id: string) => void;
}

const INITIAL_CONSTITUTION: TripConstitution = {
  goals: ['Anniversary', 'Culinary'],
  pace: 42,
};

const INITIAL_LAYOUT = buildSpatialTreemapLayout({
  requestId: 1,
  items: TRAVEL_CATALOG,
  xAxis: 'price',
  yAxis: 'rating',
  effectiveCostMode: false,
  searchMode: 'reflow',
  parsedIntent: null,
  constitution: INITIAL_CONSTITUTION,
  scopedRegion: null,
});

// Center initial camera near the rich heart of the mosaic so hero tiles shine right away
function computeInitialCamera(layout: TreemapLayoutResult): CameraState {
  const heroRect =
    layout.rectsById['hero-alaskan-glacier-cruise'] ??
    layout.rectsById['hero-overwater-bungalow'] ??
    layout.tiles[0]?.items[0];
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const scale = 0.92;
  if (!heroRect) {
    return { x: 0, y: 0, scale };
  }
  const cx = heroRect.x + heroRect.width / 2;
  const cy = heroRect.y + heroRect.height / 2;
  return {
    x: vw / 2 - cx * scale,
    y: vh / 2 - cy * scale,
    scale,
  };
}

let glideNonceCounter = 1;

export const useOasisStore = create<OasisStoreState>((set, get) => ({
  items: TRAVEL_CATALOG,
  camera: computeInitialCamera(INITIAL_LAYOUT),
  viewport: {
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  },
  lod: 1,
  xAxis: 'price',
  yAxis: 'rating',
  effectiveCostMode: false,
  searchQuery: '',
  parsedIntent: null,
  searchMode: 'reflow',
  tripConstitution: INITIAL_CONSTITUTION,
  tripDock: [],
  scopedRegion: null,
  focusedItemId: null,
  focusedLod: null,
  viewMode: 'planning',
  layout: INITIAL_LAYOUT,
  layoutRequestId: 1,
  isLayoutComputing: false,
  pendingGlide: null,
  tripDockOpen: false,
  constitutionOpen: false,
  minimapOpen: true,
  guideModeActive: false,
  guideCallouts: [],
  voiceListening: false,
  voiceTranscript: '',
  notifications: [],

  setCamera: (camera) => set({ camera }),
  setViewport: (width, height) => set({ viewport: { width, height } }),
  setLod: (lod) => set({ lod }),

  requestCameraGlide: (glide) =>
    set({
      pendingGlide: {
        ...glide,
        nonce: ++glideNonceCounter,
      },
    }),

  clearPendingGlide: () => set({ pendingGlide: null }),

  setAxes: (xAxis, yAxis) =>
    set({
      xAxis,
      yAxis,
      effectiveCostMode: xAxis === 'effectiveCost' ? true : get().effectiveCostMode,
    }),

  setXAxis: (xAxis) =>
    set({
      xAxis,
      effectiveCostMode: xAxis === 'effectiveCost' ? true : xAxis === 'price' ? false : get().effectiveCostMode,
    }),

  setYAxis: (yAxis) => set({ yAxis }),

  toggleEffectiveCostMode: (val) =>
    set((state) => {
      const next = typeof val === 'boolean' ? val : !state.effectiveCostMode;
      const nextXAxis =
        next && state.xAxis === 'price'
          ? 'effectiveCost'
          : !next && state.xAxis === 'effectiveCost'
            ? 'price'
            : state.xAxis;
      return { effectiveCostMode: next, xAxis: nextXAxis };
    }),

  setSearchQuery: (searchQuery) => set({ searchQuery }),

  applyParsedIntent: (intent) => set({ parsedIntent: intent }),

  removeSearchChip: (chipKey) => {
    const state = get();
    if (!state.parsedIntent) return;
    const nextFilters = { ...state.parsedIntent.filters };
    const nextSpatial = { ...state.parsedIntent.spatialBounds };
    let nextKeywords = [...state.parsedIntent.semanticKeywords];

    if (chipKey.startsWith('vertical:')) {
      const v = chipKey.replace('vertical:', '');
      nextFilters.verticals = nextFilters.verticals?.filter((x) => x !== v);
      if (nextFilters.verticals && nextFilters.verticals.length === 0) {
        delete nextFilters.verticals;
      }
    } else if (chipKey === 'maxPrice') {
      delete nextFilters.maxPrice;
      delete nextSpatial.targetXMax;
    } else if (chipKey === 'minPrice') {
      delete nextFilters.minPrice;
      delete nextSpatial.targetXMin;
    } else if (chipKey === 'minTempF') {
      delete nextFilters.minTempF;
      delete nextSpatial.targetYMin;
    } else if (chipKey === 'minRating') {
      delete nextFilters.minRating;
      delete nextSpatial.targetYMin;
    } else if (chipKey === 'maxDurationHours') {
      delete nextFilters.maxDurationHours;
      delete nextSpatial.targetYMax;
    } else if (chipKey === 'directFlight') {
      delete nextFilters.directFlight;
    } else if (chipKey === 'guests') {
      delete nextFilters.guests;
    } else if (chipKey === 'regionOrLocation') {
      delete nextFilters.regionOrLocation;
    } else if (chipKey === 'styleKeyword') {
      delete nextFilters.styleKeyword;
    } else if (chipKey === 'semantic') {
      nextKeywords = [];
    }

    const nextChips = state.parsedIntent.chips.filter((c) => c.key !== chipKey);
    if (nextChips.length === 0) {
      set({ searchQuery: '', parsedIntent: null });
    } else {
      set({
        parsedIntent: {
          ...state.parsedIntent,
          filters: nextFilters,
          spatialBounds: nextSpatial,
          semanticKeywords: nextKeywords,
          chips: nextChips,
        },
      });
    }
  },

  setSearchMode: (searchMode) => set({ searchMode }),

  toggleTripGoal: (goal) =>
    set((state) => {
      const exists = state.tripConstitution.goals.includes(goal);
      let nextGoals: TripGoal[];
      if (exists) {
        nextGoals = state.tripConstitution.goals.filter((g) => g !== goal);
      } else {
        // Keep up to 3 active goals per Trip Constitution spec
        nextGoals = [...state.tripConstitution.goals, goal].slice(-3);
      }
      return {
        tripConstitution: {
          ...state.tripConstitution,
          goals: nextGoals,
        },
      };
    }),

  setTripPace: (pace) =>
    set((state) => ({
      tripConstitution: {
        ...state.tripConstitution,
        pace: Math.max(0, Math.min(100, pace)),
      },
    })),

  setTripConstitution: (goals, pace) =>
    set({
      tripConstitution: {
        goals: goals.slice(0, 3),
        pace: Math.max(0, Math.min(100, pace)),
      },
    }),

  pinToTrip: (segment) =>
    set((state) => {
      const exists = state.tripDock.find((s) => s.itemId === segment.itemId);
      if (exists) {
        return {
          tripDock: state.tripDock.map((s) =>
            s.itemId === segment.itemId ? { ...s, ...segment } : s,
          ),
          tripDockOpen: true,
        };
      }
      const next: TripDockSegment = {
        ...segment,
        segmentId: `seg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        status: 'pinned',
      };
      return {
        tripDock: [...state.tripDock, next],
        tripDockOpen: true,
      };
    }),

  unpinFromTrip: (segmentId) =>
    set((state) => ({
      tripDock: state.tripDock.filter((s) => s.segmentId !== segmentId),
    })),

  confirmAllTripSegments: () =>
    set((state) => ({
      tripDock: state.tripDock.map((s, idx) => ({
        ...s,
        status: 'confirmed',
        pnr: s.pnr ?? `OAS${String(4910 + idx * 37)}X`,
      })),
    })),

  setScopedRegion: (scopedRegion) => set({ scopedRegion }),

  setFocusedItem: (focusedItemId, lod) =>
    set({
      focusedItemId,
      focusedLod: focusedItemId ? (lod ?? 3) : null,
    }),

  setViewMode: (viewMode) => set({ viewMode }),

  setLayoutResult: (layout) =>
    set((state) => {
      if (layout.requestId < state.layout.requestId) {
        return state;
      }
      return { layout, isLayoutComputing: false };
    }),

  setLayoutComputing: (isLayoutComputing) => set({ isLayoutComputing }),

  nextLayoutRequestId: () => {
    const next = get().layoutRequestId + 1;
    set({ layoutRequestId: next, isLayoutComputing: true });
    return next;
  },

  setTripDockOpen: (tripDockOpen) => set({ tripDockOpen }),
  setConstitutionOpen: (constitutionOpen) => set({ constitutionOpen }),
  setMinimapOpen: (minimapOpen) => set({ minimapOpen }),
  setGuideModeActive: (guideModeActive) => set({ guideModeActive }),
  setGuideCallouts: (guideCallouts) => set({ guideCallouts, guideModeActive: guideCallouts.length > 0 }),
  clearGuideCallouts: () => set({ guideCallouts: [], guideModeActive: false }),

  setVoiceState: (voiceListening, voiceTranscript) =>
    set((state) => ({
      voiceListening,
      voiceTranscript: voiceTranscript !== undefined ? voiceTranscript : state.voiceTranscript,
    })),

  importSocialItem: (url, label) => {
    const source = /tiktok/i.test(url)
      ? 'TikTok'
      : /instagram|instagr\.am/i.test(url)
        ? 'Instagram'
        : /youtu\.?be/i.test(url)
          ? 'YouTube'
          : 'Pinterest';
    const title =
      label?.trim() ||
      (source === 'TikTok'
        ? 'Cliffside Lemon Grove Villa (Positano)'
        : source === 'Instagram'
          ? 'Hidden Kyoto Moss Sanctuary Ryokan'
          : 'Amalfi Sunset Riva Yacht & Grotto');

    const newItem: TravelItem = {
      id: `social-${Date.now()}`,
      title,
      vertical: source === 'YouTube' ? 'experience' : 'resort',
      location: source === 'Instagram' ? 'Kyoto, Japan' : 'Amalfi Coast, Italy',
      region: source === 'Instagram' ? 'Asia' : 'Mediterranean',
      price: 1640,
      effectiveCost: 1290,
      rating: 4.95,
      durationHours: 8.6,
      avgTempF: 77,
      distanceToCenterMi: 0.9,
      basePriority: 2.6,
      goalTags: ['Anniversary', 'Culinary', 'Digital Detox'],
      perkBadges: [`Saved from ${source}`, 'Free Breakfast', 'Virtuoso VIP'],
      summary: `Extracted from ${source} (${url.slice(0, 42)}...) — verified venue availability, geo-coordinates, and vibe tags added to your spatial mosaic.`,
      imageUrl:
        source === 'Instagram'
          ? 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1000&q=85'
          : 'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1000&q=85',
      panoramaUrl:
        'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=2200&q=85',
      fallbackGradient: 'linear-gradient(135deg, #1b1626 0%, #3a2b4a 55%, #c27834 100%)',
      isHero: true,
      isSocialImport: true,
      sourceAttribution: source,
      specs: {
        maxGuests: 4,
        bedrooms: 1,
        sqft: 1240,
        directFlight: true,
        style: 'Saved Inspiration',
        priceHistory: [1890, 1810, 1790, 1740, 1700, 1680, 1640],
        commissionPct: 14,
        consortiumPerk: 'Oasis Social Sync: Matched Direct VIP Perks',
        onTripTimeWindow: '17:00 Sunset Slot',
        onTripStatus: 'VIP Ready',
        onTripCountdownMin: 50,
        qrPassCode: `OAS-SOC-${Math.floor(1000 + Math.random() * 8999)}`,
        localTaxiAddress: 'Via Cristoforo Colombo 14, Positano',
      },
      hotspots: [
        { id: 'sh-1', label: 'Viral Terrace Viewpoint', detail: 'Exact sunset balcony featured in the imported clip.', xPct: 30, yPct: 45 },
        { id: 'sh-2', label: 'Private Dining Pergola', detail: 'Lemon-grove chef table reserved for hotel guests.', xPct: 68, yPct: 52 },
      ],
      liveInventory: {
        tiers: [
          { id: 'st1', name: 'Featured Terrace Suite', priceDelta: 0, perks: ['Exact Video Suite', 'Free Breakfast'], remaining: 2 },
        ],
        refundableAvailable: true,
        refundableSurchargePct: 8,
        availabilityCount: 2,
        conciergeName: 'Giulia Conti, Local Fixer',
        conciergePhone: '+39 089 555 0192',
      },
    };

    set((state) => ({
      items: [newItem, ...state.items],
    }));

    return newItem;
  },

  pushNotification: (n) =>
    set((state) => ({
      notifications: [
        {
          ...n,
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
        },
        ...state.notifications,
      ].slice(0, 4),
    })),

  dismissNotification: (id) =>
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    })),
}));

export { parse4DSearchIntent };
