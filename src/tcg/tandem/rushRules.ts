import { getCrewCardDefinition } from "@/lib/crew-cards";
import { abilityTier } from "../car-abilities";
import { applyCrewModsToStats } from "../progression";
import { power, type Car, type Support } from "./deck";

export const route = [
  { name: "Entry", tag: "entry", track: 2, action: "Tap in the zone" },
  {
    name: "Wallride",
    tag: "wallride",
    track: -2,
    action: "Hold now · release in the zone",
  },
  {
    name: "Transition",
    tag: "chase",
    track: 0,
    action: "Swipe right in the zone →",
  },
] as const;
export function shuffle<T>(arr: T[], seed: number) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const j = Math.floor((seed / 4294967296) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
export function score(
  car: Car,
  crew: Support,
  rival: Car,
  n: number,
  wall: boolean,
  contest: boolean,
  boost: number,
) {
  const m =
    getCrewCardDefinition(crew.source?.crewCardId ?? crew.name)?.modifiers ??
    {};
  const raw = applyCrewModsToStats(car.stats, m);
  const clamp = (v: number) => Math.max(1, Math.min(50, Math.round(v)));
  const stats = {
    drift: clamp(raw.drift),
    accel: clamp(raw.accel),
    grip: clamp(raw.grip),
    steer: clamp(raw.steer),
  };
  const tier = car.source?.tier ?? "bronze";
  const weaker = power(car) < power(rival);
  const track = route[n].track;
  const bonus =
    (m.flatBonus ?? 0) +
    (weaker ? (m.giantSlayerBonus ?? 0) : 0) +
    (["bronze", "silver"].includes(tier) ? (m.underdogBonus ?? 0) : 0) +
    (tier === "bronze" ? (m.bronzeExtraBonus ?? 0) : 0) +
    (m.cornerSpecialist?.corners.includes(route[n].tag)
      ? m.cornerSpecialist.bonusPoints
      : 0);
  const chem = crew.category === car.talent.crew ? 2 : 0;
  const b = abilityTier(car.source) - 1;
  const id = car.talent.id;
  const shield = m.debuffShield ?? 0;
  const penalty = Math.round((contest ? 4 : 0) * (1 - shield));
  const trackPts = track < 0 ? Math.round(track * (1 - shield)) : track;
  const guard =
    id === "steady"
      ? 2 + b
      : id === "rain" && track < 0
        ? 5 + b
        : id === "guard" && (contest || shield > 0)
          ? 4 + b
          : 0;
  const hit =
    (id === "launch" && n === 0) ||
    (id === "hunter" && weaker) ||
    (id === "closer" && n === 2)
      ? 5 + b
      : 0;
  // Home Turf on the last corner has no next play, so half its primed value lands now.
  const home = id === "home" && track > 0 ? 4 + b : 0;
  const next = id === "switch" && n === 1 ? 5 + b : n < 2 ? home : 0;
  const homeNow = n === 2 ? Math.floor(home / 2) : 0;
  // Guard cancels contested-line loss first; unused protection becomes style.
  const blocked = Math.min(guard, penalty);
  const base = stats.drift + Math.floor(stats.accel / 2);
  const clean = Math.max(
    0,
    base +
      bonus +
      chem +
      trackPts +
      hit +
      homeNow +
      boost +
      guard -
      penalty +
      (wall ? 8 : 0),
  );
  const window = (wall ? 105 : 190) + 3 * stats.grip;
  const gold = Math.min(window, 25 + 2 * stats.steer);
  const receipt = [
    base + " base",
    bonus && "+" + bonus + " crew",
    chem && "+2 pair",
    trackPts && trackPts + " track",
    wall && "+8 wall",
    hit && "+" + hit + " hit",
    homeNow && "+" + homeNow + " home",
    boost && "+" + boost + " boost",
    penalty > blocked && "−" + (penalty - blocked) + " clash",
    blocked && "Blocked " + blocked,
    guard > blocked && "+" + (guard - blocked) + " style",
    next && "+" + next + " next",
  ]
    .filter(Boolean)
    .join(" · ");
  return { clean, window, gold, next, stats, receipt: receipt + " · Perfect +6" };
}
export type Grade = "Miss" | "Clean" | "Perfect";
export function judge(offset: number, s: ReturnType<typeof score>): Grade {
  return Math.abs(offset) <= s.gold
    ? "Perfect"
    : Math.abs(offset) <= s.window
      ? "Clean"
      : "Miss";
}
export const start = { safe: 0, pot: 0, boost: 0, perfect: 0, miss: 0 };
export function resolve(
  prev: typeof start,
  s: ReturnType<typeof score>,
  grade: Grade,
  bank: boolean,
) {
  const miss = grade === "Miss",
    perfect = grade === "Perfect";
  const pot = miss
    ? 0
    : prev.pot + s.clean + (prev.pot ? 12 : 0) + (perfect ? 6 : 0);
  return {
    safe: prev.safe + (bank ? pot : 0),
    pot: bank ? 0 : pot,
    boost: miss ? 0 : s.next,
    perfect: prev.perfect + Number(perfect),
    miss: prev.miss + Number(miss),
  };
}
