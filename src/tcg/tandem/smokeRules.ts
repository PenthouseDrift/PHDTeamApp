import { abilityTier } from "../car-abilities";
import { mulberry32 } from "../battle-sim";
import { power, type Car, type Support } from "./deck";

// Smoke Show: one car, one long drift. Each push adds points and heat.
// Bank to keep the points. Every push past the calm zone can spin you out, and the chance
// climbs smoothly with heat until the limit, where a spin is certain. A spin keeps only the launch.

export const crewMoves = {
  "Pit Crew Tuning": { name: "Cool down", text: "Drop heat by 25" },
  "Telemetry & ESC": { name: "Read ahead", text: "See the exact heat of your next push" },
  "Corner Specialist": { name: "Big angle", text: "Next push scores double" },
  "Underdog Boost": { name: "Steady in", text: "Next push adds half heat" },
  "Debuff Shield": { name: "Safety net", text: "Your next spin-out is caught" },
  "Judge Favor": { name: "Crowd pleaser", text: "+25% of your drift points now" },
} as const;
export type CrewCategory = keyof typeof crewMoves;
export function crewCategory(c: Support): CrewCategory {
  return c.category && c.category in crewMoves ? (c.category as CrewCategory) : "Pit Crew Tuning";
}

export const talentText: Record<string, (b: number) => string> = {
  launch: (b) => "Launch score ×2 +" + 3 * b,
  switch: (b) => "Every 3rd push cools " + (8 + 2 * b) + " heat",
  closer: (b) => "+" + (10 + 5 * b) + "% when you bank",
  hunter: (b) => "+" + (10 + 5 * b) + "% points against a stronger rival",
  rain: (b) => "+" + (20 + 10 * b) + "% points while running hot",
  guard: (b) => "Spin risk " + (20 + 5 * b) + "% lower",
  home: (b) => "First 2 pushes add " + (2 + b) + " less heat",
  steady: (b) => "Heat swings " + (2 + 2 * b) + " less per push",
};

export type Show = {
  seed: number;
  carId: string;
  talent: string;
  tier: number;
  limit: number;
  perPush: number;
  spread: number;
  launch: number;
  underdog: boolean;
  crew: { id: string; category: CrewCategory; used: boolean }[];
  push: number;
  heat: number;
  points: number;
  double: boolean;
  half: boolean;
  net: boolean;
  peek: boolean;
  last: string;
  over: null | "banked" | "spun";
  score: number;
};

export function begin(car: Car, crew: Support[], seed: number, rivalPower = 0): Show {
  const b = abilityTier(car.source) - 1;
  const t = car.talent.id;
  const { drift, accel, grip, steer } = car.stats;
  return {
    seed,
    carId: car.id,
    talent: t,
    tier: b + 1,
    limit: 80 + grip,
    perPush: 8 + Math.floor(drift / 2),
    spread: Math.max(6, 34 - steer - (t === "steady" ? 2 + 2 * b : 0)),
    launch: t === "launch" ? accel * 2 + 3 * b : accel,
    underdog: power(car) < rivalPower,
    crew: crew.map((c) => ({ id: c.id, category: crewCategory(c), used: false })),
    push: 0,
    heat: 0,
    points: 0,
    double: false,
    half: false,
    net: false,
    peek: false,
    last: "",
    over: null,
    score: 0,
  };
}

