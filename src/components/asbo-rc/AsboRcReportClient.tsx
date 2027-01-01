"use client";

import "./report.css";
import { Fragment, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatGBP } from "@/lib/pricing";
import { markAllAsboRcSalesPaid, setAsboRcSalePaid, deleteAsboRcSale, getPaidAsboRcSales } from "@/actions/asbo-rc";
import { setListingQuantity } from "@/actions/marketplace";
import { AsboRcTrends } from "@/components/asbo-rc/AsboRcTrends";
import { sumTotals } from "@/lib/asbo-rc";
import type { AsboRcReport, AsboRcReportItem, AsboRcSoldOutItem, AsboRcTotals } from "@/lib/asbo-rc";

interface AsboRcReportClientProps {
  initialTab?: Tab;
  report: AsboRcReport;
  /**
   * Read-only mode for the ASBO-RC partner's own view: hides the settlement
   * checkbox/column (only Penthouse Drift admins mark items as paid). Sold
   * items that have been settled are marked as paid.
   */
  readOnly?: boolean;
}

/** "soldOut": what has sold every unit and needs restocking. "trends": what is selling and what is not. */
type Tab = "stock" | "sold" | "soldOut" | "trends";

function TotalsBar({
  totals,
  label,
  readOnly = false,
  settlement,
}: {
  totals: AsboRcTotals;
  label: string;
  readOnly?: boolean;
  /** Sold tab only: how much of what is owed to ASBO-RC has been sent, and how much is still to send. */
  settlement?: { sent: number; remaining: number };
}) {
  return (
    <div
      className={`asbo-totals grid grid-cols-2 gap-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-3 sm:p-4 ${
        settlement ? "sm:grid-cols-3" : readOnly ? "sm:grid-cols-2" : "sm:grid-cols-5"
      }`}
    >
      <Cell label={label} value={`${totals.itemCount} (${totals.unitCount} units)`} />
      {/* Product value figures (Consignment, Avg. unit base) + Penthouse's cut are
          internal — hidden from the ASBO-RC partner view. They only see what
          they're owed. */}
      {!readOnly && <Cell label="Consignment" value={formatGBP(totals.totalRrp)} />}
      {!readOnly && <Cell label="Penthouse share" value={formatGBP(totals.penthouseCut)} tone="amber" />}
      {/* On the sold tab the owed total is split into sent and still to send below, so it isn't shown a third time. */}
      {!settlement && <Cell label="To ASBO-RC" value={formatGBP(totals.owedToAsboRc)} tone="teal" />}
      {!readOnly && (
        <Cell label="Avg. unit base" value={formatGBP(totals.unitCount ? totals.totalRrp / totals.unitCount : 0)} />
      )}
      {settlement && <Cell label="Sent to ASBO-RC" value={formatGBP(settlement.sent)} tone="green" />}
      {settlement && <Cell label="Still to send" value={formatGBP(settlement.remaining)} tone="red" />}
    </div>
  );
}

function Cell({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "amber" | "teal" | "green" | "red";
}) {
  const toneClasses: Record<string, string> = {
    default: "text-zinc-900 dark:text-zinc-100",
    amber: "text-amber-600 dark:text-amber-400",
    teal: "text-teal-600 dark:text-teal-400",
    green: "text-emerald-600 dark:text-emerald-400",
    red: "text-red-600 dark:text-red-400",
  };
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">{label}</p>
      <p className={`mt-0.5 text-sm sm:text-base font-black ${toneClasses[tone]}`}>{value}</p>
    </div>
  );
}

