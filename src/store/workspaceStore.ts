import { create } from 'zustand';
import { TRAVEL_CATALOG } from '../data/catalog';
import { buildSpatialTreemapLayout } from '../core/treemapLayout';
import { createDefaultTripDna } from '../core/tripDna';
import { DEMO_USER_ACCOUNTS, getArchetypeProfile } from '../intelligence/archetypeRegistry';
import type { EliminationEngineState } from '../intelligence/eliminationEngine';
import {
  createZeroDimensionRecord,
  type SalienceDimensionKey,
} from '../intelligence/salienceCompiler';
import type { UserAccount, UserArchetypeId } from '../types/archetypes';
import type {
  AxisKey,
  CameraState,
  ParsedSearchIntent,
  SearchMode,
  TravelItem,
  TreemapLayoutResult,
  TripConstitution,
  TripDnaState,
  TripDockSegment,
  ViewMode,
} from '../types/oasis';
import { useOasisStore } from './oasisStore';

/**
 * Completely isolated per-trip 4D spatial grid workspace.
 * Keyed strictly by `tripId` so switching between trips or users produces
 * ZERO cross-trip state bleed across camera, axes, catalog haul, eliminations,
 * salience nudges, Trip Dock segments, overlays, or Yjs room namespaces.
 */
export interface TripGridWorkspace {
  tripId: string;
  userId: string;
  roomId: string; // isolated Yjs room: `oasis-trip-${tripId}`
  title: string;
  destination: string;
  dates: string;
  createdAt: number;
  updatedAt: number;

  catalogItems: TravelItem[];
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
  viewMode: ViewMode;
}

export interface DeletedTripUndoRecord {
  workspace: TripGridWorkspace;
  deletedAt: number;
}

const WORKSPACE_STORAGE_KEY = 'oasis:multi-trip-workspaces:v1';
const MAX_LRU_LAYOUT_CACHE = 3;

function cloneWorkspace(ws: TripGridWorkspace): TripGridWorkspace {
  return {
    ...ws,
    catalogItems: [...ws.catalogItems],
    camera: { ...ws.camera },
    eliminationState: {
      sessionEliminatedIds: [...ws.eliminationState.sessionEliminatedIds],
      history: [...(ws.eliminationState.history ?? [])],
      activeToastId: null,
    },
    userWeightNudges: { ...ws.userWeightNudges },
    tripConstitution: {
      goals: [...ws.tripConstitution.goals],
      pace: ws.tripConstitution.pace,
    },
    tripDna: {
      ...ws.tripDna,
      activeTraits: [...ws.tripDna.activeTraits],
      partnerOverlays: [...(ws.tripDna.partnerOverlays ?? [])],
    },
    tripDock: [...ws.tripDock],
    compareTrayIds: [...ws.compareTrayIds],
    compareItemIds: [...ws.compareItemIds],
  };
}

