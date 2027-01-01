"use server";

import { randomUUID } from "crypto";
import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { auth } from "@/lib/auth";
import { redis } from "@/lib/redis";
import { cleanWishlistInput, parseWishlistItem, wishlistTotals, WISHLIST_LIMITS, type WishlistItem } from "@/lib/asbo-rc-wishlist";
import type { ActionResult } from "@/types";

/**
 * The customer wishlist on the ASBO-RC pages. Admins add, edit and remove items; the ASBO-RC partner can only read it; any
 * signed-in member can request an item from the marketplace, which adds it to the same list. Every action checks the
 * signed-in user on the server.
 *
 *   asbo-rc:wishlist                    one hash; the field is an item id, the value is that item as JSON
 *   asbo-rc:wishlist:requests:<userId>  how many requests a member has made in the last day (expires after a day)
 */
const WISHLIST_KEY = "asbo-rc:wishlist";
const ID_PATTERN = /^[a-z0-9-]{8,64}$/i;
/** A member can request this many items a day, so the list can't be flooded. */
const REQUESTS_PER_DAY = 5;

async function requireAdmin(): Promise<boolean> {
  const session = await auth();
  return session?.user?.role === "admin";
}


const readWishlist = unstable_cache(async () => {
  const raw = await redis.hgetall<Record<string, unknown>>(WISHLIST_KEY);
  return Object.values(raw ?? {})
    .map(parseWishlistItem)
    .filter((item): item is WishlistItem => item !== null)
    .sort((a, b) => a.createdAt - b.createdAt);
}, ["asbo-wishlist"], { revalidate: 300, tags: [WISHLIST_KEY] });

/** Reuse the report cache and return only numbers to the dashboard. */
export async function getWishlistTotals() {
  const role = (await auth())?.user?.role;
  if (role !== "asbo-rc" && role !== "admin") return null;
  try {
    return wishlistTotals(await readWishlist());
  } catch (error) {
    console.error("[asbo-rc-wishlist] could not load request totals:", error);
    return null;
  }
}

/** Every item, oldest first, so a new request goes to the bottom of the list. Returns [] for anyone but an admin or the ASBO-RC partner. */
export async function getWishlist(): Promise<WishlistItem[]> {
  const role = (await auth())?.user?.role;
  if (role !== "admin" && role !== "asbo-rc") return [];
  try {
    const items = await readWishlist();
    // Apply permissions outside the shared cache.
    return items.map(item =>
      role === "admin" || !item.requestedBy ? item : { ...item, requestedBy: { userId: "", name: "A member" } }
    );
  } catch (error) {
    console.error("[asbo-rc-wishlist] could not load the wishlist:", error);
    return [];
  }
}

export async function addWishlistItem(input: unknown): Promise<ActionResult<WishlistItem>> {
  try {
    if (!(await requireAdmin())) return { success: false, error: "Only admins can change the wishlist." };
    const clean = cleanWishlistInput(input);
    if (!clean.ok) return { success: false, error: clean.error };
    if ((await redis.hlen(WISHLIST_KEY)) >= WISHLIST_LIMITS.maxItems) {
      return { success: false, error: `The wishlist is full (${WISHLIST_LIMITS.maxItems} items). Remove some first.` };
    }
    const now = Date.now();
    const item: WishlistItem = { id: randomUUID(), ...clean.value, createdAt: now, updatedAt: now };
    await redis.hset(WISHLIST_KEY, { [item.id]: JSON.stringify(item) });
    revalidateTag(WISHLIST_KEY, { expire: 0 });
    revalidatePath("/admin/asbo-rc");
    revalidatePath("/asbo-rc");
    return { success: true, data: item };
  } catch (error) {
    console.error("[asbo-rc-wishlist] could not add an item:", error);
    return { success: false, error: "Could not add that item. Please try again." };
  }
}

/** A member asks for an item from the marketplace. It goes on the wishlist with their name, for admins to follow up. */
export async function requestWishlistItem(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) return { success: false, error: "Sign in to request an item." };
    const clean = cleanWishlistInput(input);
    if (!clean.ok) return { success: false, error: clean.error };
    const limitKey = `${WISHLIST_KEY}:requests:${userId}`;
    const used = await redis.incr(limitKey);
    if (used === 1) await redis.expire(limitKey, 60 * 60 * 24);
    if (used > REQUESTS_PER_DAY) {
      return { success: false, error: `You can request up to ${REQUESTS_PER_DAY} items a day. Try again tomorrow.` };
    }
    if ((await redis.hlen(WISHLIST_KEY)) >= WISHLIST_LIMITS.maxItems) {
      return { success: false, error: "The wishlist is full right now. Please ask at the track instead." };
    }
    const now = Date.now();
    const name = (session.user.name ?? "").trim().slice(0, 80) || "A member";
    const item: WishlistItem = { id: randomUUID(), ...clean.value, createdAt: now, updatedAt: now, requestedBy: { userId, name } };
    await redis.hset(WISHLIST_KEY, { [item.id]: JSON.stringify(item) });
    revalidateTag(WISHLIST_KEY, { expire: 0 });
    revalidatePath("/admin/asbo-rc");
    revalidatePath("/asbo-rc");
    return { success: true, data: { id: item.id } };
  } catch (error) {
    console.error("[asbo-rc-wishlist] could not record a member request:", error);
    return { success: false, error: "Could not send your request. Please try again." };
  }
}

export async function updateWishlistItem(id: string, input: unknown): Promise<ActionResult<WishlistItem>> {
  try {
    if (!(await requireAdmin())) return { success: false, error: "Only admins can change the wishlist." };
    if (!ID_PATTERN.test(String(id))) return { success: false, error: "That item no longer exists." };
    const clean = cleanWishlistInput(input);
    if (!clean.ok) return { success: false, error: clean.error };
    const existing = parseWishlistItem(await redis.hget(WISHLIST_KEY, id));
    if (!existing) return { success: false, error: "That item no longer exists. It may have been removed." };
    const item: WishlistItem = { ...existing, ...clean.value, updatedAt: Date.now() };
    await redis.hset(WISHLIST_KEY, { [id]: JSON.stringify(item) });
    revalidateTag(WISHLIST_KEY, { expire: 0 });
    revalidatePath("/admin/asbo-rc");
    revalidatePath("/asbo-rc");
    return { success: true, data: item };
  } catch (error) {
    console.error("[asbo-rc-wishlist] could not update an item:", error);
    return { success: false, error: "Could not save your changes. Please try again." };
  }
}

export async function removeWishlistItem(id: string): Promise<ActionResult<null>> {
  try {
    if (!(await requireAdmin())) return { success: false, error: "Only admins can change the wishlist." };
    if (!ID_PATTERN.test(String(id))) return { success: false, error: "That item no longer exists." };
    await redis.hdel(WISHLIST_KEY, id);
    revalidateTag(WISHLIST_KEY, { expire: 0 });
    revalidatePath("/admin/asbo-rc");
    revalidatePath("/asbo-rc");
    return { success: true, data: null };
  } catch (error) {
    console.error("[asbo-rc-wishlist] could not remove an item:", error);
    return { success: false, error: "Could not remove that item. Please try again." };
  }
}
