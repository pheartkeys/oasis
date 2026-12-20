import { useState } from 'react';
import {
  Bookmark,
  Briefcase,
  Eye,
  EyeOff,
  FileCode2,
  Play,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  clampAgencySalienceBoost,
  DEFAULT_CLOSING_ROOM_BOOKMARKS,
  type ClosingRoomBookmark,
} from '../services/curatedLibrary';
import { decodeRawGdsPnr, SAMPLE_SABRE_PNR } from '../services/gdsPnrDecoder';
import { useOasisStore } from '../store/oasisStore';

/**
 * Travel Advisor & Agency Pro Closing Room Drawer:
 * - Backstage Pro HUD <-> Client Frontstage Preview enclave toggle
 * - White-Label Agency Branding editor
 * - Private Curated Library & Salience Boost (1.15x - 1.60x)
 * - Named Camera & Compare Bookmarks ("Present Bookmark")
 * - Raw Sabre / Amadeus / Travelport GDS PNR Decoder
 */
export function AdvisorWorkspaceDrawer() {
  const open = useOasisStore((s) => s.advisorWorkspaceOpen);
  const setOpen = useOasisStore((s) => s.setAdvisorWorkspaceOpen);
  const advisorBackstageEnabled = useOasisStore((s) => s.advisorBackstageEnabled);
  const setAdvisorBackstageEnabled = useOasisStore((s) => s.setAdvisorBackstageEnabled);
  const agencyBranding = useOasisStore((s) => s.agencyBranding);
  const setAgencyBranding = useOasisStore((s) => s.setAgencyBranding);
  const curatedLibraryIds = useOasisStore((s) => s.curatedLibraryIds);
  const toggleCuratedLibraryItem = useOasisStore((s) => s.toggleCuratedLibraryItem);
  const agencySalienceBoost = useOasisStore((s) => s.agencySalienceBoost);
  const setAgencySalienceBoost = useOasisStore((s) => s.setAgencySalienceBoost);
  const items = useOasisStore((s) => s.items);
  const layout = useOasisStore((s) => s.layout);
  const viewport = useOasisStore((s) => s.viewport);
  const maxGridScale = useOasisStore((s) => s.maxGridScale);
  const requestCameraGlide = useOasisStore((s) => s.requestCameraGlide);
  const setGuideCallouts = useOasisStore((s) => s.setGuideCallouts);
  const openCompareOverlay = useOasisStore((s) => s.openCompareOverlay);
  const importConfirmedSegment = useOasisStore((s) => s.importConfirmedSegment);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const [tab, setTab] = useState<'closing' | 'curated' | 'gds'>('closing');
  const [gdsText, setGdsText] = useState('');
  const [bookmarks] = useState<ClosingRoomBookmark[]>(DEFAULT_CLOSING_ROOM_BOOKMARKS);

  if (!open) return null;

  const handlePresentBookmark = (bm: ClosingRoomBookmark) => {
    setOpen(false);
    if (bm.mode === 'compare_matrix') {
      openCompareOverlay(bm.itemIds);
      pushNotification({
        title: `Presenting: ${bm.label}`,
        body: 'Launched Live Closing Room side-by-side matrix.',
        channel: 'system',
      });
      return;
    }

    const primaryRect = layout.rectsById[bm.itemIds[0]];
    if (primaryRect) {
      const targetScale = bm.targetScale ?? maxGridScale;
      requestCameraGlide({
        x: viewport.width / 2 - (primaryRect.x + primaryRect.width / 2) * targetScale,
        y: viewport.height / 2 - (primaryRect.y + primaryRect.height / 2) * targetScale,
        scale: targetScale,
        source: 'human',
        durationMs: 460,
        arcZoom: true,
      });
    }
    setGuideCallouts(
      bm.itemIds.map((id, i) => ({
        id: `closing-bm-${bm.id}-${i}`,
        itemId: id,
        label: i === 0 ? bm.label : 'Curated Companion Option',
        note: agencyBranding.agencyName,
        createdAt: Date.now(),
      })),
    );
  };

  const handleDecodeGds = () => {
    const raw = gdsText.trim() || SAMPLE_SABRE_PNR;
    const decoded = decodeRawGdsPnr(raw);
    for (const seg of decoded.segments) {
      importConfirmedSegment(seg.tripDockSegment);
    }
    setGdsText('');
    pushNotification({
      title: `Decoded ${decoded.sourceSystem} PNR ${decoded.locator}`,
      body: `Imported ${decoded.segments.length} confirmed segment(s) for ${decoded.passengers.length || 2} passenger(s) into Trip Dock.`,
      channel: 'system',
    });
  };

  return (
    <div
      data-testid="advisor-workspace-drawer"
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col oasis-glass border-l border-violet-400/35 bg-zinc-950/95 shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-violet-300" />
          <div>
            <div className="text-sm font-bold text-white">Advisor Pro Closing Room</div>
            <div className="text-[10.5px] text-zinc-400">{agencyBranding.agencyName}</div>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close Advisor Workspace"
          onClick={() => setOpen(false)}
          className="rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Enclave Backstage <-> Client Frontstage Partition Switch */}
      <div className="border-b border-white/10 bg-violet-950/35 px-4 py-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-violet-200">
            Enclave Partitioning Mode
          </span>
          <button
            type="button"
            data-testid="drawer-toggle-backstage-btn"
            onClick={() => setAdvisorBackstageEnabled(!advisorBackstageEnabled)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
              advisorBackstageEnabled
                ? 'bg-violet-500 text-white'
                : 'bg-emerald-400 text-black'
            }`}
          >
            {advisorBackstageEnabled ? (
              <>
                <Eye className="h-3.5 w-3.5" /> Backstage Pro HUD: ON
              </>
            ) : (
              <>
                <EyeOff className="h-3.5 w-3.5" /> Client Frontstage Preview
              </>
            )}
          </button>
        </div>
        <p className="text-[10.5px] text-zinc-400 leading-snug">
          {advisorBackstageEnabled
            ? 'Showing private commission %, net rates, GDS class & supplier notes. Never exposed to clients.'
            : 'Strict enclave sanitization active: commissions, net rates & markups stripped at data layer; white-label client perks shown.'}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-white/10 px-4 py-2">
        {(
          [
            ['closing', 'Closing Bookmarks', <Bookmark key="b" className="h-3 w-3" />],
            ['curated', 'Curated Library', <Star key="s" className="h-3 w-3" />],
            ['gds', 'GDS / PNR Decoder', <FileCode2 key="g" className="h-3 w-3" />],
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
              tab === id ? 'bg-violet-500 text-white' : 'bg-white/5 text-zinc-400 hover:text-white'
            }`}
          >
            {icon} {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {tab === 'closing' && (
          <>
            <div className="space-y-2">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                White-Label Agency Branding
              </div>
              <input
                type="text"
                aria-label="Agency Name"
                value={agencyBranding.agencyName}
                onChange={(e) => setAgencyBranding({ agencyName: e.target.value })}
                className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-1.5 text-xs text-white focus:border-violet-400 focus:outline-none"
              />
              <input
                type="text"
                aria-label="Welcome Headline"
                value={agencyBranding.welcomeHeadline}
                onChange={(e) => setAgencyBranding({ welcomeHeadline: e.target.value })}
                className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-1.5 text-[11px] text-zinc-200 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                Live Closing Room Presenter Bookmarks
              </div>
              {bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-white">{bm.label}</div>
                      <p className="mt-0.5 text-[10.5px] text-zinc-400">{bm.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePresentBookmark(bm)}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-violet-500 hover:bg-violet-400 px-2.5 py-1.5 text-[10.5px] font-bold text-white cursor-pointer"
                    >
                      <Play className="h-3 w-3" /> Present
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'curated' && (
          <div className="space-y-3">
            <div className="rounded-xl bg-violet-500/10 border border-violet-400/30 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 font-semibold text-violet-200">
                  <Sparkles className="h-3.5 w-3.5" /> Agency Salience Boost
                </span>
                <span className="font-mono-tabular font-bold text-white">
                  {agencySalienceBoost.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                aria-label="Agency Salience Boost"
                min={1.15}
                max={1.6}
                step={0.05}
                value={agencySalienceBoost}
                onChange={(e) => setAgencySalienceBoost(clampAgencySalienceBoost(Number(e.target.value)))}
                className="w-full accent-violet-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>1.15× Gentle</span>
                <span>1.60× Strong Preferred Weight</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                Preferred Consortium Properties ({curatedLibraryIds.length} active)
              </div>
              {items.slice(0, 12).map((it) => {
                const isCurated = curatedLibraryIds.includes(it.id);
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => toggleCuratedLibraryItem(it.id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                      isCurated
                        ? 'bg-violet-500/18 border-violet-400/60 text-white'
                        : 'bg-white/[0.03] border-white/10 text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate font-semibold">{it.title}</div>
                      <div className="text-[10px] text-zinc-400">{it.location}</div>
                    </div>
                    <span className="shrink-0 rounded-full bg-black/50 px-2 py-0.5 text-[9.5px] font-mono-tabular">
                      {isCurated ? 'CURATED ★' : '+ Add'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'gds' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Paste Sabre / Amadeus / Travelport PNR</span>
              <button
                type="button"
                onClick={() => setGdsText(SAMPLE_SABRE_PNR)}
                className="text-violet-300 hover:underline cursor-pointer"
              >
                Load Sample Sabre PNR
              </button>
            </div>
            <textarea
              rows={6}
              value={gdsText}
              onChange={(e) => setGdsText(e.target.value)}
              placeholder={SAMPLE_SABRE_PNR}
              className="w-full rounded-xl bg-black/60 border border-white/15 p-3 font-mono-tabular text-[11px] text-white focus:border-violet-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleDecodeGds}
              className="w-full rounded-xl bg-violet-500 hover:bg-violet-400 px-4 py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              Decode GDS PNR → Import Into Trip Dock
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
