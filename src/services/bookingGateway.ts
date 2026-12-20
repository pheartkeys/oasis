import {
  buildDeterministicSandboxOffer,
  type LiveOfferHydrationResult,
} from '../../electron/travel/duffelAdapter';
import type { LodLevel, TravelItem } from '../types/oasis';

export const LIVE_OFFER_TTL_MS = 5 * 60 * 1000; // 5-minute TTL cache

interface CacheEntry {
  result: LiveOfferHydrationResult;
  expiresAt: number;
}

/**
 * Strict Two-Tier Offer Gateway:
 * - Enforces ZERO live booking API requests during LOD 0, LOD 1, and LOD 2 browsing.
 * - Triggers live hydration strictly on LOD 3 or LOD 4 with 5-minute TTL caching
 *   and AbortController cancellation on zoom-out.
 */
export class TwoTierBookingGateway {
  private cache = new Map<string, CacheEntry>();
  private liveFetchCount = 0;

  public getLiveFetchCount(): number {
    return this.liveFetchCount;
  }

  public resetStatsAndCache(): void {
    this.cache.clear();
    this.liveFetchCount = 0;
  }

  public getCachedOffer(itemId: string, now = Date.now()): LiveOfferHydrationResult | null {
    const entry = this.cache.get(itemId);
    if (!entry) return null;
    if (now > entry.expiresAt) {
      this.cache.delete(itemId);
      return null;
    }
    return entry.result;
  }

  /**
   * Hydrates live supplier offers STRICTLY when `lod >= 3`.
   * Returns `null` immediately with zero network/IPC calls for LOD 0, 1, or 2.
   */
  public async hydrateLiveOffers(
    item: TravelItem,
    lod: LodLevel,
    options?: {
      signal?: AbortSignal;
      simulatedLatencyMs?: number;
      now?: number;
    },
  ): Promise<LiveOfferHydrationResult | null> {
    if (lod < 3) {
      return null;
    }

    const now = options?.now ?? Date.now();
    const cached = this.getCachedOffer(item.id, now);
    if (cached) {
      return cached;
    }

    if (options?.signal?.aborted) {
      throw new DOMException('Offer hydration aborted on zoom-out', 'AbortError');
    }

    this.liveFetchCount += 1;

    // Prefer Electron main-process Duffel v2 / GDS adapter when running in Desktop mode
    if (typeof window !== 'undefined' && window.oasisDesktop?.ai?.hydrateLiveOffer) {
      const live = (await window.oasisDesktop.ai.hydrateLiveOffer(
        item.id,
      )) as LiveOfferHydrationResult;
      if (options?.signal?.aborted) {
        throw new DOMException('Offer hydration aborted on zoom-out', 'AbortError');
      }
      this.cache.set(item.id, { result: live, expiresAt: now + LIVE_OFFER_TTL_MS });
      return live;
    }

    // Browser sandbox fallback with abortable delay
    const latency = options?.simulatedLatencyMs ?? 240;
    if (latency > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          options?.signal?.removeEventListener('abort', onAbort);
          resolve();
        }, latency);
        const onAbort = () => {
          clearTimeout(timer);
          reject(new DOMException('Offer hydration aborted on zoom-out', 'AbortError'));
        };
        options?.signal?.addEventListener('abort', onAbort, { once: true });
      });
    }

    const result = buildDeterministicSandboxOffer(item, now);
    this.cache.set(item.id, { result, expiresAt: now + LIVE_OFFER_TTL_MS });
    return result;
  }
}

export const bookingGateway = new TwoTierBookingGateway();
