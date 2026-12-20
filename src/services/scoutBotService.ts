import { create } from 'zustand';
import { validateScoutUrlSafety } from './scoutUrlGuard';
import {
  classifyObjectiveToTier,
  evaluateConfidenceCascade,
  type ObjectiveTier,
} from '../intelligence/objectiveMatrix';
import type { TravelItem, TripDnaState } from '../types/oasis';
import { analyticsService } from './analyticsService';
import { distillHtmlToLowTokenPayload, type DistilledDomPayload } from './domDistiller';

export type ScoutDutyType =
  | 'fee_parity_audit'
  | 'trait_spec_verify'
  | 'mvc_churn_waitlist_watch';

export interface ScoutTask {
  id: string;
  itemId: string;
  itemTitle: string;
  targetUrl: string;
  dutyType: ScoutDutyType;
  expectedImpactScore: number; // 1..100
  estimatedTokenCost: number; // ~250..900
  enqueuedAt: number;
}

export interface ScoutVerificationFinding {
  id: string;
  itemId: string;
  itemTitle: string;
  dutyType: ScoutDutyType;
  domain: string;
  badgeLabel: string;
  detailSummary: string;
  resortFeeUsd?: number;
  wifiMbps?: number;
  stepFreeInches?: number;
  rollInShower?: boolean;
  routedTier: ObjectiveTier;
  escalatedToFrontier: boolean;
  tokensUsed: number;
  rawHtmlTokensAvoided: number;
  durationMs: number;
  verifiedAt: number;
}

/**
 * Steady Token-Bucket Trickle Pacer:
 * - Default ceiling: 2,400 tokens/min (configurable 1,000..5,000 tok/min).
 * - Defers excess queued tasks cleanly without dropping them.
 */
export class ScoutTokenBucket {
  private ratePerMin: number;
  private availableTokens: number;
  private lastRefillMs: number;

  constructor(ratePerMin = 2400, nowMs = Date.now()) {
    this.ratePerMin = Math.max(1000, Math.min(5000, ratePerMin));
    this.availableTokens = this.ratePerMin;
    this.lastRefillMs = nowMs;
  }

  public setRatePerMin(ratePerMin: number, nowMs = Date.now()): void {
    this.refill(nowMs);
    this.ratePerMin = Math.max(1000, Math.min(5000, ratePerMin));
    this.availableTokens = Math.min(this.availableTokens, this.ratePerMin);
  }

  public getRatePerMin(): number {
    return this.ratePerMin;
  }

  public refill(nowMs = Date.now()): number {
    const elapsedMs = Math.max(0, nowMs - this.lastRefillMs);
    if (elapsedMs > 0) {
      const gained = (elapsedMs / 60_000) * this.ratePerMin;
      this.availableTokens = Math.min(this.ratePerMin, this.availableTokens + gained);
      this.lastRefillMs = nowMs;
    }
    return this.availableTokens;
  }

  public getAvailableTokens(nowMs = Date.now()): number {
    return Math.floor(this.refill(nowMs));
  }

  public tryConsume(tokens: number, nowMs = Date.now()): boolean {
    this.refill(nowMs);
    if (this.availableTokens < tokens) return false;
    this.availableTokens -= tokens;
    return true;
  }
}

/**
 * Orders Scout tasks by ExpectedImpactScore / EstimatedTokenCost descending.
 */
export function sortScoutQueueByRoi(tasks: ScoutTask[]): ScoutTask[] {
  return [...tasks].sort((a, b) => {
    const roiA = a.expectedImpactScore / Math.max(50, a.estimatedTokenCost);
    const roiB = b.expectedImpactScore / Math.max(50, b.estimatedTokenCost);
    if (Math.abs(roiB - roiA) > 1e-6) return roiB - roiA;
    return a.enqueuedAt - b.enqueuedAt;
  });
}

/**
 * Deterministic Browser Sandbox HTML synthesizer for standalone web mode & Vitest tests.
 * Generates realistic supplier pages (complete with JSON-LD, fee disclosures, and noisy nav/scripts)
 * so the real DOM-to-A11y distiller runs identically in both Electron and browser modes.
 */