function buildStarterTripsForUser(user: UserAccount): TripGridWorkspace[] {
  const now = Date.now();
  const profile = getArchetypeProfile(user.archetype);

  const mauiTripId = `trip-${user.id}-maui`;
  const mauiDna = createDefaultTripDna(['Anniversary', 'Culinary'], 0.42);
  if (user.loyaltyAndOverlays.aboundTier) {
    mauiDna.activeTraits = Array.from(new Set([...mauiDna.activeTraits, 'vacation_ownership']));
    mauiDna.partnerOverlays = [
      {
        overlayId: 'partner:mvc_abound',
        memberTier: user.loyaltyAndOverlays.aboundTier,
        canvasScope: 'open_market_plus_member',
        pointBuckets: {
          holdingAccount: 1100,
          bankedExpiring: 2400,
          currentUseYear: 7500,
          borrowableNextYear: 4000,
          enrolledWeeksAvailable: 1,
          hotelLoyaltyPoints: user.loyaltyAndOverlays.pointsBalance || 185000,
        },
        useYearEnd: '2026-12-31',
      },
    ];
  }

  const mauiWs: TripGridWorkspace = {
    tripId: mauiTripId,
    userId: user.id,
    roomId: `oasis-trip-${mauiTripId}`,
    title: 'Maui Villa & Island Hop',
    destination: 'Maui, Hawaii',
    dates: 'Mar 14 – Mar 21, 2027',
    createdAt: now - 7200_000,
    updatedAt: now - 1000,
    catalogItems: [...TRAVEL_CATALOG],
    camera: { x: -420, y: -240, scale: 0.92 },
    committedScale: 0.92,
    xAxis: profile.defaultXAxis,
    yAxis: profile.defaultYAxis,
    effectiveCostMode: profile.defaultEffectiveCostMode,
    searchQuery: '',
    parsedIntent: null,
    searchMode: 'reflow',
    scopedRegion: null,
    eliminationState: { sessionEliminatedIds: [], history: [], activeToastId: null },
    userWeightNudges: createZeroDimensionRecord(),
    tripConstitution: { goals: ['Anniversary', 'Culinary'], pace: 42 },
    tripDna: mauiDna,
    tripDock: [],
    focusedItemId: null,
    focusedLod: null,
    compareTrayIds: [],
    compareItemIds: [],
    compareOverlayOpen: false,
    viewMode: profile.defaultViewMode,
  };

  const tokyoTripId = `trip-${user.id}-tokyo`;
  const tokyoDna = createDefaultTripDna(['Client Hosting', 'Culinary'], 0.72);
  tokyoDna.activeTraits = ['bleisure_corporate', 'points_loyalty'];
  tokyoDna.velocityMode = 'express';

  const tokyoItems = TRAVEL_CATALOG.filter(
    (item) =>
      item.region.toLowerCase().includes('japan') ||
      item.region.toLowerCase().includes('asia') ||
      item.vertical === 'hotel' ||
      item.vertical === 'experience',
  );

  const tokyoWs: TripGridWorkspace = {
    tripId: tokyoTripId,
    userId: user.id,
    roomId: `oasis-trip-${tokyoTripId}`,
    title: 'Tokyo Bleisure Sprint',
    destination: 'Tokyo & Kyoto, Japan',
    dates: 'Oct 12 – Oct 18, 2027',
    createdAt: now - 3600_000,
    updatedAt: now - 2000,
    catalogItems: tokyoItems.length >= 12 ? [...tokyoItems] : [...TRAVEL_CATALOG],
    camera: { x: -340, y: -180, scale: 0.96 },
    committedScale: 0.96,
    xAxis: 'effectiveCost',
    yAxis: 'durationHours',
    effectiveCostMode: true,
    searchQuery: 'Tokyo bleisure nonstop',
    parsedIntent: null,
    searchMode: 'reflow',
    scopedRegion: null,
    eliminationState: { sessionEliminatedIds: [], history: [], activeToastId: null },
    userWeightNudges: createZeroDimensionRecord(),
    tripConstitution: { goals: ['Client Hosting', 'Culinary'], pace: 72 },
    tripDna: tokyoDna,
    tripDock: [],
    focusedItemId: null,
    focusedLod: null,
    compareTrayIds: [],
    compareItemIds: [],
    compareOverlayOpen: false,
    viewMode: 'planning',
  };

  return [mauiWs, tokyoWs];
}

function buildInitialWorkspaceMap(): Record<string, TripGridWorkspace> {
  const map: Record<string, TripGridWorkspace> = {};
  for (const user of DEMO_USER_ACCOUNTS) {
    for (const ws of buildStarterTripsForUser(user)) {
      map[ws.tripId] = ws;
    }
  }
  return map;
}

