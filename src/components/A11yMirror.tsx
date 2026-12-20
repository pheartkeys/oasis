import { useMemo } from 'react';
import { LOD_LABELS } from '../core/lod';
import { useOasisStore } from '../store/oasisStore';
import type { TravelItem } from '../types/oasis';

/**
 * Mirrored Semantic Accessibility Tree (Visible Tiles Only):
 * Maintains a lightweight, synchronized ARIA grid for currently visible tiles so
 * OS accessibility tools and Skydive / Freefall desktop agents can inspect and
 * act on cards deterministically without fragile pixel-scraping vision loops.
 */
export function A11yMirror() {
  const layout = useOasisStore((s) => s.layout);
  const items = useOasisStore((s) => s.items);
  const camera = useOasisStore((s) => s.camera);
  const viewport = useOasisStore((s) => s.viewport);
  const lod = useOasisStore((s) => s.lod);
  const effectiveCostMode = useOasisStore((s) => s.effectiveCostMode);
  const setFocusedItem = useOasisStore((s) => s.setFocusedItem);
  const requestCameraGlide = useOasisStore((s) => s.requestCameraGlide);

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
        list.push({
          id: item.id,
          title: item.title,
          location: item.location,
          price: effectiveCostMode ? item.effectiveCost : item.price,
          rank: rect.rank,
          centerX: rect.x + rect.width / 2,
          centerY: rect.y + rect.height / 2,
          reason: rect.scoreReasons[0] ?? '',
        });
      }
    }

    return list.sort((a, b) => a.rank - b.rank).slice(0, 48);
  }, [camera.scale, camera.x, camera.y, effectiveCostMode, itemsById, layout.tiles, viewport.height, viewport.width]);

  return (
    <div
      role="grid"
      aria-label={`Oasis 4D Spatial Mosaic — ${visibleEntries.length} visible tiles at ${LOD_LABELS[lod].short}`}
      aria-rowcount={1}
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
            aria-label={`${entry.title}, ${entry.location}, $${entry.price.toLocaleString()}, priority rank ${entry.rank}, ${LOD_LABELS[lod].short}${entry.reason ? `, ${entry.reason}` : ''}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                const targetScale = 2.45;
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
            {entry.title} — ${entry.price.toLocaleString()} (Rank #{entry.rank})
          </div>
        ))}
      </div>
    </div>
  );
}
