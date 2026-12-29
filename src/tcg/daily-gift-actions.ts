"use server";

import { auth } from "@/lib/auth";
import { redis } from "@/lib/redis";
import type { MemberCard } from "@/lib/card-roll";
import { publicCard } from "@/tcg/trade-store";
import type { ActionResult } from "@/types";
import type { DailyGiftOption } from "./daily-gift";
import { grantDailyGift, releaseDailyClaim, takeDailyClaim } from "./daily-gift-store";

export interface ClaimDailyGiftData {
  /** Which prize the gift turned out to be. */
  option: DailyGiftOption;
  /** The cards that were added to the member's collection. */
  cards: MemberCard[];
  newCardIds: string[];
  abilityDrop?: import("./car-abilities").AbilityCard;
  /** The member's P-Credits after a P-Credits prize, else null. */
  pCredits: number | null;
}

/** Open today's gift: once a day, and the prize is picked at random by the server. */
export async function claimDailyGiftAction(): Promise<ActionResult<ClaimDailyGiftData>> {
  const id = (await auth())?.user?.id;
  if (!id) return { success: false, error: "Please sign in." };

  // The day's claim is taken first, so a double tap or a second device can't open two gifts.
  if (!(await takeDailyClaim(id))) return { success: false, error: "You've already opened today's gift. Come back tomorrow." };

  try {
    const member = (await redis.hmget(`member:${id}`, "nickname", "name")) as Record<string, unknown> | null;
    const nickname = typeof member?.nickname === "string" ? member.nickname.trim() : "";
    const full = typeof member?.name === "string" ? member.name.trim() : "";
    const granted = await grantDailyGift({ id, name: nickname || full || "Member" });
    // No revalidatePath: it would make the server draw the whole Cards page again. The gift sends back what it added, and the game applies that.
    return {
      success: true,
      data: { abilityDrop: granted.abilityDrop, option: granted.option, cards: granted.cards.map(publicCard), newCardIds: granted.newCardIds, pCredits: granted.pCredits },
    };
  } catch (error) {
    // Nothing was given, so today's gift is still there to open.
    await releaseDailyClaim(id).catch(() => {});
    console.error("[daily-gift] claim failed:", error);
    return { success: false, error: "Couldn't open your gift. Please try again." };
  }
}
