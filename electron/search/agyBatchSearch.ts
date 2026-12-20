import type { TravelItem, TripGoal, Vertical } from '../../src/types/oasis';

export interface LocationAnchor {
  query: string;
  cityName: string;
  regionName: string;
  country: string;
  lat: number;
  lng: number;
  radiusKm: number;
  transitIsochroneMins: number;
  defaultTempF: number;
  geohashPrefix: string;
  resolvedInMs: number;
}

interface AnchorSeed {
  keys: string[];
  cityName: string;
  regionName: string;
  country: string;
  lat: number;
  lng: number;
  defaultTempF: number;
  geohashPrefix: string;
}

const KNOWN_ANCHORS: AnchorSeed[] = [
  { keys: ['maui', 'hawaii', 'kaanapali', 'wailea', 'oahu', 'honolulu'], cityName: 'Maui', regionName: 'Hawaii', country: 'USA', lat: 20.916, lng: -156.695, defaultTempF: 81, geohashPrefix: '8e8s' },
  { keys: ['lisbon', 'portugal', 'cascais', 'algarve'], cityName: 'Lisbon', regionName: 'Portugal', country: 'Portugal', lat: 38.722, lng: -9.139, defaultTempF: 74, geohashPrefix: 'eyck' },
  { keys: ['amalfi', 'positano', 'ravello', 'capri', 'italy'], cityName: 'Amalfi Coast', regionName: 'Amalfi', country: 'Italy', lat: 40.634, lng: 14.602, defaultTempF: 78, geohashPrefix: 'sr2y' },
  { keys: ['tokyo', 'shibuya', 'shinjuku', 'japan'], cityName: 'Tokyo', regionName: 'Japan', country: 'Japan', lat: 35.676, lng: 139.65, defaultTempF: 68, geohashPrefix: 'xn76' },
  { keys: ['kyoto', 'osaka'], cityName: 'Kyoto', regionName: 'Japan', country: 'Japan', lat: 35.011, lng: 135.768, defaultTempF: 67, geohashPrefix: 'xn0u' },
  { keys: ['paris', 'france'], cityName: 'Paris', regionName: 'France', country: 'France', lat: 48.856, lng: 2.352, defaultTempF: 66, geohashPrefix: 'u09t' },
  { keys: ['london', 'uk', 'mayfair'], cityName: 'London', regionName: 'United Kingdom', country: 'UK', lat: 51.507, lng: -0.127, defaultTempF: 62, geohashPrefix: 'gcpv' },
  { keys: ['santorini', 'greece', 'mykonos', 'athens'], cityName: 'Santorini', regionName: 'Greece', country: 'Greece', lat: 36.393, lng: 25.461, defaultTempF: 79, geohashPrefix: 'swbb' },
  { keys: ['aspen', 'vail', 'park city', 'colorado', 'utah', 'ski'], cityName: 'Park City & Aspen', regionName: 'Mountain West', country: 'USA', lat: 40.646, lng: -111.498, defaultTempF: 36, geohashPrefix: '9x0x' },
  { keys: ['queenstown', 'new zealand'], cityName: 'Queenstown', regionName: 'New Zealand', country: 'New Zealand', lat: -45.031, lng: 168.662, defaultTempF: 61, geohashPrefix: 'pxf6' },
  { keys: ['maldives', 'bora bora', 'beach', 'tropical', 'warm'], cityName: 'Maldives Atolls', regionName: 'Indian Ocean', country: 'Maldives', lat: 3.202, lng: 73.22, defaultTempF: 85, geohashPrefix: 't8b2' },
  { keys: ['cabo', 'cancun', 'tulum', 'mexico', 'riviera'], cityName: 'Los Cabos', regionName: 'Mexico', country: 'Mexico', lat: 22.89, lng: -109.916, defaultTempF: 82, geohashPrefix: '9er8' },
  { keys: ['manhattan', 'new york', 'nyc'], cityName: 'Manhattan', regionName: 'New York', country: 'USA', lat: 40.758, lng: -73.985, defaultTempF: 65, geohashPrefix: 'dr5r' },
  { keys: ['vegas', 'las vegas', 'scottsdale', 'arizona'], cityName: 'Las Vegas & Scottsdale', regionName: 'Southwest', country: 'USA', lat: 36.114, lng: -115.172, defaultTempF: 84, geohashPrefix: '9qqj' },
  { keys: ['alaska', 'juneau', 'glacier', 'cruise'], cityName: 'Juneau & Inside Passage', regionName: 'Alaska', country: 'USA', lat: 58.301, lng: -134.419, defaultTempF: 54, geohashPrefix: 'b73f' },
  { keys: ['bali', 'ubud', 'indonesia'], cityName: 'Bali', regionName: 'Indonesia', country: 'Indonesia', lat: -8.409, lng: 115.188, defaultTempF: 84, geohashPrefix: 'qw3w' },
  { keys: ['barcelona', 'madrid', 'spain'], cityName: 'Barcelona', regionName: 'Spain', country: 'Spain', lat: 41.387, lng: 2.168, defaultTempF: 73, geohashPrefix: 'sp3e' },
  { keys: ['rome', 'florence', 'milan'], cityName: 'Rome', regionName: 'Italy', country: 'Italy', lat: 41.902, lng: 12.496, defaultTempF: 74, geohashPrefix: 'sr2y' },
  { keys: ['sydney', 'australia', 'melbourne'], cityName: 'Sydney', regionName: 'Australia', country: 'Australia', lat: -33.868, lng: 151.209, defaultTempF: 75, geohashPrefix: 'r3gx' },
];

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

