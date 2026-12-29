/**
 * How fast ASBO-RC stock sells once it is on sale. Pure, so the Trends tab works it out in the browser from what it loaded.
 */
import type { AsboRcStockEvent } from "@/lib/asbo-rc";

export const DAY_MS = 86_400_000;

/** One delivery of stock (added or restocked) and how it has sold since. */
export interface StockBatch {
  id: string;
  listingId: string;
  variantName?: string;
  kind: "added" | "restock";
  at: number;
  /** Units in the batch (less any later taken off by hand before they sold). */
  units: number;
  sold: number;
  firstSaleAt: number | null;
  /** When its last unit sold, once it has. */
  soldOutAt: number | null;
}

type Sale = { listingId: string; soldAt: number };

/** Each batch's latest sale, kept beside it (it is not shown). */
const lastSale = new WeakMap<StockBatch, number>();
const lastSaleOf = (b: StockBatch) => lastSale.get(b) ?? b.firstSaleAt;

/**
 * Split each listing's sales between its stock batches, oldest stock first. Units that were already on sale before a logged
 * batch (stock from before the log started) are sold first and belong to no batch. Sales of a listing before its first logged
 * batch are left out. Units taken off by hand come off the newest stock first.
 */
export function batchesFrom(stock: AsboRcStockEvent[], sales: Sale[]): StockBatch[] {
  const byListing = new Map<string, { events: AsboRcStockEvent[]; sales: number[] }>();
  for (const e of stock) {
    const entry = byListing.get(e.listingId) ?? { events: [], sales: [] };
    entry.events.push(e);
    byListing.set(e.listingId, entry);
  }
  for (const s of sales) byListing.get(s.listingId)?.sales.push(s.soldAt);

  const out: StockBatch[] = [];
  for (const [listingId, { events, sales: times }] of byListing) {
    // Stock changes before sales at the same moment.
    const timeline = [
      ...events.map((e) => ({ at: e.at, order: 0, event: e as AsboRcStockEvent | null })),
      ...times.map((t) => ({ at: t, order: 1, event: null })),
    ].sort((a, b) => a.at - b.at || a.order - b.order);

    // Units on sale, oldest first. `batch` is null for stock from before the log.
    const queue: Array<{ batch: StockBatch | null; left: number }> = [];
    for (const step of timeline) {
      const e = step.event;
      if (e && e.kind !== "removed") {
        const tracked = queue.reduce((sum, q) => sum + (q.batch ? q.left : 0), 0);
        const older = Math.max(0, e.before - tracked);
        for (let i = queue.length - 1; i >= 0; i--) if (!queue[i].batch) queue.splice(i, 1);
        if (older > 0) queue.unshift({ batch: null, left: older });
        const batch: StockBatch = {
          id: e.id,
          listingId,
          ...(e.variantName ? { variantName: e.variantName } : {}),
          kind: e.kind,
          at: e.at,
          units: e.units,
          sold: 0,
          firstSaleAt: null,
          soldOutAt: null,
        };
        out.push(batch);
        queue.push({ batch, left: e.units });
      } else if (e) {
        let take = e.units;
        for (let i = queue.length - 1; i >= 0 && take > 0; i--) {
          const q = queue[i];
          const n = Math.min(q.left, take);
          q.left -= n;
          take -= n;
          if (q.batch) {
            q.batch.units -= n;
            // Everything left was taken off after the rest sold: it sold out at its last sale.
            if (q.left === 0 && q.batch.sold > 0 && q.batch.soldOutAt === null) q.batch.soldOutAt = lastSaleOf(q.batch);
          }
          if (q.left === 0) queue.splice(i, 1);
        }
      } else {
        const q = queue[0];
        if (!q) continue;
        q.left -= 1;
        if (q.batch) {
          q.batch.sold += 1;
          q.batch.firstSaleAt ??= step.at;
          lastSale.set(q.batch, step.at);
          if (q.left === 0) q.batch.soldOutAt = step.at;
        }
        if (q.left === 0) queue.shift();
      }
    }
  }
  return out.filter((b) => b.units > 0);
}

