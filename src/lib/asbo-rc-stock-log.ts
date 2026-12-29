import { randomUUID } from "crypto";
import { redis } from "@/lib/redis";
import type { AsboRcStockEvent } from "@/lib/asbo-rc";
import type { MarketplaceListing } from "@/types";

/**
 * When ASBO-RC stock goes on sale, so the Trends tab can show how fast each batch sells after it was added or restocked.
 * Server only. Every action that changes a listing's stock calls `logAsboRcStockChange` with the listing before and after.
 *
 * One sorted set of small JSON entries, scored by time and capped at STOCK_LOG_MAX. A change costs 2 commands, and only for
 * ASBO-RC listings whose available stock moved. Logging never fails the stock change it describes.
 */
export const ASBO_RC_STOCK_LOG_KEY = "asbo-rc:stock-log";
const STOCK_LOG_MAX = 5000;

export type StockShape = Pick<MarketplaceListing, "listingId" | "soldByAsboRc" | "isDraft" | "hasVariations" | "variants" | "quantity" | "soldCount">;

/** Available units by slot: "" for a listing without variations, else each variant's id. The same sums as the report's stock. */
function availableBySlot(l: StockShape): Map<string, { units: number; name?: string }> {
  const out = new Map<string, { units: number; name?: string }>();
  if (l.hasVariations && l.variants.length > 0) {
    for (const v of l.variants) out.set(v.id, { units: Math.max(0, v.quantity - v.soldCount), name: v.name });
    return out;
  }
  const quantity = Math.max(0, Math.floor(Number(l.quantity) || 0));
  const sold = Math.min(quantity, Math.max(0, l.soldCount || 0));
  out.set("", { units: quantity - sold });
  return out;
}

const isLiveAsbo = (l: StockShape | null): l is StockShape => Boolean(l && l.soldByAsboRc && !l.isDraft);

/**
 * The stock events a change makes, without saving them. `before` is null for a new listing. Stock only counts while the listing
 * is live and marked ASBO-RC, so publishing a draft, or marking a listing ASBO-RC, counts as stock being added.
 */
export function stockEventsFor(before: StockShape | null, after: StockShape, at: number): AsboRcStockEvent[] {
  const wasLive = isLiveAsbo(before);
  if (!wasLive && !isLiveAsbo(after)) return [];
  const prev = wasLive ? availableBySlot(before) : new Map<string, { units: number; name?: string }>();
  const next = isLiveAsbo(after) ? availableBySlot(after) : new Map<string, { units: number; name?: string }>();
  let running = [...prev.values()].reduce((sum, s) => sum + s.units, 0);

  const events: AsboRcStockEvent[] = [];
  for (const slot of new Set([...prev.keys(), ...next.keys()])) {
    const was = prev.get(slot)?.units ?? 0;
    const now = next.get(slot)?.units ?? 0;
    if (now === was) continue;
    const name = next.get(slot)?.name ?? prev.get(slot)?.name;
    events.push({
      id: randomUUID(),
      at,
      listingId: after.listingId,
      ...(name ? { variantName: name } : {}),
      kind: now < was ? "removed" : wasLive && prev.has(slot) ? "restock" : "added",
      units: Math.abs(now - was),
      before: running,
    });
    running += now - was;
  }
  return events;
}

/**
 * Record what a change did to a listing's available ASBO-RC stock (see stockEventsFor). Only call this for stock changes, never
 * for sales (a sale lowers stock too, but it is in the sales ledger).
 */
export async function logAsboRcStockChange(before: StockShape | null, after: StockShape, at: number = Date.now()): Promise<void> {
  try {
    const events = stockEventsFor(before, after, at);
    if (events.length === 0) return;
    const [first, ...rest] = events.map((e) => ({ score: at, member: JSON.stringify(e) }));
    await redis.zadd(ASBO_RC_STOCK_LOG_KEY, first, ...rest);
    await redis.zremrangebyrank(ASBO_RC_STOCK_LOG_KEY, 0, -(STOCK_LOG_MAX + 1));
  } catch (error) {
    console.error("[asbo-rc] could not log a stock change:", error);
  }
}

/** Every logged stock event, oldest first. */
export async function loadAsboRcStockLog(): Promise<AsboRcStockEvent[]> {
  const raw = (await redis.zrange(ASBO_RC_STOCK_LOG_KEY, 0, -1)) as unknown[];
  const out: AsboRcStockEvent[] = [];
  for (const entry of raw) {
    try {
      const e = (typeof entry === "string" ? JSON.parse(entry) : entry) as AsboRcStockEvent;
      if (e && typeof e.listingId === "string" && Number.isFinite(e.at) && e.units > 0) out.push(e);
    } catch {
      // A malformed entry is skipped.
    }
  }
  return out;
}
