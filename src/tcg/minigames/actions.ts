"use server";

import { randomInt, randomUUID } from "crypto";
import { auth } from "@/lib/auth";
import { redis } from "@/lib/redis";
import { cardKind, type MemberCard } from "@/lib/card-roll";
import { memberCardKey, parseStoredCard } from "@/lib/member-card-store";
import { isCarBroken, rollCarInitialDurability, rollMechanicalFault } from "@/lib/mechanical-faults";
import { publicCard } from "@/tcg/trade-store";
import { getNormalizedCardStats } from "@/tcg/progression";
import { addGameXp } from "@/tcg/game-xp-store";
import type { ActionResult } from "@/types";
import { MINIGAMES } from "./config";
import { duelXp, generateDuelRounds, replayDuel, type DuelOutcome, type DuelRound, type DuelStats } from "./duel";
import { seededRng } from "./rng";
import { ownsAnyCar, sampleCars } from "./cars";
import { carWidthBonus, replayRush, rushXp } from "./rush";
import { createScoreBoard, loadRushBoard, recordRushScore, type RushBoardData } from "./rush-board";

/**
 * The quick games (Stat Duel and Pit Lane Rush), server side.
 *
 * The server deals the run (the hand, the rivals, the gates) from a seed it keeps, the browser plays it, and the server plays the
 * same picks or stops back to get the real result, so the result can't just be claimed. A run can be finished once. XP is
 * small, only the first few runs of each game each day pay, and it does not count towards the Battle Pass.
 *
 * The user is always the signed-in member, never an id sent from the browser.
 */

type Game = "duel" | "rush";

/** Stat Duel's board ranks the best run of won games in a row. */
const duelBoard = createScoreBoard("duel");
/** The quick games that have a leaderboard, for the Leaderboards page. */
export type BoardGame = "rush" | "drift" | "duel";
const BOARD_GAMES: BoardGame[] = ["rush", "drift", "duel"];

const runKey = (userId: string, game: Game) => `tcg:minigame:run:${userId}:${game}`;
const cooldownKey = (userId: string, game: Game) => `tcg:minigame:cd:${userId}:${game}`;
const dailyKey = (userId: string, game: Game, date: string) => `tcg:minigame:daily:${userId}:${game}:${date}`;
const statsKey = (userId: string) => `tcg:minigame:stats:${userId}`;

const todayUtc = () => new Date().toISOString().slice(0, 10);

interface StoredRun {
  runId: string;
  seed: number;
  startedAt: number;
  /** Duel: the hand's stats, in the order dealt. */
  hand?: DuelStats[];
  /** Rush: how much the car widens the green zone. */
  widthBonus?: number;
}

async function userId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}

