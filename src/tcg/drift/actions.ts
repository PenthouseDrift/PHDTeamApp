"use server";

/**
 * Drift Run, server side. Everything that is worth something lives here, never in the browser:
 *  - D-Credits, each car's level (car XP), its cosmetic build and its performance parts (keys.ts)
 *  - the run itself: the server picks the track and works out the car from the card and its parts, the browser plays it and
 *    sends back its recorded inputs, and the server replays them with the same physics to get the real score. The browser's
 *    own score is never trusted.
 *  - the repair unit each run uses on the car (the same as Pit Lane Rush), the Drift XP, and the leaderboard.
 *
 * The member is always the signed-in one, never an id sent from the browser.
 */

import { randomInt, randomUUID } from "crypto";
import { auth } from "@/lib/auth";
import { redis } from "@/lib/redis";
import { cardKind, type MemberCard } from "@/lib/card-roll";
import { memberCardKey, parseStoredCard } from "@/lib/member-card-store";
import { isCarBroken, rollCarInitialDurability, rollMechanicalFault } from "@/lib/mechanical-faults";
import { publicCard } from "@/tcg/trade-store";
import { getNormalizedCardStats } from "@/tcg/progression";
import { addGameXp } from "@/tcg/game-xp-store";
import { loadCar, ownsAnyCar } from "@/tcg/minigames/cars";
import { createScoreBoard, type RushBoardData } from "@/tcg/minigames/rush-board";
import type { ActionResult } from "@/types";
import { carLevel, carXpFor, cleanBuild, type CarBuild } from "./cosmetics";
import { driftCarsKey, driftPlayerKey, driftRunKey } from "./keys";
import {
  DRIFT_WEAR_PER_RUN,
  cleanPlayer,
  cleanProgress,
  driftXp,
  levelUpFrom,
  unpackInputs,
  type CarProgress,
  type DriftPlayer,
} from "./progress";
import { DriftSim, dCreditsFor, type RunTotals } from "./sim";
import { generateTrack } from "./track-gen";
import { MAX_PART_LEVEL, carSetup, nextPartCost, type CarSetup, type DriftStats, type PartId } from "./upgrades";

/** The car a member with no car cards drives. It has no repair units, so nothing wears. */
const HOUSE_CAR_ID = "house-car";
const HOUSE_STATS: DriftStats = { drift: 10, accel: 10, grip: 10, steer: 10 };
const RUN_TTL_SECONDS = 15 * 60;
const PART_IDS: PartId[] = ["engine", "tyres", "angleKit", "gyro"];

const board = createScoreBoard("drift");

interface StoredRun {
  runId: string;
  seed: number;
  carId: string;
  setup: CarSetup;
  startedAt: number;
}