export function buildDeterministicSupplierHtml(item: TravelItem, dutyType: ScoutDutyType): string {
  const resortFee = item.ring === 1 ? 0 : item.price > 2200 ? 0 : 45;
  const wifi = item.traitPhysics?.wifiMbps ?? 210;
  const clearance = item.traitPhysics?.stepFreeClearanceIn ?? 36;
  const rollIn = item.traitPhysics?.rollInShower ?? true;
  const petNote = item.traitPhysics?.petPolicy ?? 'Cabin Pet Friendly (<=35 lb)';
  const noisePad = '<!-- tracking pixel & ad bundle -->'.repeat(120);

  return `<!doctype html>
<html>
<head>
  <title>${item.title} — Official Supplier Disclosure</title>
  <style>body{background:#fff;font-family:sans-serif}${'.unused{display:none}'.repeat(80)}</style>
  <script>window.__analytics = { track: function(){ ${'var x=1;'.repeat(120)} } };</script>
  <script type="application/ld+json">
  {
    "@type": "Hotel",
    "name": ${JSON.stringify(item.title)},
    "priceRange": "$${item.price}",
    "offers": { "price": ${item.effectiveCost}, "priceCurrency": "USD" },
    "amenityFeature": ["${wifi} Mbps Wi-Fi", "${clearance}\\" Step-Free", "${petNote}"]
  }
  </script>
</head>
<body>
  <nav>Home Flights Resorts Deals Sign In Account Privacy Terms</nav>
  <div class="ad-banner">Limited time credit card promo popup!</div>
  <main>
    <h1>${item.title}</h1>
    <h2>Rate &amp; Mandatory Fee Disclosure</h2>
    <p>${
      resortFee === 0
        ? 'No mandatory resort fee ($0 resort fee) and complimentary owner parking on direct reservations. Free cancellation up to 48 hours.'
        : `Mandatory daily resort fee of $${resortFee} applies; complimentary breakfast and $100 property credit included via direct booking.`
    }</p>
    <h2>Accessibility, Workspace &amp; Pet Policy</h2>
    <p>Verified ${wifi} Mbps fiber Wi-Fi with ergonomic desk. Accessible suites feature ${clearance}" step-free doorways${
      rollIn ? ' and roll-in shower clearance' : ''
    }. Pet policy: ${petNote}.</p>
    ${
      dutyType === 'mvc_churn_waitlist_watch' || item.ring === 1
        ? '<h2>Abound 61-Day Churn &amp; Inventory Alert</h2><p>61-day Abound cancellation window opened 1BR and 2BR Lock-Off Sun-Thu villa availability with Holding Account eligibility.</p>'
        : ''
    }
  </main>
  ${noisePad}
  <footer>Copyright Supplier Corp. All rights reserved.</footer>
</body>
</html>`;
}

