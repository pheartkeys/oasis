import { commandBus } from './commandBus';
import { parse4DSearchIntent } from './intentParser';
import { useOasisStore } from '../store/oasisStore';
import type { AxisKey, GuideCallout, LodLevel, SearchMode, TripDnaState } from '../types/oasis';

export interface McpSetAxesArgs {
  x: AxisKey;
  y: AxisKey;
}

export interface McpPanToRegionArgs {
  worldX?: number;
  worldY?: number;
  scale?: number;
  region?: string;
}

export interface McpZoomToLodArgs {
  itemId: string;
  lod: LodLevel;
}

export interface McpSearchMosaicArgs {
  query: string;
  mode?: SearchMode;
}

export interface McpPinToTripArgs {
  itemId: string;
}

export interface McpGuideHighlightArgs {
  callouts: Array<{ itemId: string; label: string; note: string }>;
}

export interface McpSetTripDnaArgs {
  tripDna: TripDnaState;
}

export interface OasisMcpBridge {
  set_axes: (args: McpSetAxesArgs) => { ok: boolean; reason?: string };
  pan_to_region: (args: McpPanToRegionArgs) => { ok: boolean; reason?: string };
  zoom_to_lod: (args: McpZoomToLodArgs) => { ok: boolean; reason?: string };
  search_mosaic: (args: McpSearchMosaicArgs) => { ok: boolean; matchedCount: number };
  pin_to_trip: (args: McpPinToTripArgs) => { ok: boolean; reason?: string };
  guide_highlight: (args: McpGuideHighlightArgs) => { ok: boolean; count: number };
  clear_guide: () => { ok: boolean };
  get_visible_tiles: () => Array<{
    id: string;
    title: string;
    price: number;
    effectiveCost: number;
    rank: number;
    lod: LodLevel;
  }>;
  set_trip_dna: (args: McpSetTripDnaArgs) => { ok: boolean; errors?: string[] };
}

const LOD_TARGET_SCALES: Record<LodLevel, number> = {
  0: 0.65,
  1: 1.05,
  2: 1.85,
  3: 2.55,
  4: 3.65,
};

