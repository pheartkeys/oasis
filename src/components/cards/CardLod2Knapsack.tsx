import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  MapPin,
  PawPrint,
  Pin,
  Plane,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
  Thermometer,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { VERTICAL_LABELS } from '../../data/catalog';
import type { SalienceDimensionKey, SaliencePolicyVector } from '../../intelligence/salienceCompiler';
import { allocateCardWidgets } from '../../intelligence/widgetKnapsack';
import {
  deriveAdvisorFinancials,
  formatAttributionChipForAudience,
} from '../../services/advisorPartition';
import { generateDeterministicQrMatrix } from '../../services/onTripEngine';
import { useScoutBotStore } from '../../services/scoutBotService';
import { ABOUND_MAINTENANCE_COST_PER_PT } from '../../services/splitStayArbitrage';
import type {
  DateFlexPoint,
  LayoutRect,
  MiniMapAnchorData,
  TravelItem,
  ViewMode,
} from '../../types/oasis';
import type { LodStage } from '../../utils/lod';

export function DeterministicQrSvg({ code, sizePx = 46 }: { code: string; sizePx?: number }) {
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
        <span className="text-zinc-400">{active ? active.label : '14-Day Date Flex'}</span>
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
        <line x1="0" y1="14" x2="100" y2="14" stroke="rgba(255,255,255,0.07)" strokeWidth="0.6" />
        <line x1="0" y1="30" x2="100" y2="30" stroke="rgba(255,255,255,0.07)" strokeWidth="0.6" />
        <line x1="28" y1="0" x2="28" y2="44" stroke="rgba(255,255,255,0.07)" strokeWidth="0.6" />
        <line x1="68" y1="0" x2="68" y2="44" stroke="rgba(255,255,255,0.07)" strokeWidth="0.6" />
        <circle
          cx={map.anchorX}
          cy={map.anchorY * 0.44}
          r={radius * 0.55}
          fill="rgba(245,158,11,0.12)"
          stroke="rgba(245,158,11,0.55)"
          strokeDasharray="2 2"
          strokeWidth="0.7"
        />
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
        <circle cx={map.anchorX} cy={map.anchorY * 0.44} r="3.2" fill="#f59e0b" />
        <circle cx={map.anchorX} cy={map.anchorY * 0.44} r="1.2" fill="#060709" />
      </svg>
    </div>
  );
}

export interface CardLod2KnapsackProps {
  item: TravelItem;
  rect: LayoutRect;
  cardStage: LodStage;
  widthPx: number;
  heightPx: number;
  showLod2B: boolean;
  effectiveCostMode: boolean;
  viewMode: ViewMode;
  isPinned: boolean;
  isWatchlisted: boolean;
  isInCompareTray: boolean;
  saliencePolicy?: SaliencePolicyVector;
  hasActivePoll: boolean;
  advisorBackstageAllowed: boolean;
  isCuratedPreferred: boolean;
  gallery: string[];
  photoIdx: number;
  onSelectPhotoIdx: (idx: number) => void;
  onQuickPin: (item: TravelItem) => void;
  onToggleWatchlist: (itemId: string) => void;
  onToggleCompare?: (itemId: string) => void;
  onEliminate?: (itemId: string) => void;
  onSteerSalience?: (dimension: SalienceDimensionKey, delta: number, label: string) => void;
  onImplicitSignal?: (dimension: SalienceDimensionKey, direction: number) => void;
  voteSummarySlot?: React.ReactNode;
  threadSlot?: React.ReactNode;
}

/**
 * Memoized LOD 2A / LOD 2B Knapsack Card Body.
 * Runs `allocateCardWidgets` only when a card enters LOD 2A or LOD 2B, packing
 * zero-overflow micro-widgets (filmstrip, 1-tap attribution steering, 14-day sparkline,
 * mini vector map, dual valuation ledger, trait physics, and On-Trip QR/Taxi/Allergy cards).
 */
