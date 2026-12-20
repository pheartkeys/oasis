import { create } from 'zustand';
import {
  resolveLocationAnchor,
  type HorizonDirection,
  type LocationAnchor,
} from '../../electron/search/agyBatchSearch';
import {
  dismissOptionBare,
  teachEliminationReason,
  undoEliminationRecord,
  type EliminationEngineState,
} from '../intelligence/eliminationEngine';
import { executeLocationFirstBatchSearch } from '../services/batchSearchOrchestrator';
import { runViewTransition } from '../utils/viewTransitions';
import { TRAVEL_CATALOG } from '../data/catalog';
import {
  INITIAL_ADVISOR_PORTFOLIO,
  applyPortfolioIrregularOpsWave,
  type AdvisorClientTrip,
} from '../data/advisorPortfolio';
import { buildSpatialTreemapLayout } from '../core/treemapLayout';
import { parse4DSearchIntent } from '../core/intentParser';
import { createDefaultTripDna, validateTripDna } from '../core/tripDna';
import { attentionGovernor } from '../intelligence/attentionGovernor';
import {
  applyEmaImplicitSignal,
  applyUserWeightNudge,
  compileSaliencePolicy,
  createZeroDimensionRecord,
  type SalienceDimensionKey,
  type SaliencePolicyVector,
} from '../intelligence/salienceCompiler';
import {
  DEFAULT_WHITE_LABEL_BRANDING,
  type WhiteLabelBranding,
} from '../services/advisorPartition';
import {
  evaluateDisruptionAndSynthesizeAudibles,
  type ActiveDisruptionPlan,
  type DisruptionKind,
} from '../services/audibleEngine';
import {
  clampAgencySalienceBoost,
  DEFAULT_CURATED_PREFERRED_IDS,
} from '../services/curatedLibrary';
import { offlineVault } from '../services/offlineVault';
import { analyticsService } from '../services/analyticsService';
import { buildOnTripTimeline } from '../services/onTripEngine';
import { useConciergeStore } from './conciergeStore';
import { computeMaxGridScale, stageToNumericLod, type LodStage } from '../utils/lod';
import type {
  AxisKey,
  CalendarBusyWindow,
  CameraState,
  CanvasScope,
  ConciergeNotification,
  GuideCallout,
  LodLevel,
  LoyaltyWalletState,
  ParsedSearchIntent,
  PartnerOverlayState,
  PersistedTripRoomRecord,
  SearchMode,
  TravelItem,
  TreemapLayoutResult,
  TripConstitution,
  TripDnaState,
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
  /** Monotonic direction latch for LOD +/- buttons (-1 zoom out, +1 zoom in, 0 unconstrained) */
  stepDirection?: -1 | 0 | 1;
  startStage?: LodStage;
  targetStage?: LodStage;
  nonce: number;
}

interface OasisStoreState {
  roomId: string;
  tripDna: TripDnaState;
  canvasScope: CanvasScope;
  loyaltyWallet: LoyaltyWalletState;
  calendarBusyWindows: CalendarBusyWindow[];
  providerHubOpen: boolean;
  loyaltyModalOpen: boolean;
  analyticsModalOpen: boolean;
  items: TravelItem[];
  camera: CameraState;
  committedScale: number;
  maxGridScale: number;
  viewport: { width: number; height: number };
  lod: LodLevel;
  lodStage: LodStage;
  watchlistIds: string[];
  hoveredItemId: string | null;
  focusSource: 'click' | 'zoom' | 'mcp' | null;
  compareTrayIds: string[];
  compareItemIds: string[];
  compareOverlayOpen: boolean;
  zoomDetentProgress: number;
  zoomDetentLabel: string | null;
  zoomDetentCursor: { x: number; y: number } | null;
  saliencePolicy: SaliencePolicyVector;
  emaTendencies: Record<SalienceDimensionKey, number>;
  userWeightNudges: Record<SalienceDimensionKey, number>;
  salienceRevision: number;
  salienceChangeSource: 'user' | 'implicit';
  snoozedAlertRevision: number;
  onTripNowMinute: number;
  vectorMapMode: boolean;
  nowLockedMode: boolean;
  offlineMode: boolean;
  pendingOfflineQueueCount: number;
  activeDisruption: ActiveDisruptionPlan | null;
  audibleDrawerOpen: boolean;
  appliedAudibleId: string | null;
  onTripTimeShifts: Record<string, number>;
  advisorBackstageEnabled: boolean;
  advisorSubView: 'closing_room' | 'mission_control';
  advisorPortfolioTrips: AdvisorClientTrip[];
  agencyBranding: WhiteLabelBranding;
  curatedLibraryIds: string[];
  agencySalienceBoost: number;
  advisorWorkspaceOpen: boolean;
  advisorLedgerOpen: boolean;
  activeLocationAnchor: LocationAnchor | null;
  expandedHorizonDirections: HorizonDirection[];
  isPrefetchingHorizon: boolean;
  lastSearchHaulCount: number;
  horizonStripRevision: number;
  eliminationState: EliminationEngineState;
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
  agentExecutionMode: 'guide' | 'drive';
  guideCallouts: GuideCallout[];
  voiceListening: boolean;
  voiceTranscript: string;
  notifications: ConciergeNotification[];

