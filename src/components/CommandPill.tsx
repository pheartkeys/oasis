import React, { useEffect, useRef, useState } from 'react';
import {
  Filter,
  Link2,
  Mic,
  MicOff,
  Plus,
  Radar,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { parse4DSearchIntent } from '../core/intentParser';
import { classifyTripDnaDeterministic } from '../core/tripDna';
import { useOasisStore } from '../store/oasisStore';
import { dispatchVoiceUtterance, voiceController } from '../voice/reflexGrammar';

const QUICK_PROMPTS = [
  'warm beach resort under $2,500',
  'private jet charter Amalfi',
  'top rated boutique hotel direct flight',
  'Alaskan glacier cruise',
  'A-frame mountain cabin under $1,000',
];

const QUICK_VOICE_REFLEXES = [
  'zoom in',
  'zoom out',
  'switch to effective cost',
  'spotlight mode',
  'reset view',
];

export function CommandPill() {
  const searchQuery = useOasisStore((s) => s.searchQuery);
  const parsedIntent = useOasisStore((s) => s.parsedIntent);
  const searchMode = useOasisStore((s) => s.searchMode);
  const voiceListening = useOasisStore((s) => s.voiceListening);
  const voiceTranscript = useOasisStore((s) => s.voiceTranscript);
  const isLayoutComputing = useOasisStore((s) => s.isLayoutComputing);
  const layout = useOasisStore((s) => s.layout);
  const viewport = useOasisStore((s) => s.viewport);

  const setSearchQuery = useOasisStore((s) => s.setSearchQuery);
  const applyParsedIntent = useOasisStore((s) => s.applyParsedIntent);
  const removeSearchChip = useOasisStore((s) => s.removeSearchChip);
  const setSearchMode = useOasisStore((s) => s.setSearchMode);
  const setYAxis = useOasisStore((s) => s.setYAxis);
  const setXAxis = useOasisStore((s) => s.setXAxis);
  const requestCameraGlide = useOasisStore((s) => s.requestCameraGlide);
  const importSocialItem = useOasisStore((s) => s.importSocialItem);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [socialUrl, setSocialUrl] = useState('');
  const [socialLabel, setSocialLabel] = useState('');
  const debounceRef = useRef<number | null>(null);

  // 250ms debounced 4D Natural-Language Intent Parser + Spatial Steering
  useEffect(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }

    debounceRef.current = window.setTimeout(() => {
      const trimmed = searchQuery.trim();
      if (!trimmed) {
        if (useOasisStore.getState().parsedIntent !== null) {
          applyParsedIntent(null);
        }
        return;
      }

      const intent = parse4DSearchIntent(trimmed);
      applyParsedIntent(intent);

      // Dynamically classify Trip DNA (fast_intent role in Desktop, deterministic fallback offline)
      const currentDna = useOasisStore.getState().tripDna;
      const nextDna = classifyTripDnaDeterministic(trimmed, currentDna);
      useOasisStore.getState().setTripDna(nextDna);
      if (window.oasisDesktop?.ai?.classifyTripDna) {
        void window.oasisDesktop.ai
          .classifyTripDna(trimmed, nextDna)
          .then((refined) => useOasisStore.getState().setTripDna(refined))
          .catch(() => {});
      }

      // Auto-steer Y or X axes if the natural query expressed a clear spatial dimension
      if (intent.spatialBounds.suggestedYAxis) {
        setYAxis(intent.spatialBounds.suggestedYAxis);
      }
      if (intent.spatialBounds.suggestedXAxis) {
        setXAxis(intent.spatialBounds.suggestedXAxis);
      }
    }, 250);

    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, [searchQuery, applyParsedIntent, setXAxis, setYAxis]);

  // After a search layout settles, smoothly arc the camera toward the strongest matching cluster
  const lastArcKeyRef = useRef<string>('');
  useEffect(() => {
    if (isLayoutComputing) return;
    const q = parsedIntent?.rawQuery.trim() ?? '';
    if (!q) {
      lastArcKeyRef.current = '';
      return;
    }
    const arcKey = `${q}::${layout.requestId}`;
    if (arcKey === lastArcKeyRef.current) return;
    const matchedRects = Object.values(layout.rectsById).filter((r) => r.matchesSearch);
    if (matchedRects.length === 0) return;

    lastArcKeyRef.current = arcKey;
    matchedRects.sort((a, b) => a.rank - b.rank);
    const target = matchedRects[0];
    const cx = target.x + target.width / 2;
    const cy = target.y + target.height / 2;
    const targetScale = searchMode === 'reflow' && layout.totalItems <= 40 ? 1.05 : 1.0;

    requestCameraGlide({
      x: viewport.width / 2 - cx * targetScale,
      y: viewport.height / 2 - cy * targetScale,
      scale: targetScale,
      source: 'ai_mcp',
      durationMs: 520,
      arcZoom: true,
    });
  }, [isLayoutComputing, layout, parsedIntent, requestCameraGlide, searchMode, viewport.height, viewport.width]);

  const handleSocialImport = (e: React.FormEvent) => {
    e.preventDefault();
    const url = socialUrl.trim() || 'https://www.tiktok.com/@luxurytravel/video/amalfi-lemon-villa';
    const created = importSocialItem(url, socialLabel);
    setSocialUrl('');
    setSocialLabel('');
    setPlusMenuOpen(false);
    pushNotification({
      title: `Imported from ${created.sourceAttribution}`,
      body: `"${created.title}" dropped onto your mosaic as a priority-boosted tile.`,
      channel: 'system',
    });
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-11 z-35 flex flex-col items-center gap-2 px-4">
      {/* Parsed 4D Intent HUD Chips + Voice Transcript Bar */}
      <div className="pointer-events-auto flex max-w-2xl flex-wrap items-center justify-center gap-1.5">
        {voiceListening && (
          <div className="oasis-glass flex items-center gap-2 rounded-full px-3 py-1 text-[11px] text-amber-200 border border-amber-400/45">
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
            <span className="max-w-[260px] truncate">{voiceTranscript || 'Listening...'}</span>
            <div className="hidden sm:flex items-center gap-1 border-l border-white/15 pl-2">
              {QUICK_VOICE_REFLEXES.slice(0, 3).map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => dispatchVoiceUtterance(cmd)}
                  className="rounded-full bg-white/10 hover:bg-amber-400/25 px-2 py-0.5 text-[10px] text-zinc-200 cursor-pointer"
                >
                  “{cmd}”
                </button>
              ))}
            </div>
          </div>
        )}

        {parsedIntent &&
          parsedIntent.chips.map((chip) => (
            <span
              key={chip.id}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium backdrop-blur-xl border ${
                chip.kind === 'spatial'
                  ? 'bg-amber-400/18 border-amber-400/45 text-amber-200'
                  : chip.kind === 'filter'
                    ? 'bg-sky-400/15 border-sky-400/35 text-sky-200'
                    : 'bg-white/10 border-white/20 text-zinc-200'
              }`}
            >
              <span>{chip.label}</span>
              <button
                type="button"
                aria-label={`Remove ${chip.label}`}
                onClick={() => removeSearchChip(chip.key)}
                className="rounded-full p-0.5 hover:bg-white/15 cursor-pointer"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}

        {parsedIntent && parsedIntent.rawQuery.trim().length > 0 && (
          <span className="rounded-full bg-black/75 px-2.5 py-1 font-mono-tabular text-[10px] text-zinc-400 border border-white/10">
            {layout.matchedCount} matched
          </span>
        )}
      </div>

      {/* Popover for '+' Attachment / Social Link Ingestion / Quick Queries */}
      {plusMenuOpen && (
        <div className="pointer-events-auto oasis-glass w-full max-w-[540px] rounded-2xl p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              4D Search Presets &amp; Social Link Ingestion
            </div>
            <button
              type="button"
              onClick={() => setPlusMenuOpen(false)}
              className="rounded-full p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Quick 4D Search Prompts */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-zinc-400">
              <Filter className="h-3 w-3" /> Instant 4D Queries
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setSearchQuery(q);
                    setPlusMenuOpen(false);
                  }}
                  className="rounded-full bg-white/[0.06] hover:bg-amber-400/20 border border-white/10 hover:border-amber-400/45 px-2.5 py-1 text-[11px] text-zinc-200 transition cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* TikTok / IG / YouTube / Pinterest Ingestion */}
          <form
            onSubmit={handleSocialImport}
            className="space-y-2 pt-2.5 border-t border-white/10"
          >
            <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-zinc-400">
              <Link2 className="h-3 w-3 text-amber-300" /> Drop TikTok / Instagram / YouTube Link
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
              <input
                type="text"
                value={socialUrl}
                onChange={(e) => setSocialUrl(e.target.value)}
                placeholder="https://tiktok.com/@travel/... or instagram.com/reel/..."
                className="rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
              />
              <button
                type="submit"
                className="oasis-amber-btn rounded-xl px-3.5 py-2 text-xs whitespace-nowrap cursor-pointer"
              >
                Extract Tile
              </button>
            </div>
            <input
              type="text"
              value={socialLabel}
              onChange={(e) => setSocialLabel(e.target.value)}
              placeholder="Optional custom venue label (e.g., Positano Lemon Grove Villa)"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-1.5 text-[11px] text-zinc-200 placeholder:text-zinc-500 focus:border-amber-400/50 focus:outline-none"
            />
          </form>
        </div>
      )}

      {/* Persistent oasis-ui Bottom Command Pill */}
      <div className="pointer-events-auto oasis-glass flex w-full max-w-[460px] xl:max-w-[600px] items-center gap-2 rounded-full p-1.5 pl-2 pr-2 shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
        {/* '+' Social / Filter Attachment Trigger */}
        <button
          type="button"
          aria-label="Open filters and social link ingestion"
          onClick={() => setPlusMenuOpen((v) => !v)}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition cursor-pointer ${
            plusMenuOpen
              ? 'bg-amber-400 text-black border-amber-300'
              : 'bg-white/[0.07] hover:bg-white/15 text-zinc-200 border-white/10'
          }`}
        >
          <Plus className={`h-4 w-4 transition-transform ${plusMenuOpen ? 'rotate-45' : ''}`} />
        </button>

        {/* Natural-Language 4D Search Input */}
        <div className="relative flex flex-1 items-center gap-2">
          <Search className="h-4 w-4 shrink-0 text-zinc-400" />
          <input
            type="text"
            aria-label="4D natural language travel search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Show me warm beach resorts under $2,500, direct flight..."
            className="w-full bg-transparent py-1.5 text-[13px] text-white placeholder:text-zinc-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearchQuery('');
                applyParsedIntent(null);
              }}
              className="rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {isLayoutComputing && (
            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400 animate-ping" />
          )}
        </div>

        {/* Reflow vs Spotlight Mode Toggle */}
        <button
          type="button"
          title={
            searchMode === 'reflow'
              ? 'Reflow Mode: re-tessellates matches at 100% density. Click for Spotlight Mode.'
              : 'Spotlight Mode: freezes coordinates, dims non-matches, shows edge radar pips.'
          }
          onClick={() => setSearchMode(searchMode === 'reflow' ? 'spotlight' : 'reflow')}
          className={`hidden sm:inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium border transition cursor-pointer ${
            searchMode === 'spotlight'
              ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
              : 'bg-white/[0.06] border-white/10 text-zinc-300 hover:text-white'
          }`}
        >
          <Radar className="h-3.5 w-3.5" />
          <span>{searchMode === 'reflow' ? 'Reflow' : 'Spotlight'}</span>
        </button>

        {/* Animated Voice Waveform Toggle Button (Skydive / Freefall Reflex Voice Ready) */}
        <button
          type="button"
          aria-label={voiceListening ? 'Stop voice control' : 'Start voice control'}
          onClick={() => voiceController.toggle(true)}
          className={`flex h-9 shrink-0 items-center justify-center gap-1 rounded-full px-3 transition cursor-pointer ${
            voiceListening
              ? 'bg-amber-400 text-black shadow-[0_0_26px_rgba(245,158,11,0.65)]'
              : 'bg-white/10 hover:bg-white/18 text-white border border-white/15'
          }`}
        >
          {voiceListening ? (
            <div className="flex items-center gap-[2.5px] h-4">
              <span className="voice-bar w-[2.5px] h-2.5 rounded-full bg-black" style={{ animationDelay: '0ms' }} />
              <span className="voice-bar w-[2.5px] h-4 rounded-full bg-black" style={{ animationDelay: '140ms' }} />
              <span className="voice-bar w-[2.5px] h-3 rounded-full bg-black" style={{ animationDelay: '280ms' }} />
              <span className="voice-bar w-[2.5px] h-4 rounded-full bg-black" style={{ animationDelay: '420ms' }} />
              <span className="voice-bar w-[2.5px] h-2 rounded-full bg-black" style={{ animationDelay: '560ms' }} />
              <MicOff className="ml-1 h-3.5 w-3.5 text-black" />
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-[2px] h-3.5 opacity-80">
                <span className="w-[2px] h-1.5 rounded-full bg-amber-300" />
                <span className="w-[2px] h-3 rounded-full bg-amber-300" />
                <span className="w-[2px] h-2 rounded-full bg-amber-300" />
              </div>
              <Mic className="h-3.5 w-3.5 text-amber-300" />
            </div>
          )}
        </button>
      </div>
    </div>
  );
}
