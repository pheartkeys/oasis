import type { AttributionChip } from '../intelligence/salienceCompiler';
import type { ParticipantRole } from '../multiplayer/roomSync';
import type { TravelItem } from '../types/oasis';

export type ConsortiumProgram =
  | 'Virtuoso'
  | 'Marriott STARS & Luminous'
  | 'Four Seasons Preferred Partner'
  | 'Belmond Bellini'
  | 'MVC Specialist Referral';

export interface AdvisorFinancials {
  commissionPercent: number;
  grossClientRate: number;
  netRate: number;
  agencyMarkup: number;
  hostSplitPercent: number; // e.g., 80 means 80% advisor / 20% host
  gdsBookingClass: string;
  consortiumProgram: ConsortiumProgram;
  clientConsortiumPerks: string[];
  internalSupplierNotes: string;
}

export interface WhiteLabelBranding {
  agencyName: string;
  advisorName: string;
  accentLabel: string;
  welcomeHeadline: string;
}

export const DEFAULT_WHITE_LABEL_BRANDING: WhiteLabelBranding = {
  agencyName: 'Aurelia Bespoke Travel',
  advisorName: 'Elena Vance, CTA',
  accentLabel: 'Virtuoso & Marriott STARS Member',
  welcomeHeadline: 'Curated Private Collection · Prepared Exclusively For Your Group',
};

/**
 * Confidential Backstage keys that MUST NEVER cross into Client Frontstage views,
 * Viewer/Client peer payloads, client attribution chips, or shared exports.
 */
export const BACKSTAGE_CONFIDENTIAL_KEYS: ReadonlySet<string> = new Set([
  'commissionPercent',
  'commissionPct',
  'netRate',
  'agencyMarkup',
  'hostSplitPercent',
  'hostSplit',
  'gdsBookingClass',
  'internalSupplierNotes',
  'expectedCommissionUsd',
  'advisorNetSplitUsd',
]);

/**
 * Derives deterministic B2B advisor economics and client-facing consortium perks for any catalog item.
 */
export function deriveAdvisorFinancials(
  item: TravelItem,
  hostSplitPercent = 80,
): AdvisorFinancials {
  const commissionPercent = Math.max(8, Math.min(20, item.specs.commissionPct || 12));
  const grossClientRate = item.price;
  const agencyMarkup = Math.round(grossClientRate * 0.04);
  const netRate = Math.max(100, Math.round(grossClientRate * (1 - commissionPercent / 100)));

  const consortiumProgram: ConsortiumProgram =
    item.ring === 1
      ? 'MVC Specialist Referral'
      : item.ring === 2
        ? 'Marriott STARS & Luminous'
        : item.vertical === 'cruise'
          ? 'Virtuoso'
          : item.vertical === 'resort'
            ? 'Four Seasons Preferred Partner'
            : 'Belmond Bellini';

  const clientConsortiumPerks =
    item.ring === 1
      ? ['Owner Priority Villa Assignment', 'Complimentary Resort Parking', 'Late Checkout Priority']
      : item.ring === 2
        ? ['Complimentary Daily Breakfast for 2', '$100 STARS Property Credit', 'VIP Upgrade Priority']
        : ['Complimentary Daily Breakfast', '$100 Resort / Spa Credit', 'Early Check-In & VIP Welcome'];

  const gdsBookingClass =
    item.vertical === 'private_jet'
      ? 'F / Charter'
      : item.vertical === 'cruise'
        ? 'GS / Veranda'
        : commissionPercent >= 14
          ? 'J / Preferred'
          : 'C / Consortium';

  return {
    commissionPercent,
    grossClientRate,
    netRate,
    agencyMarkup,
    hostSplitPercent,
    gdsBookingClass,
    consortiumProgram,
    clientConsortiumPerks,
    internalSupplierNotes: `Preferred DMC desk confirmed ${commissionPercent}% protected commission (${consortiumProgram} rate code OAS-PRO).`,
  };
}

export function canViewAdvisorBackstage(
  viewerRole: ParticipantRole | 'Advisor' | 'Client',
  backstageEnabled: boolean,
): boolean {
  if (!backstageEnabled) return false;
  return viewerRole === 'Organizer' || viewerRole === 'Advisor';
}

/**
 * Single authoritative Frontstage / Backstage Enclave Partitioning Guard:
 * Recursively strips all confidential Backstage financial fields (`commissionPercent`, `netRate`,
 * `agencyMarkup`, `hostSplitPercent`, `gdsBookingClass`, `internalSupplierNotes`) whenever the
 * viewer is in Client Frontstage Preview or holds a Client / Viewer role, while preserving
 * client-facing consortium perks and white-label branding.
 */
export function sanitizeForClientFrontstage<T>(
  data: T,
  viewerRole: ParticipantRole | 'Advisor' | 'Client',
  backstageEnabled: boolean,
): T {
  if (canViewAdvisorBackstage(viewerRole, backstageEnabled)) {
    return data;
  }

  const stripRecursive = (node: unknown): unknown => {
    if (node === null || node === undefined) return node;
    if (typeof node === 'string') {
      // Redact accidental inline commission / net-rate strings in client-facing labels
      if (/\b(?:comm(?:ission)?|net\s*\$|markup|host\s*split|gds\s*class)\b/i.test(node)) {
        return 'Agency Vetted · Includes VIP Consortium Perks';
      }
      return node;
    }
    if (Array.isArray(node)) {
      return node.map((el) => stripRecursive(el));
    }
    if (typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (BACKSTAGE_CONFIDENTIAL_KEYS.has(k)) continue;
        out[k] = stripRecursive(v);
      }
      return out;
    }
    return node;
  };

  return stripRecursive(data) as T;
}

/**
 * Formats an AttributionChip label cleanly for either Advisor Backstage or Client Frontstage.
 */
export function formatAttributionChipForAudience(
  chip: AttributionChip,
  isBackstage: boolean,
  isCuratedPreferred: boolean,
  item?: TravelItem,
): AttributionChip {
  if (isCuratedPreferred && !isBackstage) {
    const fin = item ? deriveAdvisorFinancials(item) : null;
    const perkLabel = fin?.clientConsortiumPerks[1] ?? '$100 STARS Credit';
    return {
      ...chip,
      label: `Agency Vetted · ${perkLabel}`,
    };
  }
  if (!isBackstage) {
    return sanitizeForClientFrontstage(chip, 'Client', false);
  }
  return chip;
}