  // Actions
  setCamera: (camera: CameraState) => void;
  setCommittedScale: (scale: number) => void;
  setMaxGridScale: (scale: number) => void;
  setViewport: (width: number, height: number) => void;
  setLod: (lod: LodLevel) => void;
  setLodStage: (stage: LodStage) => void;
  toggleWatchlist: (itemId: string) => void;
  setHoveredItemId: (itemId: string | null) => void;
  toggleCompareTrayItem: (itemId: string) => void;
  openCompareOverlay: (itemIds?: string[]) => void;
  closeCompareOverlay: () => void;
  swapCompareItem: (oldId: string, newId: string) => void;
  clearCompareTray: () => void;
  setZoomDetent: (
    progress: number,
    label: string | null,
    cursor?: { x: number; y: number } | null,
  ) => void;
  recompileSaliencePolicy: (overrides?: {
    privateSubmissions?: Array<{ maxPerNightUsd?: number; maxTotalBudgetUsd?: number; restWindowNote?: string }>;
    vetoedItemIds?: string[];
    participantCount?: number;
    source?: 'user' | 'implicit';
  }) => SaliencePolicyVector;
  nudgeSalienceWeight: (dimension: SalienceDimensionKey, delta: number) => SaliencePolicyVector;
  recordImplicitSignal: (dimension: SalienceDimensionKey, direction: number) => void;
  resetLearnedTendencies: () => void;
  snoozeWatcherAlert: (alertId: string, cooldownMs?: number) => void;
  setOnTripNowMinute: (minute: number) => void;
  setVectorMapMode: (open: boolean) => void;
  setNowLockedMode: (locked: boolean) => void;
  setOfflineMode: (offline: boolean) => void;
  triggerDisruption: (kind: DisruptionKind) => ActiveDisruptionPlan;
  applyAudiblePlan: (
    audibleId: 'audible_a' | 'audible_b',
    options?: { callerSource?: 'human_ui' | 'voice' | 'mcp_drive' },
  ) => { ok: boolean; status: 'applied' | 'tier3_blocked' | 'not_found'; gateId?: string };
  setAudibleDrawerOpen: (open: boolean) => void;
  clearDisruption: () => void;
  setAdvisorBackstageEnabled: (enabled: boolean) => void;
  setAdvisorSubView: (subView: 'closing_room' | 'mission_control') => void;
  simulatePortfolioIrregularOps: () => void;
  updatePortfolioTrip: (updated: AdvisorClientTrip) => void;
  resetAdvisorPortfolio: () => void;
  setAgencyBranding: (partial: Partial<WhiteLabelBranding>) => void;
  toggleCuratedLibraryItem: (itemId: string) => void;
  setAgencySalienceBoost: (boost: number) => void;
  setAdvisorWorkspaceOpen: (open: boolean) => void;
  setAdvisorLedgerOpen: (open: boolean) => void;
  runLocationBatchSearch: (query: string) => Promise<void>;
  setHorizonPrefetching: (prefetching: boolean) => void;
  commitHorizonStrip: (
    direction: HorizonDirection,
    newItems: TravelItem[],
    nextLayout: TreemapLayoutResult,
  ) => void;
  eliminateItem: (itemId: string) => void;
  applyEliminationReason: (
    recordId: string,
    reason: 'just_this_one' | 'too_pricey' | 'too_far' | 'too_crowded_wrong_vibe',
  ) => void;
  undoElimination: (recordId?: string) => void;
  dismissEliminationToast: () => void;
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
  setTripDna: (next: TripDnaState) => { ok: boolean; errors: string[] };
  setCanvasScope: (scope: CanvasScope) => void;
  upsertPartnerOverlay: (overlay: PartnerOverlayState) => void;
  removePartnerOverlay: (overlayId: string) => void;
  setLoyaltyWallet: (wallet: Partial<LoyaltyWalletState>) => void;
  addCalendarBusyWindows: (windows: CalendarBusyWindow[]) => void;
  setProviderHubOpen: (open: boolean) => void;
  setLoyaltyModalOpen: (open: boolean) => void;
  setAnalyticsModalOpen: (open: boolean) => void;
  addCustomItems: (newItems: TravelItem[]) => void;
  importConfirmedSegment: (segment: Omit<TripDockSegment, 'segmentId'>) => void;
  hydrateCanonicalState: () => Promise<void>;
  persistCanonicalState: () => void;
  pinToTrip: (segment: Omit<TripDockSegment, 'segmentId' | 'status'>) => void;
  unpinFromTrip: (segmentId: string) => void;
  confirmAllTripSegments: () => void;
  setScopedRegion: (region: string | null) => void;
  setFocusedItem: (itemId: string | null, lod?: 3 | 4 | null, source?: 'click' | 'zoom' | 'mcp') => void;
  setViewMode: (mode: ViewMode) => void;
  setLayoutResult: (result: TreemapLayoutResult) => void;
  setLayoutComputing: (computing: boolean) => void;
  nextLayoutRequestId: () => number;
  setTripDockOpen: (open: boolean) => void;
  setConstitutionOpen: (open: boolean) => void;
  setMinimapOpen: (open: boolean) => void;
  setGuideModeActive: (active: boolean) => void;
  setAgentExecutionMode: (mode: 'guide' | 'drive') => void;
  setGuideCallouts: (callouts: GuideCallout[]) => void;
  clearGuideCallouts: () => void;
  setVoiceState: (listening: boolean, transcript?: string) => void;
  importSocialItem: (url: string, label?: string) => TravelItem;
  pushNotification: (n: Omit<ConciergeNotification, 'id' | 'timestamp'>) => void;
  dismissNotification: (id: string) => void;
  /** Atomically swaps the entire isolated per-trip grid state in <16ms with zero cross-trip bleed */
  hydrateTripGridState: (snapshot: {
    roomId: string;
    items: TravelItem[];
    layout?: TreemapLayoutResult;
    camera: CameraState;
    committedScale: number;
    xAxis: AxisKey;
    yAxis: AxisKey;
    effectiveCostMode: boolean;
    searchQuery: string;
    parsedIntent: ParsedSearchIntent | null;
    searchMode: SearchMode;
    scopedRegion: string | null;
    eliminationState: EliminationEngineState;
    userWeightNudges: Record<SalienceDimensionKey, number>;
    tripConstitution: TripConstitution;
    tripDna: TripDnaState;
    tripDock: TripDockSegment[];
    focusedItemId: string | null;
    focusedLod: 3 | 4 | null;
    compareTrayIds: string[];
    compareItemIds: string[];
    compareOverlayOpen: boolean;
    viewMode?: ViewMode;
  }) => void;
}

const INITIAL_CONSTITUTION: TripConstitution = {
  goals: ['Anniversary', 'Culinary'],
  pace: 42,
};

const INITIAL_TRIP_DNA: TripDnaState = createDefaultTripDna(
  INITIAL_CONSTITUTION.goals,
  INITIAL_CONSTITUTION.pace / 100,
);

const INITIAL_LOYALTY_WALLET: LoyaltyWalletState = {
  cards: ['Chase Sapphire Reserve', 'Amex Platinum'],
  hotelStatus: 'Marriott Bonvoy Platinum',
  airlineStatus: 'United Premier Gold',
  freeNightAwards: 2,
  annualCreditsRemaining: 300,
  pointsBalance: 185000,
};

const LOCAL_STORAGE_KEY = 'oasis:canonical-room:v1';
let persistCanonicalTimer: ReturnType<typeof setTimeout> | null = null;

const INITIAL_SALIENCE_POLICY: SaliencePolicyVector = compileSaliencePolicy({
  tripDna: INITIAL_TRIP_DNA,
  constitution: INITIAL_CONSTITUTION,
  loyaltyWallet: INITIAL_LOYALTY_WALLET,
  tripDock: [],
  effectiveCostMode: false,
});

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
  saliencePolicy: INITIAL_SALIENCE_POLICY,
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

const INITIAL_CAMERA = computeInitialCamera(INITIAL_LAYOUT);
const INITIAL_VW = typeof window !== 'undefined' ? window.innerWidth : 1440;
const INITIAL_VH = typeof window !== 'undefined' ? window.innerHeight : 900;
const INITIAL_MAX_GRID_SCALE = computeMaxGridScale(
  INITIAL_VW,
  INITIAL_VH,
  {
    x: (INITIAL_VW / 2 - INITIAL_CAMERA.x) / INITIAL_CAMERA.scale,
    y: (INITIAL_VH / 2 - INITIAL_CAMERA.y) / INITIAL_CAMERA.scale,
  },
  INITIAL_LAYOUT.rectsById,
);

