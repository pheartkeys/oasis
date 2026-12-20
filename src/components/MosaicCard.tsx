import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Eye,
  Flame,
  Layers,
  MapPin,
  MessageSquare,
  Minus,
  PawPrint,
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
  Wifi,
  X,
} from 'lucide-react';
import { VERTICAL_LABELS } from '../data/catalog';
import type { SalienceDimensionKey, SaliencePolicyVector } from '../intelligence/salienceCompiler';
import { allocateCardWidgets } from '../intelligence/widgetKnapsack';
import {
  deriveAdvisorFinancials,
  formatAttributionChipForAudience,
} from '../services/advisorPartition';
import { bookingGateway } from '../services/bookingGateway';
import { generateDeterministicQrMatrix } from '../services/onTripEngine';
import {
  ABOUND_MAINTENANCE_COST_PER_PT,
  computeVillaSplitStayArbitrage,
} from '../services/splitStayArbitrage';
import { useOasisStore } from '../store/oasisStore';
import { resolveCardLodStage, stageRank, type LodStage } from '../utils/lod';
import type { LiveOfferHydrationResult } from '../../electron/travel/duffelAdapter';
import type {
  AboundTier,
  DateFlexPoint,
  LayoutRect,
  MiniMapAnchorData,
  TravelItem,
  ViewMode,
  VillaLayoutType,
} from '../types/oasis';

interface MosaicCardProps {
  item: TravelItem;
  rect: LayoutRect;
  committedScale: number;
  cameraStage: LodStage;
  effectiveCostMode: boolean;
  dimmed: boolean;
  isFocalDimmed: boolean;
  viewMode: ViewMode;
  isPinned: boolean;
  isWatchlisted: boolean;
  isInCompareTray?: boolean;
  atGridCap?: boolean;
  saliencePolicy?: SaliencePolicyVector;
  hasActivePoll?: boolean;
  advisorBackstageAllowed?: boolean;
  isCuratedPreferred?: boolean;
  onCardClick: (item: TravelItem, rect: LayoutRect) => void;
  onQuickPin: (item: TravelItem) => void;
  onToggleWatchlist: (itemId: string) => void;
  onToggleCompare?: (itemId: string) => void;
  onSteerSalience?: (dimension: SalienceDimensionKey, delta: number, label: string) => void;
  onImplicitSignal?: (dimension: SalienceDimensionKey, direction: number) => void;
  onHoverChange?: (itemId: string | null) => void;
  // Optional multiplayer overlays injected in Phase 3B/3D
  voteSummarySlot?: React.ReactNode;
  threadSlot?: React.ReactNode;
}

function DeterministicQrSvg({ code, sizePx = 46 }: { code: string; sizePx?: number }) {
  const matrix = useMemo(() => generateDeterministicQrMatrix(code, 17), [code]);
  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox="0 0 17 17"
      role="img"
      aria-label={`Scannable QR Pass ${code}`}
      className="rounded bg-white p-0.5 shrink-0"
    >
      {matrix.map((row, r) =>
        row.map((cell, c) =>
          cell ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#09090b" /> : null,
        ),
      )}
    </svg>
  );
}

