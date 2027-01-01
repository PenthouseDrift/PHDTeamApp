import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import ts from "typescript";
import { createJiti } from "jiti";

const { settleAsboSales } = createJiti(import.meta.url)("../src/lib/asbo-rc-settlement.ts");
const installed = ["redis-server", "redis-cli"].every((bin) => spawnSync(bin, ["--version"]).status === 0);

test(
  "Bulk settlement only updates the unpaid snapshot, once",
  { skip: !installed && "Requires local Redis binaries" },
  async (t) => {
    // No TCP listener, credentials or connection to the application database.
    const dir = mkdtempSync("/tmp/phd-ledger-");
    const socket = dir + "/redis.sock";
    const server = spawn(
      "redis-server",
      [
        "--dir",
        dir,
        "--port",
        "0",
        "--unixsocket",
        socket,
        "--unixsocketperm",
        "700",
        "--save",
        "",
        "--appendonly",
        "no",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let output = "";
    server.stdout.on("data", (chunk) => (output += chunk));
    server.stderr.on("data", (chunk) => (output += chunk));
    t.after(async () => {
      if (server.exitCode === null && server.signalCode === null) {
        const stopped = once(server, "exit");
        server.kill();
        await stopped;
      }
      rmSync(dir, { recursive: true, force: true });
    });
    const redis = (...args) =>
      execFileSync("redis-cli", ["-s", socket, "--raw", ...args], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null && output.includes("bind: Operation not permitted")) {
        return t.skip("Sandbox does not allow Redis to bind a Unix socket");
      }
      try {
        if (redis("ping") === "PONG") break;
      } catch {
        await delay(20);
      }
    }
    const key = (id) => "asbo-rc:sale:" + id;
    const settle = (time, ...ids) =>
      redis("eval", settleAsboSales, String(ids.length + 1), "version", ...ids.map(key), time);
    for (const [id, amount] of [
      ["a", "18.60"],
      ["b", "5.57"],
      ["sent", "12"],
      ["later", "7"],
    ]) {
      redis("hset", key(id), "saleId", id, "paid", "false", "owedToAsboRc", amount);
    }
    redis("hset", key("sent"), "paid", "true", "paidAt", "100");
    const ids = ["a", "b", "sent", "deleted"];
    assert.equal(settle("200", ...ids), "2\n2417");
    assert.equal(settle("300", ...ids), "0\n0");
    for (const id of ["a", "b"]) assert.equal(redis("hmget", key(id), "paid", "paidAt"), "true\n200");
    assert.equal(redis("get", "version"), "1");
    assert.equal(redis("hget", key("sent"), "paidAt"), "100");
    assert.equal(redis("exists", key("deleted")), "0");
    assert.equal(redis("hget", key("later"), "paid"), "false");
    redis("hset", key("bad"), "saleId", "bad", "owedToAsboRc", "oops");
    assert.match(settle("400", "later", "bad"), /Invalid ASBO-RC sale/);
    assert.equal(redis("hget", key("later"), "paid"), "false");
    assert.equal(redis("get", "version"), "1");
  },
);

test("Only admins can settle, and both reports reflect the same settlement", async () => {
  // Load the real server actions with no access to the application database.
  const source = readFileSync(new URL("../src/actions/asbo-rc.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const entries = ["first", "second", "paid"].map((saleId, i) => ({
    saleId,
    listingId: "product",
    paid: i === 2,
    paidAt: i === 2 ? 123 : undefined,
    owedToAsboRc: 9.3,
    rrp: 10,
    penthouseCut: 0.7,
  }));
  let role = "asbo-rc",
    writes = 0,
    version = 0,
    summary;
  const paths = [],
    events = [];
  let saleReads = 0;
  const mockRedis = {
    get: (key) => (key.endsWith("version") ? version : summary),
    set: async (_key, value) => {
      summary = value;
    },
    zrange: () => entries.map((s) => s.saleId),
    pipeline: () => {
      const rows = [];
      return {
        hgetall: (key) => {
          saleReads++;
          rows.push(entries.find((s) => key === "asbo-rc:sale:" + s.saleId));
        },
        exec: async () => rows,
      };
    },
    eval: async (script, [versionKey, ...keys], [timestamp]) => {
      assert.equal(script, settleAsboSales);
      assert.equal(versionKey, "asbo-rc:ledger-version");
      assert.deepEqual(keys, ["asbo-rc:sale:first", "asbo-rc:sale:second"]);
      writes++;
      const pending = entries.filter((s) => !s.paid && keys.includes("asbo-rc:sale:" + s.saleId));
      if (pending.length) version++;
      for (const sale of pending) Object.assign(sale, { paid: true, paidAt: Number(timestamp) });
      return [pending.length, pending.length * 930];
    },
  };
  const mocks = {
    "@/lib/redis": { redis: mockRedis },
    "@/lib/auth": { auth: async () => ({ user: { id: "staff", role } }) },
    "@/lib/asbo-rc": createJiti(import.meta.url)("../src/lib/asbo-rc.ts"),
    "@/lib/asbo-rc-settlement": { settleAsboSales },
    "@/actions/marketplace": { getListings: async () => [], getAsboRcDraftListings: async () => [] },
    "@/lib/activity": { logActivity: (event) => events.push(event) },
    "next/cache": { revalidatePath: (path) => paths.push(path) },
  };
  const actions = {};
  new Function("exports", "require", outputText)(actions, (name) => mocks[name] ?? {});
  assert.equal((await actions.getPaidAsboRcSales()).length, 1);
  assert.equal(saleReads, 3, "a cold paid summary should not reread the paid rows");
  saleReads = 0;
  assert.equal((await actions.getPaidAsboRcSales()).length, 1);
  assert.equal(saleReads, 1, "a warm paid summary only needs the paid rows");
  saleReads = 0;
  const before = await actions.getAsboRcReport();
  assert.equal(saleReads, 2, "normal report opens should only read unpaid rows");
  const ids = before.sold.map((s) => s.rowKey);
  assert.equal(before.outstandingToAsboRc, 18.6);
  assert.equal((await actions.markAllAsboRcSalesPaid(ids)).success, false);
  role = "admin";
  assert.equal((await actions.markAllAsboRcSalesPaid([])).success, false);
  assert.equal(writes, 0);
  assert.deepEqual(await actions.markAllAsboRcSalesPaid([...ids, ids[0]]), {
    success: true,
    data: { count: 2, amount: 18.6 },
  });
  assert.equal(writes, 1);
  assert.equal(entries[2].paidAt, 123);
  assert.ok(paths.includes("/admin/asbo-rc") && paths.includes("/asbo-rc"));
  assert.equal(events.length, 1);
  assert.equal(events[0].amount, 0);
  for (role of ["admin", "asbo-rc"]) {
    const after = await actions.getAsboRcReport();
    assert.equal(after.outstandingToAsboRc, 0);
    assert.equal(after.paidToAsboRc, 27.9);
    assert.equal(after.sold.length, 0);
    assert.equal(after.paid.count, 3);
    assert.deepEqual(after.soldTotals, before.soldTotals);
  }
});