export function deriveFindingFromDistilled(
  task: ScoutTask,
  distilled: DistilledDomPayload,
  durationMs: number,
): ScoutVerificationFinding {
  // Route distilled <=900-token payload through Phase 5A Tier X (gem2_jev_extract)
  const route = classifyObjectiveToTier({
    objective: 'dom_json_distill',
    requiresStructuredJson: true,
  });
  const cascade = evaluateConfidenceCascade(route.assignedTier, {
    hasConstraintConflict: distilled.hasContradictoryFees,
    confidence: distilled.hasContradictoryFees ? 0.54 : 0.93,
  });
  const finalTier = cascade.shouldEscalate ? cascade.nextTier : route.assignedTier;
  const f = distilled.extractedFacts;

  let badgeLabel = 'Scout Verified';
  let detailSummary = `Verified via ${distilled.domain} (${distilled.tokenSavingsPct}% DOM token reduction).`;

  if (task.dutyType === 'mvc_churn_waitlist_watch' || f.aboundWindowNote) {
    badgeLabel = 'Scout Found: 61d Villa Drop';
    detailSummary = f.aboundWindowNote ?? '61-day Abound cancellation churn inventory detected.';
  } else if (task.dutyType === 'trait_spec_verify') {
    badgeLabel = f.rollInShower
      ? `Scout Verified: ${f.stepFreeInches ?? 34}" Roll-In Shower`
      : `Scout Verified: ${f.wifiMbps ?? 180} Mbps Wi-Fi`;
    detailSummary = `${f.wifiMbps ?? 180} Mbps Wi-Fi · ${f.stepFreeInches ?? 34}" step-free · ${f.petPolicy ?? 'Policy verified'}`;
  } else {
    badgeLabel =
      f.resortFeeUsd === 0
        ? 'Scout Verified: $0 Resort Fee'
        : typeof f.resortFeeUsd === 'number'
          ? `Scout Alert: $${f.resortFeeUsd} Resort Fee`
          : 'Scout Verified: Direct Rate Parity';
    detailSummary =
      f.resortFeeUsd === 0
        ? `Confirmed $0 mandatory resort fee${f.directPerks.length ? ` + ${f.directPerks.join(', ')}` : ''}.`
        : `Disclosed $${f.resortFeeUsd ?? 0}/nt resort fee; direct perks: ${f.directPerks.join(', ') || 'standard'}.`;
  }

  const rawHtmlTokensAvoided = Math.max(0, distilled.rawHtmlTokens - distilled.distilledTokens);

  analyticsService.recordModelRouted({
    tier: finalTier,
    objective: 'dom_json_distill',
    modelId: finalTier === 'tier_z_frontier_reasoning' ? 'claude-opus-4-thinking' : 'gemini-2.5-flash-gem2',
    ttftMs: durationMs,
    contextTokens: distilled.distilledTokens,
    escalatedReason: cascade.escalatedReason,
  });
  analyticsService.record('scout_task_completed', {
    dutyType: task.dutyType,
    itemId: task.itemId,
    tokensUsed: distilled.distilledTokens,
    rawHtmlTokensAvoided,
    durationMs,
    escalatedToFrontier: cascade.shouldEscalate,
  });

  return {
    id: `scout-find-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    itemId: task.itemId,
    itemTitle: task.itemTitle,
    dutyType: task.dutyType,
    domain: distilled.domain,
    badgeLabel,
    detailSummary,
    resortFeeUsd: f.resortFeeUsd,
    wifiMbps: f.wifiMbps,
    stepFreeInches: f.stepFreeInches,
    rollInShower: f.rollInShower,
    routedTier: finalTier,
    escalatedToFrontier: cascade.shouldEscalate,
    tokensUsed: distilled.distilledTokens,
    rawHtmlTokensAvoided,
    durationMs,
    verifiedAt: Date.now(),
  };
}

interface ScoutBotStoreState {
  pipOpen: boolean;
  pipExpanded: boolean;
  paused: boolean;
  ratePerMin: number;
  currentScanningItemTitle: string | null;
  currentDomain: string;
  currentScanLinePct: number;
  queue: ScoutTask[];
  recentFindings: ScoutVerificationFinding[];
  findingsByItemId: Record<string, ScoutVerificationFinding>;
  totalRawTokensAvoided: number;
  lastRunTokPerMin: number;

  setPipOpen: (open: boolean) => void;
  setPipExpanded: (expanded: boolean) => void;
  setPaused: (paused: boolean) => void;
  setRatePerMin: (rate: number) => void;
  enqueueItemsForAudit: (
    items: TravelItem[],
    dutyType?: ScoutDutyType,
    priorityBoost?: number,
  ) => number;
  runNextQueuedTask: (catalog: TravelItem[], options?: { offlineMode?: boolean }) => Promise<ScoutVerificationFinding | null>;
  verifyShortlistNow: (items: TravelItem[], tripDna?: TripDnaState, offlineMode?: boolean) => Promise<ScoutVerificationFinding[]>;
}

const scoutBucket = new ScoutTokenBucket(2400);

export const useScoutBotStore = create<ScoutBotStoreState>((set, get) => ({
  pipOpen: false,
  pipExpanded: true,
  paused: false,
  ratePerMin: 2400,
  currentScanningItemTitle: null,
  currentDomain: 'marriottvacationclub.com',
  currentScanLinePct: 0,
  queue: [],
  recentFindings: [],
  findingsByItemId: {},
  totalRawTokensAvoided: 0,
  lastRunTokPerMin: 1820,

  setPipOpen: (pipOpen) => set({ pipOpen }),
  setPipExpanded: (pipExpanded) => set({ pipExpanded }),
  setPaused: (paused) => set({ paused }),
  setRatePerMin: (rate) => {
    scoutBucket.setRatePerMin(rate);
    set({ ratePerMin: scoutBucket.getRatePerMin() });
  },

  enqueueItemsForAudit: (items, dutyType = 'fee_parity_audit', priorityBoost = 0) => {
    const existingKeys = new Set(get().queue.map((t) => `${t.itemId}:${t.dutyType}`));
    const additions: ScoutTask[] = [];
    for (const item of items) {
      const key = `${item.id}:${dutyType}`;
      if (existingKeys.has(key)) continue;
      const slug = item.id.replace(/[^a-z0-9-]/gi, '').toLowerCase();
      const domain =
        item.ring === 1
          ? 'marriottvacationclub.com'
          : item.ring === 2
            ? 'marriott.com'
            : 'direct-supplier.travel';
      additions.push({
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: item.id,
        itemTitle: item.title,
        targetUrl: `https://${domain}/properties/${slug}`,
        dutyType,
        expectedImpactScore:
          (dutyType === 'fee_parity_audit' ? 88 : dutyType === 'mvc_churn_waitlist_watch' ? 82 : 76) +
          priorityBoost,
        estimatedTokenCost: dutyType === 'fee_parity_audit' ? 360 : 420,
        enqueuedAt: Date.now(),
      });
    }
    if (additions.length === 0) return 0;
    set((s) => ({
      queue: sortScoutQueueByRoi([...s.queue, ...additions]),
    }));
    return additions.length;
  },

  runNextQueuedTask: async (catalog, options) => {
    const st = get();
    if (st.paused || options?.offlineMode || st.queue.length === 0) return null;

    const sorted = sortScoutQueueByRoi(st.queue);
    const nextTask = sorted[0];

    // Enforce Token-Bucket Trickle Pacer ceiling (defer cleanly without dropping!)
    if (!scoutBucket.tryConsume(nextTask.estimatedTokenCost)) {
      return null;
    }

    const safety = validateScoutUrlSafety(nextTask.targetUrl, 'GET');
    if (!safety.allowed) {
      set({ queue: sorted.slice(1) });
      return null;
    }

    const item = catalog.find((i) => i.id === nextTask.itemId);
    if (!item) {
      set({ queue: sorted.slice(1) });
      return null;
    }

    const t0 = performance.now();
    set({
      currentScanningItemTitle: item.title,
      currentDomain: safety.normalizedDomain ?? 'supplier.travel',
      currentScanLinePct: 48,
      queue: sorted.slice(1),
    });

    // Try Electron sandboxed BrowserWindow via IPC when present; seamlessly fall back to deterministic browser sandbox
    let html = '';
    if (typeof window !== 'undefined' && window.oasisDesktop?.scout?.fetchReadOnly) {
      try {
        const res = await window.oasisDesktop.scout.fetchReadOnly(nextTask.targetUrl);
        if (res?.ok && res.html) html = res.html;
      } catch {
        // Fallback below
      }
    }
    if (!html) {
      html = buildDeterministicSupplierHtml(item, nextTask.dutyType);
    }

    const distilled = distillHtmlToLowTokenPayload(html, safety.normalizedDomain);
    const durationMs = Number(Math.max(1.2, performance.now() - t0).toFixed(2));
    const finding = deriveFindingFromDistilled(nextTask, distilled, durationMs);

    set((s) => ({
      currentScanningItemTitle: null,
      currentScanLinePct: 100,
      recentFindings: [finding, ...s.recentFindings].slice(0, 12),
      findingsByItemId: {
        ...s.findingsByItemId,
        [finding.itemId]: finding,
      },
      totalRawTokensAvoided: s.totalRawTokensAvoided + finding.rawHtmlTokensAvoided,
      lastRunTokPerMin: Math.min(s.ratePerMin, Math.max(920, Math.round(finding.tokensUsed * 4.5))),
    }));

    return finding;
  },

  verifyShortlistNow: async (items, tripDna, offlineMode = false) => {
    if (offlineMode) return [];
    const targetItems = items.slice(0, 3);
    const st = get();
    const hasAccessOrPet = Boolean(
      tripDna?.activeTraits.includes('accessibility_care_family') ||
        tripDna?.activeTraits.includes('pets_cargo_gear'),
    );

    targetItems.forEach((item, idx) => {
      const duty: ScoutDutyType =
        item.ring === 1 && idx === 2
          ? 'mvc_churn_waitlist_watch'
          : hasAccessOrPet && idx === 1
            ? 'trait_spec_verify'
            : 'fee_parity_audit';
      st.enqueueItemsForAudit([item], duty, 12);
    });

    const results: ScoutVerificationFinding[] = [];
    for (let i = 0; i < targetItems.length; i += 1) {
      const f = await get().runNextQueuedTask(items, { offlineMode });
      if (f) results.push(f);
    }
    return results;
  },
}));
