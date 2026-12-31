import { redis } from "@/lib/redis";
import { AUTO_CHECKIN_FIELDS } from "@/lib/auto-checkin-prefs";

const clubDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London" });

// A check-in purchase is an explicit one-off request. Wallet top-ups still
// depend on the member's preference. Never start yesterday's session today.
export async function tryAutoCheckIn(
  memberId: string,
  kind: "day_pass" | "rental",
  checkInNow: boolean,
  createdAt?: number,
): Promise<boolean> {
  try {
    if (createdAt && clubDay.format(createdAt) !== clubDay.format(Date.now())) return false;
    if (!checkInNow) {
      const field = kind === "day_pass" ? AUTO_CHECKIN_FIELDS.dayPass : AUTO_CHECKIN_FIELDS.rental;
      const pref = await redis.hget(`member:${memberId}`, field);
      if (!(pref === true || pref === "true")) return false;
    }

    const { getSelfCheckInStatus } = await import("@/actions/admin/checkins");
    if (!(await getSelfCheckInStatus())) return false;

    const { performSelfCheckIn } = await import("@/actions/self-checkin");
    const result = await performSelfCheckIn(memberId, kind, true, true);
    if (result.success) {
      // The wallet changed and they're now on the track.
      const { bustAdminMembers } = await import("@/lib/cache-bust");
      bustAdminMembers();
    }
    return result.success;
  } catch (error) {
    console.error("[AutoCheckIn] failed:", error);
    return false;
  }
}
