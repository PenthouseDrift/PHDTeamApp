"use server";

import { hostedCheckoutUrl } from "@/lib/sumup-urls";
import { redis } from "@/lib/redis";
import { revalidatePath } from "next/cache";
import { bustAdminMembers } from "@/lib/cache-bust";
import type { Wallet, ActionResult } from "@/types";

export async function getWallet(userId: string): Promise<ActionResult<Wallet>> {
  try {
    const data = await redis.hgetall(`wallet:${userId}`);
    if (!data || Object.keys(data).length === 0) {
      const defaultWallet: Wallet = {
        userId,
        dayPasses: 0,
        rentalHours: 0,
        updatedAt: Date.now(),
      };
      return { success: true, data: defaultWallet };
    }

    const wallet: Wallet = {
      userId,
      dayPasses: Math.max(0, Number(data.dayPasses) || 0),
      rentalHours: Math.max(0, Number(data.rentalHours) || 0),
      updatedAt: Number(data.updatedAt) || Date.now(),
    };

    return { success: true, data: wallet };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load wallet",
    };
  }
}

export async function addDayPasses(
  userId: string,
  quantity: number
): Promise<ActionResult<Wallet>> {
  try {
    const current = await getWallet(userId);
    const wallet = current.success ? current.data : { userId, dayPasses: 0, rentalHours: 0, updatedAt: Date.now() };

    const newPasses = wallet.dayPasses + quantity;
    const now = Date.now();

    await redis.hset(`wallet:${userId}`, {
      userId,
      dayPasses: newPasses,
      rentalHours: wallet.rentalHours,
      updatedAt: now,
    });

    revalidatePath("/wallet");

    bustAdminMembers();
    return {
      success: true,
      data: { userId, dayPasses: newPasses, rentalHours: wallet.rentalHours, updatedAt: now },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to add Day Passes",
    };
  }
}

export async function addRentalHours(
  userId: string,
  quantity: number
): Promise<ActionResult<Wallet>> {
  try {
    const current = await getWallet(userId);
    const wallet = current.success ? current.data : { userId, dayPasses: 0, rentalHours: 0, updatedAt: Date.now() };

    const newHours = wallet.rentalHours + quantity;
    const now = Date.now();

    await redis.hset(`wallet:${userId}`, {
      userId,
      dayPasses: wallet.dayPasses,
      rentalHours: newHours,
      updatedAt: now,
    });

    revalidatePath("/wallet");

    bustAdminMembers();
    return {
      success: true,
      data: { userId, dayPasses: wallet.dayPasses, rentalHours: newHours, updatedAt: now },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to add Rental Hours",
    };
  }
}

export async function redeemDayPass(
  userId: string,
  skipRevalidate = false
): Promise<ActionResult<{ remaining: number }>> {
  try {
    const current = await getWallet(userId);
    if (!current.success || current.data.dayPasses <= 0) {
      return { success: false, error: "No Day Passes available in wallet" };
    }

    const newPasses = current.data.dayPasses - 1;
    const now = Date.now();

    await redis.hset(`wallet:${userId}`, {
      userId,
      dayPasses: newPasses,
      rentalHours: current.data.rentalHours,
      updatedAt: now,
    });

    if (!skipRevalidate) {
      try {
        revalidatePath("/wallet");
        bustAdminMembers();
      } catch {
        // Safe fallback if called during server rendering
      }
    }
    return { success: true, data: { remaining: newPasses } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to redeem Day Pass",
    };
  }
}

export async function redeemRentalHour(
  userId: string,
  skipRevalidate = false
): Promise<ActionResult<{ remaining: number }>> {
  try {
    const current = await getWallet(userId);
    if (!current.success || current.data.rentalHours <= 0) {
      return { success: false, error: "No Rental Hours available in wallet" };
    }

    const newHours = current.data.rentalHours - 1;
    const now = Date.now();

    await redis.hset(`wallet:${userId}`, {
      userId,
      dayPasses: current.data.dayPasses,
      rentalHours: newHours,
      updatedAt: now,
    });

    if (!skipRevalidate) {
      try {
        revalidatePath("/wallet");
        bustAdminMembers();
      } catch {
        // Safe fallback if called during server rendering
      }
    }
    return { success: true, data: { remaining: newHours } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to redeem Rental Hour",
    };
  }
}

