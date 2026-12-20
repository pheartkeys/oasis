import { useMemo, useState } from 'react';
import { CreditCard, Download, ShieldCheck, X } from 'lucide-react';
import { deriveAdvisorFinancials } from '../services/advisorPartition';
import { useConciergeStore } from '../store/conciergeStore';
import { useOasisStore } from '../store/oasisStore';
import type { TravelItem, TripDockSegment } from '../types/oasis';

export interface LedgerRow {
  segmentId: string;
  title: string;
  pnr: string;
  grossClientRateUsd: number;
  netRateUsd: number;
  commissionPercent: number;
  expectedCommissionUsd: number;
  advisorNetSplitUsd: number;
  hostShareUsd: number;
  depositDueUsd: number;
  status: string;
}

export function computeAdvisorLedger(params: {
  tripDock: TripDockSegment[];
  itemsById: Record<string, TravelItem>;
  hostSplitPercent: number; // e.g. 80 = 80% advisor / 20% host
  planningFeeUsd: number;
}): {
  rows: LedgerRow[];
  totalGrossUsd: number;
  totalCommissionUsd: number;
  totalAdvisorNetUsd: number;
  totalHostShareUsd: number;
  planningFeeUsd: number;
} {
  const { tripDock, itemsById, hostSplitPercent, planningFeeUsd } = params;
  const rows: LedgerRow[] = tripDock.map((seg) => {
    const item = itemsById[seg.itemId];
    const fin = item ? deriveAdvisorFinancials(item, hostSplitPercent) : null;
    const commPct = fin?.commissionPercent ?? 12;
    const gross = seg.price;
    const expectedComm = Math.round((gross * commPct) / 100);
    const advisorNet = Math.round((expectedComm * hostSplitPercent) / 100);
    const hostShare = expectedComm - advisorNet;
    const netRate = gross - expectedComm;

    return {
      segmentId: seg.segmentId,
      title: seg.title,
      pnr: seg.pnr ?? 'PENDING',
      grossClientRateUsd: gross,
      netRateUsd: netRate,
      commissionPercent: commPct,
      expectedCommissionUsd: expectedComm,
      advisorNetSplitUsd: advisorNet,
      hostShareUsd: hostShare,
      depositDueUsd: Math.round(gross * 0.25),
      status: seg.status,
    };
  });

  const totalGrossUsd = rows.reduce((a, r) => a + r.grossClientRateUsd, 0);
  const totalCommissionUsd = rows.reduce((a, r) => a + r.expectedCommissionUsd, 0);
  const totalAdvisorNetUsd = rows.reduce((a, r) => a + r.advisorNetSplitUsd, 0) + planningFeeUsd;
  const totalHostShareUsd = rows.reduce((a, r) => a + r.hostShareUsd, 0);

  return {
    rows,
    totalGrossUsd,
    totalCommissionUsd,
    totalAdvisorNetUsd,
    totalHostShareUsd,
    planningFeeUsd,
  };
}

export function exportAdvisorLedgerCsv(
  ledger: ReturnType<typeof computeAdvisorLedger>,
): string {
  const header =
    'SegmentID,Title,PNR,GrossClientUSD,NetRateUSD,CommissionPct,ExpectedCommissionUSD,AdvisorNetSplitUSD,HostShareUSD,DepositDueUSD,Status';
  const lines = ledger.rows.map(
    (r) =>
      `${r.segmentId},"${r.title.replace(/"/g, '""')}",${r.pnr},${r.grossClientRateUsd},${r.netRateUsd},${r.commissionPercent},${r.expectedCommissionUsd},${r.advisorNetSplitUsd},${r.hostShareUsd},${r.depositDueUsd},${r.status}`,
  );
  lines.push(
    `PLANNING-FEE,"Advisor Planning & Concierge Fee",FEE,${ledger.planningFeeUsd},0,100,${ledger.planningFeeUsd},${ledger.planningFeeUsd},0,${ledger.planningFeeUsd},billed`,
  );
  return [header, ...lines].join('\n');
}

