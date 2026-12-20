import { useMemo } from 'react';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import type { TravelItem } from '../types/oasis';

/**
 * Mirrored Semantic Accessibility Tree (Visible Tiles Only):
 * Maintains a lightweight, synchronized ARIA grid for currently visible tiles exposing
 * 6-stage LOD tier, vote counts, and active polls so Skydive / Freefall desktop agents
 * can inspect cards deterministically without fragile pixel-scraping vision loops.
 */
export function A11yMirror() {
  const layout = useOasisStore((s) => s.layout);
  const items = useOasisStore((s) => s.items);
  const camera = useOasisStore((s) => s.camera);
  const viewport = useOasisStore((s) => s.viewport);
  const lodStage = useOasisStore((s) => s.lodStage);
  const viewMode = useOasisStore((s) => s.viewMode);
  const advisorSubView = useOasisStore((s) => s.advisorSubView);
  const activeDisruption = useOasisStore((s) => s.activeDisruption);
  const offlineMode = useOasisStore((s) => s.offlineMode);
  const advisorPortfolioTrips = useOasisStore((s) => s.advisorPortfolioTrips);
  const effectiveCostMode = useOasisStore((s) => s.effectiveCostMode);
  const setFocusedItem = useOasisStore((s) => s.setFocusedItem);
  const requestCameraGlide = useOasisStore((s) => s.requestCameraGlide);

  const votesByItem = useMultiplayerStore((s) => s.votesByItem);
  const pollsByItem = useMultiplayerStore((s) => s.pollsByItem);

  const itemsById = useMemo(() => {
    const m = new Map<string, TravelItem>();
    for (const item of items) m.set(item.id, item);
    return m;
  }, [items]);

  const visibleEntries = useMemo(() => {
    const viewMinX = -camera.x / camera.scale;
    const viewMinY = -camera.y / camera.scale;
    const viewMaxX = (viewport.width - camera.x) / camera.scale;
    const viewMaxY = (viewport.height - camera.y) / camera.scale;

    const list: Array<{
      id: string;
      title: string;
      location: string;
      price: number;
      rank: number;
      centerX: number;
      centerY: number;
      reason: string;
      portfolioRole: string;
      upvotes: number;
      vetoes: number;
      pollSummary: string;
      qrPass: string;
    }> = [];

    for (const tile of layout.tiles) {
      if (
        tile.originX + tile.width < viewMinX ||
        tile.originX > viewMaxX ||
        tile.originY + tile.height < viewMinY ||
        tile.originY > viewMaxY
      ) {
        continue;
      }
      for (const rect of tile.items) {
        if (
          rect.x + rect.width < viewMinX ||
          rect.x > viewMaxX ||
          rect.y + rect.height < viewMinY ||
          rect.y > viewMaxY
        ) {
          continue;
        }
        const item = itemsById.get(rect.id);
        if (!item) continue;
        const vote = votesByItem[item.id];
        const activePoll = pollsByItem[item.id]?.[0];
        list.push({
          id: item.id,
          title: item.title,
          location: item.location,
          price: effectiveCostMode ? item.effectiveCost : item.price,
          rank: rect.rank,
          centerX: rect.x + rect.width / 2,
          centerY: rect.y + rect.height / 2,
          reason: rect.scoreReasons[0] ?? '',
          portfolioRole: rect.portfolioRole ?? 'core_fit',
          upvotes: vote?.upvotes.length ?? 0,
          vetoes: vote?.vetoes.length ?? 0,
          pollSummary: activePoll ? `active poll: ${activePoll.question}` : '',
          qrPass: viewMode === 'on_trip' ? `QR-${item.id.slice(0, 6).toUpperCase()}` : '',
        });
      }
    }

    return list.sort((a, b) => a.rank - b.rank).slice(0, 48);
  }, [
    camera.scale,
    camera.x,
    camera.y,
    effectiveCostMode,
    itemsById,
    layout.tiles,
    pollsByItem,
    viewport.height,
    viewport.width,
    viewMode,
    votesByItem,
  ]);

  const missionAlerts = useMemo(
    () =>
      viewMode === 'advisor_pro' && advisorSubView === 'mission_control'
        ? advisorPortfolioTrips
            .filter((t) => t.severity !== 'on_time')
            .sort((a, b) => b.urgencyWeight - a.urgencyWeight)
        : [],
    [advisorPortfolioTrips, advisorSubView, viewMode],
  );

  return (
    <div
      role="grid"
      aria-label={`Oasis 4D Spatial Mosaic (${viewMode}${offlineMode ? ' · offline cached' : ''}) — ${visibleEntries.length} visible tiles at ${lodStage}${activeDisruption ? ` · Active Disruption: ${activeDisruption.headline}` : ''}`}
      aria-rowcount={1 + (missionAlerts.length > 0 ? 1 : 0)}
      aria-colcount={visibleEntries.length}
      className="pointer-events-none fixed left-0 top-0 h-px w-px overflow-hidden opacity-[0.001]"
    >
      <div role="row">
        {visibleEntries.map((entry, idx) => (
          <div
            key={entry.id}
            role="gridcell"
            tabIndex={idx === 0 ? 0 : -1}
            data-a11y-item-id={entry.id}
            aria-label={`${entry.title}, ${entry.location}, $${entry.price.toLocaleString()}, priority rank ${entry.rank}, role ${entry.portfolioRole}, ${lodStage}, ${entry.upvotes} upvotes, ${entry.vetoes} vetoes${entry.qrPass ? `, offline pass ${entry.qrPass}` : ''}${entry.pollSummary ? `, ${entry.pollSummary}` : ''}${entry.reason ? `, ${entry.reason}` : ''}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                const targetScale = 2.75;
                requestCameraGlide({
                  x: viewport.width / 2 - entry.centerX * targetScale,
                  y: viewport.height / 2 - entry.centerY * targetScale,
                  scale: targetScale,
                  source: 'human',
                  durationMs: 360,
                });
                setFocusedItem(entry.id, 3);
              }
            }}
          >
            {entry.title} — ${entry.price.toLocaleString()} ({lodStage}, Rank #{entry.rank})
          </div>
        ))}
      </div>
      {missionAlerts.length > 0 && (
        <div role="row" aria-label="Mission Control Duty of Care Alerts">
          {missionAlerts.map((alert) => (
            <div
              key={alert.tripId}
              role="gridcell"
              data-a11y-mission-id={alert.tripId}
              aria-label={`Mission Control ${alert.severity}: ${alert.clientName} in ${alert.destination}, urgency ${alert.urgencyWeight.toFixed(1)}, ${alert.disruptionHeadline ?? alert.nextEventLabel}, autopilot ${alert.stagedRecovery.approvalState}`}
            >
              {alert.clientName} — {alert.severity}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
