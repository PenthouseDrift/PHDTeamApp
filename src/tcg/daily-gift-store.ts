import {inventoryKey} from "@/tcg/ability-inventory";
import {rollAbilityCard,abilityKey,type AbilityCard} from "@/tcg/car-abilities";
import { randomInt, randomUUID } from "crypto";
import { redis } from "@/lib/redis";
import type { StoredMemberCard } from "@/lib/card-roll";
import type { FullArtCardData } from "@/lib/full-art-card";
import { findNewCards } from "@/lib/collection-store";
import { ALL_MEMBER_CARDS_INDEX, memberCardKey, memberCardsIndexKey } from "@/lib/member-card-store";
import { rollMaintenanceConsumableCard } from "@/lib/mechanical-faults";
import { applyVariant, rollPackCard } from "@/lib/pack-config";
import { entryAvailable, loadRuntimeFor, type PackRuntime } from "@/lib/pack-config-store";
import { markLeaderboardDirty } from "@/tcg/leaderboard";
import { grantPCredits, listLiveCustomPacks } from "@/tcg/storage";
import type { TcgCustomPackWithCards } from "@/tcg/types";
import { DAILY_GIFT, rollDailyGift, tierAllowedInMiniPack, type DailyGiftOption } from "./daily-gift";

/**
 * The daily free gift, server only. One gift per member per UTC day: the day's key is claimed first (so two taps or two
 * devices can't both get one) and given back if the gift could not be granted.
 */

const rng = () => randomInt(0, 2 ** 32) / 2 ** 32;
const todayUtc = () => new Date().toISOString().slice(0, 10);
const claimKey = (userId: string, date = todayUtc()) => `tcg:dailygift:${userId}:${date}`;
const GIFT_PACK_NAME = "Daily Gift";

/** Whether the member has already opened today's gift. */
export async function dailyGiftTakenToday(userId: string): Promise<boolean> {
  return Boolean(await redis.get(claimKey(userId)));
}

/** Take the day's claim. False when it is already taken. */
export async function takeDailyClaim(userId: string): Promise<boolean> {
  return (await redis.set(claimKey(userId), "1", { nx: true, ex: 3 * 24 * 60 * 60 })) === "OK";
}

export async function releaseDailyClaim(userId: string): Promise<void> {
  await redis.del(claimKey(userId));
}

// ── The car card of the mini pack ───────────────────────────────────────────

interface MiniPackCar {
  source: FullArtCardData & { id: string };
  pack: { id: string; name: string };
  runtime: PackRuntime | null;
}

/** One card from a pack's own rules (or its set list, for an older pack), or null if nothing usable came out. */
function rollFromPack(pack: TcgCustomPackWithCards, runtime: PackRuntime | null): (FullArtCardData & { id: string }) | null {
  if (runtime) {
    const roll = rollPackCard(runtime.config, rng, entryAvailable(runtime));
    const saved = roll.entry?.kind === "card" ? runtime.cards.get(roll.entry.refId) : undefined;
    if (saved) return applyVariant(saved, roll.entry?.variant, runtime.styles, roll.tier, rng) as FullArtCardData & { id: string };
  }
  const total = pack.setList.reduce((sum, item) => sum + Math.max(0, item.weight), 0);
  if (total <= 0) return null;
  let r = rng() * total;
  for (const item of pack.setList) {
    if (r < item.weight) return item.card as FullArtCardData & { id: string };
    r -= item.weight;
  }
  return pack.setList[pack.setList.length - 1]?.card as (FullArtCardData & { id: string }) | null;
}

/**
 * A car card from a random store pack that opens straight from its set list (a pack that draws from a car photo can't be given
 * for free). It is rolled by that pack's own rules, but a rarity above the cap is rolled again, and if the pack won't give
 * one that is allowed, another of its allowed cards (or another pack) is used.
 */
export async function rollMiniPackCar(): Promise<MiniPackCar | null> {
  const live = (await listLiveCustomPacks()).filter((p) => !p.needsGeneration && p.setList.length > 0);
  const order = [...live].sort(() => rng() - 0.5).slice(0, 6);

  for (const pack of order) {
    const runtime = pack.config ? await loadRuntimeFor(pack.config).catch(() => null) : null;
    for (let tries = 0; tries < 12; tries++) {
      const source = rollFromPack(pack, runtime);
      if (source && tierAllowedInMiniPack(source.tier)) return { source, pack: { id: pack.id, name: pack.name }, runtime };
    }
    const allowed = pack.setList.filter((item) => tierAllowedInMiniPack(item.card.tier));
    if (allowed.length > 0) {
      const item = allowed[Math.floor(rng() * allowed.length)];
      return { source: item.card as FullArtCardData & { id: string }, pack: { id: pack.id, name: pack.name }, runtime };
    }
  }
  return null;
}

