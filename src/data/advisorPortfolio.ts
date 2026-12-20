export type ClientServiceTier = 'VIP' | 'Multi-Gen' | 'Corporate' | 'MVC Owner';
export type DutyOfCareSeverity = 'on_time' | 'watch' | 'disrupted' | 'critical';

export interface StagedClientRecovery {
  audibleAHeadline: string;
  audibleASummary: string;
  audibleAFareDeltaUsd: number;
  audibleBHeadline: string;
  audibleBSummary: string;
  audibleBFareDeltaUsd: number;
  whiteGloveClientDraft: string;
  supplierActionSummary: string;
  holdQueueStatus: 'idle' | 'holding_for_agent' | 'live_agent_ready';
  approvalState: 'awaiting_advisor' | 'tier3_pending' | 'approved_and_dispatched';
}

export interface AdvisorClientTrip {
  tripId: string;
  clientName: string;
  tripTitle: string;
  tier: ClientServiceTier;
  destination: string;
  liveCity: string;
  nextEventHoursFromNow: number; // 0.5 .. 72
  nextEventLabel: string;
  pnrs: string[];
  traits: string[];
  severity: DutyOfCareSeverity;
  disruptionRiskScore: number; // 0..100
  disruptionHeadline?: string;
  collidedSegmentSummary?: string;
  urgencyWeight: number; // drives treemap tile area in Mission Control
  primaryCatalogItemId: string;
  stagedRecovery: StagedClientRecovery;
}

export function computeDutyOfCareUrgency(
  severity: DutyOfCareSeverity,
  disruptionRiskScore: number,
  nextEventHours: number,
): number {
  const timeFactor = Math.max(0.15, 1 - Math.min(72, nextEventHours) / 72);
  if (severity === 'critical') return Number((4.1 + timeFactor * 0.9).toFixed(3));
  if (severity === 'disrupted') return Number((3.1 + timeFactor * 0.7).toFixed(3));
  if (severity === 'watch') return Number((1.75 + (disruptionRiskScore / 100) * 0.6).toFixed(3));
  return Number((0.78 + timeFactor * 0.32).toFixed(3));
}

