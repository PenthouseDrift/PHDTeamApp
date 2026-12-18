import { redis } from "@/lib/redis";

/**
 * The quick game boards, server only (Pit Lane Rush, Drift Run and Stat Duel, through `createScoreBoard`). Each game has two
 * sorted sets of drivers by their best: one for today (UTC) and one for all time.
 *
 *   tcg:<game>:lb:all              best ever, per driver
 *   tcg:<game>:lb:day:<date>       best that day, per driver (kept for a few days, then expires)
 *   tcg:<game>:lb:top:<date>       the top rows of both, with names, kept for a few seconds (shared by every viewer)
 *
 * A score is stored as the run's number (gates, points or wins) plus a small fraction that is bigger the earlier it was set, so
 * when two drivers reach the same number the one who got there first ranks higher. Only a better run replaces a driver's score.
 *
 * Kept cheap, as every finished run and every board view reads it:
 *  - The top rows (and the drivers' names) are the same for everyone, so they are built at most every few seconds and shared:
 *    in this server's memory first, then in one Redis key. A view is then four small reads (the viewer's own place and best on
 *    each board), all sent in one request.
 *  - If the viewer belongs in the top rows but the shared copy doesn't have them yet (they have just set a best), it is rebuilt
 *    straight away, so a driver always sees their own new score.
 *  - Names are kept in memory for a while, so a rebuild only looks up drivers it hasn't seen.
 *
 * (The row field is called `gates` for Pit Lane Rush; on the other boards it holds that game's score.)
 */

const DAY_KEY_TTL_SECONDS = 3 * 24 * 60 * 60;
/** Rows kept in the shared copy; boards show up to this many. */
const TOP_ROWS = 25;
const TOP_MEMORY_MS = 15_000;
const TOP_REDIS_SECONDS = 30;
const NAME_MEMORY_MS = 10 * 60_000;

const allKey = (game: string) => `tcg:${game}:lb:all`;
const dayKey = (game: string, date: string) => `tcg:${game}:lb:day:${date}`;
const topKey = (game: string, date: string) => `tcg:${game}:lb:top:${date}`;

export const todayUtc = () => new Date().toISOString().slice(0, 10);

/** The run's number plus a fraction in (0, 1) that falls as time goes on, so an earlier run beats a later one on the same number. */
const encode = (value: number, at: number) => value + (1 - at / 4e12);
const decode = (score: number) => Math.floor(score);

