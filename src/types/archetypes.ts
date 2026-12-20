import type { AxisKey, ViewMode } from './oasis';

/**
 * Canonical 7 Standardized Oasis User Archetypes (Phase 6A).
 */
export type UserArchetypeId =
  | 'solo_traveler'
  | 'solo_in_group'
  | 'travel_agent'
  | 'travel_coordinator'
  | 'vo_ts_vc_member'
  | 'vo_ts_vc_company_member'
  | 'oasis_company_member';

export const ALL_USER_ARCHETYPES: readonly UserArchetypeId[] = [
  'solo_traveler',
  'solo_in_group',
  'travel_agent',
  'travel_coordinator',
  'vo_ts_vc_member',
  'vo_ts_vc_company_member',
  'oasis_company_member',
] as const;

export type ArchetypePrivacyBoundary =
  | 'personal_enclave'
  | 'group_shuttle_diplomacy'
  | 'agency_backstage_partition'
  | 'corporate_policy_enclave'
  | 'member_portfolio_enclave'
  | 'brand_operator_enclave'
  | 'platform_ops_enclave';

export type ArchetypeModelObjective =
  | 'latency'
  | 'balanced'
  | 'financial_accuracy'
  | 'telemetry_ops';

export interface ArchetypeHudPolicy {
  minimalistChrome: boolean;
  showMultiplayerCapsule: boolean;
  showBackstageToggle: boolean;
  showPartnerScopePill: boolean;
  showCoordinatorConsole: boolean;
  showVoYieldConsole: boolean;
  showFleetOpsConsole: boolean;
  proConsoleLabel: string;
}

export interface ArchetypePermissions {
  canViewAdvisorBackstage: boolean;
  canViewVoEnterpriseYield: boolean;
  canViewFleetOps: boolean;
  canManageRoomRoster: boolean;
  canApproveCheckout: boolean;
}

export interface ArchetypeProfile {
  id: UserArchetypeId;
  label: string;
  shortLabel: string;
  category: 'consumer' | 'group' | 'b2b_travel' | 'vacation_ownership' | 'internal_ops';
  description: string;
  badgeColor: string;
  defaultViewMode: ViewMode;
  defaultXAxis: AxisKey;
  defaultYAxis: AxisKey;
  defaultEffectiveCostMode: boolean;
  hudPolicy: ArchetypeHudPolicy;
  permissions: ArchetypePermissions;
  privacyBoundary: ArchetypePrivacyBoundary;
  priorityObjective: ArchetypeModelObjective;
  /** Salience weight boosts applied to sub-card micro-widgets in widgetKnapsack.ts */
  knapsackBoosts: Record<string, number>;
  /** Quick-action prompt chips surfaced inside the unified Omni-Composer */
  quickPrompts: string[];
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  avatar: string;
  accentColor: string;
  archetype: UserArchetypeId;
  loyaltyAndOverlays: {
    hotelStatus: string;
    airlineStatus: string;
    pointsBalance: number;
    aboundTier?: 'Owner' | 'Select' | 'Executive' | 'Presidential' | 'Chairmans_Club' | 'Reserve' | 'Pinnacle';
  };
}
