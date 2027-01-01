import type { MarketplaceListing } from "@/types";

/**
 * Shared ASBO-RC consignment types and pure helpers. Kept out of the
 * "use server" actions module because that module may only export async
 * functions. Safe to import from both server and client components.
 */

/** Default Penthouse Drift commission on ASBO-RC consignment sales. */
export const DEFAULT_PENTHOUSE_CUT_PCT = 7;

/**
 * A single ASBO-RC consignment SALE, stored in its own ledger object
 * (`asbo-rc:sale:{saleId}`) decoupled from the marketplace listing. One record
 * per unit sold. Money/title/image are snapshotted at sale time so later edits
 * to the listing don't rewrite history, and restocking never affects these.
 */
export interface AsboRcSale {
  saleId: string;
  /** The marketplace listing this sale came from (for grouping/labelling). */
  listingId: string;
  /** Product name at the time of sale. */
  title: string;
  image: string | null;
  /**
   * Consignment base price at the time of sale — the figure the 7% split and
   * the amount owed to ASBO-RC are calculated on. (Historically this field held
   * "RRP"; for legacy sales with no separate consignment/sell prices it equals
   * both.) ASBO-facing reports use ONLY this, never the sell price.
   */
  rrp: number;
  /**
   * The SELL price the customer actually paid (admin-only figure). For legacy
   * sales this is absent and treated as equal to `rrp`.
   */
  sellPrice?: number;
  /**
   * Penthouse uplift kept on top of the 7% (sellPrice − rrp), admin-only. 0 for
   * legacy/no-uplift sales.
   */
  uplift?: number;
  /** Penthouse Drift commission % applied to this sale (of the consignment base). */
  cutPct: number;
  /** Penthouse Drift's TOTAL take in £ (rrp*cutPct/100 + uplift). */
  penthouseCut: number;
  /** Owed to ASBO-RC in £ (rrp − rrp*cutPct/100). */
  owedToAsboRc: number;
  /** When the unit was marked sold (ms). */
  soldAt: number;
  /** Whether Penthouse Drift has paid ASBO-RC for this sale. */
  paid: boolean;
  /** When it was marked paid (ms), if paid. */
  paidAt?: number;
}

/**
 * A single ASBO-RC consignment line with the money split pre-computed. The RRP
 * is the per-unit price; totals are multiplied by quantity so a listing of 3
 * items at £100 RRP shows £300 RRP, £21 Penthouse cut, £279 owed to ASBO-RC.
 */
export interface AsboRcReportItem {
  listingId: string;
  title: string;
  image: string | null;
  quantity: number;
  /**
   * Per-unit consignment base price (the ASBO-facing figure the 7% split runs
   * on). ASBO-facing views use this; it is NOT the customer sell price.
   */
  rrp: number;
  /** Commission percentage Penthouse Drift keeps on this item. */
  cutPct: number;
  /**
   * Total consignment value across all units in this line (consignment × qty).
   * This is the ASBO-facing "stock value" / sold value.
   */
  totalRrp: number;
  /** Total Penthouse Drift take across all units (7% of consignment + any uplift). */
  penthouseCut: number;
  /** Total owed to ASBO-RC across all units (consignment × 93%). */
  owedToAsboRc: number;
  /**
   * Admin-only: total SELL value across all units (sell price × qty). Equals
   * totalRrp when there's no uplift. Hidden from the ASBO partner view.
   */
  totalSell?: number;
  /** Admin-only: total Penthouse uplift across all units (sell − consignment). */
  totalUplift?: number;
  status: "available" | "sold";
  /** Whether Penthouse Drift has settled (paid) ASBO-RC for this line. */
  paid: boolean;
  paidAt?: number;
  createdAt: number;
  /**
   * Ledger sale id for individual sold-unit rows. Settlement + delete operate
   * on this. Undefined for aggregated in-stock lines.
   */
  saleId?: string;
  /** Timestamp (ms) this unit was marked sold (sold rows only). */
  soldAt?: number;
  /** In-stock rows only: the listing's total quantity (for quick stock edits). */
  totalQuantity?: number;
  /** In-stock rows only: units sold so far (remaining = totalQuantity - soldCount). */
  soldCount?: number;
  /**
   * Stable key for React lists. For sold rows this is the saleId; for in-stock
   * lines it's the listingId.
   */
  rowKey: string;
}