export const INITIAL_ADVISOR_PORTFOLIO: AdvisorClientTrip[] = [
  {
    tripId: 'client-chen-maui',
    clientName: 'Chen Multi-Gen Family (6)',
    tripTitle: 'Maui MVC Abound 2BR Lock-Off Villa',
    tier: 'MVC Owner',
    destination: 'Maui, Hawaii',
    liveCity: 'Kahului / Ka’anapali',
    nextEventHoursFromNow: 1.5,
    nextEventLabel: 'UA 1244 Arrival + 2BR Villa Check-In',
    pnrs: ['MVC8842', 'OAS4910X'],
    traits: ['vacation_ownership', 'group_mediation'],
    severity: 'watch',
    disruptionRiskScore: 68,
    disruptionHeadline: 'Abound 60d Holding Account cliff in 11d · Wind Advisory on Slip 4',
    collidedSegmentSummary: 'Afternoon catamaran charter under weather watch',
    urgencyWeight: computeDutyOfCareUrgency('watch', 68, 1.5),
    primaryCatalogItemId: 'mvc-maui-ocean-club',
    stagedRecovery: {
      audibleAHeadline: 'Protect Tomorrow 10 AM Catamaran + Villa Spa Hold ($0)',
      audibleASummary: 'Captain Kai holding tomorrow 10 AM slip at zero fee; keeps Mama’s Fish House dinner intact.',
      audibleAFareDeltaUsd: 0,
      audibleBHeadline: 'Private Indoor Luau Tasting + Wailea Luxury Transfer (+$185)',
      audibleBSummary: 'Indoor chef tasting 8m away with private Mercedes Sprinter transfer.',
      audibleBFareDeltaUsd: 185,
      whiteGloveClientDraft:
        'Hi Dr. Chen — we noticed trade winds picking up near Slip 4. We already reserved a calm 10 AM sail tomorrow with Captain Kai at zero charge so tonight’s dinner stays relaxed. Reply OK to confirm!',
      supplierActionSummary: 'Tier 1 SMS staged to Captain Kai + Maui Ocean Club Concierge',
      holdQueueStatus: 'idle',
      approvalState: 'awaiting_advisor',
    },
  },
  {
    tripId: 'client-vance-london',
    clientName: 'Marcus Vance (CFO)',
    tripTitle: 'London Bleisure Keynote & Client Dinner',
    tier: 'Corporate',
    destination: 'London, UK',
    liveCity: 'Heathrow LHR',
    nextEventHoursFromNow: 2.0,
    nextEventLabel: 'BA 284 Arrival → 3:00 PM Keynote',
    pnrs: ['BA284X', 'FS9012'],
    traits: ['bleisure_corporate', 'hard_anchor_crisis'],
    severity: 'disrupted',
    disruptionRiskScore: 88,
    disruptionHeadline: 'BA 284 Delayed +2h 15m · Threatens 3:00 PM Keynote Anchor',
    collidedSegmentSummary: 'Black car pickup + Mayfair hotel check-in + Keynote buffer squeezed',
    urgencyWeight: computeDutyOfCareUrgency('disrupted', 88, 2.0),
    primaryCatalogItemId: 'hero-manhattan-hotel',
    stagedRecovery: {
      audibleAHeadline: 'Protect on 11:10 AM Nonstop VS 004 + Heathrow Fast-Track ($0)',
      audibleASummary: 'Tier 1 hold secured on Virgin Atlantic partner desk; preserves 90m keynote buffer.',
      audibleAFareDeltaUsd: 0,
      audibleBHeadline: 'Farnborough Private Transfer + Direct-to-Venue Luggage Courier (+$260)',
      audibleBSummary: 'Courier drops bags at Four Seasons while chauffeur takes Marcus straight to keynote stage.',
      audibleBFareDeltaUsd: 260,
      whiteGloveClientDraft:
        'Hi Marcus — we saw BA 284 delayed by 2h 15m. We have protected your seat on the earlier nonstop and shifted your chauffeur to Heathrow Terminal 3 Fast-Track so you arrive 90m before your keynote.',
      supplierActionSummary: 'Tier 1 airline hold active (Live agent ready) + Addison Lee car updated',
      holdQueueStatus: 'live_agent_ready',
      approvalState: 'awaiting_advisor',
    },
  },
  {
    tripId: 'client-rivera-amalfi',
    clientName: 'Sofia & Mateo Rivera',
    tripTitle: 'Amalfi Private Charter & Ravello Honeymoon',
    tier: 'VIP',
    destination: 'Amalfi Coast, Italy',
    liveCity: 'Naples / Positano',
    nextEventHoursFromNow: 4.0,
    nextEventLabel: 'Riva Yacht Transfer → Belmond Caruso',
    pnrs: ['JET550A', 'BLM441'],
    traits: ['advisor_pro'],
    severity: 'on_time',
    disruptionRiskScore: 18,
    urgencyWeight: computeDutyOfCareUrgency('on_time', 18, 4.0),
    primaryCatalogItemId: 'hero-overwater-bungalow',
    stagedRecovery: {
      audibleAHeadline: 'Pre-Confirm Champagne Welcome & Belmond Bellini $200 Credit ($0)',
      audibleASummary: 'All legs on time; Bellini Club suite upgrade confirmed.',
      audibleAFareDeltaUsd: 0,
      audibleBHeadline: 'Add Helicopter Scenic Positano Hop (+$490)',
      audibleBSummary: 'Optional scenic transfer upgrade.',
      audibleBFareDeltaUsd: 490,
      whiteGloveClientDraft:
        'Sofia & Mateo — your Belmond Caruso suite upgrade and Bellini Club $200 spa credit are locked in. Captain Marco awaits at Pier 2!',
      supplierActionSummary: 'Belmond Caruso VIP arrival brief sent',
      holdQueueStatus: 'idle',
      approvalState: 'awaiting_advisor',
    },
  },
  {
    tripId: 'client-patel-parkcity',
    clientName: 'Patel Ski Group (8)',
    tripTitle: 'Park City MVC Mountainside Villas + Ski Gear',
    tier: 'Multi-Gen',
    destination: 'Park City, Utah',
    liveCity: 'Salt Lake City SLC',
    nextEventHoursFromNow: 6.5,
    nextEventLabel: 'SLC Oversized Gear Transfer → Mountainside 2BR',
    pnrs: ['MVC3310', 'DL8891'],
    traits: ['vacation_ownership', 'pets_cargo_gear'],
    severity: 'on_time',
    disruptionRiskScore: 26,
    urgencyWeight: computeDutyOfCareUrgency('on_time', 26, 6.5),
    primaryCatalogItemId: 'mvc-maui-ocean-club',
    stagedRecovery: {
      audibleAHeadline: 'Confirm 4x4 Sprinter Ski Rack + Early Villa Check-In ($0)',
      audibleASummary: 'All flights on schedule; oversized ski bags verified on DL 8891.',
      audibleAFareDeltaUsd: 0,
      audibleBHeadline: 'In-Villa Boot Fitting Upgrade (+$140)',
      audibleBSummary: 'Private fitter meets group at Mountainside Villa.',
      audibleBFareDeltaUsd: 140,
      whiteGloveClientDraft:
        'Patel Family — your 4x4 Sprinter with ski rack is confirmed at SLC Gate B and Mountainside Villas confirmed 2BR adjoining suites.',
      supplierActionSummary: 'Ski valet & Sprinter confirmed',
      holdQueueStatus: 'idle',
      approvalState: 'awaiting_advisor',
    },
  },
  {
    tripId: 'client-okafor-alaska',
    clientName: 'Okafor Family (Accessible)',
    tripTitle: 'Alaskan Glacier Cruise-to-Rail Expedition',
    tier: 'Multi-Gen',
    destination: 'Juneau & Denali, Alaska',
    liveCity: 'Seward Port',
    nextEventHoursFromNow: 3.0,
    nextEventLabel: 'Accessible Embarkation · Roll-In Veranda Suite',
    pnrs: ['ALK7721', 'RAIL440'],
    traits: ['accessibility_care_family', 'hard_anchor_crisis'],
    severity: 'watch',
    disruptionRiskScore: 54,
    disruptionHeadline: 'Battery Wh Clearance Verification Pending on Denali Rail Leg',
    collidedSegmentSummary: 'Mobility scooter 300Wh lithium clearance required 2h pre-boarding',
    urgencyWeight: computeDutyOfCareUrgency('watch', 54, 3.0),
    primaryCatalogItemId: 'hero-alaskan-glacier-cruise',
    stagedRecovery: {
      audibleAHeadline: 'Tier 1 Rail Desk Verification + Step-Free Ramp Escort ($0)',
      audibleASummary: 'Concierge verified 300Wh mobility approval and reserved lower-deck ADA dome car.',
      audibleAFareDeltaUsd: 0,
      audibleBHeadline: 'Private Wheelchair-Accessible Van Direct to Lodge (+$195)',
      audibleBSummary: 'Backup private accessible coach in case of rail congestion.',
      audibleBFareDeltaUsd: 195,
      whiteGloveClientDraft:
        'Hi Okafor Family — we confirmed your 300Wh battery clearance and step-free boarding escort with Alaska Railroad for tomorrow morning.',
      supplierActionSummary: 'Tier 1 ADA desk confirmation logged',
      holdQueueStatus: 'holding_for_agent',
      approvalState: 'awaiting_advisor',
    },
  },
  ...([
    ['client-kim-tokyo', 'Dr. Hannah Kim', 'Kyoto Ryokan & Tokyo Michelin Week', 'VIP', 'Tokyo, Japan', 'Haneda HND', 9.5, 'ANA 109 Arrival → Aman Tokyo', 'on_time', 15, 'hero-manhattan-hotel'],
    ['client-alvarez-cabo', 'Alvarez Anniversary', 'Los Cabos Beachfront Villa Retreat', 'VIP', 'Los Cabos, Mexico', 'San Jose SJD', 14.0, 'Private SUV → Esperanza Resort', 'on_time', 22, 'hero-overwater-bungalow'],
    ['client-brooks-scottsdale', 'Brooks Golf Quartet', 'Westin Kierland Villas Abound Stay', 'MVC Owner', 'Scottsdale, AZ', 'Phoenix PHX', 18.0, 'Kierland 2BR Check-In + Tee Time', 'on_time', 14, 'mvc-maui-ocean-club'],
    ['client-singh-zurich', 'Priya Singh (Board)', 'Zurich & Geneva Executive Roadshow', 'Corporate', 'Zurich, Switzerland', 'Zurich ZRH', 22.0, 'LX 015 Arrival → Baur au Lac', 'on_time', 20, 'hero-manhattan-hotel'],
    ['client-dubois-bora', 'Claire & Leo Dubois', 'Bora Bora Overwater Sanctuary', 'VIP', 'Bora Bora', 'Papeete PPT', 28.0, 'Air Tahiti Inter-Island Boat', 'on_time', 16, 'hero-overwater-bungalow'],
    ['client-morales-oahu', 'Morales Reunion (10)', 'Ko Olina Beach Club 3-Villa Block', 'MVC Owner', 'Oahu, Hawaii', 'Honolulu HNL', 34.0, '3x Interconnecting Villas Check-In', 'on_time', 24, 'mvc-maui-ocean-club'],
    ['client-nakamura-paris', 'Nakamura Art Tour', 'Paris Private Louvre & Ritz Stay', 'VIP', 'Paris, France', 'CDG Terminal 2E', 42.0, 'VIP Tarmac Greeter → Ritz Paris', 'on_time', 19, 'hero-manhattan-hotel'],
    ['client-thompson-banff', 'Thompson Family + Dog', 'Banff Alpine Cabin (Cabin Pet OK)', 'Multi-Gen', 'Banff, Canada', 'Calgary YYC', 54.0, 'Pet-Friendly SUV → Alpine Chalet', 'on_time', 21, 'hero-alaskan-glacier-cruise'],
    ['client-wright-dublin', 'Wright Incentives (14)', 'Dublin & Adare Manor Executive Retreat', 'Corporate', 'Dublin, Ireland', 'Dublin DUB', 66.0, 'Group Charter → Adare Manor', 'on_time', 17, 'hero-manhattan-hotel'],
  ] as const).map(
    ([
      tripId,
      clientName,
      tripTitle,
      tier,
      destination,
      liveCity,
      hours,
      nextEventLabel,
      severity,
      risk,
      catalogId,
    ]): AdvisorClientTrip => ({
      tripId,
      clientName,
      tripTitle,
      tier,
      destination,
      liveCity,
      nextEventHoursFromNow: hours,
      nextEventLabel,
      pnrs: [`OAS${tripId.slice(-4).toUpperCase()}`],
      traits: ['advisor_pro'],
      severity,
      disruptionRiskScore: risk,
      urgencyWeight: computeDutyOfCareUrgency(severity, risk, hours),
      primaryCatalogItemId: catalogId,
      stagedRecovery: {
        audibleAHeadline: 'All Segments On Time — VIP Pre-Arrival Brief Ready ($0)',
        audibleASummary: 'Consortium breakfast, upgrade priority, and transfers confirmed.',
        audibleAFareDeltaUsd: 0,
        audibleBHeadline: 'Optional Private Transfer Upgrade (+$120)',
        audibleBSummary: 'Upgrade standard transfer to private executive sedan.',
        audibleBFareDeltaUsd: 120,
        whiteGloveClientDraft: `Hi ${clientName} — everything for ${tripTitle} is confirmed and on schedule. Your VIP perks and driver details are live in your Oasis app.`,
        supplierActionSummary: 'Pre-arrival confirmation verified',
        holdQueueStatus: 'idle',
        approvalState: 'awaiting_advisor',
      },
    }),
  ),
];

