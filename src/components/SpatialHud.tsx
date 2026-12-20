import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bot,
  Briefcase,
  ChevronDown,
  Clapperboard,
  Compass,
  Copy,
  Cpu,
  Crosshair,
  FolderPlus,
  Layers,
  Map as MapIcon,
  MessageSquare,
  Minus,
  Pencil,
  PhoneCall,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Target,
  Trash2,
  Undo2,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { commandBus } from '../core/commandBus';
import { AXIS_META, TRAVEL_CATALOG_BY_ID } from '../data/catalog';
import { getArchetypeProfile, listAllArchetypes } from '../intelligence/archetypeRegistry';
import { attentionGovernor } from '../intelligence/attentionGovernor';
import { formatMinutesAsClock } from '../services/onTripEngine';
import { computeMonotonicStepTarget, LOD_STAGE_META } from '../utils/lod';
import { findFocalRectAtWorldPoint } from './SpatialCanvas';
import { evaluateProactiveWatchers } from '../services/proactiveWatchers';
import { useScoutBotStore } from '../services/scoutBotService';
import { useMessengerStore } from '../multiplayer/messengerSync';
import { useDirectorStore } from '../demo/directorChoreographer';
import { useConciergeStore } from '../store/conciergeStore';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import { useWorkspaceStore } from '../store/workspaceStore';
import type { ParticipantRole } from '../multiplayer/roomSync';
import { VoiceHuddleBar } from './VoiceHuddleBar';
import type { AxisBreakpoint, AxisKey, TripGoal, ViewMode } from '../types/oasis';

const AXIS_OPTIONS: AxisKey[] = [
  'price',
  'effectiveCost',
  'rating',
  'durationHours',
  'avgTempF',
  'distanceToCenterMi',
];

const TRIP_GOALS: TripGoal[] = [
  'Anniversary',
  'Culinary',
  'Digital Detox',
  'Adventure',
  'Wellness & Spa',
  'Nightlife & Energy',
  'Family Bonding',
  'Client Hosting',
];

function sampleAxisAtWorldCoord(
  worldCoord: number,
  breakpoints: AxisBreakpoint[],
  descending: boolean,
): number | null {
  if (breakpoints.length === 0) return null;
  const clamped = Math.max(
    breakpoints[0].pixelStart,
    Math.min(breakpoints[breakpoints.length - 1].pixelEnd, worldCoord),
  );
  const bp =
    breakpoints.find((b) => clamped >= b.pixelStart && clamped <= b.pixelEnd) ??
    breakpoints[breakpoints.length - 1];
  const span = Math.max(1, bp.pixelEnd - bp.pixelStart);
  const t = Math.max(0, Math.min(1, (clamped - bp.pixelStart) / span));
  return descending
    ? bp.maxValue - t * (bp.maxValue - bp.minValue)
    : bp.minValue + t * (bp.maxValue - bp.minValue);
}