export interface AsboRcTotals {
  itemCount: number;
  unitCount: number;
  /** Consignment-based total (ASBO-facing). */
  totalRrp: number;
  penthouseCut: number;
  owedToAsboRc: number;
  /** Admin-only: total SELL value (sell price × qty). */
  totalSell: number;
  /** Admin-only: total Penthouse uplift (sell − consignment). */
  totalUplift: number;
}

/**
 * A live ASBO-RC product (or one variant of it) that has sold every unit it had, so it needs restocking. Drafts are left out,
 * and so is a product that never had any stock to sell.
 */
export interface AsboRcSoldOutItem {
  /** Stable key for React lists: the listing id, plus the variant id for a variant. */
  rowKey: string;
  listingId: string;
  title: string;
  /** The variant that sold out, for a listing with variations. */
  variantName?: string;
  image: string | null;
  /** Units sold (all of them: it is out of stock). */
  unitsSold: number;
  /** Per-unit consignment base price (the ASBO-facing figure). */
  rrp: number;
  /** When the listing last sold a unit (ms), if known. For a variant this is the listing's last sale, of any variant. */
  lastSoldAt: number | null;
}

/**
 * One sold unit, as the Trends tab needs it: what sold, when, and its consignment value. The customer sell price is not
 * included, since the ASBO-RC partner sees the Trends tab too.
 */
export interface AsboRcTrendSale {
  listingId: string;
  /** Product name at the time of sale (includes the variant for a variant). Used when the listing no longer exists. */
  title: string;
  image: string | null;
  soldAt: number;
  /** Consignment base price of the unit (the ASBO-facing figure). */
  rrp: number;
}

/**
 * A change in a live ASBO-RC listing's stock: units added when it went live ("added"), units added later ("restock"), or units
 * taken off by hand ("removed", for example a correction). Sales are not stock events: they are in the sales ledger. Recorded
 * from the day this was added; earlier restocks are not known.
 */
export interface AsboRcStockEvent {
  id: string;
  at: number;
  listingId: string;
  /** The variant the units were added to, for a listing with variations. */
  variantName?: string;
  kind: "added" | "restock" | "removed";
  units: number;
  /** Units the listing had available just before this change (all variants together). */
  before: number;
}

/** What the Trends tab reads when it opens. */
export interface AsboRcTrendData {
  sales: AsboRcTrendSale[];
  /** Stock events, oldest first. */
  stock: AsboRcStockEvent[];
  /** Live and sold-out ASBO-RC listings: when each was added, and its name and picture now. */
  listings: Array<{ listingId: string; title: string; image: string | null; createdAt: number }>;
}

