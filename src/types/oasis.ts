export type Vertical =
  | 'resort'
  | 'hotel'
  | 'cruise'
  | 'private_jet'
  | 'airbnb_cabin'
  | 'experience';

export type AxisKey =
  | 'price'
  | 'effectiveCost'
  | 'rating'
  | 'durationHours'
  | 'avgTempF'
  | 'distanceToCenterMi';

export type LodLevel = 0 | 1 | 2 | 3 | 4;

export type ViewMode = 'planning' | 'on_trip' | 'advisor_pro';

export type SearchMode = 'reflow' | 'spotlight';

export type TripGoal =
  | 'Anniversary'
  | 'Culinary'
  | 'Digital Detox'
  | 'Adventure'
  | 'Wellness & Spa'
  | 'Nightlife & Energy'
  | 'Family Bonding'
  | 'Client Hosting';

export interface PanoramaHotspot {
  id: string;
  label: string;
  detail: string;
  xPct: number;
  yPct: number;
}

export interface InventoryTier {
  id: string;
  name: string;
  priceDelta: number;
  perks: string[];
  remaining: number;
}

export interface LiveInventory {
  tiers: InventoryTier[];
  refundableAvailable: boolean;
  refundableSurchargePct: number;
  availabilityCount: number;
  conciergeName: string;
  conciergePhone: string;
}

export interface ItemSpecs {
  maxGuests: number;
  bedrooms?: number;
  sqft?: number;
  vesselOrAircraft?: string;
  directFlight?: boolean;
  style: string;
  priceHistory: number[];
  commissionPct: number;
  consortiumPerk?: string;
  onTripTimeWindow: string;
  onTripStatus: 'On Time' | 'Boarding Soon' | 'Confirmed' | 'Weather Watch' | 'VIP Ready';
  onTripCountdownMin: number;
  qrPassCode: string;
  localTaxiAddress: string;
}

export interface TravelItem {
  id: string;
  title: string;
  vertical: Vertical;
  location: string;
  region: string;
  price: number;
  effectiveCost: number;
  rating: number;
  durationHours: number;
  avgTempF: number;
  distanceToCenterMi: number;
  basePriority: number;
  goalTags: TripGoal[];
  perkBadges: string[];
  summary: string;
  imageUrl: string;
  panoramaUrl: string;
  fallbackGradient: string;
  specs: ItemSpecs;
  hotspots: PanoramaHotspot[];
  liveInventory: LiveInventory;
  isHero?: boolean;
  isSocialImport?: boolean;
  sourceAttribution?: string;
}

export interface TripConstitution {
  goals: TripGoal[];
  pace: number; // 0 = Slow / Restorative, 100 = Packed / Bucket-List
}

export interface ParsedSearchFilters {
  verticals?: Vertical[];
  maxPrice?: number;
  minPrice?: number;
  minTempF?: number;
  minRating?: number;
  maxDurationHours?: number;
  directFlight?: boolean;
  guests?: number;
  regionOrLocation?: string;
  styleKeyword?: string;
}

export interface SpatialBoundsIntent {
  suggestedXAxis?: AxisKey;
  suggestedYAxis?: AxisKey;
  targetXMax?: number;
  targetXMin?: number;
  targetYMin?: number;
  targetYMax?: number;
}

export interface ParsedSearchIntent {
  rawQuery: string;
  filters: ParsedSearchFilters;
  spatialBounds: SpatialBoundsIntent;
  semanticKeywords: string[];
  chips: SearchChip[];
}

export interface SearchChip {
  id: string;
  kind: 'filter' | 'spatial' | 'semantic';
  label: string;
  key: string;
}

export interface LayoutRect {
  id: string;
  tileX: number;
  tileY: number;
  /** Visual card bounds (inset by gutter/2 on each edge) */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Exact full tessellation cell bounds (sum of cell areas === tile area) */
  cellX: number;
  cellY: number;
  cellWidth: number;
  cellHeight: number;
  priorityScore: number;
  scoreReasons: string[];
  rank: number;
  matchesSearch: boolean;
}

export interface TileChunk {
  key: string;
  tileX: number;
  tileY: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
  items: LayoutRect[];
}

export interface AxisBreakpoint {
  index: number;
  pixelStart: number;
  pixelEnd: number;
  minValue: number;
  maxValue: number;
}

export interface TreemapLayoutResult {
  requestId: number;
  tiles: TileChunk[];
  rectsById: Record<string, LayoutRect>;
  worldWidth: number;
  worldHeight: number;
  cols: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
  gutter: number;
  xBreakpoints: AxisBreakpoint[];
  yBreakpoints: AxisBreakpoint[];
  totalItems: number;
  matchedCount: number;
}

export interface CameraState {
  x: number;
  y: number;
  scale: number;
}

export interface TripDockSegment {
  segmentId: string;
  itemId: string;
  title: string;
  vertical: Vertical;
  location: string;
  region: string;
  imageUrl: string;
  tierName: string;
  adults: number;
  children: number;
  checkIn: string;
  checkOut: string;
  refundable: boolean;
  price: number;
  effectiveCost: number;
  status: 'pinned' | 'held' | 'confirmed';
  pnr?: string;
}

export interface GuideCallout {
  id: string;
  itemId: string;
  label: string;
  note: string;
  createdAt: number;
}

export interface ConciergeNotification {
  id: string;
  title: string;
  body: string;
  channel: 'voice' | 'sms' | 'system' | 'mcp';
  timestamp: number;
}

export interface TreemapWorkerRequest {
  requestId: number;
  items: TravelItem[];
  xAxis: AxisKey;
  yAxis: AxisKey;
  effectiveCostMode: boolean;
  searchMode: SearchMode;
  parsedIntent: ParsedSearchIntent | null;
  constitution: TripConstitution;
  scopedRegion: string | null;
  tileWidth?: number;
  tileHeight?: number;
  gutter?: number;
  itemsPerTile?: number;
}
