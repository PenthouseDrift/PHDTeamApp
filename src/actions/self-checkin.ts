"use server";

import { redis } from "@/lib/redis";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import type { ActionResult } from "@/types";
import { getSelfCheckInStatus, isUserCheckedInToday } from "@/actions/admin/checkins";
import { redeemDayPass, redeemRentalHour } from "@/actions/wallet";
import { createRentalSession } from "@/actions/admin/rentals";
import { logActivity } from "@/lib/activity";
import { recordCheckInCount } from "@/lib/checkin-count";
import { checkInDedupTtlSeconds } from "@/lib/checkin-dedup";

/**
 * DEV-ONLY: true when an admin is impersonating a "member with membership" via
 * the dev tools (dev_impersonate_role=member_active). Lets the membership
 * check-in succeed end-to-end for local testing without writing a fake
 * membership record. Always false in production.
 */
async function isDevFakeMembershipActive(): Promise<boolean> {
  if (process.env.NODE_ENV !== "development") return false;
  try {
    const cookieStore = await cookies();
    return cookieStore.get("dev_impersonate_role")?.value === "member_active";
  } catch {
    return false;
  }
}

export async function performSelfCheckIn(
  userId: string,
    method: "membership" | "day_pass" | "rental",
  skipRevalidate = false,
  /** Only for callers that have already confirmed check-in is open (or that are finishing a payment). */
  skipLiveCheck = false
): Promise<ActionResult<{ checkedIn: boolean; method: string; message: string }>> {
  try {
    if (!userId) {
      return { success: false, error: "User ID required" };
    }

    // A screen left open from an earlier event can still show a check-in button. Don't let it spend a
    // pass or hour (or log a visit) when no event is running.
    if (!skipLiveCheck && !(await getSelfCheckInStatus())) {
      return { success: false, error: "Check-in isn't open right now. Pull down or reopen the app to see the latest." };
    }


    const now = Date.now();
    const today = new Date().toISOString().split("T")[0];

    // Check if user is already checked in today
    const alreadyCheckedIn = await isUserCheckedInToday(userId);
    if (alreadyCheckedIn) {
      return { success: false, error: "You are already checked in for today!" };
    }

    // Fetch user & membership details
    const [memberData, userData, membershipData] = await Promise.all([
      redis.hgetall(`member:${userId}`),
      redis.hgetall(`user:${userId}`),
      redis.hgetall(`membership:${userId}`),
    ]);

    const rawName =
      (memberData?.name as string) ||
      (userData?.name as string) ||
      "Member";
    const nickname =
      (memberData?.nickname as string) ||
      (userData?.nickname as string) ||
      "";
    const displayName = nickname.trim() ? `${rawName} ("${nickname.trim()}")` : rawName;

    let checkInMethod = "manual";
    let successMessage = "";

    if (method === "membership") {
      const isMembershipActive = membershipData && Number(membershipData.expiresAt) > now;
      // Dev-only: allow the check-in when impersonating a member-with-membership
      // (no real record exists). Never applies in production.
      const devBypass = !isMembershipActive && (await isDevFakeMembershipActive());
      if (!isMembershipActive && !devBypass) {
        return { success: false, error: "Your 28-day membership is not active" };
      }
      checkInMethod = "qr";
      successMessage = devBypass
        ? `[DEV] Checked in as impersonated member (membership) 🏎️`
        : `Checked in with 28-Day Membership! Have a great track session 🏎️`;
    } else if (method === "day_pass") {
      checkInMethod = "day_pass_wallet";
    } else if (method === "rental") {
      checkInMethod = "rental_wallet";
    } else {
      return { success: false, error: "Unknown check-in method" };
    }

    const entry = JSON.stringify({
      userId,
      adminId: userId, // Self check-in
      timestamp: now,
      method: checkInMethod,
      memberName: displayName,
    });

    // A manual tap can race the payment webhook. Redeem and record the
    // visit together so a second request cannot consume another pass.
    const field = method === "day_pass" ? "dayPasses" : method === "rental" ? "rentalHours" : "";
    const remaining = await redis.eval<(string | number)[], number>(
      `
        if redis.call("EXISTS", KEYS[1]) == 1 then return -1 end
        local balance = 0
        if ARGV[1] ~= "" then
          balance = tonumber(redis.call("HGET", KEYS[2], ARGV[1]) or "0")
          if balance < 1 then return -2 end
        end
        redis.call("RPUSH", KEYS[3], ARGV[2])
        redis.call("SET", KEYS[1], "1", "EX", ARGV[3])
        if ARGV[1] ~= "" then
          balance = redis.call("HINCRBY", KEYS[2], ARGV[1], -1)
          redis.call("HSET", KEYS[2], "updatedAt", ARGV[4])
        end
        return balance
      `,
      [`checkin:dedup:${userId}`, `wallet:${userId}`, `checkins:${today}`],
      [field, entry, checkInDedupTtlSeconds(), now],
    );
    if (remaining === -1) return { success: false, error: "You are already checked in for today!" };
    if (remaining === -2) {
      return { success: false, error: method === "day_pass" ? "No Day Passes available" : "No Rental Hours available" };
    }
    if (method === "day_pass") {
      successMessage = `Day Pass redeemed! Checked in for today 🎫 (${remaining} passes remaining)`;
    } else if (method === "rental") {
      await createRentalSession(userId, displayName);
      successMessage = `Car Rental Started! Checked in for today 🏎️ (${remaining} hrs remaining)`;
    }
    await recordCheckInCount(userId, now);

    await logActivity({
      type: "checkin",
      memberId: userId,
      memberName: displayName,
      description: successMessage,
      // Wallet redemptions (day_pass_wallet/rental_wallet) and membership qr
      // check-ins carry no new charge — the method lets the revenue resolver
      // avoid double-counting money already taken at purchase time.
      method: checkInMethod,
    });

    if (!skipRevalidate) {
      try {
        revalidatePath("/dashboard2");
        revalidatePath("/wallet");
        revalidatePath("/track-checkin");
        revalidatePath("/admin/members");
        revalidatePath("/admin/check-in");
        revalidatePath("/dashboard");
      } catch {
        // Safe fallback if called during server rendering
      }
    }

    return {
      success: true,
      data: { checkedIn: true, method: checkInMethod, message: successMessage },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Self check-in failed",
    };
  }
}

