import { useEffect } from 'react';
import { commandBus } from '../core/commandBus';
import { useOasisStore } from '../store/oasisStore';
import { useWorkspaceStore } from '../store/workspaceStore';
import { computeMonotonicStepTarget } from '../utils/lod';

/**
 * Phase 6D Universal Spatial Keyboard Ergonomics (shared across all 7 archetypes):
 * - `Cmd+N` / `Ctrl+N`: Create a new isolated trip grid
 * - `Cmd+1..5` (or `Alt+1..5`): Switch instantly across open trips via the 3-Trip LRU Cache
 * - `[` / `]` or `-` / `=` (outside text inputs): Monotonic LOD stepping
 */
export function useSpatialShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      // Cmd/Ctrl + N -> Create new isolated trip grid (outside text inputs)
      if (!inInput && (e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        useWorkspaceStore.getState().createTrip();
        return;
      }

      // Cmd/Ctrl/Alt + 1..5 -> Instant switch across active user's isolated trips
      if (!inInput && (e.metaKey || e.ctrlKey || e.altKey) && !e.shiftKey && /^[1-5]$/.test(e.key)) {
        const trips = useWorkspaceStore.getState().getTripsForActiveUser();
        const idx = Number(e.key) - 1;
        if (trips[idx]) {
          e.preventDefault();
          useWorkspaceStore.getState().switchTrip(trips[idx].tripId);
        }
        return;
      }

      // '[' / '-' (zoom out) and ']' / '=' (zoom in) monotonic LOD stepping outside text inputs
      if (!inInput && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === '[' || e.key === '-') {
          e.preventDefault();
          stepMonotonicFromShortcut(-1);
        } else if (e.key === ']' || e.key === '=') {
          e.preventDefault();
          stepMonotonicFromShortcut(1);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

function stepMonotonicFromShortcut(direction: -1 | 1): void {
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
    st.setFocusedItem(st.focusedItemId, 3, 'click');
    return;
  }
  if (plan.action === 'enter_focus_4' && st.focusedItemId) {
    st.setFocusedItem(st.focusedItemId, 4, 'click');
    return;
  }
  if (plan.action === 'enter_compare') {
    st.openCompareOverlay();
    return;
  }
  if (plan.action === 'exit_to_grid_cap') {
    st.setFocusedItem(null);
    st.closeCompareOverlay();
  }

  const cx = st.viewport.width / 2;
  const cy = st.viewport.height / 2;
  const wx = (cx - st.camera.x) / Math.max(0.01, st.camera.scale);
  const wy = (cy - st.camera.y) / Math.max(0.01, st.camera.scale);
  st.requestCameraGlide({
    x: cx - wx * plan.targetScale,
    y: cy - wy * plan.targetScale,
    scale: plan.targetScale,
    source: 'human',
    durationMs: 220,
    stepDirection: direction,
    startStage: plan.startStage,
    targetStage: plan.targetStage,
  });
}
