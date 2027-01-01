"use client";

import { ShellIcon } from "@/components/new-shell/shell-icons";
import { activityFilters, filterActivity, type ActivityFilter } from "@/lib/activity-filter";
import { useMemo, useRef, useState, useTransition } from "react";
import { refreshActivityLog, deleteActivity } from "@/actions/admin/activity";
import { markUnpaidAsPaid, waiveUnpaid } from "@/actions/admin/unpaid";
import type { ActivityEntry } from "@/lib/activity";
import { resolveActivityAmount } from "@/lib/activity-pricing";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  timeZone: "Europe/London",
});

function TypeIcon({ item }: { item: ActivityEntry }) {
  const purchase = item.type === "purchase";
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${purchase
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-300"
      : "bg-blue-100 text-blue-800 dark:bg-blue-400/10 dark:text-blue-300"}`}>
      <ShellIcon name={purchase ? "cash" : "checkin"} className="size-5" />
      <span className="sr-only">{purchase ? "Purchase" : "Check-in"}</span>
    </span>
  );
}

function Amount({ item }: { item: ActivityEntry }) {
  if (item.isDev) return <span className="text-sm font-medium text-zinc-400">Simulated</span>;
  if (item.waived) return <span className="text-xs font-bold uppercase tracking-wide text-zinc-400">Waived</span>;
  if (item.unpaid) return <span className="text-xs font-black uppercase tracking-wide text-red-500">Unpaid</span>;
  const resolved = resolveActivityAmount(item);
  return (
    <>
      {resolved !== null
        ? new Intl.NumberFormat("en-GB", { style: "currency", currency: item.currency || "GBP" }).format(resolved)
        : "—"}
    </>
  );
}

function TestBadge() {
  return (
    <span className="mr-2 inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-700 dark:bg-amber-500/20 dark:text-amber-400">
      TEST
    </span>
  );
}

export default function ActivityTableClient({ initialData }: { initialData: ActivityEntry[] }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [isPending, startTransition] = useTransition();
  const itemsPerPage = 20;

  const [filter, setFilter] = useState<ActivityFilter>("All");
  const start = useRef<HTMLDivElement>(null);
  const filteredData = useMemo(() => filterActivity(initialData, searchQuery, filter), [initialData, searchQuery, filter]);
  const totalPages = Math.max(1, Math.ceil(filteredData.length / itemsPerPage));
  const page = Math.min(currentPage, totalPages);
  const paginatedData = filteredData.slice((page - 1) * itemsPerPage, page * itemsPerPage);

  function changePage(next: number) {
    setCurrentPage(next);
    start.current?.scrollIntoView({ block: "start" });
  }

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);

  // Manual override: they've now paid (counts as revenue), or the balance is
  // written off (waived: cleared, no revenue).
  async function settle(item: ActivityEntry, mode: "paid" | "waived") {
    if (mode === "waived" && !window.confirm("Waive this balance? It will be cleared without counting as revenue.")) return;
    setPayingId(item.id);
    const res = mode === "paid" ? await markUnpaidAsPaid(item.id) : await waiveUnpaid(item.id);
    setPayingId(null);
    if (!res.success) alert(res.error);
    else handleRefresh();
  }

  function handleRefresh() {
    startTransition(async () => {
      await refreshActivityLog();
      setCurrentPage(1);
    });
  }

  async function confirmAndDelete() {
    if (!confirmDeleteId) return;
    const id = confirmDeleteId;
    setConfirmDeleteId(null);
    setDeletingId(id);

    const res = await deleteActivity(id);
    setDeletingId(null);
    if (!res.success) {
      alert(res.error || "Failed to delete record");
    } else {
      handleRefresh();
    }
  }

  const paidButton = (item: ActivityEntry) =>
    item.unpaid && !item.isDev ? (
      <span className="mt-1 flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={() => settle(item, "paid")}
          disabled={payingId === item.id}
          className="min-h-9 whitespace-nowrap rounded-lg bg-emerald-600 px-3 text-xs font-black text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
        >
          {payingId === item.id ? "Saving…" : "Mark paid"}
        </button>
        <button
          type="button"
          onClick={() => settle(item, "waived")}
          disabled={payingId === item.id}
          className="min-h-9 rounded-lg px-2.5 text-xs font-bold text-zinc-500 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800"
        >
          Waive
        </button>
      </span>
    ) : null;

  const deleteButton = (item: ActivityEntry) => (
    <button
      type="button"
      onClick={() => setConfirmDeleteId(item.id)}
      disabled={deletingId === item.id}
      aria-label={`Delete record for ${item.memberName}`}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-500 disabled:opacity-50 dark:hover:bg-red-500/10"
      title="Delete Record"
    >
      {deletingId === item.id ? "…" : (
        <svg className="size-4" aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
          <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
        </svg>
      )}
    </button>
  );

  return (
    // @container lets the list switch between cards and a table based on the
    // space this section actually gets (the sidebar eats width on tablets), not
    // on the viewport.
    <div className="@container space-y-4">
      <div ref={start} className="space-y-3 scroll-mt-4">
        <div className="flex gap-2">
          <input
            type="search" aria-label="Search activity" placeholder="Name, ID or description"
            value={searchQuery}
            onChange={event => { setSearchQuery(event.target.value); setCurrentPage(1); }}
            className="h-12 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-4 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
          <button type="button" onClick={handleRefresh} disabled={isPending}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-bold hover:border-amber-400 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900">
            <svg aria-hidden className={isPending ? "size-4 motion-safe:animate-spin" : "size-4"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M20 5v6h-6M4 19v-6h6M20 11a8 8 0 0 0-14-4M4 13a8 8 0 0 0 14 4" />
            </svg>
            {isPending ? "Updating…" : "Refresh"}
          </button>
        </div>
        <div className="activity-filter grid grid-cols-3 gap-1.5 @2xl:grid-cols-6" role="group" aria-label="Activity type or status">
          {activityFilters.map(label => (
            <button key={label} type="button" aria-pressed={filter === label}
              onClick={() => { setFilter(label); setCurrentPage(1); }}>{label}</button>
          ))}
        </div>
        <div className="flex items-center justify-between text-xs font-semibold text-zinc-600 dark:text-zinc-300">
          <span role="status">{filteredData.length.toLocaleString("en-GB")} of {initialData.length.toLocaleString("en-GB")} recent records</span>
          {(filter !== "All" || searchQuery) && (
            <button type="button" className="px-2 py-1 underline underline-offset-2"
              onClick={() => { setFilter("All"); setSearchQuery(""); setCurrentPage(1); }}>Clear filters</button>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900 @3xl:rounded-2xl">
        {filteredData.length === 0 ? (
          <div className="p-12 text-center">
            <span className="mb-3 block text-4xl opacity-50"><ShellIcon name="orders" className="mx-auto size-8" /></span>
            <h3 className="mb-1 text-sm font-bold text-zinc-900 dark:text-zinc-100">No matching activity</h3>
            <p className="text-xs font-medium text-zinc-500">
              {searchQuery || filter !== "All" ? "Try a different search or clear the filters." : "No global activity has been recorded yet."}
            </p>
          </div>
        ) : (
          <>
            {/* Cards: phones and narrow tablets */}
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800 @3xl:hidden">
              {paginatedData.map((item) => (
                <li
                  key={item.id}
                  className={`flex items-start gap-2 py-4 pl-3 pr-1 ${item.isDev ? "bg-amber-50/50 dark:bg-amber-900/10" : ""}`}
                >
                  <TypeIcon item={item} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 [overflow-wrap:anywhere] text-sm font-bold text-zinc-900 dark:text-zinc-100">{item.memberName}</p>
                      <div className="shrink-0 text-right">
                        <p className="text-base font-black text-emerald-600 dark:text-emerald-400">
                          <Amount item={item} />
                        </p>
                      </div>
                    </div>
                    <p className="mt-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {dateFormat.format(item.timestamp)}
                      <span className="font-mono"> · {item.memberId.substring(0, 8)}…</span>
                    </p>
                    <p className="mt-1.5 break-words text-sm leading-snug text-zinc-700 dark:text-zinc-300">
                      {item.isDev && <TestBadge />}
                      {item.description}
                    </p>
                    {paidButton(item)}
                  </div>
                  {deleteButton(item)}
                </li>
              ))}
            </ul>

            {/* Table: wide enough for five columns */}
            <div className="hidden @3xl:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
                  <tr className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                    <th scope="col" className="w-14 px-4 py-3 font-semibold"><span className="sr-only">Type</span></th>
                    <th scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">Date &amp; Time</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Member</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Activity Details</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Amount</th>
                    <th scope="col" className="w-14 px-4 py-3"><span className="sr-only">Delete</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {paginatedData.map((item) => (
                    <tr
                      key={item.id}
                      className={`align-top transition-colors ${
                        item.isDev
                          ? "bg-amber-50/50 hover:bg-amber-50 dark:bg-amber-900/10 dark:hover:bg-amber-900/20"
                          : "hover:bg-zinc-50/50 dark:hover:bg-zinc-800/20"
                      }`}
                    >
                      <td className="px-4 py-3">
                        <TypeIcon item={item} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        {dateFormat.format(item.timestamp)}
                      </td>
                      <td className="max-w-[14rem] px-4 py-3">
                        <div className="truncate font-bold text-zinc-900 dark:text-zinc-100">{item.memberName}</div>
                        <span className="mt-0.5 hidden font-mono text-[10px] font-normal text-zinc-400 @5xl:block">
                          {item.memberId.substring(0, 8)}...
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-zinc-700 dark:text-zinc-300">
                        {item.isDev && <TestBadge />}
                        <span className="break-words leading-snug">{item.description}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-base font-black text-emerald-600 dark:text-emerald-400">
                        <Amount item={item} />
                        <div>{paidButton(item)}</div>
                      </td>
                      <td className="px-2 py-2 text-right">{deleteButton(item)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex flex-col items-center gap-3 @xl:flex-row @xl:justify-between">
          <p className="text-center text-xs font-medium text-zinc-500">
            Showing {(page - 1) * itemsPerPage + 1} to {Math.min(page * itemsPerPage, filteredData.length)} of{" "}
            {filteredData.length} entries
          </p>
          <div className="flex w-full items-center justify-between gap-2 @xl:w-auto @xl:justify-end">
            <button
              type="button"
              onClick={() => changePage(page - 1)}
              disabled={page === 1}
              className="min-h-10 rounded-lg border border-zinc-200 bg-white px-4 text-xs font-semibold transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            >
              Previous
            </button>
            <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => changePage(page + 1)}
              disabled={page === totalPages}
              className="min-h-10 rounded-lg border border-zinc-200 bg-white px-4 text-xs font-semibold transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete record"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm animate-in fade-in duration-200 sm:items-center"
        >
          <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-xl animate-in zoom-in-95 duration-200 dark:bg-zinc-900">
            <div className="p-6 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-red-200 bg-red-100 text-2xl text-red-600 shadow-inner dark:border-red-500/30 dark:bg-red-500/20 dark:text-red-400">
                ⚠️
              </div>
              <h3 className="mb-2 text-xl font-black text-zinc-900 dark:text-zinc-100">Delete this record?</h3>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {initialData.find(entry => entry.id === confirmDeleteId)?.memberName} · {initialData.find(entry => entry.id === confirmDeleteId)?.description}
                <span className="mt-2 block font-bold">This cannot be undone.</span>
              </p>
            </div>
            <div className="flex items-center gap-3 border-t border-zinc-100 bg-zinc-50 px-6 py-4 dark:border-zinc-800 dark:bg-zinc-950">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-11 flex-1 rounded-xl border border-zinc-200 bg-white px-4 text-sm font-bold text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmAndDelete}
                className="min-h-11 flex-1 rounded-xl bg-red-500 px-4 text-sm font-bold text-white shadow-sm transition-all hover:bg-red-600 active:scale-[0.98]"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
