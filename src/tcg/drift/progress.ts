/**
 * Drift Run progress and rewards, shared by the server (which owns it) and the browser (which shows it).
 *
 *  - A car's progress: its car XP (from its own runs), its cosmetic build and its performance parts.
 *  - What a run pays: Drift XP (balanced against the other quick games, with no daily cap), D-Credits and car XP.
 *  - Recorded inputs packed small enough to send with the finished run.
 */
import { COSMETIC_SLOTS, carLevel, isValidValue, unlocksAtLevel, type CarBuild } from "./cosmetics";
import type { CarInput } from "./physics";
import type { RunTotals } from "./sim";
import { MAX_PART_LEVEL, NO_PARTS, type PartId, type PartLevels } from "./upgrades";

export interface CarProgress {
  xp: number;
  build: Partial<CarBuild>;
  parts: PartLevels;
}

export const EMPTY_PROGRESS: CarProgress = { xp: 0, build: {}, parts: { ...NO_PARTS } };

export interface DriftPlayer {
  dCredits: number;
  earned: number;
  runs: number;
  best: number;
}

const PART_IDS: PartId[] = ["engine", "tyres", "angleKit", "gyro"];
const int = (v: unknown, lo: number, hi: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.floor(n))) : lo;
};

/** A car's progress from storage, checked. Anything unusable falls back to nothing. */
export function cleanProgress(raw: unknown): CarProgress {
  let r: Record<string, unknown> | null = null;
  try {
    r = (typeof raw === "string" ? JSON.parse(raw) : raw) as Record<string, unknown> | null;
  } catch {
    r = null;
  }
  if (!r || typeof r !== "object") return { ...EMPTY_PROGRESS, parts: { ...NO_PARTS } };
  const rawBuild = (r.build && typeof r.build === "object" ? r.build : {}) as Record<string, unknown>;
  const build: Partial<CarBuild> = {};
  for (const slot of COSMETIC_SLOTS) {
    const v = rawBuild[slot.id];
    if (isValidValue(slot.id, v)) build[slot.id] = v;
  }
  const rawParts = (r.parts && typeof r.parts === "object" ? r.parts : {}) as Record<string, unknown>;
  const parts = { ...NO_PARTS };
  for (const p of PART_IDS) parts[p] = int(rawParts[p], 0, MAX_PART_LEVEL);
  return { xp: int(r.xp, 0, 1_000_000_000), build, parts };
}

export function cleanPlayer(raw: unknown): DriftPlayer {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { dCredits: int(r.dCredits, 0, 1e12), earned: int(r.earned, 0, 1e12), runs: int(r.runs, 0, 1e12), best: int(r.best, 0, 1e12) };
}

// ── What a run pays ─────────────────────────────────────────────────────────

/**
 * Drift XP for a run. A full run is about a minute (Pit Lane Rush pays up to 10 for a good run, Stat Duel 6 to 9 for a win), so
 * a solid run pays 6 to 8 and a great one the top 12. There is no daily cap; every run uses a repair unit on the car instead.
 */
export const DRIFT_XP = { base: 2, perPoints: 1500, max: 12 } as const;
export function driftXp(totals: Pick<RunTotals, "score">): number {
  if (totals.score <= 0) return 0;
  return Math.min(DRIFT_XP.max, DRIFT_XP.base + Math.floor(totals.score / DRIFT_XP.perPoints));
}

/** What a car levelled up to and the garage options that opened, for the results screen. */
export function levelUpFrom(xpBefore: number, gained: number): { from: number; to: number; unlocks: string[] } | null {
  const from = carLevel(xpBefore);
  const to = carLevel(xpBefore + gained);
  if (to <= from) return null;
  const unlocks: string[] = [];
  for (let l = from + 1; l <= to; l++) for (const u of unlocksAtLevel(l)) unlocks.push(`${u.option.name} (${u.slot.name.toLowerCase()})`);
  return { from, to, unlocks };
}

// ── Recorded inputs, packed ─────────────────────────────────────────────────

/** The most physics steps a run can have (four minutes at 120 a second); runs end long before. */
export const MAX_RUN_STEPS = 120 * 240;

/** One input as a number: steer in 1/64ths, throttle and brake in 1/16ths (the same rounding the run already uses). */
const code = (i: CarInput) => (Math.round(i.steer * 64) + 64) * 289 + Math.round(i.throttle * 16) * 17 + Math.round(i.brake * 16);
const uncode = (c: number): CarInput => ({ steer: (Math.floor(c / 289) - 64) / 64, throttle: Math.floor((c % 289) / 17) / 16, brake: (c % 17) / 16 });

/** Inputs as runs of the same value ("code*count", base 36), so a minute of driving is a few kilobytes. */
export function packInputs(inputs: CarInput[]): string {
  const out: string[] = [];
  let last = -1;
  let count = 0;
  for (const i of inputs) {
    const c = code(i);
    if (c === last) {
      count++;
      continue;
    }
    if (count > 0) out.push(count > 1 ? `${last.toString(36)}*${count.toString(36)}` : last.toString(36));
    last = c;
    count = 1;
  }
  if (count > 0) out.push(count > 1 ? `${last.toString(36)}*${count.toString(36)}` : last.toString(36));
  return out.join(",");
}

/** Packed inputs back to a list, or null if they are not valid. */
export function unpackInputs(packed: unknown): CarInput[] | null {
  if (typeof packed !== "string" || packed.length > 400_000) return null;
  if (packed === "") return [];
  const out: CarInput[] = [];
  for (const part of packed.split(",")) {
    const m = /^([0-9a-z]{1,4})(?:\*([0-9a-z]{1,5}))?$/.exec(part);
    if (!m) return null;
    const c = parseInt(m[1], 36);
    const n = m[2] ? parseInt(m[2], 36) : 1;
    if (!(c >= 0 && c < 129 * 289) || !(n >= 1) || out.length + n > MAX_RUN_STEPS) return null;
    const input = uncode(c);
    for (let k = 0; k < n; k++) out.push(input);
  }
  return out;
}

/** Repair units a run uses on the car that races (the same as Pit Lane Rush). */
export const DRIFT_WEAR_PER_RUN = 1;
