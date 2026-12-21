import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Briefcase,
  Building2,
  CheckCircle2,
  Download,
  Lock,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  getArchetypeProfile,
  listAllArchetypes,
} from '../../intelligence/archetypeRegistry';
import { useModelGovernanceStore } from '../../intelligence/modelGovernanceEngine';
import { analyticsService } from '../../services/analyticsService';
import {
  evaluateCoordinatorRoster,
  evaluateVoCohortYield,
  exportSplitFolioCsv,
  summarizeOasisFleetOps,
} from '../../services/archetypeConsoleEngines';
import { useMessengerStore } from '../../multiplayer/messengerSync';
import { useOasisStore } from '../../store/oasisStore';
import { useWorkspaceStore } from '../../store/workspaceStore';

/**
 * Phase 6D Archetype-Unique UX Console Drawer:
 * Adapts cleanly across all 7 standardized User Archetypes:
 * 1. solo_traveler
 * 2. solo_in_group
 * 3. travel_agent
 * 4. travel_coordinator (Logistics Matrix + Per-Diem Compliance + Split-Folio CSV)
 * 5. vo_ts_vc_member (FIFO Point-Bucket & Banking Cliff + Sun-Thu Arbitrage)
 * 6. vo_ts_vc_company_member (Enterprise Yield & 61d Churn Retention Console)
 * 7. oasis_company_member (Platform & AI Fleet Ops DAG/Telemetry Console)
 */
