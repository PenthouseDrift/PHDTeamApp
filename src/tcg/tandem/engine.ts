import { schedule, type Trial } from "./trials";
import {
  type Car,
  type Deck,
  type Support,
  type Move,
  type Line,
  type Pool,
  lines,
  moves,
  recovery,
  moveById,
  power,
  roster,
  buildPool,
  repairDeck,
} from "./deck";
import { carAbility } from "../car-abilities";

type Random = () => number;
function shuffle<T>(values: T[], rng: Random) {
  const list = [...values];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
export const course = [
  { name: "Flick entry", line: "Speed" },
  { name: "Outside wall", line: "Angle" },
  { name: "Hairpin", line: "Precision" },
  { name: "Sudden death", line: "Angle" },
] as const;
export type Driver = {
  cars: Car[];
  used: string[];
  car?: Car;
  hand: Move[];
  pile: Move[];
  supports: Support[];
  boost: number;
  grip: number;
  momentum: number;
  last?: Line;
  speedUsed: boolean;
  score: number;
};
export type Decision = { move: Move; support?: Support };
type Plan = Decision & { tell: Line[] };
export type Turn = {
  name: string;
  you: ReturnType<typeof resolveSide>;
  rival: ReturnType<typeof resolveSide>;
  role: string;
};
export type Match = {
  trials: Trial[];
  level: number;
  seed: number;
  rivalSkill: number;
  you: Driver;
  rival: Driver;
  turns: Turn[];
  phase: "deploy" | "play" | "result" | "finished";
  plan?: Plan;
  scout?: Support;
  winner?: "You" | "Rival";
  tieJudge?: string;
};
function driver(pool: Pool, deck: Deck, rng: Random): Driver {
  const pile = shuffle(deck.Manoeuvres.map(moveById), rng);
  return {
    ...roster(pool, deck),
    used: [],
    hand: pile.splice(0, 4),
    pile,
    boost: 3,
    grip: 4,
    momentum: 0,
    speedUsed: false,
    score: 0,
  };
}
export function start(pool: Pool, deck: Deck, rng: Random = Math.random, difficulty = 0): Match {
  const you = driver(pool, repairDeck(pool, deck), rng);
  const ai = buildPool([]);
  const avg = Math.round(you.cars.reduce((n, c) => n + power(c), 0) / 12);
  const clamp = (n: number) => Math.max(1, Math.min(n, 25));
  ai.cars = shuffle(ai.cars, rng).map((c, i) => {
    const id = "rival-" + Math.floor(rng() * 1e8) + "-" + i;
    const vals = shuffle([avg - 3, avg - 1, avg + 1, avg + 3].map(clamp), rng);
    return {
      ...c,
      id,
      loan: false,
      talent: carAbility({ id })!,
      name: ["S15", "RX-7", "R32"][i],
      stats: { drift: vals[0], accel: vals[1], grip: vals[2], steer: vals[3] },
    };
  });
  const rival = driver(
    ai,
    repairDeck(ai, {
      Manoeuvres: shuffle(moves, rng).map((m) => m.id),
      Disruptions: shuffle(
        ai.supports.filter((s) => s.kind === "Disruptions"),
        rng,
      ).map((s) => s.id),
    }),
    rng,
  );
  return {
    you,
    rival,
    turns: [],
    phase: "deploy",
    trials: schedule(rng),
    level: Math.min(2, Math.max(0, Math.floor(difficulty))),
    seed: 0,
    rivalSkill: 0,
  };
}
export function roleAt(i: number) {
  return i < 3 ? "Lead" : i < 6 ? "Chase" : "One more time";
}
export function sector(i: number) {
  return course[i >= 6 ? 3 : i % 3];
}
function resources(d: Driver, m: Move, s?: Support) {
  const free = d.car?.talent.id === "launch" && !d.speedUsed && m.line === "Speed";
  const boost = Math.min(5, d.boost + (s?.effect === "tune" ? 2 : 0));
  const grip = Math.min(5, d.grip + (s?.effect === "tune" ? 1 : s?.effect === "shield" ? 2 : 0));
  return { boost: boost - (free ? 0 : m.boost), grip: grip - m.grip, free };
}
export function legal(d: Driver, m: Move, s?: Support) {
  const cost = resources(d, m, s);
  return (
    !!d.car &&
    (d.hand.includes(m) || m === recovery) &&
    (!s || d.supports.includes(s)) &&
    (s?.kind !== "Signatures" || d.momentum >= 1) &&
    cost.boost >= 0 &&
    cost.grip >= 0
  );
}
function disruption(s: Support | undefined, m: Move, shield: boolean) {
  if (shield) return 0;
  switch (s?.effect) {
    case "smoke":
      return 2;
    case "oil":
      return m.line === "Speed" ? 4 : 0;
    case "wash":
      return m.line === "Angle" ? 4 : 0;
    case "block":
      return m.line === "Precision" ? 4 : 0;
    default:
      return 0;
  }
}
// All points are computed from the same pre-turn snapshot on both sides.
// With no opposing play, this doubles as the public projection, excluding reads and counters.
export function resolveSide(d: Driver, opp: Driver, i: number, lead: boolean, choice: Decision, other?: Decision) {
  const { move: m, support: s } = choice;
  const car = d.car!,
    id = car.talent.id,
    e = s?.effect;
  const correct = sector(i).line === m.line,
    changed = !!d.last && m.line !== d.last,
    final = i % 3 === 2 || i === 6;
  const matched = other?.move.line === m.line;
  const track = correct ? 2 : 0;
  const role = other && i < 6 ? (lead && !matched ? 2 : !lead && matched ? 3 : 0) : 0;
  const costs = resources(d, m, s);
  const chemistry = Number(s?.category === car.talent.crew) * 2;
  const talent =
    (id === "closer" && final && correct) ||
    (id === "hunter" && power(car) < power(opp.car!)) ||
    (id === "rain" && !correct) ||
    (id === "home" && correct)
      ? 2
      : 0;
  const combo =
    (m.id === "kick" && e === "smoke") ||
    (m.id === "wall" && e === "wall") ||
    (m.id === "flick" && lead && i < 6) ||
    (m.id === "mirror" && !lead && i < 6) ||
    (m.id === "switchback" && changed) ||
    (m.id === "snap" && final)
      ? 2
      : m.id === "door" && matched && !lead && i < 6
        ? 3
        : 0;
  const signature =
    (e === "chain" && changed) ||
    (e === "burst" && m.line === "Speed") ||
    (e === "style" && m.line === "Angle") ||
    (e === "clean" && m.line === "Precision");
  const support = signature
    ? 5
    : e === "wall"
      ? 2
      : e === "judge"
        ? m.line === "Angle"
          ? 3
          : 1
        : e === "hunter"
          ? d.score < opp.score
            ? 4
            : 1
          : 0;
  const penalty =
    other?.support?.effect === "pressure" && matched && e !== "shield"
      ? 4
      : disruption(other?.support, m, e === "shield");
  const base = Math.max(1, Math.round(car.stats[m.stat] / 4) + m.power);
  const total = Math.max(0, base + track + role + chemistry + talent + combo + support - penalty);
  const boost = Math.min(5, costs.boost + Number(id === "switch" && changed));
  const grip = Math.min(
    5,
    costs.grip + Number((id === "guard" && s?.kind === "Crew") || (id === "steady" && m.line === "Precision")),
  );
  const momentum = Math.min(3, d.momentum - Number(s?.kind === "Signatures") + Number(correct || changed));
  return {
    move: m,
    card: s,
    car,
    total,
    timing: 0,
    base,
    track,
    role,
    chemistry,
    talent,
    combo,
    support,
    penalty,
    boost,
    grip,
    momentum,
    free: costs.free,
  };
}
function update(d: Driver, r: ReturnType<typeof resolveSide>): Driver {
  const hand = d.hand.filter((m) => m !== r.move),
    pile = [...d.pile];
  if (pile.length && hand.length < 4) hand.push(pile.shift()!);
  return {
    ...d,
    score: d.score + r.total,
    boost: r.boost,
    grip: r.grip,
    momentum: r.momentum,
    speedUsed: d.speedUsed || r.move.line === "Speed",
    last: r.move.line,
    hand,
    pile,
    supports: d.supports.filter((s) => s !== r.card),
  };
}
// Commit before the player selects anything. Adapt to the previous line and resources,
// never the player's current choice. A spotter can reveal this exact play.
function plan(m: Match, rng: Random): Match {
  const d = m.rival,
    i = m.turns.length;
  const candidates = [];
  for (const move of [...d.hand, recovery]) {
    for (const support of [undefined, ...d.supports]) {
      if (!legal(d, move, support) || support?.effect === "scout") continue;
      const result = resolveSide(d, m.you, i, i >= 3, { move, support });
      const predict = m.you.last === move.line ? (i < 3 ? 1 : -1) : 0;
      const recoveryValue = i % 3 === 2 || i === 6 ? 0 : 0.45 * (result.boost + result.grip);
      const value =
        result.total +
        predict +
        recoveryValue +
        (support?.kind === "Disruptions" ? 1.8 : 0) +
        rng() * (4 - m.level * 1.5);
      candidates.push({ move, support, value });
    }
  }
  const best = candidates.sort((a, b) => b.value - a.value)[0];
  const decoy = shuffle(
    lines.filter((l) => l !== best.move.line),
    rng,
  )[0];
  const skill = rng();
  return {
    ...m,
    seed: rng(),
    rivalSkill: m.level === 0 ? 0 : m.level === 1 ? (skill < 0.65 ? 2 : 0) : skill < 0.4 ? 4 : 2,
    phase: "play",
    plan: { move: best.move, support: best.support, tell: shuffle([best.move.line, decoy], rng) },
    scout: undefined,
  };
}
function equip(d: Driver, car: Car): Driver {
  return { ...d, car, used: [...d.used, car.id], boost: 3, grip: 4, last: undefined, speedUsed: false };
}
export function deploy(m: Match, id: string, rng: Random = Math.random): Match {
  const car = m.you.cars.find((c) => c.id === id && !m.you.used.includes(id));
  if (m.phase !== "deploy" || !car) return m;
  return plan({ ...m, you: equip(m.you, car), rival: equip(m.rival, m.rival.cars[m.rival.used.length]) }, rng);
}
export function scout(m: Match, s: Support): Match {
  if (m.phase !== "play" || m.scout || !m.you.supports.includes(s) || s.effect !== "scout") return m;
  return { ...m, scout: s };
}
// Distance from the illuminated apex, normalized to the width of the gauge.
export function timingBonus(distance: number) {
  return Math.abs(distance) <= 0.075 ? 4 : Math.abs(distance) <= 0.17 ? 2 : 0;
}
export function play(m: Match, move: Move, support?: Support, distance: number | { skill: 0 | 2 | 4 } = 1): Match {
  const i = m.turns.length;
  if (
    m.phase !== "play" ||
    !m.plan ||
    !legal(m.you, move, support) ||
    (m.scout && m.scout !== support) ||
    (support?.effect === "scout" && !m.scout)
  )
    return m;
  const choice = { move, support };
  const you = resolveSide(m.you, m.rival, i, i < 3, choice, m.plan);
  you.timing = typeof distance === "number" ? timingBonus(distance) : distance.skill;
  you.total += you.timing;
  const rival = resolveSide(m.rival, m.you, i, i >= 3, m.plan, choice);
  rival.timing = m.rivalSkill;
  rival.total += rival.timing;
  const turn = { name: sector(i).name, role: roleAt(i), you, rival };
  return {
    ...m,
    plan: undefined,
    scout: undefined,
    phase: "result",
    you: update(m.you, you),
    rival: update(m.rival, rival),
    turns: [...m.turns, turn],
  };
}
export function advance(m: Match, rng: Random = Math.random): Match {
  if (m.phase !== "result") return m;
  const i = m.turns.length;
  if (i === 3 || (i === 6 && m.you.score === m.rival.score)) return { ...m, phase: "deploy" };
  if (i < 6) return plan(m, rng);
  let margin = m.you.score - m.rival.score;
  let tieJudge;
  if (!margin) {
    margin = m.you.grip - m.rival.grip;
    tieJudge = "Remaining grip";
    if (!margin) {
      margin = m.you.momentum - m.rival.momentum;
      tieJudge = "Momentum";
    }
    if (!margin) {
      margin = 1;
      tieJudge = "Equal technical scores · challenger wins";
    }
  }
  return { ...m, phase: "finished", winner: margin > 0 ? "You" : "Rival", tieJudge };
}
