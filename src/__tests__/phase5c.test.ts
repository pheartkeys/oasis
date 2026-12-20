import { describe, expect, it, beforeEach } from 'vitest';
import { validateScoutUrlSafety } from '../../electron/bot/scoutBotComputer';
import { TRAVEL_CATALOG } from '../data/catalog';
import { analyticsService } from '../services/analyticsService';
import {
  distillHtmlToLowTokenPayload,
  MAX_DISTILLED_TOKENS,
} from '../services/domDistiller';
import {
  ScoutTokenBucket,
  sortScoutQueueByRoi,
  useScoutBotStore,
  type ScoutTask,
} from '../services/scoutBotService';
import { matchReflexCommand } from '../voice/reflexGrammar';

describe('Phase 5C: Sandboxed Scout Workbot Browser, DOM-to-A11y Distiller & Token-Bucket Pacer', () => {
  beforeEach(() => {
    analyticsService.clearForTesting();
    useScoutBotStore.setState({
      paused: false,
      queue: [],
      recentFindings: [],
      findingsByItemId: {},
      totalRawTokensAvoided: 0,
    });
  });

  it('compresses 40 KB+ noisy HTML with JSON-LD & fee tables to <= 900 tokens while preserving resort fee, Wi-Fi, and accessibility facts', () => {
    const bigNoise = `<script>var tracker = "${'x'.repeat(8000)}";</script>`.repeat(5);
    const hugeStyle = `<style>${'.nav-item-xyz{color:red;margin:4px}'.repeat(350)}</style>`;
    const hugeSvg = `<svg><path d="${'M0 0 L10 10 '.repeat(600)}"/></svg>`;
    const rawHtml = `<!doctype html>
<html>
<head>
  <title>Maui Ocean Club Direct</title>
  ${hugeStyle}
  ${bigNoise}
  <script type="application/ld+json">
  {
    "@type": "Hotel",
    "name": "Marriott's Maui Ocean Club",
    "priceRange": "$495-$890",
    "offers": { "price": 520, "priceCurrency": "USD" }
  }
  </script>
</head>
<body>
  <nav>${'Nav Link '.repeat(200)}</nav>
  <div class="ad-banner">${'Promo ad text '.repeat(200)}</div>
  ${hugeSvg}
  <img src="https://tracker.doubleclick.net/pixel.gif" width="1" height="1" />
  <main>
    <h1>Marriott's Maui Ocean Club</h1>
    <h2>Mandatory Fee Policy</h2>
    <p>No mandatory resort fee ($0 resort fee) and complimentary owner parking on Abound Club bookings. Complimentary breakfast included for Bonvoy Platinum.</p>
    <h2>Workspace &amp; Accessibility</h2>
    <p>Dedicated fiber 280 Mbps Wi-Fi in all villas. Accessible villas provide 36" step-free door clearance and roll-in shower. Cabin pet friendly under 35 lbs.</p>
  </main>
  <footer>${'Footer legal '.repeat(250)}</footer>
</body>
</html>`;

    expect(rawHtml.length).toBeGreaterThan(40_000);

    const distilled = distillHtmlToLowTokenPayload(rawHtml, 'marriottvacationclub.com');
    expect(distilled.distilledTokens).toBeLessThanOrEqual(MAX_DISTILLED_TOKENS);
    expect(distilled.tokenSavingsPct).toBeGreaterThan(95);
    expect(distilled.jsonLdRecords.length).toBe(1);
    expect(distilled.extractedFacts.resortFeeUsd).toBe(0);
    expect(distilled.extractedFacts.wifiMbps).toBe(280);
    expect(distilled.extractedFacts.stepFreeInches).toBe(36);
    expect(distilled.extractedFacts.rollInShower).toBe(true);
  });

  it('enforces Token-Bucket Trickle Pacer ceiling (deferring excess tasks cleanly) and sorts queue by Impact/Token ROI', () => {
    const t0 = 1_000_000;
    const bucket = new ScoutTokenBucket(1200, t0);
    expect(bucket.tryConsume(500, t0)).toBe(true);
    expect(bucket.tryConsume(500, t0)).toBe(true);
    // Only 200 tokens left -> 500-token task deferred cleanly
    expect(bucket.tryConsume(500, t0)).toBe(false);
    // After 30 seconds (+600 tokens refilled), deferred task executes cleanly
    expect(bucket.tryConsume(500, t0 + 30_000)).toBe(true);

    const tasks: ScoutTask[] = [
      {
        id: 'low-bg',
        itemId: 'bg-1',
        itemTitle: 'Background Low Priority',
        targetUrl: 'https://example.com/bg',
        dutyType: 'mvc_churn_waitlist_watch',
        expectedImpactScore: 40,
        estimatedTokenCost: 600,
        enqueuedAt: 1,
      },
      {
        id: 'high-dock',
        itemId: 'dock-1',
        itemTitle: 'TripDock Fee Parity Audit',
        targetUrl: 'https://example.com/dock',
        dutyType: 'fee_parity_audit',
        expectedImpactScore: 95,
        estimatedTokenCost: 300,
        enqueuedAt: 2,
      },
    ];
    const ordered = sortScoutQueueByRoi(tasks);
    expect(ordered[0].id).toBe('high-dock');
    expect(ordered[1].id).toBe('low-bg');
  });

  it('blocks file://, local admin ports, and payment/checkout endpoints, and logs Tier X token-savings telemetry', async () => {
    expect(validateScoutUrlSafety('file:///etc/passwd', 'GET').allowed).toBe(false);
    expect(validateScoutUrlSafety('http://127.0.0.1:5432/admin', 'GET').allowed).toBe(false);
    expect(validateScoutUrlSafety('https://hotel.example.com/checkout/confirm', 'GET').allowed).toBe(false);
    expect(validateScoutUrlSafety('https://hotel.example.com/rates', 'POST').allowed).toBe(false);
    expect(validateScoutUrlSafety('https://marriottvacationclub.com/properties/maui', 'GET').allowed).toBe(true);

    // Run deterministic shortlist audit & verify Tier X telemetry logging
    const findings = await useScoutBotStore
      .getState()
      .verifyShortlistNow(TRAVEL_CATALOG.slice(0, 3));
    expect(findings.length).toBe(3);
    expect(findings[0].routedTier).toBe('tier_x_gem2_jev_extract');
    expect(findings[0].tokensUsed).toBeLessThanOrEqual(MAX_DISTILLED_TOKENS);
    expect(findings[0].rawHtmlTokensAvoided).toBeGreaterThan(1000);

    const events = analyticsService.listEvents(20);
    expect(events.some((e) => e.eventType === 'scout_task_completed')).toBe(true);
    expect(events.some((e) => e.eventType === 'model_routed' && e.payload.tier === 'tier_x_gem2_jev_extract')).toBe(true);

    // Reflex voice parity
    expect(matchReflexCommand('open scout bot').action).toBe('OPEN_SCOUT_BOT');
    expect(matchReflexCommand('pause scout bot').action).toBe('PAUSE_SCOUT_BOT');
  });
});