/**
 * Simulates a Portfolio-Wide Irregular Ops Wave (Heathrow fog + Maui storm) hitting 3 active
 * client trips simultaneously so affected tiles expand into red/amber hero cards.
 */
export function applyPortfolioIrregularOpsWave(
  trips: AdvisorClientTrip[],
): AdvisorClientTrip[] {
  const targets = new Map<
    string,
    {
      headline: string;
      collision: string;
      clientDraft: string;
      holdStatus: 'holding_for_agent' | 'live_agent_ready';
    }
  >([
    [
      'client-vance-london',
      {
        headline: 'CRITICAL: Heathrow Dense Fog Ground Stop — BA 284 Cancelled',
        collision: 'Missed 3:00 PM Keynote + Mayfair check-in + Client Dinner',
        clientDraft:
          'Hi Marcus — Heathrow fog just cancelled BA 284. We already held your seat on the 11:10 AM Gatwick-routed nonstop + fast-track car so you still make your 3:00 PM keynote. Tap Approve to lock.',
        holdStatus: 'live_agent_ready',
      },
    ],
    [
      'client-chen-maui',
      {
        headline: 'CRITICAL: Maui Squall Line + Small Craft Advisory (Slip 4 Closed)',
        collision: '4:15 PM Catamaran cancelled + 2BR late check-in buffer compressed',
        clientDraft:
          'Hi Dr. Chen — a sudden Maui squall closed Slip 4 for this afternoon. We moved your catamaran to tomorrow 10 AM (sunny forecast, $0 fee) and held a private indoor tasting for the family today.',
        holdStatus: 'holding_for_agent',
      },
    ],
    [
      'client-singh-zurich',
      {
        headline: 'CRITICAL: LHR/ZRH Connecting Crew Timeout (+3h 20m Delay)',
        collision: 'Missed Geneva Express rail + evening Board briefing',
        clientDraft:
          'Hi Priya — Heathrow fog cascaded onto your Zurich connection. We protected you on the direct Swiss Air backup flight and shifted your Baur au Lac car pickup.',
        holdStatus: 'live_agent_ready',
      },
    ],
  ]);

  return trips.map((t) => {
    const hit = targets.get(t.tripId);
    if (!hit) return t;
    return {
      ...t,
      severity: 'critical',
      disruptionRiskScore: 96,
      disruptionHeadline: hit.headline,
      collidedSegmentSummary: hit.collision,
      urgencyWeight: computeDutyOfCareUrgency('critical', 96, Math.min(2, t.nextEventHoursFromNow)),
      stagedRecovery: {
        ...t.stagedRecovery,
        whiteGloveClientDraft: hit.clientDraft,
        holdQueueStatus: hit.holdStatus,
        approvalState: 'awaiting_advisor',
      },
    };
  });
}
