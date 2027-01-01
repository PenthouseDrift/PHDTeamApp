import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
const load = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } });
const { stockLine, sumTotals, consignmentOf } = load("../src/lib/asbo-rc.ts");
const { memberPayoutEnabled, stockLocation } = load("../src/lib/marketplace-seller.ts");
const { marketplaceListingSchema, marketplaceEditSchema } = load("../src/lib/validators.ts");
const { MARKETPLACE_CATEGORIES } = load("../src/types/index.ts");
const listing = {
  title: "Track stock", price: 25, consignmentPrice: 20, quantity: 2, soldCount: 0,
  category: MARKETPLACE_CATEGORIES[0], images: ["https://example.com/item.jpg"],
  atTrack: true, soldByPhd: true, soldByAsboRc: true,
};

test("Club and member stock never enter ASBO totals, even with a stale base", () => {
  for (const facilitatedByPhd of [true, false]) {
    assert.equal(stockLine({ ...listing, soldByAsboRc: false, facilitatedByPhd }), null);
  }
  assert.equal(memberPayoutEnabled(true, true), false);
  assert.equal(memberPayoutEnabled(false, false), false);
  assert.equal(memberPayoutEnabled(false, true), true);
});

test("ASBO defaults to the track while respecting explicit location choices", () => {
  assert.deepEqual(stockLocation(true), { atTrack: true, location: "Penthouse Drift" });
  assert.deepEqual(stockLocation(false), { atTrack: false, location: "" });
  assert.deepEqual(stockLocation(true, " Offsite ", false), { atTrack: false, location: "Offsite" });
});

test("Only the consignment base is split, with markup kept by Penthouse", () => {
  const line = stockLine(listing);
  assert.equal(line.totalRrp, 40);
  assert.equal(line.owedToAsboRc, 37.2);
  assert.equal(line.penthouseCut, 12.8);
  assert.equal(line.totalUplift, 10);
  assert.equal(consignmentOf({ price: 19 }), 19);
  assert.equal(consignmentOf({ price: 19, consignmentPrice: 0 }), 19);
});

test("Remaining variant quantities weight the ASBO unit base and filtered totals", () => {
  const line = stockLine({ ...listing, hasVariations: true, variants: [
    { price: 10, consignmentPrice: 6, quantity: 4, soldCount: 2 },
    { price: 15, consignmentPrice: 12, quantity: 1, soldCount: 0 },
    { price: 5, quantity: 1, soldCount: 1 },
  ] });
  assert.equal(line.rrp, 8);
  assert.equal(line.totalRrp, 24);
  assert.equal(line.owedToAsboRc, 22.32);
  assert.equal(sumTotals([line]).unitCount, 3);
  assert.equal(sumTotals([line, stockLine(listing)]).totalRrp, 64);
});

test("Editing sold-out ASBO stock can preserve zero without allowing zero on creation", () => {
  const zero = { ...listing, quantity: 0 };
  assert.equal(stockLine(zero), null);
  assert.equal(marketplaceEditSchema.parse(zero).quantity, 0);
  assert.equal(marketplaceListingSchema.safeParse(zero).success, false);
  assert.equal(marketplaceEditSchema.safeParse({ ...listing, consignmentPrice: 26 }).success, false);
});

const { categoryTerms, productTypeFor, departmentFor, departments, matchesType } = load("../src/lib/marketplace-categories.ts");

test("All marketplace categories validate and belong to one browse group", () => {
  const seen = new Set();
  for (const group of departments) {
    for (const category of [group.name, ...group.types]) {
      assert.ok(!seen.has(category));
      seen.add(category);
      assert.equal(marketplaceListingSchema.parse({ ...listing, category }).category, category);
      assert.equal(departmentFor(category).name, group.name);
      assert.ok(categoryTerms(category, "Example").includes(group.name));
    }
  }
  assert.equal(marketplaceListingSchema.safeParse({ ...listing, category: "Unknown" }).success, false);
});

test("Broad and uncategorised products are discoverable without changing stored values", () => {
  assert.deepEqual(categoryTerms("Accessories", "HPI Mustang RTR"), ["Accessories", "Ready-to-run cars", "Cars & chassis"]);
  assert.deepEqual(categoryTerms("", "Acuvance sensor cables"), ["Cables & connectors", "Electronics & Lighting"]);
  assert.equal(productTypeFor("", "Topline Tire foam 2 rolls"), "Tyre foam & inserts");
  assert.equal(productTypeFor("", "Futaba gyro sensor tape"), "Glues & tapes");
  assert.equal(productTypeFor("", "Reve D adjustable servo horn"), "Suspension & steering");
  assert.equal(productTypeFor("", "MST 86RB body (clear)"), "Clear shells");
  assert.equal(productTypeFor("", "Reve D RDX molded idler gear"), "Gears & pinions");
  assert.deepEqual(categoryTerms("Motors", "Motor with ESC"), ["Motors", "Electronics & Lighting"]);
  assert.ok(matchesType("Cars & chassis", "Ready-to-run cars", "rtr"));
});

test("Product breadcrumbs link to matching filters for saved and legacy categories", () => {
  const { listingCategoryPath } = load("../src/lib/marketplace-categories.ts");
  for (const [saved, title, expected] of [
    ["Gyros", "Motor and gyro", ["Electronics & Lighting", "Gyros"]],
    ["Wheels & tyres", "Topline wheels", ["Wheels & tyres", "Wheels & rims"]],
    ["Body shells", "Nissan S15", ["Body shells"]],
    ["Accessories", "HPI Mustang RTR", ["Cars & chassis", "Ready-to-run cars"]],
    ["", "Acuvance sensor cables", ["Electronics & Lighting", "Cables & connectors"]],
    ["", "Unlabelled item", []],
  ]) {
    const path = listingCategoryPath(saved, title);
    assert.deepEqual(path, expected);
    for (const label of path) assert.ok(categoryTerms(saved, title).includes(label));
  }
});
