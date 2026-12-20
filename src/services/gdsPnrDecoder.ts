import type { TripDockSegment } from '../types/oasis';

export interface DecodedGdsPassenger {
  index: string;
  lastName: string;
  firstName: string;
}

export interface DecodedGdsSegment {
  kind: 'air' | 'hotel' | 'cruise' | 'villa';
  carrierOrChain: string;
  flightOrCode: string;
  bookingClass: string;
  dateRange: string;
  routeOrCity: string;
  statusCode: string;
  passengerCount: number;
  timesLabel?: string;
  rateUsd: number;
  pnrLocator: string;
  tripDockSegment: Omit<TripDockSegment, 'segmentId'>;
}

export interface GdsPnrDecodeResult {
  locator: string;
  sourceSystem: 'Sabre' | 'Amadeus' | 'Travelport' | 'Supplier Invoice';
  passengers: DecodedGdsPassenger[];
  segments: DecodedGdsSegment[];
}

export const SAMPLE_SABRE_PNR = `RLOC: OAS74K
1.1SMITH/JOHN
2.1SMITH/JANE
1 AA 104 J 14MAY JFKFCO HK2 1730 0815+1
2 HHL MC HK1 FCO 15MAY-20MAY 1BR SUITE /RT-USD640.00 /CF-MVC9921`;

const MONTH_MAP: Record<string, string> = {
  JAN: '01',
  FEB: '02',
  MAR: '03',
  APR: '04',
  MAY: '05',
  JUN: '06',
  JUL: '07',
  AUG: '08',
  SEP: '09',
  OCT: '10',
  NOV: '11',
  DEC: '12',
};

function parseGdsDate(ddMmm: string, year = '2027'): string {
  const m = ddMmm.toUpperCase().match(/^(\d{2})([A-Z]{3})$/);
  if (!m) return `${year}-05-14`;
  const mm = MONTH_MAP[m[2]] ?? '05';
  return `${year}-${mm}-${m[1]}`;
}

/**
 * Decodes raw Sabre / Amadeus / Travelport GDS terminal PNR blocks and hotel/villa
 * confirmation lines into structured TripDock segments.
 */
