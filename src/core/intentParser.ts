import type {
  ParsedSearchFilters,
  ParsedSearchIntent,
  SearchChip,
  SpatialBoundsIntent,
  Vertical,
} from '../types/oasis';

const VERTICAL_PATTERNS: { vertical: Vertical; pattern: RegExp; label: string }[] = [
  { vertical: 'cruise', pattern: /\b(cruise|cruises|voyage|ship|glacier|sail|sailing)\b/i, label: 'Cruise' },
  { vertical: 'private_jet', pattern: /\b(jet|jets|private jet|gulfstream|charter|aviation|g650|tarmac)\b/i, label: 'Private Jet' },
  { vertical: 'resort', pattern: /\b(resort|resorts|bungalow|overwater|casino|bellagio|beach club|all-inclusive)\b/i, label: 'Resort' },
  { vertical: 'hotel', pattern: /\b(hotel|hotels|boutique hotel|penthouse|palace|suite)\b/i, label: 'Hotel' },
  { vertical: 'airbnb_cabin', pattern: /\b(cabin|cabins|a-frame|chalet|villa|airbnb|treehouse|mountain cabin)\b/i, label: 'Cabin & Villa' },
  { vertical: 'experience', pattern: /\b(experience|experiences|tasting|sommelier|tour|excursion|yacht|chef|spa ritual)\b/i, label: 'Experience' },
];

const REGION_HINTS = [
  'alaska',
  'amalfi',
  'italy',
  'manhattan',
  'new york',
  'las vegas',
  'vegas',
  'bora bora',
  'jackson hole',
  'wyoming',
  'lisbon',
  'portugal',
  'kyoto',
  'japan',
  'santorini',
  'greece',
  'aspen',
  'colorado',
  'maldives',
  'big sur',
  'california',
  'lake como',
  'tulum',
  'mexico',
  'queenstown',
  'new zealand',
  'iceland',
  'reykjavik',
  'st. barths',
  'marrakech',
  'morocco',
  'banff',
  'maui',
  'hawaii',
  'paris',
  'france',
  'zermatt',
  'switzerland',
  'turks',
  'cape town',
  'mediterranean',
  'caribbean',
  'europe',
  'asia',
  'pacific',
];

const STOP_WORDS = new Set([
  'show',
  'me',
  'find',
  'search',
  'for',
  'trip',
  'a',
  'an',
  'the',
  'in',
  'to',
  'with',
  'under',
  'below',
  'over',
  'above',
  'less',
  'than',
  'and',
  'or',
  'of',
  'on',
  'at',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'direct',
  'nonstop',
  'flight',
  'flights',
  'guests',
  'people',
  'warm',
  'hot',
  'cold',
  'cool',
  'best',
  'top',
  'rated',
  'near',
  'close',
  'center',
  'budget',
  'cheap',
]);

