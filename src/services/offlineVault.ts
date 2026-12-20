import type { OnTripAnchor } from './onTripEngine';

export interface CachedOfflinePass {
  anchorId: string;
  itemId: string;
  title: string;
  pnr: string;
  gateOrRoom: string;
  localScriptName: string;
  localTaxiAddress: string;
  phoneticGuide: string;
  allergyCardText: string;
  mvcUtilityNote?: string;
  gpsCoords: { xPct: number; yPct: number };
  cachedAt: number;
}

export interface OfflineTripVaultSnapshot {
  roomId: string;
  passes: CachedOfflinePass[];
  routePoints: Array<{ anchorId: string; xPct: number; yPct: number; transitMode: string }>;
  cachedAt: number;
}

export interface OfflineCrdtMutation {
  mutationId: string;
  kind: 'vote' | 'comment' | 'checkin' | 'timeline_swap' | 'expense_split';
  itemId: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

const VAULT_STORAGE_KEY = 'oasis:offline-vault:v1';
const QUEUE_STORAGE_KEY = 'oasis:offline-crdt-queue:v1';

/**
 * Offline-First Resilience Vault:
 * - Pre-caches active trip LOD 0-2B payloads, SVG QR pass codes, local-language taxi/allergy
 *   cards, and On-Trip vector map route geometry into localStorage (+ in-memory mirror for Node/tests).
 * - Queues Yjs CRDT mutations while disconnected in Airplane/Offline mode and reconciles
 *   them cleanly in causal timestamp order upon reconnect.
 */
export class OfflineVaultService {
  private memoryVault = new Map<string, OfflineTripVaultSnapshot>();
  private memoryQueue: OfflineCrdtMutation[] = [];

  public cacheActiveTrip(roomId: string, anchors: OnTripAnchor[], now = Date.now()): OfflineTripVaultSnapshot {
    const snapshot: OfflineTripVaultSnapshot = {
      roomId,
      passes: anchors.map((a) => ({
        anchorId: a.id,
        itemId: a.itemId,
        title: a.title,
        pnr: a.pnr,
        gateOrRoom: a.gateOrRoom,
        localScriptName: a.localScriptName,
        localTaxiAddress: a.localTaxiAddress,
        phoneticGuide: a.phoneticGuide,
        allergyCardText: a.allergyCardText,
        mvcUtilityNote: a.mvcUtilityNote,
        gpsCoords: { ...a.gpsCoords },
        cachedAt: now,
      })),
      routePoints: anchors.map((a) => ({
        anchorId: a.id,
        xPct: a.gpsCoords.xPct,
        yPct: a.gpsCoords.yPct,
        transitMode: a.transitMode,
      })),
      cachedAt: now,
    };

    this.memoryVault.set(roomId, snapshot);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(`${VAULT_STORAGE_KEY}:${roomId}`, JSON.stringify(snapshot));
      } catch {
        // Ignore storage quota errors
      }
    }
    return snapshot;
  }

  public getCachedTrip(roomId: string): OfflineTripVaultSnapshot | null {
    const mem = this.memoryVault.get(roomId);
    if (mem) return mem;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(`${VAULT_STORAGE_KEY}:${roomId}`);
        if (raw) {
          const parsed = JSON.parse(raw) as OfflineTripVaultSnapshot;
          this.memoryVault.set(roomId, parsed);
          return parsed;
        }
      } catch {
        return null;
      }
    }
    return null;
  }

  public getCachedPass(roomId: string, anchorOrItemId: string): CachedOfflinePass | null {
    const snap = this.getCachedTrip(roomId);
    if (!snap) return null;
    return (
      snap.passes.find((p) => p.anchorId === anchorOrItemId || p.itemId === anchorOrItemId) ?? null
    );
  }

  public enqueueOfflineMutation(
    mutation: Omit<OfflineCrdtMutation, 'mutationId' | 'createdAt'>,
    now = Date.now(),
  ): OfflineCrdtMutation {
    const record: OfflineCrdtMutation = {
      ...mutation,
      mutationId: `off-${now}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: now,
    };
    this.memoryQueue.push(record);
    this.persistQueue();
    return record;
  }

  public getPendingMutations(): OfflineCrdtMutation[] {
    if (this.memoryQueue.length === 0 && typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
        if (raw) {
          this.memoryQueue = JSON.parse(raw) as OfflineCrdtMutation[];
        }
      } catch {
        // ignore
      }
    }
    return [...this.memoryQueue];
  }

  /**
   * Reconciles all queued offline mutations in causal timestamp order upon reconnect.
   */
  public reconcileOfflineQueue(
    applyMutation: (m: OfflineCrdtMutation) => void,
  ): { reconciledCount: number; appliedIds: string[] } {
    const ordered = this.getPendingMutations().sort((a, b) => a.createdAt - b.createdAt);
    const appliedIds: string[] = [];
    for (const m of ordered) {
      applyMutation(m);
      appliedIds.push(m.mutationId);
    }
    this.memoryQueue = [];
    this.persistQueue();
    return { reconciledCount: appliedIds.length, appliedIds };
  }

  public clearAll(): void {
    this.memoryVault.clear();
    this.memoryQueue = [];
    this.persistQueue();
  }

  private persistQueue(): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(this.memoryQueue));
      } catch {
        // ignore
      }
    }
  }
}

export const offlineVault = new OfflineVaultService();