export function AsboRcReportClient({ report, readOnly = false, initialTab = "sold" }: AsboRcReportClientProps) {
  const router = useRouter();
  // Opens on what has sold and what is owed, which is what the report is mostly used for.
  const [lowStock, setLowStock] = useState(false);
  const [stockSearch, setStockSearch] = useState("");
  const [tab, setTab] = useState<Tab>(initialTab);
  // The report can stream in after the browser has tried to follow the dashboard fragment.
  useEffect(() => {
    const hash = window.location.hash;
    if (hash !== "#report-tabs" && hash !== "#wishlist") return;
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [initialTab]);
  const [isPending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  // The settlement controls (Paid checkbox + delete) only appear on the sold
  // tab for admins (never in the ASBO-RC partner's read-only view).
  const showManageColumn = tab === "sold" && !readOnly;

  // The sales already sent to ASBO-RC are not part of the page's data: only their totals are. Their rows are fetched when the
  // "Sent to ASBO-RC" list is opened, and fetched again if a sale is sent, unsent or deleted while it is open.
  const [paidOpen, setPaidOpen] = useState(false);
  const paidKey = `${report.paid.count}:${report.paid.totals.owedToAsboRc}`;
  const [paidLoaded, setPaidLoaded] = useState<{ key: string; rows: AsboRcReportItem[] | null } | null>(null);
  useEffect(() => {
    if (!paidOpen) return;
    let cancelled = false;
    getPaidAsboRcSales()
      .then((rows) => {
        if (!cancelled) setPaidLoaded({ key: paidKey, rows });
      })
      .catch(() => {
        if (!cancelled) setPaidLoaded({ key: paidKey, rows: null });
      });
    return () => {
      cancelled = true;
    };
  }, [paidOpen, paidKey]);
  const paidLoading = paidOpen && paidLoaded?.key !== paidKey;
  const paidRows = paidLoaded?.key === paidKey ? paidLoaded.rows : null;

  const [settling, setSettling] = useState(false);
  const [settlementNotice, setSettlementNotice] = useState<{ message: string; error: boolean } | null>(null);
  function handleSettleAll() {
    if (readOnly || isPending || settling || !report.sold.length) return;
    setSettling(true);
    setSettlementNotice(null);
    startTransition(async () => {
      try {
        const result = await markAllAsboRcSalesPaid(report.sold.map(item => item.rowKey));
        if (!result.success) {
          router.refresh();
          setSettlementNotice({ message: result.error, error: true });
        } else {
          const { count, amount } = result.data;
          if (!count) router.refresh();
          setSettlementNotice({
            message: count
              ? `Marked ${count} ${count === 1 ? "sale" : "sales"} paid to ASBO-RC · ${formatGBP(amount)}`
              : "No sales needed updating. The report has been refreshed.",
            error: false,
          });
        }
      } catch {
        router.refresh();
        setSettlementNotice({ message: "Could not confirm settlement. Check the report before retrying.", error: true });
      } finally {
        setSettling(false);
      }
    });
  }

  const handleTogglePaid = (item: AsboRcReportItem) => {
    if (!item.saleId || settling) return;
    setSettlementNotice(null);
    setBusyId(item.rowKey);
    startTransition(async () => {
      const res = await setAsboRcSalePaid(item.saleId!, !item.paid);
      setBusyId(null);
      if (!res.success) alert(res.error);
    });
  };

  const handleSetQuantity = (item: AsboRcReportItem, nextTotalQuantity: number) => {
    const soldCount = item.soldCount ?? 0;
    // Total quantity can never go below what's already sold.
    const clamped = Math.max(soldCount, Math.max(1, Math.floor(nextTotalQuantity)));
    if (clamped === (item.totalQuantity ?? 0)) return;
    setBusyId(item.rowKey);
    startTransition(async () => {
      const res = await setListingQuantity(item.listingId, clamped);
      setBusyId(null);
      if (!res.success) alert(res.error);
    });
  };

  const handleDeleteSale = (item: AsboRcReportItem) => {
    if (!item.saleId || settling) return;
    setSettlementNotice(null);
    if (
      !confirm(
        `Delete this sale of "${item.title}"? This removes it from the settlement ledger permanently (use only to correct a mistake). It does not change the listing's stock.`
      )
    ) {
      return;
    }
    setBusyId(item.rowKey);
    startTransition(async () => {
      const res = await deleteAsboRcSale(item.saleId!);
      setBusyId(null);
      if (!res.success) alert(res.error);
    });
  };

  // The sold tab lists only what is still to be sent; what has been sent is in the dropdown under it.
  const query = tab === "stock" ? stockSearch.trim().toLowerCase() : "";
  const filtered = tab === "stock" && (lowStock || !!query);
  const items = tab !== "stock" ? report.sold : filtered
    ? report.inStock.filter(item => (!lowStock || item.quantity <= 2) && item.title.toLowerCase().includes(query))
    : report.inStock;
  // The headline figures cover every sale, sent or not. The table's own total row covers the rows in the table.
  const totals = tab === "stock" ? report.inStockTotals : report.soldTotals;
  const tableTotals = filtered ? sumTotals(items) : tab === "stock" ? report.inStockTotals : report.unpaidTotals;

  // Column span of the data columns after the Product cell — used for date
  // section rows. Read-only (ASBO): Qty, RRP, To ASBO-RC = 3 (Consignment and
  // Penthouse share hidden). Admin: Qty, RRP, Consignment, Penthouse share, To ASBO = 5.
  const dataColSpan = readOnly ? 3 : 5;

  // Group sold rows into date sections (newest day first). Each group carries a
  // subtotal of units + money owed for that day.
  const groupByDay = (rows: AsboRcReportItem[]) => {
    const byDay = new Map<string, { label: string; sortKey: number; rows: AsboRcReportItem[] }>();
    for (const row of rows) {
      const ts = row.soldAt ?? row.createdAt ?? 0;
      const d = new Date(ts);
      // Group key by calendar day (local time).
      const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const key = String(dayStart);
      if (!byDay.has(key)) {
        byDay.set(key, {
          label: ts
            ? d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
            : "Date unknown",
          sortKey: dayStart,
          rows: [],
        });
      }
      byDay.get(key)!.rows.push(row);
    }
    return [...byDay.values()]
      .sort((a, b) => b.sortKey - a.sortKey) // newest day first
      .map((g) => ({
        ...g,
        unitCount: g.rows.length,
        owed: g.rows.reduce((s, r) => s + r.owedToAsboRc, 0),
      }));
  };
  const soldGroups = tab === "sold" ? groupByDay(items) : [];
  const paidGroups = tab === "sold" && paidRows ? groupByDay(paidRows) : [];

  const renderRow = (item: AsboRcReportItem) => {
    const settled = tab === "sold" && item.paid;
    return (
      <tr
        key={item.rowKey}
        className={`asbo-line transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/40 ${
          settled ? "asbo-paid" : ""
        }`}
      >
        {showManageColumn && (
          <td data-manage="" className="px-3 py-3">
            <div className="flex items-center gap-2">
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={item.paid}
                  disabled={settling || (isPending && busyId === item.rowKey)}
                  onChange={() => handleTogglePaid(item)}
                  title={item.paid ? "Mark as unpaid" : "Mark as paid to ASBO-RC"}
                  className="h-5 w-5 rounded border-zinc-300 text-emerald-500 focus:ring-emerald-500 dark:border-zinc-600 cursor-pointer disabled:opacity-50"
                />
                <span className="asbo-control-label">{item.paid ? "Paid to ASBO-RC" : "Mark as paid to ASBO-RC"}</span>
              </label>
              <button
                type="button"
                onClick={() => handleDeleteSale(item)}
                disabled={settling || (isPending && busyId === item.rowKey)}
                title="Delete this sale record (correct a mistake)"
                aria-label="Delete sale record"
                className="flex size-10 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                </svg>
              </button>
            </div>
          </td>
        )}
        <td data-title="" className="px-3 py-3">
          <div className="flex items-center gap-2.5">
            {item.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.image}
                alt="" loading="lazy"
                className="h-9 w-9 rounded-md object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
              />
            ) : (
              <div className="h-9 w-9 rounded-md bg-zinc-100 dark:bg-zinc-800 shrink-0" />
            )}
            <span
              className="font-medium text-zinc-900 dark:text-zinc-100"
            >
              {item.title}
              {settled && (
                <span className="asbo-paid-tag ml-2 inline-flex items-center rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300 no-underline">
                  Paid
                </span>
              )}
            </span>
          </div>
        </td>
        <td data-qty="" data-label={tab === "stock" ? "Stock" : "Quantity"} className="px-3 py-3 text-right tabular-nums">
          {tab === "stock" && !readOnly ? (
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                aria-label="Decrease total quantity"
                onClick={() => handleSetQuantity(item, (item.totalQuantity ?? 1) - 1)}
                disabled={
                  (isPending && busyId === item.rowKey) ||
                  (item.totalQuantity ?? 1) <= Math.max(1, item.soldCount ?? 0)
                }
                className="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-300 text-sm font-bold text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                −
              </button>
              <span className="min-w-[3rem] text-center font-bold" title={`${item.quantity} available of ${item.totalQuantity} total (${item.soldCount ?? 0} sold)`}>
                {item.quantity}
                {(item.soldCount ?? 0) > 0 && (
                  <span className="font-normal text-zinc-400 dark:text-zinc-500">/{item.totalQuantity}</span>
                )}
              </span>
              <button
                type="button"
                aria-label="Increase total quantity"
                onClick={() => handleSetQuantity(item, (item.totalQuantity ?? 0) + 1)}
                disabled={isPending && busyId === item.rowKey}
                className="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-300 text-sm font-bold text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                +
              </button>
            </div>
          ) : (
            item.quantity
          )}
        </td>
        <td data-label={tab === "stock" ? "Avg. base" : "Base"} data-short={tab === "stock" ? "Avg. base" : "Base"} className="px-3 py-3 text-right tabular-nums">
          {formatGBP(item.rrp)}
        </td>
        {/* Total value column is internal — hidden from the ASBO partner view. */}
        {!readOnly && (
          <td data-label="Consignment" data-short="Total" className="px-3 py-3 text-right tabular-nums font-semibold">
            {formatGBP(item.totalRrp)}
          </td>
        )}
        {!readOnly && (
          <td data-label="Penthouse share" data-short="Penthouse" className="px-3 py-3 text-right tabular-nums text-amber-600 dark:text-amber-400">
            {formatGBP(item.penthouseCut)}
          </td>
        )}
        <td data-label="To ASBO-RC" data-short="ASBO-RC"
          className={`px-3 py-3 text-right tabular-nums font-bold ${
            // Sold rows: green once it has been sent to ASBO-RC, red while it is still to send.
            tab === "sold"
              ? item.paid
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-red-600 dark:text-red-400"
              : "text-teal-600 dark:text-teal-400"
          }`}
        >
          {formatGBP(item.owedToAsboRc)}
        </td>
      </tr>
    );
  };

  const tableHead = (
    <thead className="bg-zinc-50 dark:bg-zinc-800/50 border-b border-zinc-200 dark:border-zinc-800 text-left text-zinc-600 dark:text-zinc-400">
      <tr>
        {showManageColumn && <th className="px-3 py-3 font-medium w-20">Paid</th>}
        <th className="px-3 py-3 font-medium">Product</th>
        <th className="px-3 py-3 font-medium text-right">{tab === "stock" ? "Stock" : "Qty"}</th>
        <th className="px-3 py-3 font-medium text-right">{tab === "stock" ? "Avg. base" : "Base"}</th>
        {!readOnly && <th className="px-3 py-3 font-medium text-right">Consignment</th>}
        {!readOnly && <th className="px-3 py-3 font-medium text-right">Penthouse share</th>}
        <th className="px-3 py-3 font-medium text-right">To ASBO-RC</th>
      </tr>
    </thead>
  );

  /** Sold rows under a header for each day. */
  const renderSoldGroups = (groups: ReturnType<typeof groupByDay>) =>
    groups.map((group) => (
      <Fragment key={`grp-${group.sortKey}`}>
        {/* Date section header */}
        <tr className="bg-zinc-100/80 dark:bg-zinc-800/70">
          {showManageColumn && <td data-spacer="" className="px-3 py-2" />}
          <td data-date="" colSpan={1} className="px-3 py-2 text-xs font-black uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
            Sold {group.label}
          </td>
          <td data-units="" colSpan={dataColSpan - 1} className="px-3 py-2 text-right text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            {group.unitCount} unit{group.unitCount === 1 ? "" : "s"}
          </td>
          <td data-subtotal="" className="px-3 py-2 text-right text-xs font-black tabular-nums text-teal-600 dark:text-teal-400">{formatGBP(group.owed)}</td>
        </tr>
        {group.rows.map((item) => renderRow(item))}
      </Fragment>
    ));

  return (
    <div className="club-report asbo-report space-y-4" data-access={readOnly ? "partner" : "staff"} data-view={tab}>
      {/* Overall headline totals */}
      <div className={`grid grid-cols-2 gap-2.5 ${readOnly ? "" : "max-sm:[&>*:last-child]:col-span-2 sm:grid-cols-3"}`}>
        <Headline
          label="Products in stock"
          value={String(report.inStockTotals.itemCount)}
          sub={(() => {
            // Admin sees the consignment VALUE alongside each count; the ASBO
            // read-only view stays counts-only (no product value figures).
            // The big number is how many different products are in stock. Underneath: the units across them (so 78 units is
            // not mistaken for 78 products), then how many products have ever been listed, sold out ones included.
            const units = (n: number) => `${n.toLocaleString("en-GB")} ${n === 1 ? "unit" : "units"}`;
            const listed = `${report.overall.itemCount} listed in all`;
            const stockPart = readOnly
              ? `${units(report.inStockTotals.unitCount)} · ${listed}`
              : `${units(report.inStockTotals.unitCount)} (${formatGBP(report.inStockTotals.totalRrp)}) · ${listed}`;
            if (report.draftTotals.itemCount <= 0) return stockPart;
            const draftPart = readOnly
              ? `${report.draftTotals.itemCount} in draft · ${units(report.draftTotals.unitCount)}`
              : `${report.draftTotals.itemCount} in draft · ${units(report.draftTotals.unitCount)} (${formatGBP(report.draftTotals.totalRrp)})`;
            return `${stockPart} · ${draftPart}`;
          })()}
        />
        {/* Owed to ASBO = 93% of consignment for all stock still on hand PLUS
            93% owed on items sold but not yet paid. In other words, the full
            consignment liability minus anything already sold AND settled. */}
       
      
       
        <Headline
          label="Owed to ASBO-RC"
          value={formatGBP(
            Math.round((report.inStockTotals.owedToAsboRc + report.outstandingToAsboRc) * 100) / 100
          )}
          sub={`${report.inStockTotals.unitCount} units in stock + ${report.sold.length} sold unpaid`}
          tone="teal"
        />
        {/* Penthouse margin — REALISED (sold items only). Admin only. */}
        {!readOnly && (
          <Headline
            label="Penthouse margin (sold)"
            value={formatGBP(report.soldTotals.penthouseCut)}
            sub={
              report.soldTotals.totalUplift > 0
                ? `incl. ${formatGBP(report.soldTotals.totalUplift)} uplift`
                : undefined
            }
            tone="amber"
          />
        )}
      </div>

      {/* Admin-only: realised sell value + uplift from sold items. */}
      {!readOnly && report.soldTotals.unitCount > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          <Headline label="Sell value (sold)" value={formatGBP(report.soldTotals.totalSell)} />
          <Headline
            label="Uplift kept (sold)"
            value={formatGBP(report.soldTotals.totalUplift)}
            tone="emerald"
          />
        </div>
      )}

      {/* Admin-only: POTENTIAL — value of stock still on hand (not yet sold),
          kept clearly separate from the realised figures above so selling never
          inflates "owed"/"margin". */}
      {!readOnly && (report.inStockTotals.unitCount > 0 || report.draftTotals.unitCount > 0) && (
        <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/60 dark:bg-zinc-900/40 p-3 sm:p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Stock on hand (potential — not yet sold)
          </p>
          <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
            <span className="text-zinc-600 dark:text-zinc-300">
              Live: <span className="font-bold">{report.inStockTotals.unitCount}</span> units ·{" "}
              {formatGBP(report.inStockTotals.totalRrp)} consignment
            </span>
            <span className="text-zinc-600 dark:text-zinc-300">
              If sold: <span className="font-bold">{formatGBP(report.inStockTotals.penthouseCut)}</span> margin
            </span>
            {report.draftTotals.unitCount > 0 && (
              <>
                <span className="text-zinc-500 dark:text-zinc-400">
                  Draft: {report.draftTotals.unitCount} units · {formatGBP(report.draftTotals.totalRrp)} consignment
                </span>
                <span className="text-zinc-500 dark:text-zinc-400">
                  If sold: {formatGBP(report.draftTotals.penthouseCut)} margin
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Settlement progress for sold items */}
      <div className="grid grid-cols-2 gap-2.5">
        <Headline label="Outstanding to ASBO-RC" value={formatGBP(report.outstandingToAsboRc)} tone="red" />
        <Headline label="Paid to ASBO-RC" value={formatGBP(report.paidToAsboRc)} tone="emerald" />
      </div>

      {/* Tabs */}
      <div id="report-tabs" role="group" aria-label="ASBO-RC reports" className="asbo-switch scroll-mt-24">
        <TabButton active={tab === "stock"} onClick={() => setTab("stock")} count={report.inStock.length}
          icon="m12 3 9 5v9l-9 5-9-5V8z M3 8l9 5 9-5M12 13v9M7.5 5.5l9 5">
          Products &amp; Stock
        </TabButton>
        <TabButton active={tab === "sold"} onClick={() => setTab("sold")} count={report.sold.length + report.paid.count}
          icon="M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21z M9 8h6M9 12h4">
          Sold / Settlement
        </TabButton>
        <TabButton active={tab === "soldOut"} onClick={() => setTab("soldOut")} count={report.soldOut.length}
          icon="M3 4h18v5H3zM5 9v11h14V9M9 14h6">
          Sold out
        </TabButton>
        <TabButton active={tab === "trends"} onClick={() => setTab("trends")}
          icon="M3 17l6-6 4 4 8-9m-6 0h6v6">
          Trends
        </TabButton>
      </div>

      {tab === "soldOut" && <SoldOutTable rows={report.soldOut} readOnly={readOnly} />}
      {/* Mounted only while open, so the sales are only read when someone looks at the trends. */}
      {tab === "trends" && (
        <AsboRcTrends
          inStock={report.inStock}
          soldOut={report.soldOut}
          refreshKey={`${report.soldTotals.unitCount}:${report.soldTotals.totalRrp}`}
        />
      )}

      {(tab === "stock" || tab === "sold") && (
      <TotalsBar
        totals={totals}
        label={tab === "stock" ? "In stock" : "Sold"}
        readOnly={readOnly}
        settlement={tab === "sold" ? { sent: report.paidToAsboRc, remaining: report.outstandingToAsboRc } : undefined}
      />
      )}

      {showManageColumn && report.sold.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-700 dark:bg-amber-400/5">
          <div>
            <p className="text-sm font-bold tabular-nums">
              {report.sold.length} unpaid {report.sold.length === 1 ? "sale" : "sales"} · {formatGBP(report.outstandingToAsboRc)}
            </p>
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
              Use after paying ASBO-RC. This updates the report only.
            </p>
          </div>
          <button type="button" disabled={isPending || settling} onClick={handleSettleAll}
            className="min-h-11 shrink-0 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-black hover:bg-amber-300 disabled:opacity-50">
            {settling ? "Updating sales…" : "Mark all paid to ASBO-RC"}
          </button>
        </div>
      )}
      {showManageColumn && settlementNotice && (
        <p role={settlementNotice.error ? "alert" : "status"}
          className={`text-sm font-semibold ${settlementNotice.error ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"}`}>
          {settlementNotice.message}
        </p>
      )}

      {tab === "stock" && (report.inStock.length > 0 || query) && (
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            aria-label="Filter stock by product name"
            placeholder="Filter by name"
            value={stockSearch}
            onChange={event => setStockSearch(event.target.value)}
            className="min-h-11 min-w-0 basis-full rounded-xl border border-zinc-300 bg-white px-3 sm:flex-1 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <button type="button" aria-pressed={lowStock} onClick={() => setLowStock(!lowStock)}
            className="min-h-11 rounded-xl border border-zinc-300 px-3 text-xs font-bold aria-pressed:border-amber-400 aria-pressed:bg-amber-400 aria-pressed:text-black dark:border-zinc-700">
            Low stock · 1–2 left
          </button>
          <span role="status" className="text-xs text-zinc-600 dark:text-zinc-300">
            {items.length} of {report.inStock.length} products
          </span>
        </div>
      )}
      {/* Table */}
      {tab === "soldOut" || tab === "trends" ? null : items.length === 0 ? (
        <div
          className={`rounded-xl border border-dashed p-10 text-center text-sm ${
            tab === "sold" && report.paid.count > 0
              ? "border-emerald-300 bg-emerald-50/60 font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/20 dark:text-emerald-300"
              : "border-zinc-200 bg-white text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
          }`}
        >
          {filtered ? "No matching products. Try changing your filters." : tab === "stock"
            ? "No ASBO-RC items in stock. Mark a marketplace item \u201cSold by ASBO-RC\u201d to add it here."
            : report.paid.count > 0
              ? "Everything sold has been sent to ASBO-RC."
              : "No ASBO-RC items sold yet."}
        </div>
      ) : (
        <div className="club-panel report-frame overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <table className="report-table w-full text-sm">
            {tableHead}
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/50">
              {tab === "stock" ? items.map((item) => renderRow(item)) : renderSoldGroups(soldGroups)}
            </tbody>
            <tfoot className="border-t-2 border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50 font-black">
              <tr>
                {showManageColumn && <td data-spacer="" className="px-3 py-3" />}
                <td data-title="" className="px-3 py-3 text-zinc-900 dark:text-zinc-100">{tab === "sold" ? "Still to send" : filtered ? "Filtered total" : "Totals"}</td>
                <td data-label="Units" className="px-3 py-3 text-right tabular-nums">{tableTotals.unitCount}</td>
                <td data-spacer="" className="px-3 py-3" />
                {!readOnly && (
                  <td data-label="Consignment" data-short="Total" className="px-3 py-3 text-right tabular-nums">{formatGBP(tableTotals.totalRrp)}</td>
                )}
                {!readOnly && (
                  <td data-label="Penthouse share" data-short="Penthouse" className="px-3 py-3 text-right tabular-nums text-amber-600 dark:text-amber-400">
                    {formatGBP(tableTotals.penthouseCut)}
                  </td>
                )}
                <td data-label="To ASBO-RC" data-short="ASBO-RC" className="px-3 py-3 text-right tabular-nums text-teal-600 dark:text-teal-400">
                  {formatGBP(tableTotals.owedToAsboRc)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Sold and already sent to ASBO-RC. Closed to begin with: the rows are only fetched when it is opened, and the totals above
          already include them. */}
      {tab === "sold" && report.paid.count > 0 && (
        <div className="overflow-hidden rounded-xl border border-emerald-200 bg-white dark:border-emerald-900/50 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setPaidOpen((open) => !open)}
            aria-expanded={paidOpen}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-emerald-50/60 dark:hover:bg-emerald-950/20"
          >
            <span className="flex items-center gap-2.5">
              <span aria-hidden className={`text-xs text-emerald-600 transition-transform dark:text-emerald-400 ${paidOpen ? "rotate-90" : ""}`}>
                ▶
              </span>
              <span className="text-sm font-black text-emerald-700 dark:text-emerald-300">Sent to ASBO-RC</span>
              <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                {report.paid.totals.unitCount} unit{report.paid.totals.unitCount === 1 ? "" : "s"}
              </span>
            </span>
            <span className="text-sm font-black tabular-nums text-emerald-600 dark:text-emerald-400">{formatGBP(report.paid.totals.owedToAsboRc)}</span>
          </button>
          {paidOpen && (
            <div className="border-t border-emerald-200 dark:border-emerald-900/50">
              {paidLoading ? (
                <p role="status" className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  Loading the sent sales…
                </p>
              ) : !paidRows ? (
                <p role="alert" className="p-6 text-center text-sm font-semibold text-red-600 dark:text-red-400">
                  Could not load the sent sales. Close this and open it again to retry.
                </p>
              ) : paidRows.length === 0 ? (
                <p className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">Nothing has been sent yet.</p>
              ) : (
                <div className="report-frame overflow-x-auto">
                  <table className="report-table w-full text-sm">
                    {tableHead}
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/50">{renderSoldGroups(paidGroups)}</tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "sold" && report.sold.length > 0 && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {readOnly
            ? "Each row is one sold unit still to be sent to ASBO-RC by Penthouse Drift. Units already sent are in the Sent to ASBO-RC list below, which opens when you tap it. These stay on record even when more stock comes in."
            : "Each row is one sold unit \u2014 tick it once you\u2019ve manually sent ASBO-RC their share, and it moves into the Sent to ASBO-RC list below. These records are permanent and survive restocking; use the \ud83d\uddd1 delete only to correct a mistaken sale (it does not change listing stock)."}
        </p>
      )}

      {tab === "stock" && !readOnly && report.inStock.length > 0 && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Use the −/+ buttons to adjust a product&apos;s total stock (e.g. when ASBO-RC sends more).
          The change applies everywhere instantly — marketplace, website, and dashboard. The number
          shown is what&apos;s currently available; already-sold units aren&apos;t affected.
        </p>
      )}
    </div>
  );
}

function Headline({
  label,
  value,
  sub,
  tone = "default",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "amber" | "teal" | "emerald" | "red";
}) {
  const toneClasses: Record<string, string> = {
    default: "text-zinc-900 dark:text-zinc-100",
    amber: "text-amber-600 dark:text-amber-400",
    teal: "text-teal-600 dark:text-teal-400",
    emerald: "text-emerald-600 dark:text-emerald-400",
    red: "text-red-600 dark:text-red-400",
  };
  return (
    <div className="club-panel club-metric border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 sm:p-4">
      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">{label}</p>
      <p className={`mt-2 text-xl sm:text-2xl font-black tracking-tight leading-none ${toneClasses[tone]}`}>{value}</p>
      {sub && <p className="mt-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">{sub}</p>}
    </div>
  );
}

function TabButton({
  icon,
  count,
  active,
  onClick,
  children,
}: {
  icon: string;
  count?: number;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={icon} />
      </svg>
      <span>{children}</span>
      {count !== undefined && <span className="asbo-count">{count}</span>}
    </button>
  );
}

/**
 * Every live ASBO-RC product, or variant, that has sold all its units, so it can be restocked. Most recently sold out first.
 * Restocking (raising the quantity on the listing) moves it back to Products & Stock. The ASBO-RC partner sees the same list
 * without the Restock links, since only Penthouse Drift staff can edit the listings.
 */
function SoldOutTable({ rows, readOnly = false }: { rows: AsboRcSoldOutItem[]; readOnly?: boolean }) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
        Nothing has sold out. Every ASBO-RC product still has stock.
      </div>
    );
  }
  const units = rows.reduce((sum, r) => sum + r.unitsSold, 0);
  return (
    <div className="space-y-2">
      <div className="club-panel report-frame overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <span className="size-2 rounded-full bg-rose-500" aria-hidden="true" />
            Out of stock
          </h3>
          <span className="text-xs font-semibold tabular-nums text-zinc-600 dark:text-zinc-300">
            {rows.length} {rows.length === 1 ? "item" : "items"} · {units} {units === 1 ? "unit" : "units"} sold
          </span>
        </div>
        <table className="report-table w-full text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-left text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-400">
            <tr>
              <th className="px-3 py-3 font-medium">Product</th>
              <th className="px-3 py-3 text-right font-medium">Units sold</th>
              <th className="px-3 py-3 text-right font-medium">RRP</th>
              <th className="px-3 py-3 text-right font-medium">Last sold</th>
              {!readOnly && (
                <th className="px-3 py-3 text-right font-medium">
                  <span className="sr-only">Restock</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/50">
            {rows.map((row) => (
              <tr key={row.rowKey} className="asbo-line transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                <td data-title="" className="px-3 py-3">
                  <div className="flex items-center gap-2.5">
                    {row.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={row.image}
                        loading="lazy" alt=""
                        className="h-9 w-9 shrink-0 rounded-md border border-zinc-200 object-contain dark:border-zinc-700"
                      />
                    ) : (
                      <div className="h-9 w-9 shrink-0 rounded-md bg-zinc-100 dark:bg-zinc-800" />
                    )}
                    <span className="min-w-0">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">{row.title}</span>
                      {row.variantName && <span className="asbo-variant">{row.variantName}</span>}
                    </span>
                  </div>
                </td>
                <td data-label="Units sold" className="px-3 py-3 text-right tabular-nums">{row.unitsSold}</td>
                <td data-label="RRP" className="px-3 py-3 text-right tabular-nums">{formatGBP(row.rrp)}</td>
                <td data-label="Last sold" className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-zinc-600 dark:text-zinc-300">
                  {row.lastSoldAt
                    ? new Date(row.lastSoldAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
                    : "—"}
                </td>
                {!readOnly && (
                  <td data-actions="" className="px-3 py-3 text-right">
                    <Link
                      prefetch={false}
                      href={`/marketplace/${row.listingId}/edit`}
                      aria-label={`Restock ${row.title}${row.variantName ? " · " + row.variantName : ""}`}
                      className="inline-flex min-h-10 items-center justify-center whitespace-nowrap rounded-lg bg-teal-50 px-3 text-xs font-bold text-teal-800 transition-colors hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-200 dark:hover:bg-teal-900"
                    >
                      Restock
                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </Link>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-zinc-200 bg-zinc-50 font-black dark:border-zinc-700 dark:bg-zinc-800/50">
            <tr>
              <td data-title="" className="px-3 py-3 text-zinc-900 dark:text-zinc-100">
                {rows.length} sold out
              </td>
              <td data-label="Units sold" className="px-3 py-3 text-right tabular-nums">{units}</td>
              <td data-spacer="" colSpan={readOnly ? 2 : 3} />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Live ASBO-RC products that have sold every unit. A product with variations shows each variant that has sold out, even if
        other variants are still in stock.{" "}
        {readOnly
          ? "Once Penthouse Drift restocks an item, it moves back to Products & Stock."
          : "Restock opens the listing; raise its quantity and it moves back to Products & Stock."}
      </p>
    </div>
  );
}