export function createOasisMcpBridge(): OasisMcpBridge {
  return {
    set_axes({ x, y }) {
      const decision = commandBus.dispatch(
        'ai_mcp',
        'SET_AXES',
        () => {
          useOasisStore.getState().setAxes(x, y);
          useOasisStore.getState().pushNotification({
            title: 'MCP: Axes Updated',
            body: `Bound X → ${x}, Y → ${y}`,
            channel: 'mcp',
          });
        },
        { x, y },
      );
      return { ok: decision.accepted, reason: decision.reason };
    },

    pan_to_region({ worldX, worldY, scale, region }) {
      const store = useOasisStore.getState();
      let targetX = worldX ?? store.layout.worldWidth / 2;
      let targetY = worldY ?? store.layout.worldHeight / 2;

      if (region) {
        const lower = region.toLowerCase();
        const match = store.items.find(
          (i) =>
            i.region.toLowerCase().includes(lower) || i.location.toLowerCase().includes(lower),
        );
        if (match && store.layout.rectsById[match.id]) {
          const r = store.layout.rectsById[match.id];
          targetX = r.x + r.width / 2;
          targetY = r.y + r.height / 2;
        }
      }

      const targetScale = scale ?? store.camera.scale;
      const decision = commandBus.dispatch(
        'ai_mcp',
        'CAMERA_GLIDE',
        () => {
          store.requestCameraGlide({
            x: store.viewport.width / 2 - targetX * targetScale,
            y: store.viewport.height / 2 - targetY * targetScale,
            scale: targetScale,
            source: 'ai_mcp',
            durationMs: 520,
            arcZoom: true,
          });
        },
        { worldX: targetX, worldY: targetY, scale: targetScale, region },
      );

      return { ok: decision.accepted, reason: decision.reason };
    },

    zoom_to_lod({ itemId, lod }) {
      const store = useOasisStore.getState();
      const rect = store.layout.rectsById[itemId];
      if (!rect) {
        return { ok: false, reason: `Item "${itemId}" not found in active layout` };
      }

      const targetScale = LOD_TARGET_SCALES[lod];
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;

      const decision = commandBus.dispatch(
        'ai_mcp',
        'ZOOM_TO_LOD',
        () => {
          store.requestCameraGlide({
            x: store.viewport.width / 2 - cx * targetScale,
            y: store.viewport.height / 2 - cy * targetScale,
            scale: targetScale,
            source: 'ai_mcp',
            durationMs: 480,
          });
          if (lod >= 3) {
            store.setFocusedItem(itemId, lod === 4 ? 4 : 3);
          } else {
            store.setFocusedItem(null);
          }
        },
        { itemId, lod },
      );

      return { ok: decision.accepted, reason: decision.reason };
    },

    search_mosaic({ query, mode }) {
      const store = useOasisStore.getState();
      const intent = parse4DSearchIntent(query);

      commandBus.dispatch(
        'ai_mcp',
        'SEARCH',
        () => {
          if (mode) store.setSearchMode(mode);
          store.setSearchQuery(query);
          store.applyParsedIntent(intent);
          if (intent.spatialBounds.suggestedYAxis) {
            store.setYAxis(intent.spatialBounds.suggestedYAxis);
          }
          store.pushNotification({
            title: 'MCP: 4D Mosaic Search',
            body: `Executed "${query}" (${mode ?? store.searchMode} mode)`,
            channel: 'mcp',
          });
        },
        { query, mode },
      );

      return { ok: true, matchedCount: useOasisStore.getState().layout.matchedCount };
    },

    pin_to_trip({ itemId }) {
      const store = useOasisStore.getState();
      const item = store.items.find((i) => i.id === itemId);
      if (!item) {
        return { ok: false, reason: `Item "${itemId}" not found` };
      }
      const tier = item.liveInventory.tiers[0];
      const decision = commandBus.dispatch(
        'ai_mcp',
        'PIN_TO_TRIP',
        () => {
          store.pinToTrip({
            itemId: item.id,
            title: item.title,
            vertical: item.vertical,
            location: item.location,
            region: item.region,
            imageUrl: item.imageUrl,
            tierName: tier.name,
            adults: 2,
            children: 0,
            checkIn: '2027-03-14',
            checkOut: '2027-03-19',
            refundable: true,
            price: item.price,
            effectiveCost: item.effectiveCost,
          });
          store.pushNotification({
            title: 'MCP: Pinned to Trip Dock',
            body: `Added ${item.title} ($${item.effectiveCost.toLocaleString()} net)`,
            channel: 'mcp',
          });
        },
        { itemId },
      );
      return { ok: decision.accepted, reason: decision.reason };
    },

    guide_highlight({ callouts }) {
      const now = Date.now();
      const formatted: GuideCallout[] = callouts.map((c, idx) => ({
        id: `mcp-guide-${now}-${idx}`,
        itemId: c.itemId,
        label: c.label,
        note: c.note,
        createdAt: now,
      }));
      useOasisStore.getState().setGuideCallouts(formatted);
      return { ok: true, count: formatted.length };
    },

    clear_guide() {
      useOasisStore.getState().clearGuideCallouts();
      return { ok: true };
    },

    get_visible_tiles() {
      const st = useOasisStore.getState();
      const viewMinX = -st.camera.x / st.camera.scale;
      const viewMinY = -st.camera.y / st.camera.scale;
      const viewMaxX = (st.viewport.width - st.camera.x) / st.camera.scale;
      const viewMaxY = (st.viewport.height - st.camera.y) / st.camera.scale;
      const itemsById = new Map(st.items.map((i) => [i.id, i]));

      const out: Array<{
        id: string;
        title: string;
        price: number;
        effectiveCost: number;
        rank: number;
        lod: LodLevel;
      }> = [];

      for (const rect of Object.values(st.layout.rectsById)) {
        if (
          rect.x + rect.width >= viewMinX &&
          rect.x <= viewMaxX &&
          rect.y + rect.height >= viewMinY &&
          rect.y <= viewMaxY
        ) {
          const item = itemsById.get(rect.id);
          if (!item) continue;
          out.push({
            id: item.id,
            title: item.title,
            price: item.price,
            effectiveCost: item.effectiveCost,
            rank: rect.rank,
            lod: st.lod,
          });
        }
      }

      return out.sort((a, b) => a.rank - b.rank);
    },

    set_trip_dna({ tripDna }) {
      let res: { ok: boolean; errors: string[] } = { ok: false, errors: ['Blocked by commandBus'] };
      const decision = commandBus.dispatch(
        'ai_mcp',
        'UI_TOGGLE',
        () => {
          res = useOasisStore.getState().setTripDna(tripDna);
          if (res.ok) {
            useOasisStore.getState().pushNotification({
              title: 'MCP: Trip DNA Updated',
              body: `Velocity: ${tripDna.velocityMode} · Traits: ${tripDna.activeTraits.join(', ') || 'none'}`,
              channel: 'mcp',
            });
          }
        },
        { tripDna },
      );
      return decision.accepted ? res : { ok: false, errors: [decision.reason ?? 'Preempted'] };
    },
  };
}

declare global {
  interface Window {
    __OASIS_MCP__?: OasisMcpBridge;
  }
}

export function installMcpBridge(): () => void {
  const bridge = createOasisMcpBridge();
  if (typeof window !== 'undefined') {
    window.__OASIS_MCP__ = bridge;

    const onCustomAction = (e: Event) => {
      const detail = (e as CustomEvent<{ tool: keyof OasisMcpBridge; args?: unknown }>).detail;
      if (!detail || !detail.tool || typeof bridge[detail.tool] !== 'function') return;
      (bridge[detail.tool] as (arg: unknown) => unknown)(detail.args);
    };

    window.addEventListener('oasis:mcp', onCustomAction);

    // Forward Electron main-process MCP server JSON-RPC calls into window.__OASIS_MCP__
    const unsubscribeDesktopMcp = window.oasisDesktop?.mcp.onToolCall(({ callId, tool, args }) => {
      try {
        const fn = bridge[tool as keyof OasisMcpBridge] as ((a: unknown) => unknown) | undefined;
        if (typeof fn !== 'function') {
          window.oasisDesktop?.mcp.sendToolResult({
            callId,
            ok: false,
            error: `Unknown tool: ${tool}`,
          });
          return;
        }
        const result = fn(args);
        window.oasisDesktop?.mcp.sendToolResult({ callId, ok: true, result });
      } catch (err) {
        window.oasisDesktop?.mcp.sendToolResult({
          callId,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });

    return () => {
      window.removeEventListener('oasis:mcp', onCustomAction);
      unsubscribeDesktopMcp?.();
      delete window.__OASIS_MCP__;
    };
  }
  return () => {};
}