let glideNonceCounter = 1;

export const useOasisStore = create<OasisStoreState>((set, get) => ({
  roomId: 'room-default',
  tripDna: INITIAL_TRIP_DNA,
  canvasScope: 'open_market_plus_member',
  loyaltyWallet: INITIAL_LOYALTY_WALLET,
  calendarBusyWindows: [],
  providerHubOpen: false,
  loyaltyModalOpen: false,
  analyticsModalOpen: false,
  items: TRAVEL_CATALOG,
  camera: INITIAL_CAMERA,
  committedScale: 0.92,
  maxGridScale: INITIAL_MAX_GRID_SCALE,
  viewport: {
    width: INITIAL_VW,
    height: INITIAL_VH,
  },
  lod: 1,
  lodStage: 'LOD 1',
  watchlistIds: ['hero-alaskan-glacier-cruise', 'mvc-maui-ocean-club'],
  hoveredItemId: null,
  focusSource: null,
  compareTrayIds: [],
  compareItemIds: [],
  compareOverlayOpen: false,
  zoomDetentProgress: 0,
  zoomDetentLabel: null,
  zoomDetentCursor: null,
  saliencePolicy: INITIAL_SALIENCE_POLICY,
  emaTendencies: createZeroDimensionRecord(),
  userWeightNudges: createZeroDimensionRecord(),
  salienceRevision: 1,
  salienceChangeSource: 'user',
  snoozedAlertRevision: 0,
  onTripNowMinute: 9 * 60 + 5, // 09:05 AM (imminent 25m before 09:30 flight boarding!)
  vectorMapMode: false,
  nowLockedMode: false,
  offlineMode: false,
  pendingOfflineQueueCount: 0,
  activeDisruption: null,
  audibleDrawerOpen: false,
  appliedAudibleId: null,
  onTripTimeShifts: {},
  advisorBackstageEnabled: true,
  advisorSubView: 'closing_room',
  advisorPortfolioTrips: INITIAL_ADVISOR_PORTFOLIO,
  agencyBranding: DEFAULT_WHITE_LABEL_BRANDING,
  curatedLibraryIds: [...DEFAULT_CURATED_PREFERRED_IDS],
  agencySalienceBoost: 1.35,
  advisorWorkspaceOpen: false,
  advisorLedgerOpen: false,
  activeLocationAnchor: resolveLocationAnchor('Maui'),
  expandedHorizonDirections: [],
  isPrefetchingHorizon: false,
  lastSearchHaulCount: TRAVEL_CATALOG.length,
  horizonStripRevision: 0,
  eliminationState: {
    sessionEliminatedIds: [],
    history: [],
    activeToastId: null,
  },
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
  agentExecutionMode: 'guide',
  guideCallouts: [],
  voiceListening: false,
  voiceTranscript: '',
  notifications: [],

  setCamera: (camera) => set({ camera }),
  setCommittedScale: (committedScale) => set({ committedScale }),
  setMaxGridScale: (maxGridScale) => set({ maxGridScale }),
  setViewport: (width, height) => set({ viewport: { width, height } }),
  setLod: (lod) => set({ lod }),
  setLodStage: (lodStage) => set({ lodStage, lod: stageToNumericLod(lodStage) }),
  toggleWatchlist: (itemId) =>
    set((state) => ({
      watchlistIds: state.watchlistIds.includes(itemId)
        ? state.watchlistIds.filter((id) => id !== itemId)
        : [...state.watchlistIds, itemId],
    })),
  setHoveredItemId: (hoveredItemId) => set({ hoveredItemId }),

  toggleCompareTrayItem: (itemId) =>
    set((state) => {
      if (state.compareTrayIds.includes(itemId)) {
        const nextTray = state.compareTrayIds.filter((id) => id !== itemId);
        return {
          compareTrayIds: nextTray,
          compareItemIds: state.compareOverlayOpen ? nextTray : state.compareItemIds,
          compareOverlayOpen: state.compareOverlayOpen && nextTray.length >= 2,
        };
      }
      const nextTray =
        state.compareTrayIds.length >= 3
          ? [...state.compareTrayIds.slice(1), itemId]
          : [...state.compareTrayIds, itemId];
      return { compareTrayIds: nextTray };
    }),

  openCompareOverlay: (itemIds) =>
    set((state) => {
      const unique = Array.from(
        new Set(itemIds && itemIds.length >= 2 ? itemIds : state.compareTrayIds),
      ).slice(0, 3);
      if (unique.length < 2) return state;
      return {
        compareItemIds: unique,
        compareOverlayOpen: true,
        focusedItemId: null,
        focusedLod: null,
        focusSource: null,
        zoomDetentProgress: 0,
        zoomDetentLabel: null,
        zoomDetentCursor: null,
      };
    }),

  closeCompareOverlay: () =>
    set({
      compareOverlayOpen: false,
      zoomDetentProgress: 0,
      zoomDetentLabel: null,
      zoomDetentCursor: null,
    }),

  swapCompareItem: (oldId, newId) =>
    set((state) => {
      if (!newId || oldId === newId || state.compareItemIds.includes(newId)) return state;
      const nextCompare = state.compareItemIds.map((id) => (id === oldId ? newId : id));
      const nextTray = state.compareTrayIds.includes(oldId)
        ? state.compareTrayIds.map((id) => (id === oldId ? newId : id))
        : state.compareTrayIds;
      return {
        compareItemIds: nextCompare,
        compareTrayIds: nextTray,
      };
    }),

  clearCompareTray: () =>
    set({
      compareTrayIds: [],
      compareItemIds: [],
      compareOverlayOpen: false,
      zoomDetentProgress: 0,
      zoomDetentLabel: null,
      zoomDetentCursor: null,
    }),

  setZoomDetent: (zoomDetentProgress, zoomDetentLabel, cursor) =>
    set({
      zoomDetentProgress: Math.max(0, Math.min(1, zoomDetentProgress)),
      zoomDetentLabel,
      zoomDetentCursor: cursor === undefined ? null : cursor,
    }),

  recompileSaliencePolicy: (overrides) => {
    const st = get();
    const nextPolicy = compileSaliencePolicy({
      tripDna: st.tripDna,
      constitution: st.tripConstitution,
      parsedIntent: st.parsedIntent,
      loyaltyWallet: st.loyaltyWallet,
      tripDock: st.tripDock,
      effectiveCostMode: st.effectiveCostMode,
      privateSubmissions: overrides?.privateSubmissions,
      vetoedItemIds: overrides?.vetoedItemIds,
      participantCount: overrides?.participantCount,
      emaTendencies: st.emaTendencies,
      userWeightNudges: st.userWeightNudges,
    });
    set((s) => ({
      saliencePolicy: nextPolicy,
      salienceRevision: s.salienceRevision + 1,
      salienceChangeSource: overrides?.source ?? 'user',
    }));
    return nextPolicy;
  },

  nudgeSalienceWeight: (dimension, delta) => {
    const st = get();
    const nextNudges = applyUserWeightNudge(st.userWeightNudges, dimension, delta);
    const nextPolicy = compileSaliencePolicy({
      tripDna: st.tripDna,
      constitution: st.tripConstitution,
      parsedIntent: st.parsedIntent,
      loyaltyWallet: st.loyaltyWallet,
      tripDock: st.tripDock,
      effectiveCostMode: st.effectiveCostMode,
      emaTendencies: st.emaTendencies,
      userWeightNudges: nextNudges,
    });
    set((s) => ({
      userWeightNudges: nextNudges,
      saliencePolicy: nextPolicy,
      salienceRevision: s.salienceRevision + 1,
      salienceChangeSource: 'user',
    }));
    return nextPolicy;
  },

  recordImplicitSignal: (dimension, direction) => {
    const st = get();
    const nextEma = applyEmaImplicitSignal(st.emaTendencies, { dimension, direction });
    const nextPolicy = compileSaliencePolicy({
      tripDna: st.tripDna,
      constitution: st.tripConstitution,
      parsedIntent: st.parsedIntent,
      loyaltyWallet: st.loyaltyWallet,
      tripDock: st.tripDock,
      effectiveCostMode: st.effectiveCostMode,
      emaTendencies: nextEma,
      userWeightNudges: st.userWeightNudges,
    });
    set((s) => ({
      emaTendencies: nextEma,
      saliencePolicy: nextPolicy,
      salienceRevision: s.salienceRevision + 1,
      salienceChangeSource: 'implicit',
    }));
  },

  resetLearnedTendencies: () => {
    const st = get();
    const zeroEma = createZeroDimensionRecord();
    const zeroNudges = createZeroDimensionRecord();
    const nextPolicy = compileSaliencePolicy({
      tripDna: st.tripDna,
      constitution: st.tripConstitution,
      parsedIntent: st.parsedIntent,
      loyaltyWallet: st.loyaltyWallet,
      tripDock: st.tripDock,
      effectiveCostMode: st.effectiveCostMode,
      emaTendencies: zeroEma,
      userWeightNudges: zeroNudges,
    });
    set((s) => ({
      emaTendencies: zeroEma,
      userWeightNudges: zeroNudges,
      saliencePolicy: nextPolicy,
      salienceRevision: s.salienceRevision + 1,
      salienceChangeSource: 'user',
    }));
  },

  snoozeWatcherAlert: (alertId, cooldownMs) => {
    attentionGovernor.snoozeAlert(alertId, cooldownMs);
    set((s) => ({ snoozedAlertRevision: s.snoozedAlertRevision + 1 }));
  },

  setOnTripNowMinute: (minute) =>
    set({ onTripNowMinute: Math.max(360, Math.min(1380, Math.round(minute))) }),

  setVectorMapMode: (vectorMapMode) =>
    runViewTransition(() => set({ vectorMapMode })),

  setNowLockedMode: (nowLockedMode) => set({ nowLockedMode }),

  setOfflineMode: (offline) => {
    const st = get();
    if (offline) {
      const tl = buildOnTripTimeline({
        nowMinute: st.onTripNowMinute,
        tripDock: st.tripDock,
        catalog: st.items,
        constitution: st.tripConstitution,
        saliencePolicy: st.saliencePolicy,
      });
      offlineVault.cacheActiveTrip(st.roomId, tl.anchors);
      set({
        offlineMode: true,
        pendingOfflineQueueCount: offlineVault.getPendingMutations().length,
      });
      st.pushNotification({
        title: 'Offline Ready · Passes & Maps Cached',
        body: `Cached ${tl.anchors.length} LOD 0–2B QR passes, taxi cards & route geometry locally.`,
        channel: 'system',
      });
    } else {
      const reconciled = offlineVault.reconcileOfflineQueue(() => {});
      set({ offlineMode: false, pendingOfflineQueueCount: 0 });
      if (reconciled.reconciledCount > 0) {
        st.pushNotification({
          title: 'Reconnected · Offline CRDT Reconciled',
          body: `Merged ${reconciled.reconciledCount} queued offline edits into the room conflict-free.`,
          channel: 'system',
        });
      }
    }
  },

  triggerDisruption: (kind) => {
    const st = get();
    const tl = buildOnTripTimeline({
      nowMinute: st.onTripNowMinute,
      tripDock: st.tripDock,
      catalog: st.items,
      constitution: st.tripConstitution,
      saliencePolicy: st.saliencePolicy,
    });
    const plan = evaluateDisruptionAndSynthesizeAudibles({
      kind,
      anchors: tl.anchors,
      catalog: st.items,
      constitution: st.tripConstitution,
    });

    // Shift Trip DNA into crisis_triage so salienceCompiler tapers opportunityProbeRatio -> 0
    const nextDna: TripDnaState = {
      ...st.tripDna,
      velocityMode: 'crisis_triage',
      activeTraits: st.tripDna.activeTraits.includes('hard_anchor_crisis')
        ? st.tripDna.activeTraits
        : [...st.tripDna.activeTraits, 'hard_anchor_crisis'],
    };
    const nextPolicy = compileSaliencePolicy({
      tripDna: nextDna,
      constitution: st.tripConstitution,
      viewMode: 'on_trip',
      parsedIntent: st.parsedIntent,
      loyaltyWallet: st.loyaltyWallet,
      tripDock: st.tripDock,
      effectiveCostMode: st.effectiveCostMode,
      daysToDeparture: 0.25,
      emaTendencies: st.emaTendencies,
      userWeightNudges: st.userWeightNudges,
    });

    // Auto-stage EU261 / DOT Delay Compensation Claim draft in Concierge Comms when eligible
    if (plan.compensationClaim.eligible) {
      useConciergeStore.getState().stageOutbound({
        itemId: tl.anchors[0]?.itemId ?? 'hero-alaskan-glacier-cruise',
        channel: 'email',
        actionKind: 'eu261_claim_draft',
        recipient: 'Airline Delay Compensation Desk (EU261 / US DOT)',
        subject: plan.compensationClaim.subject,
        body: plan.compensationClaim.body,
        callerSource: 'human_ui',
      });
    }

    set({
      viewMode: 'on_trip',
      tripDna: nextDna,
      saliencePolicy: nextPolicy,
      activeDisruption: plan,
      audibleDrawerOpen: true,
      appliedAudibleId: null,
    });
    return plan;
  },

  applyAudiblePlan: (audibleId, options) => {
    const st = get();
    const plan = st.activeDisruption;
    if (!plan) return { ok: false, status: 'not_found' };
    const audible = plan.audibles.find((a) => a.id === audibleId);
    if (!audible) return { ok: false, status: 'not_found' };

    const caller = options?.callerSource ?? 'human_ui';

    // Strict Tier 3 Hard Human Gate whenever any fare delta or paid commitment applies
    if (audible.requiresTier3Gate && audible.fareDeltaUsd > 0) {
      const gateRes = useConciergeStore.getState().stageOutbound({
        itemId: audible.replacementItemId,
        channel: 'email',
        actionKind: 'payment_capture',
        recipient: `Audible Recovery Charge (+$${audible.fareDeltaUsd})`,
        subject: `Approve ${audible.label}: ${audible.headline}`,
        body: `${audible.summary} Fare delta: +$${audible.fareDeltaUsd}. Requires explicit human Tier 3 approval.`,
        callerSource: caller,
      });
      return { ok: false, status: 'tier3_blocked', gateId: gateRes.gateId };
    }

    // Zero-penalty atomic chain execution: shift timeline + stage Tier 1/2 vendor comms + notify room
    for (const act of audible.stagedVendorActions) {
      useConciergeStore.getState().stageOutbound({
        itemId: audible.replacementItemId,
        channel: act.channel,
        actionKind: act.tier === 1 ? 'hold_queue_wait' : act.channel === 'sms' ? 'vendor_sms' : 'vendor_email',
        recipient: act.recipient,
        subject: act.subject,
        body: act.body,
        callerSource: caller,
      });
    }

    const repItem = st.items.find((i) => i.id === audible.replacementItemId);
    if (repItem) {
      const tier = repItem.liveInventory.tiers[0];
      st.pinToTrip({
        itemId: repItem.id,
        title: repItem.title,
        vertical: repItem.vertical,
        location: repItem.location,
        region: repItem.region,
        imageUrl: repItem.imageUrl,
        tierName: `${tier.name} (Audible Recovery)`,
        adults: 2,
        children: 0,
        checkIn: '2027-03-14',
        checkOut: '2027-03-19',
        refundable: true,
        price: repItem.price,
        effectiveCost: repItem.effectiveCost,
      });
    }

    set({
      appliedAudibleId: audible.id,
      onTripTimeShifts: { ...st.onTripTimeShifts, ...audible.timeShiftsByAnchorId },
      audibleDrawerOpen: false,
    });
    st.pushNotification({
      title: `${audible.label} Executed Atomically`,
      body: `${audible.headline} — timeline & vendor actions synced to group room.`,
      channel: 'system',
    });
    analyticsService.record('audible_applied', {
      audibleId: audible.id,
      disruptionKind: st.activeDisruption?.kind ?? 'unknown',
      fareDeltaUsd: audible.fareDeltaUsd,
    });
    return { ok: true, status: 'applied' };
  },

  setAudibleDrawerOpen: (audibleDrawerOpen) => set({ audibleDrawerOpen }),

  clearDisruption: () => {
    const st = get();
    const nextDna: TripDnaState = { ...st.tripDna, velocityMode: 'express' };
    set({
      activeDisruption: null,
      audibleDrawerOpen: false,
      appliedAudibleId: null,
      onTripTimeShifts: {},
      tripDna: nextDna,
      saliencePolicy: compileSaliencePolicy({
        tripDna: nextDna,
        constitution: st.tripConstitution,
        viewMode: st.viewMode,
        parsedIntent: st.parsedIntent,
        loyaltyWallet: st.loyaltyWallet,
        tripDock: st.tripDock,
        effectiveCostMode: st.effectiveCostMode,
        emaTendencies: st.emaTendencies,
        userWeightNudges: st.userWeightNudges,
      }),
    });
  },

  setAdvisorBackstageEnabled: (advisorBackstageEnabled) => set({ advisorBackstageEnabled }),

  setAdvisorSubView: (advisorSubView) => set({ advisorSubView }),

  simulatePortfolioIrregularOps: () => {
    set((s) => ({
      advisorPortfolioTrips: applyPortfolioIrregularOpsWave(s.advisorPortfolioTrips),
    }));
    get().pushNotification({
      title: 'Duty of Care: Irregular Ops Wave',
      body: '3 active client trips spiked to Critical urgency with pre-solved Supervised Autopilot audibles.',
      channel: 'system',
    });
  },

  updatePortfolioTrip: (updated) =>
    set((s) => ({
      advisorPortfolioTrips: s.advisorPortfolioTrips.map((t) =>
        t.tripId === updated.tripId ? updated : t,
      ),
    })),

  resetAdvisorPortfolio: () => set({ advisorPortfolioTrips: INITIAL_ADVISOR_PORTFOLIO }),

  setAgencyBranding: (partial) =>
    set((s) => ({ agencyBranding: { ...s.agencyBranding, ...partial } })),

  toggleCuratedLibraryItem: (itemId) =>
    set((s) => ({
      curatedLibraryIds: s.curatedLibraryIds.includes(itemId)
        ? s.curatedLibraryIds.filter((id) => id !== itemId)
        : [...s.curatedLibraryIds, itemId],
    })),

  setAgencySalienceBoost: (boost) =>
    set({ agencySalienceBoost: clampAgencySalienceBoost(boost) }),

  setAdvisorWorkspaceOpen: (advisorWorkspaceOpen) => set({ advisorWorkspaceOpen }),

  setAdvisorLedgerOpen: (advisorLedgerOpen) => set({ advisorLedgerOpen }),

  runLocationBatchSearch: async (query) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const result = await executeLocationFirstBatchSearch({
      query: trimmed,
      cachedCatalog: get().items,
      targetTotal: 294,
    });
    set({
      activeLocationAnchor: result.anchor,
      expandedHorizonDirections: [],
      isPrefetchingHorizon: false,
      lastSearchHaulCount: result.totalItems,
      items: result.wave2Items,
    });
    get().pushNotification({
      title: `${result.totalItems} Options Loaded · 3×3 Halo Ready`,
      body: `${result.anchor.cityName} (${result.centerChunkCount} center + ${result.haloRingCount} halo · Wave 1 ${result.wave1Ms}ms / Wave 2 ${result.wave2Ms}ms)`,
      channel: 'system',
    });
  },

  setHorizonPrefetching: (isPrefetchingHorizon) => set({ isPrefetchingHorizon }),

  commitHorizonStrip: (direction, newItems, nextLayout) =>
    set((s) => ({
      items: [...s.items, ...newItems],
      layout: nextLayout,
      expandedHorizonDirections: s.expandedHorizonDirections.includes(direction)
        ? s.expandedHorizonDirections
        : [...s.expandedHorizonDirections, direction],
      isPrefetchingHorizon: false,
      lastSearchHaulCount: s.items.length + newItems.length,
      horizonStripRevision: s.horizonStripRevision + 1,
    })),

  eliminateItem: (itemId) => {
    const st = get();
    const item = st.items.find((i) => i.id === itemId);
    if (!item) return;
    const res = dismissOptionBare({
      state: st.eliminationState,
      item,
      catalog: st.items,
      userWeightNudges: st.userWeightNudges,
      emaTendencies: st.emaTendencies,
    });
    const nextPolicy = res.record.learned
      ? compileSaliencePolicy({
          tripDna: st.tripDna,
          constitution: st.tripConstitution,
          viewMode: st.viewMode,
          parsedIntent: st.parsedIntent,
          loyaltyWallet: st.loyaltyWallet,
          tripDock: st.tripDock,
          effectiveCostMode: st.effectiveCostMode,
          emaTendencies: res.nextEma,
          userWeightNudges: res.nextUserNudges,
        })
      : st.saliencePolicy;

    set({
      eliminationState: res.nextState,
      userWeightNudges: res.nextUserNudges,
      emaTendencies: res.nextEma,
      saliencePolicy: nextPolicy,
      compareTrayIds: st.compareTrayIds.filter((id) => id !== itemId),
      focusedItemId: st.focusedItemId === itemId ? null : st.focusedItemId,
    });
    analyticsService.record('card_eliminated', {
      itemId,
      learned: res.record.learned,
      reason: res.record.reason,
      autoClusterDetected: res.record.autoClusterDetected,
    });
  },

  applyEliminationReason: (recordId, reason) => {
    const st = get();
    const res = teachEliminationReason({
      state: st.eliminationState,
      recordId,
      reason,
      userWeightNudges: st.userWeightNudges,
      emaTendencies: st.emaTendencies,
    });
    const nextPolicy = res.updatedRecord?.learned
      ? compileSaliencePolicy({
          tripDna: st.tripDna,
          constitution: st.tripConstitution,
          viewMode: st.viewMode,
          parsedIntent: st.parsedIntent,
          loyaltyWallet: st.loyaltyWallet,
          tripDock: st.tripDock,
          effectiveCostMode: st.effectiveCostMode,
          emaTendencies: res.nextEma,
          userWeightNudges: res.nextUserNudges,
        })
      : st.saliencePolicy;

    set({
      eliminationState: res.nextState,
      userWeightNudges: res.nextUserNudges,
      emaTendencies: res.nextEma,
      saliencePolicy: nextPolicy,
      salienceChangeSource: 'user',
    });
    if (res.updatedRecord) {
      analyticsService.record('card_eliminated', {
        itemId: res.updatedRecord.itemId,
        learned: res.updatedRecord.learned,
        reason: res.updatedRecord.reason,
        autoClusterDetected: res.updatedRecord.autoClusterDetected,
      });
    }
  },

  undoElimination: (recordId) => {
    const st = get();
    const res = undoEliminationRecord({
      state: st.eliminationState,
      recordId,
      userWeightNudges: st.userWeightNudges,
      emaTendencies: st.emaTendencies,
    });
    if (!res.restoredRecord) {
      set({ eliminationState: res.nextState });
      return;
    }
    const nextPolicy = res.restoredRecord.learned
      ? compileSaliencePolicy({
          tripDna: st.tripDna,
          constitution: st.tripConstitution,
          viewMode: st.viewMode,
          parsedIntent: st.parsedIntent,
          loyaltyWallet: st.loyaltyWallet,
          tripDock: st.tripDock,
          effectiveCostMode: st.effectiveCostMode,
          emaTendencies: res.nextEma,
          userWeightNudges: res.nextUserNudges,
        })
      : st.saliencePolicy;

    set({
      eliminationState: res.nextState,
      userWeightNudges: res.nextUserNudges,
      emaTendencies: res.nextEma,
      saliencePolicy: nextPolicy,
      salienceChangeSource: 'user',
    });
  },

  dismissEliminationToast: () =>
    set((s) => ({
      eliminationState: { ...s.eliminationState, activeToastId: null },
    })),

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

  toggleTripGoal: (goal) => {
    set((state) => {
      const exists = state.tripConstitution.goals.includes(goal);
      const nextGoals: TripGoal[] = exists
        ? state.tripConstitution.goals.filter((g) => g !== goal)
        : [...state.tripConstitution.goals, goal].slice(-3);
      return {
        tripConstitution: {
          ...state.tripConstitution,
          goals: nextGoals,
        },
        tripDna: {
          ...state.tripDna,
          tripConstitution: {
            ...state.tripDna.tripConstitution,
            goals: nextGoals,
          },
        },
      };
    });
    get().persistCanonicalState();
  },

  setTripPace: (pace) => {
    const clamped = Math.max(0, Math.min(100, pace));
    set((state) => ({
      tripConstitution: {
        ...state.tripConstitution,
        pace: clamped,
      },
      tripDna: {
        ...state.tripDna,
        tripConstitution: {
          ...state.tripDna.tripConstitution,
          pace: Number((clamped / 100).toFixed(2)),
        },
      },
    }));
    get().persistCanonicalState();
  },

  setTripConstitution: (goals, pace) => {
    const clamped = Math.max(0, Math.min(100, pace));
    const sliced = goals.slice(0, 3);
    set((state) => ({
      tripConstitution: {
        goals: sliced,
        pace: clamped,
      },
      tripDna: {
        ...state.tripDna,
        tripConstitution: {
          goals: sliced,
          pace: Number((clamped / 100).toFixed(2)),
        },
      },
    }));
    get().persistCanonicalState();
  },

  setTripDna: (next) => {
    const check = validateTripDna(next);
    if (!check.valid) {
      return { ok: false, errors: check.errors };
    }
    const overlayScope = next.partnerOverlays?.[0]?.canvasScope ?? get().canvasScope;
    set((state) => ({
      tripDna: next,
      canvasScope: overlayScope,
      tripConstitution: {
        goals: next.tripConstitution.goals.slice(0, 3) as TripGoal[],
        pace: Math.round(next.tripConstitution.pace * 100),
      },
      effectiveCostMode:
        next.activeTraits.includes('points_loyalty') ||
        next.activeTraits.includes('vacation_ownership')
          ? state.effectiveCostMode
          : state.effectiveCostMode,
    }));
    get().persistCanonicalState();
    return { ok: true, errors: [] };
  },

  setCanvasScope: (canvasScope) => {
    set((state) => ({
      canvasScope,
      tripDna: {
        ...state.tripDna,
        partnerOverlays: (state.tripDna.partnerOverlays ?? []).map((ov) => ({
          ...ov,
          canvasScope,
        })),
      },
    }));
    get().persistCanonicalState();
  },

  upsertPartnerOverlay: (overlay) => {
    set((state) => {
      const existing = state.tripDna.partnerOverlays ?? [];
      const idx = existing.findIndex((o) => o.overlayId === overlay.overlayId);
      const nextOverlays =
        idx >= 0
          ? existing.map((o, i) => (i === idx ? overlay : o))
          : [...existing, overlay];
      const nextTraits = state.tripDna.activeTraits.includes('vacation_ownership')
        ? state.tripDna.activeTraits
        : ([...state.tripDna.activeTraits, 'vacation_ownership'] as TripDnaState['activeTraits']);
      return {
        canvasScope: overlay.canvasScope,
        tripDna: {
          ...state.tripDna,
          activeTraits: nextTraits,
          partnerOverlays: nextOverlays,
        },
      };
    });
    get().persistCanonicalState();
  },

  removePartnerOverlay: (overlayId) => {
    set((state) => ({
      canvasScope: 'open_market_plus_member',
      tripDna: {
        ...state.tripDna,
        partnerOverlays: (state.tripDna.partnerOverlays ?? []).filter(
          (o) => o.overlayId !== overlayId,
        ),
      },
    }));
    get().persistCanonicalState();
  },

  setLoyaltyWallet: (partial) => {
    set((state) => ({
      loyaltyWallet: { ...state.loyaltyWallet, ...partial },
    }));
    get().persistCanonicalState();
  },

  addCalendarBusyWindows: (windows) =>
    set((state) => ({
      calendarBusyWindows: [...state.calendarBusyWindows, ...windows],
    })),

  setProviderHubOpen: (providerHubOpen) => set({ providerHubOpen }),
  setLoyaltyModalOpen: (loyaltyModalOpen) => set({ loyaltyModalOpen }),
  setAnalyticsModalOpen: (analyticsModalOpen) => set({ analyticsModalOpen }),

  addCustomItems: (newItems) => {
    if (newItems.length === 0) return;
    set((state) => ({
      items: [...newItems, ...state.items],
    }));
  },

  importConfirmedSegment: (segment) => {
    set((state) => ({
      tripDock: [
        ...state.tripDock,
        {
          ...segment,
          segmentId: `pnr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        },
      ],
      tripDockOpen: true,
    }));
    get().persistCanonicalState();
  },

  hydrateCanonicalState: async () => {
    const roomId = get().roomId;
    try {
      if (typeof window !== 'undefined' && window.oasisDesktop?.db) {
        const [room, segments, profile] = await Promise.all([
          window.oasisDesktop.db.getRoom(roomId),
          window.oasisDesktop.db.listSegments(roomId),
          window.oasisDesktop.db.getProfile('local-traveler'),
        ]);
        if (room) {
          set({
            viewMode: room.mode,
            xAxis: room.axisConfig.xAxis,
            yAxis: room.axisConfig.yAxis,
            effectiveCostMode: room.axisConfig.effectiveCostMode,
            searchQuery: room.sharedFilters.searchQuery,
            searchMode: room.sharedFilters.searchMode,
            scopedRegion: room.sharedFilters.scopedRegion,
            tripDna: room.tripDna,
            canvasScope: room.tripDna.partnerOverlays?.[0]?.canvasScope ?? 'open_market_plus_member',
            tripConstitution: {
              goals: room.tripDna.tripConstitution.goals.slice(0, 3) as TripGoal[],
              pace: Math.round(room.tripDna.tripConstitution.pace * 100),
            },
          });
        }
        if (segments.length > 0) {
          set({
            tripDock: segments.map((s) => ({
              segmentId: s.segmentId,
              itemId: s.itemId,
              title: s.pricing.title,
              vertical: s.type,
              location: s.pricing.location,
              region: s.pricing.region,
              imageUrl: s.pricing.imageUrl,
              tierName: s.pricing.tierName,
              adults: s.pricing.adults,
              children: s.pricing.children,
              checkIn: s.pricing.checkIn,
              checkOut: s.pricing.checkOut,
              refundable: s.pricing.refundable,
              price: s.pricing.price,
              effectiveCost: s.pricing.effectiveCost,
              status: s.status === 'disrupted' ? 'confirmed' : s.status,
              pnr: s.pnr,
            })),
          });
        }
        if (profile?.loyaltyProfiles) {
          set({ loyaltyWallet: profile.loyaltyProfiles });
        }
        return;
      }

      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as {
          room?: PersistedTripRoomRecord;
          tripDock?: TripDockSegment[];
          loyaltyWallet?: LoyaltyWalletState;
        };
        if (parsed.room && validateTripDna(parsed.room.tripDna).valid) {
          set({
            viewMode: parsed.room.mode,
            xAxis: parsed.room.axisConfig.xAxis,
            yAxis: parsed.room.axisConfig.yAxis,
            effectiveCostMode: parsed.room.axisConfig.effectiveCostMode,
            scopedRegion: parsed.room.sharedFilters.scopedRegion,
            tripDna: parsed.room.tripDna,
            canvasScope:
              parsed.room.tripDna.partnerOverlays?.[0]?.canvasScope ?? 'open_market_plus_member',
            tripConstitution: {
              goals: parsed.room.tripDna.tripConstitution.goals.slice(0, 3) as TripGoal[],
              pace: Math.round(parsed.room.tripDna.tripConstitution.pace * 100),
            },
          });
        }
        if (Array.isArray(parsed.tripDock)) {
          set({ tripDock: parsed.tripDock });
        }
        if (parsed.loyaltyWallet) {
          set({ loyaltyWallet: parsed.loyaltyWallet });
        }
      }
    } catch {
      // Non-fatal fallback to initial defaults
    }
  },

  persistCanonicalState: () => {
    if (typeof window === 'undefined') return;
    // Debounce high-frequency mutations (sliders, bulk edits) to protect 60fps Lane 1 & SQLite WAL
    if (persistCanonicalTimer) clearTimeout(persistCanonicalTimer);
    persistCanonicalTimer = setTimeout(() => {
      persistCanonicalTimer = null;
      const st = get();
      const roomRecord: PersistedTripRoomRecord = {
        id: st.roomId,
        title: 'Oasis Active Trip Room',
        mode: st.viewMode,
        axisConfig: {
          xAxis: st.xAxis,
          yAxis: st.yAxis,
          effectiveCostMode: st.effectiveCostMode,
        },
        sharedFilters: {
          searchQuery: st.searchQuery,
          searchMode: st.searchMode,
          scopedRegion: st.scopedRegion,
        },
        tripDna: st.tripDna,
        updatedAt: Date.now(),
      };

      if (window.oasisDesktop?.db) {
        void window.oasisDesktop.db.upsertRoom(roomRecord);
        void window.oasisDesktop.db.upsertProfile({
          userId: 'local-traveler',
          role: st.viewMode === 'advisor_pro' ? 'advisor' : 'organizer',
          hardConstraints: {},
          softPreferences: { pace: st.tripConstitution.pace },
          loyaltyProfiles: st.loyaltyWallet,
          updatedAt: Date.now(),
        });
        return;
      }

      if (window.localStorage) {
        try {
          window.localStorage.setItem(
            LOCAL_STORAGE_KEY,
            JSON.stringify({
              room: roomRecord,
              tripDock: st.tripDock,
              loyaltyWallet: st.loyaltyWallet,
            }),
          );
        } catch {
          // Ignore quota errors in private browsing
        }
      }
    }, 250);
  },

  pinToTrip: (segment) => {
    const roomId = get().roomId;
    let createdOrUpdatedId = '';
    set((state) => {
      const exists = state.tripDock.find((s) => s.itemId === segment.itemId);
      if (exists) {
        createdOrUpdatedId = exists.segmentId;
        return {
          tripDock: state.tripDock.map((s) =>
            s.itemId === segment.itemId ? { ...s, ...segment } : s,
          ),
          tripDockOpen: true,
        };
      }
      createdOrUpdatedId = `seg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const next: TripDockSegment = {
        ...segment,
        segmentId: createdOrUpdatedId,
        status: 'pinned',
      };
      return {
        tripDock: [...state.tripDock, next],
        tripDockOpen: true,
      };
    });
    const seg = get().tripDock.find((s) => s.segmentId === createdOrUpdatedId);
    if (seg && typeof window !== 'undefined' && window.oasisDesktop?.db) {
      void window.oasisDesktop.db.upsertSegment({
        segmentId: seg.segmentId,
        roomId,
        itemId: seg.itemId,
        type: seg.vertical,
        status: seg.status,
        pnr: seg.pnr,
        pricing: {
          price: seg.price,
          effectiveCost: seg.effectiveCost,
          tierName: seg.tierName,
          adults: seg.adults,
          children: seg.children,
          checkIn: seg.checkIn,
          checkOut: seg.checkOut,
          refundable: seg.refundable,
          title: seg.title,
          location: seg.location,
          region: seg.region,
          imageUrl: seg.imageUrl,
        },
        commsLog: [],
        updatedAt: Date.now(),
      });
    }
    get().persistCanonicalState();
  },

  unpinFromTrip: (segmentId) => {
    set((state) => ({
      tripDock: state.tripDock.filter((s) => s.segmentId !== segmentId),
    }));
    if (typeof window !== 'undefined' && window.oasisDesktop?.db) {
      void window.oasisDesktop.db.deleteSegment(segmentId);
    }
    get().persistCanonicalState();
  },

  confirmAllTripSegments: () => {
    set((state) => ({
      tripDock: state.tripDock.map((s, idx) => ({
        ...s,
        status: 'confirmed',
        pnr: s.pnr ?? `OAS${String(4910 + idx * 37)}X`,
      })),
    }));
    get().persistCanonicalState();
  },

  setScopedRegion: (scopedRegion) => set({ scopedRegion }),

  setFocusedItem: (focusedItemId, lod, source) =>
    set((state) => ({
      focusedItemId,
      focusedLod: focusedItemId ? (lod ?? 3) : null,
      focusSource: focusedItemId ? (source ?? 'click') : null,
      compareOverlayOpen: focusedItemId ? false : state.compareOverlayOpen,
      zoomDetentProgress: 0,
      zoomDetentLabel: null,
      zoomDetentCursor: null,
    })),

  setViewMode: (viewMode) =>
    runViewTransition(() =>
      set((s) => ({
        viewMode,
        vectorMapMode: viewMode === 'on_trip' ? s.vectorMapMode : false,
        saliencePolicy: compileSaliencePolicy({
          tripDna: s.tripDna,
          constitution: s.tripConstitution,
          viewMode,
          parsedIntent: s.parsedIntent,
          loyaltyWallet: s.loyaltyWallet,
          tripDock: s.tripDock,
          effectiveCostMode: s.effectiveCostMode,
          emaTendencies: s.emaTendencies,
          userWeightNudges: s.userWeightNudges,
        }),
      })),
    ),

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
  setAgentExecutionMode: (agentExecutionMode) => set({ agentExecutionMode }),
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
      ].slice(0, 2),
    })),

  dismissNotification: (id) =>
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    })),

  hydrateTripGridState: (snap) =>
    set((state) => {
      const eliminatedSet = new Set(snap.eliminationState.sessionEliminatedIds);
      const nextLayout =
        snap.layout ??
        buildSpatialTreemapLayout({
          requestId: state.layoutRequestId + 1,
          items: snap.items.filter((it) => !eliminatedSet.has(it.id)),
          xAxis: snap.xAxis,
          yAxis: snap.yAxis,
          effectiveCostMode: snap.effectiveCostMode,
          searchMode: snap.searchMode,
          parsedIntent: snap.parsedIntent,
          constitution: snap.tripConstitution,
          scopedRegion: snap.scopedRegion,
          canvasScope: state.canvasScope,
          saliencePolicy: state.saliencePolicy,
        });

      const nextPolicy = compileSaliencePolicy({
        tripDna: snap.tripDna,
        constitution: snap.tripConstitution,
        loyaltyWallet: state.loyaltyWallet,
        tripDock: snap.tripDock,
        emaTendencies: state.emaTendencies,
        userWeightNudges: snap.userWeightNudges,
      });

      const nextMaxGrid = computeMaxGridScale(
        state.viewport.width,
        state.viewport.height,
        {
          x: (state.viewport.width / 2 - snap.camera.x) / Math.max(0.01, snap.camera.scale),
          y: (state.viewport.height / 2 - snap.camera.y) / Math.max(0.01, snap.camera.scale),
        },
        nextLayout.rectsById,
      );

      return {
        roomId: snap.roomId,
        items: snap.items,
        layout: nextLayout,
        layoutRequestId: nextLayout.requestId,
        camera: { ...snap.camera },
        committedScale: snap.committedScale,
        maxGridScale: nextMaxGrid,
        xAxis: snap.xAxis,
        yAxis: snap.yAxis,
        effectiveCostMode: snap.effectiveCostMode,
        searchQuery: snap.searchQuery,
        parsedIntent: snap.parsedIntent,
        searchMode: snap.searchMode,
        scopedRegion: snap.scopedRegion,
        eliminationState: {
          sessionEliminatedIds: [...snap.eliminationState.sessionEliminatedIds],
          history: [...(snap.eliminationState.history ?? [])],
          activeToastId: null,
        },
        userWeightNudges: { ...snap.userWeightNudges },
        tripConstitution: {
          goals: [...snap.tripConstitution.goals],
          pace: snap.tripConstitution.pace,
        },
        tripDna: {
          ...snap.tripDna,
          activeTraits: [...snap.tripDna.activeTraits],
          partnerOverlays: [...(snap.tripDna.partnerOverlays ?? [])],
        },
        tripDock: [...snap.tripDock],
        focusedItemId: snap.focusedItemId,
        focusedLod: snap.focusedLod,
        compareTrayIds: [...snap.compareTrayIds],
        compareItemIds: [...snap.compareItemIds],
        compareOverlayOpen: snap.compareOverlayOpen,
        viewMode: snap.viewMode ?? state.viewMode,
        saliencePolicy: nextPolicy,
        salienceRevision: state.salienceRevision + 1,
        pendingGlide: null,
        lastSearchHaulCount: snap.items.length,
      };
    }),
}));

export { parse4DSearchIntent };
