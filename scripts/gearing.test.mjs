import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const load = createJiti(import.meta.url);
const { finalDrive, centreDistance, validSetup } = load("../src/lib/calculator.ts");
const { gearStock, closestPair } = load("../src/lib/gear-stock.ts");

test("FDR retains unrounded spur/pinion precision and 48P centres", () => {
  assert.equal(finalDrive(80, 27, 3).toFixed(2), "8.89");
  assert.equal(centreDistance(80, 27).toFixed(2), "28.31");
  assert.equal(finalDrive(76, 23, 2.6).toFixed(2), "8.59");
  assert.equal(finalDrive(80, 25, 2.6).toFixed(2), "8.32");
});

test("shared setups preserve the original gear limits and reject invalid inputs", () => {
  const setup = { pinion: 60, spur: 130, internal: 2.6, chassis: "Reve D RDX" };
  assert.ok(validSetup(setup));
  for (const invalid of [{ pinion: 12.5 }, { spur: 0 }, { pinion: 61 }, { internal: Infinity }, { internal: 0 }, { chassis: [] }]) {
    assert.equal(validSetup({ ...setup, ...invalid }), false);
  }
});

const part = { quantity: 4, soldCount: 1, reservedCount: 1, price: 4.99 };
const listing = {
  ...part, title: "Yeah Racing pinion (various)", listingId: "pin", soldByPhd: true, atTrack: true,
  status: "available", hasVariations: true, images: [], consignmentPrice: 2,
  variants: [{ ...part, name: "23", id: "23a" }, { ...part, name: "24T", id: "24a", soldCount: 4 },
    { ...part, name: "25T", id: "25a", reservedCount: 3 }, { ...part, name: "26T", id: "26a", price: 0 }],
};
const spur = { ...listing, listingId: "spur", title: "Topline 48P spur gear various sizes SG-48",
  variants: [{ ...part, name: "76T", id: "76a", price: 5.99 }] };

test("stock excludes holds and sold sizes and only exposes buyer fields", () => {
  const [p,s] = gearStock([listing,spur]);
  assert.deepEqual(gearStock([listing,spur]).map(g=>g.teeth), [23,76]);
  assert.equal(p.maxQuantity, 2);
  assert.equal(p.variantId, "23a");
  assert.equal(s.variantId, "76a");
  assert.equal(s.unitPrice, 5.99);
  assert.equal(p.pitchConfirmed, false);
  assert.equal(s.pitchConfirmed, true);
  assert.equal("consignmentPrice" in p, false);
});
test("matching skips unrelated stock, drafts, incompatible pitch and spur model numbers", () => {
  const single = { ...listing, hasVariations:false, title:"48P 24T pinion" };
  assert.equal(gearStock([single])[0].teeth,24);
  for (const fields of [{title:"64P 24T pinion"}, {title:"Pinion puller 24T"}, {title:"Spur gear SG-48"},
    { title:"Idler gear 28T" }, {isDraft:true}, {soldByPhd:false}, {atTrack:false}, {status:"sold"}]) {
    assert.deepEqual(gearStock([{...single,...fields}]),[]);
  }
});
test("suggestions prioritise matching ratio and never require an unavailable gear", () => {
  const [p,s] = gearStock([listing,spur]);
  const parts = [p,s,{...p,teeth:20},{...s,teeth:64}];
  assert.equal(closestPair(parts,23,76),null);
  assert.equal(closestPair([p],25,80),null);
  const best = closestPair(parts,25,80);
  assert.deepEqual([best.p,best.s],[20,64]);
});

test("track recommendations aim for 9 even if the current gears are in stock", () => {
  const { trackPair, inTrackRange } = load("../src/lib/gear-stock.ts");
  const [p, s] = gearStock([listing, spur]);
  const parts = [p, s, {...p, teeth: 26}, {...s, teeth: 90}];
  const result = trackPair(parts, 23, 76, 2.6);
  assert.deepEqual([result.p, result.s, result.fdr], [26, 90, 9]);
  assert.equal(trackPair(parts, 23, 76, 8), null);
  assert.equal(trackPair([], 23, 76, 2.6), null);
  assert.ok(inTrackRange(8.5) && inTrackRange(9.5));
  assert.ok(!inTrackRange(8.49) && !inTrackRange(9.51));
});
