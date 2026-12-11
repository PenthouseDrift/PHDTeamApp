import { MINIGAMES } from "./config";
import { intBetween, seededRng, type SeededRng } from "./rng";

/**
 * Stat Duel, the rules of the game. Pure, so the browser plays it instantly and the server replays it to check the result.
 *
 * You are dealt a hand of your own cars. Each round shows a rival and a rule, and you play one card from your hand (each card
 * once). The rule decides what wins: sometimes the highest stat, sometimes the lowest, sometimes the closest to a number. A hand of
 * only top cards is great at "highest" rounds and poor at the rest, so a mixed hand does as well as an all-legendary one.
 * A tie goes to the rival.
 */

export type DuelStatKey = "drift" | "accel" | "grip" | "steer";
export const DUEL_STATS: readonly DuelStatKey[] = ["drift", "accel", "grip", "steer"];
export const DUEL_STAT_LABEL: Record<DuelStatKey, string> = { drift: "Drift", accel: "Accel", grip: "Grip", steer: "Steer" };

/** A card's four stats on the 1 to 25 scale. */
export type DuelStats = Record<DuelStatKey, number>;

export type DuelRule =
  | { kind: "high"; stat: DuelStatKey }
  | { kind: "low"; stat: DuelStatKey }
  | { kind: "near"; stat: DuelStatKey; target: number }
  | { kind: "pair"; a: DuelStatKey; b: DuelStatKey }
  | { kind: "total_high" }
  | { kind: "total_low" }
  | { kind: "total_near"; target: number };

export interface DuelRound {
  rule: DuelRule;
  rival: { name: string; stats: DuelStats };
}

const RIVAL_NAMES = [
  "Midnight Rex", "Tokyo Tank", "Sideways Sue", "Burnout Ben", "Lazy Lola", "Rev Ranger", "Chicane Charlie", "Apex Annie",
  "Gravel Gus", "Handbrake Hal", "Pit Stop Pete", "Slide Sam", "Turbo Tess", "Cone Killer", "Tyre Smoke Tom", "Clutch Kick Kim",
];

const lim = (n: number) => Math.max(0, Math.round(Number(n) || 0));

/** The number a rule looks at on a card, for showing it to the player: a stat, two stats added, or the total. */
export function ruleReadout(rule: DuelRule, stats: DuelStats): number {
  switch (rule.kind) {
    case "high":
    case "low":
    case "near":
      return stats[rule.stat];
    case "pair":
      return stats[rule.a] + stats[rule.b];
    default:
      return DUEL_STATS.reduce((sum, k) => sum + stats[k], 0);
  }
}

/** How well a card does under a rule, as one number where bigger is better. */
export function ruleScore(rule: DuelRule, stats: DuelStats): number {
  const value = ruleReadout(rule, stats);
  switch (rule.kind) {
    case "high":
    case "pair":
    case "total_high":
      return value;
    case "low":
    case "total_low":
      return -value;
    case "near":
    case "total_near":
      return -Math.abs(value - rule.target);
  }
}

/** Whether the player's card beats the rival's under the rule. A tie goes to the rival. */
export function playerWins(rule: DuelRule, mine: DuelStats, rival: DuelStats): boolean {
  return ruleScore(rule, mine) > ruleScore(rule, rival);
}

/** The rule in words, for the banner. */
export function describeRule(rule: DuelRule): { icon: string; title: string; hint: string } {
  switch (rule.kind) {
    case "high":
      return { icon: "⬆️", title: `Highest ${DUEL_STAT_LABEL[rule.stat]}`, hint: `The bigger ${DUEL_STAT_LABEL[rule.stat]} wins` };
    case "low":
      return { icon: "⬇️", title: `Lowest ${DUEL_STAT_LABEL[rule.stat]}`, hint: `The smaller ${DUEL_STAT_LABEL[rule.stat]} wins` };
    case "near":
      return { icon: "🎯", title: `${DUEL_STAT_LABEL[rule.stat]} closest to ${rule.target}`, hint: `Whoever is nearer ${rule.target} wins` };
    case "pair":
      return {
        icon: "➕",
        title: `Best ${DUEL_STAT_LABEL[rule.a]} + ${DUEL_STAT_LABEL[rule.b]}`,
        hint: `Add the two stats. The bigger sum wins`,
      };
    case "total_high":
      return { icon: "💪", title: "Highest total", hint: "All four stats added. The bigger total wins" };
    case "total_low":
      return { icon: "🪶", title: "Lowest total", hint: "All four stats added. The smaller total wins" };
    case "total_near":
      return { icon: "🎯", title: `Total closest to ${rule.target}`, hint: `All four stats added. Nearer ${rule.target} wins` };
  }
}

