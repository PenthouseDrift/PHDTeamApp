"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { redis } from "@/lib/redis";
import { cleanWishlistInput, parseWishlistItem, WISHLIST_LIMITS, type WishlistItem } from "@/lib/asbo-rc-wishlist";
import type { ActionResult } from "@/types";

/**
 * The customer wishlist on the ASBO-RC pages. Admins add, edit and remove items; the ASBO-RC partner can only read it. Every
 * action checks the signed-in role on the server.
 *
 *   asbo-rc:wishlist   one hash; the field is an item id, the value is that item as JSON
 */
const WISHLIST_KEY = "asbo-rc:wishlist";
const ID_PATTERN = /^[a-z0-9-]{8,64}$/i;

async function requireAdmin(): Promise<boolean> {
  const session = await auth();
  return session?.user?.role === "admin";
}

/** Admins can read and change the wishlist; the ASBO-RC partner can read it (it is what customers are asking them for). */
async function canRead(): Promise<boolean> {
  const role = (await auth())?.user?.role;
  return role === "admin" || role === "asbo-rc";
}

/** Every item, oldest first, so a new request goes to the bottom of the list. Returns [] for anyone but an admin or the ASBO-RC partner. */
export async function getWishlist(): Promise<WishlistItem[]> {
  if (!(await canRead())) return [];
  try {
    const raw = ((await redis.hgetall(WISHLIST_KEY)) ?? {}) as Record<string, unknown>;
    return Object.values(raw)
      .map(parseWishlistItem)
      .filter((item): item is WishlistItem => item !== null)
      .sort((a, b) => a.createdAt - b.createdAt);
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
    revalidatePath("/admin/asbo-rc");
    revalidatePath("/asbo-rc");
    return { success: true, data: item };
  } catch (error) {
    console.error("[asbo-rc-wishlist] could not add an item:", error);
    return { success: false, error: "Could not add that item. Please try again." };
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
    revalidatePath("/admin/asbo-rc");
    revalidatePath("/asbo-rc");
    return { success: true, data: null };
  } catch (error) {
    console.error("[asbo-rc-wishlist] could not remove an item:", error);
    return { success: false, error: "Could not remove that item. Please try again." };
  }
}
