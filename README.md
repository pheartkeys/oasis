# Oasis v1.0 — 4D Spatial Travel Operating System

**Oasis** is an AI-native, local-first travel operating system that replaces multi-tab booking sites, chaotic group chats, static PDF itineraries, and disconnected agency back-office tools with a single **4D Infinite Semantic-Zoom Spatial Mosaic**, a **Two-Speed Context-Compiled Salience Engine**, a **BYOS Multi-Model Concierge**, **CRDT Multiplayer Spatial Rooms**, **On-Trip Execution & Disruption Audibles**, and a **Travel Advisor Pro & Duty of Care Mission Control** suite.

---

## Quickstart

```bash
# 1. Install dependencies
npm install

# 2. Run standalone web dev server (http://localhost:5173/)
npm run dev

# 3. Run Electron desktop shell + Vite dev server
npm run dev:desktop

# 4. Run full Vitest test suite (unit & integration tests across Phases 1–5E)
npm test

# 5. Production web + Electron desktop builds
npm run build
npm run build:desktop

# 6. Package native macOS Oasis.app (unsigned local smoke-pack) or signed .dmg/.zip
npm run pack:mac
npm run dist:mac

# 7. Start local Oasis MCP server in stdio JSON-RPC 2.0 mode
node dist-electron/main.mjs --mcp-stdio
```

---

## Architecture Overview

### 1. 4-Lane Collective Performance & Two-Speed Salience Engine
Oasis decouples relational travel reasoning from 60–120fps spatial rendering:

- **Lane 1 (60–120fps Spatial Canvas & Hybrid Screen-Space Layout):**
  - Renders tiled quantile-warped squarified treemaps (`src/core/treemapLayout.ts`, `src/components/SpatialCanvas.tsx`) with zero dead space.
  - Uses a `committedScale` + live GPU delta (`translate3d(...) scale(camera.scale / committedScale)`) so panning runs at native Retina `scale(1)` crispness while active wheel/pinch frames stay GPU-composited.
  - Enforces a **dynamic 4–6 card freeform grid density floor** (`computeMaxGridScale` in `src/utils/lod.ts`). Continuing to zoom past the floor charges an **Elastic Zoom Detent** that transitions cleanly into either:
    - **2–3 Card Head-to-Head Compare Matrix (`LOD 3-Compare`)** when 2–3 cards are queued or the cursor sits in the 24% boundary zone between two neighbor tiles (`src/components/CompareWorkbenchOverlay.tsx`).
    - **1-Card Deep Focus Workbench (`LOD 3-Focus`) & 360° Spatial Inspection Deck (`LOD 4`)** when pushing past the detent in a card's interior.
    - Zooming out 1 notch returns directly to the 4–6 card `LOD 2B` grid.
- **Lane 2 (Two-Speed Context Compiler & Columnar SoA Worker):**
  - **Speed 1 (`src/intelligence/salienceCompiler.ts`):** Deterministically compiles Trip DNA, dual-clock temporal/resource runways, anonymous Shuttle Diplomacy group caps, loyalty/MVC Abound point cliffs, and bounded EMA tendencies (`[-0.18, +0.18]`) into a privacy-sanitized `< 4 KB` `SaliencePolicyVector`.
  - **Speed 2 (`src/intelligence/columnarCatalog.ts`, `src/workers/treemapWorker.ts`):** Evaluates thousands of items in milliseconds over contiguous `Float32Array` + `Uint32Array` bitmasks (Tier 1 bitwise feasibility gating → runway-conditioned non-linear interactions → deterministic top-3 `AttributionChip[]` extraction → **MMR Portfolio Balancing** tagging `core_fit`, `pareto_contrast`, and `opportunity_probe` slots).
  - **Sub-Card Pixel-Knapsack Solver (`src/intelligence/widgetKnapsack.ts`):** Packs only the highest utility-per-pixel micro-widgets that fit inside each card's usable interior pixel budget with zero vertical overflow.
  - **Attention Governor (`src/intelligence/attentionGovernor.ts`):** Dampens non-user background treemap reflows (`>= 10%` shift threshold, `1600ms` debounce, frozen during hover/`LOD 3+`) and caps ambient HUD Opportunity Pills to `<= 2` while allowing critical disruption collisions to bypass immediately.
