import React from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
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
import { VERTICAL_LABELS } from '../../data/catalog';
import type { LiveOfferHydrationResult } from '../../../electron/travel/duffelAdapter';
import type { SplitStayComparisonOption } from '../../services/splitStayArbitrage';
import { useScoutBotStore } from '../../services/scoutBotService';
import type {
  AboundTier,
  LayoutRect,
  TravelItem,
  ViewMode,
  VillaLayoutType,
} from '../../types/oasis';

export interface CardLod3WorkbenchProps {
  overlayRef: React.RefObject<HTMLDivElement | null>;
  item: TravelItem;
  rect: LayoutRect | null;
  viewMode: ViewMode;
  effectiveCostMode: boolean;
  advisorBackstageAllowed: boolean;
  neighbors: Array<{ direction: 'prev' | 'next'; item: TravelItem; rect: LayoutRect }>;
  onShiftNeighbor?: (itemId: string) => void;
  liveOffer: LiveOfferHydrationResult | null;
  rateVerified: boolean;
  holdFormatted: string;
  liveTotal: number;
  rawTotal: number;
  advisorCommission: number;
  selectedTierIdx: number;
  setSelectedTierIdx: (idx: number) => void;
  adults: number;
  setAdults: React.Dispatch<React.SetStateAction<number>>;
  childrenCount: number;
  setChildrenCount: React.Dispatch<React.SetStateAction<number>>;
  checkIn: string;
  setCheckIn: (v: string) => void;
  checkOut: string;
  setCheckOut: (v: string) => void;
  refundable: boolean;
  setRefundable: React.Dispatch<React.SetStateAction<boolean>>;
  showVillaArbitrage: boolean;
  memberTier: AboundTier;
  selectedVillaLayout: VillaLayoutType;
  setSelectedVillaLayout: (v: VillaLayoutType) => void;
  splitOptions: SplitStayComparisonOption[];
  selectedSplitOption: 'pure_club_points' | 'same_resort_cash_bridge' | 'bonvoy_weekend_bridge';
  setSelectedSplitOption: (
    v: 'pure_club_points' | 'same_resort_cash_bridge' | 'bonvoy_weekend_bridge',
  ) => void;
  selectedBaggagePrice: number;
  setSelectedBaggagePrice: (v: number) => void;
  rideshareHailed: boolean;
  onHailRideshare: () => void;
  onConciergeAction: (channel: 'voice' | 'sms' | 'email') => void;
  onPinOrReserve: (openCheckoutNotice: boolean) => void;
  onOpenLod4: () => void;
  onClose: () => void;
  onRescopeRegion: () => void;
  lod3ExtraPanel?: React.ReactNode;
}

/**
 * Memoized LOD 3 Liquid-Glass Split Reservation Workbench.
 */
