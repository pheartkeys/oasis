import type { OasisSqliteStore } from '../db/sqliteStore';
import type { OasisSecretVault } from '../ai/secretStorage';
import {
  stageOutboundAction,
  type OutboundChannel,
  type OutboundDraftItem,
} from '../../src/services/outboundCommsService';
import type { AutonomyActionKind, GateCallerSource } from '../../src/services/autonomyGates';

export interface OutboundCommsProviderStatus {
  sipConfigured: boolean;
  smsConfigured: boolean;
  emailConfigured: boolean;
  mode: 'live_provider' | 'local_sandbox';
}

/**
 * Electron Main-Process Outbound Concierge Engine:
 * Routes PSTN/SIP Voice (Twilio / LiveKit SIP), SMS/WhatsApp, and Email (SMTP/Resend)
 * when configured in OasisSecretVault, falling back cleanly to the deterministic
 * Local Comms Sandbox and logging every outbound action into SQLite `comms_log_json`.
 */
export class ElectronOutboundCommsEngine {
  private readonly secretVault: OasisSecretVault;
  private readonly db: OasisSqliteStore;
  private outbox: OutboundDraftItem[] = [];

  constructor(secretVault: OasisSecretVault, db: OasisSqliteStore) {
    this.secretVault = secretVault;
    this.db = db;
  }

  public getProviderStatus(): OutboundCommsProviderStatus {
    const sipConfigured = Boolean(
      this.secretVault.getSecret('TWILIO_ACCOUNT_SID') ||
        this.secretVault.getSecret('LIVEKIT_SIP_URL'),
    );
    const smsConfigured = Boolean(this.secretVault.getSecret('TWILIO_AUTH_TOKEN'));
    const emailConfigured = Boolean(this.secretVault.getSecret('RESEND_API_KEY'));
    return {
      sipConfigured,
      smsConfigured,
      emailConfigured,
      mode: sipConfigured || smsConfigured || emailConfigured ? 'live_provider' : 'local_sandbox',
    };
  }

  public executeOrStage(params: {
    roomId: string;
    segmentId?: string;
    itemId: string;
    channel: OutboundChannel;
    actionKind: AutonomyActionKind;
    recipient: string;
    subject: string;
    body: string;
    callerSource: GateCallerSource;
    humanExplicitClick?: boolean;
  }) {
    const res = stageOutboundAction(params);
    this.outbox.unshift(res.draft);

    // Archive audit log in canonical SQLite if linked to a TripSegment
    if (params.segmentId) {
      const segments = this.db.listTripSegments(params.roomId);
      const target = segments.find((s) => s.segmentId === params.segmentId);
      if (target) {
        this.db.upsertTripSegment({
          ...target,
          commsLog: [
            ...target.commsLog,
            {
              timestamp: Date.now(),
              channel: params.channel,
              note: `[Tier ${res.gate.tier} ${res.draft.status}] ${params.subject} -> ${params.recipient}`,
            },
          ],
          updatedAt: Date.now(),
        });
      }
    }

    return res;
  }

  public listOutbox(): OutboundDraftItem[] {
    return [...this.outbox];
  }
}