export function SpatialHud() {
  const camera = useOasisStore((s) => s.camera);
  const maxGridScale = useOasisStore((s) => s.maxGridScale);
  const viewport = useOasisStore((s) => s.viewport);
  const lodStage = useOasisStore((s) => s.lodStage);
  const focusedItemId = useOasisStore((s) => s.focusedItemId);
  const focusedLod = useOasisStore((s) => s.focusedLod);
  const compareOverlayOpen = useOasisStore((s) => s.compareOverlayOpen);
  const compareTrayIds = useOasisStore((s) => s.compareTrayIds);
  const zoomDetentProgress = useOasisStore((s) => s.zoomDetentProgress);
  const zoomDetentLabel = useOasisStore((s) => s.zoomDetentLabel);
  const saliencePolicy = useOasisStore((s) => s.saliencePolicy);
  const emaTendencies = useOasisStore((s) => s.emaTendencies);
  const userWeightNudges = useOasisStore((s) => s.userWeightNudges);
  const snoozedAlertRevision = useOasisStore((s) => s.snoozedAlertRevision);
  const voiceListening = useOasisStore((s) => s.voiceListening);
  const onTripNowMinute = useOasisStore((s) => s.onTripNowMinute);
  const vectorMapMode = useOasisStore((s) => s.vectorMapMode);
  const nowLockedMode = useOasisStore((s) => s.nowLockedMode);
  const offlineMode = useOasisStore((s) => s.offlineMode);
  const activeDisruption = useOasisStore((s) => s.activeDisruption);
  const advisorBackstageEnabled = useOasisStore((s) => s.advisorBackstageEnabled);
  const advisorSubView = useOasisStore((s) => s.advisorSubView);
  const advisorPortfolioTrips = useOasisStore((s) => s.advisorPortfolioTrips);
  const agencyBranding = useOasisStore((s) => s.agencyBranding);
  const setAdvisorBackstageEnabled = useOasisStore((s) => s.setAdvisorBackstageEnabled);
  const setAdvisorSubView = useOasisStore((s) => s.setAdvisorSubView);
  const setAdvisorWorkspaceOpen = useOasisStore((s) => s.setAdvisorWorkspaceOpen);
  const setAdvisorLedgerOpen = useOasisStore((s) => s.setAdvisorLedgerOpen);
  const setOnTripNowMinute = useOasisStore((s) => s.setOnTripNowMinute);
  const setVectorMapMode = useOasisStore((s) => s.setVectorMapMode);
  const setNowLockedMode = useOasisStore((s) => s.setNowLockedMode);
  const setOfflineMode = useOasisStore((s) => s.setOfflineMode);
  const triggerDisruption = useOasisStore((s) => s.triggerDisruption);
  const setAudibleDrawerOpen = useOasisStore((s) => s.setAudibleDrawerOpen);
  const resetLearnedTendencies = useOasisStore((s) => s.resetLearnedTendencies);
  const snoozeWatcherAlert = useOasisStore((s) => s.snoozeWatcherAlert);
  const pushNotification = useOasisStore((s) => s.pushNotification);
  const layout = useOasisStore((s) => s.layout);
  const [salienceOpen, setSalienceOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [tripMenuOpen, setTripMenuOpen] = useState(false);
  const [intelMenuOpen, setIntelMenuOpen] = useState(false);
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const users = useWorkspaceStore((s) => s.users);
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const activeArchetype = useWorkspaceStore((s) => s.activeArchetype);
  const activeTripId = useWorkspaceStore((s) => s.activeTripId);
  const workspacesByTripId = useWorkspaceStore((s) => s.workspacesByTripId);
  const deletedTripUndo = useWorkspaceStore((s) => s.deletedTripUndo);
  const switchUser = useWorkspaceStore((s) => s.switchUser);
  const setActiveArchetype = useWorkspaceStore((s) => s.setActiveArchetype);
  const setArchetypeConsoleOpen = useWorkspaceStore((s) => s.setArchetypeConsoleOpen);
  const createTrip = useWorkspaceStore((s) => s.createTrip);
  const switchTrip = useWorkspaceStore((s) => s.switchTrip);
  const updateTripMeta = useWorkspaceStore((s) => s.updateTripMeta);
  const duplicateTrip = useWorkspaceStore((s) => s.duplicateTrip);
  const deleteTrip = useWorkspaceStore((s) => s.deleteTrip);
  const undoDeleteTrip = useWorkspaceStore((s) => s.undoDeleteTrip);
  const dismissDeletedTripUndo = useWorkspaceStore((s) => s.dismissDeletedTripUndo);

  const activeUser = useMemo(
    () => users.find((u) => u.id === activeUserId) ?? users[0],
    [users, activeUserId],
  );
  const archetypeProfile = useMemo(() => getArchetypeProfile(activeArchetype), [activeArchetype]);
  const allArchetypes = useMemo(() => listAllArchetypes(), []);
  const activeUserTrips = useMemo(
    () =>
      Object.values(workspacesByTripId)
        .filter((w) => w.userId === activeUserId)
        .sort((a, b) => a.createdAt - b.createdAt),
    [workspacesByTripId, activeUserId],
  );
  const activeTrip = workspacesByTripId[activeTripId] ?? activeUserTrips[0];
  const xAxis = useOasisStore((s) => s.xAxis);
  const yAxis = useOasisStore((s) => s.yAxis);
  const effectiveCostMode = useOasisStore((s) => s.effectiveCostMode);
  const viewMode = useOasisStore((s) => s.viewMode);
  const scopedRegion = useOasisStore((s) => s.scopedRegion);
  const tripConstitution = useOasisStore((s) => s.tripConstitution);
  const constitutionOpen = useOasisStore((s) => s.constitutionOpen);
  const minimapOpen = useOasisStore((s) => s.minimapOpen);
  const guideModeActive = useOasisStore((s) => s.guideModeActive);
  const agentExecutionMode = useOasisStore((s) => s.agentExecutionMode);
  const setAgentExecutionMode = useOasisStore((s) => s.setAgentExecutionMode);
  const notifications = useOasisStore((s) => s.notifications);

  const setXAxis = useOasisStore((s) => s.setXAxis);
  const setYAxis = useOasisStore((s) => s.setYAxis);
  const toggleEffectiveCostMode = useOasisStore((s) => s.toggleEffectiveCostMode);
  const setViewMode = useOasisStore((s) => s.setViewMode);
  const setScopedRegion = useOasisStore((s) => s.setScopedRegion);
  const toggleTripGoal = useOasisStore((s) => s.toggleTripGoal);
  const setTripPace = useOasisStore((s) => s.setTripPace);
  const setConstitutionOpen = useOasisStore((s) => s.setConstitutionOpen);
  const setMinimapOpen = useOasisStore((s) => s.setMinimapOpen);
  const setProviderHubOpen = useOasisStore((s) => s.setProviderHubOpen);
  const setLoyaltyModalOpen = useOasisStore((s) => s.setLoyaltyModalOpen);
  const setAnalyticsModalOpen = useOasisStore((s) => s.setAnalyticsModalOpen);
  const lastSearchHaulCount = useOasisStore((s) => s.lastSearchHaulCount);
  const isPrefetchingHorizon = useOasisStore((s) => s.isPrefetchingHorizon);
  const scoutPipOpen = useScoutBotStore((s) => s.pipOpen);
  const setScoutPipOpen = useScoutBotStore((s) => s.setPipOpen);
  const messengerOpen = useMessengerStore((s) => s.drawerOpen);
  const setMessengerOpen = useMessengerStore((s) => s.setDrawerOpen);
  const directorActive = useDirectorStore((s) => s.active);
  const toggleDirectorShowcase = useDirectorStore((s) => s.toggleShowcase);
  const tripDna = useOasisStore((s) => s.tripDna);
  const tripDock = useOasisStore((s) => s.tripDock);
  const canvasScope = useOasisStore((s) => s.canvasScope);
  const setCanvasScope = useOasisStore((s) => s.setCanvasScope);
  const setSearchQuery = useOasisStore((s) => s.setSearchQuery);
  const requestCameraGlide = useOasisStore((s) => s.requestCameraGlide);

  const peers = useMultiplayerStore((s) => s.peers);
  const localRole = useMultiplayerStore((s) => s.localRole);
  const consensusViewMode = useMultiplayerStore((s) => s.consensusViewMode);
  const followingPeerId = useMultiplayerStore((s) => s.followingPeerId);
  const simulateCoPlanners = useMultiplayerStore((s) => s.simulateCoPlanners);
  const multiplayerDrawerOpen = useMultiplayerStore((s) => s.multiplayerDrawerOpen);
  const setLocalRole = useMultiplayerStore((s) => s.setLocalRole);
  const setConsensusViewMode = useMultiplayerStore((s) => s.setConsensusViewMode);
  const setFollowingPeerId = useMultiplayerStore((s) => s.setFollowingPeerId);
  const setMultiplayerDrawerOpen = useMultiplayerStore((s) => s.setMultiplayerDrawerOpen);
  const setMediatorOpen = useMultiplayerStore((s) => s.setMediatorOpen);
  const toggleSimulateCoPlanners = useMultiplayerStore((s) => s.toggleSimulateCoPlanners);
  const setConciergeDrawerOpen = useConciergeStore((s) => s.setDrawerOpen);
  const conciergeDraftCount = useConciergeStore((s) => s.drafts.length);

  const aboundOverlay = tripDna.partnerOverlays?.find(
    (o) => o.overlayId === 'partner:mvc_abound',
  );

  const watcherAlerts = useMemo(() => {
    void snoozedAlertRevision;
    const raw = evaluateProactiveWatchers({
      tripDna,
      tripDock,
      catalogById: TRAVEL_CATALOG_BY_ID,
    });
    const combined = activeDisruption
      ? [activeDisruption.criticalWatcherAlert, ...raw]
      : raw;
    return attentionGovernor.gateAmbientAlerts(combined, {
      isVoiceActive: voiceListening,
    });
  }, [activeDisruption, snoozedAlertRevision, tripDna, tripDock, voiceListening]);

  const runwayLabel =
    saliencePolicy.runwayMode === 'long_horizon_scarcity'
      ? 'Long Scarcity (>270d)'
      : saliencePolicy.runwayMode === 'mid_horizon_cliff'
        ? 'Mid Cliff (30–90d)'
        : saliencePolicy.runwayMode === 'crisis_triage'
          ? 'Crisis Triage (<24h)'
          : 'Express Runway';

  const learnedNudgeCount = useMemo(() => {
    const emaActive = Object.values(emaTendencies).filter((v) => Math.abs(v) > 0.005).length;
    const userActive = Object.values(userWeightNudges).filter((v) => Math.abs(v) > 0.005).length;
    return emaActive + userActive;
  }, [emaTendencies, userWeightNudges]);
  const setFocusedItem = useOasisStore((s) => s.setFocusedItem);
  const openCompareOverlay = useOasisStore((s) => s.openCompareOverlay);
  const closeCompareOverlay = useOasisStore((s) => s.closeCompareOverlay);
  const setGuideCallouts = useOasisStore((s) => s.setGuideCallouts);
  const clearGuideCallouts = useOasisStore((s) => s.clearGuideCallouts);
  const dismissNotification = useOasisStore((s) => s.dismissNotification);

  const effectiveXKey: AxisKey = xAxis === 'price' && effectiveCostMode ? 'effectiveCost' : xAxis;
  const xMeta = AXIS_META[effectiveXKey];
  const yMeta = AXIS_META[yAxis];

  // Live viewport-clipped X ruler ticks (5 evenly spaced screen positions)
  const xTicks = useMemo(() => {
    if (layout.xBreakpoints.length === 0) return [];
    const positions = [0.1, 0.3, 0.5, 0.7, 0.9];
    return positions.map((frac) => {
      const screenX = frac * viewport.width;
      const worldX = (screenX - camera.x) / camera.scale;
      const value = sampleAxisAtWorldCoord(worldX, layout.xBreakpoints, false);
      return {
        frac,
        label: value !== null ? xMeta.format(value) : '—',
      };
    });
  }, [camera.scale, camera.x, layout.xBreakpoints, viewport.width, xMeta]);

  // Live viewport-clipped Y ruler ticks (5 evenly spaced vertical screen positions)
  const yTicks = useMemo(() => {
    if (layout.yBreakpoints.length === 0) return [];
    const positions = [0.16, 0.34, 0.52, 0.7, 0.86];
    return positions.map((frac) => {
      const screenY = frac * viewport.height;
      const worldY = (screenY - camera.y) / camera.scale;
      const value = sampleAxisAtWorldCoord(worldY, layout.yBreakpoints, true);
      return {
        frac,
        label: value !== null ? yMeta.format(value) : '—',
      };
    });
  }, [camera.scale, camera.y, layout.yBreakpoints, viewport.height, yMeta]);

  const handleResetView = () => {
    setFocusedItem(null);
    closeCompareOverlay();
    const hero =
      layout.rectsById['hero-alaskan-glacier-cruise'] ??
      layout.rectsById['hero-overwater-bungalow'] ??
      layout.tiles[0]?.items[0];
    const targetScale = Math.min(0.92, maxGridScale);
    const cx = hero ? hero.x + hero.width / 2 : layout.worldWidth / 2;
    const cy = hero ? hero.y + hero.height / 2 : layout.worldHeight / 2;
    requestCameraGlide({
      x: viewport.width / 2 - cx * targetScale,
      y: viewport.height / 2 - cy * targetScale,
      scale: targetScale,
      source: 'human',
      durationMs: 460,
    });
  };

  const getTopVisiblePairIds = (): string[] => {
    const viewMinX = -camera.x / Math.max(0.01, camera.scale);
    const viewMinY = -camera.y / Math.max(0.01, camera.scale);
    const viewMaxX = (viewport.width - camera.x) / Math.max(0.01, camera.scale);
    const viewMaxY = (viewport.height - camera.y) / Math.max(0.01, camera.scale);
    const visible = Object.values(layout.rectsById)
      .filter(
        (r) =>
          r.x + r.width >= viewMinX &&
          r.x <= viewMaxX &&
          r.y + r.height >= viewMinY &&
          r.y <= viewMaxY,
      )
      .sort((a, b) => a.rank - b.rank);
    const pool = visible.length >= 2 ? visible : Object.values(layout.rectsById).sort((a, b) => a.rank - b.rank);
    return pool.slice(0, 2).map((r) => r.id);
  };

  const handleZoomStep = (direction: -1 | 1) => {
    // Invariant 1: Cancel any active momentum or glide RAF immediately before reading live scale/stage
    commandBus.signalHumanInterrupt();
    const st = useOasisStore.getState();
    const plan = computeMonotonicStepTarget({
      direction,
      startScale: st.camera.scale,
      startStage: st.lodStage,
      maxGridScale: st.maxGridScale,
      minScale: 0.4,
      focusedItemId: st.focusedItemId,
      focusedLod: st.focusedLod,
      compareOverlayOpen: st.compareOverlayOpen,
      compareTrayCount: st.compareTrayIds.length,
    });

    if (plan.action === 'exit_to_focus_3' && st.focusedItemId) {
      setFocusedItem(st.focusedItemId, 3, 'click');
      return;
    }
    if (plan.action === 'enter_focus_4' && st.focusedItemId) {
      setFocusedItem(st.focusedItemId, 4, 'click');
      return;
    }
    if (plan.action === 'enter_compare') {
      openCompareOverlay();
      return;
    }
    if (plan.action === 'enter_focus_3') {
      const wx = (st.viewport.width / 2 - st.camera.x) / Math.max(0.01, st.camera.scale);
      const wy = (st.viewport.height / 2 - st.camera.y) / Math.max(0.01, st.camera.scale);
      const focal = findFocalRectAtWorldPoint(st.layout, wx, wy);
      if (focal) setFocusedItem(focal.id, 3, 'click');
      return;
    }
    if (plan.action === 'exit_to_grid_cap') {
      setFocusedItem(null);
      closeCompareOverlay();
      const cx = st.viewport.width / 2;
      const cy = st.viewport.height / 2;
      const wx = (cx - st.camera.x) / Math.max(0.01, st.camera.scale);
      const wy = (cy - st.camera.y) / Math.max(0.01, st.camera.scale);
      requestCameraGlide({
        x: cx - wx * plan.targetScale,
        y: cy - wy * plan.targetScale,
        scale: plan.targetScale,
        source: 'human',
        durationMs: 220,
        stepDirection: -1,
        startStage: 'LOD 2B',
        targetStage: 'LOD 2B',
      });
      return;
    }

    const cx = st.viewport.width / 2;
    const cy = st.viewport.height / 2;
    const wx = (cx - st.camera.x) / Math.max(0.01, st.camera.scale);
    const wy = (cy - st.camera.y) / Math.max(0.01, st.camera.scale);
    requestCameraGlide({
      x: cx - wx * plan.targetScale,
      y: cy - wy * plan.targetScale,
      scale: plan.targetScale,
      source: 'human',
      durationMs: 240,
      stepDirection: direction,
      startStage: plan.startStage,
      targetStage: plan.targetStage,
    });
  };

  type HierarchyPillId = 'macro' | 'cluster' | 'shortlist' | 'grid_cap' | 'compare' | 'focus';

  const activeHierarchyPill: HierarchyPillId = compareOverlayOpen
    ? 'compare'
    : focusedItemId
      ? 'focus'
      : lodStage === 'LOD 2B' || camera.scale >= maxGridScale * 0.92
        ? 'grid_cap'
        : lodStage === 'LOD 2A'
          ? 'shortlist'
          : lodStage === 'LOD 1'
            ? 'cluster'
            : 'macro';

  const handleHierarchyJump = (pill: HierarchyPillId) => {
    const cx = viewport.width / 2;
    const cy = viewport.height / 2;
    const wx = (cx - camera.x) / camera.scale;
    const wy = (cy - camera.y) / camera.scale;

    if (pill === 'compare') {
      const targetIds = compareTrayIds.length >= 2 ? compareTrayIds : getTopVisiblePairIds();
      if (targetIds.length >= 2) {
        openCompareOverlay(targetIds);
      }
      return;
    }

    if (pill === 'focus') {
      if (focusedItemId && focusedLod === 3) {
        setFocusedItem(focusedItemId, 4, 'click');
        return;
      }
      const focal = findFocalRectAtWorldPoint(layout, wx, wy);
      if (focal) {
        setFocusedItem(focal.id, 3, 'click');
      }
      return;
    }

    setFocusedItem(null);
    closeCompareOverlay();
    const targetScale =
      pill === 'macro'
        ? Math.min(maxGridScale, 0.65)
        : pill === 'cluster'
          ? Math.min(maxGridScale, 1.02)
          : pill === 'shortlist'
            ? Math.min(maxGridScale, Math.min(1.45, maxGridScale * 0.86))
            : maxGridScale;

    requestCameraGlide({
      x: cx - wx * targetScale,
      y: cy - wy * targetScale,
      scale: targetScale,
      source: 'human',
      durationMs: 360,
    });
  };

  const handleToggleGuideDemo = () => {
    if (guideModeActive) {
      clearGuideCallouts();
      return;
    }
    // Highlight top 2 highest-priority tiles on the canvas in read-only Guide Mode
    const ranked = Object.values(layout.rectsById)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 2);

    if (ranked.length === 0) return;

    setGuideCallouts(
      ranked.map((r, i) => ({
        id: `guide-${r.id}`,
        itemId: r.id,
        label: i === 0 ? 'Top Goal Match' : 'Best Effective Value',
        note: r.scoreReasons[0] ?? 'High Trip Constitution Fit',
        createdAt: Date.now(),
      })),
    );

    const first = ranked[0];
    const cx = first.x + first.width / 2;
    const cy = first.y + first.height / 2;
    const targetScale = Math.max(1.15, Math.min(1.65, camera.scale));
    requestCameraGlide({
      x: viewport.width / 2 - cx * targetScale,
      y: viewport.height / 2 - cy * targetScale,
      scale: targetScale,
      source: 'ai_mcp',
      durationMs: 540,
      arcZoom: true,
    });
  };

  // Minimap viewport box math
  const miniW = 168;
  const miniH = 110;
  const worldW = Math.max(1, layout.worldWidth);
  const worldH = Math.max(1, layout.worldHeight);
  const vpWorldX = -camera.x / camera.scale;
  const vpWorldY = -camera.y / camera.scale;
  const vpWorldW = viewport.width / camera.scale;
  const vpWorldH = viewport.height / camera.scale;

  const boxLeft = Math.max(0, Math.min(miniW - 12, (vpWorldX / worldW) * miniW));
  const boxTop = Math.max(0, Math.min(miniH - 10, (vpWorldY / worldH) * miniH));
  const boxWidth = Math.max(12, Math.min(miniW - boxLeft, (vpWorldW / worldW) * miniW));
  const boxHeight = Math.max(10, Math.min(miniH - boxTop, (vpWorldH / worldH) * miniH));

  const handleMinimapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const bounds = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - bounds.left) / bounds.width;
    const ry = (e.clientY - bounds.top) / bounds.height;
    const targetWorldX = rx * worldW;
    const targetWorldY = ry * worldH;
    requestCameraGlide({
      x: viewport.width / 2 - targetWorldX * camera.scale,
      y: viewport.height / 2 - targetWorldY * camera.scale,
      scale: camera.scale,
      source: 'human',
      durationMs: 360,
    });
  };

  const viewModes: { id: ViewMode; label: string; icon: React.ReactNode }[] = [
    { id: 'planning', label: 'Planning', icon: <Compass className="h-3 w-3" /> },
    { id: 'on_trip', label: 'On-Trip', icon: <MapIcon className="h-3 w-3" /> },
    {
      id: 'advisor_pro',
      label: archetypeProfile.hudPolicy.proConsoleLabel || 'Pro Console',
      icon: <Briefcase className="h-3 w-3" />,
    },
  ];

  return (
    <>
      {/* POD 1 (TOP-LEFT): Workspace & Identity Pod (User + 7 Archetypes, Multi-Trip CRUD, Presence/Huddle) */}
      <div
        data-testid="hud-pod-workspace"
        className={`pointer-events-none fixed top-3.5 z-30 flex flex-col items-start gap-1.5 ${
          typeof window !== 'undefined' && window.oasisDesktop?.platform === 'darwin'
            ? 'left-20'
            : 'left-4'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Brand + User & 7-Archetype Switcher */}
          <div className="pointer-events-auto relative">
            <button
              type="button"
              data-testid="workspace-user-switcher"
              onClick={() => {
                setUserMenuOpen((v) => !v);
                setTripMenuOpen(false);
              }}
              className="oasis-glass flex items-center gap-2 rounded-full px-2.5 py-1 hover:border-amber-400/50 transition cursor-pointer"
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-amber-600 text-black font-bold text-[11px] shadow-[0_0_14px_rgba(245,158,11,0.45)]">
                O
              </div>
              <div className="text-left leading-tight">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
                  <span>{activeUser?.name ?? 'Oasis'}</span>
                  <span
                    className="rounded-full px-1.5 py-0.2 text-[9px] font-bold text-black"
                    style={{ backgroundColor: archetypeProfile.badgeColor }}
                  >
                    {archetypeProfile.shortLabel}
                  </span>
                </div>
              </div>
              <ChevronDown className="h-3 w-3 text-zinc-400" />
            </button>

            {userMenuOpen && (
              <div
                data-testid="workspace-user-menu"
                className="oasis-glass absolute left-0 top-10 z-50 w-80 rounded-2xl border border-white/15 bg-[#090c14]/96 p-3 space-y-3 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-white">
                    Switch User Account ({users.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setUserMenuOpen(false)}
                    className="rounded-full p-1 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      data-testid={`switch-user-${u.id}`}
                      onClick={() => {
                        switchUser(u.id);
                        setUserMenuOpen(false);
                      }}
                      className={`flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-left text-[10.5px] transition cursor-pointer ${
                        u.id === activeUserId
                          ? 'bg-amber-400/20 border border-amber-400/60 text-white'
                          : 'bg-white/5 hover:bg-white/12 text-zinc-300'
                      }`}
                    >
                      <span
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-black"
                        style={{ backgroundColor: u.accentColor }}
                      >
                        {u.avatar}
                      </span>
                      <span className="truncate font-medium">{u.name}</span>
                    </button>
                  ))}
                </div>

                <div className="border-t border-white/10 pt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="font-semibold text-amber-300">
                      7 Standardized User Archetypes
                    </span>
                    <button
                      type="button"
                      data-testid="open-archetype-console-btn"
                      onClick={() => {
                        setArchetypeConsoleOpen(true);
                        setUserMenuOpen(false);
                      }}
                      className="rounded-full bg-white/10 hover:bg-amber-400 hover:text-black px-2 py-0.5 text-[9.5px] font-semibold text-zinc-200 cursor-pointer"
                    >
                      Open Console
                    </button>
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1 pr-0.5">
                    {allArchetypes.map((arch) => (
                      <button
                        key={arch.id}
                        type="button"
                        data-testid={`select-archetype-${arch.id}`}
                        onClick={() => {
                          setActiveArchetype(arch.id);
                          setUserMenuOpen(false);
                        }}
                        className={`w-full rounded-xl px-2.5 py-1.5 text-left transition cursor-pointer ${
                          activeArchetype === arch.id
                            ? 'bg-white/15 border border-amber-400/65 text-white'
                            : 'bg-white/4 hover:bg-white/10 text-zinc-300'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10.5px] font-semibold">
                          <span className="flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: arch.badgeColor }}
                            />
                            {arch.label}
                          </span>
                          {activeArchetype === arch.id && (
                            <UserCheck className="h-3 w-3 text-amber-300" />
                          )}
                        </div>
                        <p className="text-[9.5px] text-zinc-400 line-clamp-1 mt-0.5">
                          {arch.description}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Multi-Trip Isolated Grid Switcher & CRUD */}
          <div className="pointer-events-auto relative">
            <button
              type="button"
              data-testid="trip-switcher-btn"
              onClick={() => {
                setTripMenuOpen((v) => !v);
                setUserMenuOpen(false);
              }}
              className="oasis-glass flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium text-white hover:border-amber-400/50 transition cursor-pointer"
            >
              <span className="max-w-[140px] truncate font-semibold">
                {activeTrip?.title ?? 'Active Trip'}
              </span>
              <span className="rounded-full bg-white/10 px-1.5 text-[9.5px] font-mono-tabular text-zinc-300">
                {activeUserTrips.length}
              </span>
              <ChevronDown className="h-3 w-3 text-zinc-400" />
            </button>

            {tripMenuOpen && (
              <div
                data-testid="trip-switcher-menu"
                className="oasis-glass absolute left-0 top-10 z-50 w-80 rounded-2xl border border-white/15 bg-[#090c14]/96 p-3 space-y-2 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-semibold text-white">
                      Isolated Trip Grids
                    </div>
                    <div className="text-[9.5px] text-zinc-400">
                      Each trip isolates camera, axes, haul, Dock &amp; Yjs room
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="create-new-trip-btn"
                    onClick={() => {
                      createTrip();
                      setTripMenuOpen(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-400 hover:bg-amber-300 px-2.5 py-1 text-[10px] font-bold text-black cursor-pointer"
                  >
                    <FolderPlus className="h-3 w-3" /> New Trip
                  </button>
                </div>

                <div className="space-y-1 max-h-56 overflow-y-auto">
                  {activeUserTrips.map((ws) => (
                    <div
                      key={ws.tripId}
                      className={`rounded-xl px-2.5 py-2 transition ${
                        ws.tripId === activeTripId
                          ? 'bg-amber-400/18 border border-amber-400/55'
                          : 'bg-white/5 hover:bg-white/10 border border-transparent'
                      }`}
                    >
                      {editingTripId === ws.tripId ? (
                        <form
                          className="flex items-center gap-1"
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (editingTitle.trim()) {
                              updateTripMeta(ws.tripId, { title: editingTitle.trim() });
                            }
                            setEditingTripId(null);
                          }}
                        >
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            className="flex-1 rounded-lg bg-black/50 border border-amber-400/50 px-2 py-0.5 text-[11px] text-white outline-none"
                            autoFocus
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-black cursor-pointer"
                          >
                            Save
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            data-testid={`switch-trip-${ws.tripId}`}
                            onClick={() => {
                              switchTrip(ws.tripId);
                              setTripMenuOpen(false);
                            }}
                            className="flex-1 text-left cursor-pointer min-w-0"
                          >
                            <div className="truncate text-[11px] font-semibold text-white">
                              {ws.title}
                            </div>
                            <div className="truncate text-[9.5px] text-zinc-400">
                              {ws.destination} · {ws.dates} · {ws.tripDock.length} pinned
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              title="Rename trip"
                              onClick={() => {
                                setEditingTripId(ws.tripId);
                                setEditingTitle(ws.title);
                              }}
                              className="rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title="Duplicate trip grid"
                              data-testid={`duplicate-trip-${ws.tripId}`}
                              onClick={() => {
                                duplicateTrip(ws.tripId);
                                setTripMenuOpen(false);
                              }}
                              className="rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title="Delete trip grid"
                              data-testid={`delete-trip-${ws.tripId}`}
                              onClick={() => deleteTrip(ws.tripId)}
                              className="rounded-md p-1 text-zinc-400 hover:bg-rose-500/25 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Multiplayer Presence & Voice Huddle Capsule (hidden in solo minimalist mode unless peers joined) */}
          {(archetypeProfile.hudPolicy.showMultiplayerCapsule || peers.length > 0) && (
            <div className="pointer-events-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMultiplayerDrawerOpen(!multiplayerDrawerOpen)}
                title="Multiplayer Spatial Room, Co-Planners & Group Consensus"
                className={`oasis-glass inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                  multiplayerDrawerOpen || peers.length > 0
                    ? 'border-sky-400/65 text-sky-200'
                    : 'text-zinc-200 hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5 text-sky-300" />
                <span className="hidden lg:inline">Room</span>
                <span className="rounded-full bg-sky-400/20 px-1.5 text-[10px] font-mono-tabular text-sky-300">
                  {peers.length + 1}
                </span>
              </button>
              <VoiceHuddleBar />
            </div>
          )}

          {/* POD 2 (TOP-CENTER INLINE): Spatial Mode & Halo Pill */}
          <div
            data-testid="hud-pod-spatial-mode"
            className="pointer-events-auto oasis-glass-subtle flex items-center gap-1 rounded-full p-0.5"
          >
            {viewModes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (
                    m.id === 'advisor_pro' &&
                    (activeArchetype === 'travel_coordinator' ||
                      activeArchetype === 'vo_ts_vc_company_member' ||
                      activeArchetype === 'oasis_company_member')
                  ) {
                    setArchetypeConsoleOpen(true);
                  } else {
                    setViewMode(m.id);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                  viewMode === m.id
                    ? m.id === 'advisor_pro'
                      ? 'bg-violet-500/85 text-white shadow-sm'
                      : 'bg-white/15 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
            <span
              data-testid="halo-volume-pill"
              className={`hidden 2xl:inline text-[10px] font-mono-tabular border-l border-white/10 pl-2 pr-2 transition ${
                isPrefetchingHorizon ? 'text-amber-300 animate-pulse' : 'text-zinc-400'
              }`}
            >
              {lastSearchHaulCount} · 3×3 Halo {isPrefetchingHorizon ? 'Expanding…' : 'Ready'}
            </span>
          </div>
        </div>

        {/* Undo Toast for Deleted Trip */}
        {deletedTripUndo && (
          <div
            data-testid="deleted-trip-undo-toast"
            className="pointer-events-auto oasis-glass flex items-center gap-2 rounded-full border border-amber-400/50 bg-[#0b0e17]/95 px-3 py-1 text-[11px] text-zinc-100 shadow-xl"
          >
            <span>Deleted &ldquo;{deletedTripUndo.workspace.title}&rdquo;</span>
            <button
              type="button"
              data-testid="undo-delete-trip-btn"
              onClick={() => undoDeleteTrip()}
              className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-black cursor-pointer"
            >
              <Undo2 className="h-3 w-3" /> Undo
            </button>
            <button
              type="button"
              onClick={dismissDeletedTripUndo}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {(aboundOverlay || scopedRegion || true) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Compact Salience & Portfolio Mix Pill */}
            <div className="pointer-events-auto relative">
              <button
                type="button"
                data-testid="salience-portfolio-pill"
                onClick={() => setSalienceOpen((v) => !v)}
                className={`oasis-glass inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-medium border transition cursor-pointer ${
                  salienceOpen
                    ? 'border-indigo-400/70 text-indigo-200'
                    : 'border-white/12 text-zinc-200 hover:border-indigo-400/50'
                }`}
              >
                <Activity className="h-3 w-3 text-indigo-300" />
                <span className="font-semibold text-white">{runwayLabel}</span>
                <span className="font-mono-tabular text-[9.5px] text-zinc-400 border-l border-white/12 pl-1.5">
                  Fit {Math.round(saliencePolicy.portfolioQuotas.coreFitRatio * 100)}% · Contrast{' '}
                  {Math.round(saliencePolicy.portfolioQuotas.paretoContrastRatio * 100)}% · Probe{' '}
                  {Math.round(saliencePolicy.portfolioQuotas.opportunityProbeRatio * 100)}%
                </span>
                {learnedNudgeCount > 0 && (
                  <span className="rounded-full bg-indigo-500/35 px-1.5 text-[9.5px] font-mono-tabular text-indigo-200">
                    {learnedNudgeCount} steered
                  </span>
                )}
              </button>

              {salienceOpen && (
                <div className="oasis-glass absolute left-0 top-9 z-40 w-80 rounded-2xl p-3.5 space-y-2.5 text-xs border border-indigo-400/35">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-white">Salience &amp; MMR Portfolio</div>
                      <div className="text-[10px] text-zinc-400">
                        Runway: {runwayLabel} · Enclave-Sanitized Policy
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Close Salience popover"
                      onClick={() => setSalienceOpen(false)}
                      className="rounded-full p-1 text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                    <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/30 p-1.5">
                      <div className="text-zinc-400">Core Fit</div>
                      <div className="font-mono-tabular font-bold text-emerald-300">
                        {Math.round(saliencePolicy.portfolioQuotas.coreFitRatio * 100)}%
                      </div>
                    </div>
                    <div className="rounded-lg bg-indigo-500/15 border border-indigo-400/30 p-1.5">
                      <div className="text-zinc-400">Contrast</div>
                      <div className="font-mono-tabular font-bold text-indigo-200">
                        {Math.round(saliencePolicy.portfolioQuotas.paretoContrastRatio * 100)}%
                      </div>
                    </div>
                    <div className="rounded-lg bg-teal-500/15 border border-teal-400/30 p-1.5">
                      <div className="text-zinc-400">Probe</div>
                      <div className="font-mono-tabular font-bold text-teal-200">
                        {Math.round(saliencePolicy.portfolioQuotas.opportunityProbeRatio * 100)}%
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[10.5px] text-zinc-400 pt-1 border-t border-white/10">
                    <span>
                      Cash Runway: {Math.round(saliencePolicy.runwayWeights.cashCommittedRatio * 100)}% committed
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        resetLearnedTendencies();
                        pushNotification({
                          title: 'Learned Tendencies Reset',
                          body: 'Cleared implicit EMA tendencies and explicit attribution steering nudges.',
                          channel: 'system',
                        });
                      }}
                      className="rounded-full bg-white/10 hover:bg-amber-400 hover:text-black px-2.5 py-1 text-[10px] font-semibold text-zinc-200 transition cursor-pointer"
                    >
                      Reset Learned Tendencies
                    </button>
                  </div>
                </div>
              )}
            </div>

            {aboundOverlay && (
              <div className="pointer-events-auto oasis-glass flex items-center gap-1 rounded-full p-0.5 border border-amber-400/45">
                <span className="px-2 text-[10px] font-bold text-amber-300 whitespace-nowrap">
                  MVC {aboundOverlay.memberTier.replace('_', ' ')}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCanvasScope(
                      canvasScope === 'open_market_plus_member'
                        ? 'member_portfolio_only'
                        : 'open_market_plus_member',
                    )
                  }
                  className="rounded-full bg-amber-400/20 hover:bg-amber-400/30 px-2.5 py-0.5 text-[10px] font-semibold text-amber-100 whitespace-nowrap transition cursor-pointer"
                >
                  {canvasScope === 'open_market_plus_member'
                    ? 'All Open Market + Member Perks'
                    : 'Member Portfolio Only'}
                </button>
              </div>
            )}

            {scopedRegion && (
              <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-400/45 px-3 py-1 text-[11px] font-medium text-amber-200 backdrop-blur-xl">
                <span>Scoped: {scopedRegion}</span>
                <button
                  type="button"
                  aria-label="Clear scoped region"
                  onClick={() => setScopedRegion(null)}
                  className="rounded-full p-0.5 hover:bg-amber-400/25 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {/* Phase 4A On-Trip Time Scrubber & 1-Tap Timeline Mosaic <-> Live Route Map Morph */}
            {viewMode === 'on_trip' && (
              <div
                data-testid="ontrip-hud-controls"
                className="pointer-events-auto oasis-glass flex flex-wrap items-center gap-2 rounded-full border border-amber-400/40 px-3 py-1 text-[10.5px]"
              >
                <button
                  type="button"
                  data-testid="toggle-vector-map-btn"
                  onClick={() => setVectorMapMode(!vectorMapMode)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold transition cursor-pointer ${
                    vectorMapMode
                      ? 'bg-sky-400 text-black'
                      : 'bg-amber-400 text-black hover:bg-amber-300'
                  }`}
                >
                  <MapIcon className="h-3 w-3" />
                  {vectorMapMode ? 'Morph → Mosaic' : 'Live Route Map'}
                </button>
                <div className="flex items-center gap-1.5 border-l border-white/15 pl-2">
                  <span className="font-mono-tabular font-bold text-amber-300 whitespace-nowrap">
                    NOW {formatMinutesAsClock(onTripNowMinute)}
                  </span>
                  <input
                    type="range"
                    aria-label="On-Trip Time Scrubber"
                    min={480}
                    max={1320}
                    step={5}
                    value={onTripNowMinute}
                    onChange={(e) => setOnTripNowMinute(Number(e.target.value))}
                    className="w-24 accent-amber-400 cursor-pointer"
                  />
                  {(
                    [
                      ['Board', 545],
                      ['Villa', 745],
                      ['Gap', 860],
                      ['Dinner', 1150],
                    ] as const
                  ).map(([lbl, min]) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setOnTripNowMinute(min)}
                      className="rounded-full bg-white/10 hover:bg-white/20 px-1.5 py-0.5 text-[9.5px] text-zinc-200 cursor-pointer"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 border-l border-white/15 pl-2">
                  <button
                    type="button"
                    data-testid="toggle-now-locked-btn"
                    onClick={() => setNowLockedMode(!nowLockedMode)}
                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold transition cursor-pointer ${
                      nowLockedMode
                        ? 'bg-amber-400 text-black'
                        : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                    }`}
                  >
                    {nowLockedMode ? 'Now-Locked: ON' : 'Now-Locked'}
                  </button>
                  <button
                    type="button"
                    data-testid="toggle-offline-mode-btn"
                    onClick={() => setOfflineMode(!offlineMode)}
                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold transition cursor-pointer ${
                      offlineMode
                        ? 'bg-emerald-400 text-black'
                        : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                    }`}
                  >
                    {offlineMode ? 'Offline Ready · Cached' : 'Airplane / Offline'}
                  </button>
                  <select
                    aria-label="Simulate Disruption"
                    data-testid="simulate-disruption-select"
                    value=""
                    onChange={(e) => {
                      const val = e.target.value as
                        | ''
                        | 'flight_delay_2h45'
                        | 'storm_charter'
                        | 'venue_closure'
                        | 'group_behind_40m';
                      if (val) triggerDisruption(val);
                    }}
                    className="rounded-full bg-rose-500/25 border border-rose-400/50 px-2 py-0.5 text-[9.5px] font-semibold text-rose-100 cursor-pointer focus:outline-none"
                  >
                    <option value="">⚡ Simulate Disruption...</option>
                    <option value="flight_delay_2h45">Flight Delayed +2h 45m</option>
                    <option value="storm_charter">Storm on Boat Charter</option>
                    <option value="venue_closure">Dinner Venue Closure</option>
                    <option value="group_behind_40m">Group 40m Behind GPS</option>
                  </select>
                  {activeDisruption && (
                    <button
                      type="button"
                      onClick={() => setAudibleDrawerOpen(true)}
                      className="rounded-full bg-rose-500 px-2 py-0.5 text-[9.5px] font-bold text-white animate-pulse cursor-pointer"
                    >
                      Audibles (2)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Phase 4C Advisor Pro Enclave Toggle, White-Label Frontstage Banner & Agency Tools */}
            {viewMode === 'advisor_pro' && (
              <div
                data-testid="advisor-pro-hud-bar"
                className="pointer-events-auto oasis-glass flex flex-wrap items-center gap-1.5 rounded-full border border-violet-400/50 px-3 py-1 text-[10.5px]"
              >
                <span className="font-semibold text-violet-200 whitespace-nowrap">
                  {agencyBranding.agencyName}
                </span>
                <div className="inline-flex items-center rounded-full bg-white/8 p-0.5 border border-white/10">
                  <button
                    type="button"
                    data-testid="toggle-closing-room-btn"
                    onClick={() => setAdvisorSubView('closing_room')}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                      advisorSubView === 'closing_room'
                        ? 'bg-violet-500 text-white'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    Closing Room
                  </button>
                  <button
                    type="button"
                    data-testid="toggle-mission-control-btn"
                    onClick={() => setAdvisorSubView('mission_control')}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                      advisorSubView === 'mission_control'
                        ? 'bg-rose-500 text-white'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    Mission Control
                    {advisorPortfolioTrips.filter(
                      (t) => t.severity === 'critical' || t.severity === 'disrupted',
                    ).length > 0 && (
                      <span className="ml-1 rounded-full bg-black/30 px-1 font-mono-tabular">
                        {
                          advisorPortfolioTrips.filter(
                            (t) => t.severity === 'critical' || t.severity === 'disrupted',
                          ).length
                        }
                      </span>
                    )}
                  </button>
                </div>
                <button
                  type="button"
                  data-testid="hud-toggle-backstage-btn"
                  onClick={() => setAdvisorBackstageEnabled(!advisorBackstageEnabled)}
                  className={`rounded-full px-2.5 py-0.5 font-bold transition cursor-pointer ${
                    advisorBackstageEnabled
                      ? 'bg-violet-500 text-white'
                      : 'bg-emerald-400 text-black'
                  }`}
                >
                  {advisorBackstageEnabled ? 'Backstage HUD: ON' : 'Client Frontstage'}
                </button>
                <button
                  type="button"
                  data-testid="open-advisor-workspace-btn"
                  onClick={() => setAdvisorWorkspaceOpen(true)}
                  className="rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-0.5 text-zinc-100 font-medium cursor-pointer"
                >
                  Closing Room &amp; GDS
                </button>
                <button
                  type="button"
                  data-testid="open-advisor-ledger-btn"
                  onClick={() => setAdvisorLedgerOpen(true)}
                  className="rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-0.5 text-zinc-100 font-medium cursor-pointer"
                >
                  Commission Ledger
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* POD 3 (TOP-RIGHT): Monotonic Zoom, Consolidated Intelligence Menu & Wallet Pod */}
      <div
        data-testid="hud-pod-zoom-intel"
        className="pointer-events-none fixed right-4 top-3.5 z-30 flex max-w-[66vw] flex-col items-end gap-2"
      >
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
          {/* Monotonic Semantic Zoom Stepper [- LOD Badge + Reset] */}
          <div className="oasis-glass relative flex items-center gap-1 rounded-full px-2 py-1">
            <button
              type="button"
              data-testid="zoom-out-btn"
              aria-label="Zoom out"
              onClick={() => handleZoomStep(-1)}
              className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10 text-zinc-300 cursor-pointer"
            >
              <Minus className="h-3 w-3" />
            </button>
            <div data-testid="lod-badge" className="flex items-center gap-1 px-1">
              <Layers className="h-3.5 w-3.5 text-amber-300" />
              <span className="text-[11px] font-semibold text-white whitespace-nowrap">
                {compareOverlayOpen
                  ? 'Compare'
                  : focusedItemId
                    ? focusedLod === 4
                      ? '360°'
                      : 'Focus'
                    : lodStage}
              </span>
              <span className="hidden 2xl:inline text-[10.5px] text-zinc-400 whitespace-nowrap">
                {compareOverlayOpen
                  ? 'Side-by-Side'
                  : focusedItemId
                    ? LOD_STAGE_META[lodStage].name
                    : activeHierarchyPill === 'grid_cap'
                      ? '4–6 Grid Cap'
                      : LOD_STAGE_META[lodStage].name}
              </span>
              <span className="font-mono-tabular text-[10px] text-amber-300/90">
                {camera.scale.toFixed(2)}×
              </span>
            </div>
            <div className="hidden xl:flex items-center gap-0.5 border-l border-white/10 pl-1.5">
              {(
                [
                  { id: 'macro', label: 'Macro (0)', title: 'Macro (LOD 0)' },
                  { id: 'cluster', label: 'Cluster (1)', title: 'Cluster (LOD 1)' },
                  { id: 'shortlist', label: 'Shortlist (2A)', title: 'Shortlist (LOD 2A)' },
                  { id: 'grid_cap', label: '4–6 Grid (2B)', title: '4–6 Grid (LOD 2B Cap)' },
                  { id: 'compare', label: 'Compare', title: 'Compare (2–3)' },
                  { id: 'focus', label: 'Focus / 360°', title: 'Focus / 360°' },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  title={pill.title}
                  onClick={() => handleHierarchyJump(pill.id)}
                  className={`rounded-full px-1.5 py-0.5 text-[9.5px] whitespace-nowrap transition cursor-pointer ${
                    activeHierarchyPill === pill.id
                      ? pill.id === 'compare'
                        ? 'bg-sky-400 text-black font-bold'
                        : 'bg-amber-400 text-black font-bold'
                      : 'text-zinc-400 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              data-testid="zoom-in-btn"
              aria-label="Zoom in"
              onClick={() => handleZoomStep(1)}
              className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10 text-zinc-300 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              title="Reset camera view"
              className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setMinimapOpen(!minimapOpen)}
              aria-label="Toggle density minimap"
              className={`flex h-6 w-6 items-center justify-center rounded-full transition cursor-pointer ${
                minimapOpen ? 'bg-amber-400/20 text-amber-300' : 'text-zinc-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Crosshair className="h-3 w-3" />
            </button>
            {zoomDetentProgress > 0.04 && (
              <div
                title={zoomDetentLabel ?? 'Detent charging'}
                className="pointer-events-none absolute -bottom-1 left-4 right-4 h-0.5 overflow-hidden rounded-full bg-white/15"
              >
                <div
                  style={{ width: `${Math.round(zoomDetentProgress * 100)}%` }}
                  className={`h-full transition-all ${
                    zoomDetentLabel?.includes('Compare') ? 'bg-sky-400' : 'bg-amber-400'
                  }`}
                />
              </div>
            )}
          </div>

          {/* Consolidated Intelligence Capsule (AI, Scout, Analytics, Chat, Demo + Overflow Menu) */}
          <div className="oasis-glass relative flex items-center gap-0.5 rounded-full px-1.5 py-1">
            <button
              type="button"
              data-testid="open-provider-hub-btn"
              onClick={() => setProviderHubOpen(true)}
              title={`BYOS Multi-Model AI Hub · Active Trip DNA: ${tripDna.velocityMode}`}
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-zinc-200 hover:bg-white/10 hover:text-white transition cursor-pointer"
            >
              <Cpu className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden lg:inline">AI</span>
            </button>

            <button
              type="button"
              data-testid="open-scout-pip-btn"
              onClick={() => setScoutPipOpen(!scoutPipOpen)}
              title="Scout Workbot Sandboxed Browser Monitor"
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                scoutPipOpen
                  ? 'bg-emerald-500/25 text-emerald-200'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Bot className="h-3.5 w-3.5 text-emerald-300" />
              <span className="hidden xl:inline">Scout</span>
            </button>

            <button
              type="button"
              data-testid="open-messenger-btn"
              onClick={() => setMessengerOpen(!messengerOpen)}
              title="Omni-Thread & Multi-Party Spatial Messenger"
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                messengerOpen
                  ? 'bg-amber-400/25 text-amber-200'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden lg:inline">Chat</span>
            </button>

            <button
              type="button"
              data-testid="open-analytics-btn"
              onClick={() => setAnalyticsModalOpen(true)}
              title="Local-First Analytics & 4-Tier Objective Routing Telemetry"
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-zinc-200 hover:bg-white/10 hover:text-white transition cursor-pointer"
            >
              <BarChart3 className="h-3.5 w-3.5 text-sky-300" />
            </button>

            <button
              type="button"
              data-testid="open-director-btn"
              onClick={toggleDirectorShowcase}
              title="Launch 2-Minute Narrative Showcase Director Mode (Cmd+Shift+D)"
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                directorActive
                  ? 'bg-amber-400 text-black font-bold'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Clapperboard className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              data-testid="intelligence-menu-btn"
              onClick={() => setIntelMenuOpen((v) => !v)}
              title="More Intelligence & Autonomy Controls"
              className="inline-flex items-center rounded-full px-1.5 py-0.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <ChevronDown className="h-3 w-3" />
            </button>

            {intelMenuOpen && (
              <div className="oasis-glass absolute right-0 top-10 z-50 w-60 rounded-2xl border border-white/15 bg-[#090c14]/96 p-2 space-y-1 text-[11px] shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setConciergeDrawerOpen(true);
                    setIntelMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-zinc-200 hover:bg-white/10 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <PhoneCall className="h-3.5 w-3.5 text-amber-300" /> Outbound Concierge
                  </span>
                  {conciergeDraftCount > 0 && (
                    <span className="rounded-full bg-amber-400/25 px-1.5 text-[10px] text-amber-200">
                      {conciergeDraftCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = agentExecutionMode === 'guide' ? 'drive' : 'guide';
                    setAgentExecutionMode(next);
                    if (next === 'guide') handleToggleGuideDemo();
                    setIntelMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-zinc-200 hover:bg-white/10 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Target className="h-3.5 w-3.5 text-amber-300" /> Agent Mode
                  </span>
                  <span className="font-mono-tabular text-[10px] text-amber-300 uppercase">
                    {agentExecutionMode}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setArchetypeConsoleOpen(true);
                    setIntelMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-zinc-200 hover:bg-white/10 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-300" /> {archetypeProfile.hudPolicy.proConsoleLabel}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Wallet, Overlays & Trip Constitution Capsule */}
          <div className="oasis-glass flex items-center gap-0.5 rounded-full px-1.5 py-1">
            <button
              type="button"
              onClick={() => setLoyaltyModalOpen(true)}
              title="Loyalty Wallet & Partner Member Overlays"
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-zinc-200 hover:bg-white/10 hover:text-white transition cursor-pointer"
            >
              <Wallet className="h-3.5 w-3.5 text-emerald-300" />
              <span className="hidden xl:inline">Wallet</span>
            </button>
            <button
              type="button"
              onClick={() => setConstitutionOpen(!constitutionOpen)}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                constitutionOpen
                  ? 'bg-amber-400/20 text-amber-200'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Sliders className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden lg:inline">Goals</span>
              <span className="rounded-full bg-amber-400/20 px-1 text-[9.5px] font-mono-tabular text-amber-300">
                {tripConstitution.goals.length}
              </span>
            </button>
          </div>
        </div>

        {/* Collapsible Density Minimap */}
        {minimapOpen && layout.cols > 0 && (
          <div className="pointer-events-auto oasis-glass rounded-2xl p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-3 text-[10px] text-zinc-400">
              <span className="font-medium text-zinc-300 whitespace-nowrap">Spatial Minimap</span>
              <span className="font-mono-tabular whitespace-nowrap">
                {xMeta.shortLabel} × {yMeta.shortLabel}
              </span>
            </div>
            <div
              onClick={handleMinimapClick}
              style={{ width: `${miniW}px`, height: `${miniH}px` }}
              className="relative overflow-hidden rounded-lg bg-zinc-950/90 border border-white/10 cursor-crosshair"
            >
              {/* Tile grid lines */}
              {Array.from({ length: Math.max(0, layout.cols - 1) }).map((_, i) => (
                <div
                  key={`c-${i}`}
                  style={{ left: `${((i + 1) / layout.cols) * 100}%` }}
                  className="pointer-events-none absolute inset-y-0 w-px bg-white/8"
                />
              ))}
              {Array.from({ length: Math.max(0, layout.rows - 1) }).map((_, i) => (
                <div
                  key={`r-${i}`}
                  style={{ top: `${((i + 1) / layout.rows) * 100}%` }}
                  className="pointer-events-none absolute inset-x-0 h-px bg-white/8"
                />
              ))}

              {/* Density dots for top priority & matched items */}
              {layout.tiles.map((tile) =>
                tile.items.slice(0, 3).map((rect) => (
                  <div
                    key={rect.id}
                    style={{
                      left: `${((rect.x + rect.width / 2) / worldW) * 100}%`,
                      top: `${((rect.y + rect.height / 2) / worldH) * 100}%`,
                    }}
                    className={`pointer-events-none absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                      rect.rank <= 8
                        ? 'bg-amber-400'
                        : rect.matchesSearch
                          ? 'bg-sky-300/65'
                          : 'bg-zinc-600/40'
                    }`}
                  />
                )),
              )}

              {/* Collaborator Viewport Ghost Rectangles */}
              {peers.map((peer) => {
                const gl = Math.max(0, Math.min(miniW - 8, (peer.viewportBounds.minX / worldW) * miniW));
                const gt = Math.max(0, Math.min(miniH - 8, (peer.viewportBounds.minY / worldH) * miniH));
                const gw = Math.max(
                  10,
                  Math.min(miniW - gl, ((peer.viewportBounds.maxX - peer.viewportBounds.minX) / worldW) * miniW),
                );
                const gh = Math.max(
                  8,
                  Math.min(miniH - gt, ((peer.viewportBounds.maxY - peer.viewportBounds.minY) / worldH) * miniH),
                );
                return (
                  <div
                    key={`ghost-${peer.userId}`}
                    style={{
                      left: `${gl}px`,
                      top: `${gt}px`,
                      width: `${gw}px`,
                      height: `${gh}px`,
                      borderColor: peer.color,
                    }}
                    className="pointer-events-none absolute rounded-[2px] border border-dashed opacity-75"
                  />
                );
              })}

              {/* Active Viewport Rectangle */}
              <div
                style={{
                  left: `${boxLeft}px`,
                  top: `${boxTop}px`,
                  width: `${boxWidth}px`,
                  height: `${boxHeight}px`,
                }}
                className="pointer-events-none absolute rounded-[3px] border border-amber-400 bg-amber-400/15 shadow-[0_0_12px_rgba(245,158,11,0.4)]"
              />
            </div>
          </div>
        )}

        {/* Multiplayer Spatial Room Drawer */}
        {multiplayerDrawerOpen && (
          <div className="pointer-events-auto oasis-glass w-80 rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-1.5 font-semibold text-white">
                  <Users className="h-3.5 w-3.5 text-sky-300" /> Multiplayer Spatial Room
                </div>
                <div className="text-[10.5px] text-zinc-400">
                  Yjs CRDT Sync · Anti-Jump Consensus (1.6s)
                </div>
              </div>
              <button
                type="button"
                aria-label="Close Multiplayer Drawer"
                onClick={() => setMultiplayerDrawerOpen(false)}
                className="rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Simulate 2 Co-Planners Toggle */}
            <button
              type="button"
              onClick={() => toggleSimulateCoPlanners()}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 border transition cursor-pointer ${
                simulateCoPlanners
                  ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                  : 'bg-white/[0.04] border-white/10 text-zinc-200 hover:border-white/25'
              }`}
            >
              <span className="font-medium">Simulate 2 Co-Planners (Sarah &amp; Marcus)</span>
              <span className="font-mono-tabular text-[10px] font-bold">
                {simulateCoPlanners ? 'LIVE' : 'OFF'}
              </span>
            </button>

            {/* Open Neutral Group Mediator ("Shuttle Diplomacy") */}
            <button
              type="button"
              onClick={() => {
                setMultiplayerDrawerOpen(false);
                setMediatorOpen(true);
              }}
              className="flex w-full items-center justify-between rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/45 px-3 py-2 text-amber-200 font-semibold transition cursor-pointer"
            >
              <span>Whisper to Neutral Group Mediator</span>
              <span className="text-[10px] font-mono-tabular">Open →</span>
            </button>

            {/* Group View vs My View Treemap Toggle */}
            <div className="flex items-center justify-between rounded-xl bg-black/40 border border-white/10 p-1">
              {(['group', 'my'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setConsensusViewMode(m)}
                  className={`flex-1 rounded-lg py-1 text-[11px] font-semibold transition cursor-pointer ${
                    consensusViewMode === m
                      ? 'bg-amber-400 text-black'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {m === 'group' ? 'Group View (Least-Misery)' : 'My View'}
                </button>
              ))}
            </div>

            {/* Participant Role Switcher */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">Your Role</span>
              <select
                aria-label="Your room role"
                value={localRole}
                onChange={(e) => setLocalRole(e.target.value as ParticipantRole)}
                className="rounded-lg bg-zinc-900 border border-white/15 px-2 py-1 text-[11px] text-white"
              >
                <option value="Organizer">Organizer (Full + Checkout)</option>
                <option value="Editor">Editor (Vote &amp; Pin)</option>
                <option value="Viewer">Viewer (Read-Only)</option>
              </select>
            </div>

            {/* Active Collaborators List (Teleport + Follow) */}
            {peers.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                  Active Collaborators
                </div>
                {peers.map((peer) => {
                  const isFollowing = followingPeerId === peer.userId;
                  return (
                    <div
                      key={peer.userId}
                      className="flex items-center justify-between rounded-xl bg-black/45 border border-white/10 px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          style={{ backgroundColor: peer.color }}
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-black"
                        >
                          {peer.name[0]}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-white">{peer.name}</div>
                          <div className="font-mono-tabular text-[9.5px] text-zinc-400">
                            {peer.currentLod}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const targetScale = Math.max(1.15, camera.scale);
                            requestCameraGlide({
                              x: viewport.width / 2 - peer.cursor.x * targetScale,
                              y: viewport.height / 2 - peer.cursor.y * targetScale,
                              scale: targetScale,
                              source: 'human',
                              durationMs: 420,
                              arcZoom: true,
                            });
                          }}
                          className="rounded-md bg-white/10 hover:bg-white/20 px-2 py-1 text-[10px] text-white cursor-pointer"
                        >
                          Teleport
                        </button>
                        <button
                          type="button"
                          onClick={() => setFollowingPeerId(isFollowing ? null : peer.userId)}
                          className={`rounded-md px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                            isFollowing
                              ? 'bg-amber-400 text-black'
                              : 'bg-white/10 text-zinc-300 hover:text-white'
                          }`}
                        >
                          {isFollowing ? 'Following' : 'Follow'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Trip Constitution ("Trip Goals") Drawer */}
        {constitutionOpen && (
          <div className="pointer-events-auto oasis-glass w-80 rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  The Trip Constitution
                </div>
                <p className="text-[11px] text-zinc-400">
                  Select up to 3 goals to re-weight treemap area live.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Trip Constitution"
                onClick={() => setConstitutionOpen(false)}
                className="rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {TRIP_GOALS.map((goal) => {
                const active = tripConstitution.goals.includes(goal);
                return (
                  <button
                    key={goal}
                    type="button"
                    onClick={() => toggleTripGoal(goal)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition border cursor-pointer ${
                      active
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                        : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    {goal}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-400">Pace Multiplier</span>
                <span className="font-mono-tabular font-medium text-amber-300">
                  {tripConstitution.pace < 35
                    ? 'Slow / Restorative'
                    : tripConstitution.pace > 65
                      ? 'Packed / Bucket-List'
                      : 'Balanced Flow'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={tripConstitution.pace}
                onChange={(e) => setTripPace(Number(e.target.value))}
                className="w-full accent-amber-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-zinc-500">
                <span>Slow &amp; Restorative</span>
                <span>Packed &amp; Active</span>
              </div>
            </div>
          </div>
        )}

        {/* Attention-Governed Proactive Concierge Opportunity & Cliff Pills (strictly <= 2 ambient) */}
        {watcherAlerts.length > 0 && (
          <div className="pointer-events-auto flex flex-col gap-1.5 w-80">
            {watcherAlerts.map((alert) => (
              <div
                key={alert.id}
                className={`oasis-glass flex items-start justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs border transition ${
                  alert.severity === 'urgent'
                    ? 'border-amber-400/70 hover:border-amber-300'
                    : 'border-emerald-400/40 hover:border-emerald-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (alert.suggestedQuery) {
                      setSearchQuery(alert.suggestedQuery);
                    } else {
                      setLoyaltyModalOpen(true);
                    }
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                    <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                    <span className="truncate">{alert.title}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[10.5px] text-zinc-300">
                    {alert.summary}
                  </p>
                </button>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Snooze ${alert.title}`}
                    title="Snooze alert for 15m"
                    onClick={() => snoozeWatcherAlert(alert.id)}
                    className="rounded-full p-0.5 text-zinc-500 hover:bg-white/10 hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[9.5px] font-semibold text-amber-200">
                    {alert.actionLabel}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Live Concierge / Voice / MCP Toast Stack */}
        {notifications.length > 0 && (
          <div className="pointer-events-auto flex flex-col gap-1.5 w-80">
            {notifications.map((n) => (
              <div
                key={n.id}
                className="oasis-glass flex items-start justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                    <Award className="h-3 w-3 shrink-0" />
                    <span className="truncate">{n.title}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-zinc-300">{n.body}</p>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismissNotification(n.id)}
                  className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* STICKY LEFT Y-AXIS RULER */}
      <div className="pointer-events-none fixed left-2 top-16 bottom-20 z-25 flex flex-col items-start justify-between">
        {/* Swappable Y-Axis Picker */}
        <div className="pointer-events-auto oasis-glass-subtle rounded-xl px-2 py-1 text-[10px]">
          <div className="text-[9px] uppercase tracking-wider text-zinc-400">Y-Axis ↑</div>
          <select
            aria-label="Select Y axis attribute"
            value={yAxis}
            onChange={(e) => setYAxis(e.target.value as AxisKey)}
            className="bg-transparent text-[11px] font-semibold text-amber-300 focus:outline-none cursor-pointer"
          >
            {AXIS_OPTIONS.map((k) => (
              <option key={k} value={k} className="bg-zinc-900 text-zinc-100">
                {AXIS_META[k].label}
              </option>
            ))}
          </select>
        </div>

        {/* Live Viewport Y Ticks */}
        <div className="flex flex-1 flex-col justify-evenly py-4">
          {yTicks.map((tick, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <div className="h-px w-2 bg-amber-400/60" />
              <span className="rounded bg-black/70 px-1.5 py-0.5 font-mono-tabular text-[10px] text-zinc-200 backdrop-blur-md border border-white/10">
                {tick.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* STICKY BOTTOM X-AXIS RULER */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-25 flex items-center justify-between bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-1.5 pt-4">
        {/* Swappable X-Axis Picker + Effective Cost Toggle */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <div className="oasis-glass-subtle flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px]">
            <span className="uppercase tracking-wider text-zinc-400">X →</span>
            <select
              aria-label="Select X axis attribute"
              value={effectiveXKey}
              onChange={(e) => setXAxis(e.target.value as AxisKey)}
              className="bg-transparent text-[11px] font-semibold text-amber-300 focus:outline-none cursor-pointer"
            >
              {AXIS_OPTIONS.map((k) => (
                <option key={k} value={k} className="bg-zinc-900 text-zinc-100">
                  {AXIS_META[k].label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => toggleEffectiveCostMode()}
            className={`rounded-full px-2.5 py-1 text-[10.5px] font-medium border transition cursor-pointer ${
              effectiveCostMode
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                : 'oasis-glass-subtle text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {effectiveCostMode ? 'Effective Cost: ON' : 'Effective Cost'}
          </button>
        </div>

        {/* Live Viewport X Breakpoint Ticks */}
        <div className="hidden lg:flex items-center gap-8 font-mono-tabular text-[10px] text-zinc-300">
          {xTicks.map((t, idx) => (
            <span
              key={idx}
              className="rounded bg-black/65 px-1.5 py-0.5 border border-white/10 backdrop-blur-md"
            >
              {t.label}
            </span>
          ))}
        </div>

        <div className="hidden 2xl:block text-[10px] text-zinc-400 font-mono-tabular">
          Drag/Scroll Pan · Ctrl+Wheel Zoom · Esc Step Out
        </div>
      </div>
    </>
  );
}
