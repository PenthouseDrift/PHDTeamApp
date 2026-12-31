import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import ts from "typescript";

// Run the actual checkout action and finalizers with no network or account access.
// Only explicitly provided modules can load, including through dynamic imports.
function fixture({ open = true, pref = false, checked = false } = {}) {
  const db = new Map();
  const visits = [], purchases = [], rentals = [], requests = [];
  const redis = {
    get: k => db.get(k),
    set: (k, v) => db.set(k, v),
    hget: (_, field) => field.startsWith("autoCheckIn") ? pref : "Driver",
    hgetall: k => db.get(k) ?? {},
    // In-memory model of the atomic Redis operations, not a Lua interpreter.
    eval: (_, [key, wallet, list], [field, value]) => {
      const balance = db.get(wallet) ?? {};
      if (key.startsWith("pending_")) {
        if (db.get(key) === field) db.delete(key);
        return;
      }
      if (list) {
        if (db.has(key)) return -1;
        if (!balance[field]) return -2;
        visits.push(JSON.parse(value));
        db.set(key, 1);
        return --balance[field];
      }
      if (db.has(key)) return db.get(key);
      balance[field] = (balance[field] ?? 0) + value;
      db.set(wallet, balance);
      db.set(key, "credited");
      return "new";
    },
  };
  let paymentStatus = "PENDING";
  const modules = {
    "next/server": { NextResponse: Response },
    "next/cache": { revalidatePath() {} }, "next/headers": {},
    "@/lib/redis": { redis },
    "@/lib/auth": { auth: () => ({ user: { id: "buyer" } }) },
    "@/lib/pricing": { getMemberDiscounts: () => ({}), priceFor: () => ({ final: 10 }), CURRENCY: "GBP" },
    "@/lib/sumup": { getCheckoutStatus: id => paymentStatus === "OFFLINE" ? null : ({ id, status: paymentStatus,
      checkout_reference: "reference", amount: 10, currency: "GBP" }),
      createCheckout: data => {
      requests.push(data);
      return { id: "order", checkout_reference: "reference" };
    } },
    "@/lib/pending-checkouts": { registerPendingCheckout() {}, clearPendingCheckout() {} },
    "@/lib/activity": { logActivity: e => { if (e.type === "purchase") purchases.push(e); } },
    "@/lib/cache-bust": { bustAdminMembers() {} },
    "@/lib/checkin-count": { recordCheckInCount() {} },
    "@/actions/admin/checkins": {
      getSelfCheckInStatus: () => open,
      isUserCheckedInToday: () => checked || db.has("checkin:dedup:buyer"),
    },
    "@/actions/admin/rentals": { createRentalSession: id => rentals.push(id) },
  };
  function load(id) {
    if (modules[id]) return modules[id];
    assert.match(id, /^@\/(lib|actions|app\/api)\/[a-z/-]+$/);
    const source = readFileSync(new URL(`../src/${id.slice(2)}.ts`, import.meta.url), "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    modules[id] = {};
    compileFunction(outputText, ["exports", "require"])(modules[id], load);
    return modules[id];
  }
  const buy = (item = "daypass", now = true, guest, qty = 1) =>
    load("@/actions/wallet").createWalletCheckout("buyer", item, qty, "http://localhost:3000/dashboard2", guest, now);
  const pay = () => load("@/lib/membership-activation").processSuccessfulPaymentReference("reference", "order");
  const notify = async (status, webhook = false) => {
    paymentStatus = status;
    const route = webhook ? "webhooks/sumup" : "checkout/finalize";
    const response = await load("@/app/api/" + route + "/route").POST({
      json: async () => webhook ? { id: "order", status: "PAID" } : { checkoutId: "order" },
    });
    return response;
  };
  return { buy, pay, notify, setStatus: status => { paymentStatus = status; }, db, visits, purchases, rentals, requests, close: () => { open = false; },
    wallet: () => db.get("wallet:buyer"), load };
}

test("Check-in purchase with preference off, concurrent webhook and browser, then replay", async () => {
  const f = fixture();
  assert.ok((await f.buy()).success);
  const token = new URL(f.requests[0].returnUrl).searchParams.get("passReturn");
  assert.equal(f.db.get("pass-return:buyer:" + token), "order");
  const results = await Promise.all([f.pay(), f.pay()]);
  assert.ok(results.every(r => r.autoCheckedIn));
  assert.ok((await f.pay()).autoCheckedIn);
  assert.equal(f.wallet().dayPasses, 0);
  assert.equal(f.visits.length, 1);
  assert.equal(f.visits[0].method, "day_pass_wallet");
  assert.equal(f.purchases.length, 1);
});

test("Closed or already checked in before purchase never starts payment", async () => {
  for (const opts of [{ open: false }, { checked: true }]) {
    const f = fixture(opts);
    assert.equal((await f.buy()).success, false);
    assert.equal(f.requests.length, 0);
  }
});

test("Closure during payment or a delayed callback leaves the pass in the wallet", async () => {
  for (const delayed of [true, false]) {
    const f = fixture({ pref: true });
    await f.buy();
    if (delayed) {
      const meta = JSON.parse(f.db.get("checkout:order"));
      f.db.set("checkout:order", { ...meta, createdAt: Date.now() - 172800000 });
    } else f.close();
    assert.equal((await f.pay()).autoCheckedIn, false);
    assert.equal(f.wallet().dayPasses, 1);
    assert.equal(f.visits.length, 0);
  }
});

test("Top-ups honour preferences and never check the buyer in for a guest", async () => {
  for (const [pref, guest, expected] of [[false, undefined, 2], [true, undefined, 1], [true, "Guest", 2]]) {
    const f = fixture({ pref });
    await f.buy("daypass", false, guest, 2);
    await f.pay();
    assert.equal(f.wallet().dayPasses, expected);
    assert.equal(f.visits.length, 2 - expected);
  }
});

test("Rental starts once and leaves the day pass balance unchanged", async () => {
  const f = fixture();
  f.db.set("wallet:buyer", { dayPasses: 3 });
  await f.buy("rental");
  await f.pay();
  await f.pay();
  assert.deepEqual(f.rentals, ["buyer"]);
  assert.deepEqual(f.wallet(), { dayPasses: 3, rentalHours: 0 });
});

test("A later pending checkout survives completion of an earlier one", async () => {
  const f = fixture();
  await f.buy();
  f.db.set("pending_wallet_checkout:buyer", "later");
  await f.load("@/lib/wallet-payment").clearBuyerCheckout("buyer", "order", "daypass");
  assert.equal(f.db.get("pending_wallet_checkout:buyer"), "later");
});

test("Browser and webhook both require paid status from SumUp", async () => {
  const f = fixture();
  await f.buy();
  for (const status of ["PENDING", "FAILED", "EXPIRED"]) {
    await f.notify(status, true);
    assert.equal((await (await f.notify(status)).json()).status, status.toLowerCase());
    assert.equal(f.wallet(), undefined);
    assert.equal(f.visits.length, 0);
  }
  await f.notify("PAID", true);
  const receipt = await (await f.notify("paid")).json();
  assert.equal(receipt.status, "paid");
  assert.equal(receipt.autoCheckedIn, true);
  assert.equal(f.visits.length, 1);
  assert.equal(f.wallet().dayPasses, 0);
});

test("The embedded return refuses another buyer’s checkout", async () => {
  const f = fixture();
  f.db.set("checkout:order", { memberId: "someone-else" });
  assert.equal((await f.notify("PAID")).status, 403);
  assert.equal(f.visits.length, 0);
});

test("Manual check-in racing a paid checkout uses only one pass", async () => {
  const f = fixture();
  await f.buy();
  f.db.set("wallet:buyer", { dayPasses: 1 });
  const { performSelfCheckIn } = f.load("@/actions/self-checkin");
  await Promise.all([performSelfCheckIn("buyer", "day_pass"), f.pay()]);
  assert.equal(f.visits.length, 1);
  assert.equal(f.wallet().dayPasses, 1);
});

test("Buyer closes SumUp immediately. The webhook alone credits the wallet once", async () => {
  const f = fixture();
  await f.buy("daypass", false);
  assert.equal((await f.notify("PAID", true)).status, 204);
  assert.equal(f.wallet().dayPasses, 1);
  assert.equal((await f.notify("PAID", true)).status, 204);
  assert.equal(f.wallet().dayPasses, 1);
  assert.equal(f.purchases.length, 1);
});

test("Webhook requests retry on lookup failure, then checks in without a browser", async () => {
  const f = fixture();
  await f.buy();
  for (const status of ["OFFLINE", "PENDING"]) {
    assert.equal((await f.notify(status, true)).status, 503);
    assert.equal(f.wallet(), undefined);
  }
  assert.equal((await f.notify("PAID", true)).status, 204);
  assert.equal(f.visits.length, 1);
  assert.equal(f.wallet().dayPasses, 0);
  f.setStatus("OFFLINE");
  const { getBuyerCheckout } = f.load("@/lib/buyer-checkout");
  assert.equal((await getBuyerCheckout("buyer", "order")).status, "PAID");
  assert.equal(await getBuyerCheckout("other", "order"), null);
});

test("Reopening Passes recovers a paid top-up without webhook or redirect", async () => {
  const f = fixture();
  await f.buy("daypass", false, undefined, 3);
  f.setStatus("PAID");
  const { recoverWalletPurchase } = f.load("@/lib/buyer-checkout");
  await recoverWalletPurchase("buyer");
  await recoverWalletPurchase("buyer");
  assert.equal(f.wallet().dayPasses, 3);
  assert.equal(f.db.has("pending_wallet_checkout:buyer"), false);
});
