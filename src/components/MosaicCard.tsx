import React, { useEffect, useRef, useState } from 'react';
import type { LiveOfferHydrationResult } from '../../electron/travel/duffelAdapter';
import type { SalienceDimensionKey, SaliencePolicyVector } from '../intelligence/salienceCompiler';
import { canViewAdvisorBackstage } from '../services/advisorPartition';
import { bookingGateway } from '../services/bookingGateway';
import { computeVillaSplitStayArbitrage } from '../services/splitStayArbitrage';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';
import type {
  AboundTier,
  LayoutRect,
  TravelItem,
  ViewMode,
  VillaLayoutType,
} from '../types/oasis';
import { resolveCardLodStage, stageRank, type LodStage } from '../utils/lod';
import {
  encodeCardDragPayload,
  OASIS_CARD_DRAG_MIME,
} from '../services/cardChatBridge';
import { CardLod01Compact } from './cards/CardLod01Compact';
import { CardLod2Knapsack } from './cards/CardLod2Knapsack';
import { CardLod3Workbench } from './cards/CardLod3Workbench';
import { CardLod4Deck } from './cards/CardLod4Deck';

export interface MosaicCardProps {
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
  staggerDelayMs?: number;
  onCardClick: (item: TravelItem, rect: LayoutRect) => void;
  onQuickPin: (item: TravelItem) => void;
  onToggleWatchlist: (itemId: string) => void;
  onToggleCompare?: (itemId: string) => void;
  onEliminate?: (itemId: string) => void;
  onSteerSalience?: (dimension: SalienceDimensionKey, delta: number, label: string) => void;
  onImplicitSignal?: (dimension: SalienceDimensionKey, direction: number) => void;
  onHoverChange?: (itemId: string | null) => void;
  voteSummarySlot?: React.ReactNode;
  threadSlot?: React.ReactNode;
}