export const CardLod3Workbench = React.memo(function CardLod3Workbench({
  overlayRef,
  item,
  rect,
  viewMode,
  effectiveCostMode,
  advisorBackstageAllowed,
  neighbors,
  onShiftNeighbor,
  liveOffer,
  rateVerified,
  holdFormatted,
  liveTotal,
  rawTotal,
  advisorCommission,
  selectedTierIdx,
  setSelectedTierIdx,
  adults,
  setAdults,
  childrenCount,
  setChildrenCount,
  checkIn,
  setCheckIn,
  checkOut,
  setCheckOut,
  refundable,
  setRefundable,
  showVillaArbitrage,
  memberTier,
  selectedVillaLayout,
  setSelectedVillaLayout,
  splitOptions,
  selectedSplitOption,
  setSelectedSplitOption,
  selectedBaggagePrice,
  setSelectedBaggagePrice,
  rideshareHailed,
  onHailRideshare,
  onConciergeAction,
  onPinOrReserve,
  onOpenLod4,
  onClose,
  onRescopeRegion,
  lod3ExtraPanel,
}: CardLod3WorkbenchProps) {
  const prevNeighbor = neighbors.find((n) => n.direction === 'prev');
  const nextNeighbor = neighbors.find((n) => n.direction === 'next');
  const scoutFinding = useScoutBotStore((s) => s.findingsByItemId[item.id]);

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title} reservation workbench`}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 backdrop-blur-xl p-4 sm:p-6 transition-all duration-300"
      onClick={onClose}
    >
      {prevNeighbor && onShiftNeighbor && (
        <button
          type="button"
          title={`Compare neighbor: ${prevNeighbor.item.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onShiftNeighbor(prevNeighbor.item.id);
          }}
          className="hidden xl:flex items-center gap-1.5 fixed left-4 top-1/2 -translate-y-1/2 z-50 oasis-glass rounded-full px-3 py-2 text-xs text-zinc-200 hover:text-amber-200 hover:border-amber-400/50 transition cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4 text-amber-300" />
          <span className="max-w-[110px] truncate">{prevNeighbor.item.title}</span>
        </button>
      )}

      {nextNeighbor && onShiftNeighbor && (
        <button
          type="button"
          title={`Compare neighbor: ${nextNeighbor.item.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onShiftNeighbor(nextNeighbor.item.id);
          }}
          className="hidden xl:flex items-center gap-1.5 fixed right-4 top-1/2 -translate-y-1/2 z-50 oasis-glass rounded-full px-3 py-2 text-xs text-zinc-200 hover:text-amber-200 hover:border-amber-400/50 transition cursor-pointer"
        >
          <span className="max-w-[110px] truncate">{nextNeighbor.item.title}</span>
          <ChevronRight className="h-4 w-4 text-amber-300" />
        </button>
      )}

      <div
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => {
          if (!(e.ctrlKey || e.metaKey)) {
            e.stopPropagation();
          }
        }}
        className="oasis-glass relative grid w-full max-w-[1060px] max-h-[86vh] grid-cols-1 lg:grid-cols-[1.06fr_1fr] overflow-hidden rounded-[24px]"
      >
        {/* Left: Editorial Media + Spatial Metadata + LOD 4 Launch */}
        <div
          className="relative min-h-[260px] lg:min-h-[560px] flex flex-col justify-between p-5"
          style={{ background: item.fallbackGradient }}
        >
          <img
            src={item.imageUrl}
            alt={item.title}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/95 via-black/38 to-black/45" />

          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-black/65 px-3 py-1 text-[11px] font-semibold text-amber-300 border border-amber-400/35 backdrop-blur-md">
                LOD 3 · Live Workbench
              </span>
              <span className="rounded-full bg-black/60 px-2.5 py-1 text-[11px] text-zinc-200 border border-white/15 backdrop-blur-md">
                {VERTICAL_LABELS[item.vertical]}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenLod4}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-xl border border-white/25 transition cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5 text-amber-300" />
              Spatial Deck (LOD 4)
            </button>
          </div>

          <div className="relative z-10 space-y-3">
            {rect && rect.scoreReasons.length > 0 && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-[11px] font-medium text-amber-200 border border-amber-400/30 backdrop-blur-md">
                <Sparkles className="h-3 w-3 text-amber-300" />
                Why this tile is big: {rect.scoreReasons.join(' · ')}
              </div>
            )}

            <div>
              <h2 className="text-2xl sm:text-[25px] font-bold tracking-tight text-white leading-tight">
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

            {scoutFinding && (
              <div
                data-testid="lod3-scout-verified-banner"
                className="rounded-xl bg-emerald-500/18 border border-emerald-400/45 px-3 py-2 text-[11px] text-emerald-100"
              >
                <div className="font-bold text-emerald-300">
                  <ShieldCheck className="inline h-3.5 w-3.5 mr-1" />
                  {scoutFinding.badgeLabel}
                </div>
                <div className="text-[10.5px] text-zinc-200 mt-0.5">
                  {scoutFinding.detailSummary}
                </div>
              </div>
            )}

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

            {viewMode === 'advisor_pro' && advisorBackstageAllowed && (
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

        {/* Right: Interactive Live Booking Workbench */}
        <div className="oasis-scroll flex flex-col justify-between overflow-y-auto p-5 sm:p-6 bg-zinc-950/60 border-l border-white/10">
          <div className="space-y-4">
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
                      ? `Live Rate Verified · Hold ${holdFormatted} (${liveOffer?.source === 'duffel_v2' ? 'Duffel v2' : 'Live Sandbox'})`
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
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-zinc-300 hover:bg-white/20 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {viewMode === 'on_trip' && (
              <div className="rounded-xl bg-sky-500/10 border border-sky-400/35 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sky-200">
                    Live Turn-by-Turn &amp; Rideshare Hail
                  </span>
                  <span className="font-mono-tabular text-[10.5px] text-amber-300">
                    {item.miniMap?.walkMin ?? 9}m walk · {item.miniMap?.driveMin ?? 14}m car
                  </span>
                </div>
                <div className="rounded-lg bg-black/55 border border-white/10 px-2.5 py-2 text-[11px] text-zinc-300 space-y-1">
                  <div>1. Head north toward {item.specs.localTaxiAddress} (0.2 mi)</div>
                  <div>
                    2. Arrive at main entrance · Show PNR{' '}
                    <strong className="font-mono-tabular text-emerald-300">
                      {item.specs.qrPassCode}
                    </strong>
                  </div>
                  <div className="text-[10px] text-sky-300">
                    Co-Planners GPS: Sarah (4m away) · Marcus (7m away)
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={onHailRideshare}
                    className={`flex-1 rounded-lg px-3 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                      rideshareHailed
                        ? 'bg-emerald-500/25 border border-emerald-400 text-emerald-200'
                        : 'bg-sky-400 hover:bg-sky-300 text-black'
                    }`}
                  >
                    {rideshareHailed
                      ? 'Driver En Route · 4m (Plate HI-OAS7)'
                      : '1-Tap Rideshare / Transfer Hail ($24)'}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenLod4}
                    className="rounded-lg bg-amber-400/20 border border-amber-400/45 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 cursor-pointer"
                  >
                    AR Deck →
                  </button>
                </div>
              </div>
            )}

            {showVillaArbitrage && item.aboundVilla && (
              <div className="rounded-xl bg-amber-400/10 border border-amber-400/35 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-amber-200">
                    Abound Sun–Thu Split-Stay ({memberTier.replace('_', ' ')})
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
                          <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] text-emerald-300 whitespace-nowrap">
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
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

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
                  <div className="font-mono-tabular text-xs font-semibold text-white">
                    {childrenCount}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Decrease children"
                    onClick={() => setChildrenCount((c) => Math.max(0, c - 1))}
                    className="flex h-6 w-6 items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Increase children"
                    onClick={() => setChildrenCount((c) => Math.min(6, c + 1))}
                    className="flex h-6 w-6 items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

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
                  onClick={() => onConciergeAction('voice')}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/18 px-2.5 py-1.5 text-[11px] font-medium text-white transition cursor-pointer"
                >
                  <Phone className="h-3 w-3 text-emerald-400" /> Call
                </button>
                <button
                  type="button"
                  onClick={() => onConciergeAction('sms')}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/18 px-2.5 py-1.5 text-[11px] font-medium text-white transition cursor-pointer"
                >
                  <MessageSquare className="h-3 w-3 text-amber-300" /> SMS
                </button>
              </div>
            </div>

            {lod3ExtraPanel}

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

          <div className="mt-5 space-y-2 pt-3 border-t border-white/10">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onPinOrReserve(false)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 px-4 py-2.5 text-xs font-semibold text-white transition cursor-pointer"
              >
                <Pin className="h-3.5 w-3.5 text-amber-300" /> Pin to Trip
              </button>
              <button
                type="button"
                onClick={() => {
                  onPinOrReserve(true);
                  onClose();
                }}
                className="oasis-amber-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Reserve · ${liveTotal.toLocaleString()}
              </button>
            </div>
            <button
              type="button"
              onClick={onRescopeRegion}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] text-zinc-400 hover:text-amber-300 transition cursor-pointer"
            >
              <Flame className="h-3 w-3" /> Re-scope canvas to {item.region} around this anchor
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
