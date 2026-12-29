import type { MemberCard } from "@/lib/card-roll";
import { CREW_CARD_SET, getCrewCardDefinition, isCrewCard, crewDefinitionToCardData } from "@/lib/crew-cards";
import { isCarBroken } from "@/lib/mechanical-faults";
import { ABILITIES, carAbility } from "../car-abilities";
import { getNormalizedCardStats } from "../progression";

export type Line = "Speed" | "Angle" | "Precision";
export const lines: Line[] = ["Speed", "Angle", "Precision"];
export const groups = ["Cars", "Crew", "Manoeuvres", "Disruptions", "Signatures"] as const;
export type Group = (typeof groups)[number];
export const sizes = { Cars: 3, Crew: 4, Manoeuvres: 8, Disruptions: 3, Signatures: 2 };
export type Deck = Record<Group, string[]>;
export type Stats = ReturnType<typeof getNormalizedCardStats>;
export type Car = {
  source?: MemberCard;
  id: string;
  name: string;
  stats: Stats;
  talent: NonNullable<ReturnType<typeof carAbility>>;
  image: string;
  loan: boolean;
};
export type Move = {
  id: string;
  name: string;
  line: Line;
  stat: keyof Stats;
  boost: number;
  grip: number;
  power: number;
  rule: string;
};
export type Support = {
  source?: MemberCard;
  id: string;
  name: string;
  kind: "Crew" | "Disruptions" | "Signatures";
  rule: string;
  effect: string;
  category?: string;
  loan?: boolean;
};
export type Pool = { cars: Car[]; supports: Support[] };
export const perks = {
  launch: "First Speed each run costs no boost.",
  switch: "Change lines to recover 1 boost.",
  closer: "Double the track bonus on the last corner.",
  hunter: "+2 against a higher total car stat.",
  rain: "+2 when you take an off-track line.",
  guard: "Recover 1 grip when you play Crew.",
  home: "+2 when you take the track line.",
  steady: "Recover 1 grip after Precision.",
};
export function power(car: Car) {
  return Object.values(car.stats).reduce((a, b) => a + b, 0);
}
function move(
  id: string,
  name: string,
  line: Line,
  stat: keyof Stats,
  boost: number,
  grip: number,
  power: number,
  rule: string,
): Move {
  return { id, name, line, stat, boost, grip, power, rule };
}
// Positive costs spend resources. Negative costs replenish them after the turn.
export const moves = [
  move("kick", "Clutch kick", "Speed", "accel", 2, 0, 3, "+2 with Smoke screen."),
  move("wall", "Wall tap", "Angle", "drift", 0, 2, 4, "+2 with Corner Specialist."),
  move("brake", "Left-foot brake", "Precision", "grip", -2, 0, 0, "Recover 2 boost."),
  move("flick", "Early flick", "Angle", "steer", 1, 1, 2, "+2 when leading."),
  move("mirror", "Mirror line", "Precision", "steer", 0, 1, 1, "+2 when chasing."),
  move("power", "Power through", "Speed", "accel", 2, 1, 5, "High cost, high output."),
  move("feint", "Feint", "Angle", "drift", -1, 0, 1, "Recover 1 boost."),
  move("slip", "Slipstream", "Speed", "grip", 1, -1, 1, "Recover 1 grip."),
  move("door", "Door to door", "Precision", "steer", 1, 1, 2, "+3 for matching in chase."),
  move("switchback", "Switchback", "Angle", "steer", 1, 0, 2, "+2 for changing lines."),
  move("snap", "Snap exit", "Speed", "drift", 1, 2, 3, "+2 on the final corner."),
  move("coast", "Coast", "Precision", "grip", 0, -2, 0, "Recover 2 grip."),
];
export const recovery = move(
  "reset",
  "Regroup",
  "Precision",
  "grip",
  -2,
  -2,
  -2,
  "Recover 2 boost and 2 grip. Keeps your hand.",
);
export const moveById = (id: string) => moves.find((m) => m.id === id) ?? recovery;
const crewRules: Record<string, [string, string]> = {
  "Telemetry & ESC": ["scout", "Reveal the opponent’s committed line."],
  "Debuff Shield": ["shield", "Block disruption and restore 2 grip."],
  "Corner Specialist": ["wall", "+2 points, plus 2 more with Wall tap."],
  "Pit Crew Tuning": ["tune", "Restore 2 boost and 1 grip."],
  "Judge Favor": ["judge", "+3 points with Angle, otherwise +1."],
  "Underdog Boost": ["hunter", "+4 when trailing, otherwise +1."],
};
function crew(c: MemberCard, loan = false): Support {
  const category = getCrewCardDefinition(c.crewCardId ?? c.name)?.category ?? c.driver;
  const [effect, rule] = crewRules[category] ?? ["tune", "Restore 2 boost and 1 grip."];
  return { source: c, id: c.id, name: c.name, category, effect, rule, kind: "Crew", loan };
}
function tactic(id: string, name: string, rule: string, signature = false): Support {
  return { id: "tactic-" + id, name, rule, effect: id, kind: signature ? "Signatures" : "Disruptions" };
}
const tactics = [
  tactic("smoke", "Smoke screen", "Rival −2. Clutch kick gains +2."),
  tactic("pressure", "Door pressure", "Rival −4 if both lines match."),
  tactic("oil", "Loose gravel", "Rival −4 on Speed."),
  tactic("wash", "Dirty air", "Rival −4 on Angle."),
  tactic("block", "Close the door", "Rival −4 on Precision."),
  tactic("burst", "Redline", "+5 on Speed.", true),
  tactic("chain", "Perfect link", "+5 for changing lines.", true),
  tactic("style", "Full lock", "+5 on Angle.", true),
  tactic("clean", "Laser line", "+5 on Precision.", true),
];
export function buildPool(cards: MemberCard[]): Pool {
  const cars: Car[] = [],
    supports: Support[] = [];
  for (const c of cards) {
    if (c.archived) continue;
    if (isCrewCard(c)) {
      supports.push(crew(c));
      continue;
    }
    const talent = carAbility(c);
    if (talent && !isCarBroken(c))
      cars.push({
        source: c,
        id: c.id,
        name: c.name,
        stats: getNormalizedCardStats(c),
        talent,
        image: c.imageUrl,
        loan: false,
      });
  }
  cars.sort((a, b) => power(b) - power(a));
  const academy: [string, Stats][] = [
    ["180SX", { drift: 18, accel: 21, grip: 13, steer: 14 }],
    ["AE86", { drift: 16, accel: 12, grip: 18, steer: 21 }],
    ["E30", { drift: 21, accel: 15, grip: 16, steer: 14 }],
  ];
  for (const [index, [name, stats]] of academy.entries()) {
    if (cars.length >= 3) break;
    const id = "academy-car-" + index;
    cars.push({
      id,
      name,
      stats,
      talent: ABILITIES.find((a) => a.id === ["launch", "switch", "closer"][index])!,
      image: "",
      loan: true,
    });
  }
  for (const category of Object.keys(crewRules)) {
    if (supports.length >= 4) break;
    const def = CREW_CARD_SET.find((d) => d.category === category)!;
    supports.push(
      crew(
        {
          ...crewDefinitionToCardData(def),
          id: "academy-" + def.id,
          userId: "loaner",
          styleIds: [],
          createdAt: 0,
          kept: true,
          rerolled: false,
        },
        true,
      ),
    );
  }
  return { cars, supports: [...supports, ...tactics] };
}
export function options(pool: Pool, group: Group) {
  if (group === "Cars") return pool.cars.map((c) => c.id);
  if (group === "Manoeuvres") return moves.map((m) => m.id);
  return pool.supports.filter((s) => s.kind === group).map((s) => s.id);
}
export function repairDeck(pool: Pool, saved?: Partial<Deck>): Deck {
  const deck = {} as Deck;
  for (const group of groups) {
    const valid = options(pool, group);
    const allowed = new Set(valid);
    const previous = saved?.[group];
    const retained = Array.isArray(previous) ? previous.filter((id) => allowed.has(id)) : [];
    deck[group] = [...new Set([...retained, ...valid])].slice(0, sizes[group]);
  }
  return deck;
}
export function roster(pool: Pool, deck: Deck) {
  return {
    cars: deck.Cars.map((id) => pool.cars.find((c) => c.id === id)!),
    supports: [...deck.Crew, ...deck.Disruptions, ...deck.Signatures].map((id) =>
      pool.supports.find((s) => s.id === id)!,
    ),
  };
}
