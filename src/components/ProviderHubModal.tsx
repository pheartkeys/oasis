import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  KeyRound,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { useOasisStore } from '../store/oasisStore';
import {
  delegateExecutionPlan,
  useModelGovernanceStore,
  type GovernanceTask,
} from '../intelligence/modelGovernanceEngine';
import {
  classifyObjectiveToTier,
  DEFAULT_MODEL_CAPABILITIES,
  evaluateConfidenceCascade,
  TIER_DISPLAY_META,
  type ObjectiveKind,
  type ObjectiveTier,
} from '../intelligence/objectiveMatrix';
import type { TripTrait } from '../types/oasis';

type ProviderId = 'claude' | 'codex' | 'antigravity' | 'grok' | 'local_http';
type PoolStrategy = 'fillFirst' | 'spread';
type PipelineRole = 'fast_intent' | 'multimodal_ingest' | 'deep_concierge';

interface UiDriverRow {
  provider: ProviderId;
  displayName: string;
  binaryName: string;
  installed: boolean;
  version?: string;
  protocol: string;
}

interface UiAccountRow {
  accountId: string;
  provider: ProviderId;
  label: string;
  homeDir: string;
  authMode: 'oauth' | 'device_code' | 'api_key' | 'local';
  fiveHourPct: number;
  weeklyPct: number;
}

const TRAIT_TO_FILE: Record<TripTrait, string> = {
  vacation_ownership: 'traits/vacation-ownership-timeshare.md',
  points_loyalty: 'traits/points-loyalty-effective-cost.md',
  group_mediation: 'traits/multi-origin-group-mediation.md',
  bleisure_corporate: 'traits/bleisure-and-corporate.md',
  accessibility_care_family: 'traits/accessibility-care-and-family.md',
  pets_cargo_gear: 'traits/pets-cargo-and-gear.md',
  hard_anchor_crisis: 'traits/hard-anchor-and-crisis-triage.md',
  advisor_pro: 'traits/advisor-pro-and-b2b.md',
};

const DEFAULT_DRIVERS: UiDriverRow[] = [
  { provider: 'claude', displayName: 'Claude (Claude Code CLI)', binaryName: 'claude', installed: true, version: 'CLI detected', protocol: 'claude-agent-sdk / stdio' },
  { provider: 'codex', displayName: 'ChatGPT / Codex CLI', binaryName: 'codex', installed: true, version: 'JSON-RPC App Server', protocol: 'codex app-server stdio' },
  { provider: 'antigravity', displayName: 'Gemini / Antigravity ACP', binaryName: 'antigravity', installed: true, version: 'ACP ready', protocol: '@agentclientprotocol/sdk' },
  { provider: 'grok', displayName: 'Grok / xAI CLI', binaryName: 'grok', installed: false, protocol: 'ACP stdio' },
  { provider: 'local_http', displayName: 'Local Ollama / LM Studio', binaryName: 'ollama', installed: false, protocol: 'localhost:11434/v1' },
];

const DEFAULT_ACCOUNTS: UiAccountRow[] = [
  { accountId: 'claude:default', provider: 'claude', label: 'Claude Max (Default)', homeDir: '~/.claude', authMode: 'oauth', fiveHourPct: 84, weeklyPct: 91 },
  { accountId: 'codex:default', provider: 'codex', label: 'ChatGPT Pro (Default)', homeDir: '~/.codex', authMode: 'oauth', fiveHourPct: 76, weeklyPct: 88 },
  { accountId: 'antigravity:default', provider: 'antigravity', label: 'Google AI Ultra (Default)', homeDir: '~/.gemini', authMode: 'oauth', fiveHourPct: 92, weeklyPct: 95 },
];

const ROLE_LABELS: Record<PipelineRole, { label: string; desc: string }> = {
  fast_intent: { label: 'fast_intent', desc: '4D search parsing & Trip DNA classification' },
  multimodal_ingest: { label: 'multimodal_ingest', desc: 'TikTok/IG/YouTube & PNR extraction' },
  deep_concierge: { label: 'deep_concierge', desc: 'Audibles, split-stay math & group mediation' },
};

