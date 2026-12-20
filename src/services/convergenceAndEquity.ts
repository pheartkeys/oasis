export interface TravelerOrigin {
  userId: string;
  name: string;
  originAirport: string; // e.g., JFK, ORD, AUS, SFO
}

export interface ConvergedOriginLeg {
  userId: string;
  name: string;
  originAirport: string;
  flightNumber: string;
  departureLocal: string;
  arrivalMinutesFromMidnight: number;
  arrivalLabel: string;
}

export interface MultiOriginConvergenceResult {
  destinationLabel: string;
  legs: ConvergedOriginLeg[];
  spreadMinutes: number;
  sharedTransferEligible: boolean; // <= 120m (optimal <= 90m)
  optimalConvergence: boolean; // <= 90m
  priorityBoost: number; // 1.0 .. 1.32
  badgeLabel: string;
}

const AIRPORT_BASE_ARRIVAL_MIN: Record<string, number> = {
  JFK: 14 * 60 + 15, // 14:15
  EWR: 14 * 60 + 25,
  BOS: 14 * 60 + 35,
  ORD: 14 * 60 + 50, // 14:50
  AUS: 15 * 60 + 10, // 15:10
  DFW: 15 * 60 + 5,
  SFO: 13 * 60 + 55,
  LAX: 13 * 60 + 45,
  MIA: 14 * 60 + 40,
  SEA: 14 * 60 + 20,
  DEN: 14 * 60 + 45,
  LHR: 16 * 60 + 10,
};

function formatMinutes(totalMin: number): string {
  const clamped = ((totalMin % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Computes Multi-Origin Flight Convergence across distinct departure airports,
 * scoring arrival spread (`<= 90m` optimal, `<= 120m` shared-transfer eligible).
 */
export function computeMultiOriginConvergence(
  origins: TravelerOrigin[],
  destinationLabel: string,
  seedHash = 0,
): MultiOriginConvergenceResult {
  const active =
    origins.length > 0
      ? origins
      : [
          { userId: 'u-1', name: 'You', originAirport: 'JFK' },
          { userId: 'u-2', name: 'Sarah', originAirport: 'ORD' },
          { userId: 'u-3', name: 'Marcus', originAirport: 'AUS' },
        ];

  const legs: ConvergedOriginLeg[] = active.map((o, idx) => {
    const code = o.originAirport.toUpperCase();
    const base = AIRPORT_BASE_ARRIVAL_MIN[code] ?? 14 * 60 + 30 + idx * 35;
    const jitter = ((seedHash + idx * 17) % 25) - 10;
    const arrivalMin = base + jitter;
    const depMin = arrivalMin - (240 + (idx % 3) * 55);
    return {
      userId: o.userId,
      name: o.name,
      originAirport: code,
      flightNumber: `${['UA', 'DL', 'AA'][idx % 3]} ${1240 + ((seedHash + idx * 73) % 700)}`,
      departureLocal: formatMinutes(depMin),
      arrivalMinutesFromMidnight: arrivalMin,
      arrivalLabel: formatMinutes(arrivalMin),
    };
  });

  const times = legs.map((l) => l.arrivalMinutesFromMidnight);
  const spreadMinutes = times.length > 1 ? Math.max(...times) - Math.min(...times) : 0;
  const optimalConvergence = spreadMinutes <= 90;
  const sharedTransferEligible = spreadMinutes <= 120;
  const priorityBoost = optimalConvergence ? 1.32 : sharedTransferEligible ? 1.18 : 0.94;

  const badgeLabel = optimalConvergence
    ? `≤${spreadMinutes}m spread · Optimal Shared Transfer`
    : sharedTransferEligible
      ? `${spreadMinutes}m spread · Shared Transfer OK`
      : `${spreadMinutes}m spread · Staggered Transfers`;

  return {
    destinationLabel,
    legs,
    spreadMinutes,
    sharedTransferEligible,
    optimalConvergence,
    priorityBoost,
    badgeLabel,
  };
}

export type VillaRoomTier = 'master_king' | 'guest_queen' | 'lockoff_studio';

export const VILLA_ROOM_WEIGHTS: Record<VillaRoomTier, { label: string; weight: number }> = {
  master_king: { label: 'Master King Suite', weight: 1.35 },
  guest_queen: { label: 'Guest Queen Room', weight: 1.0 },
  lockoff_studio: { label: 'Studio Lock-Off / Sleeper', weight: 0.7 },
};

export interface VillaRoomAssignment {
  userId: string;
  name: string;
  roomTier: VillaRoomTier;
  isSponsor?: boolean;
}

export interface VillaEquityShare {
  userId: string;
  name: string;
  roomTier: VillaRoomTier;
  roomLabel: string;
  percentage: number;
  amountUsd: number;
  note: string;
}

/**
 * Computes fair MVC Villa / Multi-Bedroom Equity splits weighted by room quality
 * (`Master King` 1.35 vs `Guest Queen` 1.0 vs `Studio Lock-Off` 0.70), supporting
 * Asymmetric Family Subsidies (e.g. grandparents sponsor villa via Abound Club Points).
 */
export function computeVillaBedroomEquity(params: {
  totalStayCostUsd: number;
  assignments: VillaRoomAssignment[];
  asymmetricSponsorSubsidy?: boolean;
  nonVillaGroupCostUsd?: number; // Flights / dining split among non-sponsors
}): VillaEquityShare[] {
  if (params.assignments.length === 0) return [];

  const sponsor = params.asymmetricSponsorSubsidy
    ? params.assignments.find((a) => a.isSponsor)
    : undefined;

  if (sponsor) {
    const nonSponsors = params.assignments.filter((a) => a.userId !== sponsor.userId);
    const otherTotal = Math.max(0, params.nonVillaGroupCostUsd ?? 0);
    const perNonSponsor =
      nonSponsors.length > 0 ? Math.round(otherTotal / nonSponsors.length) : 0;
    const grandTotal = Math.max(1, params.totalStayCostUsd + otherTotal);

    return params.assignments.map((a) => {
      const isSp = a.userId === sponsor.userId;
      const amt = isSp ? params.totalStayCostUsd : perNonSponsor;
      return {
        userId: a.userId,
        name: a.name,
        roomTier: a.roomTier,
        roomLabel: VILLA_ROOM_WEIGHTS[a.roomTier].label,
        percentage: Math.round((amt / grandTotal) * 100),
        amountUsd: amt,
        note: isSp
          ? 'Sponsors Villa via Abound Club Points / Dues'
          : 'Splits flights & dining (Villa subsidized)',
      };
    });
  }

  const totalWeight = params.assignments.reduce(
    (acc, a) => acc + VILLA_ROOM_WEIGHTS[a.roomTier].weight,
    0,
  );
  let allocated = 0;

  return params.assignments.map((a, idx) => {
    const w = VILLA_ROOM_WEIGHTS[a.roomTier].weight;
    const isLast = idx === params.assignments.length - 1;
    const pct = (w / totalWeight) * 100;
    const amt = isLast
      ? Math.max(0, params.totalStayCostUsd - allocated)
      : Math.round((params.totalStayCostUsd * w) / totalWeight);
    allocated += amt;

    return {
      userId: a.userId,
      name: a.name,
      roomTier: a.roomTier,
      roomLabel: VILLA_ROOM_WEIGHTS[a.roomTier].label,
      percentage: Number(pct.toFixed(1)),
      amountUsd: amt,
      note: `Weight ${w.toFixed(2)}×`,
    };
  });
}
