"use server";
import { auth } from "@/lib/auth";
import { redis } from "@/lib/redis";
import { MEMBER_CARD_ID_PATTERN, memberCardKey, parseStoredCard } from "@/lib/member-card-store";
import { tcgMarketLockKey } from "./storage";
import { abilityKey, abilityTier, canInstall, carAbility, validAbility, type AbilityCard } from "./car-abilities";
import {
  inventoryKey,
  inventoryEntries,
  readAbilityTarget,
  consumeAbility,
  type AbilityStack,
} from "./ability-inventory";
import type { ActionResult } from "@/types";

export async function listAbilityCards(): Promise<ActionResult<AbilityStack[]>> {
  const uid = (await auth())?.user?.id;
  if (!uid) return { success: false, error: "Sign in to see ability cards." };
  return { success: true, data: inventoryEntries(await redis.hgetall(inventoryKey(uid))) };
}

export async function installAbility(
  cardId: string,
  drop: AbilityCard,
  expected: string,
): Promise<ActionResult<{ installed: AbilityCard; remaining: number }>> {
  const uid = (await auth())?.user?.id;
  if (!uid || typeof cardId !== "string" || !MEMBER_CARD_ID_PATTERN.test(cardId) || !validAbility(drop))
    return { success: false, error: "Invalid card or session." };
  const key = memberCardKey(cardId);
  const raw = (await redis.eval<[], string>(readAbilityTarget, [key], [])).slice(1);
  const car = parseStoredCard(raw);
  if (
    !car ||
    car.id !== cardId ||
    car.userId !== uid ||
    car.archived ||
    car.listingId ||
    car.listedPrice ||
    !car.kept ||
    !canInstall(car, drop)
  )
    return {
      success: false,
      error: "Choose a kept, unlisted car and a higher tier or a different ability at the same tier.",
    };
  if (expected !== carAbility(car)?.id + "." + abilityTier(car))
    return { success: false, error: "This car changed. Refresh before applying an ability." };
  const installed = { id: drop.id, tier: drop.tier };
  const remaining = await redis.eval<string[], number>(
    consumeAbility,
    [key, inventoryKey(uid), tcgMarketLockKey(cardId)],
    [raw, abilityKey(installed), JSON.stringify({ ...car, installedAbility: installed })],
  );
  if (remaining < 0)
    return {
      success: false,
      error:
        remaining === -2
          ? "You no longer have this ability card."
          : "The car changed or is busy. Refresh and try again.",
    };
  return { success: true, data: { installed, remaining } };
}
