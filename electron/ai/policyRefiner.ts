import {
  sanitizePolicyForBoundary,
  type SalienceDimensionKey,
  type SaliencePolicyVector,
} from '../../src/intelligence/salienceCompiler';

export interface PolicyRefinementRequest {
  query: string;
  basePolicy: SaliencePolicyVector;
}

export interface PolicyRefinementResult {
  policy: SaliencePolicyVector;
  refinedBy: 'byos_fast_intent' | 'deterministic_passthrough';
  latencyMs: number;
}

export type FastIntentJsonRunner = (prompt: string) => Promise<Record<string, unknown> | null>;

/**
 * Optional async non-blocking policy refinement hook routed through the BYOS `fast_intent`
 * pipeline. Strictly runs `sanitizePolicyForBoundary` before sending anything to an AI driver
 * so zero private user IDs, raw tokens, or Backstage margins ever leave the local enclave.
 */
export async function refineSaliencePolicyAsync(
  req: PolicyRefinementRequest,
  fastIntentRunner?: FastIntentJsonRunner,
): Promise<PolicyRefinementResult> {
  const t0 = performance.now();
  const safeBase = sanitizePolicyForBoundary(req.basePolicy);

  if (!fastIntentRunner || !req.query.trim()) {
    return {
      policy: safeBase,
      refinedBy: 'deterministic_passthrough',
      latencyMs: Number((performance.now() - t0).toFixed(2)),
    };
  }

  try {
    const prompt = JSON.stringify({
      task: 'refine_salience_deltas',
      query: req.query.slice(0, 240),
      runwayMode: safeBase.runwayMode,
      currentFeatureWeights: safeBase.featureWeights,
    });
    const patch = await fastIntentRunner(prompt);
    if (!patch || typeof patch !== 'object') {
      return {
        policy: safeBase,
        refinedBy: 'deterministic_passthrough',
        latencyMs: Number((performance.now() - t0).toFixed(2)),
      };
    }

    const deltas = (patch.featureDeltas ?? {}) as Partial<Record<SalienceDimensionKey, number>>;
    const nextFeatures = { ...safeBase.featureWeights };
    for (const key of Object.keys(nextFeatures) as SalienceDimensionKey[]) {
      const d = deltas[key];
      if (typeof d === 'number' && Number.isFinite(d)) {
        // Bound async AI adjustments cleanly to [-0.25, +0.25]
        nextFeatures[key] = Number(
          Math.max(-0.5, Math.min(2.2, nextFeatures[key] + Math.max(-0.25, Math.min(0.25, d)))).toFixed(3),
        );
      }
    }

    return {
      policy: sanitizePolicyForBoundary({
        ...safeBase,
        featureWeights: nextFeatures,
      }),
      refinedBy: 'byos_fast_intent',
      latencyMs: Number((performance.now() - t0).toFixed(2)),
    };
  } catch {
    return {
      policy: safeBase,
      refinedBy: 'deterministic_passthrough',
      latencyMs: Number((performance.now() - t0).toFixed(2)),
    };
  }
}
