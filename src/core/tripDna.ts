import type {
  CanvasScope,
  PartnerOverlayState,
  ScarcityAnchor,
  TripDnaState,
  TripTrait,
  VelocityMode,
} from '../types/oasis';

export const VELOCITY_MODES: readonly VelocityMode[] = ['crisis_triage', 'express', 'campaign'];

export const SCARCITY_ANCHORS: readonly ScarcityAnchor[] = [
  'club_or_villa_window',
  'award_flight_or_pet_quota',
  'hard_event_or_permit',
  'multi_origin_convergence',
  'standard_balanced',
];

export const TRIP_TRAITS: readonly TripTrait[] = [
  'vacation_ownership',
  'points_loyalty',
  'group_mediation',
  'bleisure_corporate',
  'accessibility_care_family',
  'pets_cargo_gear',
  'hard_anchor_crisis',
  'advisor_pro',
];

export const CANVAS_SCOPES: readonly CanvasScope[] = [
  'open_market_plus_member',
  'member_portfolio_only',
];

export interface TripDnaValidationResult {
  valid: boolean;
  errors: string[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates a TripDnaState strictly against
 * `skills/oasis-trip-orchestrator/references/trait-dna-schema.json`.
 */
export function validateTripDna(input: unknown): TripDnaValidationResult {
  const errors: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['TripDna must be a JSON object'] };
  }

  const dna = input as Record<string, unknown>;

  if (typeof dna.velocityMode !== 'string' || !VELOCITY_MODES.includes(dna.velocityMode as VelocityMode)) {
    errors.push(`Invalid velocityMode: ${String(dna.velocityMode)}`);
  }

  if (
    typeof dna.scarcityAnchor !== 'string' ||
    !SCARCITY_ANCHORS.includes(dna.scarcityAnchor as ScarcityAnchor)
  ) {
    errors.push(`Invalid scarcityAnchor: ${String(dna.scarcityAnchor)}`);
  }

  if (!Array.isArray(dna.activeTraits)) {
    errors.push('activeTraits must be an array');
  } else {
    const seen = new Set<string>();
    for (const trait of dna.activeTraits) {
      if (typeof trait !== 'string' || !TRIP_TRAITS.includes(trait as TripTrait)) {
        errors.push(`Invalid activeTrait: ${String(trait)}`);
      } else if (seen.has(trait)) {
        errors.push(`Duplicate activeTrait: ${trait}`);
      } else {
        seen.add(trait);
      }
    }
  }

