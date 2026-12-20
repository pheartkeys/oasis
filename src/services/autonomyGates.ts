export type AutonomyTier = 1 | 2 | 3;

export type AutonomyActionKind =
  // Tier 1: Auto-Execute (Low Risk)
  | 'hold_queue_wait'
  | 'factual_hours_check'
  | 'accessibility_dimension_check'
  | 'pet_quota_check'
  | 'confirmation_inbox_poll'
  // Tier 2: Draft & 1-Tap Approve
  | 'vendor_sms'
  | 'vendor_email'
  | 'mvc_room_continuity_email'
  | 'allergy_chef_brief_email'
  | 'eu261_claim_draft'
  | 'zero_penalty_hold'
  // Tier 3: Hard Human Confirmation Gate
  | 'payment_capture'
  | 'non_refundable_booking'
  | 'irreversible_point_transfer'
  | 'abound_banking_election'
  | 'pnr_cancellation'
  | 'passport_pii_share';

export const ACTION_TIER_MAP: Record<AutonomyActionKind, AutonomyTier> = {
  hold_queue_wait: 1,
  factual_hours_check: 1,
  accessibility_dimension_check: 1,
  pet_quota_check: 1,
  confirmation_inbox_poll: 1,
  vendor_sms: 2,
  vendor_email: 2,
  mvc_room_continuity_email: 2,
  allergy_chef_brief_email: 2,
  eu261_claim_draft: 2,
  zero_penalty_hold: 2,
  payment_capture: 3,
  non_refundable_booking: 3,
  irreversible_point_transfer: 3,
  abound_banking_election: 3,
  pnr_cancellation: 3,
  passport_pii_share: 3,
};

export type GateCallerSource = 'human_ui' | 'voice' | 'mcp_guide' | 'mcp_drive' | 'watcher_daemon';

export interface AutonomyGateDecision {
  tier: AutonomyTier;
  allowed: boolean;
  status: 'auto_executed' | 'approved_sent' | 'staged_for_1tap_approval' | 'blocked_tier3_gate';
  requiresTier3Modal: boolean;
  reason: string;
}

/**
 * Enforces Oasis's strict Tier 1–3 autonomy contract across UI, Voice, Watchers, and MCP:
 * - Tier 1: Auto-executes immediately.
 * - Tier 2: Stages for 1-tap approval unless explicitly approved by a human.
 * - Tier 3: ALWAYS blocks autonomous execution (even in MCP Drive Mode or Voice) until
 *           explicit human click approval (`humanExplicitClick === true`).
 */
export function evaluateAutonomyGate(params: {
  actionKind: AutonomyActionKind;
  callerSource: GateCallerSource;
  humanExplicitClick?: boolean;
}): AutonomyGateDecision {
  const tier = ACTION_TIER_MAP[params.actionKind];

  if (tier === 1) {
    return {
      tier: 1,
      allowed: true,
      status: 'auto_executed',
      requiresTier3Modal: false,
      reason: `Tier 1 low-risk action "${params.actionKind}" auto-executed.`,
    };
  }

  if (tier === 2) {
    if (params.humanExplicitClick && params.callerSource === 'human_ui') {
      return {
        tier: 2,
        allowed: true,
        status: 'approved_sent',
        requiresTier3Modal: false,
        reason: `Tier 2 draft "${params.actionKind}" approved by human 1-tap.`,
      };
    }
    return {
      tier: 2,
      allowed: false,
      status: 'staged_for_1tap_approval',
      requiresTier3Modal: false,
      reason: `Tier 2 action "${params.actionKind}" staged in Concierge Drawer for 1-tap approval.`,
    };
  }

  // Tier 3 Hard Human Confirmation Gate — CANNOT be bypassed by Voice or MCP Drive Mode!
  if (params.humanExplicitClick === true && params.callerSource === 'human_ui') {
    return {
      tier: 3,
      allowed: true,
      status: 'approved_sent',
      requiresTier3Modal: false,
      reason: `Tier 3 hard confirmation gate cleared by explicit human click.`,
    };
  }

  return {
    tier: 3,
    allowed: false,
    status: 'blocked_tier3_gate',
    requiresTier3Modal: true,
    reason: `Tier 3 Hard Gate blocked "${params.actionKind}" from ${params.callerSource} — explicit human confirmation required.`,
  };
}
