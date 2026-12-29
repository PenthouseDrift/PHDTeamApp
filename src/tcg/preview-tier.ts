import type { MemberCard, Rng } from "@/lib/card-roll";
import { rollStatsForTier } from "@/lib/pack-config";

export type PreviewTier = "normal" | "gold" | "legend" | "mythic";

/** Build a disposable preview without editing the set or any saved card. */
export function previewCards(
  cards: MemberCard[],
  tier: PreviewTier | undefined,
  rng: Rng,
  pickPrint?: (
    tier: Exclude<PreviewTier, "normal">,
    index: number,
  ) => MemberCard | undefined,
) {
  if (tier !== "gold" && tier !== "legend" && tier !== "mythic") return cards;
  const cars = cards.filter((c) => !c.cardType || c.cardType === "car");
  if (!cars.length) return null;
  const natural = cars.find((c) => c.tier === tier);
  if (natural && natural.imageUrl !== "/logo.png") return cards;
  const target = natural ?? cars[0];
  const result = cards.slice();
  const index = cards.indexOf(target);
  const print = pickPrint?.(tier, index);
  if (natural && !print) return cards;
  result[index] = print ?? {
    ...target,
    tier,
    stats: rollStatsForTier(tier, rng),
    customBorderColor: undefined,
    customStatLabelColor: undefined,
    customStatValueColor: undefined,
    customBottomBarBgColor: undefined,
    customBottomBarBorderColor: undefined,
    customFrameEffect: undefined,
    customFrameShine: undefined,
    customFlameColor: undefined,
    customOverlayColor: undefined,
    customOverlayOpacity: undefined,
  };
  return result;
}
