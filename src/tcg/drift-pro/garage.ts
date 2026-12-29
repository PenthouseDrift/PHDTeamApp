import { STOCK_BUILD, type SlotId, SLOT_BY_ID } from "./cosmetics";
import { NO_PARTS, nextPartCost, type PartId } from "./upgrades";
import type { DriftSim } from "./sim";
export function starter() {
  return {
    xp: 0,
    points: 0,
    best: 0,
    parts: { ...NO_PARTS },
    build: { ...STOCK_BUILD, livery: "none" },
    owned: [] as string[],
  };
}
export type Profile = ReturnType<typeof starter> & {
  records?: Record<string, { score: number; chain: number; completed: number }>;
};
export type Item = { part: PartId } | { slot: SlotId; value: string };
export function quote(p: Profile, item: Item) {
  if ("part" in item) {
    const level = p.parts[item.part];
    return {
      cost: nextPartCost(level) ?? 0,
      xp: [30, 150, 400, 900, 1800][level] ?? 0,
      installed: level >= 5,
    };
  }
  const option = SLOT_BY_ID[item.slot].options.find((o) => o.id === item.value);
  if (!option) throw Error("Unknown finish");
  const owned =
    starter().build[item.slot] === item.value ||
    p.owned.includes(item.slot + ":" + item.value);
  return {
    cost: owned ? 0 : 15 + option.level * 5,
    xp: owned ? 0 : 20 + (option.level - 1) * 80,
    installed: p.build[item.slot] === item.value,
  };
}
export function purchase(p: Profile, item: Item) {
  const q = quote(p, item);
  if (q.installed || p.xp < q.xp || p.points < q.cost) return p;
  const next = { ...p, points: p.points - q.cost };
  if ("part" in item)
    next.parts = { ...p.parts, [item.part]: p.parts[item.part] + 1 };
  else {
    next.build = { ...p.build, [item.slot]: item.value };
    if (q.cost) next.owned = [...p.owned, item.slot + ":" + item.value];
  }
  return next;
}
export function reward(
  sim: DriftSim,
  challenges?: { bonus: number; completed: number; total: number },
) {
  const bonus = challenges?.bonus ?? 0;
  const score = Math.max(0, Math.floor(sim.totals.score + bonus));
  const metres = Math.max(
    0,
    Math.floor(sim.progress - (sim.track.freeRoam ? 0 : 2)),
  );
  const xp =
    Math.floor(score / 25 + metres / 2) + (sim.totals.finished ? 60 : 0);
  return {
    xp,
    points: Math.floor(xp * 0.8 + score / 70),
    score,
    bonus,
    completed: challenges?.completed ?? 0,
    total: challenges?.total ?? 0,
    metres,
    chain: sim.totals.bestChain,
    seconds: Math.floor(sim.time),
    hits: sim.totals.wallHits,
    spins: sim.totals.spins,
  };
}