async function safely<T>(fn: (id: string) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const session = await auth();
    const id = session?.user?.id;
    if (!id) return { success: false, error: "Please sign in to play." };
    return await fn(id);
  } catch (error) {
    console.error("[drift-run]", error);
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

const validCarId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 80;

async function readPlayer(id: string): Promise<DriftPlayer> {
  return cleanPlayer(await redis.hgetall(driftPlayerKey(id)));
}

async function readCar(id: string, carId: string): Promise<CarProgress> {
  return cleanProgress(await redis.hget(driftCarsKey(id), carId));
}

/** Whether the member may race or build this car: one of their own car cards, or the house car if they have none. */
async function mayUseCar(id: string, carId: string): Promise<boolean> {
  if (carId === HOUSE_CAR_ID) return !(await ownsAnyCar(id));
  return (await loadCar(id, carId)) !== null;
}

/**
 * A car's progress, after checking the member may use it. A car that already has progress saved is theirs: progress is only
 * written after this check (or by a run, which checks the card), and it is cleared whenever a card changes hands. So the card
 * itself is only read for a car that hasn't been raced or built yet.
 */
async function ownedCarProgress(id: string, carId: string): Promise<CarProgress | null> {
  const raw = await redis.hget(driftCarsKey(id), carId);
  if (raw !== null && raw !== undefined) return cleanProgress(raw);
  return (await mayUseCar(id, carId)) ? cleanProgress(null) : null;
}

// ── The lobby ───────────────────────────────────────────────────────────────

export interface DriftLobby {
  player: DriftPlayer;
  /** Progress for each car the member has raced or built (cars not listed are fresh). */
  cars: Record<string, CarProgress>;
  board: RushBoardData;
}

export async function loadDriftLobbyAction(): Promise<ActionResult<DriftLobby>> {
  return safely(async (id) => {
    const [player, rawCars, boardData] = await Promise.all([readPlayer(id), redis.hgetall(driftCarsKey(id)), board.load(id)]);
    const cars: Record<string, CarProgress> = {};
    for (const [carId, raw] of Object.entries((rawCars ?? {}) as Record<string, unknown>)) cars[carId] = cleanProgress(raw);
    return { success: true, data: { player, cars, board: boardData } };
  });
}

// ── The garage ──────────────────────────────────────────────────────────────

/** Save a car's cosmetic build. Anything the car hasn't unlocked yet is dropped; what was kept is sent back. */
export async function saveDriftBuildAction(input: { carId: string; build: Partial<CarBuild> }): Promise<ActionResult<Partial<CarBuild>>> {
  return safely(async (id) => {
    const carId = input?.carId;
    const progress = validCarId(carId) ? await ownedCarProgress(id, carId) : null;
    if (!progress) return { success: false, error: "That car isn't in your collection." };
    const clean = cleanBuild(input.build, carLevel(progress.xp), []);
    // Only the choices this car is allowed are kept.
    const build: Partial<CarBuild> = {};
    for (const [slot, value] of Object.entries(clean) as Array<[keyof CarBuild, string]>) {
      if (input.build && input.build[slot] === value) build[slot] = value;
    }
    await redis.hset(driftCarsKey(id), { [carId]: JSON.stringify({ ...progress, build }) });
    return { success: true, data: build };
  });
}

/** Buy the next level of a performance part for a car with D-Credits. */
export async function buyDriftPartAction(input: { carId: string; part: PartId }): Promise<ActionResult<{ player: DriftPlayer; progress: CarProgress }>> {
  return safely(async (id) => {
    const carId = input?.carId;
    if (!validCarId(carId) || !PART_IDS.includes(input?.part)) return { success: false, error: "That part can't be bought." };
    // One purchase at a time per member, so two quick taps can't both spend the same D-Credits.
    const lockKey = `tcg:drift:lock:${id}`;
    if ((await redis.set(lockKey, "1", { nx: true, ex: 5 })) !== "OK") return { success: false, error: "Hang on, the last purchase is still going through." };
    try {
      const [player, progress] = await Promise.all([readPlayer(id), ownedCarProgress(id, carId)]);
      if (!progress) return { success: false, error: "That car isn't in your collection." };
      const level = progress.parts[input.part];
      const cost = nextPartCost(level);
      if (cost === null || level >= MAX_PART_LEVEL) return { success: false, error: "That part is already maxed out." };
      if (player.dCredits < cost) return { success: false, error: `You need ${cost} D-Credits for that.` };
      const next: CarProgress = { ...progress, parts: { ...progress.parts, [input.part]: level + 1 } };
      const [dCredits] = await Promise.all([
        redis.hincrby(driftPlayerKey(id), "dCredits", -cost),
        redis.hset(driftCarsKey(id), { [carId]: JSON.stringify(next) }),
      ]);
      return { success: true, data: { player: { ...player, dCredits: Number(dCredits) || 0 }, progress: next } };
    } finally {
      await redis.del(lockKey);
    }
  });
}

// ── A run ───────────────────────────────────────────────────────────────────

export interface DriftRunStart {
  runId: string;
  /** The track, from this seed (the browser builds the same track from it). */
  seed: number;
  /** The car's physics, from its card and its parts. The browser must drive with exactly these. */
  setup: CarSetup;
  /** The car after this run took its repair unit. Null for the house car. */
  car: MemberCard | null;
  breakdown: { carName: string; faultName: string; faultIcon: string; battlesNeeded: number } | null;
}

export async function startDriftRunAction(input: { carId?: string | null }): Promise<ActionResult<DriftRunStart>> {
  return safely(async (id) => {
    const carId = validCarId(input?.carId) ? input.carId : HOUSE_CAR_ID;
    let stats = HOUSE_STATS;
    let car: MemberCard | null = null;
    let breakdown: DriftRunStart["breakdown"] = null;
    let worn: ReturnType<typeof parseStoredCard> = null;

    if (carId === HOUSE_CAR_ID) {
      if (await ownsAnyCar(id)) return { success: false, error: "Pick one of your cars to race." };
    } else {
      const stored = parseStoredCard(await redis.get(memberCardKey(carId)));
      if (!stored || stored.userId !== id || stored.archived || stored.kept === false || cardKind(publicCard(stored)) !== "car") {
        return { success: false, error: "That car isn't in your collection." };
      }
      if (isCarBroken(stored)) return { success: false, error: `${stored.name} needs a repair before it can race.` };
      stats = getNormalizedCardStats(publicCard(stored));
      // Every run uses a repair unit; the last one breaks the car down.
      const left = typeof stored.battlesRemaining === "number" ? stored.battlesRemaining : (stored.maxBattles ?? rollCarInitialDurability());
      if (left > DRIFT_WEAR_PER_RUN) {
        stored.battlesRemaining = left - DRIFT_WEAR_PER_RUN;
      } else {
        stored.battlesRemaining = 0;
        const fault = rollMechanicalFault();
        stored.fault = fault;
        breakdown = { carName: stored.name, faultName: fault.name, faultIcon: fault.icon, battlesNeeded: fault.battlesNeeded };
      }
      worn = stored;
      car = publicCard(stored);
    }

    const progress = await readCar(id, carId);
    const run: StoredRun = { runId: randomUUID(), seed: randomInt(0, 4294967295), carId, setup: carSetup(stats, progress.parts), startedAt: Date.now() };
    await Promise.all([
      worn ? redis.set(memberCardKey(worn.id), JSON.stringify(worn)) : null,
      redis.set(driftRunKey(id), JSON.stringify(run), { ex: RUN_TTL_SECONDS }),
    ]);
    return { success: true, data: { runId: run.runId, seed: run.seed, setup: run.setup, car, breakdown } };
  });
}

export interface DriftRunResult {
  /** The run as the server played it back. */
  totals: RunTotals;
  earned: number;
  /** Drift XP from this run, and the member's total after it. */
  xp: number;
  gameXp: number | null;
  carXp: number;
  levelUp: { from: number; to: number; unlocks: string[] } | null;
  best: number;
  newBest: boolean;
  player: DriftPlayer;
  carId: string;
  progress: CarProgress;
  board: RushBoardData | null;
}

export async function finishDriftRunAction(input: { runId: string; inputs: string; clientScore?: number }): Promise<ActionResult<DriftRunResult>> {
  return safely(async (id) => {
    // Take the run in one step (read and delete together), so a run can only be finished once.
    const raw = await redis.getdel(driftRunKey(id));
    let run: StoredRun | null = null;
    try {
      run = (typeof raw === "string" ? JSON.parse(raw) : raw) as StoredRun | null;
    } catch {
      run = null;
    }
    if (!run || typeof input?.runId !== "string" || run.runId !== input.runId) return { success: false, error: "That run has expired. Start a new one." };

    const inputs = unpackInputs(input.inputs);
    if (!inputs) return { success: false, error: "That run could not be checked." };

    // Play it back.
    const sim = new DriftSim(generateTrack(run.seed), run.setup);
    for (const step of inputs) {
      if (sim.over) break;
      sim.step(step);
    }
    if (!sim.over) return { success: false, error: "That run didn't reach the end, so it couldn't be counted." };
    const totals = sim.totals;
    // The server's own clock: a run can't be played faster than it lasts (with slack for the connection).
    if (Date.now() - run.startedAt < totals.time * 1000 * 0.92 - 1500) return { success: false, error: "That run was too quick to count." };
    if (typeof input.clientScore === "number" && input.clientScore !== totals.score) {
      // Should never happen (the run is the same maths everywhere). Logged so a device that differs can be found.
      console.warn(`[drift-run] replay differs from the device: device ${input.clientScore}, server ${totals.score} (${id})`);
    }

    const earned = dCreditsFor(totals);
    const xp = driftXp(totals);
    const carXp = carXpFor(totals.score);
    const [player, progress] = await Promise.all([readPlayer(id), readCar(id, run.carId)]);
    const nextProgress: CarProgress = { ...progress, xp: progress.xp + carXp };
    const best = Math.max(player.best, totals.score);

    const [dCredits, gameXp] = await Promise.all([
      redis.hincrby(driftPlayerKey(id), "dCredits", earned),
      xp > 0 ? addGameXp(id, xp, { battlePass: false }).catch(() => null) : Promise.resolve(null),
      redis.hset(driftPlayerKey(id), { earned: player.earned + earned, runs: player.runs + 1, best }),
      redis.hset(driftCarsKey(id), { [run.carId]: JSON.stringify(nextProgress) }),
      board.record(id, totals.score),
    ]);
    const boardData = await board.load(id).catch(() => null);

    return {
      success: true,
      data: {
        totals,
        earned,
        xp,
        gameXp,
        carXp,
        levelUp: levelUpFrom(progress.xp, carXp),
        best,
        newBest: totals.score > player.best,
        player: { dCredits: Number(dCredits) || 0, earned: player.earned + earned, runs: player.runs + 1, best },
        carId: run.carId,
        progress: nextProgress,
        board: boardData,
      },
    };
  });
}
