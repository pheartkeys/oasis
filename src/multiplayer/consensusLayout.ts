import type { LodStage } from '../utils/lod';
import type { ItemVoteRecord } from './roomSync';

export interface GroupConsensusScoreInput {
  memberScores: number[]; // individual fit scores W_i (e.g., 0..10)
  goalMultiplier: number; // G_goal
  vetoes: number;
  alpha?: number; // Avg weight (default 0.45)
  beta?: number; // Min / Least-Misery weight (default 0.55)
  gamma?: number; // Veto penalty (default 2.5)
}

export interface GroupConsensusScoreResult {
  score: number;
  avgScore: number;
  minScore: number;
  explanation: string;
}

/**
 * Least-Misery + Consensus Group Weighting:
 *   W_group = G_goal * (alpha * Avg(W_i) + beta * Min(W_i) - gamma * Vetoes)
 *
 * Ensures harmonious options (e.g. [8, 8, 7]) outscore polarizing options (e.g. [10, 10, 1])
 * and treats explicit vetoes as Tier 1 demotions.
 */
export function computeGroupConsensusWeight(
  input: GroupConsensusScoreInput,
): GroupConsensusScoreResult {
  const alpha = input.alpha ?? 0.45;
  const beta = input.beta ?? 0.55;
  const gamma = input.gamma ?? 2.5;
  const scores = input.memberScores.length > 0 ? input.memberScores : [5];

  const avgScore = scores.reduce((a, b) => a + b, 0) / scores.length;
  const minScore = Math.min(...scores);
  const raw = input.goalMultiplier * (alpha * avgScore + beta * minScore - gamma * input.vetoes);
  const score = Math.max(0.1, Number(raw.toFixed(4)));

  const explanation =
    input.vetoes > 0
      ? `Demoted by ${input.vetoes} veto${input.vetoes === 1 ? '' : 'es'} (Tier 1 guard)`
      : `Least-Misery fit ${minScore.toFixed(1)}/10 · Group avg ${avgScore.toFixed(1)}/10`;

  return {
    score,
    avgScore: Number(avgScore.toFixed(3)),
    minScore: Number(minScore.toFixed(3)),
    explanation,
  };
}

/**
 * Derives per-member preference scores from base item fit + live upvotes/vetoes.
 */
export function deriveMemberScoresFromVotes(
  baseFitOutOf10: number,
  vote: ItemVoteRecord | undefined,
  totalParticipants: number,
): { memberScores: number[]; vetoes: number } {
  const count = Math.max(1, totalParticipants);
  const upCount = vote?.upvotes.length ?? 0;
  const vetoCount = vote?.vetoes.length ?? 0;

  const memberScores: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i < vetoCount) {
      memberScores.push(1.0);
    } else if (i < vetoCount + upCount) {
      memberScores.push(Math.min(10, baseFitOutOf10 + 2.4));
    } else {
      memberScores.push(baseFitOutOf10);
    }
  }
  return { memberScores, vetoes: vetoCount };
}

/**
 * Anti-Jump Consensus Reflow Queue:
 * - Batches and debounces multiplayer vote-triggered treemap re-layouts (1600ms window).
 * - PAUSES applying new layout geometry while the local user is hovering any card
 *   OR inspecting LOD 3 / LOD 4 so cards never jump out from under the cursor.
 */
export class AntiJumpReflowQueue<T> {
  private readonly debounceMs: number;
  private pendingValue: T | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private hovering = false;
  private currentStage: LodStage = 'LOD 1';
  private onCommit: (val: T) => void;
  private readyToFlushAfterDebounce = false;

  constructor(onCommit: (val: T) => void, debounceMs = 1600) {
    this.onCommit = onCommit;
    this.debounceMs = debounceMs;
  }

  public isPaused(): boolean {
    return this.hovering || this.currentStage === 'LOD 3' || this.currentStage === 'LOD 4';
  }

  public hasPending(): boolean {
    return this.pendingValue !== null;
  }

  public enqueue(value: T): void {
    this.pendingValue = value;
    this.readyToFlushAfterDebounce = false;
    if (this.timer) clearTimeout(this.timer);

    this.timer = setTimeout(() => {
      this.timer = null;
      this.readyToFlushAfterDebounce = true;
      this.tryFlush();
    }, this.debounceMs);
  }

  public setInteractionState(hovering: boolean, stage: LodStage): void {
    this.hovering = hovering;
    this.currentStage = stage;
    this.tryFlush();
  }

  private tryFlush(): void {
    if (!this.readyToFlushAfterDebounce || this.pendingValue === null) return;
    if (this.isPaused()) return;
    const toCommit = this.pendingValue;
    this.pendingValue = null;
    this.readyToFlushAfterDebounce = false;
    this.onCommit(toCommit);
  }

  public dispose(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pendingValue = null;
  }
}