function persistWorkspaceRecord(ws: TripGridWorkspace): void {
  const desktop = typeof window !== 'undefined' ? window.oasisDesktop : undefined;
  if (desktop?.db?.upsertWorkspace) {
    void desktop.db
      .upsertWorkspace({
        tripId: ws.tripId,
        userId: ws.userId,
        title: ws.title,
        destination: ws.destination,
        dates: ws.dates,
        roomId: ws.roomId,
        snapshot: {
          camera: ws.camera,
          committedScale: ws.committedScale,
          xAxis: ws.xAxis,
          yAxis: ws.yAxis,
          effectiveCostMode: ws.effectiveCostMode,
          searchQuery: ws.searchQuery,
          searchMode: ws.searchMode,
          scopedRegion: ws.scopedRegion,
          sessionEliminatedIds: ws.eliminationState.sessionEliminatedIds,
          userWeightNudges: ws.userWeightNudges,
          tripConstitution: ws.tripConstitution,
          tripDna: ws.tripDna,
          tripDock: ws.tripDock,
          viewMode: ws.viewMode,
        },
        updatedAt: ws.updatedAt,
      })
      .catch(() => {});
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY) || '{}') as Record<
        string,
        unknown
      >;
      existing[ws.tripId] = {
        tripId: ws.tripId,
        userId: ws.userId,
        title: ws.title,
        destination: ws.destination,
        dates: ws.dates,
        roomId: ws.roomId,
        updatedAt: ws.updatedAt,
      };
      localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(existing));
    }
  } catch {
    // Ignore storage quota or SSR errors
  }
}

function captureCurrentOasisIntoWorkspace(base: TripGridWorkspace): TripGridWorkspace {
  const st = useOasisStore.getState();
  return {
    ...base,
    updatedAt: Date.now(),
    catalogItems: [...st.items],
    camera: { ...st.camera },
    committedScale: st.committedScale,
    xAxis: st.xAxis,
    yAxis: st.yAxis,
    effectiveCostMode: st.effectiveCostMode,
    searchQuery: st.searchQuery,
    parsedIntent: st.parsedIntent,
    searchMode: st.searchMode,
    scopedRegion: st.scopedRegion,
    eliminationState: {
      sessionEliminatedIds: [...st.eliminationState.sessionEliminatedIds],
      history: [...(st.eliminationState.history ?? [])],
      activeToastId: null,
    },
    userWeightNudges: { ...st.userWeightNudges },
    tripConstitution: {
      goals: [...st.tripConstitution.goals],
      pace: st.tripConstitution.pace,
    },
    tripDna: {
      ...st.tripDna,
      activeTraits: [...st.tripDna.activeTraits],
      partnerOverlays: [...(st.tripDna.partnerOverlays ?? [])],
    },
    tripDock: [...st.tripDock],
    focusedItemId: st.focusedItemId,
    focusedLod: st.focusedLod,
    compareTrayIds: [...st.compareTrayIds],
    compareItemIds: [...st.compareItemIds],
    compareOverlayOpen: st.compareOverlayOpen,
    viewMode: st.viewMode,
  };
}

// In-memory 3-Trip LRU Layout Cache for <16ms instant trip switching
const lruLayoutCache = new Map<string, TreemapLayoutResult>();

export function putLruTripLayout(tripId: string, layout: TreemapLayoutResult): void {
  if (lruLayoutCache.has(tripId)) {
    lruLayoutCache.delete(tripId);
  }
  lruLayoutCache.set(tripId, layout);
  while (lruLayoutCache.size > MAX_LRU_LAYOUT_CACHE) {
    const oldestKey = lruLayoutCache.keys().next().value;
    if (oldestKey) lruLayoutCache.delete(oldestKey);
    else break;
  }
}

export function getLruTripLayout(tripId: string): TreemapLayoutResult | undefined {
  const hit = lruLayoutCache.get(tripId);
  if (hit) {
    // Refresh LRU recency
    lruLayoutCache.delete(tripId);
    lruLayoutCache.set(tripId, hit);
  }
  return hit;
}

export function getLruCachedTripIds(): string[] {
  return Array.from(lruLayoutCache.keys());
}

export function clearLruLayoutCache(): void {
  lruLayoutCache.clear();
}

interface WorkspaceStoreState {
  users: UserAccount[];
  activeUserId: string;
  activeArchetype: UserArchetypeId;
  activeTripId: string;
  workspacesByTripId: Record<string, TripGridWorkspace>;
  deletedTripUndo: DeletedTripUndoRecord | null;
  archetypeConsoleOpen: boolean;

