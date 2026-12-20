import React from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  MapPin,
  Pin,
  Plane,
  Star,
  Thermometer,
  X,
} from 'lucide-react';
import { VERTICAL_LABELS } from '../../data/catalog';
import { deriveAdvisorFinancials } from '../../services/advisorPartition';
import type { LayoutRect, TravelItem, ViewMode } from '../../types/oasis';

export interface CardLod01CompactProps {
  item: TravelItem;
  rect: LayoutRect;
  showLod1: boolean;
  effectiveCostMode: boolean;
  viewMode: ViewMode;
  isPinned: boolean;
  isWatchlisted: boolean;
  isInCompareTray: boolean;
  advisorBackstageAllowed: boolean;
  onToggleWatchlist: (itemId: string) => void;
  onToggleCompare?: (itemId: string) => void;
  onEliminate?: (itemId: string) => void;
  voteSummarySlot?: React.ReactNode;
  threadSlot?: React.ReactNode;
}

/**
 * Memoized LOD 0 / LOD 1 Compact Grid Card Body.
 * Macro pan/zoom frames execute ONLY this lightweight component — skipping all LOD 2A/2B
 * knapsack widgets, photo filmstrips, sparklines, and LOD 3/4 workbenches.
 */
export const CardLod01Compact = React.memo(function CardLod01Compact({
  item,
  rect,
  showLod1,
  effectiveCostMode,
  viewMode,
  isPinned,
  isWatchlisted,
  isInCompareTray,
  advisorBackstageAllowed,
  onToggleWatchlist,
  onToggleCompare,
  onEliminate,
  voteSummarySlot,
  threadSlot,
}: CardLod01CompactProps) {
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
      {/* TOP BAR (Native 10px-11px screen-space typography) */}
      <div className="flex items-start justify-between gap-1.5 shrink-0">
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

          {showLod1 && (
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
          )}

          {showLod1 && onEliminate && (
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

      {/* BOTTOM COMPACT STACK */}
      <div className="flex flex-col gap-1.5 min-h-0 overflow-hidden">
        <div>
          <h3
            className={`font-semibold leading-tight text-white drop-shadow-sm line-clamp-2 ${
              showLod1 ? 'text-[13px]' : 'text-[11.5px]'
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

        {voteSummarySlot}
        {threadSlot}
      </div>
    </div>
  );
});