async function safely<T>(fn: (id: string) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const id = await userId();
    if (!id) return { success: false, error: "Please sign in to play." };
    return await fn(id);
  } catch (error) {
    console.error("[minigames]", error);
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

const num = (v: unknown) => Number(v) || 0;

async function rewardsUsedToday(id: string, game: Game): Promise<number> {
  return num(await redis.get(dailyKey(id, game, todayUtc())));
}

/** Count a rewarded run for today. Returns whether this run still earns XP. */
async function claimDailyReward(id: string, game: Game): Promise<boolean> {
  const key = dailyKey(id, game, todayUtc());
  const used = Number(await redis.incr(key)) || 1;
  if (used === 1) await redis.expire(key, 172800);
  return used <= MINIGAMES.dailyRewardedRuns;
}

async function startCooldownOk(id: string, game: Game): Promise<boolean> {
  return (await redis.set(cooldownKey(id, game), "1", { nx: true, ex: MINIGAMES.minSecondsBetweenRuns })) === "OK";
}

/** Take the stored run for finishing. It is read and deleted in one step, so a run can only be finished once. */
async function takeRun(id: string, game: Game, runId: unknown): Promise<StoredRun | null> {
  const raw = await redis.getdel(runKey(id, game));
  const run = (typeof raw === "string" ? safeParse(raw) : raw) as StoredRun | null;
  if (!run || typeof runId !== "string" || run.runId !== runId) return null;
  return run;
}

function safeParse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function saveRun(id: string, game: Game, run: StoredRun) {
  await redis.set(runKey(id, game), JSON.stringify(run), { ex: MINIGAMES.runTtlSeconds });
}

const statsOf = (card: MemberCard): DuelStats => {
  const s = getNormalizedCardStats(card);
  return { drift: s.drift, accel: s.accel, grip: s.grip, steer: s.steer };
};

// ── Shared: the member's numbers ────────────────────────────────────────────

export interface MiniGameSummary {
  /** Rewarded runs left today, for each game. */
  duelRunsLeft: number;
  rushRunsLeft: number;
  duel: { runs: number; wins: number; streak: number; bestStreak: number };
  rush: { runs: number; best: number };
  /** The most a run pays. */
  duelMaxXp: number;
  rushMaxXp: number;
}

/** The member's quick game numbers: best scores and how many rewarded runs are left today. */
async function summaryFor(id: string): Promise<MiniGameSummary> {
  const [h, duelUsed, rushUsed] = await Promise.all([
    redis.hgetall(statsKey(id)),
    rewardsUsedToday(id, "duel"),
    rewardsUsedToday(id, "rush"),
  ]);
  const s = (h ?? {}) as Record<string, unknown>;
  return {
    duelRunsLeft: Math.max(0, MINIGAMES.dailyRewardedRuns - duelUsed),
    rushRunsLeft: Math.max(0, MINIGAMES.dailyRewardedRuns - rushUsed),
    duel: { runs: num(s.duelRuns), wins: num(s.duelWins), streak: num(s.duelStreak), bestStreak: num(s.duelBestStreak) },
    rush: { runs: num(s.rushRuns), best: num(s.rushBest) },
    duelMaxXp: MINIGAMES.duel.winXp + MINIGAMES.duel.flawlessBonusXp,
    rushMaxXp: MINIGAMES.rush.maxXp,
  };
}

export async function loadMiniGamesAction(): Promise<ActionResult<MiniGameSummary>> {
  return safely(async (id) => ({ success: true, data: await summaryFor(id) }));
}

/** Everything Pit Lane Rush's lobby shows, in one request: the member's numbers and the leaderboard. */
export async function loadRushLobbyAction(): Promise<ActionResult<{ summary: MiniGameSummary; board: RushBoardData }>> {
  return safely(async (id) => {
    const [summary, board] = await Promise.all([summaryFor(id), loadRushBoard(id)]);
    return { success: true, data: { summary, board } };
  });
}

// ── Stat Duel ───────────────────────────────────────────────────────────────

export interface DuelRun {
  runId: string;
  /** The cards dealt, with their stats on the 1 to 25 scale. */
  hand: Array<{ card: MemberCard; stats: DuelStats }>;
  rounds: DuelRound[];
}

export async function startDuelAction(): Promise<ActionResult<DuelRun>> {
  return safely(async (id) => {
    if (!(await startCooldownOk(id, "duel"))) return { success: false, error: "Hang on a second, then go again." };

    const seed = randomInt(1, 2_000_000_000);
    // Five cars at random, found without reading the whole collection.
    const dealt = await sampleCars(id, MINIGAMES.duel.handSize, seededRng(seed ^ 0x2f6a1c));
    if (dealt.length < MINIGAMES.duel.minCars) {
      return { success: false, error: `You need at least ${MINIGAMES.duel.minCars} car cards to play Stat Duel.` };
    }
    const hand = dealt.map((card) => ({ card, stats: statsOf(card) }));
    const rounds = generateDuelRounds(seed, hand.length);

    const run: StoredRun = { runId: randomUUID(), seed, startedAt: Date.now(), hand: hand.map((h) => h.stats) };
    await saveRun(id, "duel", run);
    return { success: true, data: { runId: run.runId, hand, rounds } };
  });
}

export interface DuelResult {
  outcome: DuelOutcome;
  /** XP paid for this run (0 once today's rewarded runs are used up). */
  xp: number;
  rewarded: boolean;
  /** The member's Drift XP total after the run. */
  gameXp: number | null;
  summary: MiniGameSummary | null;
}

export async function finishDuelAction(input: { runId: string; picks: number[] }): Promise<ActionResult<DuelResult>> {
  return safely(async (id) => {
    const run = await takeRun(id, "duel", input?.runId);
    if (!run || !run.hand) return { success: false, error: "That game has expired. Start a new one." };

    const rounds = generateDuelRounds(run.seed, run.hand.length);
    const outcome = replayDuel(run.hand, rounds, input.picks);
    if (!outcome) return { success: false, error: "That game could not be checked." };
    if (Date.now() - run.startedAt < rounds.length * MINIGAMES.duel.minMsPerRound) {
      return { success: false, error: "That game was too quick to count." };
    }

    const rewarded = await claimDailyReward(id, "duel");
    const xp = rewarded ? duelXp(outcome) : 0;
    let gameXp: number | null = null;
    if (xp > 0) gameXp = await addGameXp(id, xp, { battlePass: false }).catch(() => null);

    // Best streak of won runs.
    const previous = (((await redis.hgetall(statsKey(id))) ?? {}) as Record<string, unknown>);
    const streak = outcome.won ? num(previous.duelStreak) + 1 : 0;
    await Promise.all([
      redis.hset(statsKey(id), {
        duelRuns: num(previous.duelRuns) + 1,
        duelWins: num(previous.duelWins) + (outcome.won ? 1 : 0),
        duelStreak: streak,
        duelBestStreak: Math.max(num(previous.duelBestStreak), streak),
      }),
      // The board keeps each driver's longest streak (today, and ever).
      streak > 0 ? duelBoard.record(id, streak) : null,
    ]);

    const summary = await summaryFor(id).catch(() => null);
    return { success: true, data: { outcome, xp, rewarded, gameXp, summary } };
  });
}

// ── Pit Lane Rush ───────────────────────────────────────────────────────────

export interface RushRun {
  runId: string;
  seed: number;
  /** How much the chosen car widens the green zone (a Mythic 0.12, any other car 0 to 0.1). */
  widthBonus: number;
  /** The car after this run took its repair unit, so the browser can show it. Null when the member raced without a car. */
  car: MemberCard | null;
  /** Set when this run used the car's last repair unit and it broke down. */
  breakdown: { carName: string; faultName: string; faultIcon: string; battlesNeeded: number } | null;
}

export async function startRushAction(input?: { carId?: string | null }): Promise<ActionResult<RushRun>> {
  return safely(async (id) => {
    const carId = typeof input?.carId === "string" ? input.carId : "";

    // The spacing check and the car are read together (one round trip, not two).
    const [cooldownOk, rawCar] = await Promise.all([startCooldownOk(id, "rush"), carId ? redis.get(memberCardKey(carId)) : Promise.resolve(null)]);
    if (!cooldownOk) return { success: false, error: "Hang on a second, then go again." };

    // A member with cars races one of them. (With none, they race without, and nothing wears.)
    if (!carId && (await ownsAnyCar(id))) return { success: false, error: "Pick a car to race." };

    let widthBonus = 0;
    let car: MemberCard | null = null;
    let breakdown: RushRun["breakdown"] = null;
    let wornCard: ReturnType<typeof parseStoredCard> = null;

    if (carId) {
      const stored = parseStoredCard(rawCar);
      if (!stored || stored.userId !== id || stored.archived || stored.kept === false || cardKind(publicCard(stored)) !== "car") {
        return { success: false, error: "That car isn't in your collection." };
      }
      if (isCarBroken(stored)) {
        return { success: false, error: `${stored.name} has broken down. Repair it with a repair consumable to race it again.` };
      }
      const publicBefore = publicCard(stored);
      widthBonus = carWidthBonus(statsOf(publicBefore), publicBefore.tier);

      // Every attempt uses up repair units (durability) on the car, the same as a Tandem Clash battle does. The last one breaks it.
      const left = typeof stored.battlesRemaining === "number" ? stored.battlesRemaining : (stored.maxBattles ?? rollCarInitialDurability());
      if (left > MINIGAMES.rush.wearPerRun) {
        stored.battlesRemaining = left - MINIGAMES.rush.wearPerRun;
      } else {
        stored.battlesRemaining = 0;
        const fault = rollMechanicalFault();
        stored.fault = fault;
        breakdown = { carName: stored.name, faultName: fault.name, faultIcon: fault.icon, battlesNeeded: fault.battlesNeeded };
      }
      wornCard = stored;
      car = publicCard(stored);
    }

    const run: StoredRun = { runId: randomUUID(), seed: randomInt(1, 2_000_000_000), startedAt: Date.now(), widthBonus };
    // The worn card and the run are saved together.
    await Promise.all([wornCard ? redis.set(memberCardKey(wornCard.id), JSON.stringify(wornCard)) : null, saveRun(id, "rush", run)]);
    return { success: true, data: { runId: run.runId, seed: run.seed, widthBonus, car, breakdown } };
  });
}

export interface RushResult {
  score: number;
  best: number;
  newBest: boolean;
  xp: number;
  rewarded: boolean;
  gameXp: number | null;
  summary: MiniGameSummary | null;
  /** The boards after this run, with this run on them if it was a best. */
  board: RushBoardData | null;
}

export async function finishRushAction(input: { runId: string; stops: number[] }): Promise<ActionResult<RushResult>> {
  return safely(async (id) => {
    const run = await takeRun(id, "rush", input?.runId);
    if (!run) return { success: false, error: "That run has expired. Start a new one." };

    const outcome = replayRush(run.seed, run.widthBonus ?? 0, input.stops);
    if (!outcome) return { success: false, error: "That run could not be checked." };
    // The server's own clock: a run can't have more gates than the time allows (with some slack for the connection).
    const elapsed = Date.now() - run.startedAt;
    if (elapsed < outcome.score * MINIGAMES.rush.minMsPerGate - 1500) {
      return { success: false, error: "That run was too quick to count." };
    }

    // Saved in three steps, each one a single round trip: what is independent is done together.
    // 1. The member's numbers, and whether this run is still one of today's rewarded ones.
    const [statsRaw, rewarded] = await Promise.all([
      redis.hgetall(statsKey(id)),
      outcome.score > 0 ? claimDailyReward(id, "rush") : Promise.resolve(false),
    ]);
    const stats = (statsRaw ?? {}) as Record<string, unknown>;
    const previousBest = num(stats.rushBest);
    const best = Math.max(previousBest, outcome.score);
    const xp = rewarded ? rushXp(outcome.score) : 0;

    // 2. Everything that is written: the numbers, the XP, and the boards (this run goes on if it is a best for today or ever).
    const [, gameXp] = await Promise.all([
      redis.hset(statsKey(id), { rushRuns: num(stats.rushRuns) + 1, rushBest: best }),
      xp > 0 ? addGameXp(id, xp, { battlePass: false }).catch(() => null) : Promise.resolve(null),
      recordRushScore(id, outcome.score),
    ]);

    // 3. What the end screen shows, read back together.
    const [board, summary] = await Promise.all([loadRushBoard(id).catch(() => null), summaryFor(id).catch(() => null)]);
    return {
      success: true,
      data: { score: outcome.score, best, newBest: outcome.score > previousBest, xp, rewarded, gameXp, summary, board },
    };
  });
}

// ── Leaderboards page ───────────────────────────────────────────────────────

/** One quick game's board (today and all time, the top 25) and where the member stands, for the Leaderboards page. */
export async function loadGameBoardAction(game: BoardGame): Promise<ActionResult<RushBoardData>> {
  return safely(async (id) => {
    if (!BOARD_GAMES.includes(game)) return { success: false, error: "That board doesn't exist." };
    return { success: true, data: await createScoreBoard(game).load(id, 25) };
  });
}
