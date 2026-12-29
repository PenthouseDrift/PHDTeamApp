import { revealArt } from "./reveal-art";
import type { CSSProperties } from "react";
import { RARITY_RANK, type MemberCard } from "@/lib/card-roll";

export type SpecialTier = "gold" | "legend" | "mythic";
export type Moment = {
  index: number;
  tier: SpecialTier;
  start: number;
  duration: number;
  impact: number;
  art: ReturnType<typeof revealArt>;
};
type Pull = Pick<MemberCard, "tier" | "cardType" | "customMotion">;

export function specialTier(card: Pull): SpecialTier | null {
  if (card.tier === "mythic" || card.tier === "legend") return card.tier;
  return card.tier === "gold" && (!card.cardType || card.cardType === "car") ? "gold" : null;
}

const lengths = { gold: 3.6, legend: 4.8, mythic: 6 };

// All timings are seconds from the instant the cards leave the wrapper.
// A single slide travels from its fan offset to the centre, turns, then spreads.
export function dealPlan(cards: Pull[], heroIndex: number) {
  const count = cards.length;
  const spacing = Math.min(1, 3 / Math.max(count - 1, 1));
  const order = cards
    .map((c, index) => ({ index, tier: specialTier(c) }))
    .sort(
      (a, b) =>
        (a.tier ? RARITY_RANK[a.tier] : 0) - (b.tier ? RARITY_RANK[b.tier] : 0) ||
        Number(a.index === heroIndex) - Number(b.index === heroIndex),
    );
  let time = 0.84 + Math.max(0, count - 1) * spacing * 0.075;
  let burstAt = time;
  const turns: number[] = [];
  const moments: Moment[] = [];
  for (const { index, tier } of order) {
    if (tier) {
      // Let the normal flips settle before the first close-up. Give every
      // copy the full hold, including secondary hits of the same rarity.
      time += moments.length ? 0.22 : 0.4;
      const duration = lengths[tier];
      const impact = time + duration * 0.45;
      moments.push({ index, tier, start: time, duration, impact, art: revealArt(cards[index]) });
      turns[index] = impact - duration * 0.13;
      burstAt = impact;
      time += duration;
    } else {
      turns[index] = time;
      if (index === heroIndex) burstAt = time + 0.24;
      time += index === heroIndex ? 0.9 : 0.24 * spacing;
    }
  }
  const spread = time + (moments.length ? 0.12 : 0);
  const styles = cards.map((_, i) => {
    const moment = moments.find((m) => m.index === i);
    const offset = (i - (count - 1) / 2) * Math.min(1, 4 / Math.max(1, count - 1));
    return {
      "--k": heroIndex - i,
      ...(moment && {
        "--focus-at": moment.start + "s",
        "--focus-life": moment.duration + "s",
        "--focus-scale": moment.tier === "mythic" ? 1.12 : moment.tier === "legend" ? 1.08 : 1.03,
        "--focus-color": moment.art.ink,
        "--rest": i === heroIndex ? "translate(0px,0px) rotate(0deg) scale(1)" : "var(--fan)",
      }),
      "--fan-x": `${offset * 22}px`,
      "--fan-r": `${offset * 9}deg`,
      "--in-delay": `${i * spacing * 0.075}s`,
      "--back-delay": `${turns[i]}s`,
      "--back-dur": moment ? moment.duration * 0.13 + "s" : ".18s",
      "--front-delay": `${moment?.impact ?? turns[i] + 0.18}s`,
      "--front-dur": moment ? moment.duration * 0.13 + "s" : ".31s",
      "--spread-delay": `${spread + i * spacing * 0.06}s`,
    } as CSSProperties;
  });
  return {
    styles,
    moments,
    layers: cards.map((_, i) =>
      moments
        .map((m) => `${m.index === i ? "pd-lead" : "pd-recede"} ${m.duration}s ease-in-out ${m.start}s`)
        .join(", "),
    ),
    burstAt,
    end: spread + Math.max(0, count - 1) * spacing * 0.06 + 0.8,
  };
}