  // Derived helpers
  getActiveUser: () => UserAccount;
  getTripsForActiveUser: () => TripGridWorkspace[];
  getActiveTrip: () => TripGridWorkspace;

  // Multi-user & Archetype actions
  switchUser: (userId: string) => void;
  setActiveArchetype: (archetype: UserArchetypeId) => void;
  setArchetypeConsoleOpen: (open: boolean) => void;

  // Multi-Trip CRUD actions
  createTrip: (input?: {
    title?: string;
    destination?: string;
    dates?: string;
  }) => TripGridWorkspace;
  switchTrip: (tripId: string) => { switched: boolean; cacheHit: boolean; elapsedMs: number };
  updateTripMeta: (
    tripId: string,
    patch: Partial<Pick<TripGridWorkspace, 'title' | 'destination' | 'dates'>>,
  ) => void;
  duplicateTrip: (tripId: string) => TripGridWorkspace | null;
  deleteTrip: (tripId: string) => { deleted: boolean; fallbackTripId: string | null };
  undoDeleteTrip: () => TripGridWorkspace | null;
  dismissDeletedTripUndo: () => void;
  resetForTesting: () => void;
}

const INITIAL_WORKSPACES = buildInitialWorkspaceMap();
const INITIAL_USER = DEMO_USER_ACCOUNTS[0];
const INITIAL_TRIP_ID = `trip-${INITIAL_USER.id}-maui`;

function hydrateWorkspaceIntoOasis(ws: TripGridWorkspace, useCache = true): boolean {
  const cached = useCache ? getLruTripLayout(ws.tripId) : undefined;
  const oasis = useOasisStore.getState();

  oasis.hydrateTripGridState({
    roomId: ws.roomId,
    items: ws.catalogItems,
    layout: cached,
    camera: ws.camera,
    committedScale: ws.committedScale,
    xAxis: ws.xAxis,
    yAxis: ws.yAxis,
    effectiveCostMode: ws.effectiveCostMode,
    searchQuery: ws.searchQuery,
    parsedIntent: ws.parsedIntent,
    searchMode: ws.searchMode,
    scopedRegion: ws.scopedRegion,
    eliminationState: ws.eliminationState,
    userWeightNudges: ws.userWeightNudges,
    tripConstitution: ws.tripConstitution,
    tripDna: ws.tripDna,
    tripDock: ws.tripDock,
    focusedItemId: ws.focusedItemId,
    focusedLod: ws.focusedLod,
    compareTrayIds: ws.compareTrayIds,
    compareItemIds: ws.compareItemIds,
    compareOverlayOpen: ws.compareOverlayOpen,
    viewMode: ws.viewMode,
  });

  if (!cached) {
    putLruTripLayout(ws.tripId, useOasisStore.getState().layout);
  }
  return Boolean(cached);
}

