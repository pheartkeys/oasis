import type {
  AxisKey,
  PanoramaHotspot,
  TravelItem,
  TripGoal,
  Vertical,
} from '../types/oasis';

// Deterministic Mulberry32 PRNG so the 600+ catalog is 100% reproducible across sessions & tests
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PHOTO_POOLS: Record<Vertical, string[]> = {
  resort: [
    'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1573843981267-be1999ff37cd?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1510414842594-a61c69b5ae57?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1439130490301-25e322d88054?auto=format&fit=crop&w=900&q=80',
  ],
  hotel: [
    'https://images.unsplash.com/photo-1564501049412-61c2a3083791?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1522798514-97ceb8c4f1c8?auto=format&fit=crop&w=900&q=80',
  ],
  cruise: [
    'https://images.unsplash.com/photo-1548574505-5e239809ee19?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1599640842225-85d111c60e6b?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1567899378494-47b22a2ae96a?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1519046904884-53103b34b206?auto=format&fit=crop&w=900&q=80',
  ],
  private_jet: [
    'https://images.unsplash.com/photo-1540962351504-03099e0a754b?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1474302770737-173ee21bab63?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1569629743817-70d8db6c323b?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?auto=format&fit=crop&w=900&q=80',
  ],
  airbnb_cabin: [
    'https://images.unsplash.com/photo-1449158743715-0a90ebb6d2d8?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1510798831971-661eb04b3739?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1542718610-a1d656d1884c?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1587061949409-02df41d5e562?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1518780664697-55e3ad937233?auto=format&fit=crop&w=900&q=80',
  ],
  experience: [
    'https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1506929562872-bb421503ef21?auto=format&fit=crop&w=900&q=80',
  ],
};

const PANORAMA_POOLS: Record<Vertical, string[]> = {
  resort: [
    'https://images.unsplash.com/photo-1573843981267-be1999ff37cd?auto=format&fit=crop&w=2000&q=85',
    'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=2000&q=85',
  ],
  hotel: [
    'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=2000&q=85',
    'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=2000&q=85',
  ],
  cruise: [
    'https://images.unsplash.com/photo-1548574505-5e239809ee19?auto=format&fit=crop&w=2000&q=85',
    'https://images.unsplash.com/photo-1567899378494-47b22a2ae96a?auto=format&fit=crop&w=2000&q=85',
  ],
  private_jet: [
    'https://images.unsplash.com/photo-1540962351504-03099e0a754b?auto=format&fit=crop&w=2000&q=85',
    'https://images.unsplash.com/photo-1474302770737-173ee21bab63?auto=format&fit=crop&w=2000&q=85',
  ],
  airbnb_cabin: [
    'https://images.unsplash.com/photo-1449158743715-0a90ebb6d2d8?auto=format&fit=crop&w=2000&q=85',
    'https://images.unsplash.com/photo-1542718610-a1d656d1884c?auto=format&fit=crop&w=2000&q=85',
  ],
  experience: [
    'https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=2000&q=85',
    'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=2000&q=85',
  ],
};

const GRADIENTS: Record<Vertical, string[]> = {
  resort: [
    'linear-gradient(135deg, #0d2b3e 0%, #1a4d5c 45%, #c77d3b 100%)',
    'linear-gradient(135deg, #102438 0%, #165a6e 60%, #208882 100%)',
  ],
  hotel: [
    'linear-gradient(135deg, #1b1826 0%, #372d44 55%, #7d5b42 100%)',
    'linear-gradient(135deg, #141820 0%, #2a3345 55%, #5c4b3c 100%)',
  ],
  cruise: [
    'linear-gradient(135deg, #0b1e33 0%, #194466 55%, #3d7a99 100%)',
    'linear-gradient(135deg, #0c1929 0%, #1c3d59 50%, #7ea8be 100%)',
  ],
  private_jet: [
    'linear-gradient(135deg, #12141c 0%, #262c3d 55%, #8a6434 100%)',
    'linear-gradient(135deg, #0f1117 0%, #212836 60%, #4b5563 100%)',
  ],
  airbnb_cabin: [
    'linear-gradient(135deg, #16221c 0%, #2d4235 55%, #7c5636 100%)',
    'linear-gradient(135deg, #1a1f24 0%, #2e3b42 55%, #694d38 100%)',
  ],
  experience: [
    'linear-gradient(135deg, #24161a 0%, #4d282e 55%, #a86432 100%)',
    'linear-gradient(135deg, #181c2b 0%, #2d3c5c 55%, #9c6a3e 100%)',
  ],
};

interface DestinationSeed {
  location: string;
  region: string;
  avgTempF: number;
  baseFlightHours: number;
  vibe: string[];
}

const DESTINATIONS: DestinationSeed[] = [
  { location: 'Amalfi Coast, Italy', region: 'Mediterranean', avgTempF: 78, baseFlightHours: 9.2, vibe: ['Coastal', 'Culinary', 'Romantic'] },
  { location: 'Juneau & Glacier Bay, Alaska', region: 'Alaska', avgTempF: 52, baseFlightHours: 5.8, vibe: ['Glacier', 'Expedition', 'Wildlife'] },
  { location: 'Manhattan, New York', region: 'North America', avgTempF: 64, baseFlightHours: 2.5, vibe: ['Urban', 'Skyline', 'Culinary'] },
  { location: 'Las Vegas Strip, Nevada', region: 'North America', avgTempF: 84, baseFlightHours: 3.1, vibe: ['Casino', 'Nightlife', 'Entertainment'] },
  { location: 'Bora Bora, French Polynesia', region: 'South Pacific', avgTempF: 83, baseFlightHours: 11.4, vibe: ['Lagoon', 'Overwater', 'Beach'] },
  { location: 'Jackson Hole, Wyoming', region: 'Mountain West', avgTempF: 49, baseFlightHours: 3.6, vibe: ['Alpine', 'Cabin', 'Forest'] },
  { location: 'Lisbon & Cascais, Portugal', region: 'Europe', avgTempF: 72, baseFlightHours: 7.4, vibe: ['Boutique', 'Culinary', 'Coastal'] },
  { location: 'Kyoto, Japan', region: 'Asia', avgTempF: 68, baseFlightHours: 13.1, vibe: ['Ryokan', 'Zen', 'Culinary'] },
  { location: 'Santorini, Greece', region: 'Mediterranean', avgTempF: 80, baseFlightHours: 10.6, vibe: ['Cliffside', 'Sunset', 'Beach'] },
  { location: 'Aspen, Colorado', region: 'Mountain West', avgTempF: 44, baseFlightHours: 3.2, vibe: ['Ski', 'Chalet', 'Luxury'] },
  { location: 'Maldives Atoll', region: 'Indian Ocean', avgTempF: 86, baseFlightHours: 16.5, vibe: ['Overwater', 'Reef', 'Beach'] },
  { location: 'Big Sur, California', region: 'West Coast', avgTempF: 66, baseFlightHours: 4.1, vibe: ['Redwoods', 'Detox', 'Cliffside'] },
  { location: 'Lake Como, Italy', region: 'Mediterranean', avgTempF: 73, baseFlightHours: 8.9, vibe: ['Villa', 'Boat', 'Romantic'] },
  { location: 'Tulum & Riviera Maya, Mexico', region: 'Caribbean', avgTempF: 85, baseFlightHours: 3.8, vibe: ['Beach', 'Cenote', 'Boutique'] },
  { location: 'Queenstown, New Zealand', region: 'South Pacific', avgTempF: 59, baseFlightHours: 15.2, vibe: ['Fjord', 'Adventure', 'Alpine'] },
  { location: 'Reykjavik & Golden Circle, Iceland', region: 'Nordics', avgTempF: 46, baseFlightHours: 6.2, vibe: ['Thermal', 'Aurora', 'Expedition'] },
  { location: 'St. Barths, Caribbean', region: 'Caribbean', avgTempF: 84, baseFlightHours: 4.5, vibe: ['Yacht', 'Beach', 'Ultra-Luxury'] },
  { location: 'Marrakech, Morocco', region: 'North Africa', avgTempF: 81, baseFlightHours: 8.1, vibe: ['Riad', 'Desert', 'Culinary'] },
  { location: 'Banff, Alberta', region: 'Mountain West', avgTempF: 47, baseFlightHours: 4.4, vibe: ['Glacier', 'Cabin', 'Adventure'] },
  { location: 'Maui, Hawaii', region: 'Pacific', avgTempF: 82, baseFlightHours: 6.8, vibe: ['Beach', 'Volcano', 'Resort'] },
  { location: 'Paris, France', region: 'Europe', avgTempF: 65, baseFlightHours: 7.9, vibe: ['Palace', 'Culinary', 'Boutique'] },
  { location: 'Zermatt, Switzerland', region: 'Europe', avgTempF: 42, baseFlightHours: 8.7, vibe: ['Alpine', 'Glacier', 'Spa'] },
  { location: 'Turks & Caicos', region: 'Caribbean', avgTempF: 85, baseFlightHours: 3.5, vibe: ['Beach', 'Turquoise', 'Villa'] },
  { location: 'Cape Town, South Africa', region: 'Africa', avgTempF: 74, baseFlightHours: 15.8, vibe: ['Winelands', 'Safari', 'Coastal'] },
];

