import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createJiti } from "jiti";
import ts from "typescript";

const load = createJiti(import.meta.url);
const compiled = new Map();
// Exercise the server modules with local fixtures only. No connection to the game's Redis.
function server(name, redis, deps = {}) {
  if (!compiled.has(name)) {
    const source = readFileSync(new URL("../src/tcg/" + name + ".ts", import.meta.url), "utf8");
    compiled.set(name, ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText);
  }
  const modules = {
    crypto: { randomInt: low => low },
    "@/lib/redis": { redis },
    "@/lib/ttl-cache": load("../src/lib/ttl-cache.ts"),
    "@/lib/crew-cards": { CREW_CARD_SET: [], isCrewCard: c => c.cardType === "crew" },
    "@/lib/member-card-store": {
      memberCardsIndexKey: id => id, memberCardKey: id => id, parseStoredCard: row => row,
      mgetCards: ids => redis.mget(...ids), ensureCommunityPool: async () => {}, COMMUNITY_POOL_INDEX: "pool",
    },
    "./progression": { getCardPower: c => c.power, STARTER_LOANER_CREW_CARDS: Array(3).fill({ power: 1 }),
      CLASH_TRACK_CONDITIONS: ["test"], optimizeLineupForTrack: cars => cars },
    "./leaderboard-keys": { LB_DIRTY_KEY: "dirty" },
    ...deps,
  };
  const exports = {};
  new Function("exports", "require", compiled.get(name))(exports, id => modules[id] ?? {});
  return exports;
}

test("home gets just a capped market count, direct links and tab opens get listings and offers", async () => {
  const calls = [];
  const listing = { id: "l", cardId: "c", sellerId: "s", card: { name: "car" }, price: 50 };
  const storage = server("storage", {
    zcard: () => { calls.push("count"); return 205; },
    zrange: (_, start, end) => { calls.push([start, end]); return ["l"]; },
    mget: () => [listing],
  });
  assert.deepEqual(await storage.marketOverview(false), { count: 200, rows: null });
  assert.deepEqual(calls, ["count"]);
  assert.deepEqual(await storage.marketOverview(true), { count: 1, rows: [listing] });
  const trade = server("trade-actions", {}, {
    "@/lib/auth": { auth: async () => ({ user: { id: "me" } }) },
    "./storage": storage,
    "./trade-store": { offersForSeller: id => [id], offersForBuyer: () => [] },
  });
  assert.deepEqual(await trade.openCardMarket(), { listings: [listing], offers: { received: ["me"], sent: [] } });
  assert.deepEqual(calls, ["count", [0, 199], [0, 199]]);
});

test("preview keeps artwork, count, price and bonus without the set IDs or odds", () => {
  const { packPreview } = server("storage", {});
  const { customCover } = load("../src/tcg/pack-display.ts");
  const pack = { name: "Track", price: 30, cardsPerPack: 3, bonus: { chancePct: 10, count: 1 },
    cards: [{ cardId: "a", weight: 2 }], config: {}, setList: ["a", "b"].map(id => ({ card: { id }, weight: 2 })) };
  const preview = packPreview(pack);
  assert.deepEqual(customCover(preview), customCover(pack));
  assert.equal(preview.price, 30);
  assert.deepEqual(preview.cards, []);
  assert.equal(preview.config, undefined);
  assert.equal(preview.setList.length, 1);
  assert.equal(preview.bonus.chancePct, 0);
  assert.equal(pack.setList.length, 2);
});

test("fallback matchmaking reuses the sample and excludes archived, transferred and current-player cards", async () => {
  const rows = Object.fromEntries(["a","b","c","old","mine"].map((id, i) =>
    [id, { id, userId: id === "mine" ? "me" : "rival", imageUrl: id, power: i, archived: id === "old" }]));
  const reads = [];
  const clash = server("clash", {
    zrange: key => { reads.push(key); return { pool: ["a","mine","c"], me: [], rival: ["a","b","mine","old"] }[key]; },
    mget: (...ids) => ids.map(id => rows[id]),
    hmget: async () => ({ name: "Rival" }),
  }, { "./opponent-matching": { profileOf: () => null } });
  for (let i = 0; i < 2; i++) {
    const rival = await clash.pickClashOpponent("me");
    assert.deepEqual(rival.cards.map(c => c.id), ["c","b","a"]);
  }
  assert.deepEqual(reads, ["me", "pool", "rival"]);
});

function fixture(ids, dirty, size) {
  const batches = [], snapshots = new Map(), queue = new Set(dirty);
  const redis = {
    spop: (_, n) => [...queue].slice(0, n).filter(id => queue.delete(id)),
    sadd: (_, ...keys) => keys.forEach(id => queue.add(id)),
    scard: () => queue.size, set() {},
    zrange: id => Array.from({ length: size }, (_, i) => id + "-" + i),
    mget: (...keys) => {
      batches.push(keys.length);
      return keys.map(id => ({ id, userId: id.split("-")[0], name: id, power: 2, tier: "gold" }));
    },
    hmget: () => ({}), zrem() {},
    pipeline: () => ({
      hset: (k, v) => snapshots.set(k, v), zadd() {}, zrem() {}, exec() {},
    }),
  };
  const board = server("leaderboard", redis, { "@/lib/member-roster": { getMemberIds: async () => ids } });
  return { board, redis, batches, snapshots, queue };
}

test("ten small decks share one read, retaining per-player totals and tie order", async () => {
  const ids = Array.from({ length: 10 }, (_, i) => String(i));
  const { board, batches, snapshots } = fixture(ids, ids, 15);
  assert.equal(await board.processDirty(10, 1000), 10);
  assert.deepEqual(batches, [150]);
  for (const id of ids) {
    const row = snapshots.get("tcg:lb:m:" + id);
    assert.equal(row.pw, 30);
    assert.equal(row.n, 15);
    assert.equal(JSON.parse(row.top).carName, id + "-0");
  }
});

test("daily sweep prioritises changes once, then checks everyone else in bounded reads", async () => {
  const { board, batches, snapshots } = fixture(["a","b","c"], ["c"], 125);
  assert.equal(await board.reconcileAll({ enqueue: true, budgetMs: 1000 }), 0);
  assert.deepEqual(batches, [125, 200, 50]);
  assert.deepEqual([...snapshots.keys()], ["tcg:lb:m:c","tcg:lb:m:a","tcg:lb:m:b"]);
  for (const row of snapshots.values()) assert.equal(row.n, 125);
});

test("a failed batch stays queued without retrying in a tight loop", async (t) => {
  const { board, redis, queue, snapshots } = fixture(["a","b"], ["a","b"], 1);
  const read = redis.mget;
  const failed = t.mock.method(redis, "mget", () => { throw new Error("offline"); });
  t.mock.method(console, "error", () => {});
  assert.equal(await board.processDirty(60, 1000), 0);
  assert.equal(failed.mock.callCount(), 1);
  assert.equal(snapshots.size, 0);
  assert.deepEqual([...queue], ["a","b"]);
  redis.mget = read;
  assert.equal(await board.processDirty(60, 1000), 2);
});
