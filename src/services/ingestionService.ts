import type {
  CalendarBusyWindow,
  TravelItem,
  TripDockSegment,
  TripGoal,
  Vertical,
} from '../types/oasis';

/**
 * Parses a TikTok, Instagram, YouTube, or Pinterest URL/caption into a priority-boosted
 * "Saved Inspiration" TravelItem ready to drop onto the 4D spatial mosaic.
 */
export function parseSocialInspiration(
  urlOrCaption: string,
  customLabel?: string,
): TravelItem {
  const text = urlOrCaption.trim();
  const source = /tiktok/i.test(text)
    ? 'TikTok'
    : /instagram|instagr\.am|reel/i.test(text)
      ? 'Instagram'
      : /youtu\.?be/i.test(text)
        ? 'YouTube'
        : /pinterest|pin\.it/i.test(text)
          ? 'Pinterest'
          : 'Social';

  const lower = `${text} ${customLabel ?? ''}`.toLowerCase();

  let location = 'Amalfi Coast, Italy';
  let region = 'Mediterranean';
  let avgTempF = 77;
  if (/kyoto|tokyo|japan|ryokan/.test(lower)) {
    location = 'Kyoto, Japan';
    region = 'Asia';
    avgTempF = 68;
  } else if (/maui|oahu|hawaii|kauai/.test(lower)) {
    location = 'Maui, Hawaii';
    region = 'Pacific';
    avgTempF = 82;
  } else if (/aspen|park city|jackson|alps|zermatt|ski|cabin/.test(lower)) {
    location = 'Park City, Utah';
    region = 'Mountain West';
    avgTempF = 44;
  } else if (/lisbon|portugal/.test(lower)) {
    location = 'Lisbon & Cascais, Portugal';
    region = 'Europe';
    avgTempF = 72;
  } else if (/bora bora|maldives|lagoon/.test(lower)) {
    location = 'Bora Bora, French Polynesia';
    region = 'South Pacific';
    avgTempF = 84;
  }

  let vertical: Vertical = 'resort';
  if (/cabin|a-frame|chalet|airbnb/.test(lower)) vertical = 'airbnb_cabin';
  else if (/jet|gulfstream|charter/.test(lower)) vertical = 'private_jet';
  else if (/cruise|voyage|yacht/.test(lower)) vertical = 'cruise';
  else if (/restaurant|pasta|omakase|chef|tasting|tour/.test(lower)) vertical = 'experience';
  else if (/hotel|ryokan|penthouse/.test(lower)) vertical = 'hotel';

  const priceMatch = text.match(/\$\s*([\d,]+)/);
  const price = priceMatch ? Math.max(150, parseInt(priceMatch[1].replace(/,/g, ''), 10)) : 1640;
  const effectiveCost = Math.round(price * 0.82);

  const goalTags: TripGoal[] = ['Anniversary', 'Culinary'];
  if (/detox|spa|zen|ryokan/.test(lower)) goalTags.push('Digital Detox');
  else if (/ski|hike|dive|yacht|glacier/.test(lower)) goalTags.push('Adventure');

  const title =
    customLabel?.trim() ||
    (location.includes('Kyoto')
      ? 'Hidden Kyoto Moss Sanctuary Ryokan'
      : location.includes('Maui')
        ? 'Sunset Cliffside Bungalow & Reef Club'
        : location.includes('Park City')
          ? 'Timberline Alpine Glass Chalet'
          : 'Positano Lemon Grove Cliffside Villa');

  return {
    id: `social-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    vertical,
    ring: 3,
    location,
    region,
    price,
    effectiveCost,
    rating: 4.94,
    durationHours: 7.8,
    avgTempF,
    distanceToCenterMi: 0.9,
    basePriority: 2.65,
    goalTags: goalTags.slice(0, 3),
    perkBadges: [`Saved from ${source}`, 'Free Breakfast', 'Verified Venue'],
    summary: `Ingested from ${source} (${text.slice(0, 48)}${text.length > 48 ? '…' : ''}) — extracted destination, vertical, estimated rate, and Trip Goal fit.`,
    imageUrl:
      vertical === 'airbnb_cabin'
        ? 'https://images.unsplash.com/photo-1449158743715-0a90ebb6d2d8?auto=format&fit=crop&w=1000&q=85'
        : location.includes('Kyoto')
          ? 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1000&q=85'
          : 'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1000&q=85',
    panoramaUrl:
      'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=2200&q=85',
    fallbackGradient: 'linear-gradient(135deg, #1b1626 0%, #3a2b4a 55%, #c27834 100%)',
    isHero: true,
    isSocialImport: true,
    sourceAttribution: source,
    specs: {
      maxGuests: 4,
      bedrooms: 1,
      sqft: 1240,
      directFlight: true,
      style: 'Saved Inspiration',
      priceHistory: [price + 180, price + 140, price + 120, price + 80, price + 40, price + 20, price],
      commissionPct: 12,
      consortiumPerk: `Oasis ${source} Sync · Verified Direct Perks`,
      onTripTimeWindow: '17:00 Sunset Arrival',
      onTripStatus: 'VIP Ready',
      onTripCountdownMin: 50,
      qrPassCode: `OAS-SOC-${Math.floor(1000 + Math.random() * 8999)}`,
      localTaxiAddress: `Main Promenade 14, ${location}`,
    },
    hotspots: [
      { id: 'sh-1', label: 'Featured Viewpoint', detail: 'Exact terrace angle captured from your saved social post.', xPct: 32, yPct: 45 },
      { id: 'sh-2', label: 'Private Lounge', detail: 'Curated guest-only salon & dining terrace.', xPct: 68, yPct: 52 },
    ],
    liveInventory: {
      tiers: [
        { id: 'st1', name: 'Featured Signature Suite', priceDelta: 0, perks: ['Verified Video Suite', 'Free Breakfast'], remaining: 2 },
      ],
      refundableAvailable: true,
      refundableSurchargePct: 8,
      availabilityCount: 2,
      conciergeName: 'Giulia Conti, Local Fixer',
      conciergePhone: '+39 089 555 0192',
    },
  };
}

export interface ParsedConfirmationResult {
  segment: Omit<TripDockSegment, 'segmentId'>;
  detectedRegion: string;
}

/**
 * Parses pasted confirmation emails or airline/hotel/dining PNR text into a
 * confirmed TripSegment ready to insert into TripDock with 1-tap canvas re-scoping.
 */
export function parseConfirmationEmailOrPnr(rawText: string): ParsedConfirmationResult {
  const text = rawText.trim();
  const pnrMatch = text.match(/(?:PNR|Confirmation|Record Locator|Booking Ref|Conf\s*#?)[:\s#-]*([A-Z0-9]{5,8})\b/i);
  const pnr = (pnrMatch?.[1] ?? `OAS${Math.floor(100 + Math.random() * 899)}K`).toUpperCase();

  const priceMatch = text.match(/\$\s*([\d,]+(?:\.\d{2})?)/);
  const price = priceMatch ? Math.round(parseFloat(priceMatch[1].replace(/,/g, ''))) : 940;

  const isoDates = text.match(/\b20\d{2}-\d{2}-\d{2}\b/g) ?? [];
  const checkIn = isoDates[0] ?? '2027-03-14';
  const checkOut = isoDates[1] ?? '2027-03-19';

  const lower = text.toLowerCase();
  let vertical: Vertical = 'hotel';
  if (/\b(flight|united|delta|american airlines|airways|jfk|ogg|lax|lhr|sfo|boarding)\b/.test(lower)) {
    vertical = 'private_jet';
  } else if (/\b(cruise|voyage|embarkation|stateroom)\b/.test(lower)) {
    vertical = 'cruise';
  } else if (/\b(dinner|reservation|resy|opentable|tock|table for)\b/.test(lower)) {
    vertical = 'experience';
  } else if (/\b(resort|villa|ocean club|abound|ko olina)\b/.test(lower)) {
    vertical = 'resort';
  }

  let location = 'Maui, Hawaii';
  let region = 'Pacific';
  if (/amalfi|naples|italy|positano|rome/.test(lower)) {
    location = 'Amalfi Coast, Italy';
    region = 'Mediterranean';
  } else if (/lisbon|portugal/.test(lower)) {
    location = 'Lisbon & Cascais, Portugal';
    region = 'Europe';
  } else if (/park city|utah|aspen|jackson/.test(lower)) {
    location = 'Park City, Utah';
    region = 'Mountain West';
  } else if (/new york|manhattan|jfk|ewr/.test(lower)) {
    location = 'Manhattan, New York';
    region = 'North America';
  } else if (/kyoto|tokyo|japan/.test(lower)) {
    location = 'Kyoto, Japan';
    region = 'Asia';
  }

  const firstLine = text.split('\n').map((l) => l.trim()).find((l) => l.length > 4) ?? '';
  const title =
    firstLine.length > 5 && firstLine.length <= 68
      ? firstLine.replace(/^(subject|re|fwd):\s*/i, '')
      : `Confirmed ${vertical.replace('_', ' ')} (${pnr})`;

  return {
    detectedRegion: region,
    segment: {
      itemId: `imported-pnr-${pnr.toLowerCase()}`,
      title,
      vertical,
      location,
      region,
      imageUrl:
        vertical === 'private_jet'
          ? 'https://images.unsplash.com/photo-1540962351504-03099e0a754b?auto=format&fit=crop&w=900&q=80'
          : 'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=900&q=80',
      tierName: `Imported Email PNR · ${pnr}`,
      adults: 2,
      children: 0,
      checkIn,
      checkOut,
      refundable: true,
      price,
      effectiveCost: price,
      status: 'confirmed',
      pnr,
    },
  };
}

function normalizeIcsDate(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length >= 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  return '2027-03-15';
}

/**
 * Parses standard `.ics` (iCalendar) VEVENT blocks into CalendarBusyWindow records
 * so TripDock can automatically flag schedule conflicts.
 */
export function parseIcsCalendar(icsText: string): CalendarBusyWindow[] {
  const windows: CalendarBusyWindow[] = [];
  const blocks = icsText.split(/BEGIN:VEVENT/i).slice(1);

  blocks.forEach((block, idx) => {
    const startMatch = block.match(/DTSTART(?:;[^:]*)?:([^\r\n]+)/i);
    const endMatch = block.match(/DTEND(?:;[^:]*)?:([^\r\n]+)/i);
    const summaryMatch = block.match(/SUMMARY(?:;[^:]*)?:([^\r\n]+)/i);
    if (!startMatch) return;

    const startDate = normalizeIcsDate(startMatch[1]);
    const endDate = endMatch ? normalizeIcsDate(endMatch[1]) : startDate;
    windows.push({
      id: `ics-${Date.now()}-${idx}`,
      summary: summaryMatch?.[1]?.trim() || 'Busy Calendar Event',
      startDate,
      endDate,
    });
  });

  return windows;
}

/**
 * Parses Google Maps "Want to Go" JSON/GeoJSON or CSV rows into Saved Inspiration TravelItems.
 */
export function parseSavedPlaces(rawJsonOrCsv: string): TravelItem[] {
  const trimmed = rawJsonOrCsv.trim();
  if (!trimmed) return [];

  // Try JSON / GeoJSON first
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const records: Array<{ name: string; location?: string; note?: string }> = [];
      if (Array.isArray(parsed)) {
        for (const row of parsed) {
          if (row && typeof row === 'object') {
            const r = row as Record<string, unknown>;
            records.push({
              name: String(r.name ?? r.title ?? 'Saved Place'),
              location: r.location ? String(r.location) : undefined,
              note: r.note ? String(r.note) : undefined,
            });
          }
        }
      } else if (parsed && typeof parsed === 'object') {
        const fc = parsed as { features?: Array<{ properties?: Record<string, unknown> }> };
        for (const feat of fc.features ?? []) {
          const props = feat.properties ?? {};
          const loc = props.Location as Record<string, unknown> | undefined;
          records.push({
            name: String(props.Title ?? props.name ?? loc?.['Business Name'] ?? 'Saved Place'),
            location: String(loc?.Address ?? props.address ?? 'Saved Map Pin'),
          });
        }
      }
      return records.slice(0, 20).map((r) =>
        parseSocialInspiration(`Saved Maps Pin ${r.location ?? ''} ${r.note ?? ''}`, r.name),
      );
    } catch {
      // Fall through to CSV parser
    }
  }

  // CSV fallback: Name,Location,Category
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const items: TravelItem[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (i === 0 && /^name|title$/i.test(cols[0])) continue;
    if (!cols[0]) continue;
    items.push(
      parseSocialInspiration(
        `Google Maps ${cols.slice(1).join(' ')}`,
        cols[0],
      ),
    );
  }
  return items;
}