export function ArchetypeConsoleDrawer() {
  const open = useWorkspaceStore((s) => s.archetypeConsoleOpen);
  const setOpen = useWorkspaceStore((s) => s.setArchetypeConsoleOpen);
  const activeArchetype = useWorkspaceStore((s) => s.activeArchetype);
  const setActiveArchetype = useWorkspaceStore((s) => s.setActiveArchetype);

  const traces = useModelGovernanceStore((s) => s.recentTraces);
  const pushNotification = useOasisStore((s) => s.pushNotification);
  const setViewMode = useOasisStore((s) => s.setViewMode);
  const setAdvisorSubView = useOasisStore((s) => s.setAdvisorSubView);
  const setLoyaltyModalOpen = useOasisStore((s) => s.setLoyaltyModalOpen);
  const setProviderHubOpen = useOasisStore((s) => s.setProviderHubOpen);
  const openDmWithBot = useMessengerStore((s) => s.openDmWithBot);

  const [perDiemCap, setPerDiemCap] = useState(325);
  const [stagedOutreachCount, setStagedOutreachCount] = useState(0);

  const allArchetypes = useMemo(() => listAllArchetypes(), []);
  const profile = useMemo(() => getArchetypeProfile(activeArchetype), [activeArchetype]);
  const coordinatorSummary = useMemo(() => evaluateCoordinatorRoster(undefined, perDiemCap), [perDiemCap]);
  const voYield = useMemo(() => evaluateVoCohortYield(), []);
  const fleetOps = useMemo(
    () =>
      summarizeOasisFleetOps({
        analytics: analyticsService.getSummary(),
        traces,
      }),
    [traces],
  );

  if (!open) return null;

  return (
    <div
      data-testid="archetype-console-drawer"
      className="fixed inset-y-4 right-4 z-55 flex w-[min(560px,94vw)] flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#070a12]/96 text-zinc-100 shadow-[0_30px_100px_rgba(0,0,0,0.9)] backdrop-blur-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 items-center justify-center rounded-xl text-black font-bold text-xs"
            style={{ backgroundColor: profile.badgeColor }}
          >
            {profile.shortLabel.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <div className="text-sm font-bold text-white">{profile.hudPolicy.proConsoleLabel}</div>
            <div className="text-[10.5px] text-zinc-400">
              {profile.label} · Enclave: {profile.privacyBoundary}
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close Archetype Console"
          onClick={() => setOpen(false)}
          className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 7 Standardized Archetype Pill Switcher */}
      <div className="flex flex-wrap gap-1 border-b border-white/10 bg-black/30 px-4 py-2">
        {allArchetypes.map((a) => (
          <button
            key={a.id}
            type="button"
            data-testid={`console-archetype-tab-${a.id}`}
            onClick={() => setActiveArchetype(a.id)}
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
              a.id === activeArchetype
                ? 'text-black font-bold'
                : 'bg-white/8 text-zinc-300 hover:bg-white/16 hover:text-white'
            }`}
            style={a.id === activeArchetype ? { backgroundColor: a.badgeColor } : undefined}
          >
            {a.shortLabel}
          </button>
        ))}
      </div>

      {/* Archetype-Unique Body */}
      <div className="oasis-scroll flex-1 overflow-y-auto p-5 space-y-4 text-xs">
        {/* 1. Solo Traveler */}
        {activeArchetype === 'solo_traveler' && (
          <div data-testid="console-view-solo_traveler" className="space-y-3">
            <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-4 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-sky-200">
                <Sparkles className="h-4 w-4" /> Minimalist Solo Focus Active
              </div>
              <p className="text-[11px] text-zinc-300">
                Multiplayer &amp; B2B chrome stays hidden until invited. Express latency-first routing and personal taste-drift controls are active.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div className="text-[10px] text-zinc-400">Default Axes</div>
                <div className="font-semibold text-white mt-0.5">Price × Rating</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div className="text-[10px] text-zinc-400">Model Priority</div>
                <div className="font-semibold text-sky-300 mt-0.5">Latency-First (&lt;600ms)</div>
              </div>
            </div>
          </div>
        )}

        {/* 2. Solo Traveler in a Group */}
        {activeArchetype === 'solo_in_group' && (
          <div data-testid="console-view-solo_in_group" className="space-y-3">
            <div className="rounded-2xl border border-blue-400/30 bg-blue-500/10 p-4 space-y-2.5">
              <div className="flex items-center gap-2 font-semibold text-blue-200">
                <Users className="h-4 w-4" /> Group Consensus &amp; Private Shuttle Diplomacy
              </div>
              <p className="text-[11px] text-zinc-300">
                Keep your own budget and rest needs confidential while syncing flights from JFK, LAX &amp; ORD.
              </p>
              <button
                type="button"
                onClick={() => {
                  openDmWithBot('bot-oasis');
                  setOpen(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 hover:bg-amber-300 px-3 py-1.5 text-[11px] font-bold text-black cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" /> Private 1:1 DM @oasis Whisper
              </button>
            </div>
          </div>
        )}

        {/* 3. Travel Agent */}
        {activeArchetype === 'travel_agent' && (
          <div data-testid="console-view-travel_agent" className="space-y-3">
            <div className="rounded-2xl border border-violet-400/35 bg-violet-500/10 p-4 space-y-2.5">
              <div className="flex items-center gap-2 font-semibold text-violet-200">
                <Briefcase className="h-4 w-4" /> Travel Advisor Pro &amp; Duty-of-Care Suite
              </div>
              <p className="text-[11px] text-zinc-300">
                Strict Backstage ↔ Client Frontstage enclave partitioning, GDS PNR decoding, Commission Ledger, and 14-client Mission Control.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('advisor_pro');
                    setAdvisorSubView('mission_control');
                    setOpen(false);
                  }}
                  className="rounded-full bg-violet-500 hover:bg-violet-400 px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
                >
                  Open 14-Client Mission Control
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('advisor_pro');
                    setAdvisorSubView('closing_room');
                    setOpen(false);
                  }}
                  className="rounded-full bg-white/10 hover:bg-white/20 px-3 py-1 text-[11px] font-medium text-zinc-100 cursor-pointer"
                >
                  Closing Room &amp; GDS
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 4. Travel Coordinator — Dedicated Logistics Matrix */}
        {activeArchetype === 'travel_coordinator' && (
          <div data-testid="console-view-travel_coordinator" className="space-y-3.5">
            <div className="flex items-center justify-between rounded-2xl border border-teal-400/35 bg-teal-500/10 p-3.5">
              <div>
                <div className="font-semibold text-teal-200">
                  Corporate &amp; Event Logistics Matrix ({coordinatorSummary.totalAttendees} Travelers)
                </div>
                <div className="text-[10.5px] text-zinc-300">
                  Per-Diem Cap: ${perDiemCap}/nt · Clean Split-Folio (zero agency commission clutter)
                </div>
              </div>
              <button
                type="button"
                data-testid="coordinator-export-csv-btn"
                onClick={() => {
                  const csv = exportSplitFolioCsv(undefined, perDiemCap);
                  pushNotification({
                    title: 'Split-Folio CSV Ready',
                    body: `Exported ${csv.split('\n').length - 1} attendees (compliant: ${coordinatorSummary.compliantCount}/${coordinatorSummary.totalAttendees}).`,
                    channel: 'system',
                  });
                }}
                className="inline-flex items-center gap-1 rounded-full bg-teal-400 hover:bg-teal-300 px-3 py-1 text-[10.5px] font-bold text-black cursor-pointer"
              >
                <Download className="h-3 w-3" /> Split-Folio CSV
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                <div className="text-[10px] text-zinc-400">In Policy</div>
                <div className="text-base font-bold font-mono-tabular text-emerald-300">
                  {coordinatorSummary.compliantCount}/{coordinatorSummary.totalAttendees}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                <div className="text-[10px] text-zinc-400">Over Cap</div>
                <div className="text-base font-bold font-mono-tabular text-amber-300">
                  {coordinatorSummary.exceptionCount}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                <div className="text-[10px] text-zinc-400">Avg Nightly</div>
                <div className="text-base font-bold font-mono-tabular text-white">
                  ${coordinatorSummary.avgNightlyRateUsd}
                </div>
              </div>
            </div>

            <label className="block space-y-1 text-[10.5px] text-zinc-400">
              <span>Adjust Corporate Per-Diem Cap (${perDiemCap}/nt)</span>
              <input
                type="range"
                min={250}
                max={450}
                step={5}
                value={perDiemCap}
                onChange={(e) => setPerDiemCap(Number(e.target.value))}
                className="w-full accent-teal-400"
              />
            </label>

            <div className="space-y-1.5">
              <div className="text-[10.5px] font-semibold text-zinc-300">
                Synchronized Airport Shuttle Waves
              </div>
              {coordinatorSummary.arrivalWaves.map((w) => (
                <div
                  key={w.waveName}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2"
                >
                  <div>
                    <div className="font-semibold text-white">{w.waveName}</div>
                    <div className="text-[10px] text-zinc-400">
                      {w.windowLabel} · Origins: {w.airports.join(', ')}
                    </div>
                  </div>
                  <span className="rounded-full bg-teal-400/20 px-2 py-0.5 font-mono-tabular text-[10px] text-teal-200">
                    {w.attendeeCount} pax
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. VO, TS, VC Member */}
        {activeArchetype === 'vo_ts_vc_member' && (
          <div data-testid="console-view-vo_ts_vc_member" className="space-y-3">
            <div className="rounded-2xl border border-amber-400/35 bg-amber-400/10 p-4 space-y-2.5">
              <div className="flex items-center gap-2 font-semibold text-amber-200">
                <Award className="h-4 w-4" /> FIFO Point-Bucket &amp; Sun–Thu Split-Stay Arbitrage
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                <div className="rounded-lg bg-black/45 p-2">
                  <div className="text-zinc-400">Holding (Burn 1st)</div>
                  <div className="font-mono-tabular font-bold text-rose-300">1,100 pts</div>
                </div>
                <div className="rounded-lg bg-black/45 p-2">
                  <div className="text-zinc-400">Banked Expiring</div>
                  <div className="font-mono-tabular font-bold text-amber-300">2,400 pts</div>
                </div>
                <div className="rounded-lg bg-black/45 p-2">
                  <div className="text-zinc-400">Current Use Yr</div>
                  <div className="font-mono-tabular font-bold text-emerald-300">7,500 pts</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLoyaltyModalOpen(true);
                  setOpen(false);
                }}
                className="rounded-full bg-amber-400 hover:bg-amber-300 px-3 py-1 text-[11px] font-bold text-black cursor-pointer"
              >
                Open Full Abound &amp; Bonvoy Wallet
              </button>
            </div>
          </div>
        )}

        {/* 6. VO, TS, VC Company Member — Enterprise Yield & Retention Console */}
        {activeArchetype === 'vo_ts_vc_company_member' && (
          <div data-testid="console-view-vo_ts_vc_company_member" className="space-y-3.5">
            <div className="rounded-2xl border border-orange-400/35 bg-orange-500/10 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-orange-200">
                  <Building2 className="h-4 w-4" /> Vacation Ownership Enterprise Yield &amp; Retention
                </span>
                <span className="rounded-full bg-orange-400/20 px-2 py-0.5 font-mono-tabular text-[10px] text-orange-200">
                  {voYield.avgThreeRingUtilizationPct}% 3-Ring Util
                </span>
              </div>
              <p className="text-[10.5px] text-zinc-300">
                Monitoring {voYield.totalMembersMonitored.toLocaleString()} owners ·{' '}
                {voYield.totalExpiringPointsAtRisk.toLocaleString()} pts approaching Banking/Holding cliffs ·{' '}
                {voYield.total61DayChurnFillOpportunities} 61-day cancellation-churn matches.
              </p>
            </div>

            <div className="space-y-1.5">
              {voYield.cohorts.map((c) => (
                <div
                  key={c.cohortId}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-black/45 px-3 py-2"
                >
                  <div>
                    <div className="font-semibold text-white">
                      {c.tierName.replace('_', ' ')} ({c.memberCount} owners)
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {c.expiringHoldingPoints.toLocaleString()} pts · Cliff in {c.daysToBankingCliff}d ·{' '}
                      {c.churnWaitlistMatches} 61d churn matches
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setStagedOutreachCount((n) => n + 1);
                      pushNotification({
                        title: `Staged White-Glove Outreach (${c.tierName})`,
                        body: `Queued Tier 2 concierge outreach for ${c.churnWaitlistMatches} waitlisted owners.`,
                        channel: 'system',
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-orange-400/20 hover:bg-orange-400 hover:text-black px-2.5 py-1 text-[10px] font-semibold text-orange-200 cursor-pointer"
                  >
                    <Send className="h-2.5 w-2.5" /> Stage Outreach
                  </button>
                </div>
              ))}
            </div>
            {stagedOutreachCount > 0 && (
              <div className="text-[10.5px] text-emerald-300">
                <CheckCircle2 className="inline h-3.5 w-3.5 mr-1" />
                {stagedOutreachCount} white-glove owner outreach batch(es) staged cleanly for Tier 2 review.
              </div>
            )}
          </div>
        )}

        {/* 7. Oasis Company Member — Platform & AI Fleet Ops Console */}
        {activeArchetype === 'oasis_company_member' && (
          <div data-testid="console-view-oasis_company_member" className="space-y-3.5">
            <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-200">
                  <Activity className="h-4 w-4" /> Oasis Platform &amp; AI Fleet Ops Console
                </span>
                <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 font-mono-tabular text-[10px] text-emerald-200">
                  {fleetOps.fpsP50} fps · {fleetOps.tokenSavingsRatioPct}% Tok Saved
                </span>
              </div>
              <p className="text-[10.5px] text-zinc-300">
                Live Tier 0/X/Y/Z delegation DAG telemetry, P50/P95 search latency ({fleetOps.searchP50Ms}ms / {fleetOps.searchP95Ms}ms), and Partner Cartridge schema validation.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/10 bg-black/45 p-2.5">
                <div className="text-[10px] text-zinc-400">DAG Traces Captured</div>
                <div className="text-base font-bold font-mono-tabular text-white">
                  {fleetOps.dagTracesCaptured} ({fleetOps.fallbackRecoveries} fallbacks)
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/45 p-2.5">
                <div className="text-[10px] text-zinc-400">Partner Cartridge Schema</div>
                <div className="flex items-center gap-1 text-xs font-bold text-emerald-300 mt-0.5">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {fleetOps.cartridgeValidation.overlayId} ({fleetOps.cartridgeValidation.checksPassed}/
                  {fleetOps.cartridgeValidation.totalChecks})
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setProviderHubOpen(true);
                setOpen(false);
              }}
              className="w-full rounded-full bg-emerald-400 hover:bg-emerald-300 py-1.5 text-[11px] font-bold text-black cursor-pointer"
            >
              Inspect 4-Stage Governance Traces in Provider Hub
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