function carCardFrom(found: MiniPackCar, userId: string, ownerName: string, createdAt: number): StoredMemberCard {
  const { source, pack, runtime } = found;
  return {
    id: randomUUID(),
    userId,
    createdAt,
    name: source.name,
    ability: source.ability,
    effect: source.effect,
    tier: source.tier,
    stats: source.stats,
    imageUrl: source.imageUrl,
    imageZoom: source.imageZoom,
    imageX: source.imageX,
    imageY: source.imageY,
    driver: source.driver,
    team: source.team,
    styleIds: [],
    kept: true,
    rerolled: false,
    ownerName,
    referenceUrl: "",
    // A pack with its own rules keeps the card as saved (its rarity and frame). An older pack marks its cards as featured set cards.
    ...(runtime
      ? {
          setCardId: source.id,
          customBorderColor: source.customBorderColor,
          customStatLabelColor: source.customStatLabelColor,
          customStatValueColor: source.customStatValueColor,
          customBottomBarBgColor: source.customBottomBarBgColor,
          customBottomBarBorderColor: source.customBottomBarBorderColor,
          customMotion: source.customMotion,
          customFrameEffect: source.customFrameEffect,
          customFrameShine: source.customFrameShine,
          customFlameColor: source.customFlameColor,
          customOverlayColor: source.customOverlayColor,
          customOverlayOpacity: source.customOverlayOpacity,
        }
      : { featured: true }),
    bonusFromCardId: source.id,
    packId: pack.id,
    packName: pack.name,
  };
}

function repairKitsFor(userId: string, ownerName: string, count: number, createdAt: number): StoredMemberCard[] {
  const out: StoredMemberCard[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      id: randomUUID(),
      createdAt: createdAt + i,
      ...rollMaintenanceConsumableCard(rng),
      userId,
      styleIds: [],
      kept: true,
      rerolled: false,
      ownerName,
      referenceUrl: "",
      bonus: true,
      packName: GIFT_PACK_NAME,
    });
  }
  return out;
}

export interface DailyGiftGrant {
  option: DailyGiftOption;
  cards: StoredMemberCard[];
  /** The member's P-Credits after the gift (only when it gave P-Credits). */
  pCredits: number | null;
  newCardIds: string[];
  abilityDrop?: AbilityCard;
}

/**
 * Pick today's prize at random and give it. The caller has already taken the day's claim. The prize is chosen here, on the
 * server, so it can't be chosen by the browser. If the Mini Pack comes up but there is no pack to take a car from right now, the
 * member gets the repair kits instead (it never fails for that). Throws if it can't be given (the caller then releases the claim).
 */
export async function grantDailyGift(user: { id: string; name: string }): Promise<DailyGiftGrant> {
  let option = rollDailyGift(rng);

  if (option === "pcredits") {
    const pCredits = await grantPCredits(user.id, DAILY_GIFT.pCredits);
    return { option, cards: [], pCredits, newCardIds: [] };
  }

  const now = Date.now();
  let cards: StoredMemberCard[];
  if (option === "mini_pack") {
    const found = await rollMiniPackCar();
    if (found) {
      cards = [carCardFrom(found, user.id, user.name, now), ...repairKitsFor(user.id, user.name, 1, now + 1)];
    } else {
      option = "repair_kits";
      cards = repairKitsFor(user.id, user.name, DAILY_GIFT.repairKits, now);
    }
  } else {
    cards = repairKitsFor(user.id, user.name, DAILY_GIFT.repairKits, now);
  }

  const tx = redis.multi();
  const abilityDrop = option === "mini_pack" ? rollAbilityCard(rng) : undefined;
  if (abilityDrop) tx.hincrby(inventoryKey(user.id), abilityKey(abilityDrop), 1);
  for (const stored of cards) {
    tx.set(memberCardKey(stored.id), JSON.stringify(stored));
    tx.zadd(memberCardsIndexKey(user.id), { score: stored.createdAt, member: stored.id });
    tx.zadd(ALL_MEMBER_CARDS_INDEX, { score: stored.createdAt, member: stored.id });
  }
  await tx.exec();

  // The set cards they did not own before are marked new in the reveal, and their line on the Hall of Fame is updated.
  const newCardIds = await findNewCards(user.id, cards).catch(() => [] as string[]);
  await markLeaderboardDirty(user.id);
  return { option, cards, pCredits: null, newCardIds, abilityDrop };
}
