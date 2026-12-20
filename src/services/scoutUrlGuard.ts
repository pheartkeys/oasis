export interface ScoutUrlSafetyResult {
  allowed: boolean;
  reason?: string;
  normalizedDomain?: string;
}

const BLOCKED_PROTOCOLS = new Set(['file:', 'javascript:', 'data:', 'chrome:', 'about:', 'ftp:']);
const BLOCKED_HOSTS_RE =
  /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|169\.254\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/i;
const ADMIN_PORTS = new Set(['22', '2375', '2376', '3306', '5432', '6379', '9222', '9229', '27017']);
const CHECKOUT_MUTATION_PATH_RE =
  /\/(checkout|payment|payments|pay|charge|billing\/submit|order\/confirm|book\/submit|purchase|stripe\/confirm|card\/tokenize)\b/i;

/**
 * Pure isomorphic URL & Method Safety Guard for the Sandboxed Scout Workbot Browser:
 * - Blocks `file://`, `javascript:`, `data:`, local/LAN/metadata IPs, and admin ports.
 * - Blocks all checkout/payment endpoints and any mutating HTTP verbs (`POST`, `PUT`, `DELETE`, `PATCH`).
 */
export function validateScoutUrlSafety(
  rawUrl: string,
  method: string = 'GET',
): ScoutUrlSafetyResult {
  const upperMethod = method.trim().toUpperCase();
  if (upperMethod !== 'GET' && upperMethod !== 'HEAD') {
    return {
      allowed: false,
      reason: `Scout Bot is strictly read-only: blocked HTTP ${upperMethod} mutation request`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { allowed: false, reason: `Malformed URL rejected: ${rawUrl}` };
  }

  if (
    BLOCKED_PROTOCOLS.has(parsed.protocol) ||
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
  ) {
    return {
      allowed: false,
      reason: `Blocked unsafe protocol "${parsed.protocol}"`,
    };
  }

  if (BLOCKED_HOSTS_RE.test(parsed.hostname)) {
    return {
      allowed: false,
      reason: `Blocked local/private host "${parsed.hostname}"`,
    };
  }

  if (parsed.port && ADMIN_PORTS.has(parsed.port)) {
    return {
      allowed: false,
      reason: `Blocked restricted admin port :${parsed.port}`,
    };
  }

  if (CHECKOUT_MUTATION_PATH_RE.test(parsed.pathname)) {
    return {
      allowed: false,
      reason: `Blocked payment/checkout path "${parsed.pathname}" (Tier 3 human boundary)`,
    };
  }

  return {
    allowed: true,
    normalizedDomain: parsed.hostname.replace(/^www\./, ''),
  };
}
