# Oasis v1.0 — Whole-Repo `/ponytail-audit` Report

**Date:** 2026-12-20  
**Scope:** `/Users/po/Desktop/oasis` (`src/`, `electron/`, `scripts/`, `package.json`, `src/__tests__/`, `tests/`) at commit `81f4ebd` (31,504 total LOC across TypeScript/TSX/JS, 6 runtime dependencies, 19 Vitest suites / 78 passing tests).  
**Target Load Profile:** 60fps GPU spatial canvas over `300–5,000` columnar items, multi-peer `Yjs` WebSocket/BroadcastChannel sync, Electron `node:sqlite` WAL writes, concurrent BYOS CLI child processes, and PCI/Tier-3 payment & comms safety gates.

---

## Ponytail Ranked Cut Summary

- `delete:` Unreferenced `electron/comms/outboundCommsEngine.ts` (89 lines; zero callers anywhere in `src/`, `electron/`, or tests). Duplicate of `src/services/outboundCommsService.ts` + `src/store/conciergeStore.ts`. [electron/comms/outboundCommsEngine.ts]
- `shrink:` Monolithic `src/components/MosaicCard.tsx` (2,140 lines) mixing LOD 0–1 compact tiles, LOD 2A/2B knapsack micro-widgets, LOD 3 live reservation workbench, and LOD 4 360°/floorplan inspection deck. Split into memoized per-stage sub-components (`CardLod01Compact`, `CardLod2Knapsack`, `CardLod3Workbench`, `CardLod4Deck`). [src/components/MosaicCard.tsx]
- `shrink:` Synchronous, un-debounced `persistCanonicalState()` writes on high-frequency store updates (`setTripPace`, `toggleTripGoal`, `pinToTrip`) without debounced CRDT room snapshot persistence. Debounce persistence (`250ms`) and route collaborative durable snapshots cleanly through `RoomSyncManager` (`Yjs`) -> `sqliteStore.ts`. [src/store/oasisStore.ts, src/multiplayer/roomSync.ts]
- `yagni:` Uncached per-turn `pollRateLimits()` fan-out + hardcoded `deep_concierge` model assignment inside `OasisPipelineRouter.getAllPooledCandidates()`. Replace with TTL-cached capability profiles and a `< 2ms` Tier `0 / X / Y / Z` objective router (`objectiveRouter.ts`). [electron/ai/pipelineRouter.ts]
- `shrink:` Inline modal rendering & broad selector fan-in inside `SpatialCanvas.tsx` (1,600 lines) and `SpatialHud.tsx` (1,496 lines). Isolate new modals/toasts (`AnalyticsInspectorModal`, `EliminationToast`) as standalone narrow-selector siblings. [src/components/SpatialCanvas.tsx, src/components/SpatialHud.tsx]
- `native:` Single 850 kB production web chunk (`dist/assets/index-*.js`) without route/modal dynamic `import()`. Use native Vite/React `lazy()` / dynamic chunks for cold-path modals. [src/App.tsx]

`net: -320 lines net after dead-code removal & structural dedupe, -0 runtime deps (runtime dep surface already minimal at 6 packages).`

---

## Must Fix

### 1. Monolithic `MosaicCard.tsx` (2,140 lines) coupling macro grid tiles with deep LOD 3/4 workbenches
- **What this is:** `src/components/MosaicCard.tsx` combines the full-bleed `LOD 0–1` grid card, the `LOD 2A–2B` pixel-knapsack micro-widget renderer, the `LOD 3` live booking/MVC split-stay workbench, and the `LOD 4` 360°/floorplan/execution deck (`FocusedLodOverlay`) into one 2,140-line file.
- **Problem:** At 60fps across `240–320` loaded halo tiles (or up to `5,000` catalog items), React reconciliation and bundle maintainability suffer when macro grid cards share closures, state hooks, and non-memoized subtrees with heavy `LOD 3` and `LOD 4` overlays. Any prop change or hover update forces a larger JS closure evaluation per card than necessary.
- **Fix:** Split `MosaicCard.tsx` into four memoized, single-responsibility sub-components under `src/components/cards/`: `CardLod01Compact.tsx`, `CardLod2Knapsack.tsx`, `CardLod3Workbench.tsx`, and `CardLod4Deck.tsx`, keeping `MosaicCard.tsx` as a thin `React.memo` dispatcher that renders only the active stage subtree.
- **If we skip it:** Macro pan/zoom frames waste CPU diffing deep conditional branches, and Phase 5B's `3×3` halo (`240–320` cards) + FLIP animations will feel heavier and harder to maintain.

