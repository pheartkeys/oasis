import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  Flame,
  MapPin,
  MessageSquare,
  Minus,
  Phone,
  Pin,
  Plane,
  Plus,
  QrCode,
  ShieldCheck,
  Sparkles,
  Star,
  Thermometer,
  Users,
  X,
} from 'lucide-react';
import { VERTICAL_LABELS } from '../data/catalog';
import { bookingGateway } from '../services/bookingGateway';
import { computeVillaSplitStayArbitrage } from '../services/splitStayArbitrage';
import { useOasisStore } from '../store/oasisStore';
import type { LiveOfferHydrationResult } from '../../electron/travel/duffelAdapter';
import type {
  AboundTier,
  LayoutRect,
  LodLevel,
  TravelItem,
  ViewMode,
  VillaLayoutType,
} from '../types/oasis';

interface MosaicCardProps {
  item: TravelItem;
  rect: LayoutRect;
  lod: LodLevel;
  effectiveCostMode: boolean;
  dimmed: boolean;
  viewMode: ViewMode;
  isPinned: boolean;
  onCardClick: (item: TravelItem, rect: LayoutRect) => void;
}

function MiniSparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const w = 68;
  const h = 20;
  const points = values
    .map((v, i) => {
      const px = (i / (values.length - 1)) * w;
      const py = h - ((v - min) / span) * (h - 4) - 2;
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .join(' ');
  const trendingDown = values[values.length - 1] <= values[0];

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible shrink-0">
      <polyline
        fill="none"
        stroke={trendingDown ? '#34d399' : '#fbbf24'}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
      <circle
        cx={w}
        cy={h - ((values[values.length - 1] - min) / span) * (h - 4) - 2}
        r="2.2"
        fill={trendingDown ? '#34d399' : '#fbbf24'}
      />
    </svg>
  );
}

