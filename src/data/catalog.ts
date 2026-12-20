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

    items.push({
      id: `oasis-${vertical}-${String(i + 1).padStart(4, '0')}`,
      title: `${adj} ${cityShort} ${noun}`,
      vertical,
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

export const TRAVEL_CATALOG: TravelItem[] = generateCatalog(624);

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
