import type { SplitAndRejoinBlock } from './groupMediator';
import type { SaliencePolicyVector } from '../intelligence/salienceCompiler';
import type { TravelItem, TripConstitution, TripDockSegment } from '../types/oasis';

export type OnTripAnchorStatus =
  | 'completed'
  | 'active'
  | 'imminent'
  | 'upcoming'
  | 'disrupted';

export interface OnTripAnchor {
  id: string;
  itemId: string;
  title: string;
  vertical: TravelItem['vertical'];
  location: string;
  startMinute: number; // minutes from 00:00 (e.g., 570 = 09:30)
  endMinute: number;
  transitBufferMin: number;
  transitMode: 'walk' | 'rideshare' | 'ferry' | 'flight';
  gateOrRoom: string;
  pnr: string;
  statusLabel: string;
  status: OnTripAnchorStatus;
  countdownMin: number; // startMinute - nowMinute
  urgencyWeight: number; // drives treemap card area in on_trip mode
  gpsCoords: { xPct: number; yPct: number }; // 0..100 vector map coordinates
  gpsWalkMin: number;
  gpsTransitMin: number;
  weatherCrowdPill: string;
  localScriptName: string;
  localTaxiAddress: string;
  phoneticGuide: string;
  allergyCardText: string;
  mvcUtilityNote?: string;
  trackLabel?: string;
  isDisrupted?: boolean;
}

export interface GapFillerCandidate {
  item: TravelItem;
  walkMin: number;
  roundTripMin: number;
  recommendedStayMin: number;
  salienceFitScore: number;
  openWindowLabel: string;
  reason: string;
}

export interface OnTripFreeGap {
  id: string;
  startMinute: number;
  endMinute: number;
  durationMin: number;
  afterAnchorId: string;
  beforeAnchorId: string;
  candidates: GapFillerCandidate[];
}

export interface OnTripTimelineSnapshot {
  nowMinute: number;
  nowLabel: string;
  travelerGps: { xPct: number; yPct: number; label: string };
  anchors: OnTripAnchor[];
  completedAnchors: OnTripAnchor[];
  activeOrUpcomingAnchors: OnTripAnchor[];
  gaps: OnTripFreeGap[];
  splitTrackAnchors: OnTripAnchor[];
  urgencyByItemId: Record<string, number>;
}

