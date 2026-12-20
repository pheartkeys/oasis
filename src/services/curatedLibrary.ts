export interface ClosingRoomBookmark {
  id: string;
  label: string;
  description: string;
  mode: 'grid_neighborhood' | 'compare_matrix';
  itemIds: string[];
  targetScale?: number;
}

export const DEFAULT_CURATED_PREFERRED_IDS: readonly string[] = [
  'mvc-maui-ocean-club',
  'hero-alaskan-glacier-cruise',
  'hero-overwater-bungalow',
  'hero-manhattan-hotel',
  'mvc-ko-olina-beach-club',
];

export const DEFAULT_CLOSING_ROOM_BOOKMARKS: ClosingRoomBookmark[] = [
  {
    id: 'bm-maui-villa-split',
    label: 'Option 1: Maui MVC Villa Split-Stay',
    description: 'Focus client walkthrough on Ring 1 Maui Ocean Club + surrounding 4–6 neighborhood.',
    mode: 'grid_neighborhood',
    itemIds: ['mvc-maui-ocean-club', 'hero-overwater-bungalow'],
  },
  {
    id: 'bm-compare-villa-vs-cruise',
    label: 'Option 2: Side-by-Side Villa vs. Glacier Suite',
    description: 'Open Compare Workbench for live closing decision & client Tie-Breaker Poll.',
    mode: 'compare_matrix',
    itemIds: ['mvc-maui-ocean-club', 'hero-alaskan-glacier-cruise'],
  },
  {
    id: 'bm-compare-luxury-trio',
    label: 'Option 3: 3-Way Luxury Showcase',
    description: 'Compare Maui Villa, Overwater Bungalow, and Manhattan Penthouse side by side.',
    mode: 'compare_matrix',
    itemIds: ['mvc-maui-ocean-club', 'hero-overwater-bungalow', 'hero-manhattan-hotel'],
  },
];

export function clampAgencySalienceBoost(boost: number): number {
  return Number(Math.max(1.15, Math.min(1.6, boost)).toFixed(2));
}