/**
 * Slim Memoized Mosaic Card Shell & Per-Stage Dispatcher.
 * Routes LOD 0-1 to `CardLod01Compact` and LOD 2A-2B to `CardLod2Knapsack` so macro pan/zoom
 * frames never diff deep knapsack widgets or LOD 3/4 workbenches.
 */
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
  staggerDelayMs = 0,
  onCardClick,
  onQuickPin,
  onToggleWatchlist,
  onToggleCompare,
  onEliminate,
  onSteerSalience,
  onImplicitSignal,
  onHoverChange,
  voteSummarySlot,
  threadSlot,
}: MosaicCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgDecoded, setImgDecoded] = useState(false);
  const [photoIdx, setPhotoIdx] = useState(0);
  const dwellTimerRef = useRef<number | null>(null);

  const gallery =
    item.galleryUrls && item.galleryUrls.length > 0 ? item.galleryUrls : [item.imageUrl];
  const activePhotoUrl = gallery[photoIdx % gallery.length] ?? item.imageUrl;

  const leftPx = rect.x * committedScale;
  const topPx = rect.y * committedScale;
  const widthPx = rect.width * committedScale;
  const heightPx = rect.height * committedScale;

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

  const primaryAttrDimension: SalienceDimensionKey =
    rect.attributions?.[0]?.dimension ?? (item.ring === 1 ? 'pointEfficiency' : 'effectiveCost');

  useEffect(() => {
    return () => {
      if (dwellTimerRef.current !== null) window.clearTimeout(dwellTimerRef.current);
    };
  }, []);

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
      draggable
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.setData(
          OASIS_CARD_DRAG_MIME,
          encodeCardDragPayload({
            itemId: item.id,
            source: 'grid',
          }),
        );
        e.dataTransfer.effectAllowed = 'copyMove';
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
        transitionDelay: staggerDelayMs > 0 ? `${Math.min(180, staggerDelayMs)}ms` : undefined,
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
      {/* Decode-safe full-bleed editorial photography (dark-glass blur shimmer until decoded) */}
      {!imgFailed && (
        <img
          src={activePhotoUrl}
          alt={item.title}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (typeof img.decode === 'function') {
              void img.decode().then(
                () => setImgDecoded(true),
                () => setImgDecoded(true),
              );
            } else {
              setImgDecoded(true);
            }
          }}
          onError={() => setImgFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-[transform,opacity] duration-500 ease-out group-hover:scale-[1.03] ${
            imgDecoded ? 'opacity-100' : 'opacity-0'
          }`}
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

      {showLod2A ? (
        <CardLod2Knapsack
          item={item}
          rect={rect}
          cardStage={cardStage}
          widthPx={widthPx}
          heightPx={heightPx}
          showLod2B={showLod2B}
          effectiveCostMode={effectiveCostMode}
          viewMode={viewMode}
          isPinned={isPinned}
          isWatchlisted={isWatchlisted}
          isInCompareTray={isInCompareTray}
          saliencePolicy={saliencePolicy}
          hasActivePoll={hasActivePoll}
          advisorBackstageAllowed={advisorBackstageAllowed}
          isCuratedPreferred={isCuratedPreferred}
          gallery={gallery}
          photoIdx={photoIdx}
          onSelectPhotoIdx={setPhotoIdx}
          onQuickPin={onQuickPin}
          onToggleWatchlist={onToggleWatchlist}
          onToggleCompare={onToggleCompare}
          onEliminate={onEliminate}
          onSteerSalience={onSteerSalience}
          onImplicitSignal={onImplicitSignal}
          voteSummarySlot={voteSummarySlot}
          threadSlot={threadSlot}
        />
      ) : (
        <CardLod01Compact
          item={item}
          rect={rect}
          showLod1={showLod1}
          effectiveCostMode={effectiveCostMode}
          viewMode={viewMode}
          isPinned={isPinned}
          isWatchlisted={isWatchlisted}
          isInCompareTray={isInCompareTray}
          advisorBackstageAllowed={advisorBackstageAllowed}
          onToggleWatchlist={onToggleWatchlist}
          onToggleCompare={onToggleCompare}
          onEliminate={onEliminate}
          voteSummarySlot={voteSummarySlot}
          threadSlot={threadSlot}
        />
      )}
    </article>
  );
});

export interface FocusedLodOverlayProps {
  neighbors?: Array<{ direction: 'prev' | 'next'; item: TravelItem; rect: LayoutRect }>;
  onShiftNeighbor?: (itemId: string) => void;
  onContinuousZoomWheel?: (e: WheelEvent) => void;
  lod3ExtraPanel?: (item: TravelItem) => React.ReactNode;
  onConciergeTrigger?: (item: TravelItem, channel: 'voice' | 'sms' | 'email') => void;
}

/**
 * Slim Dispatcher for LOD 3 (`CardLod3Workbench`) and LOD 4 (`CardLod4Deck`).
 * Hydrates live offers strictly on LOD 3+ mount with AbortController cancellation.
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
  const advisorBackstageEnabled = useOasisStore((s) => s.advisorBackstageEnabled);
  const localRole = useMultiplayerStore((s) => s.localRole);
  const setFocusedItem = useOasisStore((s) => s.setFocusedItem);
  const pinToTrip = useOasisStore((s) => s.pinToTrip);
  const setScopedRegion = useOasisStore((s) => s.setScopedRegion);
  const pushNotification = useOasisStore((s) => s.pushNotification);
  const layout = useOasisStore((s) => s.layout);

  const item = focusedItemId ? items.find((i) => i.id === focusedItemId) ?? null : null;
  const rect = focusedItemId ? layout.rectsById[focusedItemId] ?? null : null;

  const [selectedTierIdx, setSelectedTierIdx] = useState(0);
  const [adults, setAdults] = useState(2);
  const [childrenCount, setChildrenCount] = useState(0);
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
  const [rideshareHailed, setRideshareHailed] = useState(false);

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

  if (!item || !focusedLod) return null;

  const holdFormatted = `${String(Math.floor(holdRemainingSec / 60)).padStart(2, '0')}:${String(
    holdRemainingSec % 60,
  ).padStart(2, '0')}`;

  const aboundOverlay = tripDna.partnerOverlays?.find((o) => o.overlayId === 'partner:mvc_abound');
  const memberTier = (aboundOverlay?.memberTier as AboundTier | undefined) ?? 'Executive';
  const showVillaArbitrage = Boolean(
    item.aboundVilla &&
      (tripDna.activeTraits.includes('vacation_ownership') ||
        Boolean(aboundOverlay) ||
        item.ring === 1),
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
  const advisorBackstageAllowed =
    viewMode === 'advisor_pro' &&
    canViewAdvisorBackstage(localRole, advisorBackstageEnabled);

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
      children: childrenCount,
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
      body: `${item.title} (${resolvedTierName}) locked at $${liveTotal.toLocaleString()} for ${adults + childrenCount} guests.`,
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

  if (focusedLod === 4) {
    return (
      <CardLod4Deck
        overlayRef={focusedOverlayRef}
        item={item}
        viewMode={viewMode}
        tierName={tier.name}
        liveTotal={liveTotal}
        holdFormatted={holdFormatted}
        refundable={refundable}
        checkIn={checkIn}
        checkOut={checkOut}
        totalGuests={adults + childrenCount}
        tripDock={tripDock}
        onBackToLod3={() => setFocusedItem(item.id, 3)}
        onClose={() => setFocusedItem(null)}
        onPinOrReserve={handlePinOrReserve}
        onConciergeAction={handleConciergeAction}
      />
    );
  }

  return (
    <CardLod3Workbench
      overlayRef={focusedOverlayRef}
      item={item}
      rect={rect}
      viewMode={viewMode}
      effectiveCostMode={effectiveCostMode}
      advisorBackstageAllowed={advisorBackstageAllowed}
      neighbors={neighbors}
      onShiftNeighbor={onShiftNeighbor}
      liveOffer={liveOffer}
      rateVerified={Boolean(liveOffer)}
      holdFormatted={holdFormatted}
      liveTotal={liveTotal}
      rawTotal={rawTotal}
      advisorCommission={advisorCommission}
      selectedTierIdx={selectedTierIdx}
      setSelectedTierIdx={setSelectedTierIdx}
      adults={adults}
      setAdults={setAdults}
      childrenCount={childrenCount}
      setChildrenCount={setChildrenCount}
      checkIn={checkIn}
      setCheckIn={setCheckIn}
      checkOut={checkOut}
      setCheckOut={setCheckOut}
      refundable={refundable}
      setRefundable={setRefundable}
      showVillaArbitrage={showVillaArbitrage}
      memberTier={memberTier}
      selectedVillaLayout={selectedVillaLayout}
      setSelectedVillaLayout={setSelectedVillaLayout}
      splitOptions={splitOptions}
      selectedSplitOption={selectedSplitOption}
      setSelectedSplitOption={setSelectedSplitOption}
      selectedBaggagePrice={selectedBaggagePrice}
      setSelectedBaggagePrice={setSelectedBaggagePrice}
      rideshareHailed={rideshareHailed}
      onHailRideshare={() => {
        setRideshareHailed(true);
        pushNotification({
          title: 'Rideshare Dispatched (Simulated)',
          body: `Black SUV (Plate HI-OAS7) arriving in 4 min for ${item.title}.`,
          channel: 'system',
        });
      }}
      onConciergeAction={handleConciergeAction}
      onPinOrReserve={handlePinOrReserve}
      onOpenLod4={() => setFocusedItem(item.id, 4, 'click')}
      onClose={() => setFocusedItem(null)}
      onRescopeRegion={() => {
        setScopedRegion(item.region);
        setFocusedItem(null);
        pushNotification({
          title: `Mosaic Re-Scoped to ${item.region}`,
          body: `Showing stays, charters & experiences matching ${item.location} dates.`,
          channel: 'system',
        });
      }}
      lod3ExtraPanel={lod3ExtraPanel?.(item)}
    />
  );
}
