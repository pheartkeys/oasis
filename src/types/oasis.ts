import type {
  AttributionChip,
  PortfolioRole,
  SaliencePolicyVector,
} from '../intelligence/salienceCompiler';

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

export type VillaLayoutType = 'Studio' | '1BR' | '2BR Lock-Off';

export interface AboundVillaMetadata {
  villaLayouts: VillaLayoutType[];
  sunThuPtsPerNight: number;
  friSatPtsPerNight: number;
  marginalTaxPerNight: number;
  cashRackRateFriSat: number;
  nearbyBonvoyHotelName: string;
  nearbyBonvoyPtsPerNight: number;
  homeResortBrand: 'MVC' | 'Sheraton' | 'Westin' | 'Ritz-Carlton Club';
}

export interface BonvoyBridgeMetadata {
  pointsPerNight: number;
  fifthNightFreeEligible: boolean;
  eliteBreakfastIncluded: boolean;
  brand: string;
}

export interface DateFlexPoint {
  offsetDays: number;
  label: string;
  price: number;
}

export interface MiniMapAnchorData {
  centerLabel: string;
  walkMin: number;
  transitMin: number;
  driveMin: number;
  anchorX: number; // 0..100
  anchorY: number; // 0..100
  pois: Array<{ name: string; x: number; y: number; kind: 'transit' | 'dining' | 'landmark' }>;
}

export interface TraitPhysicsSpecs {
  wifiMbps: number;
  workspaceType: string;
  stepFreeClearanceIn: number;
  rollInShower: boolean;
  petPolicy: string;
  petMaxLbs: number;
}

