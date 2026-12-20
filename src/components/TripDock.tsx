import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Clock,
  Compass,
  CreditCard,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { VERTICAL_LABELS } from '../data/catalog';
import {
  authorizeTravelerSplitShare,
  createGroupSplitPaySession,
  executeAtomicMultiSegmentIssue,
  finalizeGroupSplitPaySession,
  revalidateAndHoldSegments,
  tokenizePaymentIsolated,
  type AtomicIssueResult,
  type GroupSplitPaySession,
  type PciPaymentToken,
  type RevalidatedSegmentHold,
  type SplitPayMode,
} from '../services/orderOrchestrator';
import {
  decodeCardDragPayload,
  dropCardToTripDock,
  OASIS_CARD_DRAG_MIME,
} from '../services/cardChatBridge';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useOasisStore } from '../store/oasisStore';

export function TripDock() {
  const tripDock = useOasisStore((s) => s.tripDock);
  const tripDockOpen = useOasisStore((s) => s.tripDockOpen);
  const scopedRegion = useOasisStore((s) => s.scopedRegion);
  const calendarBusyWindows = useOasisStore((s) => s.calendarBusyWindows);
  const setTripDockOpen = useOasisStore((s) => s.setTripDockOpen);
  const unpinFromTrip = useOasisStore((s) => s.unpinFromTrip);
  const confirmAllTripSegments = useOasisStore((s) => s.confirmAllTripSegments);
  const setScopedRegion = useOasisStore((s) => s.setScopedRegion);
  const setFocusedItem = useOasisStore((s) => s.setFocusedItem);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutStage, setCheckoutStage] = useState<
    'validating' | 'held' | 'confirmed' | 'rolled_back'
  >('validating');
  const [holds, setHolds] = useState<RevalidatedSegmentHold[]>([]);
  const [holdSeconds, setHoldSeconds] = useState(899);
  const [paymentToken, setPaymentToken] = useState<PciPaymentToken | null>(null);
  const [humanConfirmed, setHumanConfirmed] = useState(false);
  const [simulatePartialFailure, setSimulatePartialFailure] = useState(false);
  const [issueResult, setIssueResult] = useState<AtomicIssueResult | null>(null);
  const [splitPayEnabled, setSplitPayEnabled] = useState(false);
  const [splitPayMode, setSplitPayMode] = useState<SplitPayMode>('bedroom_equity');
  const [splitSession, setSplitSession] = useState<GroupSplitPaySession | null>(null);

  const splitBlocks = useMultiplayerStore((s) => s.splitBlocks);
  const travelerOrigins = useMultiplayerStore((s) => s.travelerOrigins);

  const rawTotal = tripDock.reduce((acc, s) => acc + s.price, 0);
  const effectiveTotal = tripDock.reduce((acc, s) => acc + s.effectiveCost, 0);
  const totalSavings = Math.max(0, rawTotal - effectiveTotal);

  useEffect(() => {
    if (!checkoutOpen) return;
    setCheckoutStage('validating');
    setHoldSeconds(899);
    setHumanConfirmed(false);
    setIssueResult(null);

    const t = window.setTimeout(() => {
      void revalidateAndHoldSegments(tripDock).then((res) => {
        setHolds(res);
        setSplitSession(
          createGroupSplitPaySession({
            holds: res,
            mode: splitPayMode,
            participants: travelerOrigins.map((o, idx) => ({
              userId: o.userId,
              name: o.name,
              weight: idx === 0 ? 1.35 : idx === 1 ? 1.0 : 0.7,
              isSponsor: idx === 0,
            })),
          }),
        );
        setPaymentToken(
          tokenizePaymentIsolated({
            cardNumber: '4242424242424242',
            expiry: '09/29',
            cvv: '842',
          }),
        );
        setCheckoutStage('held');
      });
    }, 520);

    return () => window.clearTimeout(t);
  }, [checkoutOpen, tripDock]);

  useEffect(() => {
    if (!checkoutOpen || checkoutStage !== 'held') return;
    const interval = window.setInterval(() => {
      setHoldSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [checkoutOpen, checkoutStage]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleAtomicCheckout = async () => {
    if (!paymentToken || !humanConfirmed) return;
    const res = await executeAtomicMultiSegmentIssue({
      holds,
      paymentToken,
      humanConfirmed,
      simulatePartialFailure,
    });
    setIssueResult(res);

    if (res.ok) {
      confirmAllTripSegments();
      setCheckoutStage('confirmed');
      pushNotification({
        title: 'Atomic Multi-Segment Booking Issued',
        body: `${tripDock.length} segment(s) ticketed via ${paymentToken.token} with Price-Drop watchers active.`,
        channel: 'system',
      });
    } else {
      setCheckoutStage('rolled_back');
      pushNotification({
        title: 'Atomic Rollback Executed — $0 Charged',
        body: res.failureReason ?? 'All holds voided and Trip Dock restored safely.',
        channel: 'system',
      });
    }
  };

  const hasCalendarConflict = (checkIn: string, checkOut: string) =>
    calendarBusyWindows.some((w) => w.startDate <= checkOut && w.endDate >= checkIn);

  return (
    <>
      {/* Floating Dock Toggle Pill (Bottom Right) — also accepts dragged cards from Grid or Chat */}
      <div
        data-testid="trip-dock-dropzone"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(OASIS_CARD_DRAG_MIME)) {
            e.preventDefault();
          }
        }}
        onDrop={(e) => {
          const raw = e.dataTransfer.getData(OASIS_CARD_DRAG_MIME);
          const payload = decodeCardDragPayload(raw);
          if (payload?.itemId) {
            e.preventDefault();
            dropCardToTripDock(payload.itemId);
          }
        }}
        className="fixed bottom-12 right-4 z-35 flex flex-col items-end gap-3"
      >
        {tripDockOpen && (
          <div className="oasis-glass mb-2 w-[300px] sm:w-[320px] max-h-[54vh] flex flex-col overflow-hidden rounded-2xl">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Briefcase className="h-3.5 w-3.5 text-amber-300" />
                  Floating Trip Dock
                </div>
                <div className="text-[10.5px] text-zinc-400">
                  {tripDock.length} pinned segment{tripDock.length === 1 ? '' : 's'}
                </div>
              </div>
              <button
                type="button"
                aria-label="Collapse Trip Dock"
                onClick={() => setTripDockOpen(false)}
                className="rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Segment List */}
            <div className="oasis-scroll flex-1 overflow-y-auto p-3 space-y-2">
              {splitBlocks.length > 0 && (
                <div className="rounded-xl bg-amber-400/10 border border-amber-400/30 p-2.5 text-[10.5px] space-y-1">
                  <div className="font-semibold text-amber-200">
                    Split-and-Rejoin · {splitBlocks[splitBlocks.length - 1].timeWindow}
                  </div>
                  <div className="text-zinc-300">
                    Rejoin {splitBlocks[splitBlocks.length - 1].rejoinAnchor.time} at{' '}
                    {splitBlocks[splitBlocks.length - 1].rejoinAnchor.venue}
                  </div>
                </div>
              )}

              {tripDock.length === 0 ? (
                <div className="rounded-xl bg-white/[0.03] border border-dashed border-white/15 p-5 text-center space-y-1.5">
                  <Sparkles className="mx-auto h-5 w-5 text-amber-300/70" />
                  <p className="text-xs font-medium text-zinc-200">Your Trip Dock is empty</p>
                  <p className="text-[11px] text-zinc-400">
                    Zoom into any card (LOD 3) and click “Pin to Trip” to build a unified bundle.
                  </p>
                </div>
              ) : (
                tripDock.map((seg) => {
                  const conflict = hasCalendarConflict(seg.checkIn, seg.checkOut);
                  return (
                    <div
                      key={seg.segmentId}
                      className="group flex items-start gap-2.5 rounded-xl bg-white/[0.04] border border-white/10 p-2.5 hover:border-white/20 transition"
                    >
                      <img
                        src={seg.imageUrl}
                        alt={seg.title}
                        onClick={() => setFocusedItem(seg.itemId, 3)}
                        className="h-12 w-12 shrink-0 rounded-lg object-cover cursor-pointer"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => setFocusedItem(seg.itemId, 3)}
                            className="truncate text-left text-xs font-semibold text-white hover:text-amber-300 cursor-pointer"
                          >
                            {seg.title}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${seg.title}`}
                            onClick={() => unpinFromTrip(seg.segmentId)}
                            className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="text-[10.5px] text-zinc-400 truncate">
                          {VERTICAL_LABELS[seg.vertical]} · {seg.tierName}
                        </div>
                        {conflict && (
                          <div className="mt-0.5 inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[9.5px] text-rose-300">
                            <AlertTriangle className="h-2.5 w-2.5" /> Calendar conflict detected
                          </div>
                        )}
                        <div className="mt-1 flex items-center justify-between text-[10.5px]">
                          <span className="font-mono-tabular font-semibold text-amber-300">
                            ${seg.effectiveCost.toLocaleString()}
                            {seg.clubPointsUsed ? (
                              <span className="ml-1 text-[9.5px] text-sky-300">
                                +{seg.clubPointsUsed.toLocaleString()} pts
                              </span>
                            ) : null}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {seg.status === 'confirmed' ? (
                              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono-tabular text-[9.5px] text-emerald-300">
                                PNR {seg.pnr}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setScopedRegion(scopedRegion === seg.region ? null : seg.region)
                                }
                                className="inline-flex items-center gap-0.5 text-[10px] text-zinc-400 hover:text-amber-300 cursor-pointer"
                              >
                                <Compass className="h-2.5 w-2.5" />
                                {scopedRegion === seg.region ? 'Unscope' : 'Scope Region'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Totals & Unified Checkout */}
            {tripDock.length > 0 && (
              <div className="border-t border-white/10 bg-black/40 p-3.5 space-y-2.5">
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between text-zinc-400">
                    <span>Running Trip Total</span>
                    <span className="font-mono-tabular text-zinc-200">
                      ${rawTotal.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-300">
                    <span>Effective Cost Savings</span>
                    <span className="font-mono-tabular">-${totalSavings.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-white pt-1 border-t border-white/10">
                    <span>Net Effective Total</span>
                    <span className="font-mono-tabular text-amber-300">
                      ${effectiveTotal.toLocaleString()}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setCheckoutOpen(true)}
                  className="oasis-amber-btn flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs cursor-pointer"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  Unified Multi-Segment Checkout
                </button>
              </div>
            )}
          </div>
        )}

        {/* Compact Collapsed Pill */}
        <button
          type="button"
          onClick={() => setTripDockOpen(!tripDockOpen)}
          className={`oasis-glass flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer ${
            tripDock.length > 0
              ? 'border-amber-400/55 text-white shadow-[0_0_24px_rgba(245,158,11,0.2)]'
              : 'text-zinc-300 hover:text-white'
          }`}
        >
          <Briefcase className="h-3.5 w-3.5 text-amber-300" />
          <span>Trip Dock</span>
          <span className="rounded-full bg-amber-400/20 px-2 py-0.5 font-mono-tabular text-[11px] text-amber-300">
            {tripDock.length}
          </span>
          {tripDock.length > 0 && (
            <span className="font-mono-tabular text-[11px] text-emerald-300">
              ${effectiveTotal.toLocaleString()}
            </span>
          )}
        </button>
      </div>

      {/* 3-Stage Atomic Multi-Segment Checkout Modal */}
      {checkoutOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Unified multi-segment checkout"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-2xl p-4"
          onClick={() => setCheckoutOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="oasis-glass w-full max-w-xl overflow-hidden rounded-[24px] p-6 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <Lock className="h-3.5 w-3.5" /> 3-Stage Atomic Multi-Segment Orchestration
                </div>
                <h2 className="mt-1 text-xl font-bold text-white">Unified Trip Checkout</h2>
              </div>
              <button
                type="button"
                aria-label="Close checkout"
                onClick={() => setCheckoutOpen(false)}
                className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Stage 1 Banner */}
            <div className="flex items-center justify-between rounded-xl bg-white/[0.04] border border-white/10 px-4 py-3 text-xs">
              <div className="flex items-center gap-2">
                {checkoutStage === 'validating' ? (
                  <>
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-ping" />
                    <span className="text-amber-200">
                      Stage 1: Re-validating live rates &amp; placing temporary holds...
                    </span>
                  </>
                ) : checkoutStage === 'held' ? (
                  <>
                    <Clock className="h-4 w-4 text-emerald-400" />
                    <span className="text-emerald-200">
                      Stage 1 Complete · {holds.length} supplier holds locked
                    </span>
                  </>
                ) : checkoutStage === 'rolled_back' ? (
                  <>
                    <RotateCcw className="h-4 w-4 text-rose-400" />
                    <span className="font-semibold text-rose-300">
                      Stage 3 Atomic Rollback Complete · All Holds Voided
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <span className="font-semibold text-emerald-300">
                      Stage 3 Complete · All Segments Ticketed
                    </span>
                  </>
                )}
              </div>
              {checkoutStage === 'held' && (
                <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 font-mono-tabular font-semibold text-amber-300">
                  Hold {formatTimer(holdSeconds)}
                </span>
              )}
            </div>

            {/* Segment Verification Rows */}
            <div className="space-y-2 max-h-48 overflow-y-auto oasis-scroll">
              {tripDock.map((seg) => {
                const hold = holds.find((h) => h.segmentId === seg.segmentId);
                return (
                  <div
                    key={seg.segmentId}
                    className="flex items-center justify-between rounded-xl bg-black/40 border border-white/10 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{seg.title}</div>
                      <div className="text-[11px] text-zinc-400">
                        {seg.tierName} · {seg.checkIn} → {seg.checkOut}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono-tabular font-semibold text-white">
                        ${seg.effectiveCost.toLocaleString()}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          checkoutStage === 'validating'
                            ? 'bg-amber-400/20 text-amber-300'
                            : checkoutStage === 'rolled_back'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {checkoutStage === 'validating'
                          ? 'Checking'
                          : checkoutStage === 'rolled_back'
                            ? 'Voided'
                            : seg.pnr
                              ? `PNR ${seg.pnr}`
                              : hold?.holdId ?? 'Held'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Rollback Recovery Report Banner */}
            {checkoutStage === 'rolled_back' && issueResult && (
              <div className="rounded-xl bg-rose-950/50 border border-rose-400/40 p-3 text-xs space-y-1.5">
                <div className="font-semibold text-rose-200">{issueResult.failureReason}</div>
                {issueResult.voidedHolds.map((v) => (
                  <div key={v.holdId} className="font-mono-tabular text-[10.5px] text-rose-300/90">
                    • {v.holdId}: {v.reason}
                  </div>
                ))}
              </div>
            )}

            {/* Stage 2: Isolated PCI Tokenization + Tier 3 Confirmation Gate + Dev Failure Simulator */}
            {checkoutStage === 'held' && paymentToken && (
              <div className="space-y-2.5 rounded-xl bg-white/[0.03] border border-white/10 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-semibold text-emerald-300">
                    <ShieldCheck className="h-4 w-4" /> Stage 2: Isolated PCI Token Ready
                  </span>
                  <span className="rounded bg-black/60 px-2 py-0.5 font-mono-tabular text-[10.5px] text-amber-300 border border-white/10">
                    {paymentToken.token} · {paymentToken.brand} •••• {paymentToken.last4}
                  </span>
                </div>

                <label className="flex items-start gap-2 text-[11px] text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={humanConfirmed}
                    onChange={(e) => setHumanConfirmed(e.target.checked)}
                    className="mt-0.5 accent-amber-400"
                  />
                  <span>
                    <strong>Tier 3 Confirmation Gate:</strong> Authorize atomic capture of $
                    {effectiveTotal.toLocaleString()} (and linked point deductions) with automatic
                    compensation voiding on partial failure.
                  </span>
                </label>

                <label className="flex items-center gap-2 text-[10.5px] text-zinc-400 cursor-pointer pt-1 border-t border-white/10">
                  <input
                    type="checkbox"
                    checked={splitPayEnabled}
                    onChange={(e) => setSplitPayEnabled(e.target.checked)}
                    className="accent-sky-400"
                  />
                  <span>Group Split-Pay Holds (per-traveler tok_oasis_share_* authorization)</span>
                </label>

                {splitPayEnabled && splitSession && (
                  <div className="rounded-xl bg-black/50 border border-sky-400/30 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-sky-200">
                        Split-Pay Mode
                      </span>
                      <select
                        aria-label="Group split pay mode"
                        value={splitPayMode}
                        onChange={(e) => {
                          const mode = e.target.value as SplitPayMode;
                          setSplitPayMode(mode);
                          setSplitSession(
                            createGroupSplitPaySession({
                              holds,
                              mode,
                              participants: travelerOrigins.map((o, idx) => ({
                                userId: o.userId,
                                name: o.name,
                                weight: idx === 0 ? 1.35 : idx === 1 ? 1.0 : 0.7,
                                isSponsor: idx === 0,
                              })),
                            }),
                          );
                        }}
                        className="rounded bg-zinc-900 border border-white/15 px-2 py-0.5 text-[10.5px] text-white"
                      >
                        <option value="bedroom_equity">Bedroom Equity (1.35× / 1.0× / 0.7×)</option>
                        <option value="equal">Equal Split</option>
                        <option value="asymmetric_item_sponsor">Asymmetric Family Sponsor (70/30)</option>
                        <option value="custom_percentage">Custom Percentage</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      {splitSession.shares.map((sh) => (
                        <div
                          key={sh.userId}
                          className="flex items-center justify-between text-[10.5px] rounded-lg bg-white/[0.04] px-2.5 py-1.5"
                        >
                          <span>
                            {sh.name} ({sh.percentage}%) ·{' '}
                            <strong className="font-mono-tabular text-amber-300">
                              ${sh.amountUsd.toLocaleString()}
                            </strong>
                          </span>
                          {sh.authorized ? (
                            <span className="font-mono-tabular text-[9.5px] text-emerald-300">
                              ✓ {sh.shareToken?.slice(0, 18)}…
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setSplitSession((prev) =>
                                  prev ? authorizeTravelerSplitShare(prev, sh.userId) : prev,
                                )
                              }
                              className="rounded bg-sky-400/20 hover:bg-sky-400/35 px-2 py-0.5 text-[10px] font-semibold text-sky-200 cursor-pointer"
                            >
                              Authorize Share
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const res = finalizeGroupSplitPaySession(splitSession);
                        if (res.ok) {
                          confirmAllTripSegments();
                          setCheckoutStage('confirmed');
                          pushNotification({
                            title: 'Group Split-Pay Issued Atomically',
                            body: `All ${splitSession.shares.length} shares cleared (${res.pnrs.join(', ')}).`,
                            channel: 'system',
                          });
                        } else {
                          pushNotification({
                            title: 'Split-Pay Pending',
                            body: res.reason ?? 'Awaiting traveler authorizations.',
                            channel: 'system',
                          });
                        }
                      }}
                      className="w-full rounded-lg bg-sky-400/20 hover:bg-sky-400/30 border border-sky-400/45 py-1.5 text-[11px] font-semibold text-sky-100 cursor-pointer"
                    >
                      Finalize Atomic Group Split-Pay
                    </button>
                  </div>
                )}

                <label className="flex items-center gap-2 text-[10.5px] text-zinc-400 cursor-pointer pt-1 border-t border-white/10">
                  <input
                    type="checkbox"
                    checked={simulatePartialFailure}
                    onChange={(e) => setSimulatePartialFailure(e.target.checked)}
                    className="accent-rose-400"
                  />
                  <span>Dev Mode: Simulate Partial Segment Failure (proves atomic rollback)</span>
                </label>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <div>
                <div className="text-[11px] text-zinc-400">
                  Net Effective Total (Saved ${totalSavings.toLocaleString()})
                </div>
                <div className="text-xl font-bold font-mono-tabular text-white">
                  ${effectiveTotal.toLocaleString()}
                </div>
              </div>

              {checkoutStage === 'confirmed' ? (
                <button
                  type="button"
                  onClick={() => {
                    setCheckoutOpen(false);
                    useOasisStore.getState().setViewMode('on_trip');
                  }}
                  className="oasis-amber-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
                >
                  Open On-Trip Timeline →
                </button>
              ) : checkoutStage === 'rolled_back' ? (
                <button
                  type="button"
                  onClick={() => {
                    setSimulatePartialFailure(false);
                    setCheckoutStage('held');
                  }}
                  className="oasis-amber-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
                >
                  Retry Clean Issue
                </button>
              ) : (
                <button
                  type="button"
                  disabled={checkoutStage !== 'held' || !humanConfirmed}
                  onClick={() => void handleAtomicCheckout()}
                  className="oasis-amber-btn rounded-xl px-5 py-2.5 text-xs disabled:opacity-45 cursor-pointer"
                >
                  Confirm &amp; Issue All Segments
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
