import React, { useMemo, useRef, useState } from 'react';
import { Compass, Eye, Layers, ShieldCheck, Sparkles, X } from 'lucide-react';
import { ABOUND_MAINTENANCE_COST_PER_PT } from '../../services/splitStayArbitrage';
import type { TravelItem, TripDockSegment, ViewMode } from '../../types/oasis';
import { DeterministicQrSvg } from './CardLod2Knapsack';

export interface CardLod4DeckProps {
  overlayRef: React.RefObject<HTMLDivElement | null>;
  item: TravelItem;
  viewMode: ViewMode;
  tierName: string;
  liveTotal: number;
  holdFormatted: string;
  refundable: boolean;
  checkIn: string;
  checkOut: string;
  totalGuests: number;
  tripDock: TripDockSegment[];
  onBackToLod3: () => void;
  onClose: () => void;
  onPinOrReserve: (openCheckoutNotice: boolean) => void;
  onConciergeAction: (channel: 'voice' | 'sms' | 'email') => void;
}

/**
 * Memoized LOD 4 Near-Fullscreen 3-Tab Spatial Inspection Deck & On-Trip Execution Deck.
 */
export const CardLod4Deck = React.memo(function CardLod4Deck({
  overlayRef,
  item,
  viewMode,
  tierName,
  liveTotal,
  holdFormatted,
  refundable,
  checkIn,
  checkOut,
  totalGuests,
  tripDock,
  onBackToLod3,
  onClose,
  onPinOrReserve,
  onConciergeAction,
}: CardLod4DeckProps) {
  const [lod4Tab, setLod4Tab] = useState<'tour360' | 'floorplan' | 'policy'>('tour360');
  const [onTripLod4Tab, setOnTripLod4Tab] = useState<'ar' | 'vendor' | 'rebook'>('ar');
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(
    item.floorplan?.zones[0]?.id ?? null,
  );
  const [yawPct, setYawPct] = useState(50);
  const [pitchPct, setPitchPct] = useState(50);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(
    item.hotspots[0]?.id ?? null,
  );
  const panoDragRef = useRef<{ dragging: boolean; lastX: number; lastY: number }>({
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  const activeZone = useMemo(
    () =>
      item.floorplan?.zones.find((z) => z.id === selectedZoneId) ??
      item.floorplan?.zones[0] ??
      null,
    [item.floorplan, selectedZoneId],
  );

  if (viewMode === 'on_trip') {
    return (
      <div
        ref={overlayRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${item.title} LOD 4 On-Trip Execution Deck`}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-2xl p-3 sm:p-5"
        onClick={onBackToLod3}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative flex h-full w-full max-w-[1380px] flex-col overflow-hidden rounded-[22px] border border-amber-400/35 bg-zinc-950 shadow-[0_32px_120px_rgba(0,0,0,0.92)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/75 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-black">
                <Compass className="h-3.5 w-3.5" /> LOD 4 · On-Trip Execution Deck
              </span>
              <span className="text-sm font-semibold text-white">{item.title}</span>
            </div>
            <div className="flex items-center gap-1 rounded-full bg-white/[0.06] p-0.5 border border-white/10">
              {(
                [
                  ['ar', '1. AR Walking Wayfinding'],
                  ['vendor', '2. Live Vendor Chat / Hold'],
                  ['rebook', '3. Self-Service Rebook & Receipts'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setOnTripLod4Tab(id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer ${
                    onTripLod4Tab === id ? 'bg-amber-400 text-black font-semibold' : 'text-zinc-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onBackToLod3}
              className="rounded-full bg-white/10 hover:bg-white/20 px-3 py-1 text-xs text-white cursor-pointer"
            >
              Back to LOD 3
            </button>
          </div>

          <div className="relative flex-1 overflow-y-auto p-6">
            {onTripLod4Tab === 'ar' && (
              <div className="relative flex h-full min-h-[420px] flex-col justify-between overflow-hidden rounded-2xl border border-sky-400/35 bg-gradient-to-b from-slate-900 via-zinc-950 to-black p-6">
                <img
                  src={item.panoramaUrl}
                  alt={item.title}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
                />
                <div className="relative z-10 flex items-center justify-between">
                  <div className="rounded-full bg-black/75 border border-sky-400/45 px-3 py-1 font-mono-tabular text-xs text-sky-200">
                    HDG 064° ENE · {item.miniMap?.walkMin ?? 8}m walk · 420 ft ahead
                  </div>
                  <div className="rounded-full bg-emerald-500/20 border border-emerald-400/45 px-3 py-1 text-xs font-semibold text-emerald-200">
                    GPS Lock ±3m · Step-Free Route Active
                  </div>
                </div>
                <div className="relative z-10 my-auto flex flex-col items-center gap-3 text-center">
                  <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-amber-400 bg-amber-400/15 shadow-[0_0_40px_rgba(245,158,11,0.45)]">
                    <Compass className="h-10 w-10 text-amber-300" />
                  </div>
                  <div className="rounded-2xl bg-black/80 border border-amber-400/50 px-5 py-3 backdrop-blur-xl">
                    <div className="text-xs uppercase tracking-wider text-amber-300 font-bold">
                      AR Wayfinding Beacon · Turn Slight Right in 180 ft
                    </div>
                    <div className="mt-1 text-lg font-bold text-white">{item.title}</div>
                    <div className="text-xs text-zinc-300">{item.specs.localTaxiAddress}</div>
                  </div>
                </div>
                <div className="relative z-10 flex items-center justify-between rounded-xl bg-black/75 border border-white/12 px-4 py-2.5 text-xs">
                  <span className="text-zinc-300">
                    Offline Pass:{' '}
                    <strong className="font-mono-tabular text-emerald-300">
                      {item.specs.qrPassCode}
                    </strong>
                  </span>
                  <span className="text-sky-200">Sarah 4m ahead · Marcus 7m behind</span>
                </div>
              </div>
            )}

            {onTripLod4Tab === 'vendor' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="oasis-glass rounded-2xl p-5 space-y-3">
                  <div className="text-sm font-semibold text-white">
                    Live Vendor &amp; Hold-Queue Bridge
                  </div>
                  <p className="text-xs text-zinc-400">
                    Direct concierge line to {item.liveInventory.conciergeName} (
                    {item.liveInventory.conciergePhone}). Tier 1 AI can wait on hold and
                    warm-transfer when a human answers.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onConciergeAction('voice')}
                      className="oasis-amber-btn rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
                    >
                      Hold Queue + Warm Transfer
                    </button>
                    <button
                      type="button"
                      onClick={() => onConciergeAction('sms')}
                      className="rounded-xl bg-white/10 hover:bg-white/20 px-4 py-2 text-xs text-white cursor-pointer"
                    >
                      Send Live Arrival SMS
                    </button>
                  </div>
                </div>
                <div className="oasis-glass rounded-2xl p-5 space-y-2 text-xs">
                  <div className="font-semibold text-white">
                    Offline Scannable Pass &amp; Driver Card
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-black/60 p-3 border border-white/10">
                    <div className="space-y-1">
                      <div className="font-mono-tabular text-sm font-bold text-emerald-300">
                        {item.specs.qrPassCode}
                      </div>
                      <div className="text-zinc-200">{item.specs.localTaxiAddress}</div>
                    </div>
                    <DeterministicQrSvg code={item.specs.qrPassCode} sizePx={64} />
                  </div>
                </div>
              </div>
            )}

            {onTripLod4Tab === 'rebook' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                <div className="oasis-glass rounded-2xl p-5 space-y-3">
                  <div className="text-sm font-semibold text-white">
                    Instant Self-Service Rebooking
                  </div>
                  <p className="text-zinc-400">
                    Live backup slots verified for {item.location}. Any paid fare delta enforces
                    Tier 3 human confirmation before capture.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onPinOrReserve(true);
                      onClose();
                    }}
                    className="oasis-amber-btn rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    Stage Backup Re-Accommodation
                  </button>
                </div>
                <div className="oasis-glass rounded-2xl p-5 space-y-2">
                  <div className="text-sm font-semibold text-white">
                    Offline Receipt &amp; Folio Vault
                  </div>
                  <div className="flex justify-between text-zinc-300 border-b border-white/10 pb-1.5">
                    <span>Confirmation / PNR</span>
                    <span className="font-mono-tabular text-amber-300">
                      {item.specs.qrPassCode}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-300 border-b border-white/10 pb-1.5">
                    <span>Net Authorized Amount</span>
                    <span className="font-mono-tabular text-emerald-300">
                      ${liveTotal.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Refundable Protection</span>
                    <span>
                      {item.liveInventory.refundableAvailable
                        ? 'Active · Free Cancel'
                        : 'Standard Rules'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const activeHotspot = item.hotspots.find((h) => h.id === activeHotspotId) ?? null;
  const headingDeg = Math.round((((yawPct % 100) + 100) % 100) * 3.6);

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title} LOD 4 Spatial Inspection Deck`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 backdrop-blur-2xl p-3 sm:p-5"
      onClick={onBackToLod3}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex h-full w-full max-w-[1460px] flex-col overflow-hidden rounded-[22px] border border-white/15 bg-zinc-950 shadow-[0_32px_120px_rgba(0,0,0,0.9)]"
      >
        <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/75 px-4 py-3 backdrop-blur-xl">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 border border-amber-400/35 shrink-0">
              <Eye className="h-3.5 w-3.5" /> LOD 4 · Spatial Deck
            </span>
            <div className="truncate text-sm font-semibold text-white">{item.title}</div>
          </div>

          <div className="flex items-center gap-1 rounded-full bg-white/[0.06] p-0.5 border border-white/10">
            {(
              [
                ['tour360', '1. 360° Spec Tour'],
                ['floorplan', '2. Floorplan / Seat Map'],
                ['policy', '3. Rules & Timeline Fit'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setLod4Tab(tabId)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                  lod4Tab === tabId
                    ? 'bg-amber-400 text-black font-semibold'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackToLod3}
              className="oasis-glass rounded-full px-3 py-1.5 text-xs font-medium text-zinc-200 hover:text-white cursor-pointer"
            >
              Back to LOD 3
            </button>
            <button
              type="button"
              aria-label="Close spatial inspection deck"
              onClick={onClose}
              className="oasis-glass flex h-8 w-8 items-center justify-center rounded-full text-zinc-200 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="relative flex-1 overflow-hidden">
          {lod4Tab === 'tour360' && (
            <div
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                panoDragRef.current = { dragging: true, lastX: e.clientX, lastY: e.clientY };
              }}
              onPointerMove={(e) => {
                if (!panoDragRef.current.dragging) return;
                const dx = e.clientX - panoDragRef.current.lastX;
                const dy = e.clientY - panoDragRef.current.lastY;
                panoDragRef.current.lastX = e.clientX;
                panoDragRef.current.lastY = e.clientY;
                setYawPct((prev) => prev - dx * 0.14);
                setPitchPct((prev) => Math.max(20, Math.min(80, prev - dy * 0.1)));
              }}
              onPointerUp={() => {
                panoDragRef.current.dragging = false;
              }}
              style={{
                backgroundImage: `url(${item.panoramaUrl}), ${item.fallbackGradient}`,
                backgroundSize: '210% 135%',
                backgroundPosition: `${yawPct}% ${pitchPct}%`,
                backgroundRepeat: 'repeat-x',
              }}
              className="relative h-full w-full cursor-grab active:cursor-grabbing select-none"
            >
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/75" />
              <div className="pointer-events-none absolute left-4 top-4 rounded-full bg-black/65 px-3 py-1 font-mono-tabular text-xs text-zinc-200 border border-white/15 backdrop-blur-md">
                <Compass className="mr-1.5 inline h-3.5 w-3.5 text-amber-300" />
                Heading {headingDeg}° · Drag to inspect 360°
              </div>

              {item.hotspots.map((hs) => {
                const shiftedX = (((hs.xPct - (yawPct - 50) * 0.85) % 100) + 100) % 100;
                const isActive = activeHotspotId === hs.id;
                return (
                  <button
                    key={hs.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveHotspotId(hs.id);
                    }}
                    style={{ left: `${shiftedX}%`, top: `${hs.yPct}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium backdrop-blur-xl transition-all cursor-pointer ${
                      isActive
                        ? 'bg-amber-400 text-black shadow-[0_0_28px_rgba(245,158,11,0.7)] scale-105'
                        : 'bg-black/75 text-white border border-white/25 hover:bg-black/90'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${isActive ? 'bg-black' : 'bg-amber-400 animate-pulse'}`}
                    />
                    {hs.label}
                  </button>
                );
              })}

              {activeHotspot && (
                <div className="absolute bottom-5 left-5 max-w-md oasis-glass rounded-2xl p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                    <Sparkles className="h-3.5 w-3.5" /> {activeHotspot.label}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-200">
                    {activeHotspot.detail}
                  </p>
                </div>
              )}
            </div>
          )}

          {lod4Tab === 'floorplan' && item.floorplan && (
            <div className="grid h-full grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-5 p-6 bg-[#070a10] overflow-y-auto oasis-scroll">
              <div className="flex flex-col justify-center rounded-2xl bg-black/55 border border-white/10 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold text-white">{item.floorplan.title}</div>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono-tabular text-[11px] text-amber-300">
                    Click any zone to inspect specs
                  </span>
                </div>
                <svg
                  viewBox="0 0 100 100"
                  className="w-full max-h-[420px] rounded-xl bg-[#0b111c] border border-white/10"
                >
                  {item.floorplan.zones.map((z) => {
                    const active = activeZone?.id === z.id;
                    return (
                      <g
                        key={z.id}
                        onClick={() => setSelectedZoneId(z.id)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={z.x}
                          y={z.y}
                          width={z.w}
                          height={z.h}
                          rx="2.5"
                          fill={active ? 'rgba(245,158,11,0.22)' : 'rgba(255,255,255,0.05)'}
                          stroke={active ? '#f59e0b' : 'rgba(255,255,255,0.22)'}
                          strokeWidth={active ? '1.1' : '0.6'}
                        />
                        <text
                          x={z.x + z.w / 2}
                          y={z.y + z.h / 2 - 2}
                          textAnchor="middle"
                          fill={active ? '#fde68a' : '#e4e4e7'}
                          fontSize={z.w < 24 ? '2.2' : '3.0'}
                          fontWeight="600"
                        >
                          {z.w < 24 ? z.label.split(' ')[0] : z.label}
                        </text>
                        <text
                          x={z.x + z.w / 2}
                          y={z.y + z.h / 2 + 3.5}
                          textAnchor="middle"
                          fill="#a1a1aa"
                          fontSize={z.w < 24 ? '2.0' : '2.4'}
                        >
                          {z.dimensions}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="space-y-4">
                {activeZone && (
                  <div className="oasis-glass rounded-2xl p-5 space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                      Selected Spatial Zone
                    </div>
                    <h3 className="text-lg font-bold text-white">{activeZone.label}</h3>
                    <div className="font-mono-tabular text-xs text-emerald-300">
                      Verified Dimensions: {activeZone.dimensions}
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">{activeZone.highlight}</p>
                  </div>
                )}

                {item.traitPhysics && (
                  <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-2 text-xs">
                    <div className="font-semibold text-white">Verified Physical &amp; Trait Specs</div>
                    <div className="flex justify-between text-zinc-400">
                      <span>Wi-Fi Speed</span>
                      <span className="font-mono-tabular text-sky-300">
                        {item.traitPhysics.wifiMbps} Mbps
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-400">
                      <span>Workspace</span>
                      <span className="text-zinc-200">{item.traitPhysics.workspaceType}</span>
                    </div>
                    <div className="flex justify-between text-zinc-400">
                      <span>Door / Shower Clearance</span>
                      <span className="text-emerald-300">
                        {item.traitPhysics.stepFreeClearanceIn}&quot; ·{' '}
                        {item.traitPhysics.rollInShower ? 'Roll-In Shower' : 'Standard Bath'}
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-400">
                      <span>Pet / Cargo Policy</span>
                      <span className="text-amber-200">{item.traitPhysics.petPolicy}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {lod4Tab === 'policy' && (
            <div className="grid h-full grid-cols-1 lg:grid-cols-2 gap-5 p-6 bg-[#070a10] overflow-y-auto oasis-scroll text-xs">
              <div className="oasis-glass rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between font-semibold text-white">
                  <span className="text-sm">Full Fare Rules &amp; Holding Account Policy</span>
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                </div>
                <p className="text-zinc-300 leading-relaxed">
                  {refundable
                    ? 'Flexible refundable fare: free cancellation up to 48 hours prior to arrival. Temporary 15-minute PNR hold placed before isolated PCI tokenization.'
                    : 'Non-refundable partner rate with lowest guaranteed net margin.'}
                </p>
                {item.ring === 1 && (
                  <div className="rounded-xl bg-amber-950/40 border border-amber-400/35 p-3.5 space-y-1.5 text-amber-200">
                    <div className="font-semibold">Abound 60-Day Holding Account Guardrail</div>
                    <p className="text-[11px] leading-relaxed text-amber-200/90">
                      Cancellations made &lt; 60 days prior to arrival return Club Points to a
                      restricted 60-day Holding Account (120-day for Pinnacle). Maintenance dues
                      reference: ${ABOUND_MAINTENANCE_COST_PER_PT}/pt.
                    </p>
                  </div>
                )}
                <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5">
                  <div className="flex justify-between text-zinc-400">
                    <span>Offline QR Pass</span>
                    <span className="font-mono-tabular text-amber-300">
                      {item.specs.qrPassCode}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Local Taxi Address</span>
                    <span className="text-zinc-200">{item.specs.localTaxiAddress}</span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Concierge Direct</span>
                    <span className="text-zinc-200">
                      {item.liveInventory.conciergeName} ({item.liveInventory.conciergePhone})
                    </span>
                  </div>
                </div>
              </div>

              <div className="oasis-glass rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between font-semibold text-white">
                  <span className="text-sm">TripDock Timeline Fit Preview</span>
                  <Layers className="h-4 w-4 text-amber-300" />
                </div>
                <p className="text-zinc-400">
                  Proposed window: <span className="font-mono-tabular text-white">{checkIn}</span> →{' '}
                  <span className="font-mono-tabular text-white">{checkOut}</span> · {totalGuests}{' '}
                  guests
                </p>
                {tripDock.length === 0 ? (
                  <div className="rounded-xl bg-white/[0.03] border border-dashed border-white/15 p-4 text-zinc-400">
                    No other segments pinned yet — this item will establish your primary TripDock
                    anchor and destination scope.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {tripDock.map((seg) => (
                      <div
                        key={seg.segmentId}
                        className="flex items-center justify-between rounded-xl bg-black/45 border border-white/10 px-3 py-2"
                      >
                        <div>
                          <div className="font-semibold text-white">{seg.title}</div>
                          <div className="text-[11px] text-zinc-400">
                            {seg.checkIn} → {seg.checkOut}
                          </div>
                        </div>
                        <span className="font-mono-tabular text-emerald-300">
                          ${seg.effectiveCost.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="pointer-events-none absolute bottom-5 right-5 z-20">
            <div className="pointer-events-auto flex items-center gap-3 oasis-glass rounded-2xl px-4 py-3">
              <div>
                <div className="text-[11px] text-zinc-400">{tierName}</div>
                <div className="text-lg font-bold font-mono-tabular text-white">
                  ${liveTotal.toLocaleString()}
                  <span className="ml-1.5 text-[11px] font-normal text-emerald-300">
                    Hold {holdFormatted}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onPinOrReserve(true);
                  onClose();
                }}
                className="oasis-amber-btn rounded-xl px-5 py-2.5 text-sm cursor-pointer"
              >
                1-Click Reserve
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