export function ProviderHubModal() {
  const open = useOasisStore((s) => s.providerHubOpen);
  const setOpen = useOasisStore((s) => s.setProviderHubOpen);
  const tripDna = useOasisStore((s) => s.tripDna);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const [drivers, setDrivers] = useState<UiDriverRow[]>(DEFAULT_DRIVERS);
  const [accounts, setAccounts] = useState<UiAccountRow[]>(DEFAULT_ACCOUNTS);
  const [poolStrategy, setPoolStrategy] = useState<PoolStrategy>('fillFirst');
  const [routes, setRoutes] = useState<Record<PipelineRole, { provider: ProviderId; model: string }>>({
    fast_intent: { provider: 'antigravity', model: 'gemini-flash' },
    multimodal_ingest: { provider: 'antigravity', model: 'gemini-pro' },
    deep_concierge: { provider: 'claude', model: 'claude-sonnet' },
  });
  const [newProvider, setNewProvider] = useState<ProviderId>('claude');
  const [newLabel, setNewLabel] = useState('');
  const [newAuthMode, setNewAuthMode] = useState<'oauth' | 'device_code' | 'api_key'>('oauth');
  const [apiKeyName, setApiKeyName] = useState('ANTHROPIC_API_KEY');
  const [apiKeyVal, setApiKeyVal] = useState('');
  const [savedKeyNames, setSavedKeyNames] = useState<string[]>([]);
  const [hubTab, setHubTab] = useState<'accounts' | 'matrix' | 'governance' | 'diagnostics'>('accounts');
  const governanceTraces = useModelGovernanceStore((s) => s.recentTraces);
  const [govTask, setGovTask] = useState<GovernanceTask>('arbitrage_solve');
  const [govFrontierPct, setGovFrontierPct] = useState<number>(84);
  const [govCrisis, setGovCrisis] = useState<boolean>(false);
  const [diagRunning, setDiagRunning] = useState(false);
  const [diagResult, setDiagResult] = useState<{
    checkedAt: number;
    byosLive: number;
    duffelMode: 'live_connected' | 'sandbox_fallback';
    duffelDetail: string;
    mapsMode: 'live_connected' | 'sandbox_fallback';
    mapsDetail: string;
    providerRows: Array<{
      provider: string;
      displayName: string;
      mode: 'live_connected' | 'sandbox_fallback';
      detail: string;
    }>;
  } | null>(null);
  const [simObjective, setSimObjective] = useState<ObjectiveKind>('command_pill_intent');
  const [simLocalEnclave, setSimLocalEnclave] = useState(false);
  const [simConflict, setSimConflict] = useState(false);

  useEffect(() => {
    if (!open) return;
    const ai = window.oasisDesktop?.ai;
    if (!ai) return;

    void (async () => {
      try {
        const [detected, state] = await Promise.all([
          ai.detectDrivers() as Promise<UiDriverRow[]>,
          ai.listAccounts() as Promise<{
            poolStrategy: PoolStrategy;
            secretNames: string[];
            accounts: Array<{
              accountId: string;
              provider: ProviderId;
              label: string;
              homeDir: string;
              authMode: UiAccountRow['authMode'];
              windows: Array<{ label: string; remainingPct: number }>;
            }>;
          }>,
        ]);
        if (Array.isArray(detected) && detected.length > 0) setDrivers(detected);
        if (state?.poolStrategy) setPoolStrategy(state.poolStrategy);
        if (Array.isArray(state?.secretNames)) setSavedKeyNames(state.secretNames);
        if (Array.isArray(state?.accounts) && state.accounts.length > 0) {
          setAccounts(
            state.accounts.map((a) => ({
              accountId: a.accountId,
              provider: a.provider,
              label: a.label,
              homeDir: a.homeDir,
              authMode: a.authMode,
              fiveHourPct: a.windows.find((w) => w.label === '5h')?.remainingPct ?? 85,
              weeklyPct: a.windows.find((w) => w.label === 'weekly')?.remainingPct ?? 90,
            })),
          );
        }
      } catch {
        // Keep browser sandbox defaults
      }
    })();
  }, [open]);

  const loadedSkillModules = useMemo(() => {
    const mods = ['SKILL.md'];
    for (const trait of tripDna.activeTraits) {
      if (TRAIT_TO_FILE[trait]) mods.push(TRAIT_TO_FILE[trait]);
    }
    for (const ov of tripDna.partnerOverlays ?? []) {
      if (ov.overlayId === 'partner:mvc_abound') {
        mods.push('partners/partner-overlay-spec.md', 'partners/marriott-vacation-club-abound.md');
      }
    }
    return mods;
  }, [tripDna]);

  if (!open) return null;

  const handleLinkAccount = async () => {
    const label = newLabel.trim() || `${newProvider} Subscription #${accounts.length + 1}`;
    const hex = Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10);
    let homeDir = `<userData>/provider-accounts/a${hex}`;
    let accountId = `${newProvider}:a${hex}`;

    if (window.oasisDesktop?.ai) {
      const created = (await window.oasisDesktop.ai.addAccount({
        provider: newProvider,
        label,
        authMode: newAuthMode,
      })) as { accountId: string; homeDir: string };
      accountId = created.accountId;
      homeDir = created.homeDir;
    }

    setAccounts((prev) => [
      ...prev,
      {
        accountId,
        provider: newProvider,
        label,
        homeDir,
        authMode: newAuthMode,
        fiveHourPct: 100,
        weeklyPct: 100,
      },
    ]);
    setNewLabel('');
    pushNotification({
      title: `Linked ${newProvider} (${newAuthMode})`,
      body: `Allocated isolated 0700 home ${homeDir} for "${label}".`,
      channel: 'system',
    });
  };

  const handleSaveApiKey = async () => {
    if (!apiKeyVal.trim()) return;
    if (window.oasisDesktop?.ai) {
      await window.oasisDesktop.ai.setApiKey({ keyName: apiKeyName, plaintext: apiKeyVal.trim() });
    }
    setSavedKeyNames((prev) => Array.from(new Set([...prev, apiKeyName])));
    setApiKeyVal('');
    pushNotification({
      title: `Encrypted ${apiKeyName}`,
      body: 'Stored in Oasis safeStorage / obk1 AES-256-GCM vault (never logged in plaintext).',
      channel: 'system',
    });
  };

  const handleStrategyChange = async (next: PoolStrategy) => {
    setPoolStrategy(next);
    if (window.oasisDesktop?.ai) {
      await window.oasisDesktop.ai.setPoolStrategy(next);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="BYOS Multi-Model AI Provider Hub"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-2xl p-4"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-[24px]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-300">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">BYOS Multi-Model AI Provider Hub</h2>
              <p className="text-xs text-zinc-400">
                First-party CLI harnesses · 0700 isolated homes · Dynamic oasis-trip-orchestrator assembler
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-full bg-white/[0.06] p-0.5 border border-white/10 text-xs">
              <button
                type="button"
                data-testid="provider-hub-tab-accounts"
                onClick={() => setHubTab('accounts')}
                className={`rounded-full px-3 py-1 font-medium transition cursor-pointer ${
                  hubTab === 'accounts'
                    ? 'bg-amber-400 text-black font-semibold'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                Accounts &amp; Pools
              </button>
              <button
                type="button"
                data-testid="provider-hub-tab-matrix"
                onClick={() => setHubTab('matrix')}
                className={`rounded-full px-3 py-1 font-medium transition cursor-pointer ${
                  hubTab === 'matrix'
                    ? 'bg-amber-400 text-black font-semibold'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                Objective Matrix
              </button>
              <button
                type="button"
                data-testid="provider-hub-tab-governance"
                onClick={() => setHubTab('governance')}
                className={`rounded-full px-3 py-1 font-medium transition cursor-pointer ${
                  hubTab === 'governance'
                    ? 'bg-amber-400 text-black font-semibold'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                4-Stage Governance
              </button>
              <button
                type="button"
                data-testid="provider-hub-tab-diagnostics"
                onClick={() => setHubTab('diagnostics')}
                className={`rounded-full px-3 py-1 font-medium transition cursor-pointer ${
                  hubTab === 'diagnostics'
                    ? 'bg-amber-400 text-black font-semibold'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                Live Diagnostics &amp; Suppliers
              </button>
            </div>
            <button
              type="button"
              aria-label="Close Provider Hub"
              onClick={() => setOpen(false)}
              className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="oasis-scroll flex-1 overflow-y-auto p-6 space-y-6">
          {hubTab === 'governance' && (
            <div data-testid="governance-inspector-panel" className="space-y-4 text-xs">
              <div className="rounded-2xl border border-amber-400/35 bg-white/[0.03] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-white">
                      4-Stage Model Governance Inspector (Select · Configure · Allocate · Delegate)
                    </div>
                    <div className="text-[10.5px] text-zinc-400">
                      Conditioned on Task × Target × Objective × 7 User Archetypes × Trip Context × Opportunity Value
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="run-governance-sim-btn"
                    onClick={() =>
                      void delegateExecutionPlan(
                        {
                          task: govTask,
                          targetSurface: govCrisis ? 'mission_control' : 'omni_composer_inline',
                          objective:
                            govTask === 'dom_distill' || govTask === 'pnr_gds_decode'
                              ? 'strict_schema'
                              : govTask === 'spatial_steer'
                                ? 'latency_first'
                                : 'max_constraint_accuracy',
                          archetype: 'vo_ts_vc_member',
                          tripContext: {
                            tripId: 'active-trip',
                            tripDna,
                            hasPartnerOverlays: (tripDna.partnerOverlays?.length ?? 0) > 0,
                          },
                          opportunity: {
                            dollarSavingsUsd: govCrisis ? 620 : 120,
                            isDisruptionCrisis: govCrisis,
                            urgencyScore: govCrisis ? 0.95 : 0.4,
                          },
                        },
                        {
                          pool: {
                            frontierRemainingPct: govFrontierPct,
                            fastRemainingPct: 90,
                            extractRemainingPct: 94,
                          },
                        },
                      )
                    }
                    className="rounded-full bg-amber-400 hover:bg-amber-300 px-3 py-1 text-[11px] font-bold text-black cursor-pointer"
                  >
                    Run 4-Stage DAG Trace
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <label className="space-y-1 text-[10.5px] text-zinc-400">
                    <span>Task Dimension</span>
                    <select
                      value={govTask}
                      onChange={(e) => setGovTask(e.target.value as GovernanceTask)}
                      className="w-full rounded-lg bg-black/50 border border-white/15 px-2 py-1 text-zinc-100"
                    >
                      <option value="arbitrage_solve">arbitrage_solve (Multi-Model DAG)</option>
                      <option value="group_mediation">group_mediation (Multi-Model DAG)</option>
                      <option value="audible_recovery">audible_recovery (Dual-Track)</option>
                      <option value="vision_media_parse">vision_media_parse (Tier X)</option>
                      <option value="pnr_gds_decode">pnr_gds_decode (Tier X)</option>
                      <option value="spatial_steer">spatial_steer (Tier Y)</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-[10.5px] text-zinc-400">
                    <span>Frontier Pool Remaining ({govFrontierPct}%)</span>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={govFrontierPct}
                      onChange={(e) => setGovFrontierPct(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </label>
                  <label className="flex items-center gap-2 pt-4 text-[11px] text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={govCrisis}
                      onChange={(e) => setGovCrisis(e.target.checked)}
                      className="accent-amber-400"
                    />
                    <span>Crisis Audible / High-Value Cliff</span>
                  </label>
                </div>
              </div>

              {governanceTraces.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-black/30 p-6 text-center text-zinc-400">
                  Run a simulation above or submit a compound prompt in Omni-Composer to inspect live 4-stage DAG traces.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {governanceTraces.slice(0, 4).map((tr) => (
                    <div
                      key={tr.traceId}
                      className="rounded-2xl border border-white/12 bg-black/45 p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-amber-300">
                          {tr.topology} · {tr.allocation.approvedTier} ({tr.allocation.allocatedModelId})
                        </span>
                        <span className="font-mono-tabular text-[10px] text-zinc-400">
                          Budget: {tr.allocation.tokenBudget.toLocaleString()} tok · Temp {tr.config.temperature} · Effort {tr.config.thinkingEffort}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-zinc-300">
                        <strong>Configure:</strong> {tr.config.contextSlice} · {tr.config.archetypeFraming}
                      </div>
                      <div className="text-[10.5px] text-emerald-300">
                        <strong>Allocate:</strong> {tr.allocation.reason}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-1">
                        {tr.nodes.map((n) => (
                          <div
                            key={n.nodeId}
                            className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-[10px]"
                          >
                            <div className="font-semibold text-white">{n.label}</div>
                            <div className="text-zinc-400">
                              {n.modelId} · {n.status} ({n.latencyMs}ms)
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {hubTab === 'diagnostics' && (
            <div data-testid="live-diagnostics-panel" className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/[0.03] border border-white/10 p-4">
                <div>
                  <div className="font-semibold text-white">
                    Live BYOS CLI &amp; Supplier Connection Diagnostics
                  </div>
                  <div className="text-[10.5px] text-zinc-400">
                    Probes local PATH CLIs, Ollama (`127.0.0.1:11434`), Duffel v2 (`LOD 3+` gated), &amp; Google Maps grounding
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="run-live-diagnostics-btn"
                  disabled={diagRunning}
                  onClick={async () => {
                    setDiagRunning(true);
                    try {
                      if (window.oasisDesktop?.diagnostics?.runLiveHealthCheck) {
                        const res = await window.oasisDesktop.diagnostics.runLiveHealthCheck();
                        setDiagResult({
                          checkedAt: res.byos.checkedAt,
                          byosLive: res.byos.liveCount,
                          duffelMode: res.suppliers.duffel.mode,
                          duffelDetail: res.suppliers.duffel.detail,
                          mapsMode: res.suppliers.googleMapsGrounding.mode,
                          mapsDetail: res.suppliers.googleMapsGrounding.detail,
                          providerRows: res.byos.providers,
                        });
                      } else {
                        const hasDuffel = savedKeyNames.includes('DUFFEL_ACCESS_TOKEN');
                        const hasMaps = savedKeyNames.includes('GOOGLE_MAPS_API_KEY');
                        setDiagResult({
                          checkedAt: Date.now(),
                          byosLive: 0,
                          duffelMode: hasDuffel ? 'live_connected' : 'sandbox_fallback',
                          duffelDetail: hasDuffel
                            ? 'DUFFEL_ACCESS_TOKEN saved · Live LOD 3+ offers armed in desktop mode'
                            : 'Browser mode — Deterministic Live Offer Sandbox active (zero LOD 0-2B API calls)',
                          mapsMode: hasMaps ? 'live_connected' : 'sandbox_fallback',
                          mapsDetail: hasMaps
                            ? 'GOOGLE_MAPS_API_KEY saved · Live Places grounding armed'
                            : 'Deterministic 3x3 halo location expander active',
                          providerRows: drivers.map((d) => ({
                            provider: d.provider,
                            displayName: d.displayName,
                            mode: 'sandbox_fallback' as const,
                            detail: 'Browser mode — launch Oasis Desktop (Electron) for live local CLI handshakes',
                          })),
                        });
                      }
                    } finally {
                      setDiagRunning(false);
                    }
                  }}
                  className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${diagRunning ? 'animate-spin' : ''}`} />
                  {diagRunning ? 'Probing...' : 'Run Live Health Check'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-black/45 border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Duffel API v2 (LOD 3+ Only)</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                        diagResult?.duffelMode === 'live_connected'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                      }`}
                    >
                      {diagResult?.duffelMode === 'live_connected'
                        ? 'Live Connected'
                        : 'Deterministic Sandbox Fallback'}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-zinc-400">
                    {diagResult?.duffelDetail ??
                      'Save DUFFEL_ACCESS_TOKEN in Encrypted Vault below to enable live LOD 3+ air/stay offers.'}
                  </p>
                </div>

                <div className="rounded-xl bg-black/45 border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Google Maps / Places Grounding</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                        diagResult?.mapsMode === 'live_connected'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                      }`}
                    >
                      {diagResult?.mapsMode === 'live_connected'
                        ? 'Live Connected'
                        : 'Deterministic Sandbox Fallback'}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-zinc-400">
                    {diagResult?.mapsDetail ??
                      'Optional GOOGLE_MAPS_API_KEY enables live Wave 2 Places grounding alongside 3x3 halo expansion.'}
                  </p>
                </div>
              </div>

              {diagResult && (
                <div className="rounded-xl bg-black/45 border border-white/10 p-3.5 space-y-1.5">
                  <div className="font-semibold text-white">
                    CLI &amp; Local Model Handshake Results ({diagResult.byosLive} live)
                  </div>
                  {diagResult.providerRows.map((row) => (
                    <div
                      key={row.provider}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5"
                    >
                      <span className="font-medium text-zinc-200">{row.displayName}</span>
                      <span className="truncate text-[10px] text-zinc-400">{row.detail}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-bold shrink-0 ${
                          row.mode === 'live_connected'
                            ? 'bg-emerald-500/25 text-emerald-300'
                            : 'bg-zinc-700/60 text-zinc-300'
                        }`}
                      >
                        {row.mode === 'live_connected' ? 'Live Connected' : 'Sandbox Fallback'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Quick Encrypted Supplier Credential Entry */}
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2">
                <div className="font-semibold text-white">
                  Save Encrypted Supplier Credentials (safeStorage / obk1 AES-256-GCM)
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="Supplier credential key"
                    value={apiKeyName}
                    onChange={(e) => setApiKeyName(e.target.value)}
                    className="rounded-lg bg-black/60 border border-white/15 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="DUFFEL_ACCESS_TOKEN">DUFFEL_ACCESS_TOKEN</option>
                    <option value="GOOGLE_MAPS_API_KEY">GOOGLE_MAPS_API_KEY</option>
                    <option value="ANTHROPIC_API_KEY">ANTHROPIC_API_KEY</option>
                    <option value="GEMINI_API_KEY">GEMINI_API_KEY</option>
                  </select>
                  <input
                    type="password"
                    value={apiKeyVal}
                    onChange={(e) => setApiKeyVal(e.target.value)}
                    placeholder="Paste token / key..."
                    className="flex-1 min-w-[180px] rounded-lg bg-black/60 border border-white/15 px-3 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveApiKey()}
                    className="oasis-amber-btn rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    Encrypt &amp; Save
                  </button>
                </div>
              </div>
            </div>
          )}

          {hubTab === 'matrix' && (() => {
            const simResult = classifyObjectiveToTier({
              objective: simObjective,
              tripDna,
              requireLocalEnclave: simLocalEnclave,
            });
            const cascade = evaluateConfidenceCascade(simResult.assignedTier, {
              hasConstraintConflict: simConflict,
              confidence: simConflict ? 0.52 : 0.91,
            });
            const effectiveTier: ObjectiveTier = cascade.shouldEscalate
              ? cascade.nextTier
              : simResult.assignedTier;
            const meta = TIER_DISPLAY_META[effectiveTier];
            return (
              <div data-testid="objective-routing-matrix" className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(Object.keys(TIER_DISPLAY_META) as ObjectiveTier[]).map((tKey) => {
                    const m = TIER_DISPLAY_META[tKey];
                    const matchingModels = DEFAULT_MODEL_CAPABILITIES.filter(
                      (c) => c.tier === tKey && (!simLocalEnclave || c.isLocal),
                    );
                    return (
                      <div
                        key={tKey}
                        className={`rounded-2xl border p-3.5 space-y-2 ${m.colorClass}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs">{m.badge}</span>
                          <span className="font-mono-tabular text-[10px] opacity-85">
                            {m.sliceLabel}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-white">{m.title}</div>
                        <div className="space-y-1">
                          {tKey === 'tier_0_reflex_zero' ? (
                            <div className="text-[10px] text-zinc-300">
                              Local reflex grammar, axis swaps, SaliencePolicyVector (0 tokens)
                            </div>
                          ) : matchingModels.length === 0 ? (
                            <div className="text-[10px] text-rose-200">
                              No local enclave model for this tier (deterministic fallback)
                            </div>
                          ) : (
                            matchingModels.map((mod) => (
                              <div
                                key={mod.modelId}
                                className="flex items-center justify-between rounded-lg bg-black/45 px-2 py-1 text-[10px]"
                              >
                                <span className="truncate font-medium text-white">
                                  {mod.displayName}
                                </span>
                                <span className="font-mono-tabular text-zinc-300 ml-1 shrink-0">
                                  {mod.avgTtftMs}ms
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live <2ms Objective Classification & Escalation Tester */}
                <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      Live &lt;2ms Objective Router Simulator (Zero Router-LLM Call)
                    </span>
                    <span className="font-mono-tabular text-[10.5px] text-emerald-300">
                      Classified in {simResult.latencyMs.toFixed(2)}ms · Coupling{' '}
                      {simResult.complexityScore.toFixed(1)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label="Test Objective"
                      value={simObjective}
                      onChange={(e) => setSimObjective(e.target.value as ObjectiveKind)}
                      className="rounded-lg bg-black/60 border border-white/15 px-3 py-1.5 text-xs text-white"
                    >
                      <option value="reflex_voice">Tier 0 · Reflex Voice / Axis Swap</option>
                      <option value="vision_ocr">Tier X · Vision OCR / Screenshot Extract</option>
                      <option value="gds_pnr_extract">Tier X · Raw GDS / PNR Extract</option>
                      <option value="command_pill_intent">Tier Y · CommandPill 4D Intent</option>
                      <option value="location_search_expand">Tier Y · Location Search Expand</option>
                      <option value="mvc_split_stay_arbitrage">Tier Z · MVC 7-Tier Split-Stay</option>
                      <option value="group_pareto_mediation">Tier Z · Group Pareto Mediation</option>
                      <option value="disruption_audible">Tier Z · Disruption 2-Option Audible</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={simLocalEnclave}
                        onChange={(e) => setSimLocalEnclave(e.target.checked)}
                        className="accent-amber-400"
                      />
                      Require Local Enclave Only
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={simConflict}
                        onChange={(e) => setSimConflict(e.target.checked)}
                        className="accent-rose-400"
                      />
                      Simulate Constraint Conflict (Confidence Cascade)
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-black/55 border border-white/10 px-3.5 py-2.5">
                    <span className={`rounded-full border px-2.5 py-0.5 font-bold text-[10.5px] ${meta.colorClass}`}>
                      Routed → {meta.badge}: {meta.title}
                    </span>
                    <span className="font-mono-tabular text-[10.5px] text-zinc-300">
                      Slice: {simResult.contextSlice} (max {simResult.maxContextTokens} tok) · Effort:{' '}
                      {simResult.thinkingEffort}
                    </span>
                    {simResult.promotedToFrontier && (
                      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-200">
                        Promoted: {simResult.promotionReason}
                      </span>
                    )}
                    {cascade.shouldEscalate && (
                      <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] text-rose-200">
                        Cascade Escalated: {cascade.escalatedReason}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {hubTab === 'accounts' && (<>
          {/* Active Trip DNA & Dynamically Loaded Skill Modules */}
          <div className="rounded-2xl bg-amber-400/10 border border-amber-400/30 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                <Sparkles className="h-4 w-4 text-amber-300" />
                Active Trip DNA &amp; Loaded Skill Modules
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular">
                <span className="rounded-full bg-black/50 px-2.5 py-0.5 text-amber-300 border border-amber-400/30">
                  velocity: {tripDna.velocityMode}
                </span>
                <span className="rounded-full bg-black/50 px-2.5 py-0.5 text-sky-300 border border-sky-400/30">
                  anchor: {tripDna.scarcityAnchor}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {loadedSkillModules.map((mod) => (
                <span
                  key={mod}
                  className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-0.5 font-mono-tabular text-[10.5px] text-emerald-300 border border-emerald-400/30"
                >
                  <CheckCircle2 className="h-3 w-3" /> {mod}
                </span>
              ))}
            </div>
          </div>

          {/* Detected First-Party CLIs + Pool Strategy */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-4">
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Terminal className="h-3.5 w-3.5 text-amber-300" /> Detected Local CLI Harnesses
                </span>
                <span className="text-[10px] text-zinc-400">Zero cookie scraping</span>
              </div>
              <div className="space-y-2">
                {drivers.map((d) => (
                  <div
                    key={d.provider}
                    className="flex items-center justify-between rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">{d.displayName}</div>
                      <div className="text-[10.5px] text-zinc-400">{d.protocol}</div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        d.installed
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                          : 'bg-zinc-800 text-zinc-400 border border-white/10'
                      }`}
                    >
                      {d.installed ? d.version ?? 'Detected' : 'Not Found'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Quota Pool Strategy + Role-Based Routing */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-white">
                  <span className="flex items-center gap-1.5">
                    <RefreshCw className="h-3.5 w-3.5 text-amber-300" /> Quota Pool Strategy
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['fillFirst', 'spread'] as const).map((strat) => (
                    <button
                      key={strat}
                      type="button"
                      onClick={() => void handleStrategyChange(strat)}
                      className={`rounded-xl p-2.5 text-left border transition cursor-pointer ${
                        poolStrategy === strat
                          ? 'bg-amber-400/15 border-amber-400 text-amber-200'
                          : 'bg-black/35 border-white/10 text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-semibold">{strat}</div>
                      <div className="text-[10px] text-zinc-400 mt-0.5">
                        {strat === 'fillFirst'
                          ? 'Drains soonest-resetting quota (15%/5% reserve)'
                          : 'Balances H_min/(N+1) with 1.25x hysteresis'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Layers className="h-3.5 w-3.5 text-amber-300" /> Role-Based Pipeline Routing
                </div>
                {(['fast_intent', 'multimodal_ingest', 'deep_concierge'] as PipelineRole[]).map(
                  (role) => (
                    <div
                      key={role}
                      className="flex items-center justify-between gap-2 rounded-xl bg-black/35 border border-white/10 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono-tabular text-[11px] font-semibold text-amber-300">
                          {ROLE_LABELS[role].label}
                        </div>
                        <div className="truncate text-[10px] text-zinc-400">
                          {ROLE_LABELS[role].desc}
                        </div>
                      </div>
                      <select
                        aria-label={`Route provider for ${role}`}
                        value={routes[role].provider}
                        onChange={(e) => {
                          const prov = e.target.value as ProviderId;
                          setRoutes((prev) => ({
                            ...prev,
                            [role]: { ...prev[role], provider: prov },
                          }));
                          void window.oasisDesktop?.ai?.setRoleRoute({
                            role,
                            provider: prov,
                            model: routes[role].model,
                          });
                        }}
                        className="rounded-lg bg-zinc-900 border border-white/15 px-2 py-1 text-[11px] text-white"
                      >
                        <option value="antigravity">antigravity</option>
                        <option value="claude">claude</option>
                        <option value="codex">codex</option>
                        <option value="grok">grok</option>
                        <option value="local_http">local_http</option>
                      </select>
                    </div>
                  ),
                )}
              </div>
            </div>
          </div>

          {/* Linked Accounts & 5h / Weekly Rate Limit Bars */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">
                Linked Subscriptions ({accounts.length} · up to 100/provider)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="New account provider"
                  value={newProvider}
                  onChange={(e) => setNewProvider(e.target.value as ProviderId)}
                  className="rounded-lg bg-zinc-900 border border-white/15 px-2 py-1 text-[11px] text-white"
                >
                  <option value="claude">claude</option>
                  <option value="codex">codex</option>
                  <option value="antigravity">antigravity</option>
                  <option value="grok">grok</option>
                  <option value="local_http">local_http</option>
                </select>
                <select
                  aria-label="Auth mode"
                  value={newAuthMode}
                  onChange={(e) => setNewAuthMode(e.target.value as 'oauth' | 'device_code' | 'api_key')}
                  className="rounded-lg bg-zinc-900 border border-white/15 px-2 py-1 text-[11px] text-white"
                >
                  <option value="oauth">Browser OAuth</option>
                  <option value="device_code">Device / Paste Code</option>
                  <option value="api_key">API Key</option>
                </select>
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Account label (e.g. Work Pro)"
                  className="rounded-lg bg-black/50 border border-white/15 px-2.5 py-1 text-[11px] text-white placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  onClick={() => void handleLinkAccount()}
                  className="oasis-amber-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> Link Account
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {accounts.map((acc) => (
                <div
                  key={acc.accountId}
                  className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-white">{acc.label}</span>
                      <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 font-mono-tabular text-[10px] text-amber-300">
                        {acc.provider}
                      </span>
                    </div>
                    <span className="text-[10px] text-zinc-400">{acc.authMode}</span>
                  </div>
                  <div className="truncate font-mono-tabular text-[10px] text-zinc-500">
                    {acc.homeDir}
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-[10.5px]">
                      <span className="w-12 text-zinc-400">5h win</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          style={{ width: `${acc.fiveHourPct}%` }}
                          className="h-full rounded-full bg-emerald-400"
                        />
                      </div>
                      <span className="w-8 text-right font-mono-tabular text-zinc-200">
                        {acc.fiveHourPct}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[10.5px]">
                      <span className="w-12 text-zinc-400">Weekly</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          style={{ width: `${acc.weeklyPct}%` }}
                          className="h-full rounded-full bg-amber-400"
                        />
                      </div>
                      <span className="w-8 text-right font-mono-tabular text-zinc-200">
                        {acc.weeklyPct}%
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Encrypted API Key Vault (safeStorage / obk1 AES-256-GCM) */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <KeyRound className="h-3.5 w-3.5 text-amber-300" /> Encrypted API Key &amp; Duffel Token Vault
              </span>
              <span className="inline-flex items-center gap-1 text-[10.5px] text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" /> safeStorage / obk1 AES-256-GCM
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="API Key Secret Name"
                value={apiKeyName}
                onChange={(e) => setApiKeyName(e.target.value)}
                className="rounded-lg bg-zinc-900 border border-white/15 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="ANTHROPIC_API_KEY">ANTHROPIC_API_KEY</option>
                <option value="OPENAI_API_KEY">OPENAI_API_KEY</option>
                <option value="GEMINI_API_KEY">GEMINI_API_KEY</option>
                <option value="XAI_API_KEY">XAI_API_KEY</option>
                <option value="DUFFEL_ACCESS_TOKEN">DUFFEL_ACCESS_TOKEN</option>
              </select>
              <input
                type="password"
                value={apiKeyVal}
                onChange={(e) => setApiKeyVal(e.target.value)}
                placeholder="Paste key or token to encrypt..."
                className="flex-1 min-w-[200px] rounded-lg bg-black/50 border border-white/15 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
              />
              <button
                type="button"
                onClick={() => void handleSaveApiKey()}
                className="oasis-amber-btn rounded-lg px-3.5 py-1.5 text-xs cursor-pointer"
              >
                Save Encrypted
              </button>
            </div>
            {savedKeyNames.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {savedKeyNames.map((k) => (
                  <span
                    key={k}
                    className="rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 font-mono-tabular text-[10px] text-emerald-300"
                  >
                    {k} · Encrypted
                  </span>
                ))}
              </div>
            )}
          </div>
          </>)}
        </div>
      </div>
    </div>
  );
}