  if (dna.partnerOverlays !== undefined) {
    if (!Array.isArray(dna.partnerOverlays)) {
      errors.push('partnerOverlays must be an array when provided');
    } else {
      dna.partnerOverlays.forEach((raw, idx) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          errors.push(`partnerOverlays[${idx}] must be an object`);
          return;
        }
        const ov = raw as Record<string, unknown>;
        if (typeof ov.overlayId !== 'string' || ov.overlayId.trim().length === 0) {
          errors.push(`partnerOverlays[${idx}].overlayId is required`);
        }
        if (typeof ov.memberTier !== 'string' || ov.memberTier.trim().length === 0) {
          errors.push(`partnerOverlays[${idx}].memberTier is required`);
        }
        if (typeof ov.canvasScope !== 'string' || !CANVAS_SCOPES.includes(ov.canvasScope as CanvasScope)) {
          errors.push(`partnerOverlays[${idx}].canvasScope is invalid`);
        }
        if (ov.useYearEnd !== undefined && (typeof ov.useYearEnd !== 'string' || !DATE_RE.test(ov.useYearEnd))) {
          errors.push(`partnerOverlays[${idx}].useYearEnd must be YYYY-MM-DD`);
        }
        if (ov.pointBuckets !== undefined) {
          if (!ov.pointBuckets || typeof ov.pointBuckets !== 'object' || Array.isArray(ov.pointBuckets)) {
            errors.push(`partnerOverlays[${idx}].pointBuckets must be an object`);
          } else {
            const pb = ov.pointBuckets as Record<string, unknown>;
            const bucketKeys = [
              'holdingAccount',
              'bankedExpiring',
              'currentUseYear',
              'borrowableNextYear',
              'enrolledWeeksAvailable',
              'hotelLoyaltyPoints',
            ];
            for (const key of bucketKeys) {
              if (pb[key] !== undefined) {
                const v = pb[key];
                if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
                  errors.push(`partnerOverlays[${idx}].pointBuckets.${key} must be an integer >= 0`);
                }
              }
            }
          }
        }
      });
    }
  }

  if (!dna.tripConstitution || typeof dna.tripConstitution !== 'object' || Array.isArray(dna.tripConstitution)) {
    errors.push('tripConstitution is required');
  } else {
    const tc = dna.tripConstitution as Record<string, unknown>;
    if (!Array.isArray(tc.goals)) {
      errors.push('tripConstitution.goals must be an array');
    } else {
      if (tc.goals.length > 3) {
        errors.push('tripConstitution.goals cannot exceed 3 items');
      }
      for (const g of tc.goals) {
        if (typeof g !== 'string') {
          errors.push('tripConstitution.goals items must be strings');
        }
      }
    }
    if (typeof tc.pace !== 'number' || Number.isNaN(tc.pace) || tc.pace < 0 || tc.pace > 1) {
      errors.push('tripConstitution.pace must be a number between 0 and 1');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function createDefaultTripDna(goals: string[] = ['Anniversary', 'Culinary'], pace01 = 0.42): TripDnaState {
  return {
    velocityMode: 'express',
    scarcityAnchor: 'standard_balanced',
    activeTraits: ['points_loyalty'],
    partnerOverlays: [],
    tripConstitution: {
      goals: goals.slice(0, 3),
      pace: Number(Math.max(0, Math.min(1, pace01)).toFixed(2)),
    },
  };
}

/**
 * Deterministic rule-based Trip DNA classifier used both offline and as the
 * fast_intent fallback when no BYOS CLI is linked.
 */
export function classifyTripDnaDeterministic(
  query: string,
  currentDna: TripDnaState,
): TripDnaState {
  const q = query.trim().toLowerCase();
  if (!q) return currentDna;

  const traits = new Set<TripTrait>(currentDna.activeTraits);
  let velocityMode: VelocityMode = currentDna.velocityMode;
  let scarcityAnchor: ScarcityAnchor = currentDna.scarcityAnchor;

  // Crisis / Triage detection
  if (/\b(canceled|cancelled|delayed|stranded|emergency|tonight|rebook|audible|storm|missed flight|urgent)\b/.test(q)) {
    velocityMode = 'crisis_triage';
    scarcityAnchor = 'hard_event_or_permit';
    traits.add('hard_anchor_crisis');
  } else if (/\b(multi-city|2 weeks|two weeks|family reunion|group of|wedding|13-month|campaign|abound|timeshare|villa week)\b/.test(q)) {
    velocityMode = 'campaign';
  } else if (/\b(weekend|2 nights|3 nights|quick|express|tonight|tomorrow)\b/.test(q)) {
    velocityMode = 'express';
  }

  // Vacation Ownership / MVC Abound
  if (/\b(abound|marriott vacation|mvc|vistana|westin kierland|ko olina|maui ocean club|timeshare|club points|lock-off|enrolled week|interval international|villa)\b/.test(q)) {
    traits.add('vacation_ownership');
    scarcityAnchor = 'club_or_villa_window';
  }

  // Points & Loyalty
  if (/\b(points|bonvoy|chase|amex|sapphire|platinum|free night|fna|award|miles|lounge|effective cost|status)\b/.test(q)) {
    traits.add('points_loyalty');
    if (scarcityAnchor === 'standard_balanced') {
      scarcityAnchor = 'award_flight_or_pet_quota';
    }
  }

  // Multi-origin group mediation
  if (/\b(group|friends|everyone|family|reunion|split|consensus|budget cap|multi-origin|bachelor|bachelorette)\b/.test(q)) {
    traits.add('group_mediation');
    if (scarcityAnchor === 'standard_balanced') {
      scarcityAnchor = 'multi_origin_convergence';
    }
  }

  // Bleisure & Corporate
  if (/\b(work|bleisure|wifi|wi-fi|conference|client|keynote|corporate|expense|meeting|desk)\b/.test(q)) {
    traits.add('bleisure_corporate');
  }

  // Accessibility, Care & Family
  if (/\b(wheelchair|accessible|ada|stroller|toddler|infant|crib|allergy|celiac|pregnant|mobility|elevator)\b/.test(q)) {
    traits.add('accessibility_care_family');
  }

  // Pets, Cargo & Gear
  if (/\b(dog|cat|pet|ski|skis|surfboard|bike|bicycle|golf clubs|gear|cargo|instrument)\b/.test(q)) {
    traits.add('pets_cargo_gear');
    if (scarcityAnchor === 'standard_balanced') {
      scarcityAnchor = 'award_flight_or_pet_quota';
    }
  }

  // Hard anchor / wedding / cruise embarkation
  if (/\b(cruise|embarkation|wedding|concert|marathon|permit|inca trail|surgery)\b/.test(q)) {
    traits.add('hard_anchor_crisis');
    if (scarcityAnchor === 'standard_balanced') {
      scarcityAnchor = 'hard_event_or_permit';
    }
  }

  // Advisor Pro / B2B
  if (/\b(advisor|commission|virtuoso|consortium|client closing|markup|net rate|b2b)\b/.test(q)) {
    traits.add('advisor_pro');
  }

  const overlays: PartnerOverlayState[] = [...(currentDna.partnerOverlays ?? [])];
  if (
    /\b(abound|marriott vacation|mvc)\b/.test(q) &&
    !overlays.some((o) => o.overlayId === 'partner:mvc_abound')
  ) {
    overlays.push({
      overlayId: 'partner:mvc_abound',
      memberTier: 'Executive',
      linkedHotelTier: 'Bonvoy_Platinum',
      useYearEnd: '2027-12-31',
      pointBuckets: {
        holdingAccount: 650,
        bankedExpiring: 1800,
        currentUseYear: 7500,
        borrowableNextYear: 4000,
        enrolledWeeksAvailable: 1,
        hotelLoyaltyPoints: 185000,
      },
      canvasScope: 'open_market_plus_member',
    });
  }

  return {
    velocityMode,
    scarcityAnchor,
    activeTraits: Array.from(traits),
    partnerOverlays: overlays,
    tripConstitution: currentDna.tripConstitution,
  };
}
