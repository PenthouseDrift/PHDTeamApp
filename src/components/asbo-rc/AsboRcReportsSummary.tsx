import Link from "next/link";
import { formatGBP } from "@/lib/activity-pricing";
import type { wishlistTotals } from "@/lib/asbo-rc-wishlist";
import type { AsboRcReport } from "@/lib/asbo-rc";

interface AsboRcReportsSummaryProps {
  report: AsboRcReport;
  requests: ReturnType<typeof wishlistTotals> | null;
  detailHref: string;
}

function Stat({
  label,
  value,
  sub,
  tone = "default",
}: {
  label: string;
  value: string;
  /** A smaller line under the main number. */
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
    <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 p-3 sm:p-4">
      <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        {label}
      </p>
      <p className={`mt-1 text-lg sm:text-2xl font-black leading-none ${toneClasses[tone]}`}>
        {value}
      </p>
      {sub && <p className="mt-1.5 text-[10px] sm:text-xs font-bold text-zinc-500 dark:text-zinc-400">{sub}</p>}
    </div>
  );
}

/**
 * ASBO-RC partner dashboard "Reports" section. Deliberately a very quick
 * overview — a couple of headline numbers plus a link to the full report. All
 * the detail (per-item stock, RRP, settlement) lives on the full report page.
 */
export function AsboRcReportsSummary({ report, requests, detailHref }: AsboRcReportsSummaryProps) {
  const { inStockTotals, outstandingToAsboRc, paidToAsboRc, draftTotals } = report;

  return (
    <section className="rounded-2xl border border-teal-200 dark:border-teal-900/60 bg-gradient-to-br from-teal-50/80 to-white dark:from-teal-950/20 dark:to-zinc-900 p-5 sm:p-6 shadow-sm space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/15 border border-teal-500/30 text-lg">
            🏷️
          </span>
          <div>
            <h2 className="text-base sm:text-lg font-black text-zinc-900 dark:text-zinc-100 leading-tight">
              Reports
            </h2>
            <p className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400">
              Your ASBO-RC consignment at Penthouse Drift
            </p>
          </div>
        </div>
        <span className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-teal-100 dark:bg-teal-950/80 border border-teal-300 dark:border-teal-800 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-teal-700 dark:text-teal-300">
          ASBO-RC
        </span>
      </div>

      {/* Quick numbers — always shown (zeros when there's no stock yet). */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {/* The big number is how many different products are in stock; the small one is every unit across them. */}
        <Stat
          label="In stock"
          value={String(inStockTotals.itemCount)}
          sub={`${inStockTotals.unitCount.toLocaleString("en-GB")} ${inStockTotals.unitCount === 1 ? "unit" : "units"} in stock`}
          tone="teal"
        />
        <Link
          href={`${detailHref}#wishlist`}
          prefetch={false}
          className="rounded-xl transition-colors hover:ring-1 hover:ring-teal-500 focus-visible:outline-2 focus-visible:outline-teal-500 [&>div]:h-full"
        >
          <Stat
            label="Requested items"
            value={requests ? String(requests.count) : "—"}
            sub={requests ? [
              requests.totalWanted > 0 && `${requests.totalWanted.toLocaleString("en-GB")} ${requests.totalWanted === 1 ? "unit" : "units"}`,
              requests.generalCount > 0 && `${requests.generalCount} general`,
            ].filter(Boolean).join(" · ") || "No requests" : "Count unavailable"}
            tone="amber"
          />
        </Link>
        <Stat label="Outstanding" value={formatGBP(outstandingToAsboRc)} tone="red" />
        <Stat label="Paid to you" value={formatGBP(paidToAsboRc)} tone="emerald" />
      </div>

      {/* Draft consignment — items stocked but not yet published/live. Shown
          only when there are any, so the quick view stays clean otherwise. */}
      {draftTotals.itemCount > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-amber-300 dark:border-amber-500/40 bg-amber-50/60 dark:bg-amber-500/5 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            <span>📝</span> In draft (not live yet)
          </span>
          <span className="text-sm font-black text-amber-700 dark:text-amber-300">
            {draftTotals.itemCount} {draftTotals.itemCount === 1 ? "item" : "items"}
            <span className="ml-1.5 text-xs font-bold text-amber-700/70 dark:text-amber-300/70">
              ({draftTotals.unitCount.toLocaleString("en-GB")} {draftTotals.unitCount === 1 ? "unit" : "units"})
            </span>
          </span>
        </div>
      )}

      {report.overall.itemCount === 0 && (
        <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
          No ASBO-RC consignment items yet. Items marked &ldquo;Sold by ASBO-RC&rdquo; in the
          marketplace will appear here.
        </p>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <Link
          href={detailHref}
          prefetch={false}
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-teal-700 px-2 py-2 text-center text-xs font-bold text-white transition-colors hover:bg-teal-800 sm:text-sm"
        >
          View full report
        </Link>
        <Link
          href={`${detailHref}?tab=trends#report-tabs`}
          prefetch={false}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-teal-300 px-2 py-2 text-center text-xs font-bold text-teal-800 transition-colors hover:bg-teal-100 sm:text-sm dark:border-teal-700 dark:text-teal-300 dark:hover:bg-teal-950"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m3 17 6-6 4 4 8-9m-6 0h6v6" />
          </svg>
          View trends
        </Link>
      </div>
    </section>
  );
}