export async function createWalletCheckout(
  userId: string,
  itemType: "daypass" | "rental",
  quantity: number,
  customReturnUrl?: string,
  guestName?: string,
  checkInNow = false,
): Promise<ActionResult<{ url: string; returnId: string; checkoutId: string; amount: number; currency: string; email?: string }>> {
  try {
    const { auth } = await import("@/lib/auth");
    const session = await auth();
    if (!session?.user?.id || session.user.id !== userId) {
      return { success: false, error: "Sign in again before buying a pass." };
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1 || !["daypass", "rental"].includes(itemType)) {
      return { success: false, error: "Invalid pass or quantity." };
    }
    if (checkInNow) {
      const { getSelfCheckInStatus, isUserCheckedInToday } = await import("@/actions/admin/checkins");
      if (guestName || quantity !== 1 || !(await getSelfCheckInStatus()) || await isUserCheckedInToday(userId)) {
        return { success: false, error: "Check-in is closed or you’re already checked in. Refresh to see your passes." };
      }
    }
    const { createCheckout } = await import("@/lib/sumup");
    const { getMemberDiscounts, priceFor, CURRENCY } = await import("@/lib/pricing");

    const discounts = await getMemberDiscounts(userId);
    const price = priceFor(itemType, itemType === "daypass" ? discounts.daypass : discounts.rental);
    const unitPrice = price.final;
    const totalAmount = Math.round(quantity * unitPrice * 100) / 100;
    const memberName = (await redis.hget(`member:${userId}`, "name")) as string | null;
    const memberEmail = (await redis.hget(`member:${userId}`, "email")) as string | null;
    const buyerLabel = guestName?.trim()
      ? `${memberName || "Member"} for ${guestName.trim()}`
      : memberName || "Member";
    const itemLabel = itemType === "daypass" ? "Day Pass" : "Car Rental Hour";
    const description = `Penthouse Drift - ${quantity}x ${itemLabel} - ${buyerLabel}`;

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const target = new URL(customReturnUrl || `${baseUrl}/wallet`);
    // Hosted checkout can return without a checkout_id. Bind this return to
    // this purchase even if another tab starts a second payment.
    const returnId = crypto.randomUUID();
    target.searchParams.set("passReturn", returnId);
    const returnUrl = target.toString();
    const createdAt = Date.now();

    const checkout = await createCheckout({
      memberId: `${itemType}_${userId}_${quantity}`,
      amount: totalAmount,
      currency: CURRENCY,
      description,
      returnUrl,
    });

    await redis.set(
      `checkout:${checkout.id}`,
      JSON.stringify({
        memberId: userId,
        itemType,
        quantity,
        guestName: guestName?.trim() || undefined,
        checkoutReference: checkout.checkout_reference,
        // Persist the exact total charged so the activity log records the real
        // price even when the payment webhook omits/mis-reports the amount.
        amount: totalAmount,
        currency: CURRENCY,
        createdAt,
        checkInNow,
      }),
      { ex: 86400 * 30 }
    );
    await redis.set(`pass-return:${userId}:${returnId}`, checkout.id, { ex: 86400 });
    await redis.set(`pending_wallet_checkout:${userId}`, checkout.id, { ex: 86400 });

    // Register in the durable reconciliation index so a scheduled sweep can
    // finalize this payment even if the webhook fails and the buyer never
    // returns to the site.
    const { registerPendingCheckout } = await import("@/lib/pending-checkouts");
    await registerPendingCheckout(checkout.id);

    const redirectUrl = hostedCheckoutUrl(checkout.id, checkout.hosted_checkout_url);
    return {
      success: true,
      data: { url: redirectUrl, returnId, checkoutId: checkout.id, amount: totalAmount, currency: CURRENCY, email: memberEmail || undefined },
    };
  } catch (error) {
    console.error("createWalletCheckout error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to initialize payment checkout",
    };
  }
}