/** Which of the four stats a rule looks at, so the screen can highlight them. */
export function ruleStats(rule: DuelRule): DuelStatKey[] {
  switch (rule.kind) {
    case "high":
    case "low":
    case "near":
      return [rule.stat];
    case "pair":
      return [rule.a, rule.b];
    default:
      return [...DUEL_STATS];
  }
}

/** A short label for the number a rule reads, e.g. "Grip" or "Total". */
export function readoutLabel(rule: DuelRule): string {
  switch (rule.kind) {
    case "high":
    case "low":
    case "near":
      return DUEL_STAT_LABEL[rule.stat];
    case "pair":
      return `${DUEL_STAT_LABEL[rule.a]}+${DUEL_STAT_LABEL[rule.b]}`;
    default:
      return "Total";
  }
}

const sameRule = (a: DuelRule, b: DuelRule) => JSON.stringify(a) === JSON.stringify(b);

const pick = <T>(rng: SeededRng, items: readonly T[]) => items[Math.floor(rng() * items.length)];

/** Pick a rule. "Highest" rules come up a little more often, but low and "closest to" rules are common, so a mix of cards wins. */
export function rollRule(rng: SeededRng): DuelRule {
  const weights: Array<{ weight: number; make: () => DuelRule }> = [
    { weight: 8, make: () => ({ kind: "high", stat: pick(rng, DUEL_STATS) }) },
    { weight: 6, make: () => ({ kind: "low", stat: pick(rng, DUEL_STATS) }) },
    { weight: 5, make: () => ({ kind: "near", stat: pick(rng, DUEL_STATS), target: intBetween(rng, 9, 16) }) },
    {
      weight: 4,
      make: () => {
        const a = pick(rng, DUEL_STATS);
        const b = pick(rng, DUEL_STATS.filter((k) => k !== a));
        return { kind: "pair", a, b };
      },
    },
    { weight: 1, make: () => ({ kind: "total_high" }) },
    { weight: 2, make: () => ({ kind: "total_low" }) },
    { weight: 2, make: () => ({ kind: "total_near", target: intBetween(rng, 42, 58) }) },
  ];
  const sum = weights.reduce((s, w) => s + w.weight, 0);
  let roll = rng() * sum;
  for (const w of weights) {
    roll -= w.weight;
    if (roll < 0) return w.make();
  }
  return weights[0].make();
}

/** The rounds of a run, the same for the same seed: a rule and a rival for each. No rule comes up twice in a row. */
export function generateDuelRounds(seed: number, count: number = MINIGAMES.duel.handSize): DuelRound[] {
  const rng = seededRng(seed ^ 0x51ed270b);
  const rounds: DuelRound[] = [];
  for (let i = 0; i < count; i++) {
    let rule = rollRule(rng);
    for (let tries = 0; tries < 6 && i > 0 && sameRule(rule, rounds[i - 1].rule); tries++) rule = rollRule(rng);
    const stats = Object.fromEntries(DUEL_STATS.map((k) => [k, intBetween(rng, 1, 25)])) as DuelStats;
    rounds.push({ rule, rival: { name: RIVAL_NAMES[intBetween(rng, 0, RIVAL_NAMES.length - 1)], stats } });
  }
  return rounds;
}

export interface DuelOutcome {
  /** True for each round the player won. */
  results: boolean[];
  wins: number;
  /** Whether the run is won: more than half the rounds. */
  won: boolean;
  flawless: boolean;
}

/**
 * Play a run through. `picks[i]` is the position in the hand of the card played in round i. Returns null when the picks are not
 * a legal run: one card per round, none used twice.
 */
export function replayDuel(hand: readonly DuelStats[], rounds: readonly DuelRound[], picks: readonly number[]): DuelOutcome | null {
  if (!Array.isArray(picks) || picks.length !== rounds.length || rounds.length > hand.length) return null;
  const used = new Set<number>();
  const results: boolean[] = [];
  for (let i = 0; i < rounds.length; i++) {
    const p = picks[i];
    if (!Number.isInteger(p) || p < 0 || p >= hand.length || used.has(p)) return null;
    used.add(p);
    results.push(playerWins(rounds[i].rule, hand[p], rounds[i].rival.stats));
  }
  const wins = results.filter(Boolean).length;
  return { results, wins, won: wins * 2 > rounds.length, flawless: wins === rounds.length };
}

/** The XP a finished run is worth, before the daily limit. */
export function duelXp(outcome: Pick<DuelOutcome, "won" | "flawless">): number {
  const c = MINIGAMES.duel;
  if (!outcome.won) return lim(c.lossXp);
  return lim(c.winXp + (outcome.flawless ? c.flawlessBonusXp : 0));
}
