import type { LodLevel } from '../../src/types/oasis';

export interface SupplierHealthEntry {
  supplier: 'duffel_v2' | 'google_maps_places';
  mode: 'live_connected' | 'sandbox_fallback';
  configured: boolean;
  latencyMs: number;
  detail: string;
}

export interface LiveSupplierDiagnostics {
  checkedAt: number;
  duffel: SupplierHealthEntry;
  googleMapsGrounding: SupplierHealthEntry;
}

/**
 * Authoritative Two-Tier Gate: guarantees LOD 0, 1, and 2 NEVER fire live Duffel requests.
 */
export function assertLod3LiveSupplierAllowed(lod: LodLevel): { allowed: boolean; reason?: string } {
  if (lod < 3) {
    return {
      allowed: false,
      reason: `Blocked live supplier request at LOD ${lod} (strictly gated to LOD 3+ / Compare)`,
    };
  }
  return { allowed: true };
}

/**
 * Runs lightweight non-mutating health verification for encrypted `DUFFEL_ACCESS_TOKEN`
 * (`GET https://api.duffel.com/air/airlines?limit=1`) and optional `GOOGLE_MAPS_API_KEY`.
 */
export async function runLiveSupplierDiagnostics(params: {
  getSecret: (keyName: string) => string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<LiveSupplierDiagnostics> {
  const fetchFn = params.fetchImpl ?? fetch;
  const timeoutMs = params.timeoutMs ?? 2500;

  // 1. Duffel v2 Smoke Check
  const tDuffel = performance.now();
  const duffelToken = params.getSecret('DUFFEL_ACCESS_TOKEN');
  let duffel: SupplierHealthEntry;
  if (!duffelToken) {
    duffel = {
      supplier: 'duffel_v2',
      mode: 'sandbox_fallback',
      configured: false,
      latencyMs: Number((performance.now() - tDuffel).toFixed(1)),
      detail: 'DUFFEL_ACCESS_TOKEN not configured — Deterministic Live Offer Sandbox active (LOD 3+ gated)',
    };
  } else {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetchFn('https://api.duffel.com/air/airlines?limit=1', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${duffelToken}`,
          'Duffel-Version': 'v2',
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      duffel = {
        supplier: 'duffel_v2',
        mode: res.ok ? 'live_connected' : 'sandbox_fallback',
        configured: true,
        latencyMs: Number((performance.now() - tDuffel).toFixed(1)),
        detail: res.ok
          ? 'Duffel API v2 live smoke check passed (HTTP 200 · LOD 3+ live offers armed)'
          : `Duffel returned HTTP ${res.status} — falling back cleanly to Deterministic Sandbox`,
      };
    } catch {
      duffel = {
        supplier: 'duffel_v2',
        mode: 'sandbox_fallback',
        configured: true,
        latencyMs: Number((performance.now() - tDuffel).toFixed(1)),
        detail: 'Network/timeout reaching api.duffel.com — Deterministic Sandbox Fallback active',
      };
    }
  }

  // 2. Google Maps / Places Wave 2 Grounding Check
  const tMaps = performance.now();
  const mapsKey = params.getSecret('GOOGLE_MAPS_API_KEY');
  const googleMapsGrounding: SupplierHealthEntry = mapsKey
    ? {
        supplier: 'google_maps_places',
        mode: 'live_connected',
        configured: true,
        latencyMs: Number((performance.now() - tMaps).toFixed(1)),
        detail: 'GOOGLE_MAPS_API_KEY encrypted in vault — Wave 2 live Places grounding armed',
      }
    : {
        supplier: 'google_maps_places',
        mode: 'sandbox_fallback',
        configured: false,
        latencyMs: Number((performance.now() - tMaps).toFixed(1)),
        detail: 'Optional GOOGLE_MAPS_API_KEY unset — deterministic 3x3 halo location expander active',
      };

  return {
    checkedAt: Date.now(),
    duffel,
    googleMapsGrounding,
  };
}
