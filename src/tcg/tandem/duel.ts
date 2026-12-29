import type { Car } from "./deck";

export const statNames = { drift: "Drift", accel: "Acceleration", grip: "Grip", steer: "Steering" } as const;
export type Stat = keyof typeof statNames;
export const stats = Object.keys(statNames) as Stat[];
export const effects = ["Turbo", "Tyres", "Smoke"] as const;
export type Effect = (typeof effects)[number];
export type Round = { stat: Stat; name: string; value: number; tactic: "Turbo" | "Smoke" | "Stock" };
export type Race = { cars: Car[]; rounds: Round[]; history: Result[] };
export function strength(effect: Effect, stat: Stat) {
  if (effect === "Smoke") return 3;
  return (stat === "accel" || stat === "steer") === (effect === "Turbo") ? 4 : 2;
}
// These are smaller, mode-specific perks. They never modify the underlying card.
export function perk(car: Car, r: Round, index: number) {
  const rules = {
    launch: [index === 0, "round 1"],
    switch: [index === 1, "round 2"],
    closer: [index === 2, "round 3"],
    hunter: [car.stats[r.stat] < r.value, "lower base stat"],
    rain: [r.stat === "grip", "grip"],
    guard: [r.tactic === "Smoke", "against smoke"],
    home: [r.stat === "drift", "drift"],
    steady: [true, "every round"],
  } as const;
  const [active, condition] = rules[car.talent.id];
  const points = car.talent.id === "steady" ? 1 : 2;
  return { condition, points, bonus: active ? points : 0 };
}
export function compare(car: Car, round: Round, index: number, effect?: Effect) {
  const base = car.stats[round.stat];
  const talent = perk(car, round, index).bonus;
  const buff = effect && effect !== "Smoke" ? strength(effect, round.stat) : 0;
  const debuff = effect === "Smoke" ? 3 : 0;
  const rivalBuff = round.tactic === "Turbo" ? 2 : 0;
  const rivalDebuff = round.tactic === "Smoke" ? 2 : 0;
  const you = Math.max(0, base + talent + buff - rivalDebuff);
  const rival = Math.max(0, round.value + rivalBuff - debuff);
  return {
    car,
    round,
    effect,
    base,
    talent,
    buff,
    debuff,
    rivalBuff,
    rivalDebuff,
    you,
    rival,
    outcome: you === rival ? "Draw" : you > rival ? "Win" : "Loss",
  } as const;
}
export type Result = ReturnType<typeof compare>;
function shuffled<T>(items: readonly T[], rng: () => number) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
export function deal(cars: Car[], rng = Math.random): Race {
  const names = shuffled(["S15", "RX-7", "R32"], rng);
  const tactics = shuffled(["Turbo", "Smoke", "Stock"] as const, rng);
  const order = shuffled(stats, rng).slice(0, 3);
  // Match each target to a different available car so a viable route exists.
  const spare = [...cars];
  const rounds = order.map((stat, i) => {
    const chosen = spare.slice().sort((a, b) => b.stats[stat] - a.stats[stat])[0];
    spare.splice(spare.indexOf(chosen), 1);
    const tactic = tactics[i];
    const target = chosen.stats[stat] + 1 + Math.floor(rng() * 2) - (tactic === "Stock" ? 0 : 2);
    return { stat, name: names[i], tactic, value: Math.min(25, Math.max(1, target)) };
  });
  return { cars, rounds, history: [] };
}
export function score(history: Result[]) {
  const you = history.filter((t) => t.outcome === "Win").length;
  const rival = history.filter((t) => t.outcome === "Loss").length;
  const done = you === 2 || rival === 2 || history.length === 3;
  return { you, rival, done, winner: you === rival ? "Draw" : you > rival ? "Victory" : "Defeat" };
}
export function duel(race: Race, car: Car, effect?: Effect): Race {
  const { history, rounds, cars } = race;
  if (
    score(history).done ||
    !cars.includes(car) ||
    history.some((t) => t.car.id === car.id || (effect && t.effect === effect))
  )
    return race;
  return { ...race, history: [...history, compare(car, rounds[history.length], history.length, effect)] };
}

export function explain(t: Result) {
  const stat = statNames[t.round.stat];
  const margin = Math.abs(t.you - t.rival);
  if (!margin) return stat + " is tied. Neither side scores.";
  if (t.outcome === "Win") {
    if (t.debuff >= margin)
      return "Your Smoke cut " + t.round.name + "’s " + stat + " from " + (t.rival + t.debuff) + " to " + t.rival + ".";
    if (t.buff >= margin) return t.effect + " raised your " + stat + " from " + (t.you - t.buff) + " to " + t.you + ".";
    if (t.talent >= margin) return t.car.talent.name + " gave you the extra " + t.talent + " " + stat + " to win.";
    return t.car.name + " won by " + margin + " " + stat + ".";
  }
  if (t.rivalDebuff >= margin)
    return "Rival Smoke cut your " + stat + " from " + (t.you + t.rivalDebuff) + " to " + t.you + ".";
  if (t.rivalBuff >= margin) return "Rival Turbo raised " + stat + " from " + t.round.value + " to " + t.rival + ".";
  return t.round.name + " beat your " + stat + " by " + margin + ".";
}
