import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { createJiti } from "jiti";
const load = createJiti(import.meta.url);

// Exercise the actual server actions without connecting to the app database.
// Next bypasses nested unstable_cache reads. Fail if a search reintroduces one.
function actions(file, mocks) {
  const source = readFileSync(new URL("../src/actions/" + file + ".ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  let inside = false;
  const modules = {
    "@/types": load("../src/types/index.ts"),
    "@/lib/marketplace-search": load("../src/lib/marketplace-search.ts"),
    "@/lib/marketplace-seller": load("../src/lib/marketplace-seller.ts"),
    "next/cache": {
      unstable_cache(fn) {
        const cache = new Map();
        return async (...args) => {
          assert.equal(inside, false, "nested cache bypasses reuse");
          const key = JSON.stringify(args);
          if (cache.has(key)) return cache.get(key);
          inside = true;
          try {
            const result = await fn(...args);
            cache.set(key, result);
            return result;
          } finally {
            inside = false;
          }
        };
      },
    },
    ...mocks,
  };
  new Function("exports", "require", outputText)(exports, (name) => modules[name] ?? {});
  return exports;
}

test("Marketplace reads are page-sized and filters share the search index", () => {
  const ids = Array.from({ length: 141 }, (_, i) => String(i));
  let reads = 0;
  const redis = {
    zcard: () => {
      reads++;
      return ids.length;
    },
    zrange: (_, start, end) => {
      reads++;
      return ids.slice(start, end === -1 ? undefined : end + 1);
    },
    pipeline: () => {
      const rows = [];
      return {
        hgetall(key) {
          reads++;
          const id = key.split(":")[1];
          const wheel = Number(id) < 30;
          rows.push({
            listingId: id,
            title: wheel ? "Topline wheels" : "Futaba gyro",
            category: wheel ? "Wheels & tyres" : "Electronics & Lighting",
            soldByPhd: String(Number(id) % 2 === 0),
            isDraft: "false",
            images: [],
            quantity: 1,
            price: 15,
          });
        },
        exec: () => rows,
      };
    },
  };
  const shop = actions("marketplace", {
    "@/lib/redis": { redis },
    "@/lib/auth": { auth: () => ({ user: { id: "buyer" } }) },
  });
  return (async () => {
    const browse = await shop.getListingsPage(1, 14);
    assert.equal(browse.total, 141);
    assert.equal(reads, 16);
    reads = 0;
    const first = await shop.getListingsPage(1, 14, { query: "Topline" });
    assert.equal(first.total, 30);
    assert.equal(reads, 156);
    reads = 0;
    const repeat = await shop.getListingsPage(1, 14, { query: " TOPLINE ", category: "Wheels & rims" });
    assert.deepEqual(repeat, first);
    assert.equal(reads, 0);
    const filtered = await shop.getListingsPage(1, 14, { category: "Gyros", soldByPhd: true });
    assert.equal(filtered.total, 56);
    assert.equal(reads, 14);
    assert.ok(filtered.listings.every((l) => l.soldByPhd && l.title === "Futaba gyro"));
    reads = 0;
    assert.equal((await shop.getListingsPage(80, 14, { query: "no matches" })).total, 0);
    assert.equal((await shop.getMarketplaceSearchIndex()).length, 141);
    assert.equal(reads, 0);
    const last = await shop.getListingsPage(99, 14, { category: "Wheels & tyres" });
    assert.equal(last.page, 3);
    assert.equal(last.listings.length, 2);
    assert.equal(reads, 2);
  })();
});

test("Product reservations stay scoped to the listing and member", async () => {
  let role = "admin";
  const records = [
    { listingId: "a", userId: "me" },
    { listingId: "b", userId: "me" },
    { listingId: "a", userId: "other" },
  ];
  const shop = actions("marketplace-reservations", {
    "@/lib/auth": { auth: () => ({ user: { id: "me", role } }) },
    "@/lib/redis": { redis: { hget: () => "Member" } },
    "@/lib/marketplace-reservations": {
      listActiveForListing: (id) => records.filter((r) => r.listingId === id),
      listActiveForUser: (id) => records.filter((r) => r.userId === id),
      listAllActive: () => assert.fail("Should not request every reservation"),
    },
  });
  const admin = await shop.getReservationContext("a");
  assert.deepEqual(Object.keys(admin.all), ["a"]);
  assert.equal(admin.all.a.length, 2);
  role = "member";
  const member = await shop.getReservationContext("a");
  assert.deepEqual(member.all, {});
  assert.deepEqual(Object.keys(member.mine), ["a"]);
  assert.equal(member.mine.a.length, 1);
  assert.equal(member.mine.a[0].holderId, undefined);
});

test("Marketplace cards omit unused history and contacts, and preserve authorised payouts", () => {
  const { listingCardData } = load("../src/lib/marketplace-card.ts");
  const listing = {
    userId: "owner",
    images: ["front", "rear"],
    description: "Long text",
    contactValue: "private",
    soldAt: [1, 2],
    facilitatedByPhd: true,
    ownerPayoutPrice: 10,
    variants: [{ name: "Blue", quantity: 3, price: 12, ownerPayoutPrice: 9, consignmentPrice: 7 }],
  };
  const card = listingCardData(listing, "buyer", false);
  assert.equal(card.cover, "front");
  assert.equal(card.photoCount, 2);
  assert.equal(card.variants[0].quantity, 3);
  assert.doesNotMatch(JSON.stringify(card), /Payout|consignment|private|rear|Long text|soldAt/);
  assert.equal(listingCardData(listing, "owner", false).ownerPayoutPrice, 10);
  assert.equal(listingCardData(listing, "admin", true).ownerPayoutPrice, 10);
});