export function decodeRawGdsPnr(rawText: string): GdsPnrDecodeResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const locatorMatch = rawText.match(/\b(?:RLOC|PNR|LOC|REF)[:\s#-]*([A-Z0-9]{5,8})\b/i);
  const locator = locatorMatch ? locatorMatch[1].toUpperCase() : `GDS${String(Date.now()).slice(-4)}`;

  const sourceSystem: GdsPnrDecodeResult['sourceSystem'] = /1\.1[A-Z]+\/[A-Z]+/i.test(rawText)
    ? 'Sabre'
    : /RP\/[A-Z0-9]+/i.test(rawText)
      ? 'Amadeus'
      : /HHL\s+[A-Z]{2}/i.test(rawText)
        ? 'Travelport'
        : 'Supplier Invoice';

  const passengers: DecodedGdsPassenger[] = [];
  for (const line of lines) {
    const paxM = line.match(/^(\d+\.\d+)\s*([A-Z]+)\/([A-Z]+)/i);
    if (paxM) {
      passengers.push({
        index: paxM[1],
        lastName: paxM[2].toUpperCase(),
        firstName: paxM[3].toUpperCase(),
      });
    }
  }

  const defaultPaxCount = Math.max(1, passengers.length || 2);
  const segments: DecodedGdsSegment[] = [];

  for (const line of lines) {
    // 1. Air Segment: e.g., `1 AA 104 J 14MAY JFKFCO HK2 1730 0815+1` or `AA 104 J 14MAY JFKFCO HK2 1730 0815+1`
    const airM = line.match(
      /^(?:\d+\s+)?([A-Z0-9]{2})\s*(\d{1,4})\s+([A-Z])\s+(\d{2}[A-Z]{3})\s+([A-Z]{3})([A-Z]{3})\s+(HK|SS|RR)(\d)(?:\s+(\d{4})\s+(\d{4}(?:\+\d)?))?/i,
    );
    if (airM) {
      const carrier = airM[1].toUpperCase();
      const flightNum = airM[2];
      const cls = airM[3].toUpperCase();
      const depDate = parseGdsDate(airM[4]);
      const orig = airM[5].toUpperCase();
      const dest = airM[6].toUpperCase();
      const statusCode = `${airM[7].toUpperCase()}${airM[8]}`;
      const paxCount = Number(airM[8]) || defaultPaxCount;
      const timesLabel = airM[9] && airM[10] ? `${airM[9]} → ${airM[10]}` : undefined;
      const rateUsd = cls === 'F' ? 4200 : cls === 'J' || cls === 'C' ? 2850 : 780;

      segments.push({
        kind: 'air',
        carrierOrChain: carrier,
        flightOrCode: `${carrier} ${flightNum}`,
        bookingClass: cls,
        dateRange: depDate,
        routeOrCity: `${orig} → ${dest}`,
        statusCode,
        passengerCount: paxCount,
        timesLabel,
        rateUsd,
        pnrLocator: locator,
        tripDockSegment: {
          itemId: `gds-air-${carrier}-${flightNum}-${locator}`,
          title: `${carrier} ${flightNum} (${orig} → ${dest}) · Class ${cls}`,
          vertical: 'private_jet',
          location: `${orig} to ${dest}`,
          region: dest === 'FCO' || dest === 'LHR' ? 'Europe' : 'Global',
          imageUrl: 'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=800&q=80',
          tierName: `GDS Class ${cls} · ${statusCode}${timesLabel ? ` (${timesLabel})` : ''}`,
          adults: paxCount,
          children: 0,
          checkIn: depDate,
          checkOut: depDate,
          refundable: cls === 'J' || cls === 'F' || cls === 'C',
          price: rateUsd,
          effectiveCost: Math.round(rateUsd * 0.92),
          status: 'confirmed',
          pnr: locator,
        },
      });
      continue;
    }

    // 2. Hotel / Villa Segment: e.g., `HHL MC HK1 HNL 15MAY-20MAY 1BR OCEANVIEW /RT-USD520.00 /CF-MVC8842`
    const hhlM = line.match(
      /^(?:\d+\s+)?HHL\s+([A-Z]{2})\s+(HK\d)\s+([A-Z]{3})\s+(\d{2}[A-Z]{3})-(\d{2}[A-Z]{3})(.*)$/i,
    );
    if (hhlM) {
      const chain = hhlM[1].toUpperCase();
      const statusCode = hhlM[2].toUpperCase();
      const city = hhlM[3].toUpperCase();
      const checkIn = parseGdsDate(hhlM[4]);
      const checkOut = parseGdsDate(hhlM[5]);
      const rest = hhlM[6] ?? '';
      const rateM = rest.match(/\/RT-[A-Z]{3}(\d+(?:\.\d+)?)/i);
      const cfM = rest.match(/\/CF-([A-Z0-9-]+)/i);
      const nightly = rateM ? Math.round(Number(rateM[1])) : 480;
      const totalRate = nightly * 5;
      const cfCode = cfM ? cfM[1].toUpperCase() : locator;
      const chainName =
        chain === 'MC'
          ? 'Marriott / MVC Preferred'
          : chain === 'FS'
            ? 'Four Seasons Preferred'
            : chain === 'RZ'
              ? 'Ritz-Carlton STARS'
              : `${chain} Luxury Hotel`;

      segments.push({
        kind: chain === 'MC' ? 'villa' : 'hotel',
        carrierOrChain: chain,
        flightOrCode: cfCode,
        bookingClass: 'STARS / Preferred',
        dateRange: `${checkIn} → ${checkOut}`,
        routeOrCity: city,
        statusCode,
        passengerCount: defaultPaxCount,
        rateUsd: totalRate,
        pnrLocator: cfCode,
        tripDockSegment: {
          itemId: `gds-hhl-${chain}-${city}-${cfCode}`,
          title: `${chainName} (${city})`,
          vertical: chain === 'MC' ? 'resort' : 'hotel',
          location: city,
          region: city === 'HNL' || city === 'OGG' ? 'Hawaii' : 'Europe',
          imageUrl: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=800&q=80',
          tierName: `GDS ${chain} ${statusCode} · $${nightly}/nt`,
          adults: defaultPaxCount,
          children: 0,
          checkIn,
          checkOut,
          refundable: true,
          price: totalRate,
          effectiveCost: Math.round(totalRate * 0.88),
          status: 'confirmed',
          pnr: cfCode,
        },
      });
    }
  }

  return {
    locator,
    sourceSystem,
    passengers,
    segments,
  };
}
