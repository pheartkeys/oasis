import { useMemo } from 'react';
import {
  Bot,
  CheckCircle2,
  Minimize2,
  Maximize2,
  Pause,
  Play,
  Radar,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useScoutBotStore } from '../services/scoutBotService';
import { useOasisStore } from '../store/oasisStore';

/**
 * Collapsible 268x172px Picture-in-Picture "Scout Bot Browser" Monitor.
 * Anchored bottom-right with live DOM scan highlight, steady tok/min gauge,
 * queue count, Pause/Resume + Verify Visible Shortlist Now controls, and 3-item findings ticker.
 */
export function ScoutBotPipMonitor() {
  const pipOpen = useScoutBotStore((s) => s.pipOpen);
  const pipExpanded = useScoutBotStore((s) => s.pipExpanded);
  const paused = useScoutBotStore((s) => s.paused);
  const ratePerMin = useScoutBotStore((s) => s.ratePerMin);
  const currentScanningItemTitle = useScoutBotStore((s) => s.currentScanningItemTitle);
  const currentDomain = useScoutBotStore((s) => s.currentDomain);
  const queue = useScoutBotStore((s) => s.queue);
  const recentFindings = useScoutBotStore((s) => s.recentFindings);
  const totalRawTokensAvoided = useScoutBotStore((s) => s.totalRawTokensAvoided);
  const lastRunTokPerMin = useScoutBotStore((s) => s.lastRunTokPerMin);
  const setPipOpen = useScoutBotStore((s) => s.setPipOpen);
  const setPipExpanded = useScoutBotStore((s) => s.setPipExpanded);
  const setPaused = useScoutBotStore((s) => s.setPaused);
  const setRatePerMin = useScoutBotStore((s) => s.setRatePerMin);
  const verifyShortlistNow = useScoutBotStore((s) => s.verifyShortlistNow);

  const items = useOasisStore((s) => s.items);
  const layout = useOasisStore((s) => s.layout);
  const tripDna = useOasisStore((s) => s.tripDna);
  const offlineMode = useOasisStore((s) => s.offlineMode);
  const viewport = useOasisStore((s) => s.viewport);
  const maxGridScale = useOasisStore((s) => s.maxGridScale);
  const requestCameraGlide = useOasisStore((s) => s.requestCameraGlide);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const shortlistItems = useMemo(() => {
    const topRects = Object.values(layout.rectsById)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 6);
    const byId = new Map(items.map((i) => [i.id, i]));
    return topRects.map((r) => byId.get(r.id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [items, layout.rectsById]);

  if (!pipOpen) return null;

  const handleGlideToItem = (itemId: string) => {
    const rect = layout.rectsById[itemId];
    if (!rect) return;
    const scale = Math.max(1.2, maxGridScale);
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    requestCameraGlide({
      x: viewport.width / 2 - cx * scale,
      y: viewport.height / 2 - cy * scale,
      scale,
      source: 'human',
      durationMs: 420,
      arcZoom: true,
    });
  };

  const handleVerifyShortlist = async () => {
    if (paused) setPaused(false);
    const findings = await verifyShortlistNow(shortlistItems, tripDna, offlineMode);
    if (findings.length > 0) {
      pushNotification({
        title: `Scout Bot Verified ${findings.length} Shortlist Cards`,
        body: findings.map((f) => `${f.itemTitle}: ${f.badgeLabel}`).join(' · '),
        channel: 'system',
      });
    }
  };

  if (!pipExpanded) {
    return (
      <div
        data-testid="scout-pip-collapsed"
        className="fixed bottom-20 right-4 z-35 oasis-glass flex items-center gap-2 rounded-full border border-emerald-400/45 px-3 py-1.5 text-[11px] text-zinc-100 shadow-2xl"
      >
        <Bot className="h-3.5 w-3.5 text-emerald-300" />
        <span className="font-semibold">Scout Bot</span>
        <span className="font-mono-tabular text-[10px] text-emerald-300">
          {paused || offlineMode ? 'Paused' : `${(lastRunTokPerMin / 1000).toFixed(1)}k tok/m`}
        </span>
        <button
          type="button"
          aria-label="Expand Scout Bot PIP"
          onClick={() => setPipExpanded(true)}
          className="rounded-full p-1 hover:bg-white/10 cursor-pointer"
        >
          <Maximize2 className="h-3 w-3" />
        </button>
        <button
          type="button"
          aria-label="Close Scout Bot PIP"
          onClick={() => setPipOpen(false)}
          className="rounded-full p-1 hover:bg-white/10 cursor-pointer"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    );
  }

  return (
    <aside
      data-testid="scout-pip-monitor"
      aria-label="Scout Bot Picture-in-Picture Browser Monitor"
      style={{ width: '286px' }}
      className="fixed bottom-20 right-4 z-35 oasis-glass flex flex-col overflow-hidden rounded-2xl border border-emerald-400/40 bg-[#070b10]/92 shadow-[0_24px_70px_rgba(0,0,0,0.85)] backdrop-blur-2xl text-[10.5px]"
    >
      {/* PIP Header */}
      <div className="flex items-center justify-between border-b border-white/10 bg-black/55 px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              paused || offlineMode ? 'bg-zinc-500' : 'bg-emerald-400 animate-pulse'
            }`}
          />
          <span className="font-bold text-white truncate">Scout Workbot</span>
          <span className="rounded-full bg-emerald-500/15 border border-emerald-400/30 px-1.5 py-0.2 font-mono-tabular text-[9px] text-emerald-300">
            {currentDomain}
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            aria-label="Minimize Scout PIP"
            onClick={() => setPipExpanded(false)}
            className="rounded p-1 text-zinc-400 hover:text-white cursor-pointer"
          >
            <Minimize2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            aria-label="Close Scout PIP"
            onClick={() => setPipOpen(false)}
            className="rounded p-1 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Sandboxed Headless Viewport Preview (268x86 inner preview) */}
      <div className="relative mx-2 mt-2 h-[78px] overflow-hidden rounded-xl border border-white/12 bg-gradient-to-br from-slate-950 via-[#0a1420] to-black p-2">
        {/* Animated DOM scan laser highlight */}
        {!paused && !offlineMode && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-0.5 bg-gradient-to-r from-transparent via-emerald-400/80 to-transparent animate-pulse" />
        )}
        <div className="flex items-center justify-between text-[9px] font-mono-tabular text-zinc-400">
          <span className="inline-flex items-center gap-1 text-emerald-300">
            <ShieldCheck className="h-2.5 w-2.5" /> sandbox:true · read-only
          </span>
          <span>Tier X (gem2/jev)</span>
        </div>
        <div className="mt-1.5 text-[10px] font-semibold text-white truncate">
          {currentScanningItemTitle
            ? `Distilling DOM → ${currentScanningItemTitle}`
            : recentFindings[0]
              ? `Last verified: ${recentFindings[0].itemTitle}`
              : 'Ready to audit LOD 2B shortlist & fees'}
        </div>
        <div className="mt-1 flex items-center justify-between font-mono-tabular text-[9px] text-zinc-300">
          <span>
            Pacer: <strong className="text-amber-300">{(lastRunTokPerMin / 1000).toFixed(1)}k</strong> /{' '}
            {(ratePerMin / 1000).toFixed(1)}k tok/m
          </span>
          <span className="text-emerald-300">
            {totalRawTokensAvoided > 0
              ? `-${Math.round(totalRawTokensAvoided / 1000)}k raw tok`
              : `Queue: ${queue.length}`}
          </span>
        </div>
      </div>

      {/* Controls Row */}
      <div className="flex items-center gap-1.5 px-2 pt-2">
        <button
          type="button"
          data-testid="scout-pause-resume-btn"
          onClick={() => setPaused(!paused)}
          className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/18 px-2 py-1 text-[10px] font-medium text-white cursor-pointer"
        >
          {paused ? <Play className="h-3 w-3 text-emerald-300" /> : <Pause className="h-3 w-3 text-amber-300" />}
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button
          type="button"
          data-testid="scout-verify-shortlist-btn"
          onClick={() => void handleVerifyShortlist()}
          className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 px-2 py-1 text-[10px] font-bold text-black cursor-pointer"
        >
          <Radar className="h-3 w-3" /> Verify Visible Shortlist
        </button>
      </div>

      {/* Steady Token-Bucket Ceiling Slider */}
      <div className="flex items-center justify-between gap-2 px-2.5 pt-1.5 text-[9.5px] text-zinc-400">
        <span>Ceiling</span>
        <input
          type="range"
          aria-label="Scout token pacer ceiling"
          min={1000}
          max={5000}
          step={200}
          value={ratePerMin}
          onChange={(e) => setRatePerMin(Number(e.target.value))}
          className="w-28 accent-emerald-400 cursor-pointer"
        />
        <span className="font-mono-tabular text-zinc-200">{ratePerMin} tok/m</span>
      </div>

      {/* 3-Item Recent Verified Findings Ticker */}
      <div className="mt-1.5 border-t border-white/10 bg-black/45 p-2 space-y-1">
        <div className="flex items-center justify-between text-[9.5px] text-zinc-400">
          <span className="inline-flex items-center gap-1 font-semibold text-zinc-200">
            <Sparkles className="h-2.5 w-2.5 text-emerald-300" /> Verified Findings ({recentFindings.length})
          </span>
          <span>Click to glide</span>
        </div>
        {recentFindings.length === 0 ? (
          <div className="text-[9.5px] text-zinc-500 py-0.5">
            Click &ldquo;Verify Visible Shortlist&rdquo; to audit resort fees &amp; specs.
          </div>
        ) : (
          recentFindings.slice(0, 3).map((f) => (
            <button
              key={f.id}
              type="button"
              data-testid={`scout-finding-${f.itemId}`}
              onClick={() => handleGlideToItem(f.itemId)}
              className="flex w-full items-center justify-between gap-1.5 rounded-lg bg-white/[0.04] hover:bg-emerald-500/15 border border-white/8 px-2 py-1 text-left transition cursor-pointer"
            >
              <div className="min-w-0">
                <div className="truncate font-semibold text-emerald-300 text-[9.5px]">
                  <CheckCircle2 className="inline h-2.5 w-2.5 mr-1" />
                  {f.badgeLabel}
                </div>
                <div className="truncate text-[9px] text-zinc-300">{f.itemTitle}</div>
              </div>
              <span className="font-mono-tabular text-[8.5px] text-zinc-400 shrink-0">
                {f.tokensUsed}t
              </span>
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
