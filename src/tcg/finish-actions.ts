"use server";

import type { ActionResult } from "@/types";
import { redis } from "@/lib/redis";
import { memberCardKey, MEMBER_CARD_ID_PATTERN } from "@/lib/member-card-store";
import { loadCard, tradeUser, withCardLocks, cardBlockedReason } from "./trade-store";
import { canFinish, type Finish } from "./card-finish";

/** Unlock foil by showing another print. Neither copy is consumed or rerolled. */
export async function saveFinish(id: string, finish: Finish, copyId?: string): Promise<ActionResult<Finish>> {
  const user = await tradeUser();
  const ids = copyId ? [id, copyId] : [id];
  if (
    !user ||
    !ids.every((key) => typeof key === "string" && MEMBER_CARD_ID_PATTERN.test(key)) ||
    !finish ||
    typeof finish.number !== "string" ||
    !/^[0-9]{0,3}$/.test(finish.number)
  )
    return { success: false, error: "Choose a valid car and up to three digits." };
  const result = await withCardLocks<ActionResult<Finish>>(ids, async () => {
    const card = await loadCard(id);
    if (!card || (await cardBlockedReason(card, user.id)))
      return { success: false, error: "This car must be in your collection, unlisted and outside an active cup." };
    const copy = copyId ? await loadCard(copyId) : null;
    if (!canFinish(card, finish.frame, copy) && !(finish.frame === "foil" && card.raceFinish?.frame === "foil"))
      return { success: false, error: "Play more races or check your matching card." };
    const data = { frame: finish.frame, number: finish.number };
    await redis.set(memberCardKey(card.id), JSON.stringify({ ...card, raceFinish: data }));
    return { success: true, data };
  });
  return result ?? { success: false, error: "Card busy. Please try again." };
}