export async function performGuestSelfCheckIn(
  userId: string,
  guestName: string,
    method: "day_pass" | "rental",
  skipRevalidate = false,
  /** Only for callers that have already confirmed check-in is open (or that are finishing a payment). */
  skipLiveCheck = false
): Promise<ActionResult<{ checkedIn: boolean; message: string }>> {
  try {
    if (!userId || !guestName.trim()) {
      return { success: false, error: "Guest name is required" };
    }

    if (!skipLiveCheck && !(await getSelfCheckInStatus())) {
      return { success: false, error: "Check-in isn't open right now. Pull down or reopen the app to see the latest." };
    }


    const now = Date.now();
    const today = new Date().toISOString().split("T")[0];
    const guestId = `guest_${now}`;
    const cleanGuestName = guestName.trim();

    let checkInMethod = "day_pass_wallet";
    let message = "";

    if (method === "day_pass") {
      const redeemRes = await redeemDayPass(userId, skipRevalidate);
      if (!redeemRes.success) {
        return { success: false, error: redeemRes.error || "No Day Passes left in wallet" };
      }
      checkInMethod = "day_pass_wallet";
      message = `Guest ${cleanGuestName} checked in using 1 Day Pass! 🎫`;
    } else if (method === "rental") {
      const redeemRes = await redeemRentalHour(userId, skipRevalidate);
      if (!redeemRes.success) {
        return { success: false, error: redeemRes.error || "No Car Rental Hours left in wallet" };
      }
      await createRentalSession(guestId, cleanGuestName);
      checkInMethod = "rental_wallet";
      message = `Guest ${cleanGuestName} checked in & Car Rental Session Started! 🏎️`;
    }

    const entry = JSON.stringify({
      userId: guestId,
      adminId: userId,
      timestamp: now,
      method: checkInMethod,
      memberName: `${cleanGuestName} (Guest)`,
    });

    await redis.rpush(`checkins:${today}`, entry);

    if (!skipRevalidate) {
      try {
        revalidatePath("/dashboard2");
        revalidatePath("/wallet");
        revalidatePath("/track-checkin");
        revalidatePath("/admin/members");
        revalidatePath("/admin/check-in");
        revalidatePath("/dashboard");
      } catch {
        // Safe fallback if called during server rendering
      }
    }

    return {
      success: true,
      data: { checkedIn: true, message },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Guest check-in failed",
    };
  }
}
