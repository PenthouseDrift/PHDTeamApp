import { abilityTier } from "../car-abilities";
import {
  buildPool,
  repairDeck,
  power,
  moveById,
  roster,
  type Car,
  type Deck,
  type Pool,
  type Move,
  type Support,
} from "./deck";

export type Suit = "Hit" | "Guard" | "Boost";
export type Trick = {
  id: string;
  name: string;
  suit: Suit;
  damage: number;
  block: number;
  charge: number;
  heal: number;
  car?: Car;
  move?: Move;
  crew?: string;
  crewCard?: Support;
  tag?: string;
};
function trick(id: string, name: string, suit: Suit, damage = 0, block = 0, charge = 0, heal = 0): Trick {
  return { id, name, suit, damage, block, charge, heal };
}
export const prizes = [
  trick("nitro", "Nitro storm", "Hit", 15),
  trick("shell", "Titanium cage", "Guard", 5, 13),
  trick("twin", "Twin turbo", "Boost", 4, 0, 12),
  trick("phoenix", "Phoenix kit", "Guard", 0, 6, 0, 9),
  trick("vamp", "Midnight bite", "Hit", 10, 0, 0, 5),
  trick("neon", "Neon surge", "Boost", 0, 9, 10),
  trick("ghost", "Ghost pass", "Hit", 12, 6),
  trick("pulse", "Pulse drive", "Boost", 7, 0, 9),
  trick("steel", "Steel curtain", "Guard", 8, 10),
].map((c) => ({ ...c, tag: "Rare" }));