export const CardLod2Knapsack = React.memo(function CardLod2Knapsack({
  item,
  rect,
  cardStage,
  widthPx,
  heightPx,
  showLod2B,
  effectiveCostMode,
  viewMode,
  isPinned,
  isWatchlisted,
  isInCompareTray,
  saliencePolicy,
  hasActivePoll,
  advisorBackstageAllowed,
  isCuratedPreferred,
  gallery,
  photoIdx,
  onSelectPhotoIdx,
  onQuickPin,
  onToggleWatchlist,
  onToggleCompare,
  onEliminate,
  onSteerSalience,
  onImplicitSignal,
  voteSummarySlot,
  threadSlot,
}: CardLod2KnapsackProps) {
  const scrubRecordedRef = useRef(false);
  const scoutFinding = useScoutBotStore((s) => s.findingsByItemId[item.id]);

  const knapsack = useMemo(() => {
    if (!saliencePolicy) return null;
    return allocateCardWidgets(widthPx, heightPx, cardStage, item, saliencePolicy, {
      hasActivePoll,
    });
  }, [cardStage, hasActivePoll, heightPx, item, saliencePolicy, widthPx]);

  const hasWidget = (id: string): boolean => {
    if (!knapsack) return true;
    return knapsack.widgetIds.has(id as never);
  };

  const primaryAttrDimension: SalienceDimensionKey =
    rect.attributions?.[0]?.dimension ?? (item.ring === 1 ? 'pointEfficiency' : 'effectiveCost');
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
    <div className="relative z-10 flex h-full w-full flex-col justify-between p-2.5 gap-1.5 min-h-0">
      {/* TOP GROUP: Badges + Price + Filmstrip */}
      <div className="flex flex-col gap-1.5 shrink-0">
        <div className="flex items-start justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            <span className="rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium tracking-wide text-zinc-200 backdrop-blur-md border border-white/10">
              {VERTICAL_LABELS[item.vertical]}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${ringBadge.cls}`}>
              {ringBadge.label}
            </span>
            {portfolioPill && (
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
            {scoutFinding && (
              <span
                data-testid="scout-verified-badge"
                title={scoutFinding.detailSummary}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-400/90 px-2 py-0.5 text-[9.5px] font-bold text-black shadow-sm"
              >
                <ShieldCheck className="h-2.5 w-2.5" /> {scoutFinding.badgeLabel}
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
            {onToggleCompare && (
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

            <button
              type="button"
              aria-label={
                isWatchlisted ? `Remove ${item.title} from watchlist` : `Watchlist ${item.title}`
              }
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

            {onEliminate && (
              <button
                type="button"
                data-testid={`dismiss-card-${item.id}`}
                title="Dismiss option (Backspace / Delete)"
                aria-label={`Dismiss ${item.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onEliminate(item.id);
                }}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-zinc-300 border border-white/15 hover:bg-rose-500/85 hover:text-white hover:border-rose-300 transition cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}

            <div className="rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-semibold font-mono-tabular text-white backdrop-blur-md border border-white/15">
              {effectiveCostMode ? '' : '~'}${displayPrice.toLocaleString()}
              {effectiveCostMode && savings > 0 && (
                <span className="ml-1 text-[9.5px] text-emerald-300">-${savings}</span>
              )}
            </div>
          </div>
        </div>

        {/* Knapsack-gated Interactive 4-Photo Scrubbable Filmstrip Controls */}
        {gallery.length > 1 && heightPx >= 260 && hasWidget('ScrubbablePhotoStrip') && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-between gap-1.5"
          >
            <div className="flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 backdrop-blur-md border border-white/10">
              {gallery.slice(0, 4).map((url, idx) => (
                <button
                  key={`${item.id}-photo-${idx}-${url.slice(-12)}`}
                  type="button"
                  aria-label={`View photo ${idx + 1} of ${item.title}`}
                  onMouseEnter={() => onSelectPhotoIdx(idx)}
                  onClick={() => onSelectPhotoIdx(idx)}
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

      {/* BOTTOM PROGRESSIVE KNAPSACK STACK */}
      <div className="flex flex-col gap-1.5 min-h-0 overflow-hidden">
        {/* 1-Tap Attribution Steering Bar */}
        {hasWidget('AttributionSteeringBar') && (
          <div onClick={(e) => e.stopPropagation()} className="flex flex-wrap items-center gap-1">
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

        <div>
          <h3
            className={`font-semibold leading-tight text-white drop-shadow-sm line-clamp-2 ${
              showLod2B ? 'text-[16px]' : 'text-[14.5px]'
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

        {voteSummarySlot}
        {(!showLod2B || hasWidget('InlineMicroPoll')) && threadSlot}

        {viewMode !== 'on_trip' && (!showLod2B || heightPx >= 480) && (
          <p className="line-clamp-2 text-[11.5px] leading-snug text-zinc-200/90">{item.summary}</p>
        )}

        {/* On-Trip Knapsack Execution Widgets */}
        {viewMode === 'on_trip' && (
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

        {item.dateFlexCurve && hasWidget('DateFlexSparkline') && (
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

        {item.ring === 1 && item.aboundVilla && hasWidget('MvcSplitStayPill') && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-500/18 border border-amber-400/40 px-2 py-1 text-[10px] text-amber-100">
            <span className="font-semibold">
              Sun–Thu {item.aboundVilla.sunThuPtsPerNight} vs Fri–Sat {item.aboundVilla.friSatPtsPerNight} pts/nt
            </span>
            <span className="font-mono-tabular text-amber-300">
              ${ABOUND_MAINTENANCE_COST_PER_PT}/pt
            </span>
          </div>
        )}

        {showLod2B && (
          <div className="space-y-1.5 pt-0.5">
            {item.miniMap && hasWidget('MiniNeighborhoodMap') && (
              <InteractiveMiniVectorMap map={item.miniMap} />
            )}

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
  );
});
