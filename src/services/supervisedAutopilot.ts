import type { AdvisorClientTrip } from '../data/advisorPortfolio';
import { computeDutyOfCareUrgency } from '../data/advisorPortfolio';
import type { GateCallerSource } from './autonomyGates';
import { useConciergeStore } from '../store/conciergeStore';

export interface SupervisedAutopilotDecision {
  ok: boolean;
  status: 'approved_and_dispatched' | 'awaiting_advisor_signoff' | 'tier3_blocked';
  reason: string;
  updatedTrip?: AdvisorClientTrip;
  gateId?: string;
}

/**
 * Advisor-in-the-Loop "Supervised Autopilot" (advisor-pro-and-b2b.md Rule 4):
 * - Background watchers & AI agents may ONLY stage recoveries and hold airline support lines (Tier 1).
 * - Client-facing notifications & booking swaps strictly require explicit Advisor Sign-Off (`human_ui`).
 * - Any fare delta > $0 strictly enforces `Tier3ApprovalModal` before payment capture.
 */
export function executeSupervisedAutopilotSignOff(params: {
  trip: AdvisorClientTrip;
  audibleChoice: 'audible_a' | 'audible_b';
  callerSource: GateCallerSource;
}): SupervisedAutopilotDecision {
  const { trip, audibleChoice, callerSource } = params;
  const fareDeltaUsd =
    audibleChoice === 'audible_a'
      ? trip.stagedRecovery.audibleAFareDeltaUsd
      : trip.stagedRecovery.audibleBFareDeltaUsd;
  const headline =
    audibleChoice === 'audible_a'
      ? trip.stagedRecovery.audibleAHeadline
      : trip.stagedRecovery.audibleBHeadline;

  // Rule 4: Zero autonomous client dispatch from background daemons or MCP Drive Mode!
  if (callerSource !== 'human_ui') {
    return {
      ok: false,
      status: 'awaiting_advisor_signoff',
      reason: `Supervised Autopilot staged "${headline}" for ${trip.clientName} — explicit Advisor UI sign-off required before contacting client.`,
    };
  }

  // Tier 3 Hard Human Gate whenever client payment capture / fare penalty applies
  if (fareDeltaUsd > 0) {
    const gate = useConciergeStore.getState().stageOutbound({
      itemId: trip.primaryCatalogItemId,
      channel: 'email',
      actionKind: 'payment_capture',
      recipient: `${trip.clientName} (+$${fareDeltaUsd} Recovery Fare Delta)`,
      subject: `Approve Supervised Autopilot Recovery — ${headline}`,
      body: `${trip.stagedRecovery.whiteGloveClientDraft} (Fare delta: +$${fareDeltaUsd} requires Tier 3 confirmation.)`,
      callerSource: 'human_ui',
    });
    return {
      ok: false,
      status: 'tier3_blocked',
      reason: `Fare delta (+$${fareDeltaUsd}) routed to Tier 3 Hard Confirmation Modal.`,
      gateId: gate.gateId,
      updatedTrip: {
        ...trip,
        stagedRecovery: {
          ...trip.stagedRecovery,
          approvalState: 'tier3_pending',
        },
      },
    };
  }

  // Advisor approved $0 recovery: log white-glove client notification & restore trip to on_time
  useConciergeStore.getState().stageOutbound({
    itemId: trip.primaryCatalogItemId,
    channel: 'sms',
    actionKind: 'vendor_sms',
    recipient: trip.clientName,
    subject: `White-Glove Proactive Recovery — ${trip.tripTitle}`,
    body: trip.stagedRecovery.whiteGloveClientDraft,
    callerSource: 'human_ui',
  });

  const resolvedTrip: AdvisorClientTrip = {
    ...trip,
    severity: 'on_time',
    disruptionRiskScore: 15,
    disruptionHeadline: undefined,
    collidedSegmentSummary: undefined,
    urgencyWeight: computeDutyOfCareUrgency('on_time', 15, trip.nextEventHoursFromNow),
    stagedRecovery: {
      ...trip.stagedRecovery,
      holdQueueStatus: 'idle',
      approvalState: 'approved_and_dispatched',
    },
  };

  return {
    ok: true,
    status: 'approved_and_dispatched',
    reason: `Advisor approved ${audibleChoice.toUpperCase()} for ${trip.clientName}; white-glove update staged & trip restored to On Time.`,
    updatedTrip: resolvedTrip,
  };
}
