"use client";

import { useEffect, useMemo, useState } from "react";
import { getAsboRcTrendData } from "@/actions/asbo-rc";
import { formatGBP } from "@/lib/pricing";
import type { AsboRcReportItem, AsboRcSoldOutItem, AsboRcTrendData } from "@/lib/asbo-rc";
import { batchesFrom, DAY_MS, formatDuration, LAUNCH_WINDOW_DAYS, launchSpeeds, rankBatches, timePerUnit } from "@/lib/asbo-rc-trends";

/** Rows in the best sellers, quickest sellers and restocks lists. */
const TOP_SELLERS = 10;
/** A product in stock with no sale for this many days counts as not selling. */
const NOT_SELLING_DAYS = 30;
/** A product that has never sold is only listed once it has been on sale this many months, so new stock has time to sell. */
const NEVER_SOLD_AFTER_MONTHS = 2;

const shortDate = (ts: number) => new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const fullDate = (ts: number) => new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const plural = (n: number, word: string) => `${n.toLocaleString("en-GB")} ${word}${n === 1 ? "" : "s"}`;

/**
 * What is selling and what is not, for ASBO-RC stock. The sales come from the permanent ledger (loaded when the tab is
 * first opened); what is in stock comes from the report already on the page. Consignment figures only, so the ASBO-RC
 * partner can see it too.
 */