- **Lane 3 (Local Persistence, CRDT Sync & Two-Tier Booking):**
  - Canonical `node:sqlite` store (`electron/db/sqliteStore.ts`) at `<userData>/oasis-v1.sqlite` with seamless browser `localStorage` fallback.
  - **Strict Two-Tier Offer Gateway (`src/services/bookingGateway.ts`, `electron/travel/duffelAdapter.ts`):** Zero live booking API requests during `LOD 0`–`LOD 2B` exploration; live Duffel v2 / Sandbox offer hydration triggers strictly on `LOD 3+` (Focus or Compare) with 5-minute TTL caching and `AbortController` cancellation.
  - **3-Stage Atomic Multi-Segment Checkout (`src/services/orderOrchestrator.ts`):** Re-validate & Hold → isolated mock PCI token (`tok_oasis_*`) + Tier 3 human confirmation → atomic issue with automatic void/rollback on partial segment failure, plus multi-traveler Split-Pay Holds.
- **Lane 4 (BYOS Multi-Model CLI Harness, 4-Tier Objective Router & Scout Workbot):**
  - Pluggable official CLI drivers (`electron/ai/drivers/`) for `claude`, `codex`, `antigravity` (`acp`), `grok`, and local OpenAI-compatible HTTP (`Ollama` / `LM Studio`) plus encrypted `safeStorage` / `AES-256-GCM` (`obk1`) vault (`electron/ai/secretStorage.ts`).
  - **Dynamic 4-Tier Objective Router (`electron/ai/objectiveRouter.ts`, `src/intelligence/objectiveMatrix.ts`):** Routes tasks in `< 2ms` across `Tier 0` (deterministic reflex), `Tier X (gem2/jev)` (multimodal/DOM schema extraction), `Tier Y` (low-TTFT compact HUD intent/search), and `Tier Z` (frontier reasoning with full skill/trait assembly & confidence cascade).
  - **Live BYOS & Supplier Diagnostics (`electron/ai/liveHealthCheck.ts`, `electron/travel/liveSupplierBridge.ts`):** Probes installed local CLIs, accounts, and Duffel v2 / Google Maps keys from `ProviderHubModal.tsx` while strictly keeping `LOD 0–2B` free of live supplier calls.
  - **Sandboxed Scout Workbot (`electron/bot/scoutBotComputer.ts`, `src/services/domDistiller.ts`, `src/services/scoutBotService.ts`):** Isolated `persist:oasis-scout-bot` browser with `<= 900`-token DOM-to-A11y distillation, steady `1,000–5,000 tok/min` token-bucket pacer, URL safety guard, and collapsible `268×172px` PIP Monitor (`ScoutBotPipMonitor.tsx`).
  - **Location-First `3×3` Halo Search & Scoped Option Elimination (`src/services/batchSearchOrchestrator.ts`, `src/hooks/useHorizonPrefetch.ts`, `src/intelligence/eliminationEngine.ts`):** Instant geohash Wave 1 + concurrent multi-vertical Wave 2 (`240–320` items across `3×3` chunks), 70% velocity-vector horizon prefetch, bare dismissal with zero profile drift vs. opt-in reason teaching, and 60fps GPU FLIP transitions.
  - **Multi-Party Spatial Messenger & Omnichannel Sharing (`src/multiplayer/messengerSync.ts`, `src/services/omnichannelShareService.ts`, `electron/share/macosShareBridge.ts`):** Group channels, cohort channels, and strictly partitioned 1:1 DMs across 2–20+ humans + `@oasis`, `@scout`, and `@concierge` bots, plus `oasis://share`, Drag-and-Drop / `Cmd+V`, macOS Tray Quick-Drop, and 4-keyframe video fan-out.
  - **Local-First Analytics Spine (`src/services/analyticsService.ts`, `src/components/AnalyticsInspectorModal.tsx`):** PII-redacted `telemetry_events` ring buffer / SQLite table tracking `Tier 0/X/Y/Z` routing, token savings, Scout audits, and frame pacing.

---

## 120-Second Narrative Showcase Director Mode (`Cmd+Shift+D`)

Press **`Cmd+Shift+D`** (macOS) / **`Ctrl+Shift+D`** (or click **Demo** in the top HUD / `Demo → Launch 2-Minute Narrative Showcase` in the native macOS menu bar) to run the choreographed 6-Act Showcase across Omnichannel Reel & AI-Chat Sharing, `3×3` Halo Search & Scoped Elimination, Scout Workbot + MVC Abound Compare Matrix, Private `@oasis` DM Shuttle Diplomacy, On-Trip Vector Map + Kona Storm Audibles, and Advisor Pro Mission Control + Analytics.
- Press **`Cmd+Shift+H`** (`Clean Chrome`) to hide the Director Bar completely while recording video.
- Any direct human drag, wheel, or `Esc` immediately pauses Director Mode cleanly via `commandBus.ts`.

