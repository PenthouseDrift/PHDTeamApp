import { MINIGAMES } from "./config";
import { seededRng } from "./rng";

/**
 * Pit Lane Rush, the rules of the game. Pure, so the browser runs it and the server replays it to check the result.
 *
 * A marker sweeps back and forth along the pit lane and you stop it inside the green gate. Each gate is a little narrower
 * and the marker a little faster. Miss one and the run is over. Your score is the gates you cleared.
 *
 * The car you pick only widens the green zone by a few percent (a Mythic 12%, anything else up to 10%), so a top card helps a
 * little but the game is won on timing.
 */

export interface RushGate {
  /** Where the middle of the green zone is, 0 (left) to 1 (right). */
  center: number;
  /** Half the width of the zone, in the same units. */
  half: number;
  /** How fast the marker sweeps, in full there-and-back trips per second. */
  speed: number;
}

/** How wide the zone is at the first gate and the narrowest it gets (half widths). */
const START_HALF = 0.16;
const MIN_HALF = 0.035;
const HALF_STEP = 0.0075;
const START_SPEED = 0.7;
const SPEED_STEP = 0.06;
const MAX_SPEED = 2.4;

/**
 * How much wider a car makes the green zone, as a fraction. A Mythic card gets `mythicCarBonus` (12%). Any other card gets 0 to
 * `maxCarBonus` (10%) from its grip and steer (each 1 to 25), so even the best Legend stays under a Mythic.
 */
export function carWidthBonus(stats: { grip: number; steer: number }, tier?: string): number {
  if (tier === "mythic") return MINIGAMES.rush.mythicCarBonus;
  const sum = Math.max(0, Math.min(50, (Number(stats.grip) || 0) + (Number(stats.steer) || 0)));
  return Math.round((sum / 50) * MINIGAMES.rush.maxCarBonus * 1000) / 1000;
}

/** The gates of a run, the same for the same seed. `widthBonus` is the car's bonus (0 to maxCarBonus). */
export function rushGate(seed: number, index: number, widthBonus = 0): RushGate {
  // Each gate has its own random stream, so a gate does not depend on the ones before it.
  const rng = seededRng((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  const bonus = Math.max(0, Math.min(MINIGAMES.rush.mythicCarBonus, widthBonus));
  const half = Math.max(MIN_HALF, START_HALF - HALF_STEP * index) * (1 + bonus);
  const center = 0.2 + rng() * 0.6;
  const speed = Math.min(MAX_SPEED, START_SPEED + SPEED_STEP * index);
  return { center, half, speed };
}

/** Where the marker is `seconds` after a gate starts: sweeps 0 to 1 and back, `speed` trips per second. */
export function markerPosition(seconds: number, speed: number): number {
  const phase = (seconds * speed) % 1;
  return 1 - Math.abs(2 * phase - 1);
}

export const isHit = (gate: RushGate, position: number) => Math.abs(position - gate.center) <= gate.half;

export interface RushOutcome {
  /** Gates cleared. */
  score: number;
  /** Whether the run ended on a miss (false when every gate was cleared). */
  missed: boolean;
}

/**
 * Check a run. `stops[i]` is where the marker was when the player stopped it at gate i. A legal run is a row of hits and then a
 * single miss (or every gate hit). Returns null for anything else.
 */
export function replayRush(seed: number, widthBonus: number, stops: readonly number[]): RushOutcome | null {
  if (!Array.isArray(stops) || stops.length === 0 || stops.length > MINIGAMES.rush.maxGates) return null;
  let score = 0;
  for (let i = 0; i < stops.length; i++) {
    const position = stops[i];
    if (typeof position !== "number" || !Number.isFinite(position) || position < 0 || position > 1) return null;
    if (isHit(rushGate(seed, i, widthBonus), position)) {
      score++;
    } else {
      // A miss must be the last stop.
      return i === stops.length - 1 ? { score, missed: true } : null;
    }
  }
  return stops.length === MINIGAMES.rush.maxGates ? { score, missed: false } : null;
}

/** The XP a finished run is worth, before the daily limit. */
export function rushXp(score: number): number {
  const c = MINIGAMES.rush;
  return Math.max(0, Math.min(c.maxXp, Math.floor(score) * c.xpPerGate));
}