export function AsboRcTrends({
  inStock,
  soldOut,
  refreshKey,
}: {
  inStock: AsboRcReportItem[];
  soldOut: AsboRcSoldOutItem[];
  /** Changes when the report's sales change, so the ledger is read again. */
  refreshKey: string;
}) {
  const [loaded, setLoaded] = useState<{ key: string; data: AsboRcTrendData | null; at: number } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getAsboRcTrendData()
      .then((data) => {
        if (!cancelled) setLoaded({ key: refreshKey, data, at: Date.now() });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key: refreshKey, data: null, at: Date.now() });
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey, retry]);

  const loading = loaded?.key !== refreshKey;
  const data = loaded?.key === refreshKey ? loaded.data : null;

  // When the sales were loaded: "last 30 days" counts from then, so the lists don't shift between renders.
  const now = loaded?.at ?? 0;

  const trends = useMemo(() => {
    if (!data) return null;
    const { sales, stock } = data;

    // Names and pictures as the listings have them now; a sale's own snapshot when the listing is gone.
    const listingInfo = new Map<string, { title: string; image: string | null }>();
    for (const r of [...data.listings, ...inStock, ...soldOut]) if (!listingInfo.has(r.listingId)) listingInfo.set(r.listingId, { title: r.title, image: r.image });
    const nameOf = (listingId: string) => listingInfo.get(listingId) ?? sales.find((x) => x.listingId === listingId) ?? { title: "Removed product", image: null };

    // Best sellers: units per product, all time (variants together).
    const byListing = new Map<string, { listingId: string; title: string; image: string | null; units: number; value: number; lastSoldAt: number }>();
    for (const s of sales) {
      const row = byListing.get(s.listingId) ?? {
        listingId: s.listingId,
        title: listingInfo.get(s.listingId)?.title ?? s.title,
        image: listingInfo.get(s.listingId)?.image ?? s.image,
        units: 0,
        value: 0,
        lastSoldAt: 0,
      };
      row.units += 1;
      row.value += s.rrp;
      row.lastSoldAt = Math.max(row.lastSoldAt, s.soldAt);
      byListing.set(s.listingId, row);
    }
    const best = [...byListing.values()].sort((a, b) => b.units - a.units || b.value - a.value || b.lastSoldAt - a.lastSoldAt);

    // Not selling: in stock, with no sale in the last NOT_SELLING_DAYS days. A product that has never sold only counts once it
    // was added more than NEVER_SOLD_AFTER_MONTHS months ago. Never sold first, oldest added first; then the ones that have
    // sold before, longest since a sale first.
    const lastSale = new Map<string, number>();
    for (const s of sales) lastSale.set(s.listingId, Math.max(lastSale.get(s.listingId) ?? 0, s.soldAt));
    const recentFrom = now - NOT_SELLING_DAYS * DAY_MS;
    const settledBefore = (() => {
      const d = new Date(now);
      d.setMonth(d.getMonth() - NEVER_SOLD_AFTER_MONTHS);
      return d.getTime();
    })();
    const isNew = (r: AsboRcReportItem) => !lastSale.has(r.listingId) && r.createdAt > settledBefore;
    const stale = inStock
      .filter((r) => (lastSale.get(r.listingId) ?? 0) < recentFrom && !isNew(r))
      .map((r) => ({ ...r, lastSoldAt: lastSale.get(r.listingId) ?? null, daysListed: Math.max(0, Math.floor((now - r.createdAt) / DAY_MS)) }))
      .sort((a, b) => {
        if (a.lastSoldAt === null || b.lastSoldAt === null) {
          if (a.lastSoldAt !== b.lastSoldAt) return a.lastSoldAt === null ? -1 : 1;
          return a.createdAt - b.createdAt;
        }
        return a.lastSoldAt - b.lastSoldAt || a.createdAt - b.createdAt;
      });

    // Quickest sellers once on sale, and how fast each logged batch of stock sold.
    const quick = launchSpeeds(data.listings, stock, sales, now)
      .slice(0, TOP_SELLERS)
      .map((q) => ({ ...q, ...nameOf(q.listingId) }));
    const batches = rankBatches(batchesFrom(stock, sales), now)
      .filter((b) => b.kind === "restock")
      .slice(0, TOP_SELLERS)
      .map((b) => ({ ...b, ...nameOf(b.listingId) }));
    const loggingSince = stock.length > 0 ? stock[0].at : null;

    return {
      best,
      quick,
      batches,
      loggingSince,
      stale,
      neverSold: inStock.filter((r) => !lastSale.has(r.listingId) && !isNew(r)).length,
      newUnsold: inStock.filter(isNew).length,
    };
  }, [data, now, inStock, soldOut]);

  if (loading) {
    return (
      <p role="status" className="min-h-[80dvh] rounded-xl border border-dashed border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
        Loading sales trends…
      </p>
    );
  }
  if (!trends) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-200 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
        <p role="alert" className="text-sm font-semibold text-red-600 dark:text-red-400">
          Could not load the sales trends.
        </p>
        <button
          type="button"
          onClick={() => {
            setLoaded(null);
            setRetry((n) => n + 1);
          }}
          className="mt-3 rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-500"
        >
          Try again
        </button>
      </div>
    );
  }


  return (
    <div className="asbo-trends space-y-4">
      {/* Best sellers */}
      <section aria-label="Best sellers" className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <h3 className="border-b border-zinc-200 px-3 py-2.5 text-xs font-black uppercase tracking-wider text-zinc-600 dark:border-zinc-800 dark:text-zinc-300 sm:px-4">
          Best sellers
        </h3>
        {trends.best.length === 0 ? (
          <p className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">Nothing has sold yet.</p>
        ) : (
          <ol className="divide-y divide-zinc-100 dark:divide-zinc-800/50">
            {trends.best.slice(0, TOP_SELLERS).map((row, i) => (
              <li key={row.listingId} className="flex items-center gap-2.5 px-3 py-2.5 sm:px-4">
                <span className="w-6 shrink-0 text-center text-sm font-black tabular-nums text-zinc-400">{i + 1}</span>
                <Thumb src={row.image} />
                <span className="min-w-0 flex-1">
                  <span className="block [overflow-wrap:anywhere] text-sm font-semibold text-zinc-900 dark:text-zinc-100">{row.title}</span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">Last sold {shortDate(row.lastSoldAt)}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-black tabular-nums text-zinc-900 dark:text-zinc-100">{plural(row.units, "unit")}</span>
                  <span className="block text-xs tabular-nums text-zinc-500 dark:text-zinc-400">{formatGBP(row.value)}</span>
                </span>
                {/* Units against the best seller's, as a bar beside the figures on wide screens. */}
                <span aria-hidden className="hidden w-20 shrink-0 sm:block">
                  <span className="block h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <span className="block h-full rounded-full bg-teal-500" style={{ width: `${(row.units / trends.best[0].units) * 100}%` }} />
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Quickest sellers after going on sale */}
      <section aria-label="Quickest sellers" className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <h3 className="border-b border-zinc-200 px-3 py-2.5 text-xs font-black uppercase tracking-wider text-zinc-600 dark:border-zinc-800 dark:text-zinc-300 sm:px-4">
          Fastest sellers after launch
        </h3>
        {trends.quick.length === 0 ? (
          <p className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">Nothing has sold yet.</p>
        ) : (
          <ol className="divide-y divide-zinc-100 dark:divide-zinc-800/50">
            {trends.quick.map((row, i) => {
              const full = row.windowDays >= LAUNCH_WINDOW_DAYS;
              return (
                <li key={row.listingId} className="flex items-center gap-2.5 px-3 py-2.5 sm:px-4">
                  <span className="w-6 shrink-0 text-center text-sm font-black tabular-nums text-zinc-400">{i + 1}</span>
                  <Thumb src={row.image} />
                  <span className="min-w-0 flex-1">
                    <span className="block [overflow-wrap:anywhere] text-sm font-semibold text-zinc-900 dark:text-zinc-100">{row.title}</span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                      Added {fullDate(row.addedAt)} · first sale after {formatDuration(row.firstSaleAt - row.addedAt)}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-black tabular-nums text-zinc-900 dark:text-zinc-100">{plural(row.units, "unit")}</span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                      {full ? `in its first ${LAUNCH_WINDOW_DAYS} days` : `in ${plural(Math.round(row.windowDays), "day")} so far`}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* How fast each restock sold */}
      <section aria-label="Restocks" className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-zinc-200 px-3 py-2.5 dark:border-zinc-800 sm:px-4">
          <h3 className="text-xs font-black uppercase tracking-wider text-zinc-600 dark:text-zinc-300">Fastest sellers after restock</h3>
          {trends.loggingSince && (
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">Restocks since {fullDate(trends.loggingSince)}</span>
          )}
        </div>
        {trends.batches.length === 0 ? (
          <p className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
            No restocks yet. Restocks are recorded from now on, and each one shows here with how fast it sold.
          </p>
        ) : (
          <ol className="divide-y divide-zinc-100 dark:divide-zinc-800/50">
            {trends.batches.map((b, i) => (
              <li key={b.id} className="flex items-center gap-2.5 px-3 py-2.5 sm:px-4">
                <span className="w-6 shrink-0 text-center text-sm font-black tabular-nums text-zinc-400">{i + 1}</span>
                <Thumb src={b.image} />
                <span className="min-w-0 flex-1">
                  <span className="block [overflow-wrap:anywhere] text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {b.title}
                    {b.variantName && <span className="font-normal text-zinc-500 dark:text-zinc-400"> · {b.variantName}</span>}
                  </span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                    +{b.units} on {fullDate(b.at)}
                    {b.firstSaleAt !== null && ` · first sale after ${formatDuration(b.firstSaleAt - b.at)}`}
                    {b.sold > 1 && ` · 1 sold every ${formatDuration(timePerUnit(b, now)!)}`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  {b.soldOutAt !== null ? (
                    <>
                      <span className="block text-sm font-black text-emerald-600 dark:text-emerald-400">Sold out</span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400">in {formatDuration(b.soldOutAt - b.at)}</span>
                    </>
                  ) : (
                    <>
                      <span className="block text-sm font-black tabular-nums text-zinc-900 dark:text-zinc-100">
                        {b.sold} of {b.units} sold
                      </span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400">in {formatDuration(now - b.at)}</span>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Not selling */}
      <section aria-label="Not selling" className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-zinc-200 px-3 py-2.5 dark:border-zinc-800 sm:px-4">
          <h3 className="text-xs font-black uppercase tracking-wider text-zinc-600 dark:text-zinc-300">In stock, no sale in {NOT_SELLING_DAYS} days</h3>
          {trends.neverSold > 0 && (
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              {plural(trends.neverSold, "product")} never sold in over {NEVER_SOLD_AFTER_MONTHS} months
            </span>
          )}
        </div>
        {trends.stale.length === 0 ? (
          <p className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">Nothing in stock is going unsold.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/50">
            {trends.stale.map((row) => (
              <li key={row.rowKey} className="flex items-center gap-2.5 px-3 py-2.5 sm:px-4">
                <Thumb src={row.image} />
                <span className="min-w-0 flex-1">
                  <span className="block [overflow-wrap:anywhere] text-sm font-semibold text-zinc-900 dark:text-zinc-100">{row.title}</span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                    {row.lastSoldAt ? `Last sold ${shortDate(row.lastSoldAt)}` : "Never sold"} · added {fullDate(row.createdAt)} ({plural(row.daysListed, "day")} ago)
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-black tabular-nums text-zinc-900 dark:text-zinc-100">{row.quantity} in stock</span>
                  <span className="block text-xs tabular-nums text-zinc-500 dark:text-zinc-400">{formatGBP(row.totalRrp)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {trends.newUnsold > 0 && (
        <p className="-mt-3 text-xs text-zinc-500 dark:text-zinc-400">
          {plural(trends.newUnsold, "newer product")} added in the last {NEVER_SOLD_AFTER_MONTHS} months{" "}
          {trends.newUnsold === 1 ? "hasn't" : "haven't"} sold yet and {trends.newUnsold === 1 ? "isn't" : "aren't"} listed above.
        </p>
      )}

      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Figures are at RRP (the consignment price). Variants of a product are counted together, except in the restocks list. Sales
        come from the permanent sales record, so they still count after a product is restocked, sold out or removed.
        &ldquo;Added&rdquo; is the day a product went on sale; for products added before restocks were recorded, that is the day the
        listing was made, which for a draft is before it was published. A restock&apos;s units only count as sold once any stock
        left from before it has sold.
      </p>
    </div>
  );
}

function Thumb({ src }: { src: string | null }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} loading="lazy" alt="" className="h-9 w-9 shrink-0 rounded-md border border-zinc-200 object-cover dark:border-zinc-700" />
  ) : (
    <span className="h-9 w-9 shrink-0 rounded-md bg-zinc-100 dark:bg-zinc-800" />
  );
}
