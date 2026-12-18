import { redis } from "@/lib/redis";

/**
 * The quick game boards, server only (Pit Lane Rush, and Drift Run through `createScoreBoard`). Each game has two sorted sets of
 * drivers by their best run: one for today (UTC) and one for all time.
 *
 *   tcg:<game>:lb:all          best run ever, per driver
 *   tcg:<game>:lb:day:<date>   best run that day, per driver (kept for a few days, then expires)
 *
 * A score is stored as the run's number (gates, or points) plus a small fraction that is bigger the earlier it was set, so when
 * two drivers reach the same number the one who got there first ranks higher. Only a better run replaces a driver's score.
 *
 * (The row field is called `gates` for Pit Lane Rush; on other boards it holds that game's score.)
 */

const DAY_KEY_TTL_SECONDS = 3 * 24 * 60 * 60;

const allKey = (game: string) => `tcg:${game}:lb:all`;
const dayKey = (game: string, date: string) => `tcg:${game}:lb:day:${date}`;

export const todayUtc = () => new Date().toISOString().slice(0, 10);

/** Gates plus a fraction in (0, 1) that falls as time goes on, so an earlier run beats a later one on the same gates. */
const encode = (gates: number, at: number) => gates + (1 - at / 4e12);
const decode = (score: number) => Math.floor(score);

export interface RushBoardRow {
  rank: number;
  name: string;
  gates: number;
  /** True for the member looking at the board. (Ids are never sent to the browser.) */
  isMe: boolean;
}

export interface RushBoardData {
  today: RushBoardRow[];
  allTime: RushBoardRow[];
  /** The member's own place and best, whether or not they are in the top rows. */
  me: { todayRank: number | null; todayBest: number; allTimeRank: number | null; allTimeBest: number };
}

const toNum = (v: unknown) => Number(v) || 0;

/** The top of one board as [id, gates] pairs, best first. */
async function topOf(key: string, limit: number): Promise<Array<[string, number]>> {
  const flat = ((await redis.zrange(key, 0, limit - 1, { rev: true, withScores: true })) ?? []) as unknown[];
  const out: Array<[string, number]> = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([String(flat[i]), decode(toNum(flat[i + 1]))]);
  return out;
}

/** The driver names for some ids (a nickname, else their name), in one round trip. */
async function namesFor(ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const p = redis.pipeline();
  for (const id of ids) p.hmget(`member:${id}`, "nickname", "name");
  const rows = (await p.exec()) as Array<Record<string, unknown> | null>;
  ids.forEach((id, i) => {
    const row = rows[i];
    const nickname = typeof row?.nickname === "string" ? row.nickname.trim() : "";
    const full = typeof row?.name === "string" ? row.name.trim() : "";
    names.set(id, nickname || full || "PHD Driver");
  });
  return names;
}

/** Both boards (the top `limit` of each) and where the member stands. */
async function loadRushBoardFor(game: string, userId: string, limit: number): Promise<RushBoardData> {
  const ALL_KEY = allKey(game);
  const key = dayKey(game, todayUtc());
  const [todayTop, allTop, todayRank, allRank, todayScore, allScore] = await Promise.all([
    topOf(key, limit),
    topOf(ALL_KEY, limit),
    redis.zrevrank(key, userId),
    redis.zrevrank(ALL_KEY, userId),
    redis.zscore(key, userId),
    redis.zscore(ALL_KEY, userId),
  ]);
  const names = await namesFor([...new Set([...todayTop, ...allTop].map(([id]) => id))]);
  const rows = (top: Array<[string, number]>): RushBoardRow[] =>
    top.map(([id, gates], i) => ({ rank: i + 1, name: names.get(id) ?? "PHD Driver", gates, isMe: id === userId }));
  return {
    today: rows(todayTop),
    allTime: rows(allTop),
    me: {
      todayRank: todayRank === null || todayRank === undefined ? null : Number(todayRank) + 1,
      todayBest: todayScore === null || todayScore === undefined ? 0 : decode(toNum(todayScore)),
      allTimeRank: allRank === null || allRank === undefined ? null : Number(allRank) + 1,
      allTimeBest: allScore === null || allScore === undefined ? 0 : decode(toNum(allScore)),
    },
  };
}

/** How long the top score is kept in memory before it is read again. Everyone sees the same one, so a busy server reads it rarely. */
const TOP_TODAY_TTL_MS = 20_000;
const topTodayCache = new Map<string, { day: string; at: number; value: { name: string; gates: number } | null }>();

/**
 * The best run so far today, by anyone, for the game's Home page. Null until someone has played. It is the same for everyone, so
 * it is kept in memory for a few seconds instead of being read for every visit (a new best shows within `TOP_TODAY_TTL_MS`).
 */
async function loadTopTodayFor(game: string): Promise<{ name: string; gates: number } | null> {
  const day = todayUtc();
  const cached = topTodayCache.get(game);
  if (cached && cached.day === day && Date.now() - cached.at < TOP_TODAY_TTL_MS) return cached.value;
  const [top] = await topOf(dayKey(game, day), 1);
  let value: { name: string; gates: number } | null = null;
  if (top) {
    const names = await namesFor([top[0]]);
    value = { name: names.get(top[0]) ?? "PHD Driver", gates: top[1] };
  }
  topTodayCache.set(game, { day, at: Date.now(), value });
  return value;
}

/** Save a finished run if it is the driver's best for today and for all time. Never throws: a board problem must not lose a run. */
async function recordScoreFor(game: string, userId: string, value: number): Promise<void> {
  if (!Number.isFinite(value) || value <= 0) return;
  try {
    const score = encode(Math.floor(value), Date.now());
    const key = dayKey(game, todayUtc());
    await Promise.all([
      redis.zadd(allKey(game), { gt: true }, { score, member: userId }),
      redis.zadd(key, { gt: true }, { score, member: userId }),
    ]);
    await redis.expire(key, DAY_KEY_TTL_SECONDS);
    // A new best was just recorded on this server, so the next read of the top score should see it.
    topTodayCache.delete(game);
  } catch (error) {
    console.error(`[${game}-board] could not record a score:`, error);
  }
}

/** One game's boards. */
export function createScoreBoard(game: string) {
  return {
    record: (userId: string, value: number) => recordScoreFor(game, userId, value),
    load: (userId: string, limit = 10) => loadRushBoardFor(game, userId, limit),
    topToday: () => loadTopTodayFor(game),
  };
}

const rush = createScoreBoard("rush");
export const recordRushScore = rush.record;
export const loadRushBoard = rush.load;
/** The best run so far today, by anyone, for the game's Home page. Null until someone has played. */
export const loadRushTopToday = rush.topToday;