---

## Core Product Workflows & Demo Flows

### Marriott Vacation Club (Abound) Partner Overlay Demo
1. Open **Loyalty** in the top HUD → switch to **Partner Overlays (`partner:mvc_abound`)**.
2. Choose any of the 7 Abound benefit tiers (`Owner` → `Pinnacle`) to auto-map linked Bonvoy Elite status, Owner Cash Rental Discounts (`25%–50%`), Last-Minute Point Discounts, and Banking Deadlines.
3. Inspect FIFO Club Point buckets (`Holding Account → Expiring Banked → Current Use Year → Borrowed`), toggle **Effective Cost**, and zoom into *Marriott's Maui Ocean Club* (`LOD 3`) to compare **Option A (Pure Club Points)**, **Option B (Sun–Thu Points + Owner Cash Weekend)**, and **Option C (Sun–Thu Villa + Bonvoy Weekend Bridge)** alongside **2BR Lock-Off Bedroom Equity**.

### Multiplayer Spatial Rooms & Shuttle Diplomacy
- Open **Room** in the HUD and toggle **Simulate 2 Co-Planners** (*Sarah* & *Marcus*) to see live `Yjs` cursors, minimap viewport ghosts, off-screen radar pips, `Follow` / `Teleport`, Least-Misery consensus weighting, and anti-jump reflow batching.
- Open **Group Mediator** to whisper anonymous budget/pacing constraints (*"Group Comfort Cap"* without identity leakage), mask `+surprise_element` items, compute **Multi-Origin Arrival Convergence**, and synthesize **Pareto Bridges + Split-and-Rejoin** parallel tracks.

### On-Trip Execution, Offline Vault & Pre-Solved Disruption Audibles
1. Switch to **On-Trip** in the top-left mode bar.
2. Scrub the **NOW Time Scrubber** (`Board`, `Villa`, `Gap`, `Dinner`) to watch real-time urgency expand imminent anchors and surface **Fluid Gap-Filler Mini-Treemaps** inside open `>= 60m` windows.
3. Click **Live Route Map** to morph smoothly into the interactive dark vector route map with co-planner GPS pins and transit ETA pills.
4. Click **Now-Locked** for one-handed mobile sequential anchor stepping, or toggle **Airplane / Offline** to verify cached `LOD 0–2B` SVG QR boarding passes, local-language taxi cards, allergy chef cards, and queued `Yjs` CRDT reconnect sync.
5. Select **⚡ Simulate Disruption…** (e.g., *Flight Delayed +2h 45m* or *Storm on Boat Charter*) to trigger `crisis_triage` salience weights, downstream collision ripples, **2 Pre-Solved Audibles** (comparable side-by-side inside `CompareWorkbenchOverlay`), Tier 3 confirmation blocking on paid fare deltas, and automatic **EU261 / DOT Compensation Claim** staging.

### Travel Advisor Pro & Duty of Care Mission Control
1. Switch to **Advisor Pro** in the top-left mode bar.
2. Toggle **Backstage HUD: ON ↔ Client Frontstage** to verify strict enclave partitioning (`sanitizeForClientFrontstage`): commissions, net rates, agency markups, host splits, GDS booking classes, and internal notes vanish completely in Client Frontstage while white-label branding and consortium perks (*Virtuoso*, *STARS & Luminous*) remain visible.
3. Open **Closing Room & GDS** to manage `CURATED_PREFERRED` properties with **Agency Salience Boost**, jump between **Live Closing Room Presenter Bookmarks**, or paste raw **Sabre / Amadeus / Travelport PNR** lines to decode straight into `TripDock`.
4. Open **Commission Ledger** to track gross/net/markup/host-split accruals, supplier reconciliation status, and export **QuickBooks / Xero / Trams CSV**.
5. Switch to **Mission Control** to monitor 14 active client trips in a 100%-dense Duty-of-Care urgency treemap. Click **Simulate Portfolio Irregular Ops Wave** to spike 3 disrupted client trips simultaneously, then click any critical client tile to open the **LOD 3 Supervised Autopilot Workbench** (Rule 4: zero autonomous client dispatch; explicit Advisor UI sign-off and Tier 3 gate on paid fare deltas).

