export type CommandSource = 'human' | 'voice' | 'ai_mcp' | 'background';

export const SOURCE_PRIORITY: Record<CommandSource, number> = {
  human: 100,
  voice: 75,
  ai_mcp: 50,
  background: 25,
};

export interface BusCommand {
  id: string;
  source: CommandSource;
  type:
    | 'CAMERA_DIRECT'
    | 'CAMERA_GLIDE'
    | 'CANCEL_AUTOMATION'
    | 'SET_AXES'
    | 'SEARCH'
    | 'ZOOM_TO_LOD'
    | 'PIN_TO_TRIP'
    | 'REFLOW_LAYOUT'
    | 'UI_TOGGLE';
  payload?: unknown;
  timestamp: number;
}

export interface ArbitrationDecision {
  accepted: boolean;
  reason?: string;
  cancelledActiveGlide: boolean;
}

type GlideCancelListener = (reason: string) => void;
type CommandLogListener = (entry: BusCommand & { decision: ArbitrationDecision }) => void;

/**
 * Single Priority Command Bus:
 * Strict deterministic precedence:
 *   Direct Human Touch/Drag (100) > Voice Barge-In (75) > AI / MCP Action (50) > Background Reflow (25)
 *
 * Any human pointer down or double-Esc immediately halts active AI/voice glides
 * and establishes a brief human ownership lock so automated animations never fight the hand.
 */
export class PriorityCommandBus {
  private activeGlideSource: CommandSource | null = null;
  private humanLockUntil = 0;
  private lastEscAt = 0;
  private cancelListeners = new Set<GlideCancelListener>();
  private logListeners = new Set<CommandLogListener>();
  private history: Array<BusCommand & { decision: ArbitrationDecision }> = [];

  public onCancelGlide(listener: GlideCancelListener): () => void {
    this.cancelListeners.add(listener);
    return () => this.cancelListeners.delete(listener);
  }

  public onCommand(listener: CommandLogListener): () => void {
    this.logListeners.add(listener);
    return () => this.logListeners.delete(listener);
  }

  public setActiveGlide(source: CommandSource | null): void {
    this.activeGlideSource = source;
  }

  public getActiveGlideSource(): CommandSource | null {
    return this.activeGlideSource;
  }

  public getHistory(): ReadonlyArray<BusCommand & { decision: ArbitrationDecision }> {
    return this.history;
  }

  /**
   * Called on pointerdown / wheel / touchstart to enforce instant (<16ms) human override.
   */
  public signalHumanInterrupt(now = Date.now()): boolean {
    this.humanLockUntil = Math.max(this.humanLockUntil, now + 350);
    if (this.activeGlideSource && this.activeGlideSource !== 'human') {
      const prev = this.activeGlideSource;
      this.activeGlideSource = null;
      this.emitCancel(`Human override preempted ${prev} glide`);
      return true;
    }
    return false;
  }

  /**
   * Tracks double-Esc within 450ms to immediately halt any active AI/voice automation.
   */
  public handleEscapePress(now = Date.now()): { isDoubleEsc: boolean } {
    const delta = now - this.lastEscAt;
    this.lastEscAt = now;
    if (delta > 0 && delta <= 450) {
      this.humanLockUntil = now + 600;
      this.activeGlideSource = null;
      this.emitCancel('Double-Esc emergency halt');
      return { isDoubleEsc: true };
    }
    return { isDoubleEsc: false };
  }

  public dispatch(
    source: CommandSource,
    type: BusCommand['type'],
    execute: () => void,
    payload?: unknown,
    now = Date.now(),
  ): ArbitrationDecision {
    const cmd: BusCommand = {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      source,
      type,
      payload,
      timestamp: now,
    };

    const incomingPriority = SOURCE_PRIORITY[source];

    // If a human recently interacted, block lower-priority camera mutations
    if (
      source !== 'human' &&
      (type === 'CAMERA_GLIDE' || type === 'CAMERA_DIRECT') &&
      now < this.humanLockUntil
    ) {
      const decision: ArbitrationDecision = {
        accepted: false,
        reason: 'Blocked by active human pointer/gesture lock',
        cancelledActiveGlide: false,
      };
      this.record(cmd, decision);
      return decision;
    }

    // Check against active glide ownership
    let cancelledActiveGlide = false;
    if (this.activeGlideSource && (type === 'CAMERA_GLIDE' || type === 'CAMERA_DIRECT')) {
      const currentPriority = SOURCE_PRIORITY[this.activeGlideSource];
      if (incomingPriority < currentPriority) {
        const decision: ArbitrationDecision = {
          accepted: false,
          reason: `Preempted by higher-priority ${this.activeGlideSource} action`,
          cancelledActiveGlide: false,
        };
        this.record(cmd, decision);
        return decision;
      }
      if (incomingPriority >= currentPriority) {
        this.activeGlideSource = null;
        this.emitCancel(`Preempted by ${source} ${type}`);
        cancelledActiveGlide = true;
      }
    }

    if (source === 'human' && (type === 'CAMERA_DIRECT' || type === 'CANCEL_AUTOMATION')) {
      this.humanLockUntil = Math.max(this.humanLockUntil, now + 260);
    }

    if (type === 'CAMERA_GLIDE') {
      this.activeGlideSource = source;
    }

    execute();

    const decision: ArbitrationDecision = {
      accepted: true,
      cancelledActiveGlide,
    };
    this.record(cmd, decision);
    return decision;
  }

  public reset(): void {
    this.activeGlideSource = null;
    this.humanLockUntil = 0;
    this.lastEscAt = 0;
    this.history = [];
  }

  private emitCancel(reason: string): void {
    for (const listener of this.cancelListeners) {
      listener(reason);
    }
  }

  private record(cmd: BusCommand, decision: ArbitrationDecision): void {
    const entry = { ...cmd, decision };
    this.history.push(entry);
    if (this.history.length > 60) {
      this.history.shift();
    }
    for (const listener of this.logListeners) {
      listener(entry);
    }
  }
}

export const commandBus = new PriorityCommandBus();
