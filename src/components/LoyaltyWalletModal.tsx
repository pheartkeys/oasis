import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CreditCard,
  Layers,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import {
  burnAboundPointsFifo,
  evaluateBonvoyTradeDilution,
} from '../services/loyaltyEngine';
import {
  ABOUND_MAINTENANCE_COST_PER_PT,
  ABOUND_TIER_RULES,
} from '../services/splitStayArbitrage';
import { useOasisStore } from '../store/oasisStore';
import type { AboundTier, CanvasScope, PartnerPointBuckets } from '../types/oasis';

const CARD_OPTIONS = [
  'Chase Sapphire Reserve',
  'Amex Platinum',
  'Marriott Bonvoy Brilliant',
  'Capital One Venture X',
  'World of Hyatt Business',
];

const ABOUND_TIERS: AboundTier[] = [
  'Owner',
  'Select',
  'Executive',
  'Presidential',
  'Chairmans_Club',
  'Reserve',
  'Pinnacle',
];

export function LoyaltyWalletModal() {
  const open = useOasisStore((s) => s.loyaltyModalOpen);
  const setOpen = useOasisStore((s) => s.setLoyaltyModalOpen);
  const wallet = useOasisStore((s) => s.loyaltyWallet);
  const setLoyaltyWallet = useOasisStore((s) => s.setLoyaltyWallet);
  const tripDna = useOasisStore((s) => s.tripDna);
  const canvasScope = useOasisStore((s) => s.canvasScope);
  const upsertPartnerOverlay = useOasisStore((s) => s.upsertPartnerOverlay);
  const removePartnerOverlay = useOasisStore((s) => s.removePartnerOverlay);
  const setCanvasScope = useOasisStore((s) => s.setCanvasScope);
  const toggleEffectiveCostMode = useOasisStore((s) => s.toggleEffectiveCostMode);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const [tab, setTab] = useState<'wallet' | 'partners'>('partners');

  const existingAbound = tripDna.partnerOverlays?.find(
    (o) => o.overlayId === 'partner:mvc_abound',
  );

  const [memberTier, setMemberTier] = useState<AboundTier>(
    (existingAbound?.memberTier as AboundTier) ?? 'Executive',
  );
  const [useYearEnd, setUseYearEnd] = useState(existingAbound?.useYearEnd ?? '2027-05-01');
  const [buckets, setBuckets] = useState<Required<PartnerPointBuckets>>({
    holdingAccount: existingAbound?.pointBuckets?.holdingAccount ?? 650,
    bankedExpiring: existingAbound?.pointBuckets?.bankedExpiring ?? 1800,
    currentUseYear: existingAbound?.pointBuckets?.currentUseYear ?? 7500,
    borrowableNextYear: existingAbound?.pointBuckets?.borrowableNextYear ?? 4000,
    enrolledWeeksAvailable: existingAbound?.pointBuckets?.enrolledWeeksAvailable ?? 1,
    hotelLoyaltyPoints: existingAbound?.pointBuckets?.hotelLoyaltyPoints ?? 185000,
  });

  if (!open) return null;

  const tierRule = ABOUND_TIER_RULES[memberTier];
  const sampleBurn = burnAboundPointsFifo(3525, buckets);
  const bonvoyWarning = evaluateBonvoyTradeDilution(memberTier);

  const toggleCard = (card: string) => {
    const exists = wallet.cards.includes(card);
    setLoyaltyWallet({
      cards: exists ? wallet.cards.filter((c) => c !== card) : [...wallet.cards, card],
    });
  };

  const handleActivateOrUpdateAbound = (scopeOverride?: CanvasScope) => {
    upsertPartnerOverlay({
      overlayId: 'partner:mvc_abound',
      memberTier,
      linkedHotelTier: tierRule.linkedBonvoyStatus,
      useYearEnd,
      pointBuckets: buckets,
      canvasScope: scopeOverride ?? canvasScope,
    });
    toggleEffectiveCostMode(true);
    pushNotification({
      title: `MVC Abound (${tierRule.label}) Active`,
      body: `Linked ${tierRule.linkedBonvoyStatus.replace('_', ' ')} · ${tierRule.ownerCashDiscountPct}% Cash Discount · FIFO point buckets armed.`,
      channel: 'system',
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Loyalty Wallet and Partner Member Overlays"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-2xl p-4"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-[24px]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Loyalty &amp; Member Overlays</h2>
              <p className="text-xs text-zinc-400">
                Itemized Effective Cost math · Pluggable Partner Cartridges (“Enrich, Don’t Wall Off”)
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Loyalty Hub"
            onClick={() => setOpen(false)}
            className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two Tabs */}
        <div className="flex gap-2 border-b border-white/10 px-6 py-2.5 bg-black/30">
          <button
            type="button"
            onClick={() => setTab('wallet')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === 'wallet'
                ? 'bg-white/15 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <CreditCard className="h-3.5 w-3.5 text-amber-300" />
            Cards &amp; Travel Loyalty
          </button>
          <button
            type="button"
            onClick={() => setTab('partners')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === 'partners'
                ? 'bg-amber-400/20 border border-amber-400/50 text-amber-200'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Award className="h-3.5 w-3.5 text-amber-300" />
            Partner Member Overlays (MVC Abound)
          </button>
        </div>

        <div className="oasis-scroll flex-1 overflow-y-auto p-6 space-y-5">
          {tab === 'wallet' ? (
            <>
              <div className="space-y-2">
                <div className="text-xs font-semibold text-white">Linked Credit Cards</div>
                <div className="flex flex-wrap gap-2">
                  {CARD_OPTIONS.map((card) => {
                    const active = wallet.cards.includes(card);
                    return (
                      <button
                        key={card}
                        type="button"
                        onClick={() => toggleCard(card)}
                        className={`rounded-full px-3 py-1.5 text-xs border transition cursor-pointer ${
                          active
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        {card}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="rounded-xl bg-white/[0.04] border border-white/10 p-3 text-xs space-y-1">
                  <span className="text-zinc-400">Hotel Loyalty Status</span>
                  <input
                    type="text"
                    value={wallet.hotelStatus}
                    onChange={(e) => setLoyaltyWallet({ hotelStatus: e.target.value })}
                    className="w-full bg-transparent font-semibold text-white focus:outline-none"
                  />
                </label>
                <label className="rounded-xl bg-white/[0.04] border border-white/10 p-3 text-xs space-y-1">
                  <span className="text-zinc-400">Airline Loyalty Status</span>
                  <input
                    type="text"
                    value={wallet.airlineStatus}
                    onChange={(e) => setLoyaltyWallet({ airlineStatus: e.target.value })}
                    className="w-full bg-transparent font-semibold text-white focus:outline-none"
                  />
                </label>
                <label className="rounded-xl bg-white/[0.04] border border-white/10 p-3 text-xs space-y-1">
                  <span className="text-zinc-400">Free Night Awards (FNA)</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={wallet.freeNightAwards}
                    onChange={(e) => setLoyaltyWallet({ freeNightAwards: Number(e.target.value) })}
                    className="w-full bg-transparent font-mono-tabular font-semibold text-amber-300 focus:outline-none"
                  />
                </label>
                <label className="rounded-xl bg-white/[0.04] border border-white/10 p-3 text-xs space-y-1">
                  <span className="text-zinc-400">Annual Statement Credits Remaining ($)</span>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={wallet.annualCreditsRemaining}
                    onChange={(e) =>
                      setLoyaltyWallet({ annualCreditsRemaining: Number(e.target.value) })
                    }
                    className="w-full bg-transparent font-mono-tabular font-semibold text-emerald-300 focus:outline-none"
                  />
                </label>
              </div>
            </>
          ) : (
            <>
              {/* Marriott Vacation Club - Abound Partner Cartridge */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-400/10 border border-amber-400/35 p-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                    <Sparkles className="h-4 w-4 text-amber-300" />
                    Marriott Vacation Club — Abound (`partner:mvc_abound`)
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-300">
                    7-tier Abound rules · Strict FIFO point burn · Three-Ring open-market composition
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {existingAbound ? (
                    <button
                      type="button"
                      onClick={() => removePartnerOverlay('partner:mvc_abound')}
                      className="rounded-xl bg-white/10 hover:bg-rose-500/30 px-3 py-1.5 text-xs text-zinc-200 cursor-pointer"
                    >
                      Disable Overlay
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => handleActivateOrUpdateAbound()}
                    className="oasis-amber-btn rounded-xl px-4 py-1.5 text-xs cursor-pointer"
                  >
                    {existingAbound ? 'Save Abound Profile' : 'Activate Abound Overlay'}
                  </button>
                </div>
              </div>

              {/* 7-Tier Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Abound Benefit Level (7 Tiers)</span>
                  <span className="font-mono-tabular text-[11px] text-amber-300">
                    {tierRule.annualPointsLabel} · {tierRule.linkedBonvoyStatus.replace('_', ' ')}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ABOUND_TIERS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setMemberTier(t)}
                      className={`rounded-full px-3 py-1 text-xs font-medium border transition cursor-pointer ${
                        memberTier === t
                          ? 'bg-amber-400 text-black border-amber-300 font-semibold'
                          : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      {ABOUND_TIER_RULES[t].label}
                    </button>
                  ))}
                </div>

                {/* Tier Benefit Matrix Readout */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                  <div className="rounded-xl bg-black/45 border border-white/10 p-2.5">
                    <div className="text-zinc-400">Linked Bonvoy</div>
                    <div className="font-semibold text-white">
                      {tierRule.linkedBonvoyStatus.replace('_', ' ')}
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/45 border border-white/10 p-2.5">
                    <div className="text-zinc-400">Owner Cash Discount</div>
                    <div className="font-mono-tabular font-semibold text-emerald-300">
                      {tierRule.ownerCashDiscountPct}% off
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/45 border border-white/10 p-2.5">
                    <div className="text-zinc-400">Last-Min Pts (30–60d)</div>
                    <div className="font-mono-tabular font-semibold text-amber-300">
                      {tierRule.lastMinutePointDiscountPct > 0
                        ? `${tierRule.lastMinutePointDiscountPct}% off`
                        : 'None'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/45 border border-white/10 p-2.5">
                    <div className="text-zinc-400">Banking Cliff</div>
                    <div className="font-mono-tabular font-semibold text-sky-300">
                      {tierRule.bankingDeadlineDaysBeforeEnd}d pre-end
                    </div>
                  </div>
                </div>
              </div>

              {/* FIFO Point Buckets + Use Year End */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">
                    FIFO Point Buckets (Holding → Banked → Current → Borrowed)
                  </span>
                  <label className="flex items-center gap-1.5 text-[11px] text-zinc-300">
                    <span>Use Year End:</span>
                    <input
                      type="date"
                      value={useYearEnd}
                      onChange={(e) => setUseYearEnd(e.target.value)}
                      className="rounded-md bg-black/50 border border-white/15 px-2 py-0.5 font-mono-tabular text-white"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  {(
                    [
                      ['holdingAccount', '1. Holding Account'],
                      ['bankedExpiring', '2. Banked Expiring'],
                      ['currentUseYear', '3. Current Use Year'],
                      ['borrowableNextYear', '4. Borrowable Next Yr'],
                      ['enrolledWeeksAvailable', 'Enrolled Weeks'],
                      ['hotelLoyaltyPoints', 'Bonvoy Points'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 space-y-0.5"
                    >
                      <span className="text-[10.5px] text-zinc-400">{label}</span>
                      <input
                        type="number"
                        min={0}
                        step={key === 'enrolledWeeksAvailable' ? 1 : 100}
                        value={buckets[key]}
                        onChange={(e) =>
                          setBuckets((prev) => ({ ...prev, [key]: Math.max(0, Number(e.target.value)) }))
                        }
                        className="w-full bg-transparent font-mono-tabular font-semibold text-white focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Live FIFO Burn Preview + $0.8148/pt Baseline + Bonvoy Trade Dilution Warning */}
              <div className="rounded-2xl bg-black/45 border border-white/10 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">
                    Sample 7-Nt Maui Villa FIFO Burn (3,525 pts)
                  </span>
                  <span className="font-mono-tabular text-[11px] text-amber-300">
                    Dues eq. ${sampleBurn.maintenanceOpportunityCostUsd.toLocaleString()} ($
                    {ABOUND_MAINTENANCE_COST_PER_PT}/pt)
                  </span>
                </div>
                <div className="font-mono-tabular text-[11px] text-emerald-300">
                  Burn Order: {sampleBurn.burnOrderSummary}
                </div>
                <div className="flex items-start gap-2 rounded-xl bg-amber-950/40 border border-amber-400/30 p-2.5 text-[11px] text-amber-200/95">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                  <span>{bonvoyWarning.warningMessage}</span>
                </div>
              </div>

              {/* Non-Silo Canvas Scope Toggle */}
              <div className="flex items-center justify-between rounded-xl bg-white/[0.03] border border-white/10 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-amber-300" />
                  <span>Canvas Scope (“Enrich, Don’t Wall Off”)</span>
                </div>
                <div className="flex items-center gap-1 rounded-full bg-black/50 p-0.5 border border-white/10">
                  <button
                    type="button"
                    onClick={() => setCanvasScope('open_market_plus_member')}
                    className={`rounded-full px-2.5 py-1 text-[10.5px] font-medium cursor-pointer ${
                      canvasScope === 'open_market_plus_member'
                        ? 'bg-amber-400 text-black font-semibold'
                        : 'text-zinc-400'
                    }`}
                  >
                    All Open Market + Member Perks
                  </button>
                  <button
                    type="button"
                    onClick={() => setCanvasScope('member_portfolio_only')}
                    className={`rounded-full px-2.5 py-1 text-[10.5px] font-medium cursor-pointer ${
                      canvasScope === 'member_portfolio_only'
                        ? 'bg-amber-400 text-black font-semibold'
                        : 'text-zinc-400'
                    }`}
                  >
                    Member Portfolio Only
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