const ADJECTIVES: Record<Vertical, string[]> = {
  resort: ['Azure', 'Solstice', 'Belvedere', 'Coral', 'Saffron', 'Palazzo', 'Aurelia', 'Sovereign', 'Cove', 'Mirage'],
  hotel: ['The Mercer', 'Atelier', 'Maison', 'Vesper', 'NoMad', 'Monolith', 'Gilded', 'Crosby', 'Conservatory', 'Marlowe'],
  cruise: ['Aurora', 'Silver Sea', 'Nordic', 'Odyssey', 'Caledonian', 'Horizon', 'Fjord Explorer', 'Celestial', 'Seabourn', 'Polaris'],
  private_jet: ['Gulfstream G650ER', 'Global 7500', 'Challenger 650', 'Phenom 300E', 'Citation Longitude', 'Falcon 8X', 'Praetor 600'],
  airbnb_cabin: ['Timberline', 'Cedar Ridge', 'Glasshouse', 'Cloudbreak', 'Nordic Pine', 'Stargazer', 'Moss Creek', 'Summit'],
  experience: ['Private Sommelier', 'Heli-Glacier', 'Chef’s Counter', 'Sunset Catamaran', 'After-Hours Museum', 'Truffle Foraging', 'Thermal Sanctuary', 'F1 Trackside'],
};

const NOUNS: Record<Vertical, string[]> = {
  resort: ['Beach Club & Spa', 'Cliffside Sanctuary', 'Lagoon Reserve', 'Estate & Villas', 'Thermal Resort', 'Oceanfront Retreat'],
  hotel: ['Boutique Hotel', 'Grand Suites', 'Skyline Penthouse', 'Heritage Townhouse', 'Design Hotel', 'Palace Wing'],
  cruise: ['Veranda Suite Voyage', 'Glacier Expedition', 'Mediterranean Crossing', 'Penthouse Deck Sail', 'Fjord Discovery'],
  private_jet: ['Direct Charter', 'Empty-Leg Private Hop', 'Bespoke Jet Mission', 'VIP Tarmac Charter'],
  airbnb_cabin: ['A-Frame Cabin', 'Architectural Glass Villa', 'Cedar Treehouse', 'Lakefront Chalet', 'Desert Casita'],
  experience: ['Tasting & Cellar Tour', 'Private Yacht Excursion', 'Guided Backcountry Trek', 'Artisan Workshop', 'Wellness Ritual'],
};

const ALL_GOALS: TripGoal[] = [
  'Anniversary',
  'Culinary',
  'Digital Detox',
  'Adventure',
  'Wellness & Spa',
  'Nightlife & Energy',
  'Family Bonding',
  'Client Hosting',
];

const PERK_POOL = [
  'Free Breakfast',
  '45k pts',
  '60k pts',
  'Suite Upgrade',
  '$100 Resort Credit',
  'Late Checkout 4PM',
  'Lounge Access',
  'Private Transfer',
  'Virtuoso VIP',
  'No Resort Fee',
  'Direct Tarmac',
  'Free Cancellation',
];

const CONSORTIUM_PERKS = [
  'Virtuoso: $150 Spa Credit + Room Upgrade',
  'Four Seasons Preferred: Daily Breakfast for 2',
  'Belmond Bellini Club: $200 Dining Credit',
  'Amex FHR: Guaranteed 4PM Checkout + Early Check-In',
  'Oasis Direct Contract: Net 14% Advisor Margin',
];

const ON_TRIP_STATUSES: TravelItem['specs']['onTripStatus'][] = [
  'On Time',
  'Boarding Soon',
  'Confirmed',
  'Weather Watch',
  'VIP Ready',
];

function buildHotspots(vertical: Vertical): PanoramaHotspot[] {
  switch (vertical) {
    case 'cruise':
      return [
        { id: 'hs-1', label: 'Private Glacier Balcony', detail: '140 sq ft heated teak veranda with unobstructed starboard glacier views.', xPct: 24, yPct: 48 },
        { id: 'hs-2', label: 'Master King Berth', detail: 'Italian Frette linens, blackout drapes, and acoustic sea-swell dampening.', xPct: 54, yPct: 56 },
        { id: 'hs-3', label: 'Butler Pantry & Wine Wall', detail: '24/7 dedicated suite butler with complimentary curated champagne bar.', xPct: 80, yPct: 44 },
      ];
    case 'private_jet':
      return [
        { id: 'hs-1', label: 'Club Divan Cabin', detail: '14-passenger widebody cabin with lie-flat Italian leather seating & Ka-band Wi-Fi.', xPct: 28, yPct: 52 },
        { id: 'hs-2', label: 'Private Galley', detail: 'Bespoke Michelin-partnered in-flight catering & Sommelier wine pairing.', xPct: 62, yPct: 46 },
        { id: 'hs-3', label: 'Panoramic Oval Windows', detail: '16 signature panoramic windows with 100% fresh air replenishment every 2 mins.', xPct: 82, yPct: 38 },
      ];
    case 'resort':
      return [
        { id: 'hs-1', label: 'Infinity Plunge Deck', detail: 'Direct lagoon ladder access with heated saltwater plunge pool.', xPct: 22, yPct: 58 },
        { id: 'hs-2', label: 'Oceanview King Suite', detail: 'Floor-to-ceiling retractable glass walls opening onto sunset horizon.', xPct: 52, yPct: 46 },
        { id: 'hs-3', label: 'Open-Air Rain Pavilion', detail: 'Outdoor volcanic stone soaking tub with botanical aromatherapy bar.', xPct: 79, yPct: 54 },
      ];
    case 'airbnb_cabin':
      return [
        { id: 'hs-1', label: 'A-Frame Glass Wall', detail: '28-foot triple-pane alpine glass framing snow-dusted peaks.', xPct: 32, yPct: 42 },
        { id: 'hs-2', label: 'Cedar Wood-Fired Sauna', detail: 'Private Scandinavian barrel sauna & cold-plunge creek deck.', xPct: 68, yPct: 60 },
        { id: 'hs-3', label: 'Suspended Hearth Lounge', detail: 'Architectural Malm fireplace with curated vinyl listening corner.', xPct: 50, yPct: 55 },
      ];
    case 'experience':
      return [
        { id: 'hs-1', label: 'Private Tasting Counter', detail: 'Reserved 6-seat kitchen pass with 9-course seasonal menu.', xPct: 34, yPct: 52 },
        { id: 'hs-2', label: 'Historic Cellar Vault', detail: 'Access to rare vertical vintages not listed on the public menu.', xPct: 70, yPct: 46 },
      ];
    default:
      return [
        { id: 'hs-1', label: 'Skyline Corner Terrace', detail: 'Wrap-around heated terrace overlooking Midtown & Central Park.', xPct: 26, yPct: 42 },
        { id: 'hs-2', label: 'Marble Bath Sanctuary', detail: 'Calacatta soaking tub, heated floors, and bespoke Aesop amenities.', xPct: 56, yPct: 54 },
        { id: 'hs-3', label: 'Private Salon & Bar', detail: 'In-suite cocktail trolley stocked by the lobby mixology team.', xPct: 81, yPct: 48 },
      ];
  }
}