export function AdvisorLedgerModal() {
  const open = useOasisStore((s) => s.advisorLedgerOpen);
  const setOpen = useOasisStore((s) => s.setAdvisorLedgerOpen);
  const tripDock = useOasisStore((s) => s.tripDock);
  const items = useOasisStore((s) => s.items);
  const pushNotification = useOasisStore((s) => s.pushNotification);

  const [hostSplitPct, setHostSplitPct] = useState<80 | 90>(80);
  const [planningFeeUsd, setPlanningFeeUsd] = useState(450);
  const [lastAuthToken, setLastAuthToken] = useState<string | null>(null);
  const [exportedCsvPreview, setExportedCsvPreview] = useState<string | null>(null);

  const itemsById = useMemo(() => {
    const map: Record<string, TravelItem> = {};
    for (const it of items) map[it.id] = it;
    return map;
  }, [items]);

  const ledger = useMemo(
    () =>
      computeAdvisorLedger({
        tripDock,
        itemsById,
        hostSplitPercent: hostSplitPct,
        planningFeeUsd,
      }),
    [hostSplitPct, itemsById, planningFeeUsd, tripDock],
  );

  if (!open) return null;

  const handleStageCardAuth = () => {
    const token = `tok_oasis_auth_${Math.random().toString(36).slice(2, 10)}`;
    setLastAuthToken(token);
    useConciergeStore.getState().stageOutbound({
      itemId: tripDock[0]?.itemId ?? 'mvc-maui-ocean-club',
      channel: 'email',
      actionKind: 'payment_capture',
      recipient: 'Client PCI Card Authorization Vault',
      subject: `Client Credit Card Authorization Request (${token})`,
      body: `PCI-isolated authorization link for $${ledger.totalGrossUsd.toLocaleString()} gross itinerary + $${planningFeeUsd} planning fee. Zero raw PAN digits stored.`,
      callerSource: 'human_ui',
    });
  };

  return (
    <div
      data-testid="advisor-ledger-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-xl p-4"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-[24px] border border-violet-400/40"
      >
        <div className="flex items-center justify-between border-b border-white/10 bg-violet-950/45 px-5 py-3.5">
          <div>
            <div className="text-sm font-bold text-white">
              Agency Commission, Deposit &amp; Accounting Ledger
            </div>
            <div className="text-[11px] text-zinc-400">
              Backstage Only · QuickBooks / Xero Export · PCI-Isolated Authorizations
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Commission Ledger"
            onClick={() => setOpen(false)}
            className="rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4 text-xs">
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[10px] text-zinc-400">Gross Client Total</div>
              <div className="mt-1 font-mono-tabular text-base font-bold text-white">
                ${ledger.totalGrossUsd.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl bg-violet-500/15 border border-violet-400/35 p-3">
              <div className="text-[10px] text-violet-200">Expected Commission</div>
              <div className="mt-1 font-mono-tabular text-base font-bold text-violet-200">
                ${ledger.totalCommissionUsd.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 p-3">
              <div className="text-[10px] text-emerald-200">
                Advisor Net ({hostSplitPct}/{100 - hostSplitPct} + Fee)
              </div>
              <div className="mt-1 font-mono-tabular text-base font-bold text-emerald-300">
                ${ledger.totalAdvisorNetUsd.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[10px] text-zinc-400">Host Agency Split</div>
              <div className="mt-1 font-mono-tabular text-base font-bold text-zinc-200">
                ${ledger.totalHostShareUsd.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Host Split & Planning Fee Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/45 border border-white/10 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-zinc-400">Host Split:</span>
              {([80, 90] as const).map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setHostSplitPct(pct)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${
                    hostSplitPct === pct ? 'bg-violet-500 text-white' : 'bg-white/10 text-zinc-300'
                  }`}
                >
                  {pct}/{100 - pct}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-zinc-400">Planning Fee ($):</span>
              <input
                type="number"
                value={planningFeeUsd}
                onChange={(e) => setPlanningFeeUsd(Math.max(0, Number(e.target.value)))}
                className="w-24 rounded-lg bg-zinc-900 border border-white/15 px-2 py-1 font-mono-tabular text-white"
              />
            </div>
          </div>

          {/* Segment Rows */}
          {ledger.rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 p-5 text-center text-zinc-400">
              Pin segments in Trip Dock or decode a GDS PNR to populate commission rows.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-white/[0.05] text-[10px] uppercase text-zinc-400">
                  <tr>
                    <th className="px-3 py-2">Segment</th>
                    <th className="px-3 py-2">PNR</th>
                    <th className="px-3 py-2">Gross</th>
                    <th className="px-3 py-2">Comm %</th>
                    <th className="px-3 py-2">Advisor Net</th>
                    <th className="px-3 py-2">25% Deposit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {ledger.rows.map((r) => (
                    <tr key={r.segmentId}>
                      <td className="px-3 py-2 font-medium text-white">{r.title}</td>
                      <td className="px-3 py-2 font-mono-tabular text-amber-300">{r.pnr}</td>
                      <td className="px-3 py-2 font-mono-tabular text-zinc-200">
                        ${r.grossClientRateUsd.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 font-mono-tabular text-violet-300">
                        {r.commissionPercent}% (${r.expectedCommissionUsd})
                      </td>
                      <td className="px-3 py-2 font-mono-tabular text-emerald-300">
                        ${r.advisorNetSplitUsd.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 font-mono-tabular text-zinc-300">
                        ${r.depositDueUsd.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* PCI Card Auth + QuickBooks / Xero Export */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={handleStageCardAuth}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-3.5 py-2 text-xs font-bold text-black cursor-pointer"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Stage PCI Card Auth (Tier 3 Gate)
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const csv = exportAdvisorLedgerCsv(ledger);
                  setExportedCsvPreview(csv);
                  pushNotification({
                    title: 'QuickBooks / Xero CSV Ready',
                    body: `Generated ${ledger.rows.length + 1} accounting ledger lines.`,
                    channel: 'system',
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-emerald-300" /> Export QuickBooks / Xero CSV
              </button>
            </div>
          </div>

          {lastAuthToken && (
            <div className="inline-flex items-center gap-1.5 text-[10.5px] text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" /> PCI-isolated token staged:{' '}
              <span className="font-mono-tabular">{lastAuthToken}</span>
            </div>
          )}

          {exportedCsvPreview && (
            <pre className="max-h-32 overflow-auto rounded-xl bg-black/70 border border-white/10 p-2.5 font-mono-tabular text-[10px] text-emerald-200">
              {exportedCsvPreview}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