export const MosaicCard = React.memo(function MosaicCard({
  item,
  rect,
  lod,
  effectiveCostMode,
  dimmed,
  viewMode,
  isPinned,
  onCardClick,
}: MosaicCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const displayPrice = effectiveCostMode ? item.effectiveCost : item.price;
  const savings = item.price - item.effectiveCost;
  const isCompact = rect.width < 190 || rect.height < 145;
  const showLod1 = lod >= 1 && rect.height >= 120;
  const showLod2 = lod >= 2 && rect.width >= 210 && rect.height >= 170;

  return (
    <article
      data-item-id={item.id}
      onClick={(e) => {
        e.stopPropagation();
        onCardClick(item, rect);
      }}
      style={{
        position: 'absolute',
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        background: item.fallbackGradient,
      }}
      className={`group overflow-hidden rounded-[14px] border transition-[opacity,border-color,box-shadow] duration-300 cursor-pointer ${
        dimmed
          ? 'opacity-20 saturate-[0.3] border-white/5'
          : isPinned
            ? 'opacity-100 border-amber-400/70 shadow-[0_0_0_1px_rgba(251,191,36,0.35)]'
            : 'opacity-100 border-white/10 hover:border-amber-300/60 hover:shadow-[0_12px_36px_rgba(0,0,0,0.65)]'
      }`}
    >
      {/* Full-bleed editorial photography */}
      {!imgFailed && (
        <img
          src={item.imageUrl}
          alt={item.title}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.035]"
        />
      )}

      {/* Subtle cinematic dark gradient scrims for guaranteed legibility */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/25" />

      {/* Top micro-bar */}
      <div className="relative z-10 flex items-start justify-between gap-1.5 p-2.5">
        <div className="flex flex-wrap items-center gap-1">
          <span className="rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium tracking-wide text-zinc-200 backdrop-blur-md border border-white/10">
            {VERTICAL_LABELS[item.vertical]}
          </span>
          {item.ring === 1 && (
            <span className="rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-semibold text-black">
              Abound Villa
            </span>
          )}
          {item.ring === 2 && (
            <span className="rounded-full bg-sky-400/85 px-2 py-0.5 text-[10px] font-semibold text-black">
              Bonvoy Bridge
            </span>
          )}
          {item.isSocialImport && (
            <span className="rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-semibold text-black">
              {item.sourceAttribution}
            </span>
          )}
          {isPinned && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-semibold text-black">
              <Pin className="h-2.5 w-2.5" /> Pinned
            </span>
          )}
          {viewMode === 'on_trip' && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md ${
                item.specs.onTripStatus === 'Boarding Soon' ||
                item.specs.onTripStatus === 'Weather Watch'
                  ? 'bg-amber-500/90 text-black'
                  : 'bg-emerald-500/85 text-black'
              }`}
            >
              {item.specs.onTripStatus}
            </span>
          )}
          {viewMode === 'advisor_pro' && (
            <span className="rounded-full bg-violet-500/85 px-2 py-0.5 text-[10px] font-semibold text-white">
              {item.specs.commissionPct}% Comm
            </span>
          )}
        </div>

        {/* Price Pill (LOD 0+) */}
        <div className="shrink-0 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-semibold font-mono-tabular text-white backdrop-blur-md border border-white/15">
          {effectiveCostMode ? '' : '~'}${displayPrice.toLocaleString()}
          {effectiveCostMode && savings > 0 && (
            <span className="ml-1 text-[9px] text-emerald-300">-${savings}</span>
          )}
        </div>
      </div>

      {/* Bottom content stack (adapts cleanly across LOD 0 -> LOD 1 -> LOD 2) */}
      <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-1.5 p-2.5">
        {/* LOD 2: Explainability pill ("Why this tile is big") + Sparkline */}
        {showLod2 && (
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex max-w-[72%] items-center gap-1 truncate rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-medium text-amber-200 border border-amber-400/30 backdrop-blur-md">
              <Sparkles className="h-2.5 w-2.5 shrink-0 text-amber-300" />
              <span className="truncate">{rect.scoreReasons[0]}</span>
            </span>
            <MiniSparkline values={item.specs.priceHistory} />
          </div>
        )}

        {/* Title & Location */}
        <div>
          <h3
            className={`font-semibold leading-tight text-white drop-shadow-sm line-clamp-2 ${
              isCompact ? 'text-[12px]' : rect.width > 340 ? 'text-[16px]' : 'text-[13.5px]'
            }`}
          >
            {item.title}
          </h3>
          {!isCompact && (
            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-300/90">
              <MapPin className="h-3 w-3 shrink-0 text-zinc-400" />
              <span className="truncate">{item.location}</span>
              {viewMode === 'on_trip' && (
                <span className="ml-auto font-mono-tabular text-[10px] text-amber-300">
                  {item.specs.onTripTimeWindow}
                </span>
              )}
            </div>
          )}
        </div>

        {/* LOD 2: Concise summary + Ring 1 $0.8148/pt & Bonvoy Dilution Context */}
        {showLod2 && viewMode !== 'on_trip' && (
          <>
            <p className="line-clamp-2 text-[11px] leading-snug text-zinc-200/85">
              {item.summary}
            </p>
            {item.ring === 1 && item.aboundVilla && (
              <div className="truncate rounded-md bg-amber-950/75 px-2 py-0.5 font-mono-tabular text-[9.5px] text-amber-200 border border-amber-400/30">
                $0.8148/pt dues · Avoid 45:1–75:1 Bonvoy dilution unless expiring
              </div>
            )}
          </>
        )}

        {showLod2 && viewMode === 'on_trip' && (
          <div className="flex items-center justify-between rounded-lg bg-black/65 px-2 py-1.5 border border-white/15">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-emerald-300">Offline QR Ready</div>
              <div className="truncate font-mono-tabular text-[10px] text-zinc-300">
                {item.specs.qrPassCode}
              </div>
            </div>
            <QrCode className="h-5 w-5 shrink-0 text-amber-300" />
          </div>
        )}

        {showLod2 && viewMode === 'advisor_pro' && item.specs.consortiumPerk && (
          <div className="truncate rounded-md bg-violet-950/75 px-2 py-1 text-[10px] text-violet-200 border border-violet-400/25">
            {item.specs.consortiumPerk}
          </div>
        )}

        {/* LOD 1+: Rating, Duration, Weather, Perks */}
        {showLod1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10.5px] text-zinc-200">
            <span className="inline-flex items-center gap-0.5 font-mono-tabular font-medium text-amber-300">
              <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
              {item.rating.toFixed(2)}
            </span>
            <span className="inline-flex items-center gap-0.5 font-mono-tabular text-zinc-300">
              <Plane className="h-2.5 w-2.5 text-zinc-400" />
              {item.durationHours}h
            </span>
            <span className="inline-flex items-center gap-0.5 font-mono-tabular text-zinc-300">
              <Thermometer className="h-2.5 w-2.5 text-zinc-400" />
              {item.avgTempF}°F
            </span>
            {!isCompact &&
              item.perkBadges.slice(0, showLod2 ? 2 : 1).map((perk) => (
                <span
                  key={perk}
                  className="rounded-full bg-white/12 px-1.5 py-0.5 text-[9.5px] font-medium text-zinc-100 backdrop-blur-sm border border-white/10"
                >
                  {perk}
                </span>
              ))}
          </div>
        )}
      </div>
    </article>
  );
});

/**
 * LOD 3 (Liquid-Glass Split Focus Card) & LOD 4 (Immersive 360° Interactive Virtual Tour)
 * Rendered smoothly over a dimmed, depth-of-field blurred backdrop when a card is focused.
 */
export function FocusedLodOverlay() {
  const focusedItemId = useOasisStore((s) => s.focusedItemId);
  const focusedLod = useOasisStore((s) => s.focusedLod);
  const items = useOasisStore((s) => s.items);
  const effectiveCostMode = useOasisStore((s) => s.effectiveCostMode);
  const viewMode = useOasisStore((s) => s.viewMode);
  const tripDna = useOasisStore((s) => s.tripDna);
  const setFocusedItem = useOasisStore((s) => s.setFocusedItem);
  const pinToTrip = useOasisStore((s) => s.pinToTrip);
  const setScopedRegion = useOasisStore((s) => s.setScopedRegion);
  const pushNotification = useOasisStore((s) => s.pushNotification);
  const layout = useOasisStore((s) => s.layout);

  const item = focusedItemId ? items.find((i) => i.id === focusedItemId) ?? null : null;
  const rect = focusedItemId ? layout.rectsById[focusedItemId] : null;

  // LOD 3 Booking State (strictly hydrated on LOD 3+ mount)
  const [selectedTierIdx, setSelectedTierIdx] = useState(0);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [checkIn, setCheckIn] = useState('2027-03-14');
  const [checkOut, setCheckOut] = useState('2027-03-19');
  const [refundable, setRefundable] = useState(true);
  const [liveOffer, setLiveOffer] = useState<LiveOfferHydrationResult | null>(null);
  const [holdRemainingSec, setHoldRemainingSec] = useState(899);
  const [selectedVillaLayout, setSelectedVillaLayout] = useState<VillaLayoutType>('1BR');
  const [selectedSplitOption, setSelectedSplitOption] = useState<
    'pure_club_points' | 'same_resort_cash_bridge' | 'bonvoy_weekend_bridge'
  >('same_resort_cash_bridge');
  const [selectedBaggagePrice, setSelectedBaggagePrice] = useState(0);

  // LOD 4 Panorama State
  const [yawPct, setYawPct] = useState(50);
  const [pitchPct, setPitchPct] = useState(50);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const [fareRulesOpen, setFareRulesOpen] = useState(false);
  const panoDragRef = useRef<{ dragging: boolean; lastX: number; lastY: number }>({
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    if (!item || !focusedLod) return;
    setSelectedTierIdx(0);
    setLiveOffer(null);
    setHoldRemainingSec(899);
    setSelectedBaggagePrice(0);
    setActiveHotspotId(item.hotspots[0]?.id ?? null);

    // Strictly LOD 3+ live hydration with AbortController cancellation on zoom-out
    const controller = new AbortController();
    void bookingGateway
      .hydrateLiveOffers(item, focusedLod, { signal: controller.signal, simulatedLatencyMs: 260 })
      .then((res) => {
        if (res && !controller.signal.aborted) {
          setLiveOffer(res);
          setHoldRemainingSec(Math.max(0, Math.floor((res.holdExpiresAt - Date.now()) / 1000)));
        }
      })
      .catch(() => {
        // Ignored on AbortError during zoom-out
      });

    return () => controller.abort();
  }, [item?.id, focusedLod]);

  useEffect(() => {
    if (!liveOffer) return;
    const t = window.setInterval(() => {
      setHoldRemainingSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [liveOffer]);

  if (!item || !focusedLod) return null;

  const rateVerified = Boolean(liveOffer);
  const formatHold = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  const aboundOverlay = tripDna.partnerOverlays?.find((o) => o.overlayId === 'partner:mvc_abound');
  const memberTier = (aboundOverlay?.memberTier as AboundTier | undefined) ?? 'Executive';
  const showVillaArbitrage = Boolean(
    item.aboundVilla &&
      (tripDna.activeTraits.includes('vacation_ownership') || Boolean(aboundOverlay) || item.ring === 1),
  );
  const layoutMultiplier =
    selectedVillaLayout === 'Studio' ? 0.72 : selectedVillaLayout === '2BR Lock-Off' ? 1.35 : 1.0;
  const splitOptions = showVillaArbitrage
    ? computeVillaSplitStayArbitrage(item, memberTier, layoutMultiplier)
    : [];
  const activeSplit = splitOptions.find((o) => o.id === selectedSplitOption) ?? splitOptions[0];

  const tier = item.liveInventory.tiers[selectedTierIdx] ?? item.liveInventory.tiers[0];
  const baseUnitPrice = (effectiveCostMode ? item.effectiveCost : item.price) + tier.priceDelta + selectedBaggagePrice;
  const refundableFee =
    refundable && item.liveInventory.refundableAvailable
      ? Math.round((baseUnitPrice * item.liveInventory.refundableSurchargePct) / 100)
      : 0;
  const liveTotal = activeSplit ? activeSplit.outOfPocketCash : baseUnitPrice + refundableFee;
  const rawTotal = item.price + tier.priceDelta + selectedBaggagePrice + refundableFee;
  const effectiveTotal = activeSplit
    ? activeSplit.outOfPocketCash
    : item.effectiveCost + tier.priceDelta + selectedBaggagePrice + refundableFee;
  const advisorCommission = Math.round((rawTotal * item.specs.commissionPct) / 100);

  const handlePinOrReserve = (openCheckoutNotice: boolean) => {
    const resolvedTierName = activeSplit
      ? `${selectedVillaLayout} · ${activeSplit.title.split('·')[1]?.trim() ?? tier.name}`
      : tier.name;
    pinToTrip({
      itemId: item.id,
      title: item.title,
      vertical: item.vertical,
      location: item.location,
      region: item.region,
      imageUrl: item.imageUrl,
      tierName: resolvedTierName,
      adults,
      children,
      checkIn,
      checkOut,
      refundable,
      price: rawTotal,
      effectiveCost: effectiveTotal,
      splitStayOption: activeSplit?.id,
      clubPointsUsed: activeSplit?.clubPointsRequired,
      bonvoyPointsUsed: activeSplit?.bonvoyPointsRequired,
    });
    pushNotification({
      title: openCheckoutNotice ? 'Offer Staged in Trip Dock' : 'Pinned to Trip Dock',
      body: `${item.title} (${resolvedTierName}) locked at $${liveTotal.toLocaleString()} for ${adults + children} guests.`,
      channel: 'system',
    });
  };

  const handleConciergeAction = (channel: 'voice' | 'sms') => {
    pushNotification({
      title:
        channel === 'voice'
          ? `Calling ${item.liveInventory.conciergeName}`
          : `SMS Sent to ${item.liveInventory.conciergeName}`,
      body:
        channel === 'voice'
          ? `Tier 1 AI Voice Bridge dialing ${item.liveInventory.conciergePhone} to verify ${tier.name} perks & early check-in...`
          : `Scoped message anchored to ${item.id}: requesting suite preference & arrival transfer details.`,
      channel,
    });
  };

  // LOD 4: Near-fullscreen 360° Interactive Virtual Tour
  if (focusedLod === 4) {
    const activeHotspot = item.hotspots.find((h) => h.id === activeHotspotId) ?? null;
    const headingDeg = Math.round(((yawPct % 100) + 100) % 100 * 3.6);

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-2xl p-3 sm:p-5"
        onClick={() => setFocusedItem(item.id, 3)}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative h-full w-full max-w-[1480px] overflow-hidden rounded-[22px] border border-white/15 bg-zinc-950 shadow-[0_32px_120px_rgba(0,0,0,0.9)]"
        >
          {/* Interactive Panoramic Drag-to-Look Surface */}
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
            className="relative h-full w-full cursor-grab active:cursor-grabbing select-none transition-[background-position] duration-75"
          >
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75" />

            {/* Spatial 360 Hotspots */}
            {item.hotspots.map((hs) => {
              const shiftedX = ((hs.xPct - (yawPct - 50) * 0.85) % 100 + 100) % 100;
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
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium backdrop-blur-xl transition-all ${
                    isActive
                      ? 'bg-amber-400 text-black shadow-[0_0_28px_rgba(245,158,11,0.7)] scale-105'
                      : 'bg-black/70 text-white border border-white/25 hover:bg-black/85'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${isActive ? 'bg-black' : 'bg-amber-400 animate-pulse'}`}
                  />
                  {hs.label}
                </button>
              );
            })}
          </div>

          {/* Top Bar */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-4 sm:p-5">
            <div className="pointer-events-auto flex items-center gap-3 oasis-glass rounded-full px-4 py-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 border border-amber-400/35">
                <Eye className="h-3.5 w-3.5" /> LOD 4 · 360° Virtual Tour
              </span>
              <div className="text-sm font-semibold text-white">{item.title}</div>
              <span className="hidden sm:inline-flex items-center gap-1 font-mono-tabular text-xs text-zinc-400">
                <Compass className="h-3.5 w-3.5 text-amber-300" /> {headingDeg}° · Drag to look
              </span>
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFareRulesOpen((v) => !v)}
                className="oasis-glass rounded-full px-3.5 py-2 text-xs font-medium text-zinc-200 hover:text-white transition"
              >
                {fareRulesOpen ? 'Hide Fare Rules' : 'Fare Rules & Fit'}
              </button>
              <button
                type="button"
                onClick={() => setFocusedItem(item.id, 3)}
                className="oasis-glass rounded-full px-3.5 py-2 text-xs font-medium text-zinc-200 hover:text-white transition"
              >
                Back to LOD 3
              </button>
              <button
                type="button"
                aria-label="Close virtual tour"
                onClick={() => setFocusedItem(null)}
                className="oasis-glass flex h-9 w-9 items-center justify-center rounded-full text-zinc-200 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Active Hotspot Detail Callout + 1-Click Booking Bar */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col sm:flex-row items-end justify-between gap-4 p-5">
            {activeHotspot && (
              <div className="pointer-events-auto max-w-md oasis-glass rounded-2xl p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" /> {activeHotspot.label}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-zinc-200">{activeHotspot.detail}</p>
              </div>
            )}

            <div className="pointer-events-auto flex items-center gap-3 oasis-glass rounded-2xl px-4 py-3">
              <div>
                <div className="text-[11px] text-zinc-400">{tier.name}</div>
                <div className="text-lg font-bold font-mono-tabular text-white">
                  ${liveTotal.toLocaleString()}
                  <span className="ml-1.5 text-[11px] font-normal text-emerald-300">
                    Live Hold Ready
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  handlePinOrReserve(true);
                  setFocusedItem(null);
                }}
                className="oasis-amber-btn rounded-xl px-5 py-2.5 text-sm cursor-pointer"
              >
                1-Click Reserve
              </button>
            </div>
          </div>

          {/* Collapsible Fare Rules Drawer */}
          {fareRulesOpen && (
            <div className="absolute right-5 top-20 z-20 w-80 oasis-glass rounded-2xl p-4 text-xs text-zinc-200 space-y-2.5">
              <div className="flex items-center justify-between font-semibold text-white">
                <span>Fare Rules & Itinerary Fit</span>
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="text-zinc-300 leading-relaxed">
                {refundable
                  ? 'Free cancellation up to 48 hours prior to arrival. Temporary 15-minute PNR hold placed before card capture.'
                  : 'Instant non-refundable partner rate with lowest guaranteed net margin.'}
              </p>
              <div className="rounded-xl bg-white/5 p-2.5 space-y-1 border border-white/10">
                <div className="flex justify-between text-zinc-400">
                  <span>Included Perks</span>
                  <span className="text-zinc-100">{item.perkBadges.slice(0, 2).join(', ')}</span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Max Capacity</span>
                  <span className="text-zinc-100">{item.specs.maxGuests} Guests</span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Offline Pass ID</span>
                  <span className="font-mono-tabular text-amber-300">{item.specs.qrPassCode}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // LOD 3: Elevated Frosted Liquid-Glass Split Focus Card over Depth-of-Field Blurred Mosaic
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title} reservation focus`}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 backdrop-blur-xl p-4 sm:p-6 transition-all duration-300"
      onClick={() => setFocusedItem(null)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className="oasis-glass relative grid w-full max-w-[1040px] max-h-[86vh] grid-cols-1 lg:grid-cols-[1.08fr_1fr] overflow-hidden rounded-[24px]"
      >
        {/* Left: Editorial Media + Spatial Metadata + 360° Launch */}
        <div
          className="relative min-h-[260px] lg:min-h-[560px] flex flex-col justify-between p-5"
          style={{ background: item.fallbackGradient }}
        >
          <img
            src={item.imageUrl}
            alt={item.title}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/95 via-black/35 to-black/45" />

          {/* Top badges */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-black/65 px-3 py-1 text-[11px] font-semibold text-amber-300 border border-amber-400/35 backdrop-blur-md">
                LOD 3 · Live Booking
              </span>
              <span className="rounded-full bg-black/60 px-2.5 py-1 text-[11px] text-zinc-200 border border-white/15 backdrop-blur-md">
                {VERTICAL_LABELS[item.vertical]}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFocusedItem(item.id, 4)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-xl border border-white/25 transition cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5 text-amber-300" />
              Enter 360° Tour (LOD 4)
            </button>
          </div>

          {/* Bottom editorial caption */}
          <div className="relative z-10 space-y-3">
            {rect && rect.scoreReasons.length > 0 && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-[11px] font-medium text-amber-200 border border-amber-400/30 backdrop-blur-md">
                <Sparkles className="h-3 w-3 text-amber-300" />
                Why this tile is big: {rect.scoreReasons.join(' · ')}
              </div>
            )}

            <div>
              <h2 className="text-2xl sm:text-[26px] font-bold tracking-tight text-white leading-tight">
                {item.title}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-300">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-amber-300" /> {item.location}
                </span>
                <span className="inline-flex items-center gap-1 font-mono-tabular text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-amber-300" /> {item.rating.toFixed(2)}
                </span>
                <span className="inline-flex items-center gap-1 font-mono-tabular">
                  <Plane className="h-3.5 w-3.5 text-zinc-400" /> {item.durationHours}h
                </span>
                <span className="inline-flex items-center gap-1 font-mono-tabular">
                  <Thermometer className="h-3.5 w-3.5 text-zinc-400" /> {item.avgTempF}°F
                </span>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-zinc-200/90">{item.summary}</p>

            <div className="flex flex-wrap gap-1.5">
              {item.perkBadges.map((badge) => (
                <span
                  key={badge}
                  className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-zinc-100 border border-white/15 backdrop-blur-md"
                >
                  {badge}
                </span>
              ))}
            </div>

            {viewMode === 'advisor_pro' && (
              <div className="rounded-xl bg-violet-950/80 border border-violet-400/35 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between font-semibold text-violet-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Award className="h-3.5 w-3.5" /> Backstage Advisor Pro HUD
                  </span>
                  <span className="font-mono-tabular text-emerald-300">
                    +{item.specs.commissionPct}% (${advisorCommission.toLocaleString()} comm)
                  </span>
                </div>
                <div className="text-[11px] text-violet-200/85">{item.specs.consortiumPerk}</div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Interactive Live Booking Widget (Internal scroll unlocked at LOD 3+) */}
        <div className="oasis-scroll flex flex-col justify-between overflow-y-auto p-5 sm:p-6 bg-zinc-950/55 border-l border-white/10">
          <div className="space-y-4">
            {/* Header + Live Rate Pulse + Close */}
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      rateVerified ? 'bg-emerald-400' : 'bg-amber-400 animate-ping'
                    }`}
                  />
                  <span className="text-[11px] font-medium text-zinc-300">
                    {rateVerified
                      ? `Live Rate Verified · Hold ${formatHold(holdRemainingSec)} (${liveOffer?.source === 'duffel_v2' ? 'Duffel v2' : 'Live Sandbox'})`
                      : 'Hydrating live supplier offer (LOD 3+ gate)...'}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono-tabular text-white">
                    ${liveTotal.toLocaleString()}
                  </span>
                  {effectiveCostMode && rawTotal > liveTotal && (
                    <span className="text-xs font-mono-tabular text-zinc-400 line-through">
                      ${rawTotal.toLocaleString()}
                    </span>
                  )}
                  <span className="text-xs text-zinc-400">
                    {effectiveCostMode ? 'effective net' : 'total stay / charter'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                aria-label="Close detail card"
                onClick={() => setFocusedItem(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-zinc-300 hover:bg-white/20 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Polymorphic LOD 3 Widget: MVC Abound Sun-Thu Arbitrage & Split-Stay Switcher */}
            {showVillaArbitrage && item.aboundVilla && (
              <div className="rounded-xl bg-amber-400/10 border border-amber-400/35 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-amber-200">
                    Abound Sun–Thu Split-Stay Arbitrage ({memberTier.replace('_', ' ')})
                  </span>
                  <div className="flex items-center gap-1">
                    {item.aboundVilla.villaLayouts.map((vl) => (
                      <button
                        key={vl}
                        type="button"
                        onClick={() => setSelectedVillaLayout(vl)}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-medium whitespace-nowrap cursor-pointer ${
                          selectedVillaLayout === vl
                            ? 'bg-amber-400 text-black'
                            : 'bg-black/40 text-zinc-300 hover:text-white'
                        }`}
                      >
                        {vl}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  {splitOptions.map((opt) => {
                    const active = opt.id === selectedSplitOption;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedSplitOption(opt.id)}
                        className={`w-full rounded-lg p-2 text-left border transition cursor-pointer ${
                          active
                            ? 'bg-black/70 border-amber-400 text-white'
                            : 'bg-black/35 border-white/10 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                          <span>{opt.title}</span>
                          <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] text-emerald-300">
                            {opt.highlightBadge}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-zinc-400">{opt.subtitle}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 font-mono-tabular text-[10.5px]">
                          <span className="text-amber-300">
                            {opt.clubPointsRequired.toLocaleString()} Club pts
                          </span>
                          {opt.bonvoyPointsRequired > 0 && (
                            <span className="text-sky-300">
                              + {opt.bonvoyPointsRequired.toLocaleString()} Bonvoy pts
                            </span>
                          )}
                          <span className="text-emerald-300">
                            ${opt.outOfPocketCash.toLocaleString()} cash/tax
                          </span>
                          <span className="text-zinc-500">
                            (Maint. eq. ${opt.maintenanceOpportunityCost.toLocaleString()})
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Vertical-Specific Baggage Options (Private Jet / Cruise) */}
            {liveOffer?.baggageOptions && liveOffer.baggageOptions.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {liveOffer.baggageOptions.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBaggagePrice(b.price)}
                    className={`rounded-lg px-2.5 py-1 text-[10.5px] border cursor-pointer ${
                      selectedBaggagePrice === b.price
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                        : 'bg-white/[0.04] border-white/10 text-zinc-300'
                    }`}
                  >
                    {b.label} {b.price > 0 ? `(+$${b.price})` : '(Free)'}
                  </button>
                ))}
              </div>
            )}

            {/* Room / Cabin / Aircraft Tier Selector */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Select {item.vertical === 'private_jet' ? 'Aircraft Mission' : 'Suite / Cabin Tier'}
              </div>
              <div className="space-y-2">
                {item.liveInventory.tiers.map((t, idx) => {
                  const selected = idx === selectedTierIdx;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTierIdx(idx)}
                      className={`w-full rounded-xl p-3 text-left transition border cursor-pointer ${
                        selected
                          ? 'bg-amber-400/12 border-amber-400/65 shadow-[0_0_20px_rgba(245,158,11,0.12)]'
                          : 'bg-white/[0.04] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-white">{t.name}</span>
                        <span className="font-mono-tabular text-xs font-semibold text-amber-300">
                          {t.priceDelta === 0
                            ? 'Included'
                            : t.priceDelta > 0
                              ? `+$${t.priceDelta.toLocaleString()}`
                              : `-$${Math.abs(t.priceDelta).toLocaleString()}`}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400">
                        <span>{t.perks.join(' · ')}</span>
                        <span className="text-emerald-300/90">{t.remaining} avail</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dates & Guest Steppers */}
            <div className="grid grid-cols-2 gap-2.5">
              <label className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-zinc-400">
                  <Calendar className="h-3 w-3" /> Check-In
                </span>
                <input
                  type="date"
                  value={checkIn}
                  onChange={(e) => setCheckIn(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-xs font-mono-tabular text-white focus:outline-none"
                />
              </label>
              <label className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-zinc-400">
                  <Calendar className="h-3 w-3" /> Check-Out
                </span>
                <input
                  type="date"
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-xs font-mono-tabular text-white focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex items-center justify-between rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                <div>
                  <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-zinc-400">
                    <Users className="h-3 w-3" /> Adults
                  </div>
                  <div className="font-mono-tabular text-xs font-semibold text-white">{adults}</div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Decrease adults"
                    onClick={() => setAdults((a) => Math.max(1, a - 1))}
                    className="flex h-6 w-6 items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Increase adults"
                    onClick={() => setAdults((a) => Math.min(item.specs.maxGuests, a + 1))}
                    className="flex h-6 w-6 items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">Children</div>
                  <div className="font-mono-tabular text-xs font-semibold text-white">{children}</div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Decrease children"
                    onClick={() => setChildren((c) => Math.max(0, c - 1))}
                    className="flex h-6 w-6 items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Increase children"
                    onClick={() => setChildren((c) => Math.min(6, c + 1))}
                    className="flex h-6 w-6 items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Refundable Toggle */}
            {item.liveInventory.refundableAvailable && (
              <button
                type="button"
                onClick={() => setRefundable((r) => !r)}
                className="flex w-full items-center justify-between rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 text-left hover:border-white/20 cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className={`h-4 w-4 ${refundable ? 'text-emerald-400' : 'text-zinc-500'}`}
                  />
                  <div>
                    <div className="text-xs font-medium text-white">
                      Flexible Refundable Rate (+{item.liveInventory.refundableSurchargePct}%)
                    </div>
                    <div className="text-[10.5px] text-zinc-400">
                      Enables automated Price-Drop Recapture watcher
                    </div>
                  </div>
                </div>
                <div
                  className={`h-5 w-9 rounded-full p-0.5 transition-colors ${
                    refundable ? 'bg-emerald-500' : 'bg-zinc-700'
                  }`}
                >
                  <div
                    className={`h-4 w-4 rounded-full bg-white transition-transform ${
                      refundable ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </div>
              </button>
            )}

            {/* Owner / Concierge Call & Message Bar */}
            <div className="flex items-center justify-between rounded-xl bg-white/[0.03] border border-white/10 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                  Direct Concierge / Host
                </div>
                <div className="truncate text-xs font-medium text-zinc-100">
                  {item.liveInventory.conciergeName}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleConciergeAction('voice')}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/18 px-2.5 py-1.5 text-[11px] font-medium text-white transition cursor-pointer"
                >
                  <Phone className="h-3 w-3 text-emerald-400" /> Call
                </button>
                <button
                  type="button"
                  onClick={() => handleConciergeAction('sms')}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/18 px-2.5 py-1.5 text-[11px] font-medium text-white transition cursor-pointer"
                >
                  <MessageSquare className="h-3 w-3 text-amber-300" /> Message
                </button>
              </div>
            </div>

            {/* On-Trip Offline Pass Preview when in On-Trip Mode */}
            {viewMode === 'on_trip' && (
              <div className="flex items-center justify-between rounded-xl bg-emerald-950/40 border border-emerald-400/30 p-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <Clock className="h-3.5 w-3.5" /> {item.specs.onTripTimeWindow} ·{' '}
                    {item.specs.onTripStatus}
                  </div>
                  <div className="text-[11px] text-zinc-300">{item.specs.localTaxiAddress}</div>
                  <div className="font-mono-tabular text-[11px] text-amber-300">
                    Pass: {item.specs.qrPassCode}
                  </div>
                </div>
                <div className="rounded-lg bg-white p-1.5 text-black">
                  <QrCode className="h-8 w-8" />
                </div>
              </div>
            )}
          </div>

          {/* Primary Actions */}
          <div className="mt-5 space-y-2 pt-3 border-t border-white/10">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handlePinOrReserve(false)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 px-4 py-2.5 text-xs font-semibold text-white transition cursor-pointer"
              >
                <Pin className="h-3.5 w-3.5 text-amber-300" /> Pin to Trip
              </button>
              <button
                type="button"
                onClick={() => {
                  handlePinOrReserve(true);
                  setFocusedItem(null);
                }}
                className="oasis-amber-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Reserve · ${liveTotal.toLocaleString()}
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setScopedRegion(item.region);
                setFocusedItem(null);
                pushNotification({
                  title: `Mosaic Re-Scoped to ${item.region}`,
                  body: `Showing stays, charters & experiences matching ${item.location} dates.`,
                  channel: 'system',
                });
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] text-zinc-400 hover:text-amber-300 transition cursor-pointer"
            >
              <Flame className="h-3 w-3" /> Re-scope canvas to {item.region} around this anchor
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