export interface SpatialFloorplanZone {
  id: string;
  label: string;
  dimensions: string;
  highlight: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpatialFloorplanSchema {
  kind: 'villa_floorplan' | 'aircraft_cabin' | 'cruise_deck' | 'hotel_suite';
  title: string;
  zones: SpatialFloorplanZone[];
}

export interface TravelItem {
  id: string;
  title: string;
  vertical: Vertical;
  ring?: 1 | 2 | 3;
  aboundVilla?: AboundVillaMetadata;
  bonvoyBridge?: BonvoyBridgeMetadata;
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
  galleryUrls?: string[];
  panoramaUrl: string;
  fallbackGradient: string;
  specs: ItemSpecs;
  dateFlexCurve?: DateFlexPoint[];
  miniMap?: MiniMapAnchorData;
  traitPhysics?: TraitPhysicsSpecs;
  floorplan?: SpatialFloorplanSchema;
  hotspots: PanoramaHotspot[];
  liveInventory: LiveInventory;
  isHero?: boolean;
  isSocialImport?: boolean;
  sourceAttribution?: string;
}

export type VelocityMode = 'crisis_triage' | 'express' | 'campaign';

export type ScarcityAnchor =
  | 'club_or_villa_window'
  | 'award_flight_or_pet_quota'
  | 'hard_event_or_permit'
  | 'multi_origin_convergence'
  | 'standard_balanced';

export type TripTrait =
  | 'vacation_ownership'
  | 'points_loyalty'
  | 'group_mediation'
  | 'bleisure_corporate'
  | 'accessibility_care_family'
  | 'pets_cargo_gear'
  | 'hard_anchor_crisis'
  | 'advisor_pro';

export type CanvasScope = 'open_market_plus_member' | 'member_portfolio_only';

export type AboundTier =
  | 'Owner'
  | 'Select'
  | 'Executive'
  | 'Presidential'
  | 'Chairmans_Club'
  | 'Reserve'
  | 'Pinnacle';

export interface PartnerPointBuckets {
  holdingAccount?: number;
  bankedExpiring?: number;
  currentUseYear?: number;
  borrowableNextYear?: number;
  enrolledWeeksAvailable?: number;
  hotelLoyaltyPoints?: number;
}

export interface PartnerOverlayState {
  overlayId: string;
  memberTier: string;
  linkedHotelTier?: string;
  useYearEnd?: string;
  pointBuckets?: PartnerPointBuckets;
  canvasScope: CanvasScope;
}

export interface TripDnaState {
  velocityMode: VelocityMode;
  scarcityAnchor: ScarcityAnchor;
  activeTraits: TripTrait[];
  partnerOverlays?: PartnerOverlayState[];
  tripConstitution: {
    goals: string[];
    /** Normalized 0.0 (Slow/Restorative) to 1.0 (Packed/Bucket-List) per trait-dna-schema.json */
    pace: number;
  };
}

export interface CalendarBusyWindow {
  id: string;
  summary: string;
  startDate: string;
  endDate: string;
}

export interface LoyaltyWalletState {
  cards: string[];
  hotelStatus: string;
  airlineStatus: string;
  freeNightAwards: number;
  annualCreditsRemaining: number;
  pointsBalance: number;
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
  attributions?: AttributionChip[];
  portfolioRole?: PortfolioRole;
  isFeasible?: boolean;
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
  splitStayOption?: 'pure_club_points' | 'same_resort_cash_bridge' | 'bonvoy_weekend_bridge';
  clubPointsUsed?: number;
  bonvoyPointsUsed?: number;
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
  canvasScope?: CanvasScope;
  partnerOverlayActive?: boolean;
  consensusViewMode?: 'group' | 'my';
  votesByItem?: Record<string, { upvotes: string[]; vetoes: string[] }>;
  participantCount?: number;
  anonymousMaxPriceCap?: number | null;
  hiddenSurpriseItemIds?: string[];
  saliencePolicy?: SaliencePolicyVector;
  viewMode?: ViewMode;
  onTripUrgencyByItemId?: Record<string, number>;
  curatedLibraryIds?: string[];
  agencySalienceBoost?: number;
  tileWidth?: number;
  tileHeight?: number;
  gutter?: number;
  itemsPerTile?: number;
}

export interface PersistedTripRoomRecord {
  id: string;
  title: string;
  mode: ViewMode;
  axisConfig: { xAxis: AxisKey; yAxis: AxisKey; effectiveCostMode: boolean };
  sharedFilters: { searchQuery: string; searchMode: SearchMode; scopedRegion: string | null };
  tripDna: TripDnaState;
  updatedAt: number;
}

export interface PersistedTravelerProfile {
  userId: string;
  role: 'organizer' | 'editor' | 'viewer' | 'advisor';
  hardConstraints: Record<string, unknown>;
  softPreferences: Record<string, unknown>;
  loyaltyProfiles: LoyaltyWalletState;
  updatedAt: number;
}

export interface PersistedTripSegmentRecord {
  segmentId: string;
  roomId: string;
  itemId: string;
  type: Vertical;
  status: 'pinned' | 'held' | 'confirmed' | 'disrupted';
  pnr?: string;
  pricing: {
    price: number;
    effectiveCost: number;
    tierName: string;
    adults: number;
    children: number;
    checkIn: string;
    checkOut: string;
    refundable: boolean;
    title: string;
    location: string;
    region: string;
    imageUrl: string;
    splitStayMode?: string;
    clubPointsUsed?: number;
    bonvoyPointsUsed?: number;
  };
  commsLog: Array<{ timestamp: number; channel: string; note: string }>;
  updatedAt: number;
}

export interface PersistedTripWorkspaceRecord {
  tripId: string;
  userId: string;
  title: string;
  destination: string;
  dates: string;
  roomId: string;
  snapshot: Record<string, unknown>;
  updatedAt: number;
}

export interface OasisDesktopBridge {
  isDesktop: true;
  platform: string;
  db: {
    getRoom: (roomId: string) => Promise<PersistedTripRoomRecord | null>;
    upsertRoom: (room: PersistedTripRoomRecord) => Promise<{ ok: boolean }>;
    listSegments: (roomId: string) => Promise<PersistedTripSegmentRecord[]>;
    upsertSegment: (segment: PersistedTripSegmentRecord) => Promise<{ ok: boolean }>;
    deleteSegment: (segmentId: string) => Promise<{ ok: boolean }>;
    getProfile: (userId: string) => Promise<PersistedTravelerProfile | null>;
    upsertProfile: (profile: PersistedTravelerProfile) => Promise<{ ok: boolean }>;
    appendTelemetry?: (event: {
      id: string;
      eventType: string;
      payload: Record<string, unknown>;
      createdAt: number;
    }) => Promise<{ ok: boolean }>;
    listTelemetry?: (limit?: number) => Promise<
      Array<{ id: string; eventType: string; payload: Record<string, unknown>; createdAt: number }>
    >;
    listWorkspaces?: (userId?: string) => Promise<PersistedTripWorkspaceRecord[]>;
    upsertWorkspace?: (ws: PersistedTripWorkspaceRecord) => Promise<{ ok: boolean }>;
    deleteWorkspace?: (tripId: string) => Promise<{ ok: boolean }>;
  };
  skills: {
    listFiles: () => Promise<string[]>;
    readFile: (relativePath: string) => Promise<string | null>;
  };
  mcp: {
    getServerInfo: () => Promise<{ url: string; tools: string[] }>;
    onToolCall: (
      handler: (payload: { callId: string; tool: string; args: Record<string, unknown> }) => void,
    ) => () => void;
    sendToolResult: (payload: {
      callId: string;
      ok: boolean;
      result?: unknown;
      error?: string;
    }) => void;
  };
  ai?: {
    detectDrivers: () => Promise<unknown>;
    listAccounts: () => Promise<unknown>;
    addAccount: (req: unknown) => Promise<unknown>;
    setApiKey: (req: unknown) => Promise<unknown>;
    setPoolStrategy: (req: unknown) => Promise<unknown>;
    setRoleRoute: (req: unknown) => Promise<unknown>;
    assembleSkill: (tripDna: TripDnaState) => Promise<unknown>;
    classifyTripDna: (query: string, currentDna: TripDnaState) => Promise<TripDnaState>;
    hydrateLiveOffer?: (itemId: string) => Promise<unknown>;
  };
  scout?: {
    fetchReadOnly: (url: string) => Promise<{
      ok: boolean;
      url: string;
      domain: string;
      html: string;
      title: string;
      blockedReason?: string;
      durationMs: number;
    }>;
  };
  share?: {
    onIncomingShare: (
      handler: (payload: { url?: string; text?: string; channel?: string; sender?: string }) => void,
    ) => () => void;
  };
  diagnostics?: {
    runLiveHealthCheck: () => Promise<{
      byos: {
        checkedAt: number;
        runtime: string;
        liveCount: number;
        providers: Array<{
          provider: string;
          displayName: string;
          mode: 'live_connected' | 'sandbox_fallback';
          binaryInstalled: boolean;
          version?: string;
          latencyMs: number;
          detail: string;
        }>;
      };
      suppliers: {
        checkedAt: number;
        duffel: { mode: 'live_connected' | 'sandbox_fallback'; configured: boolean; latencyMs: number; detail: string };
        googleMapsGrounding: { mode: 'live_connected' | 'sandbox_fallback'; configured: boolean; latencyMs: number; detail: string };
      };
    }>;
  };
  director?: {
    onToggleShowcase: (handler: () => void) => () => void;
  };
}

declare global {
  interface Window {
    oasisDesktop?: OasisDesktopBridge;
  }
}
