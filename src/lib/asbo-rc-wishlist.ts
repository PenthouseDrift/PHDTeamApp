/**
 * The customer wishlist on the ASBO-RC page: products customers have asked for, so admins know what to get in. Pure (no server
 * imports) so the server actions that save it and the form that edits it share one set of limits and one check.
 */

export interface WishlistItem {
  id: string;
  name: string;
  /** A link to the product, or "" when there isn't one. Always http or https. */
  url: string;
  description: string;
  /** How many customers want (or how many to order). null for a general request with no set amount ("any"). */
  quantity: number | null;
  createdAt: number;
  updatedAt: number;
  /** Set when a member asked for it from the marketplace. Only admins are shown who it was. */
  requestedBy?: { userId: string; name: string };
}

/** A general request counts as an item but has no quantity to add. */
export function wishlistTotals(items: readonly Pick<WishlistItem, "quantity">[]) {
  let totalWanted = 0;
  let generalCount = 0;
  for (const item of items) {
    if (item.quantity === null) generalCount++;
    else totalWanted += item.quantity;
  }
  return { count: items.length, totalWanted, generalCount };
}

/** What an admin fills in for one item. */
export interface WishlistInput {
  name: string;
  url: string;
  description: string;
  /** Left empty for a general request (for example "any 1/10 drift tyres"). */
  quantity: number | null;
}

export const WISHLIST_LIMITS = { name: 120, url: 500, description: 500, maxQuantity: 9999, maxItems: 200 } as const;

/** The input cleaned and checked, or the first thing wrong with it. The link can be left empty; if given it must be http or https. */
export function cleanWishlistInput(input: unknown): { ok: true; value: WishlistInput } | { ok: false; error: string } {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

  const name = text(src.name, WISHLIST_LIMITS.name);
  if (!name) return { ok: false, error: "Add a name for the item." };

  let url = typeof src.url === "string" ? src.url.trim() : "";
  if (url) {
    // People paste "www.shop.com/thing" without the https, so add it before checking.
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
    if (url.length > WISHLIST_LIMITS.url) return { ok: false, error: "That link is too long." };
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("not a web link");
      url = parsed.toString();
    } catch {
      return { ok: false, error: "That doesn't look like a web link. Use one starting with https://" };
    }
  }

  // Descriptions keep their line breaks, so they are cleaned a line at a time.
  const description =
    typeof src.description === "string"
      ? src.description
          .split(/\r?\n/)
          .map((line) => line.replace(/[ \t]+/g, " ").trim())
          .join("\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
          .slice(0, WISHLIST_LIMITS.description)
      : "";

  // The quantity can be left empty for a general request. If it is given it has to be a sensible whole number.
  let quantity: number | null = null;
  const blank = src.quantity === undefined || src.quantity === null || (typeof src.quantity === "string" && src.quantity.trim() === "");
  if (!blank) {
    quantity = Math.floor(Number(src.quantity));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > WISHLIST_LIMITS.maxQuantity) {
      return {
        ok: false,
        error: `Quantity must be a whole number from 1 to ${WISHLIST_LIMITS.maxQuantity.toLocaleString("en-GB")}, or left empty for a general request.`,
      };
    }
  }

  return { ok: true, value: { name, url, description, quantity } };
}

/** An item as read from Redis (a JSON string or an already parsed object), or null if it isn't one. */
export function parseWishlistItem(raw: unknown): WishlistItem | null {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!v || typeof v !== "object") return null;
    const o = v as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.name !== "string" || !o.name) return null;
    return {
      id: o.id,
      name: o.name,
      url: typeof o.url === "string" ? o.url : "",
      description: typeof o.description === "string" ? o.description : "",
      // No quantity means a general request. Items saved before that was possible always have one.
      quantity: o.quantity === null || o.quantity === undefined || o.quantity === "" ? null : Math.max(1, Math.floor(Number(o.quantity)) || 1),
      createdAt: Number(o.createdAt) || 0,
      updatedAt: Number(o.updatedAt) || 0,
      ...(o.requestedBy && typeof o.requestedBy === "object" && typeof (o.requestedBy as Record<string, unknown>).userId === "string"
        ? {
            requestedBy: {
              userId: String((o.requestedBy as Record<string, unknown>).userId),
              name: String((o.requestedBy as Record<string, unknown>).name ?? "") || "A member",
            },
          }
        : {}),
    };
  } catch {
    return null;
  }
}