---

## Skydive / Freefall Voice & MCP Catalog

### `<50ms` Zero-Model Reflex Voice Commands (`src/voice/reflexGrammar.ts`)
`"stop"` · `"zoom in"` · `"zoom out"` · `"pan left/right/up/down"` · `"reset view"` · `"effective cost"` · `"raw price"` · `"open/close trip dock"` · `"spotlight/reflow mode"` · `"compare top two"` · `"compare selected"` · `"exit compare"` · `"grid cap"` · `"planning mode"` · `"on-trip mode"` · `"switch to map"` · `"switch to mosaic"` · `"now locked"` · `"apply audible a"` · `"apply audible b"` · `"advisor mode"` · `"mission control"` · `"client frontstage"` · `"advisor backstage"`.

### Local MCP Server & `window.__OASIS_MCP__` Tools (`electron/mcp/oasisMcpServer.ts`, `src/core/mcpBridge.ts`)
| Category | Tools |
| :--- | :--- |
| **4D Spatial Camera & Search** | `set_axes`, `pan_to_region`, `zoom_to_lod`, `zoom_to_stage`, `search_mosaic`, `get_visible_tiles`, `guide_highlight`, `clear_guide` |
| **Trip DNA, Compare & Salience** | `set_trip_dna`, `pin_to_trip`, `compare_items`, `clear_compare`, `get_salience_policy`, `nudge_salience_weight`, `explain_tile_salience` |
| **Multiplayer & Mediation** | `cast_vote`, `add_card_comment`, `submit_private_constraint`, `mediate_group_split` |
| **Concierge & Autonomy Gates** | `set_agent_execution_mode`, `stage_outbound_comms`, `approve_tier3_gate` |
| **On-Trip & Audibles** | `set_view_mode`, `toggle_vector_map`, `set_now_locked`, `simulate_disruption`, `apply_audible` |
| **Advisor Pro & Mission Control** | `toggle_advisor_backstage`, `decode_gds_pnr`, `get_mission_control_alerts`, `approve_supervised_autopilot` |

---

## Repository Structure

```text
oasis/
├── electron/
│   ├── main.ts, preload.ts          # Context-isolated Electron desktop shell
│   ├── db/sqliteStore.ts            # Canonical node:sqlite (DatabaseSync) WAL store
│   ├── ai/                          # BYOS CLI drivers, 0700 account isolation, AES-256-GCM vault, pooling, skill assembler
│   ├── mcp/oasisMcpServer.ts        # Local JSON-RPC 2.0 MCP server (stdio + loopback HTTP/SSE)
│   ├── multiplayer/wsRelayServer.ts # Loopback/LAN Yjs WebSocket relay
│   └── travel/duffelAdapter.ts      # Duffel v2 Flights & Stays live adapter + Enterprise GDS interface
├── skills/oasis-trip-orchestrator/  # Canonical SKILL.md + modular traits/*.md + partners/*.md overlays
├── src/
│   ├── intelligence/                # Speed 1 salienceCompiler, Speed 2 columnarCatalog (SoA/MMR), widgetKnapsack, attentionGovernor
│   ├── core/                        # treemapLayout, intentParser, commandBus, mcpBridge, tripDna
│   ├── services/                    # bookingGateway, orderOrchestrator, loyaltyEngine, onTripEngine, offlineVault, audibleEngine, advisorPartition, curatedLibrary, gdsPnrDecoder, supervisedAutopilot, groupMediator, outboundCommsService, autonomyGates
│   ├── multiplayer/                 # Yjs roomSync, consensusLayout
│   ├── voice/                       # <50ms reflexGrammar + Web Speech API bridge
│   ├── components/                  # SpatialCanvas, MosaicCard, CompareWorkbenchOverlay, SpatialHud, CommandPill, TripDock, OnTripVectorMap, NowLockedBar, AudibleAlertDrawer, AdvisorWorkspaceDrawer, AdvisorLedgerModal, MissionControlMosaic, ProviderHubModal, LoyaltyWalletModal, GroupMediatorModal, ConciergeCommsDrawer, Tier3ApprovalModal, A11yMirror
│   └── __tests__/                   # 19 Vitest test suites (Phases 1–4D)
└── README.md
```