export const rivals = [
  { name: "Rin", car: "180SX", district: "Shibuya" },
  { name: "Kaito", car: "RX-7", district: "Yokohama" },
  { name: "Rei", car: "GT-R", district: "Midnight boss" },
];
export function moveBonus(points: number) {
  return Math.floor(points / 3);
}
export function statName(stat: Move["stat"]) {
  return { drift: "Drift", accel: "Accel", grip: "Grip", steer: "Steer" }[stat];
}
function battleCar(car: Car): Car {
  // FullArtCard shows custom mythic rolls, whereas progression defaults every mythic to 25 across the board.
  const raw = car.source?.stats;
  if (car.source?.tier !== "mythic" || !raw || !(raw.drift || raw.accel)) return car;
  const stats = { ...car.stats };
  for (const key of Object.keys(stats) as Move["stat"][]) {
    const n = Number.parseInt(raw[key], 10);
    if (Number.isFinite(n)) stats[key] = Math.max(1, Math.min(25, n));
  }
  return { ...car, stats };
}
export function carEffect(car: Car) {
  const { drift, accel, grip, steer } = car.stats;
  return ["guard", "rain", "home", "steady"].includes(car.talent.id)
    ? "Grip " + grip + " + Steer " + steer + " → +" + Math.round((grip + steer) / 6) + " shield"
    : "Drift " + drift + " + Accel " + accel + " → +" + Math.round((drift + accel) / 7) + " damage";
}
function vehicle(source: Car): Trick {
  const car = battleCar(source);
  const { id, name, stats, talent } = car;
  const hit = Math.round((stats.drift + stats.accel) / 7) + 3;
  const guard = Math.round((stats.grip + stats.steer) / 6);
  const skill: Record<typeof talent.id, Trick> = {
    launch: trick(id, name, "Hit", hit + 3),
    switch: trick(id, name, "Boost", hit - 3, 0, 6),
    closer: trick(id, name, "Hit", hit + 2, 2),
    hunter: trick(id, name, "Hit", hit + 1, 0, 0, 2),
    guard: trick(id, name, "Guard", 4, guard + 4),
    rain: trick(id, name, "Guard", 6, guard + 1),
    home: trick(id, name, "Boost", 3, guard, 5),
    steady: trick(id, name, "Guard", 3, guard, 0, 3),
  };
  const base = skill[talent.id];
  const tier = abilityTier(car.source);
  const bonus = 2 * (tier - 1);
  return {
    ...base,
    car,
    tag: talent.name,
    damage: base.damage + (base.suit === "Hit" ? bonus : 0),
    block: base.block + (base.suit === "Guard" ? bonus : 0),
    charge: base.charge + (base.suit === "Boost" ? bonus : 0),
  };
}
function manoeuvre(move: Move): Trick {
  const { id, name, line, power, grip, boost } = move;
  const card =
    line === "Precision"
      ? trick(id, name, "Guard", power + 1, 6 + Math.max(0, -grip))
      : line === "Angle"
        ? trick(id, name, "Hit", 4 + power, Math.max(0, grip))
        : boost === 1
          ? trick(id, name, "Boost", 2, 0, 5)
          : trick(id, name, "Hit", power + 4);
  return { ...card, move, tag: line };
}
function support(s: Support): Trick {
  const { name, id, effect } = s;
  const cards: Record<string, Trick> = {
    scout: trick(id, name, "Boost", 2, 0, 6),
    shield: trick(id, name, "Guard", 0, 10),
    wall: trick(id, name, "Guard", 4, 5),
    tune: trick(id, name, "Boost", 0, 0, 5, 3),
    judge: trick(id, name, "Boost", 3, 0, 5),
    hunter: trick(id, name, "Hit", 8, 1),
    smoke: trick(id, name, "Guard", 2, 7),
    pressure: trick(id, name, "Hit", 6, 3),
    oil: trick(id, name, "Guard", 3, 6),
    wash: trick(id, name, "Boost", 1, 3, 5),
    block: trick(id, name, "Guard", 1, 9),
    burst: trick(id, name, "Boost", 0, 0, 10),
    chain: trick(id, name, "Boost", 4, 0, 6),
    style: trick(id, name, "Hit", 11),
    clean: trick(id, name, "Guard", 5, 7),
  };
  return {
    ...(cards[effect] ?? cards.tune),
    crew: s.category,
    crewCard: s.kind === "Crew" ? s : undefined,
    tag: s.kind === "Crew" ? "Crew" : s.kind === "Signatures" ? "Special" : "Disrupt",
  };
}
export function assemble(pool: Pool, deck: Deck) {
  const { cars, supports } = roster(pool, deck);
  return [...cars.map(vehicle), ...deck.Manoeuvres.map((id) => manoeuvre(moveById(id))), ...supports.map(support)];
}
export function values(c: Trick, car?: Car) {
  const stat = c.move && car ? moveBonus(car.stats[c.move.stat]) : 0;
  const match = !!c.crew && car?.talent.crew === c.crew;
  return { ...c, statBonus: stat, damage: c.damage + stat + (match ? 2 : 0) };
}
// Pass a card with driver, charge and triple bonuses already applied.
export function impact(c: Trick, target: Pick<Side, "hp" | "shield">) {
  const blocked = Math.min(target.shield, c.damage);
  const damage = Math.min(target.hp, c.damage - blocked);
  return { blocked, damage };
}
function boostBreakdown(c: Trick & { boostUsed?: number }) {
  return c.boostUsed ? c.damage - c.boostUsed + " + " + c.boostUsed + " boost = " + c.damage + " hit" : "";
}
export function combatCaption(c: Trick & { boostUsed?: number }, target: Side) {
  const { damage, blocked } = impact(c, target);
  return [
    c.damage > 0 && damage + " dmg",
    boostBreakdown(c),
    blocked && blocked + " blocked",
    c.block && "+" + c.block + " shield",
    c.charge && "+" + c.charge + " next hit",
    c.heal && "Heal " + c.heal,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function caption(c: Trick) {
  return [
    c.damage && c.damage + " hit",
    c.block && c.block + " shield",
    c.charge && "+" + c.charge + " next hit",
    c.heal && "Heal " + c.heal,
  ]
    .filter(Boolean)
    .join(" · ");
}
function shuffle<T>(items: readonly T[], rng: () => number) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export type Unit = {
  lane: number;
  hp: number;
  shield: number;
  shieldChange?: number;
  charge: number;
  driver: Car;
  activeCrew?: Support;
};
export type Side = Unit & {
  bench: Unit[];
  hand: Trick[];
  pile: Trick[];
  discard: Trick[];
  chain: Suit[];
  combos: number;
  table?: Trick;
  slot?: number;
  drawn?: string;
};
export type Fight = {
  stage: number;
  level: number;
  turn: number;
  you: Side;
  rival: Side;
  intent: Trick;
  intentFrom: string;
  intentTo: string;
  interrupted?: boolean;
  selection?: { you: string; rival: string };
  phase: "play" | "counter" | "reply" | "draw" | "won" | "lost";
  message: string;
  lastPlay?: string;
  popup?: string;
  log: string[];
  combo: boolean;
};
// One copy of each car's combat state. The focused unit lives on Side so
// previews and played cards read exactly the same stats and attached crew.
function unit({ lane, driver, hp, shield, charge, activeCrew, shieldChange }: Unit): Unit {
  return { lane, driver, hp, shield, charge, activeCrew, shieldChange };
}
export function team(side: Side): Unit[] {
  return [unit(side), ...side.bench].sort((a, b) => a.lane - b.lane);
}
export function focus(side: Side, id: string): Side {
  const chosen = side.bench.find((c) => c.driver.id === id && c.hp > 0);
  if (!chosen) return side;
  return { ...side, ...chosen, bench: side.bench.map((c) => (c === chosen ? unit(side) : c)) };
}
export function targetCar(f: Fight, which: "you" | "rival", id: string): Fight {
  if (f.phase !== "play") return f;
  const side = focus(f[which], id);
  return side === f[which] ? f : { ...f, [which]: side };
}
function defeated(side: Side) {
  return side.hp === 0 && side.bench.every((c) => c.hp === 0);
}
function restore(side: Side, id?: string) {
  const units = team(side);
  const selected = units.find((c) => c.driver.id === id && c.hp > 0) ?? units.find((c) => c.hp > 0);
  return selected ? focus(side, selected.driver.id) : side;
}
function dealSide(cards: Trick[], rng: () => number, starter?: string): Side {
  const all = shuffle(cards, rng);
  const driver = all.find((c) => c.car && c.id === starter)?.car ?? all.find((c) => c.car)!.car!;
  const units = cards
    .flatMap((c) => (c.car ? [c.car] : []))
    .map((car, lane) =>
      unit({
        lane,
        driver: car,
        hp: power(car),
        shield: 0,
        charge: 0,
      }),
    );
  // Car cards in the hand are assists. The team itself never leaves play.
  const priority = [
    all.find((c) => c.car && c.id !== driver.id),
    all.find((c) => c.crew === driver.talent.crew) ?? all.find((c) => c.crewCard),
    all.find((c) => c.move),
    cards.filter((c) => c.tag === "Rare").at(-1),
  ];
  const ordered = [...new Set([...priority.filter((c): c is Trick => !!c), ...all])];
  return {
    ...units.find((c) => c.driver === driver)!,
    bench: units.filter((c) => c.driver !== driver),
    hand: ordered.slice(0, 5),
    pile: ordered.slice(5),
    discard: [],
    chain: [],
    combos: 0,
  };
}
export function crewPower(driver: Car, crew?: Support) {
  return !crew ? 0 : crew.category === driver.talent.crew ? 3 : 1;
}
export function preview(side: Side, card: Trick) {
  const c = values(card, side.driver);
  const combo = side.chain.length === 2 && new Set([...side.chain, c.suit]).size === 3;
  const crewBonus = card.move ? crewPower(side.driver, side.activeCrew) : 0;
  const hit = c.damage + crewBonus + (combo ? 8 : 0);
  const boostUsed = hit > 0 ? side.charge : 0;
  const maxHp = power(side.driver);
  const remaining = side.hp;
  const heal = Math.min(maxHp - remaining, card.heal);
  return { ...c, crewBonus, boostUsed, damage: hit + boostUsed, combo, heal, maxHp, nextHp: remaining + heal };
}
// Commit the move, driver and target together. The rival cannot retarget
// after a Guard, or have another driver deliver a knocked-out car's attack.
function plan(side: Side, opponent: Side, stage: number, level: number, rng: () => number) {
  const targets = team(opponent).filter((c) => c.hp > 0);
  const noise = Math.max(1, [30, 14, 7][stage] - level * 2);
  const candidates = team(side)
    .filter((c) => c.hp > 0)
    .flatMap((source) => {
      const actor = focus(side, source.driver.id);
      return side.hand.map((card) => {
        const c = preview(actor, card);
        const variety = side.chain.includes(c.suit) ? 0 : stage * 1.75;
        const defense = Math.min(c.block, Math.max(0, 16 - actor.shield)) * (actor.hp < 20 ? 1 : 0.6);
        const target = targets
          .map((t) => {
            const { damage, blocked } = impact(c, t);
            const finish = damage === t.hp ? 9 + 3 * stage : 0;
            return { t, score: damage + 0.25 * blocked + finish + rng() * (noise * 0.3) };
          })
          .sort((a, b) => b.score - a.score)[0];
        const value = target.score + defense + c.charge * 0.75 + c.heal + variety;
        return {
          intent: card,
          intentFrom: source.driver.id,
          intentTo: target.t.driver.id,
          score: value + rng() * noise,
        };
      });
    });
  const { intent, intentFrom, intentTo } = candidates.sort((a, b) => b.score - a.score)[0];
  return { intent, intentFrom, intentTo };
}
export function fight(cards: Trick[], stage = 0, level = 0, rng = Math.random, starter?: string): Fight {
  const pool = buildPool([]);
  pool.cars = pool.cars.map((car, i) => ({ ...car, name: rivals[(stage + i) % 3].car }));
  const enemyCards = assemble(pool, repairDeck(pool));
  const count = Math.min(3, Math.max(0, stage - 1) + Math.floor(level / 2));
  const rival = dealSide([...enemyCards, ...shuffle(prizes, rng).slice(0, count)], rng, pool.cars[0].id);
  const you = dealSide(cards, rng, starter);
  return {
    stage,
    level,
    turn: 1,
    you,
    rival,
    ...plan(rival, you, stage, level, rng),
    phase: "play",
    message: "Your turn · Tap one card",
    log: [],
    combo: false,
  };
}
function resolve(side: Side, target: Side, card: Trick) {
  const c = preview(side, card);
  const { blocked, damage } = impact(c, target);
  const heal = c.heal;
  const actor: Side = {
    ...side,
    hand: side.hand.filter((t) => t !== card),
    table: card,
    slot: side.hand.indexOf(card),
    drawn: undefined,
    activeCrew: card.crewCard ?? side.activeCrew,
    shield: side.shield + c.block,
    shieldChange: c.block,
    charge: side.charge - c.boostUsed + c.charge,
    chain: [...side.chain, c.suit],
    combos: side.combos + Number(c.combo),
    hp: c.nextHp,
  };
  const defender = { ...target, hp: target.hp - damage, shield: target.shield - blocked, shieldChange: -blocked };
  const effect = [
    c.combo && "TRIPLE +8",
    card.car && card.car.name + " assist",
    card.move && statName(card.move.stat) + " +" + c.statBonus,
    card.crewCard && "Crew equipped",
    c.crewBonus && "Crew +" + c.crewBonus,
    boostBreakdown(c),
    c.damage > 0 && damage + " damage to " + target.driver.name,
    !defender.hp && "K.O.",
    blocked && blocked + " blocked" + (defender.shield === 0 ? " (shield broken)" : ""),
    c.block && "+" + c.block + " shield",
    c.charge && "+" + c.charge + " next hit",
    heal && "+" + heal + " HP",
  ]
    .filter(Boolean)
    .join(" · ");
  const popup = damage
    ? "−" + damage + " HP"
    : blocked
      ? "BLOCKED"
      : c.block
        ? "+" + c.block + " SHIELD"
        : c.charge
          ? "+" + c.charge + " BOOST"
          : "HEAL";
  return { actor, defender, combo: c.combo, effect, popup };
}
// A card only occupies one zone at a time. Refill the vacated hand slot, never redeal the other four.
function discardPlayed(side: Side): Side {
  return side.table ? { ...side, table: undefined, discard: [...side.discard, side.table] } : side;
}
function refill(side: Side, rng: () => number): Side {
  if (side.slot === undefined) return side;
  let discard = side.discard,
    pile = side.pile;
  if (!pile.length) {
    pile = shuffle(discard, rng);
    discard = [];
  }
  const hand = [...side.hand];
  hand.splice(side.slot, 0, pile[0]);
  return {
    ...side,
    table: undefined,
    slot: undefined,
    drawn: pile[0].id,
    hand,
    pile: pile.slice(1),
    discard,
    chain: side.chain.length === 3 ? [] : side.chain,
  };
}
function finish(side: Side) {
  return side.table ? { ...side, table: undefined, slot: undefined, discard: [...side.discard, side.table] } : side;
}
export function playTrick(f: Fight, id: string): Fight {
  if (f.phase !== "play" || !f.you.hp || !f.rival.hp) return f;
  const card = f.you.hand.find((c) => c.id === id);
  if (!card) return f;
  const { actor, defender, combo, effect, popup } = resolve(f.you, f.rival, card);
  const won = defeated(defender);
  const message = "You · " + actor.driver.name + " · " + effect;
  return {
    ...f,
    you: won ? finish(actor) : actor,
    rival: defender,
    phase: won ? "won" : "counter",
    selection: { you: actor.driver.id, rival: defender.driver.id },
    message,
    lastPlay: message,
    popup,
    combo,
    log: [card.name + " · " + message, ...f.log],
  };
}
export function counter(f: Fight): Fight {
  if (f.phase !== "counter") return f;
  const rival = focus(f.rival, f.intentFrom);
  const you = focus(discardPlayed(f.you), f.intentTo);
  const name = rivals[f.stage].name;
  if (rival.hp === 0) {
    // The intended card is spent, but no charge, shield, heal or combo resolves.
    const message = rival.driver.name + " knocked out · " + name + "’s play cancelled";
    return {
      ...f,
      you,
      rival: {
        ...rival,
        table: f.intent,
        slot: rival.hand.indexOf(f.intent),
        hand: rival.hand.filter((c) => c !== f.intent),
        drawn: undefined,
      },
      interrupted: true,
      phase: "reply",
      message,
      popup: "CANCELLED",
      combo: false,
      log: [message, ...f.log],
    };
  }
  const { actor, defender, combo, effect, popup } = resolve(rival, you, f.intent);
  const lost = defeated(defender);
  const message = name + " · " + actor.driver.name + " · " + effect;
  return {
    ...f,
    you: defender,
    rival: lost ? finish(actor) : actor,
    phase: lost ? "lost" : "reply",
    message,
    popup,
    combo,
    log: [f.intent.name + " · " + message, ...f.log],
  };
}
export function nextTurn(f: Fight, rng = Math.random): Fight {
  if (f.phase !== "reply") return f;
  const rival = restore(refill(discardPlayed(f.rival), rng), f.selection?.rival);
  const you = restore(f.you, f.selection?.you);
  return {
    ...f,
    you,
    rival,
    turn: f.turn + 1,
    phase: "draw",
    ...plan(rival, you, f.stage, f.level, rng),
    selection: undefined,
    interrupted: false,
    combo: false,
  };
}
export function drawCard(f: Fight, rng = Math.random): Fight {
  if (f.phase !== "draw" || f.you.slot === undefined) return f;
  return { ...f, you: refill(f.you, rng), phase: "play" };
}
export function offer(owned: string[], run: Trick[], rng = Math.random) {
  const pick = shuffle(
    prizes.filter((c) => !run.some((t) => t.id === c.id)),
    rng,
  );
  return pick.sort((a, b) => Number(owned.includes(a.id)) - Number(owned.includes(b.id))).slice(0, 3);
}

export function deckTrick(source: Car | Support | Move) {
  return "stats" in source ? vehicle(source) : "line" in source ? manoeuvre(source) : support(source);
}

export function deckAdvice(card: Trick, lineup: Trick[]) {
  const cars = lineup.flatMap((c) => (c.car ? [c.car] : []));
  if (card.car) {
    const car = card.car;
    const best = Math.max(...Object.values(car.stats).map(moveBonus));
    const strongest = (Object.keys(car.stats) as Move["stat"][])
      .filter((stat) => moveBonus(car.stats[stat]) === best)
      .map(statName);
    const match = lineup.find((c) => c.crewCard && c.crew === car.talent.crew);
    return (
      car.talent.name +
      " T" +
      abilityTier(car.source) +
      " · " +
      strongest.join(" / ") +
      " moves +" +
      best +
      " dmg. " +
      (match ? "Pairs with " + match.name + "." : "No " + car.talent.crew + " crew equipped.")
    );
  }
  if (card.move) {
    return (
      statName(card.move.stat) +
      " move · " +
      cars.map((car) => car.name + " " + values(card, car).damage).join(" / ") +
      " dmg before crew or Boost."
    );
  }
  if (card.crewCard) {
    const matches = cars.filter((car) => car.talent.crew === card.crew).map((car) => car.name);
    return (
      card.crew +
      " · " +
      (matches.length
        ? "With " + matches.join(" or ") + ", +2 dmg now and +3 on moves. Other cars get +1 on moves."
        : "No matching car. +1 damage on moves until replaced.")
    );
  }
  if (card.charge)
    return card.damage ? "Hit now and power up the next attack." : "Save for a big hit next turn. No damage this turn.";
  if (card.block)
    return card.block > card.damage
      ? "Absorb incoming damage and chip away at the rival."
      : "Attack while banking a little shield.";
  return "Push for a knockout when the rival’s shield is low.";
}