function Interactive14DaySparkline({
  curve,
  basePrice,
  onScrub,
}: {
  curve: DateFlexPoint[];
  basePrice: number;
  onScrub?: () => void;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  if (curve.length < 2) return null;

  const minP = Math.min(...curve.map((c) => c.price));
  const maxP = Math.max(...curve.map((c) => c.price));
  const span = Math.max(1, maxP - minP);
  const active = hoveredIdx !== null ? curve[hoveredIdx] : null;
  const savings = active ? basePrice - active.price : basePrice - minP;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="rounded-lg bg-black/55 border border-white/10 px-2 py-1.5 space-y-1"
    >
      <div className="flex items-center justify-between text-[10px]">
        <span className="text-zinc-400">
          {active ? active.label : '14-Day Date Flex'}
        </span>
        <span className="font-mono-tabular font-semibold text-emerald-300">
          {active
            ? `$${active.price.toLocaleString()}${savings > 0 ? ` (-$${savings})` : ''}`
            : savings > 0
              ? `Save up to $${savings}`
              : `From $${minP.toLocaleString()}`}
        </span>
      </div>
      <div className="flex items-end gap-[2px] h-7">
        {curve.map((pt, idx) => {
          const pct = 22 + ((pt.price - minP) / span) * 78;
          const isCheapest = pt.price === minP;
          const isHovered = hoveredIdx === idx;
          return (
            <button
              key={pt.offsetDays}
              type="button"
              aria-label={`${pt.label}: $${pt.price}`}
              onMouseEnter={() => {
                setHoveredIdx(idx);
                onScrub?.();
              }}
              onMouseLeave={() => setHoveredIdx(null)}
              style={{ height: `${pct}%` }}
              className={`flex-1 rounded-t-[2px] transition-colors cursor-pointer ${
                isHovered
                  ? 'bg-amber-300'
                  : isCheapest
                    ? 'bg-emerald-400'
                    : 'bg-white/25 hover:bg-white/45'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

function InteractiveMiniVectorMap({ map }: { map: MiniMapAnchorData }) {
  const [mode, setMode] = useState<'walk' | 'transit' | 'drive'>('walk');
  const activeMins =
    mode === 'walk' ? map.walkMin : mode === 'transit' ? map.transitMin : map.driveMin;
  const radius = mode === 'walk' ? 18 : mode === 'transit' ? 28 : 38;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="rounded-lg bg-black/60 border border-white/10 p-2 space-y-1.5"
    >
      <div className="flex items-center justify-between gap-1 text-[10px]">
        <span className="truncate font-medium text-zinc-200">
          {map.centerLabel} · <span className="font-mono-tabular text-amber-300">{activeMins}m</span>
        </span>
        <div className="flex items-center gap-0.5 rounded-full bg-white/10 p-0.5">
          {(['walk', 'transit', 'drive'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-full px-1.5 py-0.5 text-[9px] font-medium capitalize cursor-pointer ${
                mode === m ? 'bg-amber-400 text-black font-semibold' : 'text-zinc-300'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <svg viewBox="0 0 100 44" className="w-full h-11 rounded bg-[#0a0f18] border border-white/5">
        {/* Subtle vector grid roads */}
        <line x1="0" y1="14" x2="100" y2="14" stroke="rgba(255,255,255,0.07)" strokeWidth="0.6" />
        <line x1="0" y1="30" x2="100" y2="30" stroke="rgba(255,255,255,0.07)" strokeWidth="0.6" />
        <line x1="28" y1="0" x2="28" y2="44" stroke="rgba(255,255,255,0.07)" strokeWidth="0.6" />
        <line x1="68" y1="0" x2="68" y2="44" stroke="rgba(255,255,255,0.07)" strokeWidth="0.6" />
        {/* Reachability radius */}
        <circle
          cx={map.anchorX}
          cy={map.anchorY * 0.44}
          r={radius * 0.55}
          fill="rgba(245,158,11,0.12)"
          stroke="rgba(245,158,11,0.55)"
          strokeDasharray="2 2"
          strokeWidth="0.7"
        />
        {/* Route lines to POIs */}
        {map.pois.map((poi) => (
          <g key={poi.name}>
            <line
              x1={map.anchorX}
              y1={map.anchorY * 0.44}
              x2={poi.x}
              y2={poi.y * 0.44}
              stroke="rgba(125,211,252,0.45)"
              strokeWidth="0.7"
            />
            <circle
              cx={poi.x}
              cy={poi.y * 0.44}
              r="2"
              fill={poi.kind === 'transit' ? '#38bdf8' : poi.kind === 'dining' ? '#34d399' : '#c084fc'}
            />
          </g>
        ))}
        {/* Property Anchor Pin */}
        <circle cx={map.anchorX} cy={map.anchorY * 0.44} r="3.2" fill="#f59e0b" />
        <circle cx={map.anchorX} cy={map.anchorY * 0.44} r="1.2" fill="#060709" />
      </svg>
    </div>
  );
}

export const MosaicCard = React.memo(function MosaicCard({
  item,
  rect,
  committedScale,
  cameraStage,
  effectiveCostMode,
  dimmed,
  isFocalDimmed,
  viewMode,
  isPinned,
  isWatchlisted,
  isInCompareTray = false,
  atGridCap = false,
  saliencePolicy,
  hasActivePoll = false,
  advisorBackstageAllowed = false,
  isCuratedPreferred = false,
  onCardClick,
  onQuickPin,
  onToggleWatchlist,
  onToggleCompare,
  onSteerSalience,
  onImplicitSignal,
  onHoverChange,
  voteSummarySlot,
  threadSlot,
}: MosaicCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [photoIdx, setPhotoIdx] = useState(0);
  const dwellTimerRef = useRef<number | null>(null);
  const scrubRecordedRef = useRef(false);

  const gallery = item.galleryUrls && item.galleryUrls.length > 0 ? item.galleryUrls : [item.imageUrl];
  const activePhotoUrl = gallery[photoIdx % gallery.length] ?? item.imageUrl;

  // Native screen-space pixel dimensions (counter-scaled architecture: typography stays 11px-18px crisp!)
  const leftPx = rect.x * committedScale;
  const topPx = rect.y * committedScale;
  const widthPx = rect.width * committedScale;
  const heightPx = rect.height * committedScale;

  // Per-card effective footprint guard prevents clipping on small low-priority tiles
  const cardStage = resolveCardLodStage({
    cameraStage,
    scale: committedScale,
    rectWidth: rect.width,
    rectHeight: rect.height,
    isFocalCard: false,
    atGridCap,
  });
  const rank = stageRank(cardStage);
  const showLod1 = rank >= 1;
  const showLod2A = rank >= 2;
  const showLod2B = rank >= 3;

  // Sub-Card Pixel-Knapsack Solver: packs only the highest utility-per-pixel widgets for active context
  const knapsack = useMemo(() => {
    if (!saliencePolicy || !showLod2A) return null;
    return allocateCardWidgets(widthPx, heightPx, cardStage, item, saliencePolicy, {
      hasActivePoll,
    });
  }, [cardStage, hasActivePoll, heightPx, item, saliencePolicy, showLod2A, widthPx]);

  const hasWidget = (id: Parameters<Set<string>['has']>[0]): boolean => {
    if (!knapsack) return true;
    return knapsack.widgetIds.has(id as never);
  };

  const primaryAttrDimension: SalienceDimensionKey =
    rect.attributions?.[0]?.dimension ?? (item.ring === 1 ? 'pointEfficiency' : 'effectiveCost');

  useEffect(() => {
    return () => {
      if (dwellTimerRef.current !== null) window.clearTimeout(dwellTimerRef.current);
    };
  }, []);

  const displayPrice = effectiveCostMode ? item.effectiveCost : item.price;
  const savings = Math.max(0, item.price - item.effectiveCost);

  const ringBadge =
    item.ring === 1
      ? { label: 'Abound Villa', cls: 'bg-amber-400/90 text-black' }
      : item.ring === 2
        ? { label: 'Bonvoy Bridge', cls: 'bg-sky-400/85 text-black' }
        : { label: 'Open Market', cls: 'bg-white/12 text-zinc-200 border border-white/15' };

  const portfolioPill =
    rect.portfolioRole === 'pareto_contrast'
      ? { label: 'Pareto Contrast', cls: 'bg-indigo-500/85 text-white border border-indigo-300/40' }
      : rect.portfolioRole === 'opportunity_probe'
        ? { label: 'Opportunity', cls: 'bg-teal-400/90 text-black border border-teal-200/40' }
        : null;

  return (
    <article
      data-item-id={item.id}
      data-lod-stage={cardStage}
      data-portfolio-role={rect.portfolioRole ?? 'core_fit'}
      onMouseEnter={() => {
        onHoverChange?.(item.id);
        if (onImplicitSignal && showLod1) {
          if (dwellTimerRef.current !== null) window.clearTimeout(dwellTimerRef.current);
          dwellTimerRef.current = window.setTimeout(() => {
            onImplicitSignal(primaryAttrDimension, 1);
          }, 1500);
        }
      }}
      onMouseLeave={() => {
        onHoverChange?.(null);
        if (dwellTimerRef.current !== null) {
          window.clearTimeout(dwellTimerRef.current);
          dwellTimerRef.current = null;
        }
      }}
      onClick={(e) => {
        e.stopPropagation();
        onCardClick(item, rect);
      }}
      style={{
        position: 'absolute',
        left: `${leftPx}px`,
        top: `${topPx}px`,
        width: `${widthPx}px`,
        height: `${heightPx}px`,
        background: item.fallbackGradient,
      }}
      className={`group overflow-hidden rounded-[14px] border transition-[opacity,border-color,box-shadow,filter] duration-200 cursor-pointer ${
        dimmed
          ? 'opacity-20 saturate-[0.3] border-white/5'
          : isFocalDimmed
            ? 'opacity-45 blur-[2px] border-white/8'
            : isInCompareTray
              ? 'opacity-100 border-sky-400/85 shadow-[0_0_0_1.5px_rgba(56,189,248,0.45)]'
              : isPinned
                ? 'opacity-100 border-amber-400/75 shadow-[0_0_0_1px_rgba(251,191,36,0.35)]'
                : 'opacity-100 border-white/12 hover:border-amber-300/65 hover:shadow-[0_14px_38px_rgba(0,0,0,0.65)]'
      }`}
    >
      {/* Full-bleed editorial photography */}
      {!imgFailed && (
        <img
          src={activePhotoUrl}
          alt={item.title}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      )}

      {/* Cinematic dark readability scrim */}
      <div
        className={`pointer-events-none absolute inset-0 ${
          showLod2B
            ? 'bg-gradient-to-t from-black/95 via-black/72 to-black/35'
            : showLod2A
              ? 'bg-gradient-to-t from-black/92 via-black/55 to-black/30'
              : 'bg-gradient-to-t from-black/88 via-black/28 to-black/25'
        }`}
      />

      {/* Card Foreground Flex Column (guarantees top bar and bottom stack never overlap on compact cards) */}
      <div className="relative z-10 flex h-full w-full flex-col justify-between p-2.5 gap-1.5 min-h-0">
        {/* TOP GROUP: Badges + Price + Filmstrip */}
        <div className="flex flex-col gap-1.5 shrink-0">
          {/* TOP BAR (Native 11px-12px screen-space typography) */}
          <div className="flex items-start justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1 min-w-0">
              <span className="rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium tracking-wide text-zinc-200 backdrop-blur-md border border-white/10">
                {VERTICAL_LABELS[item.vertical]}
              </span>
              {showLod1 && (
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${ringBadge.cls}`}>
                  {ringBadge.label}
                </span>
              )}
              {showLod1 && portfolioPill && (
                <span
                  data-testid="portfolio-role-pill"
                  className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${portfolioPill.cls}`}
                >
                  {portfolioPill.label}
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
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    item.specs.onTripStatus === 'Boarding Soon' ||
                    item.specs.onTripStatus === 'Weather Watch'
                      ? 'bg-amber-500/90 text-black'
                      : 'bg-emerald-500/85 text-black'
                  }`}
                >
                  {item.specs.onTripStatus}
                </span>
              )}
              {viewMode === 'advisor_pro' && advisorBackstageAllowed && (
                <span
                  data-testid="advisor-backstage-badge"
                  className="rounded-full bg-violet-500/90 px-2 py-0.5 text-[10px] font-semibold text-white"
                >
                  {(() => {
                    const fin = deriveAdvisorFinancials(item);
                    const commAmt = Math.round((fin.grossClientRate * fin.commissionPercent) / 100);
                    return `${fin.commissionPercent}% Comm · +$${commAmt} · ${fin.gdsBookingClass}`;
                  })()}
                </span>
              )}
              {viewMode === 'advisor_pro' && !advisorBackstageAllowed && (
                <span
                  data-testid="client-frontstage-perk-badge"
                  className="rounded-full bg-emerald-500/85 px-2 py-0.5 text-[10px] font-semibold text-black"
                >
                  {deriveAdvisorFinancials(item).clientConsortiumPerks[1] ?? 'VIP Consortium Perks'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {/* LOD 1, 2A, 2B: + Compare Toggle Pill */}
              {showLod1 && onToggleCompare && (
                <button
                  type="button"
                  aria-label={
                    isInCompareTray
                      ? `Remove ${item.title} from compare`
                      : `Add ${item.title} to compare`
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleCompare(item.id);
                  }}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md border transition cursor-pointer ${
                    isInCompareTray
                      ? 'bg-sky-400 text-black border-sky-300 shadow-[0_0_12px_rgba(56,189,248,0.45)]'
                      : 'bg-black/60 text-zinc-200 border-white/15 hover:border-sky-400/70 hover:text-sky-200'
                  }`}
                >
                  <ArrowLeftRight className="h-2.5 w-2.5" />
                  <span>{isInCompareTray ? 'Comparing' : '+ Compare'}</span>
                </button>
              )}

              {/* LOD 1+: 1-Tap Watchlist Toggle */}
              {showLod1 && (
                <button
                  type="button"
                  aria-label={isWatchlisted ? `Remove ${item.title} from watchlist` : `Watchlist ${item.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleWatchlist(item.id);
                  }}
                  className={`flex h-6 w-6 items-center justify-center rounded-full backdrop-blur-md border transition cursor-pointer ${
                    isWatchlisted
                      ? 'bg-amber-400 text-black border-amber-300'
                      : 'bg-black/60 text-zinc-200 border-white/15 hover:border-amber-300/60'
                  }`}
                >
                  <Bookmark className={`h-3 w-3 ${isWatchlisted ? 'fill-black' : ''}`} />
                </button>
              )}

              {/* Price Pill (LOD 0+) */}
              <div className="rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-semibold font-mono-tabular text-white backdrop-blur-md border border-white/15">
                {effectiveCostMode ? '' : '~'}${displayPrice.toLocaleString()}
                {effectiveCostMode && savings > 0 && (
                  <span className="ml-1 text-[9.5px] text-emerald-300">-${savings}</span>
                )}
              </div>
            </div>
          </div>

          {/* LOD 2A+: Knapsack-gated Interactive 4-Photo Scrubbable Filmstrip Controls */}
          {showLod2A && gallery.length > 1 && heightPx >= 260 && hasWidget('ScrubbablePhotoStrip') && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-between gap-1.5"
            >
              <div className="flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 backdrop-blur-md border border-white/10">
                {gallery.slice(0, 4).map((url, idx) => (
                  <button
                    key={url}
                    type="button"
                    aria-label={`View photo ${idx + 1} of ${item.title}`}
                    onMouseEnter={() => setPhotoIdx(idx)}
                    onClick={() => setPhotoIdx(idx)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      photoIdx === idx ? 'w-5 bg-amber-400' : 'w-2 bg-white/40 hover:bg-white/75'
                    }`}
                  />
                ))}
                <span className="ml-1 font-mono-tabular text-[9.5px] text-zinc-300">
                  {photoIdx + 1}/{Math.min(4, gallery.length)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onQuickPin(item)}
                className="inline-flex items-center gap-1 rounded-full bg-amber-400/90 hover:bg-amber-300 px-2.5 py-0.5 text-[10px] font-semibold text-black shadow-sm transition cursor-pointer"
              >
                <Pin className="h-2.5 w-2.5" /> Quick Pin
              </button>
            </div>
          )}
        </div>

        {/* BOTTOM PROGRESSIVE CONTENT STACK (Crisp 11px-16px screen-space typography, adaptive to card height) */}
        <div className="flex flex-col gap-1.5 min-h-0 overflow-hidden">
        {/* LOD 2A+: 1-Tap Attribution Steering Bar ("Why this tile is big" + / x nudges) */}
        {showLod2A && hasWidget('AttributionSteeringBar') && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-wrap items-center gap-1"
          >
            {(rect.attributions && rect.attributions.length > 0
              ? rect.attributions.slice(0, showLod2B ? 2 : 1)
              : [
                  {
                    key: 'fallback-attr',
                    label: rect.scoreReasons[0] ?? 'Top Goal Fit',
                    dimension: primaryAttrDimension,
                    weightShare: 0.5,
                  },
                ]
            ).map((rawChip) => {
              const chip =
                viewMode === 'advisor_pro'
                  ? formatAttributionChipForAudience(
                      rawChip,
                      advisorBackstageAllowed,
                      isCuratedPreferred,
                      item,
                    )
                  : rawChip;
              return (
              <span
                key={chip.key}
                data-testid={`attr-chip-${chip.dimension}`}
                className="inline-flex max-w-full items-center gap-1 rounded-full bg-amber-400/18 pl-2 pr-1 py-0.5 text-[10px] font-medium text-amber-200 border border-amber-400/35 backdrop-blur-md"
              >
                <Sparkles className="h-2.5 w-2.5 shrink-0 text-amber-300" />
                <span className="truncate max-w-[140px]">{chip.label}</span>
                {onSteerSalience && (
                  <span className="inline-flex items-center gap-0.5 border-l border-amber-400/30 pl-1 ml-0.5">
                    <button
                      type="button"
                      title={`Boost ${chip.label} (+0.15)`}
                      aria-label={`Boost ${chip.dimension}`}
                      onClick={() => onSteerSalience(chip.dimension, 0.15, chip.label)}
                      className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-500/30 hover:bg-emerald-400 text-emerald-100 hover:text-black transition cursor-pointer"
                    >
                      <Plus className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      title={`De-emphasize ${chip.label} (-0.15)`}
                      aria-label={`De-emphasize ${chip.dimension}`}
                      onClick={() => onSteerSalience(chip.dimension, -0.15, chip.label)}
                      className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-rose-500/30 hover:bg-rose-400 text-rose-100 hover:text-black transition cursor-pointer"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                )}
              </span>
              );
            })}
          </div>
        )}

        {/* Title & Location (crisp screen-space 12px-16px — never scales wildly!) */}
        <div>
          <h3
            className={`font-semibold leading-tight text-white drop-shadow-sm line-clamp-2 ${
              showLod2B ? 'text-[16px]' : showLod2A ? 'text-[14.5px]' : showLod1 ? 'text-[13px]' : 'text-[11.5px]'
            }`}
          >
            {item.title}
          </h3>
          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-300/90">
            <MapPin className="h-3 w-3 shrink-0 text-zinc-400" />
            <span className="truncate">{item.location}</span>
            {viewMode === 'on_trip' && (
              <span className="ml-auto font-mono-tabular text-[10px] text-amber-300">
                {item.specs.onTripTimeWindow}
              </span>
            )}
          </div>
        </div>

        {/* LOD 1+: Rating, Flight Duration, Temp, Top 2 Perk Pills + Optional Vote/Thread Badges */}
        {showLod1 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-200">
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
            {item.perkBadges.slice(0, 2).map((perk) => (
              <span
                key={perk}
                className="rounded-full bg-white/12 px-1.5 py-0.5 text-[9.5px] font-medium text-zinc-100 border border-white/10"
              >
                {perk}
              </span>
            ))}
          </div>
        )}

        {/* Optional Multiplayer Vote & Knapsack-Gated Thread/Poll Slots (Phases 3B / 3D / 3G) */}
        {voteSummarySlot}
        {(!showLod2B || hasWidget('InlineMicroPoll')) && threadSlot}

        {/* LOD 2A+: 2-line editorial summary + Knapsack-Gated Interactive 14-day Date-Flex Sparkline */}
        {showLod2A && viewMode !== 'on_trip' && (!showLod2B || heightPx >= 480) && (
          <p className="line-clamp-2 text-[11.5px] leading-snug text-zinc-200/90">
            {item.summary}
          </p>
        )}

        {/* LOD 2A+: On-Trip Knapsack Execution Widgets (Countdown/ETA, Scannable SVG QR Pass, Taxi Show-Card, Allergy Card, MVC Utility) */}
        {showLod2A && viewMode === 'on_trip' && (
          <div onClick={(e) => e.stopPropagation()} className="space-y-1.5">
            {hasWidget('LiveCountdownEtaRow') && (
              <div className="flex items-center justify-between rounded-lg bg-amber-500/18 border border-amber-400/40 px-2 py-1 text-[10px]">
                <span className="font-mono-tabular font-bold text-amber-200">
                  T-{item.specs.onTripCountdownMin}m · {item.specs.onTripTimeWindow}
                </span>
                <span className="font-mono-tabular text-sky-200">
                  {item.miniMap?.walkMin ?? 9}m walk · {item.avgTempF}°F
                </span>
              </div>
            )}

            {hasWidget('ScannableQrPassWidget') && (
              <div
                data-testid="ontrip-qr-pass"
                className="flex items-center justify-between gap-2 rounded-lg bg-black/75 px-2.5 py-1.5 border border-emerald-400/40"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[10px] font-semibold text-emerald-300">
                    Offline Scannable Pass · PNR
                  </div>
                  <div className="truncate font-mono-tabular text-[11px] font-bold text-white">
                    {item.specs.qrPassCode}
                  </div>
                  <div className="truncate text-[9.5px] text-zinc-400">
                    {item.ring === 1 ? 'Villa Key · Wi-Fi Ready' : 'Gate / Digital Key Cached'}
                  </div>
                </div>
                <DeterministicQrSvg code={item.specs.qrPassCode} sizePx={44} />
              </div>
            )}

            {showLod2B && hasWidget('LocalLanguageTaxiCard') && (
              <div
                data-testid="ontrip-taxi-card"
                className="rounded-lg bg-zinc-950/90 border border-white/18 px-2.5 py-1.5 space-y-0.5"
              >
                <div className="flex items-center justify-between text-[9.5px] text-amber-300 font-semibold">
                  <span>Local-Language Driver Show-Card</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        void navigator.clipboard.writeText(item.specs.localTaxiAddress).catch(() => {});
                      }
                    }}
                    className="rounded bg-white/10 hover:bg-amber-400 hover:text-black px-1.5 py-0.5 text-[9px] text-zinc-200 cursor-pointer"
                  >
                    Copy
                  </button>
                </div>
                <div className="truncate text-[11.5px] font-bold text-white">
                  {item.specs.localTaxiAddress}
                </div>
              </div>
            )}

            {showLod2B && hasWidget('MultilingualAllergyCard') && (
              <div
                data-testid="ontrip-allergy-card"
                className="rounded-lg bg-rose-950/70 border border-rose-400/50 px-2 py-1 text-[9.5px] text-rose-100"
              >
                <strong className="text-rose-200">Chef Allergy Card:</strong> Severe Peanut/Nut Free · Separate Prep (無落花生 / SIN NUECES)
              </div>
            )}

            {showLod2B && item.ring === 1 && item.aboundVilla && hasWidget('MvcVillaUtilityNote') && (
              <div className="rounded-lg bg-amber-950/60 border border-amber-400/40 px-2 py-1 text-[9.5px] text-amber-100">
                <strong>MVC Villa Utility:</strong> Full kitchen · In-unit W/D · Free owner parking
              </div>
            )}
          </div>
        )}

        {showLod2A && item.dateFlexCurve && hasWidget('DateFlexSparkline') && (
          <Interactive14DaySparkline
            curve={item.dateFlexCurve}
            basePrice={item.price}
            onScrub={() => {
              if (!scrubRecordedRef.current && onImplicitSignal) {
                scrubRecordedRef.current = true;
                onImplicitSignal('effectiveCost', 1);
              }
            }}
          />
        )}

        {/* LOD 2A/2B: Knapsack-Gated MVC Split-Stay Pill */}
        {showLod2A && item.ring === 1 && item.aboundVilla && hasWidget('MvcSplitStayPill') && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-500/18 border border-amber-400/40 px-2 py-1 text-[10px] text-amber-100">
            <span className="font-semibold">
              Sun–Thu {item.aboundVilla.sunThuPtsPerNight} vs Fri–Sat {item.aboundVilla.friSatPtsPerNight} pts/nt
            </span>
            <span className="font-mono-tabular text-amber-300">
              ${ABOUND_MAINTENANCE_COST_PER_PT}/pt
            </span>
          </div>
        )}

        {/* LOD 2B: Knapsack-Packed Micro-Widgets (Mini Map, Dual Valuation, Trait Physics, Equity/Spread) */}
        {showLod2B && (
          <div className="space-y-1.5 pt-0.5">
            {item.miniMap && hasWidget('MiniNeighborhoodMap') && (
              <InteractiveMiniVectorMap map={item.miniMap} />
            )}

            {/* Dual Valuation Mini-Ledger */}
            {hasWidget('DualValuationLedger') && (
              <div className="rounded-lg bg-black/65 border border-white/10 px-2.5 py-1.5 text-[10.5px]">
                {item.ring === 1 && item.aboundVilla ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-amber-200 font-medium">
                      FIFO Burn · 5-Nt Sun–Thu Arbitrage
                    </span>
                    <span className="font-mono-tabular text-emerald-300 font-semibold">
                      Net ${item.effectiveCost.toLocaleString()}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400">
                      Cash <span className="font-mono-tabular text-zinc-200">${item.price.toLocaleString()}</span>
                    </span>
                    <span className="font-mono-tabular font-semibold text-emerald-300">
                      Net ${item.effectiveCost.toLocaleString()} (-${savings.toLocaleString()})
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Knapsack-Gated Multi-Origin Spread / Villa Bedroom Equity Badges */}
            {(hasWidget('MultiOriginSpreadBadge') || hasWidget('VillaBedroomEquityBadge')) && (
              <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                {hasWidget('MultiOriginSpreadBadge') && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 border border-indigo-400/35 px-2 py-0.5 text-indigo-200">
                    <Plane className="h-2.5 w-2.5" /> Multi-Origin Sync ≤90m
                  </span>
                )}
                {hasWidget('VillaBedroomEquityBadge') && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/18 border border-amber-400/35 px-2 py-0.5 text-amber-200">
                    <Users className="h-2.5 w-2.5" /> Fair Bedroom Equity Split
                  </span>
                )}
              </div>
            )}

            {/* Trait Physics Verification Badges */}
            {item.traitPhysics && hasWidget('TraitPhysicsRow') && (
              <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 border border-sky-400/30 px-2 py-0.5 text-sky-200">
                  <Wifi className="h-2.5 w-2.5" /> {item.traitPhysics.wifiMbps} Mbps
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-emerald-200">
                  <ShieldCheck className="h-2.5 w-2.5" />{' '}
                  {item.traitPhysics.rollInShower
                    ? `${item.traitPhysics.stepFreeClearanceIn}" Roll-In`
                    : `${item.traitPhysics.stepFreeClearanceIn}" Step-Free`}
                </span>
                {item.traitPhysics.petMaxLbs > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 text-amber-200">
                    <PawPrint className="h-2.5 w-2.5" /> {item.traitPhysics.petPolicy}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
        </div>
      </div>
    </article>
  );
});

interface FocusedLodOverlayProps {
  neighbors?: Array<{ direction: 'prev' | 'next'; item: TravelItem; rect: LayoutRect }>;
  onShiftNeighbor?: (itemId: string) => void;
  onContinuousZoomWheel?: (e: WheelEvent) => void;
  lod3ExtraPanel?: (item: TravelItem) => React.ReactNode;
  onConciergeTrigger?: (item: TravelItem, channel: 'voice' | 'sms' | 'email') => void;
}

/**
 * LOD 3 (Liquid-Glass Split Focus Workbench) & LOD 4 (3-Tab Spatial Inspection Deck)
 * Supports continuous Z-zoom in/out peel-back AND lateral neighbor shifting.
 */
export function FocusedLodOverlay({
  neighbors = [],
  onShiftNeighbor,
  onContinuousZoomWheel,
  lod3ExtraPanel,
  onConciergeTrigger,
}: FocusedLodOverlayProps) {
  const focusedItemId = useOasisStore((s) => s.focusedItemId);
  const focusedLod = useOasisStore((s) => s.focusedLod);
  const items = useOasisStore((s) => s.items);
  const effectiveCostMode = useOasisStore((s) => s.effectiveCostMode);
  const viewMode = useOasisStore((s) => s.viewMode);
  const tripDna = useOasisStore((s) => s.tripDna);
  const tripDock = useOasisStore((s) => s.tripDock);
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

  // LOD 4 3-Tab Spatial Inspection Deck State
  const [lod4Tab, setLod4Tab] = useState<'tour360' | 'floorplan' | 'policy'>('tour360');
  const [onTripLod4Tab, setOnTripLod4Tab] = useState<'ar' | 'vendor' | 'rebook'>('ar');
  const [rideshareHailed, setRideshareHailed] = useState(false);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [yawPct, setYawPct] = useState(50);
  const [pitchPct, setPitchPct] = useState(50);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const panoDragRef = useRef<{ dragging: boolean; lastX: number; lastY: number }>({
    dragging: false,
    lastX: 0,
    lastY: 0,
  });
  const focusedOverlayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = focusedOverlayRef.current;
    if (!el || !focusedItemId || !focusedLod || !onContinuousZoomWheel) return;
    const onNativeWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        onContinuousZoomWheel(e);
      }
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [focusedItemId, focusedLod, onContinuousZoomWheel]);

  useEffect(() => {
    if (!item || !focusedLod) return;
    setSelectedTierIdx(0);
    setLiveOffer(null);
    setHoldRemainingSec(899);
    setSelectedBaggagePrice(0);
    setActiveHotspotId(item.hotspots[0]?.id ?? null);
    setSelectedZoneId(item.floorplan?.zones[0]?.id ?? null);

    // Strictly LOD 3+ live hydration with AbortController cancellation on zoom-out
    const controller = new AbortController();
    void bookingGateway
      .hydrateLiveOffers(item, focusedLod, { signal: controller.signal, simulatedLatencyMs: 220 })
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

  const activeZone = useMemo(
    () => item?.floorplan?.zones.find((z) => z.id === selectedZoneId) ?? item?.floorplan?.zones[0] ?? null,
    [item, selectedZoneId],
  );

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
  const baseUnitPrice =
    (effectiveCostMode ? item.effectiveCost : item.price) + tier.priceDelta + selectedBaggagePrice;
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

  const handleConciergeAction = (channel: 'voice' | 'sms' | 'email') => {
    if (onConciergeTrigger) {
      onConciergeTrigger(item, channel);
      return;
    }
    pushNotification({
      title:
        channel === 'voice'
          ? `Calling ${item.liveInventory.conciergeName}`
          : channel === 'email'
            ? `Drafted Concierge Email`
            : `SMS Sent to ${item.liveInventory.conciergeName}`,
      body:
        channel === 'voice'
          ? `Tier 1 AI Voice Bridge dialing ${item.liveInventory.conciergePhone} to verify ${tier.name} perks & early check-in...`
          : `Scoped message anchored to ${item.id}: requesting suite preference & arrival transfer details.`,
      channel: channel === 'email' ? 'system' : channel,
    });
  };

  // LOD 4: Near-fullscreen 3-Tab Spatial Inspection Deck (or On-Trip Execution Deck when viewMode === 'on_trip')
  if (focusedLod === 4 && viewMode === 'on_trip') {
    return (
      <div
        ref={focusedOverlayRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${item.title} LOD 4 On-Trip Execution Deck`}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-2xl p-3 sm:p-5"
        onClick={() => setFocusedItem(item.id, 3)}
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
              onClick={() => setFocusedItem(item.id, 3)}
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
                  <span className="text-zinc-300">Offline Pass: <strong className="font-mono-tabular text-emerald-300">{item.specs.qrPassCode}</strong></span>
                  <span className="text-sky-200">Sarah 4m ahead · Marcus 7m behind</span>
                </div>
              </div>
            )}

            {onTripLod4Tab === 'vendor' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="oasis-glass rounded-2xl p-5 space-y-3">
                  <div className="text-sm font-semibold text-white">Live Vendor &amp; Hold-Queue Bridge</div>
                  <p className="text-xs text-zinc-400">
                    Direct concierge line to {item.liveInventory.conciergeName} ({item.liveInventory.conciergePhone}). Tier 1 AI can wait on hold and warm-transfer when a human answers.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleConciergeAction('voice')}
                      className="oasis-amber-btn rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
                    >
                      Hold Queue + Warm Transfer
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConciergeAction('sms')}
                      className="rounded-xl bg-white/10 hover:bg-white/20 px-4 py-2 text-xs text-white cursor-pointer"
                    >
                      Send Live Arrival SMS
                    </button>
                  </div>
                </div>
                <div className="oasis-glass rounded-2xl p-5 space-y-2 text-xs">
                  <div className="font-semibold text-white">Offline Scannable Pass &amp; Driver Card</div>
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-black/60 p-3 border border-white/10">
                    <div className="space-y-1">
                      <div className="font-mono-tabular text-sm font-bold text-emerald-300">{item.specs.qrPassCode}</div>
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
                  <div className="text-sm font-semibold text-white">Instant Self-Service Rebooking</div>
                  <p className="text-zinc-400">
                    Live backup slots verified for {item.location}. Any paid fare delta enforces Tier 3 human confirmation before capture.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      handlePinOrReserve(true);
                      setFocusedItem(null);
                    }}
                    className="oasis-amber-btn rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    Stage Backup Re-Accommodation
                  </button>
                </div>
                <div className="oasis-glass rounded-2xl p-5 space-y-2">
                  <div className="text-sm font-semibold text-white">Offline Receipt &amp; Folio Vault</div>
                  <div className="flex justify-between text-zinc-300 border-b border-white/10 pb-1.5">
                    <span>Confirmation / PNR</span>
                    <span className="font-mono-tabular text-amber-300">{item.specs.qrPassCode}</span>
                  </div>
                  <div className="flex justify-between text-zinc-300 border-b border-white/10 pb-1.5">
                    <span>Net Authorized Amount</span>
                    <span className="font-mono-tabular text-emerald-300">${liveTotal.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Refundable Protection</span>
                    <span>{item.liveInventory.refundableAvailable ? 'Active · Free Cancel' : 'Standard Rules'}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // LOD 4: Near-fullscreen 3-Tab Spatial Inspection Deck
  if (focusedLod === 4) {
    const activeHotspot = item.hotspots.find((h) => h.id === activeHotspotId) ?? null;
    const headingDeg = Math.round((((yawPct % 100) + 100) % 100) * 3.6);

    return (
      <div
        ref={focusedOverlayRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${item.title} LOD 4 Spatial Inspection Deck`}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 backdrop-blur-2xl p-3 sm:p-5"
        onClick={() => setFocusedItem(item.id, 3)}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative flex h-full w-full max-w-[1460px] flex-col overflow-hidden rounded-[22px] border border-white/15 bg-zinc-950 shadow-[0_32px_120px_rgba(0,0,0,0.9)]"
        >
          {/* Top Bar + 3-Tab Switcher */}
          <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/75 px-4 py-3 backdrop-blur-xl">
            <div className="flex items-center gap-3 min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 border border-amber-400/35 shrink-0">
                <Eye className="h-3.5 w-3.5" /> LOD 4 · Spatial Deck
              </span>
              <div className="truncate text-sm font-semibold text-white">{item.title}</div>
            </div>

            {/* 3-Tab Switcher */}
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
                onClick={() => setFocusedItem(item.id, 3)}
                className="oasis-glass rounded-full px-3 py-1.5 text-xs font-medium text-zinc-200 hover:text-white cursor-pointer"
              >
                Back to LOD 3
              </button>
              <button
                type="button"
                aria-label="Close spatial inspection deck"
                onClick={() => setFocusedItem(null)}
                className="oasis-glass flex h-8 w-8 items-center justify-center rounded-full text-zinc-200 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Tab Body */}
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

                {/* Spec-Inspection Spatial Hotspots */}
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
                  <svg viewBox="0 0 100 100" className="w-full max-h-[420px] rounded-xl bg-[#0b111c] border border-white/10">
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
                    Proposed window: <span className="font-mono-tabular text-white">{checkIn}</span>{' '}
                    → <span className="font-mono-tabular text-white">{checkOut}</span> ·{' '}
                    {adults + children} guests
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

            {/* Persistent Bottom 1-Click Hold / Reserve Bar */}
            <div className="pointer-events-none absolute bottom-5 right-5 z-20">
              <div className="pointer-events-auto flex items-center gap-3 oasis-glass rounded-2xl px-4 py-3">
                <div>
                  <div className="text-[11px] text-zinc-400">{tier.name}</div>
                  <div className="text-lg font-bold font-mono-tabular text-white">
                    ${liveTotal.toLocaleString()}
                    <span className="ml-1.5 text-[11px] font-normal text-emerald-300">
                      Hold {formatHold(holdRemainingSec)}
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
          </div>
        </div>
      </div>
    );
  }

  // LOD 3: Elevated Frosted Liquid-Glass Split Workbench + Lateral Neighbor Shift Controls
  const prevNeighbor = neighbors.find((n) => n.direction === 'prev');
  const nextNeighbor = neighbors.find((n) => n.direction === 'next');

  return (
    <div
      ref={focusedOverlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title} reservation workbench`}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 backdrop-blur-xl p-4 sm:p-6 transition-all duration-300"
      onClick={() => setFocusedItem(null)}
    >
      {/* Lateral Neighbor Shifting Pill (Left) */}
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

      {/* Lateral Neighbor Shifting Pill (Right) */}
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
              onClick={() => setFocusedItem(item.id, 4)}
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

        {/* Right: Interactive Live Booking Workbench (Internal scroll unlocked strictly at LOD 3+) */}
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

            {/* Phase 4A On-Trip LOD 3 Panel: Live Turn-by-Turn Route Preview + 1-Tap Rideshare Hail + Co-Planner GPS */}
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
                  <div>2. Arrive at main entrance · Show PNR <strong className="font-mono-tabular text-emerald-300">{item.specs.qrPassCode}</strong></div>
                  <div className="text-[10px] text-sky-300">Co-Planners GPS: Sarah (4m away) · Marcus (7m away)</div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRideshareHailed(true);
                      pushNotification({
                        title: 'Rideshare Dispatched (Simulated)',
                        body: `Black SUV (Plate HI-OAS7) arriving in 4 min for ${item.title}.`,
                        channel: 'system',
                      });
                    }}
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
                    onClick={() => setFocusedItem(item.id, 4, 'click')}
                    className="rounded-lg bg-amber-400/20 border border-amber-400/45 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 cursor-pointer"
                  >
                    AR Deck →
                  </button>
                </div>
              </div>
            )}

            {/* Polymorphic LOD 3 Widget: MVC Abound Sun-Thu Arbitrage & Split-Stay Switcher */}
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

            {/* Vertical-Specific Baggage Options */}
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

            {/* Direct Concierge Call / SMS / Email Bar */}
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
                  <MessageSquare className="h-3 w-3 text-amber-300" /> SMS
                </button>
              </div>
            </div>

            {/* Extra LOD 3 panel slot (used in Phases 3C/3D for Villa Equity, Threads & Micro-Polls) */}
            {lod3ExtraPanel?.(item)}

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