export interface RushBoardRow {
  rank: number;
  name: string;
  gates: number;
  /** The driver's picture, when they have one. */
  avatarUrl?: string | null;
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

/** The shared top rows of both boards: [driver id, value] pairs, best first, and the drivers' names. */
interface Top {
  day: string;
  today: Array<[string, number]>;
  allTime: Array<[string, number]>;
  names: Record<string, string>;
  avatars?: Record<string, string>;
}

const topMemory = new Map<string, { at: number; top: Top }>();
const nameMemory = new Map<string, { at: number; name: string; avatar: string }>();
/** Day keys this server has already set to expire (once is enough). */
const expirySet = new Set<string>();

/** The top of one board as [id, value] pairs, best first. */
async function topOf(key: string): Promise<Array<[string, number]>> {
  const flat = ((await redis.zrange(key, 0, TOP_ROWS - 1, { rev: true, withScores: true })) ?? []) as unknown[];
  const out: Array<[string, number]> = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([String(flat[i]), decode(toNum(flat[i + 1]))]);
  return out;
}

/**
 * Drivers' names (a nickname, else their name) and pictures (their own upload, else their sign-in picture), the same as the
 * Hall of Fame. Only the ones not seen recently are looked up, in one request.
 */
async function namesFor(ids: string[]): Promise<{ names: Record<string, string>; avatars: Record<string, string> }> {
  const now = Date.now();
  const names: Record<string, string> = {};
  const avatars: Record<string, string> = {};
  const missing: string[] = [];
  for (const id of ids) {
    const kept = nameMemory.get(id);
    if (kept && now - kept.at < NAME_MEMORY_MS) {
      names[id] = kept.name;
      if (kept.avatar) avatars[id] = kept.avatar;
    } else missing.push(id);
  }
  if (missing.length > 0) {
    const p = redis.pipeline();
    for (const id of missing) p.hmget(`member:${id}`, "nickname", "name", "customAvatar", "image");
    const rows = (await p.exec()) as Array<Record<string, unknown> | null>;
    missing.forEach((id, i) => {
      const row = rows[i];
      const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
      const name = text(row?.nickname) || text(row?.name) || "PHD Driver";
      const avatar = text(row?.customAvatar) || text(row?.image);
      names[id] = name;
      if (avatar) avatars[id] = avatar;
      nameMemory.set(id, { at: now, name, avatar });
    });
  }
  return { names, avatars };
}

/** Read the top rows fresh from the boards and share them. */
async function buildTop(game: string, day: string): Promise<Top> {
  const [today, allTime] = await Promise.all([topOf(dayKey(game, day)), topOf(allKey(game))]);
  const { names, avatars } = await namesFor([...new Set([...today, ...allTime].map(([id]) => id))]);
  const top: Top = { day, today, allTime, names, avatars };
  topMemory.set(game, { at: Date.now(), top });
  await redis.set(topKey(game, day), JSON.stringify(top), { ex: TOP_REDIS_SECONDS }).catch(() => null);
  return top;
}

/** The shared top rows: from this server's memory, else Redis, else built. */
async function sharedTop(game: string, day: string): Promise<Top> {
  const kept = topMemory.get(game);
  if (kept && kept.top.day === day && Date.now() - kept.at < TOP_MEMORY_MS) return kept.top;
  const raw = await redis.get(topKey(game, day)).catch(() => null);
  let top: Top | null = null;
  try {
    top = (typeof raw === "string" ? JSON.parse(raw) : raw) as Top | null;
  } catch {
    top = null;
  }
  if (top && top.day === day && Array.isArray(top.today) && Array.isArray(top.allTime) && top.names) {
    topMemory.set(game, { at: Date.now(), top });
    return top;
  }
  return buildTop(game, day);
}

/** Both boards (the top `limit` of each) and where the member stands. */
async function loadBoardFor(game: string, userId: string, limit: number): Promise<RushBoardData> {
  const day = todayUtc();
  const key = dayKey(game, day);
  // The shared rows and the viewer's own four numbers, together (one request).
  const [shared, todayRank, allRank, todayScore, allScore] = await Promise.all([
    sharedTop(game, day),
    redis.zrevrank(key, userId),
    redis.zrevrank(allKey(game), userId),
    redis.zscore(key, userId),
    redis.zscore(allKey(game), userId),
  ]);
  let top = shared;
  const todayBest = todayScore === null || todayScore === undefined ? 0 : decode(toNum(todayScore));
  const allTimeBest = allScore === null || allScore === undefined ? 0 : decode(toNum(allScore));
  // The viewer belongs in the shown rows but the shared copy is from before their best: rebuild it now.
  const behind = (rows: Array<[string, number]>, rank: number | null | undefined, best: number) =>
    rank !== null && rank !== undefined && Number(rank) < limit && !rows.some(([id, v]) => id === userId && v === best);
  if (behind(top.today, todayRank, todayBest) || behind(top.allTime, allRank, allTimeBest)) top = await buildTop(game, day);

  const rows = (list: Array<[string, number]>): RushBoardRow[] =>
    list.slice(0, limit).map(([id, gates], i) => ({
      rank: i + 1,
      name: top.names[id] ?? "PHD Driver",
      avatarUrl: top.avatars?.[id] ?? null,
      gates,
      isMe: id === userId,
    }));
  return {
    today: rows(top.today),
    allTime: rows(top.allTime),
    me: {
      todayRank: todayRank === null || todayRank === undefined ? null : Number(todayRank) + 1,
      todayBest,
      allTimeRank: allRank === null || allRank === undefined ? null : Number(allRank) + 1,
      allTimeBest,
    },
  };
}

/** The best so far today, by anyone (for the game's Home page). Null until someone has played. Read from the shared top rows. */
async function loadTopTodayFor(game: string): Promise<{ name: string; gates: number } | null> {
  const top = await sharedTop(game, todayUtc());
  const first = top.today[0];
  return first ? { name: top.names[first[0]] ?? "PHD Driver", gates: first[1] } : null;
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
      // The day board only needs its expiry set once.
      expirySet.has(key) ? null : redis.expire(key, DAY_KEY_TTL_SECONDS).then(() => expirySet.add(key)),
    ]);
  } catch (error) {
    console.error(`[${game}-board] could not record a score:`, error);
  }
}

/** One game's boards. */
export function createScoreBoard(game: string) {
  return {
    record: (userId: string, value: number) => recordScoreFor(game, userId, value),
    load: (userId: string, limit = 10) => loadBoardFor(game, userId, Math.min(TOP_ROWS, limit)),
    topToday: () => loadTopTodayFor(game),
  };
}

const rush = createScoreBoard("rush");
export const recordRushScore = rush.record;
export const loadRushBoard = rush.load;
/** The best run so far today, by anyone, for the game's Home page. Null until someone has played. */
export const loadRushTopToday = rush.topToday;