export const HERO_SHOWCASE_ITEMS: TravelItem[] = [
  {
    id: 'hero-alaskan-glacier-cruise',
    title: 'Alaskan Glacier Voyage Balcony Suite',
    vertical: 'cruise',
    location: 'Juneau & Glacier Bay, Alaska',
    region: 'Alaska',
    price: 4280,
    effectiveCost: 3490,
    rating: 4.94,
    durationHours: 5.5,
    avgTempF: 52,
    distanceToCenterMi: 0.4,
    basePriority: 2.35,
    goalTags: ['Anniversary', 'Adventure', 'Wellness & Spa'],
    perkBadges: ['Free Breakfast', '$300 Onboard Credit', 'Virtuoso VIP'],
    summary:
      '7-night ultra-luxury Inside Passage expedition with private heated veranda, dedicated butler, and zodiac glacier landings.',
    imageUrl:
      'https://images.unsplash.com/photo-1548574505-5e239809ee19?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1567899378494-47b22a2ae96a?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #0b1e33 0%, #1d4e73 52%, #7ea8be 100%)',
    isHero: true,
    specs: {
      maxGuests: 4,
      bedrooms: 1,
      sqft: 685,
      vesselOrAircraft: 'M/S Silver Nova',
      directFlight: true,
      style: 'Expedition Luxury',
      priceHistory: [4620, 4510, 4480, 4390, 4420, 4310, 4280],
      commissionPct: 16,
      consortiumPerk: 'Virtuoso Voyages: Private Shore Excursion + $300 Credit',
      onTripTimeWindow: '14:30 – 18:00',
      onTripStatus: 'Boarding Soon',
      onTripCountdownMin: 28,
      qrPassCode: 'OAS-CRZ-9482-GLC',
      localTaxiAddress: 'Pier 91 Terminal B, Juneau Cruise Dock',
    },
    hotspots: buildHotspots('cruise'),
    liveInventory: {
      tiers: [
        { id: 't1', name: 'Deluxe Veranda Suite', priceDelta: 0, perks: ['Butler Service', 'All Dining'], remaining: 4 },
        { id: 't2', name: 'Silver Glacier Penthouse', priceDelta: 1450, perks: ['Wrap-Around Deck', 'Private Zodiac', 'Spa Pass'], remaining: 2 },
        { id: 't3', name: 'Owner’s Aft Sanctuary', priceDelta: 3100, perks: ['2 Bedrooms', 'Private Sommelier', 'Chauffeur'], remaining: 1 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 8,
      availabilityCount: 7,
      conciergeName: 'Capt. Henrik Lindqvist',
      conciergePhone: '+1 (907) 555-0194',
    },
  },
  {
    id: 'hero-amalfi-gulfstream-g650',
    title: 'Amalfi Gulfstream G650 Charter',
    vertical: 'private_jet',
    location: 'Amalfi Coast, Italy',
    region: 'Mediterranean',
    price: 18900,
    effectiveCost: 16400,
    rating: 4.98,
    durationHours: 7.2,
    avgTempF: 78,
    distanceToCenterMi: 1.8,
    basePriority: 2.4,
    goalTags: ['Client Hosting', 'Anniversary', 'Culinary'],
    perkBadges: ['Direct Tarmac', 'Heli Transfer', 'No Wait Time'],
    summary:
      'Nonstop heavy-jet charter into Naples Private Terminal with seamless Agusta helicopter hop directly to Ravello & Positano.',
    imageUrl:
      'https://images.unsplash.com/photo-1540962351504-03099e0a754b?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1474302770737-173ee21bab63?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #10131c 0%, #2a3347 50%, #996c34 100%)',
    isHero: true,
    specs: {
      maxGuests: 14,
      sqft: 410,
      vesselOrAircraft: 'Gulfstream G650ER (Tail N650OA)',
      directFlight: true,
      style: 'Private Aviation',
      priceHistory: [21200, 20400, 19800, 19500, 19200, 19100, 18900],
      commissionPct: 10,
      consortiumPerk: 'Oasis Aviation Desk: Complimentary Heli-Pad Slot + Dom Pérignon',
      onTripTimeWindow: '09:15 – 16:30',
      onTripStatus: 'VIP Ready',
      onTripCountdownMin: 42,
      qrPassCode: 'OAS-JET-G650-AMF',
      localTaxiAddress: 'FBO Teterboro Signature South Gate 4',
    },
    hotspots: buildHotspots('private_jet'),
    liveInventory: {
      tiers: [
        { id: 't1', name: 'One-Way Empty-Leg Reposition', priceDelta: 0, perks: ['14 Seats', 'Starlink Wi-Fi'], remaining: 1 },
        { id: 't2', name: 'Full Charter + Amalfi Heli Hop', priceDelta: 4200, perks: ['Flexible Departure', 'Michelin Catering', 'Heli Transfer'], remaining: 2 },
        { id: 't3', name: 'Round-Trip Dedicated Standby', priceDelta: 9800, perks: ['Crew On-Call 72h', 'VIP Customs Fast-Track'], remaining: 1 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 6,
      availabilityCount: 3,
      conciergeName: 'Elena Vance, Flight Ops',
      conciergePhone: '+1 (212) 555-0148',
    },
  },
  {
    id: 'hero-manhattan-grand-penthouse',
    title: 'Manhattan Grand Penthouse Suite',
    vertical: 'hotel',
    location: 'Manhattan, New York',
    region: 'North America',
    price: 2150,
    effectiveCost: 1480,
    rating: 4.91,
    durationHours: 2.4,
    avgTempF: 64,
    distanceToCenterMi: 0.2,
    basePriority: 2.25,
    goalTags: ['Client Hosting', 'Culinary', 'Nightlife & Energy'],
    perkBadges: ['Free Breakfast', '60k pts', 'Suite Upgrade'],
    summary:
      '52nd-floor architectural glass penthouse over Central Park South with private elevator landing, terrace, and Maybach house car.',
    imageUrl:
      'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #171622 0%, #342f45 55%, #8c6642 100%)',
    isHero: true,
    specs: {
      maxGuests: 4,
      bedrooms: 2,
      sqft: 2100,
      directFlight: true,
      style: 'Boutique Penthouse',
      priceHistory: [2480, 2390, 2320, 2290, 2210, 2180, 2150],
      commissionPct: 12,
      consortiumPerk: 'Amex FHR + Virtuoso: $150 Dining Credit & 4PM Checkout',
      onTripTimeWindow: '15:00 Check-In',
      onTripStatus: 'Confirmed',
      onTripCountdownMin: 65,
      qrPassCode: 'OAS-HTL-NYC-5201',
      localTaxiAddress: '111 W 57th St, Central Park South, New York, NY',
    },
    hotspots: buildHotspots('hotel'),
    liveInventory: {
      tiers: [
        { id: 't1', name: 'Park View Terrace Suite', priceDelta: 0, perks: ['Daily Breakfast', 'House Car'], remaining: 3 },
        { id: 't2', name: 'Grand Duplex Penthouse', priceDelta: 920, perks: ['Private Terrace', 'In-Suite Chef'], remaining: 1 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 10,
      availabilityCount: 4,
      conciergeName: 'Marcus Sterling, Head Concierge',
      conciergePhone: '+1 (212) 555-0182',
    },
  },
  {
    id: 'hero-bellagio-resort-casino',
    title: 'Bellagio Resort & Casino',
    vertical: 'resort',
    location: 'Las Vegas Strip, Nevada',
    region: 'North America',
    price: 890,
    effectiveCost: 590,
    rating: 4.82,
    durationHours: 3.1,
    avgTempF: 84,
    distanceToCenterMi: 0.1,
    basePriority: 2.15,
    goalTags: ['Nightlife & Energy', 'Culinary', 'Client Hosting'],
    perkBadges: ['45k pts', '$100 Resort Credit', 'Lounge Access'],
    summary:
      'Fountain-view Salone suite overlooking the choreographed Strip lakes, VIP pool cabana access, and priority Prime Steakhouse seating.',
    imageUrl:
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #1c1624 0%, #422b3e 52%, #b57b38 100%)',
    isHero: true,
    specs: {
      maxGuests: 4,
      bedrooms: 1,
      sqft: 1020,
      directFlight: true,
      style: 'Luxury Casino Resort',
      priceHistory: [1120, 1050, 990, 940, 960, 910, 890],
      commissionPct: 11,
      consortiumPerk: 'MGM Gold + FHR: VIP Check-In & $100 F&B Credit',
      onTripTimeWindow: '19:30 Dinner & Show',
      onTripStatus: 'On Time',
      onTripCountdownMin: 110,
      qrPassCode: 'OAS-RST-LAS-8840',
      localTaxiAddress: '3600 S Las Vegas Blvd, VIP North Porte Cochère',
    },
    hotspots: buildHotspots('resort'),
    liveInventory: {
      tiers: [
        { id: 't1', name: 'Fountain View King Room', priceDelta: 0, perks: ['Fountain View', 'Late Checkout'], remaining: 9 },
        { id: 't2', name: 'Bellagio Penthouse Suite', priceDelta: 680, perks: ['VIP Lounge', 'Limo Airport Pickup'], remaining: 3 },
        { id: 't3', name: 'Cypress Villa Retreat', priceDelta: 2250, perks: ['Private Garden Pool', '24h Butler'], remaining: 1 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 9,
      availabilityCount: 13,
      conciergeName: 'Sophia Delacroix, VIP Host',
      conciergePhone: '+1 (702) 555-0137',
    },
  },
  {
    id: 'hero-overwater-bungalow',
    title: 'Overwater Step-In Bungalow',
    vertical: 'resort',
    location: 'Bora Bora, French Polynesia',
    region: 'South Pacific',
    price: 2380,
    effectiveCost: 1720,
    rating: 4.96,
    durationHours: 11.2,
    avgTempF: 83,
    distanceToCenterMi: 2.1,
    basePriority: 2.38,
    goalTags: ['Anniversary', 'Digital Detox', 'Wellness & Spa'],
    perkBadges: ['Free Breakfast', 'Private Transfer', 'Suite Upgrade'],
    summary:
      'Suspended above crystal turquoise coral gardens facing Mount Otemanu, with infinity plunge deck and canoe-delivered breakfast.',
    imageUrl:
      'https://images.unsplash.com/photo-1573843981267-be1999ff37cd?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1573843981267-be1999ff37cd?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #092636 0%, #0f6270 55%, #2ba69e 100%)',
    isHero: true,
    specs: {
      maxGuests: 3,
      bedrooms: 1,
      sqft: 1580,
      directFlight: false,
      style: 'Boutique Beach Resort',
      priceHistory: [2750, 2690, 2620, 2550, 2490, 2440, 2380],
      commissionPct: 14,
      consortiumPerk: 'Four Seasons Preferred: Daily Canoe Breakfast + Sunset Sail',
      onTripTimeWindow: '11:00 Boat Transfer',
      onTripStatus: 'On Time',
      onTripCountdownMin: 18,
      qrPassCode: 'OAS-RST-BOB-1102',
      localTaxiAddress: 'Motu Tehotu Private Boat Pier, Bora Bora',
    },
    hotspots: buildHotspots('resort'),
    liveInventory: {
      tiers: [
        { id: 't1', name: 'Lagoon Overwater Villa', priceDelta: 0, perks: ['Direct Reef Ladder', 'Canoe Breakfast'], remaining: 4 },
        { id: 't2', name: 'Otemanu Plunge Pool Villa', priceDelta: 740, perks: ['Private Plunge Pool', 'Sunset Orientation'], remaining: 2 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 11,
      availabilityCount: 6,
      conciergeName: 'Tevaiti Moreau, Island Host',
      conciergePhone: '+689 40 555 190',
    },
  },
  {
    id: 'hero-aframe-mountain-cabin',
    title: 'A-Frame Mountain Cabin',
    vertical: 'airbnb_cabin',
    location: 'Jackson Hole, Wyoming',
    region: 'Mountain West',
    price: 760,
    effectiveCost: 690,
    rating: 4.89,
    durationHours: 3.6,
    avgTempF: 49,
    distanceToCenterMi: 4.8,
    basePriority: 2.2,
    goalTags: ['Digital Detox', 'Adventure', 'Family Bonding'],
    perkBadges: ['Free Cancellation', 'No Resort Fee', 'Private Sauna'],
    summary:
      'Architectural cedar A-frame tucked in old-growth Tetons pine forest with floor-to-ceiling ridge glass, outdoor hot tub, and barrel sauna.',
    imageUrl:
      'https://images.unsplash.com/photo-1449158743715-0a90ebb6d2d8?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1542718610-a1d656d1884c?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #13211a 0%, #2a4236 55%, #8a5e36 100%)',
    isHero: true,
    specs: {
      maxGuests: 6,
      bedrooms: 3,
      sqft: 2450,
      directFlight: true,
      style: 'Architectural Cabin',
      priceHistory: [840, 820, 810, 795, 780, 770, 760],
      commissionPct: 9,
      consortiumPerk: 'Oasis Design Stays: Pre-Stocked Local Provisions & Firewood',
      onTripTimeWindow: '16:00 Keypad Access',
      onTripStatus: 'Confirmed',
      onTripCountdownMin: 95,
      qrPassCode: 'OAS-CBN-JAC-4092',
      localTaxiAddress: '480 Teton Village Rd, Moose Creek Turnoff, WY',
    },
    hotspots: buildHotspots('airbnb_cabin'),
    liveInventory: {
      tiers: [
        { id: 't1', name: 'Entire A-Frame Sanctuary', priceDelta: 0, perks: ['Wood-Fired Sauna', 'EV Charger'], remaining: 2 },
        { id: 't2', name: 'Sanctuary + Private Chef Evening', priceDelta: 480, perks: ['3-Course Elk & Trout Dinner', 'Ski Valet'], remaining: 1 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 7,
      availabilityCount: 3,
      conciergeName: 'Caleb & Nora Ridge',
      conciergePhone: '+1 (307) 555-0163',
    },
  },
  // ---- THREE-RING INVENTORY: RING 1 (ABOUND VACATION CLUB VILLAS) ----
  {
    id: 'mvc-maui-ocean-club',
    title: "Marriott's Maui Ocean Club",
    vertical: 'resort',
    ring: 1,
    location: 'Ka’anapali Beach, Maui, Hawaii',
    region: 'Pacific',
    price: 3850,
    effectiveCost: 195,
    rating: 4.92,
    durationHours: 6.4,
    avgTempF: 82,
    distanceToCenterMi: 1.2,
    basePriority: 2.32,
    goalTags: ['Anniversary', 'Family Bonding', 'Wellness & Spa'],
    perkBadges: ['Abound Villa · 3,525 pts', '2BR Lock-Off', 'Kitchen Villa'],
    summary:
      'Oceanfront Ka’anapali Abound Vacation Club resort with 3.5-acre superpool, Studio/1BR/2BR Lock-Off villas, and Sun–Thu point arbitrage.',
    imageUrl:
      'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1573843981267-be1999ff37cd?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #0b2b3d 0%, #165e73 55%, #d68b3e 100%)',
    isHero: true,
    aboundVilla: {
      villaLayouts: ['Studio', '1BR', '2BR Lock-Off'],
      sunThuPtsPerNight: 425,
      friSatPtsPerNight: 700,
      marginalTaxPerNight: 28,
      cashRackRateFriSat: 780,
      nearbyBonvoyHotelName: 'The Ritz-Carlton Maui, Kapalua',
      nearbyBonvoyPtsPerNight: 72000,
      homeResortBrand: 'MVC',
    },
    specs: {
      maxGuests: 8,
      bedrooms: 2,
      sqft: 1380,
      directFlight: true,
      style: 'Abound Club Villa',
      priceHistory: [4100, 4020, 3980, 3920, 3890, 3870, 3850],
      commissionPct: 10,
      consortiumPerk: 'Abound Owner Villa · No Resort Fee + Self-Parking',
      onTripTimeWindow: '16:00 Villa Check-In',
      onTripStatus: 'Confirmed',
      onTripCountdownMin: 75,
      qrPassCode: 'OAS-MVC-OGG-7102',
      localTaxiAddress: '100 Nohea Kai Dr, Lahaina, HI 96761',
    },
    hotspots: buildHotspots('resort'),
    liveInventory: {
      tiers: [
        { id: 'v-studio', name: 'Studio Guestroom Villa', priceDelta: -600, perks: ['Kitchenette', 'Lanai'], remaining: 5 },
        { id: 'v-1br', name: '1BR Oceanview Villa', priceDelta: 0, perks: ['Full Kitchen', 'Washer/Dryer'], remaining: 3 },
        { id: 'v-2br', name: '2BR Lock-Off Oceanfront', priceDelta: 950, perks: ['Lock-Off Split Ready', '2 Full Baths'], remaining: 2 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 0,
      availabilityCount: 10,
      conciergeName: 'Koa Aloha, Owner Services',
      conciergePhone: '+1 (808) 555-0142',
    },
  },
  {
    id: 'mvc-ko-olina-beach-club',
    title: "Marriott's Ko Olina Beach Club",
    vertical: 'resort',
    ring: 1,
    location: 'Ko Olina Lagoons, Oahu, Hawaii',
    region: 'Pacific',
    price: 3420,
    effectiveCost: 175,
    rating: 4.89,
    durationHours: 6.1,
    avgTempF: 83,
    distanceToCenterMi: 4.5,
    basePriority: 2.22,
    goalTags: ['Family Bonding', 'Digital Detox', 'Wellness & Spa'],
    perkBadges: ['Abound Villa · 3,150 pts', 'Lagoon Beach', '2BR Lock-Off'],
    summary:
      'Protected turquoise lagoon resort on Oahu’s sunny leeward coast with full-kitchen villas, sunset luau lawns, and easy 5-night Sun–Thu club stays.',
    imageUrl:
      'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #0b2638 0%, #156075 55%, #2ba89d 100%)',
    isHero: true,
    aboundVilla: {
      villaLayouts: ['Studio', '1BR', '2BR Lock-Off'],
      sunThuPtsPerNight: 375,
      friSatPtsPerNight: 635,
      marginalTaxPerNight: 25,
      cashRackRateFriSat: 690,
      nearbyBonvoyHotelName: 'The Royal Hawaiian, a Luxury Collection Resort',
      nearbyBonvoyPtsPerNight: 64000,
      homeResortBrand: 'MVC',
    },
    specs: {
      maxGuests: 8,
      bedrooms: 2,
      sqft: 1240,
      directFlight: true,
      style: 'Abound Club Villa',
      priceHistory: [3640, 3590, 3550, 3500, 3480, 3450, 3420],
      commissionPct: 10,
      consortiumPerk: 'Abound Owner Villa · Lagoon Cabana Priority',
      onTripTimeWindow: '16:00 Lagoon Check-In',
      onTripStatus: 'On Time',
      onTripCountdownMin: 90,
      qrPassCode: 'OAS-MVC-HNL-3381',
      localTaxiAddress: '92-161 Waipahe Pl, Kapolei, HI 96707',
    },
    hotspots: buildHotspots('resort'),
    liveInventory: {
      tiers: [
        { id: 'k-studio', name: 'Studio Mountain/Lagoon', priceDelta: -520, perks: ['Lanai', 'Lagoon Access'], remaining: 4 },
        { id: 'k-1br', name: '1BR Lagoon Villa', priceDelta: 0, perks: ['Full Kitchen', 'Dining Room'], remaining: 4 },
        { id: 'k-2br', name: '2BR Lock-Off Villa', priceDelta: 840, perks: ['Dual Entry', 'Family Suite'], remaining: 2 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 0,
      availabilityCount: 10,
      conciergeName: 'Leilani Kealoha, Owner Desk',
      conciergePhone: '+1 (808) 555-0177',
    },
  },
  {
    id: 'mvc-westin-kierland-villas',
    title: 'Westin Kierland Villas',
    vertical: 'resort',
    ring: 1,
    location: 'Scottsdale, Arizona',
    region: 'North America',
    price: 2450,
    effectiveCost: 140,
    rating: 4.86,
    durationHours: 3.3,
    avgTempF: 79,
    distanceToCenterMi: 2.4,
    basePriority: 2.18,
    goalTags: ['Wellness & Spa', 'Digital Detox', 'Client Hosting'],
    perkBadges: ['Abound Villa · 2,400 pts', 'Vistana 12-Mo', 'Golf & Spa'],
    summary:
      'Sonoran Desert Vistana / Abound villa sanctuary steps from Kierland Commons & championship golf, offering premium 1BR and 2BR Lock-Off layouts.',
    imageUrl:
      'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #241914 0%, #5c3a24 55%, #c78842 100%)',
    isHero: true,
    aboundVilla: {
      villaLayouts: ['Studio', '1BR', '2BR Lock-Off'],
      sunThuPtsPerNight: 280,
      friSatPtsPerNight: 500,
      marginalTaxPerNight: 20,
      cashRackRateFriSat: 540,
      nearbyBonvoyHotelName: 'The Westin Kierland Resort & Spa',
      nearbyBonvoyPtsPerNight: 52000,
      homeResortBrand: 'Westin',
    },
    specs: {
      maxGuests: 8,
      bedrooms: 2,
      sqft: 1470,
      directFlight: true,
      style: 'Abound Vistana Villa',
      priceHistory: [2620, 2590, 2540, 2510, 2490, 2470, 2450],
      commissionPct: 10,
      consortiumPerk: 'Vistana / Abound · Complimentary Sister Resort Lazy River Access',
      onTripTimeWindow: '16:00 Villa Arrival',
      onTripStatus: 'Confirmed',
      onTripCountdownMin: 120,
      qrPassCode: 'OAS-WKV-PHX-5520',
      localTaxiAddress: '15620 N Clubgate Dr, Scottsdale, AZ 85254',
    },
    hotspots: buildHotspots('resort'),
    liveInventory: {
      tiers: [
        { id: 'wk-1br', name: '1BR Premium Villa', priceDelta: 0, perks: ['Heavenly Bed', 'Full Kitchen'], remaining: 5 },
        { id: 'wk-2br', name: '2BR Lock-Off Villa', priceDelta: 720, perks: ['2 Kitchens', 'Dual Balconies'], remaining: 3 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 0,
      availabilityCount: 8,
      conciergeName: 'Devon Alvarez, Vistana Concierge',
      conciergePhone: '+1 (480) 555-0190',
    },
  },
  {
    id: 'mvc-mountainside-park-city',
    title: "Marriott's Mountainside Park City",
    vertical: 'resort',
    ring: 1,
    location: 'Park City, Utah',
    region: 'Mountain West',
    price: 3980,
    effectiveCost: 210,
    rating: 4.91,
    durationHours: 3.4,
    avgTempF: 43,
    distanceToCenterMi: 0.3,
    basePriority: 2.26,
    goalTags: ['Adventure', 'Family Bonding', 'Wellness & Spa'],
    perkBadges: ['Abound Villa · 3,900 pts', 'Ski-In/Ski-Out', '2BR Lock-Off'],
    summary:
      'True ski-in/ski-out Abound mountain club at the base of Park City Mountain with heated outdoor slope-side pools, ski valet, and 2BR Lock-Off villas.',
    imageUrl:
      'https://images.unsplash.com/photo-1542718610-a1d656d1884c?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1542718610-a1d656d1884c?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #121c29 0%, #274059 55%, #8ca7bd 100%)',
    isHero: true,
    aboundVilla: {
      villaLayouts: ['Studio', '1BR', '2BR Lock-Off'],
      sunThuPtsPerNight: 460,
      friSatPtsPerNight: 800,
      marginalTaxPerNight: 30,
      cashRackRateFriSat: 890,
      nearbyBonvoyHotelName: 'The St. Regis Deer Valley',
      nearbyBonvoyPtsPerNight: 88000,
      homeResortBrand: 'MVC',
    },
    specs: {
      maxGuests: 8,
      bedrooms: 2,
      sqft: 1290,
      directFlight: true,
      style: 'Abound Ski-In Villa',
      priceHistory: [4250, 4190, 4120, 4080, 4050, 4010, 3980],
      commissionPct: 10,
      consortiumPerk: 'Abound Owner Villa · Heated Slope-Side Locker + Underground Parking',
      onTripTimeWindow: '15:30 Ski Valet Drop',
      onTripStatus: 'VIP Ready',
      onTripCountdownMin: 60,
      qrPassCode: 'OAS-MVC-SLC-8841',
      localTaxiAddress: '1305 Lowell Ave, Park City, UT 84060',
    },
    hotspots: buildHotspots('airbnb_cabin'),
    liveInventory: {
      tiers: [
        { id: 'pc-studio', name: 'Slope-View Studio', priceDelta: -680, perks: ['Fireplace', 'Ski Valet'], remaining: 3 },
        { id: 'pc-1br', name: '1BR Mountain Villa', priceDelta: 0, perks: ['Full Kitchen', 'Soaking Tub'], remaining: 4 },
        { id: 'pc-2br', name: '2BR Lock-Off Ski Villa', priceDelta: 1040, perks: ['Full Lock-Off', 'Mountain Deck'], remaining: 2 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 0,
      availabilityCount: 9,
      conciergeName: 'Hannah Brooks, Mountain Host',
      conciergePhone: '+1 (435) 555-0128',
    },
  },
  // ---- THREE-RING INVENTORY: RING 2 (MARRIOTT BONVOY SISTER HOTEL BRIDGES) ----
  {
    id: 'bonvoy-ritz-carlton-maui',
    title: 'The Ritz-Carlton Maui, Kapalua',
    vertical: 'hotel',
    ring: 2,
    location: 'Kapalua, Maui, Hawaii',
    region: 'Pacific',
    price: 1280,
    effectiveCost: 780,
    rating: 4.9,
    durationHours: 6.4,
    avgTempF: 81,
    distanceToCenterMi: 3.1,
    basePriority: 2.12,
    goalTags: ['Anniversary', 'Culinary', 'Wellness & Spa'],
    perkBadges: ['Bonvoy · 72k pts/nt', '5th Night Free', 'Linked Elite Breakfast'],
    summary:
      'Ring 2 Marriott Bonvoy sister resort 10 minutes from Maui Ocean Club—ideal 2-night Fri–Sat weekend bridge with linked Platinum/Titanium perks.',
    imageUrl:
      'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #10202e 0%, #244a5e 55%, #a87b43 100%)',
    isHero: true,
    bonvoyBridge: {
      pointsPerNight: 72000,
      fifthNightFreeEligible: true,
      eliteBreakfastIncluded: true,
      brand: 'Ritz-Carlton',
    },
    specs: {
      maxGuests: 4,
      bedrooms: 1,
      sqft: 720,
      directFlight: true,
      style: 'Bonvoy Luxury Bridge',
      priceHistory: [1390, 1360, 1340, 1320, 1300, 1290, 1280],
      commissionPct: 12,
      consortiumPerk: 'Marriott STARS + Bonvoy Elite: $100 Credit + 4PM Checkout',
      onTripTimeWindow: '15:00 Weekend Bridge',
      onTripStatus: 'Confirmed',
      onTripCountdownMin: 130,
      qrPassCode: 'OAS-BNV-OGG-2041',
      localTaxiAddress: '1 Ritz-Carlton Dr, Kapalua, HI 96761',
    },
    hotspots: buildHotspots('hotel'),
    liveInventory: {
      tiers: [
        { id: 'rc-1', name: 'Ocean View King', priceDelta: 0, perks: ['Bonvoy Elite Upgrade', '4PM Late Checkout'], remaining: 5 },
        { id: 'rc-2', name: 'Club Level Residential Suite', priceDelta: 490, perks: ['5 Daily Culinary Presentations', 'Dedicated Concierge'], remaining: 2 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 8,
      availabilityCount: 7,
      conciergeName: 'Noelani Park, Bonvoy Ambassador',
      conciergePhone: '+1 (808) 555-0155',
    },
  },
  {
    id: 'bonvoy-st-regis-deer-valley',
    title: 'The St. Regis Deer Valley',
    vertical: 'hotel',
    ring: 2,
    location: 'Park City, Utah',
    region: 'Mountain West',
    price: 1540,
    effectiveCost: 920,
    rating: 4.93,
    durationHours: 3.4,
    avgTempF: 42,
    distanceToCenterMi: 1.4,
    basePriority: 2.1,
    goalTags: ['Anniversary', 'Culinary', 'Wellness & Spa'],
    perkBadges: ['Bonvoy · 88k pts/nt', '5th Night Free', 'Butler Service'],
    summary:
      'Funicular-accessed Ring 2 Bonvoy alpine palace pairing cleanly with Sun–Thu stays at Marriott’s Mountainside Park City.',
    imageUrl:
      'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #161822 0%, #2d3448 55%, #8f6b44 100%)',
    isHero: true,
    bonvoyBridge: {
      pointsPerNight: 88000,
      fifthNightFreeEligible: true,
      eliteBreakfastIncluded: true,
      brand: 'St. Regis',
    },
    specs: {
      maxGuests: 4,
      bedrooms: 1,
      sqft: 680,
      directFlight: true,
      style: 'Bonvoy Luxury Bridge',
      priceHistory: [1680, 1650, 1620, 1590, 1580, 1560, 1540],
      commissionPct: 12,
      consortiumPerk: 'Marriott STARS + Bonvoy Titanium: Daily Breakfast + Butler',
      onTripTimeWindow: '15:00 Funicular Arrival',
      onTripStatus: 'VIP Ready',
      onTripCountdownMin: 85,
      qrPassCode: 'OAS-BNV-SLC-9910',
      localTaxiAddress: '2300 Deer Valley Dr E, Park City, UT 84060',
    },
    hotspots: buildHotspots('hotel'),
    liveInventory: {
      tiers: [
        { id: 'sr-1', name: 'Deluxe Mountain King', priceDelta: 0, perks: ['St. Regis Butler', 'Elite Breakfast'], remaining: 4 },
        { id: 'sr-2', name: 'Astor Slope Suite', priceDelta: 620, perks: ['Fireplace Balcony', 'Champagne Sabering'], remaining: 2 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 9,
      availabilityCount: 6,
      conciergeName: 'Julian Vance, St. Regis Butler',
      conciergePhone: '+1 (435) 555-0199',
    },
  },
];

const VERTICAL_ORDER: Vertical[] = [
  'resort',
  'hotel',
  'cruise',
  'private_jet',
  'airbnb_cabin',
  'experience',
];

const PRICE_RANGES: Record<Vertical, [number, number]> = {
  resort: [420, 3900],
  hotel: [210, 2600],
  cruise: [1150, 7800],
  private_jet: [6400, 29500],
  airbnb_cabin: [190, 1850],
  experience: [140, 1480],
};

const STYLES_BY_VERTICAL: Record<Vertical, string[]> = {
  resort: ['Beachfront Sanctuary', 'Boutique Resort', 'Cliffside Spa', 'All-Inclusive Reserve'],
  hotel: ['Boutique Hotel', 'Design Hotel', 'Historic Palace', 'Urban Penthouse'],
  cruise: ['Expedition Yacht', 'Ocean Liner Suite', 'River Boutique', 'Polar Discovery'],
  private_jet: ['Heavy Jet Charter', 'Super-Midsize Charter', 'Light Jet Hop', 'Empty-Leg Private'],
  airbnb_cabin: ['A-Frame Cabin', 'Architectural Villa', 'Glass Treehouse', 'Alpine Chalet'],
  experience: ['Michelin Culinary', 'Private Yacht Charter', 'Guided Expedition', 'Thermal Wellness'],
};

function generateCatalog(totalCount = 624): TravelItem[] {
  const rand = mulberry32(20261219);
  const items: TravelItem[] = [...HERO_SHOWCASE_ITEMS];
  const remaining = Math.max(0, totalCount - items.length);

  for (let i = 0; i < remaining; i++) {
    const vertical = VERTICAL_ORDER[i % VERTICAL_ORDER.length];
    const dest = DESTINATIONS[Math.floor(rand() * DESTINATIONS.length)];
    const adjPool = ADJECTIVES[vertical];
    const nounPool = NOUNS[vertical];
    const adj = adjPool[Math.floor(rand() * adjPool.length)];
    const noun = nounPool[Math.floor(rand() * nounPool.length)];
    const cityShort = dest.location.split(',')[0];

    const [minP, maxP] = PRICE_RANGES[vertical];
    // Skewed distribution to emulate real-world travel inventory clustering
    const u = (rand() + rand()) / 2;
    const rawPrice = Math.round((minP + u * (maxP - minP)) / 10) * 10;
    const perkDiscount = 0.08 + rand() * 0.24;
    const effectiveCost = Math.max(80, Math.round((rawPrice * (1 - perkDiscount)) / 10) * 10);

    const rating = Number((4.05 + Math.pow(rand(), 0.72) * 0.94).toFixed(2));
    const durationHours = Number(
      Math.max(1.1, dest.baseFlightHours + (rand() - 0.5) * 3.2).toFixed(1),
    );
    const avgTempF = Math.round(dest.avgTempF + (rand() - 0.5) * 10);
    const distanceToCenterMi = Number((0.1 + Math.pow(rand(), 1.6) * 14.5).toFixed(1));

    const goalCount = 2 + (rand() > 0.55 ? 1 : 0);
    const goalTags: TripGoal[] = [];
    while (goalTags.length < goalCount) {
      const candidate = ALL_GOALS[Math.floor(rand() * ALL_GOALS.length)];
      if (!goalTags.includes(candidate)) {
        goalTags.push(candidate);
      }
    }

    const perkCount = 2 + (rand() > 0.65 ? 1 : 0);
    const perkBadges: string[] = [];
    while (perkBadges.length < perkCount) {
      const p = PERK_POOL[Math.floor(rand() * PERK_POOL.length)];
      if (!perkBadges.includes(p)) {
        perkBadges.push(p);
      }
    }

    const photos = PHOTO_POOLS[vertical];
    const panos = PANORAMA_POOLS[vertical];
    const grads = GRADIENTS[vertical];
    const styles = STYLES_BY_VERTICAL[vertical];
    const style = styles[Math.floor(rand() * styles.length)];

    // 7-point price history sparkline
    const priceHistory = Array.from({ length: 7 }, (_, idx) => {
      const drift = (6 - idx) * (rand() - 0.42) * 0.035;
      return Math.max(60, Math.round(rawPrice * (1 + drift)));
    });
    priceHistory[6] = rawPrice;

    const basePriority = Number((0.72 + Math.pow(rand(), 1.45) * 1.35).toFixed(3));
    const availabilityCount = 1 + Math.floor(rand() * 11);
    const tierDelta = Math.round((rawPrice * (0.22 + rand() * 0.25)) / 10) * 10;

    const hour = 8 + Math.floor(rand() * 12);
    const minute = rand() > 0.5 ? '00' : '30';
    // Tag ~12% of generated hotels/resorts as Ring 2 Marriott Bonvoy sister properties; rest Ring 3 Open-Market
    const isRing2Bonvoy = (vertical === 'hotel' || vertical === 'resort') && i % 9 === 0;
    const bonvoyPts = Math.round((rawPrice * 55) / 1000) * 1000;

    items.push({
      id: `oasis-${vertical}-${String(i + 1).padStart(4, '0')}`,
      title: `${adj} ${cityShort} ${noun}`,
      vertical,
      ring: isRing2Bonvoy ? 2 : 3,
      bonvoyBridge: isRing2Bonvoy
        ? {
            pointsPerNight: Math.max(25000, Math.min(95000, bonvoyPts)),
            fifthNightFreeEligible: true,
            eliteBreakfastIncluded: true,
            brand: vertical === 'resort' ? 'JW Marriott' : 'Autograph Collection',
          }
        : undefined,
      location: dest.location,
      region: dest.region,
      price: rawPrice,
      effectiveCost,
      rating,
      durationHours,
      avgTempF,
      distanceToCenterMi,
      basePriority,
      goalTags,
      perkBadges,
      summary: `${style} in ${dest.location} curated for ${goalTags.slice(0, 2).join(' & ').toLowerCase()} travelers—${dest.vibe.join(', ').toLowerCase()} character with ${perkBadges[0].toLowerCase()}.`,
      imageUrl: photos[(i + Math.floor(rand() * photos.length)) % photos.length],
      panoramaUrl: panos[i % panos.length],
      fallbackGradient: grads[i % grads.length],
      specs: {
        maxGuests: vertical === 'private_jet' ? 8 + Math.floor(rand() * 8) : 2 + Math.floor(rand() * 5),
        bedrooms: vertical === 'experience' || vertical === 'private_jet' ? undefined : 1 + Math.floor(rand() * 3),
        sqft: vertical === 'experience' ? undefined : 420 + Math.floor(rand() * 1900),
        vesselOrAircraft:
          vertical === 'private_jet'
            ? adj
            : vertical === 'cruise'
              ? `M/S ${adj}`
              : undefined,
        directFlight: durationHours <= 6.5 ? rand() > 0.22 : rand() > 0.52,
        style,
        priceHistory,
        commissionPct: 8 + Math.floor(rand() * 10),
        consortiumPerk: CONSORTIUM_PERKS[i % CONSORTIUM_PERKS.length],
        onTripTimeWindow: `${String(hour).padStart(2, '0')}:${minute} Local`,
        onTripStatus: ON_TRIP_STATUSES[i % ON_TRIP_STATUSES.length],
        onTripCountdownMin: 15 + Math.floor(rand() * 260),
        qrPassCode: `OAS-${vertical.slice(0, 3).toUpperCase()}-${1000 + i}`,
        localTaxiAddress: `${100 + (i % 890)} Grand Promenade, ${dest.location}`,
      },
      hotspots: buildHotspots(vertical),
      liveInventory: {
        tiers: [
          {
            id: 'std',
            name: vertical === 'private_jet' ? 'Standard Charter Slot' : 'Signature Suite',
            priceDelta: 0,
            perks: perkBadges.slice(0, 2),
            remaining: Math.max(1, Math.ceil(availabilityCount * 0.6)),
          },
          {
            id: 'prem',
            name: vertical === 'private_jet' ? 'VIP Tarmac + Catering' : 'Panoramic Corner Penthouse',
            priceDelta: tierDelta,
            perks: [...perkBadges.slice(0, 1), 'Dedicated Host', 'Priority Transfer'],
            remaining: Math.max(1, Math.floor(availabilityCount * 0.4)),
          },
        ],
        refundableAvailable: rand() > 0.12,
        refundableSurchargePct: 7 + Math.floor(rand() * 6),
        availabilityCount,
        conciergeName: ['Claire Laurent', 'Kenji Sato', 'Mateo Rossi', 'Amara Okafor', 'Liam Vance'][i % 5],
        conciergePhone: `+1 (800) 555-${String(1000 + (i % 8999)).padStart(4, '0')}`,
      },
    });
  }

  return items;
}

function buildSpatialEnrichment(item: TravelItem, idx: number): TravelItem {
  const pool = PHOTO_POOLS[item.vertical];
  const galleryUrls: string[] = [item.imageUrl];
  for (let g = 0; g < 4; g++) {
    const candidate = pool[(idx + g + 1) % pool.length];
    if (!galleryUrls.includes(candidate)) {
      galleryUrls.push(candidate);
    }
  }

  // Deterministic 14-day date-flex rate curve (Fri/Sat bump, Tue/Wed dip)
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dateFlexCurve = Array.from({ length: 14 }, (_, d) => {
    const dow = (d + (idx % 7)) % 7;
    const weekendBump = dow === 5 || dow === 6 ? 1.16 : dow === 2 || dow === 3 ? 0.88 : 0.96;
    const wave = 1 + Math.sin((d + idx) * 0.7) * 0.05;
    const dayPrice = Math.max(80, Math.round((item.price * weekendBump * wave) / 5) * 5);
    return {
      offsetDays: d,
      label: `${dayNames[dow]} +${d}d`,
      price: dayPrice,
    };
  });

  const walkMin = Math.max(3, Math.round(item.distanceToCenterMi * 14));
  const transitMin = Math.max(4, Math.round(item.distanceToCenterMi * 6 + 3));
  const driveMin = Math.max(3, Math.round(item.distanceToCenterMi * 2.8 + 2));

  const miniMap = {
    centerLabel: item.location.split(',')[0],
    walkMin,
    transitMin,
    driveMin,
    anchorX: 34 + ((idx * 17) % 32),
    anchorY: 36 + ((idx * 13) % 28),
    pois: [
      { name: 'Transit Hub', x: 22 + ((idx * 7) % 18), y: 26 + ((idx * 11) % 20), kind: 'transit' as const },
      { name: 'Signature Dining', x: 64 + ((idx * 9) % 22), y: 34 + ((idx * 5) % 24), kind: 'dining' as const },
      { name: 'Waterfront / Core', x: 52 + ((idx * 13) % 28), y: 68 + ((idx * 7) % 18), kind: 'landmark' as const },
    ],
  };

  const wifiMbps = item.vertical === 'private_jet' ? 140 : 120 + ((idx * 37) % 260);
  const rollInShower = idx % 3 !== 2;
  const traitPhysics = {
    wifiMbps,
    workspaceType:
      item.vertical === 'private_jet'
        ? 'Starlink Club Table + 110V'
        : item.ring === 1
          ? 'Dedicated Villa Dining Desk'
          : 'Ergonomic Desk + USB-C Dock',
    stepFreeClearanceIn: rollInShower ? 36 : 32,
    rollInShower,
    petPolicy:
      item.vertical === 'private_jet'
        ? 'Cabin Pet Eligible (No Crate)'
        : idx % 4 === 0
          ? 'Cabin Pet Eligible (≤25 lb)'
          : 'Service Animals Only',
    petMaxLbs: item.vertical === 'private_jet' ? 80 : idx % 4 === 0 ? 25 : 0,
  };

  const floorplan =
    item.vertical === 'private_jet'
      ? {
          kind: 'aircraft_cabin' as const,
          title: `${item.specs.vesselOrAircraft ?? 'Heavy Jet'} Cabin Seat Map`,
          zones: [
            { id: 'z-galley', label: 'Forward Galley & Crew', dimensions: '6.2 ft', highlight: 'Michelin Cold/Hot Prep', x: 4, y: 18, w: 18, h: 64 },
            { id: 'z-club', label: 'Forward 4-Seat Club', dimensions: '11.4 ft', highlight: 'Full Recline + Conference', x: 24, y: 18, w: 30, h: 64 },
            { id: 'z-divan', label: 'Aft Divan & Dining', dimensions: '12.1 ft', highlight: 'Berthable 3-Seat Divan', x: 56, y: 18, w: 26, h: 64 },
            { id: 'z-lav', label: 'Private Lav & Baggage', dimensions: '5.5 ft', highlight: 'In-Flight Accessible', x: 84, y: 18, w: 12, h: 64 },
          ],
        }
      : item.vertical === 'cruise'
        ? {
            kind: 'cruise_deck' as const,
            title: `${item.specs.vesselOrAircraft ?? 'Expedition Vessel'} Deck 9 Midship Plan`,
            zones: [
              { id: 'z-balc', label: 'Heated Starboard Balcony', dimensions: '140 sq ft', highlight: 'Unobstructed Glacier Sightline', x: 6, y: 10, w: 88, h: 22 },
              { id: 'z-salon', label: 'Living Salon & Desk', dimensions: '280 sq ft', highlight: '180 Mbps Starlink + Bar', x: 6, y: 36, w: 48, h: 52 },
              { id: 'z-berth', label: 'Master King & Bath', dimensions: '265 sq ft', highlight: '36" Step-Free Roll-In', x: 56, y: 36, w: 38, h: 52 },
            ],
          }
        : item.ring === 1 || item.aboundVilla
          ? {
              kind: 'villa_floorplan' as const,
              title: '2BR Lock-Off Abound Villa Floorplan',
              zones: [
                { id: 'z-master', label: 'Master King Suite', dimensions: '420 sq ft', highlight: 'Ocean Lanai + Soaking Tub', x: 6, y: 12, w: 34, h: 76 },
                { id: 'z-living', label: 'Full Kitchen & Living', dimensions: '540 sq ft', highlight: 'Dining + Queen Sleeper', x: 42, y: 12, w: 28, h: 76 },
                { id: 'z-lockoff', label: 'Lock-Off Studio Suite', dimensions: '380 sq ft', highlight: 'Separate Keyed Entry + Kitchenette', x: 72, y: 12, w: 22, h: 76 },
              ],
            }
          : {
              kind: 'hotel_suite' as const,
              title: `${item.specs.style} Floorplan (${item.specs.sqft ?? 780} sq ft)`,
              zones: [
                { id: 'z-terrace', label: 'Private View Balcony', dimensions: '110 sq ft', highlight: 'Panoramic Sightline', x: 6, y: 10, w: 88, h: 20 },
                { id: 'z-bed', label: 'King Bedroom & Desk', dimensions: '390 sq ft', highlight: `${wifiMbps} Mbps Wi-Fi · Work Desk`, x: 6, y: 34, w: 54, h: 54 },
                { id: 'z-bath', label: 'Marble Bath Sanctuary', dimensions: '210 sq ft', highlight: rollInShower ? '36" Roll-In Shower' : 'Deep Soaking Tub', x: 62, y: 34, w: 32, h: 54 },
              ],
            };

  const extraSpecHotspots: PanoramaHotspot[] = [
    {
      id: 'hs-desk',
      label: 'Workspace Desk',
      detail: `${traitPhysics.workspaceType} · Verified ${traitPhysics.wifiMbps} Mbps symmetrical Wi-Fi.`,
      xPct: 40,
      yPct: 62,
    },
    {
      id: 'hs-bath',
      label: item.ring === 1 ? '2BR Lock-Off Door' : 'Bath & Accessibility Clearance',
      detail:
        item.ring === 1
          ? 'Acoustic double-locked interior partition separating Master 1BR from independent Studio entrance.'
          : `${traitPhysics.stepFreeClearanceIn}" door width · ${traitPhysics.rollInShower ? 'Zero-threshold roll-in shower verified' : 'Standard threshold tub/shower'}.`,
      xPct: 67,
      yPct: 36,
    },
  ];

  const mergedHotspots = [...item.hotspots];
  for (const eh of extraSpecHotspots) {
    if (!mergedHotspots.some((h) => h.id === eh.id)) {
      mergedHotspots.push(eh);
    }
  }

  return {
    ...item,
    galleryUrls,
    dateFlexCurve,
    miniMap,
    traitPhysics,
    floorplan,
    hotspots: mergedHotspots,
  };
}

export const TRAVEL_CATALOG: TravelItem[] = generateCatalog(624).map((item, idx) =>
  buildSpatialEnrichment(item, idx),
);

export const TRAVEL_CATALOG_BY_ID: Record<string, TravelItem> = Object.fromEntries(
  TRAVEL_CATALOG.map((item) => [item.id, item]),
);

export function getAxisValue(
  item: TravelItem,
  axis: AxisKey,
  effectiveCostMode: boolean,
): number {
  if (axis === 'price' && effectiveCostMode) {
    return item.effectiveCost;
  }
  return item[axis];
}

export const AXIS_META: Record<
  AxisKey,
  { label: string; shortLabel: string; format: (v: number) => string; unit: string }
> = {
  price: {
    label: 'Price',
    shortLabel: 'Cost',
    format: (v) => `$${Math.round(v).toLocaleString()}`,
    unit: 'USD',
  },
  effectiveCost: {
    label: 'Effective Cost',
    shortLabel: 'Net Cost',
    format: (v) => `$${Math.round(v).toLocaleString()}`,
    unit: 'Net USD',
  },
  rating: {
    label: 'Guest Rating',
    shortLabel: 'Rating',
    format: (v) => `${v.toFixed(2)}★`,
    unit: '★',
  },
  durationHours: {
    label: 'Flight Time',
    shortLabel: 'Flight',
    format: (v) => `${v.toFixed(1)}h`,
    unit: 'hrs',
  },
  avgTempF: {
    label: 'Avg Temp',
    shortLabel: 'Temp',
    format: (v) => `${Math.round(v)}°F`,
    unit: '°F',
  },
  distanceToCenterMi: {
    label: 'Distance to Center',
    shortLabel: 'Dist',
    format: (v) => `${v.toFixed(1)} mi`,
    unit: 'mi',
  },
};

export const VERTICAL_LABELS: Record<Vertical, string> = {
  resort: 'Resort',
  hotel: 'Hotel',
  cruise: 'Cruise',
  private_jet: 'Private Jet',
  airbnb_cabin: 'Cabin & Villa',
  experience: 'Experience',
};