/**
 * How long a batch has taken, on average, to sell each unit: the time from the batch going on sale to its last unit selling (if
 * it sold out) or to now (if it hasn't), divided by the units sold. Null when nothing has sold yet.
 */
export function timePerUnit(b: StockBatch, now: number): number | null {
  if (b.sold === 0) return null;
  const end = b.soldOutAt ?? now;
  // At least an hour, so a batch that sold in its first minutes doesn't read as instant.
  return Math.max(3_600_000, end - b.at) / b.sold;
}

/**
 * Fastest first, by how long each unit took to sell (see timePerUnit), whether or not the batch has sold out: a restock still
 * selling quickly ranks above one that sold out slowly. Batches with no sale yet go last, oldest first.
 */
export function rankBatches(batches: StockBatch[], now: number): StockBatch[] {
  return [...batches].sort((a, b) => {
    const ta = timePerUnit(a, now);
    const tb = timePerUnit(b, now);
    if (ta === null || tb === null) return ta === tb ? a.at - b.at : ta === null ? 1 : -1;
    return ta - tb || b.sold - a.sold;
  });
}

/** How a product sold in its first weeks after it went on sale. */
export interface LaunchSpeed {
  listingId: string;
  addedAt: number;
  firstSaleAt: number;
  /** Units sold in the first `windowDays` days. */
  units: number;
  /** Days counted: 30, or fewer for a product added less than 30 days ago (at least 7). */
  windowDays: number;
  /** Units a week over that window. */
  perWeek: number;
}

/** Window after going on sale that counts, in days. */
export const LAUNCH_WINDOW_DAYS = 30;
const MIN_WINDOW_DAYS = 7;

/**
 * For each product with a sale: when it went on sale (its logged "added" time, or else the day the listing was made), how long
 * until its first sale, and how many sold in its first 30 days. Fastest first: most units a week in that window, then the
 * quickest first sale.
 */
export function launchSpeeds(
  listings: Array<{ listingId: string; createdAt: number }>,
  stock: AsboRcStockEvent[],
  sales: Sale[],
  now: number
): LaunchSpeed[] {
  const addedLogged = new Map<string, number>();
  for (const e of stock) if (e.kind === "added" && !addedLogged.has(e.listingId)) addedLogged.set(e.listingId, e.at);
  const salesBy = new Map<string, number[]>();
  for (const s of sales) {
    const list = salesBy.get(s.listingId) ?? [];
    list.push(s.soldAt);
    salesBy.set(s.listingId, list);
  }

  const out: LaunchSpeed[] = [];
  for (const l of listings) {
    const addedAt = addedLogged.get(l.listingId) ?? l.createdAt;
    const times = (salesBy.get(l.listingId) ?? []).filter((t) => t >= addedAt).sort((a, b) => a - b);
    if (times.length === 0) continue;
    const windowDays = Math.min(LAUNCH_WINDOW_DAYS, Math.max(MIN_WINDOW_DAYS, (now - addedAt) / DAY_MS));
    const units = times.filter((t) => t < addedAt + windowDays * DAY_MS).length;
    out.push({ listingId: l.listingId, addedAt, firstSaleAt: times[0], units, windowDays, perWeek: (units / windowDays) * 7 });
  }
  return out.sort((a, b) => b.perWeek - a.perWeek || a.firstSaleAt - a.addedAt - (b.firstSaleAt - b.addedAt));
}

/** "under an hour", "5 hours", "1 day", "12 days". */
export function formatDuration(ms: number): string {
  const hours = ms / 3_600_000;
  if (hours < 1) return "under an hour";
  if (hours < 24) return `${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}`;
  const days = Math.round(ms / DAY_MS);
  return `${days} day${days === 1 ? "" : "s"}`;
}