/** Lowest and highest heat the next push can add, each value equally likely. */
export function heatRange(s: Show): [number, number] {
  const n = s.push + 1;
  const cut = s.talent === "home" && n <= 2 ? 2 + s.tier - 1 : 0;
  const lo = Math.max(1, 1 + n - cut),
    hi = Math.max(lo, 1 + n + s.spread - cut);
  return s.half ? [Math.ceil(lo / 2), Math.ceil(hi / 2)] : [lo, hi];
}
/** The heat the next push will actually add. It is fixed by the seed, so Read ahead can show it. */
export function nextHeat(s: Show) {
  const r = mulberry32(s.seed + (s.push + 1) * 7919)();
  const n = s.push + 1;
  const cut = s.talent === "home" && n <= 2 ? 2 + s.tier - 1 : 0;
  const lo = Math.max(1, 1 + n - cut);
  const h = lo + Math.floor(r * (Math.max(lo, 1 + n + s.spread - cut) - lo + 1));
  return s.half ? Math.ceil(h / 2) : h;
}
/** Heat below this is calm: pushes there never spin. */
export function calm(s: Show) {
  return Math.round(s.limit * 0.3);
}
/** Chance from 0 to 1 of spinning when a push takes heat to `heat`. */
export function riskAt(s: Show, heat: number) {
  if (heat >= s.limit) return 1;
  const over = (heat - calm(s)) / (s.limit - calm(s));
  if (over <= 0) return 0;
  const guard = s.talent === "guard" ? 1 - (20 + 5 * (s.tier - 1)) / 100 : 1;
  return Math.min(1, over ** 1.5 * guard);
}
/** Chance from 0 to 1 that the next push spins out (ignoring a Safety net). Exact when Read ahead is active. */
export function spinChance(s: Show) {
  if (s.peek) return riskAt(s, s.heat + nextHeat(s));
  const [lo, hi] = heatRange(s);
  let sum = 0;
  for (let h = lo; h <= hi; h++) sum += riskAt(s, s.heat + h);
  return sum / (hi - lo + 1);
}
/** The seeded roll that decides whether the next push spins, independent of its heat roll. */
function spinRoll(s: Show) {
  return mulberry32(s.seed + (s.push + 1) * 7919 + 104729)();
}
export function pushValue(s: Show) {
  const n = s.push + 1;
  let pct = 100;
  if (s.talent === "hunter" && s.underdog) pct += 10 + 5 * (s.tier - 1);
  if (s.talent === "rain" && s.heat >= s.limit * 0.7) pct += 20 + 10 * (s.tier - 1);
  return Math.floor((s.perPush * n * pct) / 100) * (s.double ? 2 : 1);
}

export function push(s: Show): Show {
  if (s.over) return s;
  const n = s.push + 1;
  const add = nextHeat(s);
  let heat = s.heat + add;
  const gain = pushValue(s);
  const base = { ...s, push: n, double: false, half: false, peek: false };
  if (spinRoll(s) < riskAt(s, heat)) {
    if (s.net) return { ...base, heat: Math.min(heat, s.limit - 1), net: false, last: "Safety net caught it" };
    return { ...base, heat: Math.min(heat, s.limit), over: "spun", score: s.launch, last: "Spun out · lost " + s.points };
  }
  if (s.talent === "switch" && n % 3 === 0) heat = Math.max(0, heat - (8 + 2 * (s.tier - 1)));
  return { ...base, heat, points: s.points + gain, last: "+" + gain + " · heat +" + add };
}

export function playCrew(s: Show, index: number): Show {
  const c = s.crew[index];
  if (s.over || !c || c.used) return s;
  const crew = s.crew.map((x, i) => (i === index ? { ...x, used: true } : x));
  const next = { ...s, crew, last: crewMoves[c.category].name };
  switch (c.category) {
    case "Pit Crew Tuning":
      return { ...next, heat: Math.max(0, s.heat - 25) };
    case "Telemetry & ESC":
      return { ...next, peek: true };
    case "Corner Specialist":
      return { ...next, double: true };
    case "Underdog Boost":
      return { ...next, half: true };
    case "Debuff Shield":
      return { ...next, net: true };
    case "Judge Favor": {
      const bonus = Math.floor(s.points / 4);
      return { ...next, points: s.points + bonus, last: "Crowd pleaser +" + bonus };
    }
  }
}

export function bankValue(s: Show) {
  const pct = s.talent === "closer" ? 110 + 5 * (s.tier - 1) : 100;
  return s.launch + Math.floor((s.points * pct) / 100);
}
export function bank(s: Show): Show {
  if (s.over || !s.push) return s;
  return { ...s, over: "banked", score: bankValue(s), last: "Banked" };
}

/** The rival's drift: same rules and seed style, banks once the spin chance passes its nerve. */
export function ghost(car: Car, crew: Support[], seed: number, nerve = 0.3, rivalPower = 0) {
  let s = begin(car, crew, seed, rivalPower);
  while (!s.over) {
    if (s.push && spinChance(s) > nerve) {
      const cool = s.crew.findIndex((c) => !c.used && c.category !== "Judge Favor");
      if (cool >= 0) {
        s = playCrew(s, cool);
        continue;
      }
      const judge = s.crew.findIndex((c) => !c.used);
      if (judge >= 0) s = playCrew(s, judge);
      s = bank(s);
    } else s = push(s);
  }
  return s;
}
