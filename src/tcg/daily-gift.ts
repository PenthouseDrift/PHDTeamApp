import type { FullArtTier } from "@/lib/full-art-card";

/**
 * The daily free gift: once a day (UTC) a driver opens a gift and gets one of a few prizes, chosen at random (the driver doesn't
 * pick). Pure, so the browser and the server read the same settings. Everything you might tune is here.
 */

export type DailyGiftOption = "mini_pack" | "repair_kits" | "pcredits";

export const DAILY_GIFT = {
  /** The P-Credits gift. (A day's first Tandem Clash win pays 25, and an instant repair costs 40.) */
  pCredits: 10,
  /** How many repair consumables the repair gift gives. */
  repairKits: 2,
  /**
   * The best rarity the mini pack's car card can be. A free card every day for everyone would otherwise hand out Legends and
   * Mythics from the rarer packs, so the car is always this or lower.
   */
  miniPackMaxTier: "gold" as FullArtTier,
  /**
   * How likely each prize is, as shares of the total (they don't need to add up to 100). The Mini Pack is the most valuable (it has
   * a car card), so it comes up least.
   */
  weights: { mini_pack: 20, repair_kits: 35, pcredits: 45 } as Record<DailyGiftOption, number>,
} as const;

export interface DailyGiftOptionInfo {
  id: DailyGiftOption;
  icon: string;
  title: string;
  blurb: string;
}

export const DAILY_GIFT_OPTIONS: DailyGiftOptionInfo[] = [
  {
    id: "mini_pack",
    icon: "🎁",
    title: "Mini Pack",
    blurb: "1 car card from one of the store packs, and 1 repair consumable.",
  },
  {
    id: "repair_kits",
    icon: "🔧",
    title: `${DAILY_GIFT.repairKits} Repair Kits`,
    blurb: "Repair consumables for a broken car. Any kit fixes any fault.",
  },
  {
    id: "pcredits",
    icon: "🪙",
    title: `${DAILY_GIFT.pCredits} P-Credits`,
    blurb: "Save them up for an instant repair or a pack.",
  },
];

/** Which prize today's gift is: a weighted random pick (`rng` gives a number from 0 up to, not including, 1). */
export function rollDailyGift(rng: () => number): DailyGiftOption {
  const entries = DAILY_GIFT_OPTIONS.map((o) => ({ id: o.id, weight: Math.max(0, DAILY_GIFT.weights[o.id] ?? 0) }));
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  if (total <= 0) return entries[0].id;
  let roll = rng() * total;
  for (const e of entries) {
    roll -= e.weight;
    if (roll < 0) return e.id;
  }
  return entries[entries.length - 1].id;
}

const TIER_ORDER: FullArtTier[] = ["bronze", "silver", "gold", "legend", "mythic"];

/** Whether a rarity is allowed in the mini pack (at or below the cap). */
export const tierAllowedInMiniPack = (tier: FullArtTier) => TIER_ORDER.indexOf(tier) <= TIER_ORDER.indexOf(DAILY_GIFT.miniPackMaxTier);