export function formatMinutesAsClock(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * Generates a deterministic 17x17 QR-style boolean matrix from any PNR/pass code
 * for offline zero-network rendering in LOD 2A+ cards and Offline Vault.
 */
export function generateDeterministicQrMatrix(code: string, size = 17): boolean[][] {
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  // Standard 3 corner finder patterns (5x5 each)
  const drawFinder = (ox: number, oy: number) => {
    for (let dy = 0; dy < 5; dy++) {
      for (let dx = 0; dx < 5; dx++) {
        const border = dy === 0 || dy === 4 || dx === 0 || dx === 4;
        const center = dy === 2 && dx === 2;
        if (oy + dy < size && ox + dx < size) {
          grid[oy + dy][ox + dx] = border || center;
        }
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(size - 5, 0);
  drawFinder(0, size - 5);

  let seed = 2166136261;
  for (let i = 0; i < code.length; i++) {
    seed ^= code.charCodeAt(i);
    seed = Math.imul(seed, 16777619) >>> 0;
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inFinder =
        (r < 6 && c < 6) ||
        (r < 6 && c >= size - 6) ||
        (r >= size - 6 && c < 6);
      if (inFinder) continue;
      seed = (Math.imul(seed ^ (r * 31 + c * 17), 1664525) + 1013904223) >>> 0;
      grid[r][c] = (seed & 3) !== 0 && ((seed >>> 4) & 1) === 1;
    }
  }
  return grid;
}

const DEFAULT_FALLBACK_ANCHORS: Array<
  Omit<OnTripAnchor, 'status' | 'countdownMin' | 'urgencyWeight'>
> = [
  {
    id: 'ontrip-flight-ua1244',
    itemId: 'hero-alaskan-glacier-cruise',
    title: 'UA 1244 Nonstop → OGG (Maui)',
    vertical: 'private_jet',
    location: 'Kahului Airport · Gate B12',
    startMinute: 9 * 60 + 30, // 09:30 AM
    endMinute: 11 * 60 + 45, // 11:45 AM
    transitBufferMin: 35,
    transitMode: 'flight',
    gateOrRoom: 'Gate B12 · Seat 3A',
    pnr: 'OAS4910X',
    statusLabel: 'On Time · Gate B12',
    gpsCoords: { xPct: 16, yPct: 28 },
    gpsWalkMin: 8,
    gpsTransitMin: 14,
    weatherCrowdPill: '78°F · TSA Pre 6m',
    localScriptName: 'カフルイ空港 · Kahului OGG',
    localTaxiAddress: '1 Kahului Airport Rd, Kahului, HI 96732',
    phoneticGuide: 'Kah-hoo-LOO-ee Airport Terminal B',
    allergyCardText: 'SEVERE PEANUT & TREE NUT ALLERGY · NO NUT OILS (エピペン携帯 / ALERGIA SEVERA A NUECES)',
  },
  {
    id: 'ontrip-villa-checkin',
    itemId: 'mvc-maui-ocean-club',
    title: "Marriott's Maui Ocean Club · Check-In",
    vertical: 'resort',
    location: "Ka'anapali Beach · Villa 402",
    startMinute: 12 * 60 + 30, // 12:30 PM
    endMinute: 13 * 60 + 30, // 1:30 PM
    transitBufferMin: 40,
    transitMode: 'rideshare',
    gateOrRoom: 'Napili Tower · Villa 402 (2BR Lock-Off)',
    pnr: 'MVC8842',
    statusLabel: 'Checked In · Villa 402',
    gpsCoords: { xPct: 44, yPct: 42 },
    gpsWalkMin: 4,
    gpsTransitMin: 22,
    weatherCrowdPill: '82°F Sunny · Breezy',
    localScriptName: 'マリオット・マウイ・オーシャン・クラブ',
    localTaxiAddress: '100 Nohea Kai Dr, Lahaina, HI 96761',
    phoneticGuide: 'Marriott Kah-ah-nah-PAH-lee, Nohea Kai Drive',
    allergyCardText: 'SEVERE PEANUT & SHELLFISH ALLERGY · SEPARATE PREP SURFACE REQUIRED',
    mvcUtilityNote: '2BR Lock-Off: In-unit Bosch W/D, full Sub-Zero kitchen, Wi-Fi "MVC-Napili5G" / pass: Maui402!',
  },
  // Open 165-minute Free Afternoon Gap between 13:30 and 16:15!
  {
    id: 'ontrip-catamaran-charter',
    itemId: 'hero-overwater-bungalow',
    title: 'Ka’anapali Sunset Catamaran Sail',
    vertical: 'cruise',
    location: 'Whalers Village Beach Pier',
    startMinute: 16 * 60 + 15, // 4:15 PM
    endMinute: 18 * 60 + 15, // 6:15 PM
    transitBufferMin: 18,
    transitMode: 'walk',
    gateOrRoom: 'Slip 4 · Captain Kai',
    pnr: 'SAIL772',
    statusLabel: 'Boarding 4:00 PM · Slip 4',
    gpsCoords: { xPct: 62, yPct: 62 },
    gpsWalkMin: 10,
    gpsTransitMin: 10,
    weatherCrowdPill: '80°F · Calm Swell 2ft',
    localScriptName: 'ホエラーズ・ビレッジ桟橋',
    localTaxiAddress: '2435 Kaanapali Pkwy, Lahaina, HI 96761',
    phoneticGuide: 'Whalers Village Beachfront Loading Zone',
    allergyCardText: 'SEVERE PEANUT ALLERGY · NUT-FREE CATERING CONFIRMED WITH CAPTAIN',
  },
  {
    id: 'ontrip-anniversary-dinner',
    itemId: 'hero-manhattan-hotel',
    title: "Mama's Fish House · Anniversary Tasting",
    vertical: 'experience',
    location: 'Paia North Shore Cove',
    startMinute: 19 * 60 + 30, // 7:30 PM
    endMinute: 21 * 60 + 30, // 9:30 PM
    transitBufferMin: 35,
    transitMode: 'rideshare',
    gateOrRoom: 'Oceanfront Table 14 · Chef Brief Sent',
    pnr: 'RESY9041',
    statusLabel: 'Confirmed · 7:30 PM',
    gpsCoords: { xPct: 84, yPct: 36 },
    gpsWalkMin: 18,
    gpsTransitMin: 28,
    weatherCrowdPill: '74°F Clear · Low Wait',
    localScriptName: 'ママズ・フィッシュ・ハウス (パヤ)',
    localTaxiAddress: '799 Poho Pl, Paia, HI 96779',
    phoneticGuide: 'Mamas Fish House, 799 PO-ho Place, PAH-yah',
    allergyCardText: 'CHEF BRIEFED: ZERO PEANUTS / MACADAMIA CROSS-CONTACT · EPIPEN ON TABLE',
  },
];

/**
 * Computes real-time urgency weight for an anchor given `countdownMin = startMinute - nowMinute`.
 * Imminent / active / disrupted items expand into dominant hero tiles; completed past items compress.
 */
export function computeOnTripUrgencyWeight(params: {
  startMinute: number;
  endMinute: number;
  nowMinute: number;
  isDisrupted?: boolean;
}): { status: OnTripAnchorStatus; urgencyWeight: number; countdownMin: number } {
  const { startMinute, endMinute, nowMinute, isDisrupted } = params;
  const countdownMin = startMinute - nowMinute;

  if (isDisrupted) {
    return { status: 'disrupted', urgencyWeight: 4.85, countdownMin };
  }
  if (nowMinute > endMinute) {
    return { status: 'completed', urgencyWeight: 0.58, countdownMin };
  }
  if (nowMinute >= startMinute && nowMinute <= endMinute) {
    return { status: 'active', urgencyWeight: 3.9, countdownMin };
  }
  if (countdownMin > 0 && countdownMin <= 65) {
    // Smooth peak as departure/boarding approaches within 65m
    const urgencyBoost = 2.6 + ((65 - countdownMin) / 65) * 1.65;
    return {
      status: 'imminent',
      urgencyWeight: Number(urgencyBoost.toFixed(3)),
      countdownMin,
    };
  }
  if (countdownMin <= 180) {
    return { status: 'upcoming', urgencyWeight: 1.55, countdownMin };
  }
  return { status: 'upcoming', urgencyWeight: 0.92, countdownMin };
}

/**
 * Builds the complete On-Trip 4D chronological state:
 * - Chronological anchors seeded from `tripDock` (or realistic fallback itinerary)
 * - Phase 3C Split-and-Rejoin parallel sub-group tracks
 * - Fluid Gap-Filler Mini-Treemaps for every free window >= 60 minutes, filtered by
 *   round-trip transit reach + opening window + TripConstitution + SaliencePolicyVector.
 */
export function buildOnTripTimeline(params: {
  nowMinute: number;
  tripDock: TripDockSegment[];
  catalog: TravelItem[];
  constitution: TripConstitution;
  saliencePolicy?: SaliencePolicyVector;
  splitBlocks?: SplitAndRejoinBlock[];
  disruptedAnchorIds?: string[];
  timeShiftByAnchorId?: Record<string, number>;
}): OnTripTimelineSnapshot {
  const { nowMinute, tripDock, catalog, constitution, saliencePolicy } = params;
  const disruptedSet = new Set(params.disruptedAnchorIds ?? []);
  const shifts = params.timeShiftByAnchorId ?? {};
  const catalogById = new Map(catalog.map((i) => [i.id, i]));

  // Start with fallback anchors OR map pinned TripDock segments chronologically
  const rawAnchors: Array<Omit<OnTripAnchor, 'status' | 'countdownMin' | 'urgencyWeight'>> =
    tripDock.length >= 2
      ? tripDock.map((seg, idx) => {
          const item = catalogById.get(seg.itemId);
          // Space pinned segments chronologically across the day with a deliberate 165m afternoon free gap
          const slotStarts = [9 * 60 + 30, 12 * 60 + 30, 16 * 60 + 30, 19 * 60 + 30, 21 * 60 + 45];
          const baseStart = slotStarts[idx] ?? 10 * 60 + idx * 180;
          const dur = idx === 0 ? 120 : 90;
          return {
            id: `ontrip-${seg.segmentId}`,
            itemId: seg.itemId,
            title: seg.title,
            vertical: seg.vertical,
            location: seg.location,
            startMinute: baseStart + (shifts[`ontrip-${seg.segmentId}`] ?? 0),
            endMinute: baseStart + dur + (shifts[`ontrip-${seg.segmentId}`] ?? 0),
            transitBufferMin: 25,
            transitMode: seg.vertical === 'private_jet' ? 'flight' : idx % 2 === 0 ? 'rideshare' : 'walk',
            gateOrRoom: seg.tierName,
            pnr: seg.pnr ?? `OAS${4910 + idx * 29}`,
            statusLabel: disruptedSet.has(`ontrip-${seg.segmentId}`)
              ? 'Disrupted · Audible Ready'
              : item?.specs.onTripStatus ?? 'Confirmed',
            gpsCoords: {
              xPct: 18 + ((idx * 21) % 68),
              yPct: 26 + ((idx * 19) % 48),
            },
            gpsWalkMin: item?.miniMap?.walkMin ?? 8 + idx * 4,
            gpsTransitMin: item?.miniMap?.transitMin ?? 14 + idx * 5,
            weatherCrowdPill: `${item?.avgTempF ?? 78}°F · Low Crowd`,
            localScriptName: seg.title,
            localTaxiAddress: item?.specs.localTaxiAddress ?? seg.location,
            phoneticGuide: `${seg.title}, ${seg.location}`,
            allergyCardText: 'SEVERE ALLERGY ALERT · PLEASE CONFIRM INGREDIENT SAFETY',
            mvcUtilityNote:
              item?.ring === 1
                ? 'MVC Club Villa: Full kitchen, in-unit W/D, member parking included'
                : undefined,
          };
        })
      : DEFAULT_FALLBACK_ANCHORS.map((a) => {
          const shift = shifts[a.id] ?? 0;
          return {
            ...a,
            startMinute: a.startMinute + shift,
            endMinute: a.endMinute + shift,
            statusLabel: disruptedSet.has(a.id) ? 'DISRUPTED · Audible Ready' : a.statusLabel,
          };
        });

  const anchors: OnTripAnchor[] = rawAnchors
    .map((a) => {
      const isDisrupted = disruptedSet.has(a.id);
      const { status, urgencyWeight, countdownMin } = computeOnTripUrgencyWeight({
        startMinute: a.startMinute,
        endMinute: a.endMinute,
        nowMinute,
        isDisrupted,
      });
      return {
        ...a,
        status,
        countdownMin,
        urgencyWeight,
        isDisrupted,
      };
    })
    .sort((a, b) => a.startMinute - b.startMinute);

  // Include Phase 3C Split-and-Rejoin parallel tracks if present
  const splitTrackAnchors: OnTripAnchor[] = (params.splitBlocks ?? []).flatMap((blk, bIdx) => {
    const rejoinVenue = blk.rejoinAnchor.venue;
    return [
      {
        id: `split-${blk.blockId}-a`,
        itemId: catalog[0]?.id ?? 'hero-overwater-bungalow',
        title: `Track A: ${blk.trackA.activity}`,
        vertical: 'experience' as const,
        location: blk.trackA.memberNames.join(' + '),
        startMinute: 14 * 60 + bIdx * 30,
        endMinute: 16 * 60 + bIdx * 30,
        transitBufferMin: 15,
        transitMode: 'walk' as const,
        gateOrRoom: `Rejoin: ${rejoinVenue} (${blk.rejoinAnchor.time})`,
        pnr: `SPL-${bIdx + 1}A`,
        statusLabel: 'Parallel Group Track A',
        status: 'upcoming' as const,
        countdownMin: 14 * 60 - nowMinute,
        urgencyWeight: 1.4,
        gpsCoords: { xPct: 50, yPct: 30 },
        gpsWalkMin: 11,
        gpsTransitMin: 15,
        weatherCrowdPill: '79°F · Group Track A',
        localScriptName: blk.trackA.activity,
        localTaxiAddress: rejoinVenue,
        phoneticGuide: blk.trackA.activity,
        allergyCardText: 'Group Track A',
        trackLabel: `Track A (${blk.trackA.memberNames.join(', ')})`,
      },
      {
        id: `split-${blk.blockId}-b`,
        itemId: catalog[1]?.id ?? 'mvc-maui-ocean-club',
        title: `Track B: ${blk.trackB.activity}`,
        vertical: 'resort' as const,
        location: blk.trackB.memberNames.join(' + '),
        startMinute: 14 * 60 + bIdx * 30,
        endMinute: 16 * 60 + bIdx * 30,
        transitBufferMin: 15,
        transitMode: 'walk' as const,
        gateOrRoom: `Rejoin: ${rejoinVenue} (${blk.rejoinAnchor.time})`,
        pnr: `SPL-${bIdx + 1}B`,
        statusLabel: 'Parallel Group Track B',
        status: 'upcoming' as const,
        countdownMin: 14 * 60 - nowMinute,
        urgencyWeight: 1.4,
        gpsCoords: { xPct: 56, yPct: 52 },
        gpsWalkMin: 7,
        gpsTransitMin: 10,
        weatherCrowdPill: '79°F · Group Track B',
        localScriptName: blk.trackB.activity,
        localTaxiAddress: rejoinVenue,
        phoneticGuide: blk.trackB.activity,
        allergyCardText: 'Group Track B',
        trackLabel: `Track B (${blk.trackB.memberNames.join(', ')})`,
      },
    ];
  });

  // Detect Fluid Free Gaps >= 60 minutes between consecutive hard anchors
  const anchoredItemIds = new Set(anchors.map((a) => a.itemId));
  const gaps: OnTripFreeGap[] = [];
  for (let i = 0; i < anchors.length - 1; i++) {
    const cur = anchors[i];
    const next = anchors[i + 1];
    const gapStart = cur.endMinute;
    const gapEnd = next.startMinute - next.transitBufferMin;
    const durationMin = gapEnd - gapStart;

    if (durationMin >= 60) {
      // Pre-filter nearby experiences/dining/stays that fit inside the gap including round-trip transit!
      const candidates: GapFillerCandidate[] = [];
      for (const item of catalog) {
        if (anchoredItemIds.has(item.id)) continue;
        if (item.vertical === 'private_jet' || item.vertical === 'cruise') continue;
        const walkMin = Math.min(24, Math.max(4, item.miniMap?.walkMin ?? Math.round(item.distanceToCenterMi * 6)));
        const roundTripMin = walkMin * 2;
        const recommendedStayMin = item.vertical === 'experience' ? 60 : 45;
        if (roundTripMin + recommendedStayMin > durationMin) continue;

        const goalHits = item.goalTags.filter((g) => constitution.goals.includes(g)).length;
        const proxScore = 1 - walkMin / 30;
        const effBonus = (saliencePolicy?.featureWeights.effectiveCost ?? 0.4) * (1 - Math.min(1, item.effectiveCost / 3000));
        const fitScore = Number((item.rating * 0.65 + goalHits * 0.85 + proxScore * 1.1 + effBonus).toFixed(3));

        candidates.push({
          item,
          walkMin,
          roundTripMin,
          recommendedStayMin,
          salienceFitScore: fitScore,
          openWindowLabel: `Open ${formatMinutesAsClock(gapStart)}–${formatMinutesAsClock(gapEnd)}`,
          reason:
            goalHits > 0
              ? `${walkMin}m walk · Fits '${constitution.goals.find((g) => item.goalTags.includes(g))}'`
              : `${walkMin}m walk · Rated ${item.rating.toFixed(1)}★`,
        });
      }

      candidates.sort((a, b) => b.salienceFitScore - a.salienceFitScore);
      gaps.push({
        id: `gap-${cur.id}-${next.id}`,
        startMinute: gapStart,
        endMinute: gapEnd,
        durationMin,
        afterAnchorId: cur.id,
        beforeAnchorId: next.id,
        candidates: candidates.slice(0, 6),
      });
    }
  }

  // Interpolate live traveler GPS beacon along the active anchor route
  const activeAnchor =
    anchors.find((a) => a.status === 'active' || a.status === 'imminent' || a.status === 'disrupted') ??
    anchors[0];
  const travelerGps = activeAnchor
    ? {
        xPct: Math.max(8, activeAnchor.gpsCoords.xPct - 4),
        yPct: Math.min(88, activeAnchor.gpsCoords.yPct + 5),
        label: `Near ${activeAnchor.location}`,
      }
    : { xPct: 30, yPct: 45, label: 'En Route' };

  const urgencyByItemId: Record<string, number> = {};
  for (const a of anchors) {
    urgencyByItemId[a.itemId] = Math.max(urgencyByItemId[a.itemId] ?? 0, a.urgencyWeight);
  }

  return {
    nowMinute,
    nowLabel: formatMinutesAsClock(nowMinute),
    travelerGps,
    anchors,
    completedAnchors: anchors.filter((a) => a.status === 'completed'),
    activeOrUpcomingAnchors: anchors.filter((a) => a.status !== 'completed'),
    gaps,
    splitTrackAnchors,
    urgencyByItemId,
  };
}