export interface AsboRcReport {
  /** Available (in-stock) consignment items. */
  inStock: AsboRcReportItem[];
  /** Live products, or variants, that have sold out. Newest sale first. */
  soldOut: AsboRcSoldOutItem[];
  /**
   * Sold consignment items that have NOT been sent to ASBO-RC yet (the settlement list). The ones already sent are not in this
   * list: they are summed in `paid` and loaded when someone opens them (see getPaidAsboRcSales), so the page does not have to
   * read every old sale each time it loads.
   */
  sold: AsboRcReportItem[];
  /** Totals for every ASBO-RC item regardless of status. */
  overall: AsboRcTotals;
  /** Totals for in-stock items only. */
  inStockTotals: AsboRcTotals;
  /** Totals for EVERY sold item, sent or not. */
  soldTotals: AsboRcTotals;
  /** Totals for the sold items that are still to be sent (the rows in `sold`). */
  unpaidTotals: AsboRcTotals;
  /** The sold items already sent to ASBO-RC: how many sales, and their totals. The rows themselves load on demand. */
  paid: { count: number; totals: AsboRcTotals };
  /** Owed to ASBO-RC for sold items that have NOT been paid yet. */
  outstandingToAsboRc: number;
  /** Owed to ASBO-RC for sold items already paid. */
  paidToAsboRc: number;
  /**
   * Draft ("stocked but not yet published") consignment items. Kept separate
   * from the live in-stock/overall figures so those stay accurate; surfaced
   * inline on the Products and Total RRP cards. unitCount = draft units,
   * totalRrp = sum of price*quantity across draft ASBO-RC listings.
   */
  draftTotals: AsboRcTotals;
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function consignmentOf(item: { price: number; consignmentPrice?: number }): number {
  return item.consignmentPrice != null && item.consignmentPrice > 0
    ? item.consignmentPrice
    : item.price || 0;
}

/** In-stock line (remaining units) for a listing, aggregated. Figures are
 *  CONSIGNMENT-based (ASBO-facing); totalSell/totalUplift carry the admin-only
 *  sell-price view. */
export function stockLine(l: MarketplaceListing): AsboRcReportItem | null {
  if (!l.soldByAsboRc) return null;
  const cutPct = l.penthouseCutPct ?? DEFAULT_PENTHOUSE_CUT_PCT;

  // Variant listings: sum per-variant remaining units, consignment value and
  // sell value (each variant at its own prices).
  if (l.hasVariations && l.variants.length > 0) {
    let stockUnits = 0;
    let totalConsign = 0;
    let totalSell = 0;
    for (const v of l.variants) {
      const remaining = Math.max(0, v.quantity - v.soldCount);
      stockUnits += remaining;
      totalConsign += consignmentOf(v) * remaining;
      totalSell += v.price * remaining;
    }
    if (stockUnits <= 0) return null;
    totalConsign = round2(totalConsign);
    totalSell = round2(totalSell);
    const owedToAsboRc = round2(totalConsign * (1 - cutPct / 100));
    const totalUplift = round2(Math.max(0, totalSell - totalConsign));
    const penthouseCut = round2(totalConsign * (cutPct / 100) + totalUplift);
    return {
      listingId: l.listingId,
      title: l.title,
      image: l.images[0] ?? null,
      quantity: stockUnits,
      // Weighted unit base, never the cheapest customer-facing variant price.
      rrp: round2(totalConsign / stockUnits),
      cutPct,
      totalRrp: totalConsign,
      penthouseCut,
      owedToAsboRc,
      totalSell,
      totalUplift,
      status: "available",
      paid: false,
      createdAt: l.createdAt,
      totalQuantity: l.variants.reduce((s, v) => s + v.quantity, 0),
      soldCount: l.variants.reduce((s, v) => s + v.soldCount, 0),
      rowKey: l.listingId,
    };
  }

  // Quantity may legitimately be 0 for ASBO consignment items that have sold
  // out — do NOT floor it to 1 (that counted sold-out items as 1 in stock and
  // inflated the owed/stock totals). Use the raw quantity, clamped at >= 0.
  const quantity = Math.max(0, Math.floor(Number(l.quantity) || 0));
  const soldCount = Math.min(quantity, Math.max(0, l.soldCount || 0));
  const stockUnits = quantity - soldCount;
  if (stockUnits <= 0) return null;
  const consignment = consignmentOf(l);
  const sell = l.price || 0;
  const owedPerUnit = round2(consignment * (1 - cutPct / 100));
  const upliftPerUnit = round2(Math.max(0, sell - consignment));
  const cutPerUnit = round2(consignment * (cutPct / 100) + upliftPerUnit);
  return {
    listingId: l.listingId,
    title: l.title,
    image: l.images[0] ?? null,
    quantity: stockUnits,
    rrp: consignment,
    cutPct,
    totalRrp: round2(consignment * stockUnits),
    penthouseCut: round2(cutPerUnit * stockUnits),
    owedToAsboRc: round2(owedPerUnit * stockUnits),
    totalSell: round2(sell * stockUnits),
    totalUplift: round2(upliftPerUnit * stockUnits),
    status: "available",
    paid: false,
    createdAt: l.createdAt,
    totalQuantity: quantity,
    soldCount,
    rowKey: l.listingId,
  };
}

export function sumTotals(items: AsboRcReportItem[]): AsboRcTotals {
  return items.reduce<AsboRcTotals>(
    (acc, i) => ({
      itemCount: acc.itemCount + 1,
      unitCount: acc.unitCount + i.quantity,
      totalRrp: round2(acc.totalRrp + i.totalRrp),
      penthouseCut: round2(acc.penthouseCut + i.penthouseCut),
      owedToAsboRc: round2(acc.owedToAsboRc + i.owedToAsboRc),
      totalSell: round2(acc.totalSell + (i.totalSell ?? i.totalRrp)),
      totalUplift: round2(acc.totalUplift + (i.totalUplift ?? 0)),
    }),
    { itemCount: 0, unitCount: 0, totalRrp: 0, penthouseCut: 0, owedToAsboRc: 0, totalSell: 0, totalUplift: 0 }
  );
}