export const useWorkspaceStore = create<WorkspaceStoreState>((set, get) => ({
  users: DEMO_USER_ACCOUNTS.map((u) => ({ ...u })),
  activeUserId: INITIAL_USER.id,
  activeArchetype: INITIAL_USER.archetype,
  activeTripId: INITIAL_TRIP_ID,
  workspacesByTripId: INITIAL_WORKSPACES,
  deletedTripUndo: null,
  archetypeConsoleOpen: false,

  getActiveUser: () => {
    const st = get();
    return st.users.find((u) => u.id === st.activeUserId) ?? st.users[0];
  },

  getTripsForActiveUser: () => {
    const st = get();
    return Object.values(st.workspacesByTripId)
      .filter((w) => w.userId === st.activeUserId)
      .sort((a, b) => a.createdAt - b.createdAt);
  },

  getActiveTrip: () => {
    const st = get();
    return st.workspacesByTripId[st.activeTripId] ?? Object.values(st.workspacesByTripId)[0];
  },

  switchUser: (userId) => {
    const st = get();
    const targetUser = st.users.find((u) => u.id === userId);
    if (!targetUser) return;

    // Save outgoing active trip snapshot cleanly
    const currentWs = st.workspacesByTripId[st.activeTripId];
    const nextMap = { ...st.workspacesByTripId };
    if (currentWs) {
      const captured = captureCurrentOasisIntoWorkspace(currentWs);
      nextMap[currentWs.tripId] = captured;
      putLruTripLayout(currentWs.tripId, useOasisStore.getState().layout);
      persistWorkspaceRecord(captured);
    }

    // Ensure target user has at least 1 trip
    let userTrips = Object.values(nextMap)
      .filter((w) => w.userId === targetUser.id)
      .sort((a, b) => a.createdAt - b.createdAt);
    if (userTrips.length === 0) {
      const starters = buildStarterTripsForUser(targetUser);
      for (const s of starters) nextMap[s.tripId] = s;
      userTrips = starters;
    }

    const nextTrip = userTrips[0];
    set({
      activeUserId: targetUser.id,
      activeArchetype: targetUser.archetype,
      activeTripId: nextTrip.tripId,
      workspacesByTripId: nextMap,
    });

    hydrateWorkspaceIntoOasis(nextTrip, true);

    // Sync loyalty profile for the switched user
    useOasisStore.getState().setLoyaltyWallet({
      hotelStatus: targetUser.loyaltyAndOverlays.hotelStatus,
      airlineStatus: targetUser.loyaltyAndOverlays.airlineStatus,
      pointsBalance: targetUser.loyaltyAndOverlays.pointsBalance,
    });
  },

  setActiveArchetype: (archetype) => {
    const st = get();
    const profile = getArchetypeProfile(archetype);
    const updatedUsers = st.users.map((u) =>
      u.id === st.activeUserId ? { ...u, archetype } : u,
    );

    set({
      users: updatedUsers,
      activeArchetype: archetype,
    });

    const oasis = useOasisStore.getState();
    oasis.setAxes(profile.defaultXAxis, profile.defaultYAxis);
    oasis.toggleEffectiveCostMode(profile.defaultEffectiveCostMode);
    if (archetype === 'travel_agent') {
      oasis.setViewMode('advisor_pro');
      oasis.setAdvisorBackstageEnabled(true);
    } else if (oasis.viewMode === 'advisor_pro' && archetype !== 'oasis_company_member') {
      oasis.setViewMode('planning');
    }

    if (archetype === 'vo_ts_vc_member' || archetype === 'vo_ts_vc_company_member') {
      oasis.upsertPartnerOverlay({
        overlayId: 'partner:mvc_abound',
        memberTier: archetype === 'vo_ts_vc_company_member' ? 'Pinnacle' : 'Reserve',
        canvasScope: 'open_market_plus_member',
        pointBuckets: {
          holdingAccount: 1100,
          bankedExpiring: 2400,
          currentUseYear: 7500,
          borrowableNextYear: 4000,
          enrolledWeeksAvailable: 1,
          hotelLoyaltyPoints: 215000,
        },
        useYearEnd: '2026-12-31',
      });
    }
  },

  setArchetypeConsoleOpen: (open) => set({ archetypeConsoleOpen: open }),

  createTrip: (input) => {
    const st = get();
    const user = st.getActiveUser();
    const profile = getArchetypeProfile(st.activeArchetype);

    // Save outgoing active trip cleanly first
    const nextMap = { ...st.workspacesByTripId };
    const currentWs = nextMap[st.activeTripId];
    if (currentWs) {
      const captured = captureCurrentOasisIntoWorkspace(currentWs);
      nextMap[currentWs.tripId] = captured;
      putLruTripLayout(currentWs.tripId, useOasisStore.getState().layout);
      persistWorkspaceRecord(captured);
    }

    const userTripCount = Object.values(nextMap).filter((w) => w.userId === user.id).length;
    const tripId = `trip-${user.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const now = Date.now();
    const newWs: TripGridWorkspace = {
      tripId,
      userId: user.id,
      roomId: `oasis-trip-${tripId}`,
      title: input?.title?.trim() || `New Trip #${userTripCount + 1}`,
      destination: input?.destination?.trim() || 'Global Discovery',
      dates: input?.dates?.trim() || 'Flexible Dates',
      createdAt: now,
      updatedAt: now,
      catalogItems: [...TRAVEL_CATALOG],
      camera: { x: -420, y: -240, scale: 0.92 },
      committedScale: 0.92,
      xAxis: profile.defaultXAxis,
      yAxis: profile.defaultYAxis,
      effectiveCostMode: profile.defaultEffectiveCostMode,
      searchQuery: '',
      parsedIntent: null,
      searchMode: 'reflow',
      scopedRegion: null,
      eliminationState: { sessionEliminatedIds: [], history: [], activeToastId: null },
      userWeightNudges: createZeroDimensionRecord(),
      tripConstitution: { goals: ['Culinary', 'Adventure'], pace: 50 },
      tripDna: createDefaultTripDna(['Culinary', 'Adventure'], 0.5),
      tripDock: [],
      focusedItemId: null,
      focusedLod: null,
      compareTrayIds: [],
      compareItemIds: [],
      compareOverlayOpen: false,
      viewMode: 'planning',
    };

    nextMap[tripId] = newWs;
    set({
      activeTripId: tripId,
      workspacesByTripId: nextMap,
    });

    hydrateWorkspaceIntoOasis(newWs, false);
    persistWorkspaceRecord(newWs);
    return newWs;
  },

  switchTrip: (tripId) => {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const st = get();
    if (tripId === st.activeTripId) {
      return { switched: false, cacheHit: true, elapsedMs: 0 };
    }
    const target = st.workspacesByTripId[tripId];
    if (!target) {
      return { switched: false, cacheHit: false, elapsedMs: 0 };
    }

    // Snapshot outgoing trip into isolated workspace map & 3-Trip LRU layout cache
    const nextMap = { ...st.workspacesByTripId };
    const outgoing = nextMap[st.activeTripId];
    if (outgoing) {
      const captured = captureCurrentOasisIntoWorkspace(outgoing);
      nextMap[outgoing.tripId] = captured;
      putLruTripLayout(outgoing.tripId, useOasisStore.getState().layout);
      persistWorkspaceRecord(captured);
    }

    set({
      activeTripId: tripId,
      workspacesByTripId: nextMap,
    });

    const cacheHit = hydrateWorkspaceIntoOasis(target, true);
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      switched: true,
      cacheHit,
      elapsedMs: Number(Math.max(0, t1 - t0).toFixed(2)),
    };
  },

  updateTripMeta: (tripId, patch) =>
    set((state) => {
      const existing = state.workspacesByTripId[tripId];
      if (!existing) return state;
      const updated: TripGridWorkspace = {
        ...existing,
        ...patch,
        updatedAt: Date.now(),
      };
      persistWorkspaceRecord(updated);
      return {
        workspacesByTripId: {
          ...state.workspacesByTripId,
          [tripId]: updated,
        },
      };
    }),

  duplicateTrip: (tripId) => {
    const st = get();
    const sourceRaw = st.workspacesByTripId[tripId];
    if (!sourceRaw) return null;

    const source =
      tripId === st.activeTripId ? captureCurrentOasisIntoWorkspace(sourceRaw) : sourceRaw;
    const newId = `trip-${source.userId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const now = Date.now();

    const copy: TripGridWorkspace = {
      ...cloneWorkspace(source),
      tripId: newId,
      roomId: `oasis-trip-${newId}`,
      title: `${source.title} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };

    const nextMap = {
      ...st.workspacesByTripId,
      [source.tripId]: source,
      [newId]: copy,
    };

    set({
      activeTripId: newId,
      workspacesByTripId: nextMap,
    });

    hydrateWorkspaceIntoOasis(copy, false);
    persistWorkspaceRecord(copy);
    return copy;
  },

  deleteTrip: (tripId) => {
    const st = get();
    const targetRaw = st.workspacesByTripId[tripId];
    if (!targetRaw) return { deleted: false, fallbackTripId: null };

    const target =
      tripId === st.activeTripId ? captureCurrentOasisIntoWorkspace(targetRaw) : targetRaw;
    const nextMap = { ...st.workspacesByTripId };
    delete nextMap[tripId];
    lruLayoutCache.delete(tripId);

    const desktop = typeof window !== 'undefined' ? window.oasisDesktop : undefined;
    if (desktop?.db?.deleteWorkspace) {
      void desktop.db.deleteWorkspace(tripId).catch(() => {});
    }

    const remaining = Object.values(nextMap)
      .filter((w) => w.userId === target.userId)
      .sort((a, b) => a.createdAt - b.createdAt);

    let fallback: TripGridWorkspace | null = remaining[0] ?? null;
    if (!fallback) {
      // Never leave a user with 0 trips; create a fresh clean default grid
      const user = st.users.find((u) => u.id === target.userId) ?? st.getActiveUser();
      const fresh = buildStarterTripsForUser(user)[0];
      fresh.tripId = `trip-${user.id}-fresh-${Date.now().toString(36)}`;
      fresh.roomId = `oasis-trip-${fresh.tripId}`;
      fresh.title = 'Untitled Trip Grid';
      nextMap[fresh.tripId] = fresh;
      fallback = fresh;
    }

    const nextActiveId = st.activeTripId === tripId ? fallback.tripId : st.activeTripId;
    set({
      workspacesByTripId: nextMap,
      activeTripId: nextActiveId,
      deletedTripUndo: { workspace: cloneWorkspace(target), deletedAt: Date.now() },
    });

    if (st.activeTripId === tripId && fallback) {
      hydrateWorkspaceIntoOasis(fallback, true);
    }

    return { deleted: true, fallbackTripId: fallback.tripId };
  },

  undoDeleteTrip: () => {
    const st = get();
    if (!st.deletedTripUndo) return null;
    const restored = cloneWorkspace(st.deletedTripUndo.workspace);
    const nextMap = { ...st.workspacesByTripId };
    const current = nextMap[st.activeTripId];
    if (current) {
      nextMap[current.tripId] = captureCurrentOasisIntoWorkspace(current);
      putLruTripLayout(current.tripId, useOasisStore.getState().layout);
    }
    nextMap[restored.tripId] = restored;

    set({
      workspacesByTripId: nextMap,
      activeTripId: restored.tripId,
      deletedTripUndo: null,
    });
    hydrateWorkspaceIntoOasis(restored, false);
    persistWorkspaceRecord(restored);
    return restored;
  },

  dismissDeletedTripUndo: () => set({ deletedTripUndo: null }),

  resetForTesting: () => {
    clearLruLayoutCache();
    const fresh = buildInitialWorkspaceMap();
    const initUser = DEMO_USER_ACCOUNTS[0];
    const initTripId = `trip-${initUser.id}-maui`;
    set({
      users: DEMO_USER_ACCOUNTS.map((u) => ({ ...u })),
      activeUserId: initUser.id,
      activeArchetype: initUser.archetype,
      activeTripId: initTripId,
      workspacesByTripId: fresh,
      deletedTripUndo: null,
      archetypeConsoleOpen: false,
    });
    hydrateWorkspaceIntoOasis(fresh[initTripId], false);
  },
}));

/**
 * Helper to pre-warm a trip layout into the 3-Trip LRU Cache off-path.
 */
export function prewarmTripLayoutCache(tripId: string): TreemapLayoutResult | null {
  const ws = useWorkspaceStore.getState().workspacesByTripId[tripId];
  if (!ws) return null;
  const existing = getLruTripLayout(tripId);
  if (existing) return existing;
  const st = useOasisStore.getState();
  const eliminatedSet = new Set(ws.eliminationState.sessionEliminatedIds);
  const layout = buildSpatialTreemapLayout({
    requestId: st.layoutRequestId + 1,
    items: ws.catalogItems.filter((it) => !eliminatedSet.has(it.id)),
    xAxis: ws.xAxis,
    yAxis: ws.yAxis,
    effectiveCostMode: ws.effectiveCostMode,
    searchMode: ws.searchMode,
    parsedIntent: ws.parsedIntent,
    constitution: ws.tripConstitution,
    scopedRegion: ws.scopedRegion,
    canvasScope: st.canvasScope,
    saliencePolicy: st.saliencePolicy,
  });
  putLruTripLayout(tripId, layout);
  return layout;
}