### 2. Un-debounced persistence writes & blurred ownership between `oasisStore.ts` and `roomSync.ts` (`Yjs`)
- **What this is:** `src/store/oasisStore.ts` calls `persistCanonicalState()` synchronously inside mutators (including slider drags like `setTripPace`), serializing the full room payload to `localStorage` or firing back-to-back Electron IPC `sqliteStore.ts` upserts. Meanwhile, `src/multiplayer/roomSync.ts` holds collaborative durable state (`votes`, `comments`, `polls`, `dock`, `constitution`) in `Yjs`, but does not flush debounced durable snapshots to `sqliteStore.ts` / `localStorage`.
- **Problem:** Rapid pace slider drags, concurrent `Yjs` peer updates, or bulk trip mutations can trigger redundant synchronous JSON serializations and check-then-write SQLite churn on the UI/main thread—risking frame drops on Lane 1 and split-brain state between local storage and CRDT rooms.
- **Fix:** Keep `oasisStore.ts` strictly owning local ephemeral viewport/UI state (`camera`, `committedScale`, `hoveredItemId`, modals) and debounce `persistCanonicalState()` (`250ms` coalesced flush, with an immediate `flushCanonicalStateNow()` escape hatch for tests/shutdown). Add a debounced durable-snapshot hook (`attachSnapshotPersistence`) on `RoomSyncManager` (`Yjs`) so collaborative state persists cleanly without duplicate two-way listeners.
- **If we skip it:** Multi-peer rooms and rapid UI drags will produce avoidable SQLite write spikes and lose CRDT room votes/polls across Electron restarts.

### 3. Dead duplicate module `electron/comms/outboundCommsEngine.ts`
- **What this is:** An 89-line Electron main-process class (`ElectronOutboundCommsEngine`) duplicating outbound comms staging (`stageOutboundAction`).
- **Problem:** Full-tree grep across `src/`, `electron/`, `scripts/`, and tests confirms zero imports or references. Keeping dead code next to active safety-critical Tier 1–3 comms gates (`src/services/outboundCommsService.ts`, `src/services/autonomyGates.ts`) creates a maintenance hazard where a future developer could patch the wrong file.
- **Fix:** Delete `electron/comms/outboundCommsEngine.ts` and keep `src/services/outboundCommsService.ts` + `src/services/autonomyGates.ts` as the single authoritative outbound comms + Tier 3 gate layer.
- **If we skip it:** Dead security-adjacent code remains in the repo and could diverge from real Tier 3 confirmation enforcement.

---

## Should Fix

### 4. Static 3-role `pipelineRouter.ts` with uncached CLI quota polling and hardcoded model assignment
- **What this is:** `electron/ai/pipelineRouter.ts` maps all AI calls to three static roles (`fast_intent`, `multimodal_ingest`, `deep_concierge`), polls every linked account's CLI rate limits on each invocation (`getAllPooledCandidates()`), and assigns `this.routes.deep_concierge.primaryModel` to every pooled candidate.
- **Problem:** Simple structured extraction (screenshots, PNR strings, `.ics`) and high-frequency intent parsing share coarse routing with heavy combinatorial reasoning (MVC 7-tier split-stays, Pareto mediation, 2-option audibles). Polling subprocess rate limits on every turn adds hundreds of milliseconds of overhead and burns frontier quota on routine tasks.
- **Fix:** Implement the **Dynamic 4-Tier Objective-to-Model Router** (`Tier 0 reflex_zero` → `Tier X gem2_jev_extract` → `Tier Y small_fast` → `Tier Z frontier_reasoning`) in `electron/ai/objectiveRouter.ts` and `src/intelligence/objectiveMatrix.ts` with `< 2ms` zero-LLM classification, combinatorial complexity promotion (`>= 4.5`), confidence-cascade escalation, context-slice trimming (`schema_only` / `compact_hud` / `full_skill_and_traits`), and capability × quota matching with TTL caching.
- **If we skip it:** Latency stays elevated on quick searches and extraction turns, and BYOS frontier quotas drain prematurely on routine queries.

### 5. Lack of local-first append-only telemetry & routing observability
- **What this is:** `electron/db/sqliteStore.ts` persists rooms, profiles, segments, inspirations, accounts, and sessions, but has no append-only analytics/telemetry store or PII-redacted instrumentation for routing decisions, search latencies, eliminations, or frame pacing.
- **Problem:** Without local-first telemetry, neither the developer nor the user can verify whether `Tier 0/X/Y/Z` routing saves tokens, whether searches stay fast across `240–320` card halos, or whether frame pacing drops under load.
- **Fix:** Add an append-only `telemetry_events` table in `sqliteStore.ts` (with a bounded 1,000-event browser `localStorage` ring buffer, automatic stripping of PII / `tok_oasis_*` tokens, and asynchronous off-Lane-1 flushing) plus an `AnalyticsInspectorModal.tsx` accessible from `SpatialHud.tsx`.
- **If we skip it:** Routing savings, search wave latency, and 60fps regressions remain invisible in production.

