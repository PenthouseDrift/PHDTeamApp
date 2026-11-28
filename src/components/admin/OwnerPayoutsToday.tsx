import Link from "next/link";
import type { FacilitatedPayoutReport } from "@/lib/phd-facilitated";
import { formatGbp } from "@/lib/reserved-display";

/** How many owners to list before "+ N more", and how many items to name for one owner. */
const MAX_OWNERS = 5;
const MAX_ITEM_LINES = 3;

/**
 * Owner payouts still to be made for "Facilitated by PHD" items that have sold: who we owe, how much, and for what.
 * Read-only on the Today screen; settling (mark paid) happens on the Owner Payouts page it links to. Renders nothing
 * when there is nothing outstanding, so it only appears when there is something to do.
 */
export function OwnerPayoutsToday({ report }: { report: FacilitatedPayoutReport | null }) {
  if (!report) return null;

  const owing = report.owners
    .map((owner) => ({ owner, unpaid: owner.rows.filter((r) => !r.paid) }))
    .filter((o) => o.unpaid.length > 0);
  if (owing.length === 0) return null;

  const unpaidUnits = owing.reduce((n, o) => n + o.unpaid.length, 0);

  return (
    <section
      aria-label="Owner payouts"
      className="overflow-hidden rounded-2xl border border-indigo-300/70 bg-white shadow-sm dark:border-indigo-500/30 dark:bg-zinc-900"
    >
      <Link
        href="/admin/facilitated-sales"
        className="flex items-center gap-3 border-b border-indigo-100 bg-indigo-50/70 px-4 py-3.5 transition-colors hover:bg-indigo-50 dark:border-indigo-500/20 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/15"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-xl" aria-hidden>
          🤝
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-black text-zinc-900 dark:text-zinc-100">Owner payouts</span>
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            {unpaidUnits} sold item{unpaidUnits === 1 ? "" : "s"} to pay out
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-lg font-black leading-none text-indigo-700 dark:text-indigo-300">
            {formatGbp(report.outstandingToOwners)}
          </span>
          <span className="block text-[10px] font-bold uppercase tracking-wide text-indigo-800/70 dark:text-indigo-300/70">Owed</span>
        </span>
      </Link>

      <ul className="divide-y divide-zinc-100 px-4 dark:divide-zinc-800">
        {owing.slice(0, MAX_OWNERS).map(({ owner, unpaid }) => (
          <li key={owner.ownerId} className="py-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{owner.ownerName}</span>
              <span className="shrink-0 rounded-full bg-indigo-100 px-2.5 py-1 text-[11px] font-bold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300">
                {formatGbp(owner.outstanding)}
              </span>
            </div>
            <ul className="mt-1 space-y-0.5 text-xs text-zinc-600 dark:text-zinc-300">
              {unpaid.slice(0, MAX_ITEM_LINES).map((row) => (
                <li key={row.saleId} className="flex justify-between gap-2">
                  <span className="min-w-0 truncate">{row.title}</span>
                  <span className="shrink-0 tabular-nums">{formatGbp(row.ownerPayout)}</span>
                </li>
              ))}
              {unpaid.length > MAX_ITEM_LINES && (
                <li className="text-zinc-500 dark:text-zinc-400">
                  + {unpaid.length - MAX_ITEM_LINES} more item{unpaid.length - MAX_ITEM_LINES === 1 ? "" : "s"}
                </li>
              )}
            </ul>
          </li>
        ))}
      </ul>
      {owing.length > MAX_OWNERS && (
        <p className="px-4 pb-2 text-xs text-zinc-500 dark:text-zinc-400">+ {owing.length - MAX_OWNERS} more owners</p>
      )}

      <Link
        href="/admin/facilitated-sales"
        className="flex min-h-12 items-center justify-between gap-2 border-t border-zinc-100 px-4 text-sm font-bold text-indigo-700 transition-colors hover:bg-indigo-50 dark:border-zinc-800 dark:text-indigo-300 dark:hover:bg-indigo-500/10"
      >
        <span>Open owner payouts to mark paid</span>
        <span aria-hidden>→</span>
      </Link>
    </section>
  );
}