export function parse4DSearchIntent(rawQuery: string): ParsedSearchIntent {
  const query = rawQuery.trim();
  const filters: ParsedSearchFilters = {};
  const spatialBounds: SpatialBoundsIntent = {};
  const chips: SearchChip[] = [];

  if (!query) {
    return {
      rawQuery: '',
      filters,
      spatialBounds,
      semanticKeywords: [],
      chips,
    };
  }

  // 1. Price ceiling: "under $2,500", "below 1500", "< $3k", "max $4000"
  const maxPriceMatch = query.match(
    /(?:under|below|max|<=|<|less than)\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?/i,
  );
  if (maxPriceMatch) {
    let val = parseFloat(maxPriceMatch[1].replace(/,/g, ''));
    if (maxPriceMatch[2]) val *= 1000;
    if (Number.isFinite(val) && val > 0) {
      filters.maxPrice = Math.round(val);
      spatialBounds.targetXMax = Math.round(val);
      spatialBounds.suggestedXAxis = 'price';
      chips.push({
        id: 'maxPrice',
        kind: 'spatial',
        key: 'maxPrice',
        label: `X ≤ $${Math.round(val).toLocaleString()}`,
      });
    }
  }

  // 2. Price floor: "over $2000", "above $1k"
  const minPriceMatch = query.match(/(?:over|above|min|>=|>)\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?/i);
  if (minPriceMatch) {
    let val = parseFloat(minPriceMatch[1].replace(/,/g, ''));
    if (minPriceMatch[2]) val *= 1000;
    if (Number.isFinite(val) && val > 0) {
      filters.minPrice = Math.round(val);
      spatialBounds.targetXMin = Math.round(val);
      chips.push({
        id: 'minPrice',
        kind: 'spatial',
        key: 'minPrice',
        label: `X ≥ $${Math.round(val).toLocaleString()}`,
      });
    }
  }

  // 3. Temperature / Warm / Beach / Tropical / Alpine intent
  const explicitTemp = query.match(/(?:over|above|>=|>)\s*(\d{2,3})\s*°?\s*f/i);
  if (explicitTemp) {
    const t = parseInt(explicitTemp[1], 10);
    filters.minTempF = t;
    spatialBounds.suggestedYAxis = 'avgTempF';
    spatialBounds.targetYMin = t;
    chips.push({
      id: 'minTempF',
      kind: 'spatial',
      key: 'minTempF',
      label: `Y ≥ ${t}°F`,
    });
  } else if (/\b(warm|tropical|sunny|beach|lagoon|hot)\b/i.test(query)) {
    filters.minTempF = 74;
    spatialBounds.suggestedYAxis = 'avgTempF';
    spatialBounds.targetYMin = 74;
    chips.push({
      id: 'minTempF',
      kind: 'spatial',
      key: 'minTempF',
      label: 'Warm (Y ≥ 74°F)',
    });
  }

  // 4. Flight duration / direct flight
  if (/\b(direct|nonstop|non-stop)\b/i.test(query)) {
    filters.directFlight = true;
    chips.push({
      id: 'directFlight',
      kind: 'filter',
      key: 'directFlight',
      label: 'Direct Flight',
    });
  }
  const durationMatch = query.match(/(?:under|within|<|max)\s*(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)\b/i);
  if (durationMatch) {
    const hrs = parseFloat(durationMatch[1]);
    filters.maxDurationHours = hrs;
    spatialBounds.suggestedYAxis = 'durationHours';
    spatialBounds.targetYMax = hrs;
    chips.push({
      id: 'maxDurationHours',
      kind: 'spatial',
      key: 'maxDurationHours',
      label: `Flight ≤ ${hrs}h`,
    });
  }

  // 5. Guest count: "for 2", "4 guests", "6 people"
  const guestMatch = query.match(/(?:for\s+(\d+)|(\d+)\s+(?:guests?|people|adults|travelers))/i);
  if (guestMatch) {
    const count = parseInt(guestMatch[1] ?? guestMatch[2], 10);
    if (count > 0 && count <= 20) {
      filters.guests = count;
      chips.push({
        id: 'guests',
        kind: 'filter',
        key: 'guests',
        label: `${count} Guests`,
      });
    }
  }

  // 6. Rating threshold: "4.8+", "top rated", "5 star"
  const ratingMatch = query.match(/\b(4\.\d)\s*\+?\s*(?:stars?|★|rating)?\b/i);
  if (ratingMatch) {
    const r = parseFloat(ratingMatch[1]);
    filters.minRating = r;
    if (!spatialBounds.suggestedYAxis) spatialBounds.suggestedYAxis = 'rating';
    spatialBounds.targetYMin = r;
    chips.push({
      id: 'minRating',
      kind: 'spatial',
      key: 'minRating',
      label: `Rating ≥ ${r}★`,
    });
  } else if (/\b(top rated|highest rated|5-star|five star)\b/i.test(query)) {
    filters.minRating = 4.75;
    if (!spatialBounds.suggestedYAxis) spatialBounds.suggestedYAxis = 'rating';
    spatialBounds.targetYMin = 4.75;
    chips.push({
      id: 'minRating',
      kind: 'spatial',
      key: 'minRating',
      label: 'Top Rated ≥ 4.75★',
    });
  }

  // 7. Verticals
  const matchedVerticals: Vertical[] = [];
  for (const vp of VERTICAL_PATTERNS) {
    if (vp.pattern.test(query)) {
      matchedVerticals.push(vp.vertical);
      chips.push({
        id: `vertical-${vp.vertical}`,
        kind: 'filter',
        key: `vertical:${vp.vertical}`,
        label: vp.label,
      });
    }
  }
  if (matchedVerticals.length > 0) {
    filters.verticals = matchedVerticals;
  }

  // 8. Destination / Region match
  const lower = query.toLowerCase();
  for (const region of REGION_HINTS) {
    if (lower.includes(region)) {
      filters.regionOrLocation = region;
      chips.push({
        id: 'regionOrLocation',
        kind: 'filter',
        key: 'regionOrLocation',
        label: `Region: ${region.replace(/\b\w/g, (c) => c.toUpperCase())}`,
      });
      break;
    }
  }

  // 9. Boutique / style keyword
  if (/\bboutique\b/i.test(query)) {
    filters.styleKeyword = 'boutique';
    chips.push({
      id: 'styleKeyword',
      kind: 'filter',
      key: 'styleKeyword',
      label: 'Style: Boutique',
    });
  }

  // 10. Semantic keywords for treemap weighting
  const tokens = query
    .toLowerCase()
    .replace(/\$[\d,]+k?/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));

  const semanticKeywords = Array.from(new Set(tokens)).slice(0, 6);
  if (semanticKeywords.length > 0 && chips.length === 0) {
    chips.push({
      id: 'semantic-0',
      kind: 'semantic',
      key: 'semantic',
      label: `Boost: "${semanticKeywords.slice(0, 2).join(', ')}"`,
    });
  }

  return {
    rawQuery: query,
    filters,
    spatialBounds,
    semanticKeywords,
    chips,
  };
}
