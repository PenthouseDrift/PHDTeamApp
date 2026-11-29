import { redis } from "@/lib/redis";
import { estimatedXpForPastGames } from "./game-xp";
import { addBattlePassXp } from "./battle-pass/store";
import { lbSetCups, lbSetWins, lbSetXp } from "./leaderboard";

/**
 * Where a driver's Drift XP total is kept: a field on their Clash stats hash, next to their wins and losses. Server only.
 * (The rules for how much XP a game is worth are in game-xp.ts.)
 */
export const clashStatsKey = (userId: string) => `tcg:clash:stats:${userId}`;

/** Add XP to a driver's total and return the new total. The add is atomic, so two games finishing together both count. */
export async function addGameXp(userId: string, amount: number, options: { battlePass?: boolean } = {}): Promise<number> {
  const add = Math.max(0, Math.round(amount) || 0);
  if (add === 0) return Math.max(0, Number(await redis.hget(clashStatsKey(userId), "gameXp")) || 0);
  const total = Number(await redis.hincrby(clashStatsKey(userId), "gameXp", add)) || add;
  // XP earned now also counts towards this month's Battle Pass. (The one-time catch-up below is old XP, so it doesn't.)
  if (options.battlePass !== false) await addBattlePassXp(userId, add);
  // The Hall of Fame ranks on Drift XP, so keep its sorted list in step (one cheap write).
  await lbSetXp(userId, total);
  return total;
}

/**
 * One-time catch-up for a driver who played before Drift XP existed: gives them XP for the games on record (see
 * estimatedXpForPastGames). The marker is set first and only one caller can set it, so it happens once however many
 * requests, pages or scripts arrive together. XP already earned counts towards the amount instead of adding to it, so nobody
 * ends up with less. Pass the driver's current wins, losses and XP; returns their XP afterwards.
 */
export async function ensureGameXpBackfilled(
  userId: string,
  current: { wins: number; losses: number; gameXp: number; alreadyDone?: boolean }
): Promise<number> {
  if (current.alreadyDone) return current.gameXp;
  const first = await redis.hsetnx(clashStatsKey(userId), "gameXpBackfilled", Date.now());
  if (!first) return Math.max(0, Number(await redis.hget(clashStatsKey(userId), "gameXp")) || 0);
  const missing = Math.max(0, estimatedXpForPastGames(current.wins, current.losses) - current.gameXp);
  return missing > 0 ? addGameXp(userId, missing, { battlePass: false }) : current.gameXp;
}

/**
 * Count one finished game in a driver's wins or losses, for games that are not played through Tandem Clash itself (the Drift
 * Campaign's rounds). Every game counts towards the same wins and losses, so the Hall of Fame's wins are in step with the Drift
 * XP the games paid. It leaves the Tandem Clash win streak and the daily win reward alone, because those belong to Tandem
 * Clash. The add is atomic. Returns the new win total.
 */
export async function addGameResult(userId: string, won: boolean): Promise<number> {
  const key = clashStatsKey(userId);
  if (won) {
    const wins = Number(await redis.hincrby(key, "wins", 1)) || 1;
    await lbSetWins(userId, wins);
    return wins;
  }
  await redis.hincrby(key, "losses", 1);
  return Math.max(0, Number(await redis.hget(key, "wins")) || 0);
}

/**
 * Count one more tournament (Drift Campaign cup) won by a driver, for the Hall of Fame. Kept next to the wins and Drift XP.
 * The add is atomic. The caller makes sure it is only called once per cup. Returns the new total.
 */
export async function addCupWon(userId: string): Promise<number> {
  const cups = Number(await redis.hincrby(clashStatsKey(userId), "cupsWon", 1)) || 1;
  await lbSetCups(userId, cups);
  return cups;
}