### 6. High-fan-in parent components (`SpatialCanvas.tsx`, `SpatialHud.tsx`)
- **What this is:** `SpatialCanvas.tsx` (1,600 lines) and `SpatialHud.tsx` (1,496 lines) subscribe to 30+ store fields each.
- **Problem:** Adding more modals, analytics counters, or transient toasts directly inside `SpatialCanvas.tsx` risks re-rendering the spatial viewport on unrelated UI updates.
- **Fix:** Keep all new Phase 5A/5B UI surfaces (`AnalyticsInspectorModal.tsx`, `EliminationToast.tsx`) mounted as standalone sibling components in `App.tsx` with narrow Zustand selectors so `SpatialCanvas` never re-renders when analytics or toasts update.
- **If we skip it:** Incremental feature additions gradually degrade 60fps gesture smoothness.

---

## Nice to Have

### 7. Main web bundle size (850 kB single JS chunk)
- **What this is:** `vite build` currently emits a single `dist/assets/index-*.js` chunk (~850 kB raw / 248 kB gzipped).
- **Problem:** Infrequently opened modals (`ProviderHubModal`, `LoyaltyWalletModal`, `AdvisorLedgerModal`, `GroupMediatorModal`) load eagerly at startup.
- **Fix:** Optionally add `React.lazy()` code splitting or `manualChunks` in `vite.config.ts` in a future build-optimization pass.
- **If we skip it:** Slightly slower cold first-load in standalone browser mode; negligible impact in local Electron desktop mode.

### 8. Static showcase catalog + procedural city expander separation
- **What this is:** `src/data/catalog.ts` (1,330 lines) mixes curated hero showcase entries with deterministic generator logic.
- **Problem:** Destination-scoped batch search (`240–320` cards per query + directional `+80–100` horizon prefetches) needs a dedicated location-anchored generator decoupled from the static initial catalog.
- **Fix:** Keep `catalog.ts` as the deterministic core seed and build Phase 5B's location-anchored multi-ring batch expander in `electron/search/agyBatchSearch.ts` + `src/services/batchSearchOrchestrator.ts`.
- **If we skip it:** World-city searches outside the default showcase destinations would have sparse spatial halos.

---

## Verdict

**Needs targeted cleanup before Phase 5 scale-up (3 Must-Fix, 3 Should-Fix, 2 Nice-to-Have).**  
The core engine is remarkably lean on third-party dependencies (`6` runtime deps total—no heavy state frameworks, no ORM bloat, native `node:sqlite`, native `Float32Array` columnar math, zero dead npm packages). The primary complexity pockets are structural: splitting the 2,140-line `MosaicCard.tsx` monolith into memoized LOD sub-components, debouncing/clarifying `oasisStore.ts` vs. `roomSync.ts` persistence ownership, deleting the unreferenced `electron/comms/outboundCommsEngine.ts`, and upgrading `pipelineRouter.ts` to the 4-tier `Tier 0/X/Y/Z` objective router with local-first telemetry.

## Lean (What Passed Without Issues)
- **Runtime dependency footprint (`package.json`):** Only `react`, `react-dom`, `zustand`, `yjs`, `ws`, and `lucide-react` — zero unnecessary utility libraries (no lodash, moment, axios, or ORM).
- **Lane 2 columnar engine (`src/intelligence/columnarCatalog.ts`, `salienceCompiler.ts`, `widgetKnapsack.ts`):** Contiguous `Float32Array` + `Uint32Array` evaluation runs 5,000 items in `< 25ms` with zero hot-loop object allocations on pruned tiles.
- **Security & safety gates (`autonomyGates.ts`, `advisorPartition.ts`, `secretStorage.ts`):** Clean, single-source-of-truth enforcement for Tier 3 confirmations, Backstage/Frontstage enclave stripping, and `obk1` `AES-256-GCM` secret encryption.
- **Test coverage:** 19 Vitest suites / 78 passing tests covering Phases 1 through 4D cleanly.

## Not Checked
- Live network execution against paid third-party production APIs (Duffel live PNR issuance, live Twilio/SIP PSTN trunks, live external OTLP endpoints — verified against deterministic local sandboxes and adapter contracts).
- Multi-machine LAN WebSocket latency benchmarks with >10 physical concurrent Electron windows (verified via unit-tested two-peer `Yjs` convergence and simulated co-planners).