/**
 * Resolves any destination or natural-language query to a spatial LocationAnchor in <25ms.
 */
export function resolveLocationAnchor(rawQuery: string): LocationAnchor {
  const t0 = performance.now();
  const clean = rawQuery.trim();
  const lower = clean.toLowerCase();

  for (const seed of KNOWN_ANCHORS) {
    if (seed.keys.some((k) => lower.includes(k))) {
      return {
        query: clean,
        cityName: seed.cityName,
        regionName: seed.regionName,
        country: seed.country,
        lat: seed.lat,
        lng: seed.lng,
        radiusKm: 35,
        transitIsochroneMins: 45,
        defaultTempF: seed.defaultTempF,
        geohashPrefix: seed.geohashPrefix,
        resolvedInMs: Number((performance.now() - t0).toFixed(2)),
      };
    }
  }

  // Deterministic fallback for any arbitrary world city/region query
  const words = clean
    .replace(/[^a-zA-Z\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['trip', 'under', 'for', 'direct', 'flight', 'hotel', 'warm', 'beach', 'best', 'show', 'with'].includes(w.toLowerCase()));
  const guessedCity =
    words.length > 0
      ? words[0].charAt(0).toUpperCase() + words[0].slice(1).toLowerCase()
      : 'Global Collection';
  const h = deterministicHash(guessedCity);
  const lat = Number((((h % 1000) / 1000) * 90 - 35).toFixed(3));
  const lng = Number(((((h >>> 10) % 1000) / 1000) * 280 - 130).toFixed(3));
  return {
    query: clean,
    cityName: guessedCity,
    regionName: guessedCity,
    country: 'International',
    lat,
    lng,
    radiusKm: 40,
    transitIsochroneMins: 45,
    defaultTempF: 64 + (h % 22),
    geohashPrefix: `g${(h % 999).toString(36)}`,
    resolvedInMs: Number((performance.now() - t0).toFixed(2)),
  };
}

export type BatchVerticalBucket =
  | 'mvc_villas'
  | 'bonvoy_bridges'
  | 'boutique_stays'
  | 'flights_charters'
  | 'cruises_vessels'
  | 'dining_experiences';

const BUCKET_META: Record<
  BatchVerticalBucket,
  {
    vertical: Vertical;
    ring: 1 | 2 | 3;
    prefixes: string[];
    suffixes: string[];
    basePrice: number;
    imgPool: string[];
    goals: TripGoal[];
  }
> = {
  mvc_villas: {
    vertical: 'resort',
    ring: 1,
    prefixes: ['Marriott’s', 'Westin', 'Sheraton', 'Ritz-Carlton Club'],
    suffixes: ['Ocean Villas', 'Beach Club Lock-Off', 'Mountain Villas', 'Lagoon Suites'],
    basePrice: 1850,
    imgPool: [
      'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1000&q=80',
      'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1000&q=80',
    ],
    goals: ['Family Bonding', 'Wellness & Spa', 'Anniversary'],
  },
  bonvoy_bridges: {
    vertical: 'hotel',
    ring: 2,
    prefixes: ['The Ritz-Carlton', 'St. Regis', 'EDITION', 'JW Marriott', 'W Hotel'],
    suffixes: ['Reserve', 'Grand Residence', 'Harbor House', 'Sanctuary'],
    basePrice: 1420,
    imgPool: [
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1000&q=80',
      'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1000&q=80',
    ],
    goals: ['Anniversary', 'Client Hosting', 'Culinary'],
  },
  boutique_stays: {
    vertical: 'airbnb_cabin',
    ring: 3,
    prefixes: ['Casa', 'Villa', 'Atelier', 'Maison', 'Solstice', 'Belvedere', 'Cove'],
    suffixes: ['Cliffside Retreat', 'Architectural Villa', 'Boutique Estate', 'Terrace Loft'],
    basePrice: 1180,
    imgPool: [
      'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1000&q=80',
      'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&w=1000&q=80',
    ],
    goals: ['Digital Detox', 'Anniversary', 'Wellness & Spa'],
  },
  flights_charters: {
    vertical: 'private_jet',
    ring: 3,
    prefixes: ['Direct Lie-Flat', 'Nonstop Business', 'Priority Nonstop', 'Semi-Private Jet'],
    suffixes: ['Express', 'Signature Nonstop', 'Morning Corridor', 'Overnight Suite'],
    basePrice: 890,
    imgPool: [
      'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?auto=format&fit=crop&w=1000&q=80',
      'https://images.unsplash.com/photo-1540962351504-03099e0a754b?auto=format&fit=crop&w=1000&q=80',
    ],
    goals: ['Client Hosting', 'Adventure'],
  },
  cruises_vessels: {
    vertical: 'cruise',
    ring: 3,
    prefixes: ['Azure Yacht', 'Expedition Catamaran', 'Private Sailing', 'Coastal Cruiser'],
    suffixes: ['Balcony Voyage', 'Sunset Charter', 'Island Loop', 'Cove Explorer'],
    basePrice: 1960,
    imgPool: [
      'https://images.unsplash.com/photo-1548574505-5e239809ee19?auto=format&fit=crop&w=1000&q=80',
      'https://images.unsplash.com/photo-1567899378494-47b22a2ae96a?auto=format&fit=crop&w=1000&q=80',
    ],
    goals: ['Adventure', 'Anniversary', 'Family Bonding'],
  },
  dining_experiences: {
    vertical: 'experience',
    ring: 3,
    prefixes: ['Chef’s Counter', 'Osteria', 'Michelin Tasting', 'Sommelier Cellar', 'Private Sail'],
    suffixes: ['Tasting Table', 'Sunset Pavilion', 'Market Walk', 'Culinary Salon'],
    basePrice: 360,
    imgPool: [
      'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1000&q=80',
      'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1000&q=80',
    ],
    goals: ['Culinary', 'Nightlife & Energy', 'Anniversary'],
  },
};

const GRADIENTS = [
  'linear-gradient(135deg, #1b2838 0%, #0b1018 100%)',
  'linear-gradient(135deg, #271c19 0%, #0d0b0c 100%)',
  'linear-gradient(135deg, #102a2e 0%, #070d11 100%)',
  'linear-gradient(135deg, #211a30 0%, #0a0910 100%)',
];

function buildProceduralItem(
  anchor: LocationAnchor,
  bucket: BatchVerticalBucket,
  idx: number,
  haloBand: 'center' | 'north' | 'south' | 'east' | 'west' | 'ne' | 'nw' | 'se' | 'sw',
): TravelItem {
  const meta = BUCKET_META[bucket];
  const seed = deterministicHash(`${anchor.cityName}:${bucket}:${haloBand}:${idx}`);
  const prefix = meta.prefixes[seed % meta.prefixes.length];
  const suffix = meta.suffixes[(seed >>> 4) % meta.suffixes.length];
  const neighborhoods = ['Waterfront', 'Historic Quarter', 'Hillside', 'Marina', 'Old Town', 'Bayfront'];
  const hood = neighborhoods[(seed >>> 8) % neighborhoods.length];

  // Spread prices & ratings cleanly across quantile halo bands
  const priceBandMult =
    haloBand === 'west' || haloBand === 'nw' || haloBand === 'sw'
      ? 0.68
      : haloBand === 'east' || haloBand === 'ne' || haloBand === 'se'
        ? 1.48
        : 1.0;
  const ratingBandBoost =
    haloBand === 'north' || haloBand === 'nw' || haloBand === 'ne'
      ? 0.22
      : haloBand === 'south' || haloBand === 'sw' || haloBand === 'se'
        ? -0.18
        : 0.05;

  const rawPrice = Math.max(
    140,
    Math.round(meta.basePrice * priceBandMult * (0.72 + ((seed % 58) / 100))),
  );
  const savings = meta.ring === 1 ? Math.round(rawPrice * 0.42) : meta.ring === 2 ? Math.round(rawPrice * 0.28) : Math.round(rawPrice * 0.14);
  const effectiveCost = Math.max(85, rawPrice - savings);
  const rating = Number(
    Math.min(4.99, Math.max(4.15, 4.55 + ratingBandBoost + (((seed >>> 3) % 38) - 18) / 100)).toFixed(2),
  );
  const durationHours = Number((2.2 + ((seed >>> 5) % 85) / 10).toFixed(1));
  const distanceToCenterMi = Number((0.3 + ((seed >>> 7) % 120) / 10).toFixed(1));
  const avgTempF = anchor.defaultTempF + (((seed >>> 6) % 9) - 4);
  const imgUrl = meta.imgPool[seed % meta.imgPool.length];
  const altImg = meta.imgPool[(seed + 1) % meta.imgPool.length];
  const galleryUrls = [
    imgUrl,
    altImg,
    `${imgUrl}&v=2`,
    `${altImg}&v=3`,
  ];

  const id = `halo-${anchor.geohashPrefix}-${bucket}-${haloBand}-${idx}`;

  return {
    id,
    title: `${prefix} ${anchor.cityName} ${suffix} #${idx + 1}`,
    vertical: meta.vertical,
    location: `${hood}, ${anchor.cityName}`,
    region: anchor.regionName,
    imageUrl: imgUrl,
    galleryUrls,
    panoramaUrl: imgUrl,
    fallbackGradient: GRADIENTS[seed % GRADIENTS.length],
    price: rawPrice,
    effectiveCost,
    rating,
    durationHours,
    avgTempF,
    distanceToCenterMi,
    basePriority: Number((0.68 + ((seed % 30) / 100)).toFixed(2)),
    goalTags: meta.goals,
    perkBadges:
      meta.ring === 1
        ? ['Abound Club Points', 'Full Kitchen', 'Free Owner Parking']
        : meta.ring === 2
          ? ['Bonvoy 5th Night Free', 'Elite Breakfast', 'Late Checkout']
          : ['Direct Match', 'Free Cancellation', 'Verified Specs'],
    summary: `Location-anchored ${anchor.cityName} ${meta.vertical.replace('_', ' ')} in ${hood} (${distanceToCenterMi} mi from core anchor) curated for ${haloBand} quantile exploration.`,
    ring: meta.ring,
    aboundVilla:
      meta.ring === 1
        ? {
            homeResortBrand: 'MVC',
            villaLayouts: ['Studio', '1BR', '2BR Lock-Off'],
            sunThuPtsPerNight: 360 + (seed % 140),
            friSatPtsPerNight: 740 + (seed % 260),
            marginalTaxPerNight: 28,
            cashRackRateFriSat: Math.round(rawPrice / 4),
            nearbyBonvoyHotelName: `The Ritz-Carlton ${anchor.cityName} Reserve`,
            nearbyBonvoyPtsPerNight: 72000,
          }
        : undefined,
    bonvoyBridge:
      meta.ring === 2
        ? {
            brand: 'Marriott Bonvoy',
            pointsPerNight: 62000 + (seed % 25000),
            fifthNightFreeEligible: true,
            eliteBreakfastIncluded: true,
          }
        : undefined,
    dateFlexCurve: Array.from({ length: 14 }, (_, d) => ({
      offsetDays: d - 4,
      label: d === 4 ? 'Target' : d < 4 ? `${d - 4}d` : `+${d - 4}d`,
      price: Math.max(110, Math.round(rawPrice * (0.86 + ((seed + d * 7) % 28) / 100))),
    })),
    miniMap: {
      centerLabel: `${anchor.cityName} Core`,
      anchorX: 38 + (seed % 26),
      anchorY: 36 + ((seed >>> 3) % 28),
      walkMin: Math.max(3, Math.round(distanceToCenterMi * 6)),
      transitMin: Math.max(5, Math.round(distanceToCenterMi * 3.5)),
      driveMin: Math.max(4, Math.round(distanceToCenterMi * 2.2)),
      pois: [
        { name: 'Transit Hub', x: 24, y: 28, kind: 'transit' },
        { name: 'Waterfront Dining', x: 74, y: 66, kind: 'dining' },
      ],
    },
    traitPhysics: {
      wifiMbps: 140 + (seed % 320),
      workspaceType: seed % 2 === 0 ? 'Dedicated Desk + Ergonomic Chair' : 'Private Quiet Suite',
      stepFreeClearanceIn: seed % 3 === 0 ? 36 : 34,
      rollInShower: seed % 3 === 0,
      petMaxLbs: seed % 2 === 0 ? 35 : 0,
      petPolicy: seed % 2 === 0 ? 'Cabin Pet Friendly (<=35 lb)' : 'Service Animals Only',
    },
    specs: {
      maxGuests: meta.ring === 1 ? 6 : 4,
      directFlight: seed % 3 !== 0,
      style: hood,
      priceHistory: [Math.round(rawPrice * 1.06), rawPrice, Math.round(rawPrice * 0.96)],
      commissionPct: meta.ring === 1 ? 10 : meta.ring === 2 ? 14 : 12,
      consortiumPerk: 'Virtuoso / STARS VIP Amenities + $100 Credit',
      onTripTimeWindow: '2:00 PM – 4:30 PM',
      onTripStatus: 'On Time',
      onTripCountdownMin: 35 + (seed % 90),
      qrPassCode: `OAS-${anchor.geohashPrefix.toUpperCase()}-${(1000 + (seed % 8999))}`,
      localTaxiAddress: `${hood} Main Entrance, ${anchor.cityName}`,
    },
    liveInventory: {
      tiers: [
        {
          id: `${id}-t1`,
          name: meta.ring === 1 ? '1BR Villa · Ocean View' : 'Signature Suite',
          priceDelta: 0,
          perks: ['Flexible Check-In', 'Loyalty Credit'],
          remaining: 3 + (seed % 5),
        },
        {
          id: `${id}-t2`,
          name: meta.ring === 1 ? '2BR Lock-Off Villa' : 'Corner Penthouse',
          priceDelta: Math.round(rawPrice * 0.28),
          perks: ['Club Lounge', 'Airport Transfer'],
          remaining: 2,
        },
      ],
      availabilityCount: 5 + (seed % 7),
      refundableAvailable: true,
      refundableSurchargePct: 8,
      conciergeName: `${anchor.cityName} Desk Concierge`,
      conciergePhone: '+1 (800) 555-0194',
    },
    hotspots: [
      {
        id: `${id}-h1`,
        label: 'Primary View & Terrace',
        xPct: 34,
        yPct: 48,
        detail: `Verified sightline across ${hood}, ${anchor.cityName}.`,
      },
      {
        id: `${id}-h2`,
        label: 'Workspace & Connectivity',
        xPct: 68,
        yPct: 54,
        detail: `${140 + (seed % 320)} Mbps dedicated fiber verified.`,
      },
    ],
  };
}

export interface BatchFanOutResult {
  anchor: LocationAnchor;
  centerItems: TravelItem[];
  haloItems: TravelItem[];
  allItems: TravelItem[];
  bucketCounts: Record<BatchVerticalBucket, number>;
  fanOutMs: number;
}

const HALO_BANDS: Array<'north' | 'south' | 'east' | 'west' | 'ne' | 'nw' | 'se' | 'sw'> = [
  'north',
  'south',
  'east',
  'west',
  'ne',
  'nw',
  'se',
  'sw',
];

/**
 * Concurrent Multi-Vertical + 3-Ring Batch Fan-Out producing 240-320 location-anchored options
 * organized into a 3x3 Spatial Chunk Halo (Center ~54 items + 8 Ring-1 Halo chunks ~240 items = ~294 total).
 */
export async function executeAgyBatchFanOut(
  anchor: LocationAnchor,
  targetTotal = 294,
): Promise<BatchFanOutResult> {
  const t0 = performance.now();
  const clampedTotal = Math.max(240, Math.min(320, targetTotal));
  const centerTarget = 54; // ~48-60 center viewport chunk
  const haloTarget = clampedTotal - centerTarget; // ~192-260 ring-1 overscan halo

  const buckets: BatchVerticalBucket[] = [
    'mvc_villas',
    'bonvoy_bridges',
    'boutique_stays',
    'flights_charters',
    'cruises_vessels',
    'dining_experiences',
  ];

  // Run all 6 vertical/ring workers concurrently
  const perBucketResults = await Promise.all(
    buckets.map(async (bucket, bIdx) => {
      const centerShare = Math.floor(centerTarget / buckets.length) + (bIdx < centerTarget % buckets.length ? 1 : 0);
      const haloShare = Math.floor(haloTarget / buckets.length) + (bIdx < haloTarget % buckets.length ? 1 : 0);

      const center: TravelItem[] = [];
      for (let i = 0; i < centerShare; i += 1) {
        center.push(buildProceduralItem(anchor, bucket, i, 'center'));
      }

      const halo: TravelItem[] = [];
      for (let i = 0; i < haloShare; i += 1) {
        const band = HALO_BANDS[i % HALO_BANDS.length];
        halo.push(buildProceduralItem(anchor, bucket, i, band));
      }

      return { bucket, center, halo };
    }),
  );

  const centerItems: TravelItem[] = [];
  const haloItems: TravelItem[] = [];
  const bucketCounts = {} as Record<BatchVerticalBucket, number>;

  for (const res of perBucketResults) {
    centerItems.push(...res.center);
    haloItems.push(...res.halo);
    bucketCounts[res.bucket] = res.center.length + res.halo.length;
  }

  return {
    anchor,
    centerItems,
    haloItems,
    allItems: [...centerItems, ...haloItems],
    bucketCounts,
    fanOutMs: Number((performance.now() - t0).toFixed(2)),
  };
}

export type HorizonDirection = 'left' | 'right' | 'up' | 'down';

/**
 * Generates a silent background directional prefetch strip (+80-100 items) when
 * camera crosses >= 70% toward an unexpanded outer halo boundary.
 */
export async function fetchDirectionalHorizonStrip(params: {
  anchor: LocationAnchor;
  direction: HorizonDirection;
  stripIndex: number;
  count?: number;
}): Promise<TravelItem[]> {
  const count = Math.max(80, Math.min(100, params.count ?? 90));
  const band =
    params.direction === 'left'
      ? 'west'
      : params.direction === 'right'
        ? 'east'
        : params.direction === 'up'
          ? 'north'
          : 'south';
  const buckets: BatchVerticalBucket[] = [
    'mvc_villas',
    'bonvoy_bridges',
    'boutique_stays',
    'flights_charters',
    'cruises_vessels',
    'dining_experiences',
  ];

  const items: TravelItem[] = [];
  for (let i = 0; i < count; i += 1) {
    const bucket = buckets[i % buckets.length];
    const item = buildProceduralItem(params.anchor, bucket, 500 + params.stripIndex * 120 + i, band);
    item.id = `prefetch-${params.direction}-${params.stripIndex}-${item.id}`;
    items.push(item);
  }
  return items;
}
