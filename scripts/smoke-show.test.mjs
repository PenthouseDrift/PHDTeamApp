import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const load = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } });
const { begin, push, bank, playCrew, heatRange, nextHeat, spinChance, riskAt, calm, pushValue, bankValue, ghost } = load(
  "../src/tcg/tandem/smokeRules.ts",
);
const { ABILITIES } = load("../src/tcg/car-abilities.ts");

const car = (talent, stats = { drift: 20, accel: 16, grip: 15, steer: 14 }, tier) => ({
  id: talent,
  name: talent,
  stats,
  talent: ABILITIES.find((a) => a.id === talent),
  image: "",
  loan: true,
  source: tier ? { installedAbility: { id: talent, tier } } : undefined,
});
const crew = (category) => ({ id: category, name: category, kind: "Crew", rule: "", effect: "", category });

test("stats set points, launch, limit and swing", () => {
  const s = begin(car("closer"), [], 1);
  assert.equal(s.perPush, 18);
  assert.equal(s.launch, 16);
  assert.equal(s.limit, 95);
  assert.equal(s.spread, 20);
  assert.equal(pushValue(s), 18);
  assert.deepEqual(heatRange(s), [2, 22]);
});

test("a push adds the previewed heat and escalating points", () => {
  let s = begin(car("closer"), [], 9);
  const heat = nextHeat(s);
  s = push(s);
  assert.equal(s.heat, heat);
  assert.equal(s.points, 18);
  assert.equal(pushValue(s), 36);
});

test("spin chance rises step by step and matches real outcomes", () => {
  const s = begin(car("closer"), [], 1);
  assert.equal(riskAt(s, calm(s)), 0);
  assert.equal(riskAt(s, s.limit), 1);
  let prev = 0;
  for (let h = calm(s); h <= s.limit; h += 5) {
    assert.ok(riskAt(s, h) >= prev);
    prev = riskAt(s, h);
  }
  // Across many seeds, pushing from the same heat spins about as often as the preview says.
  const at = { ...s, push: 3, heat: Math.round(s.limit * 0.6) };
  const predicted = spinChance(at);
  assert.ok(predicted > 0.05 && predicted < 0.6, "mid heat shows a middling chance: " + predicted);
  let spun = 0;
  const runs = 4000;
  for (let seed = 1; seed <= runs; seed++) if (push({ ...at, seed }).over === "spun") spun++;
  assert.ok(Math.abs(spun / runs - predicted) < 0.03, spun / runs + " vs " + predicted);
  const done = push({ ...at, heat: s.limit - 1 });
  assert.equal(done.over, "spun");
  assert.equal(done.score, s.launch);
});

test("the first pushes are calm and risk appears before the last push", () => {
  let s = begin(car("closer"), [], 3);
  assert.equal(spinChance(s), 0);
  const seen = [];
  while (!s.over && s.push < 20) {
    seen.push(spinChance(s));
    s = { ...push(s), over: null };
    if (s.heat >= s.limit) break;
  }
  const middling = seen.filter((c) => c > 0.02 && c < 0.8);
  assert.ok(middling.length >= 2, "at least two pushes with a real decision: " + seen.join(","));
});

test("banking locks the score and cannot happen before the first push", () => {
  let s = begin(car("steady"), [], 4);
  assert.equal(bank(s), s);
  s = push(push(s));
  const b = bank(s);
  assert.equal(b.over, "banked");
  assert.equal(b.score, s.launch + s.points);
  assert.equal(push(b), b);
});

test("crew moves each work once", () => {
  let s = push(push(begin(car("steady"), [crew("Pit Crew Tuning"), crew("Corner Specialist")], 5)));
  const heat = s.heat;
  s = playCrew(s, 0);
  assert.equal(s.heat, Math.max(0, heat - 25));
  assert.equal(playCrew(s, 0), s);
  s = playCrew(s, 1);
  const value = pushValue(s);
  assert.equal(value, s.perPush * 3 * 2);
  assert.equal(push(s).double, false);

  let t = begin(car("steady"), [crew("Underdog Boost"), crew("Telemetry & ESC")], 6);
  const full = heatRange(t);
  t = playCrew(t, 0);
  assert.deepEqual(heatRange(t), [Math.ceil(full[0] / 2), Math.ceil(full[1] / 2)]);
  t = playCrew(t, 1);
  assert.equal(t.peek, true);
  assert.equal(spinChance(t), riskAt(t, t.heat + nextHeat(t)));
  assert.equal(push(t).heat, nextHeat(t));

  let j = push(push(begin(car("steady"), [crew("Judge Favor")], 7)));
  const pts = j.points;
  assert.equal(playCrew(j, 0).points, pts + Math.floor(pts / 4));
});

test("Safety net catches exactly one spin", () => {
  const s = playCrew(begin(car("steady"), [crew("Debuff Shield")], 1), 0);
  const hot = { ...s, push: 4, heat: s.limit - 1 };
  const caught = push(hot);
  assert.equal(caught.over, null);
  assert.equal(caught.heat, s.limit - 1);
  assert.equal(caught.points, hot.points);
  assert.equal(caught.net, false);
  assert.equal(push(caught).over, "spun");
});

test("abilities change the numbers and scale with tier", () => {
  for (let tier = 1; tier <= 5; tier++) {
    const b = tier - 1;
    assert.equal(begin(car("launch", undefined, tier), [], 1).launch, 32 + 3 * b);
    assert.equal(begin(car("steady", undefined, tier), [], 1).spread, Math.max(6, 20 - 2 - 2 * b));
    const c = push(begin(car("closer", undefined, tier), [], 1));
    assert.equal(bankValue(c), c.launch + Math.floor((c.points * (110 + 5 * b)) / 100));
  }
  const hunter = begin(car("hunter"), [], 1, 999);
  assert.equal(pushValue(hunter), Math.floor(18 * 1.1));
  assert.equal(pushValue(begin(car("hunter"), [], 1, 0)), 18);
  const home = begin(car("home"), [], 1);
  assert.deepEqual(heatRange(home), [1, 20]);
});

test("Countersteer lowers spin risk by tier", () => {
  const plain = begin(car("steady"), [], 1);
  for (let tier = 1; tier <= 5; tier++) {
    const g = begin(car("guard", undefined, tier), [], 1);
    const h = Math.round(g.limit * 0.7);
    assert.ok(Math.abs(riskAt(g, h) - riskAt(plain, h) * (1 - (20 + 5 * (tier - 1)) / 100)) < 1e-9);
    assert.equal(riskAt(g, g.limit), 1);
  }
});

test("the rival ghost is deterministic and always finishes", () => {
  const rival = car("closer");
  const a = ghost(rival, [crew("Pit Crew Tuning")], 42, 0.3);
  const b = ghost(rival, [crew("Pit Crew Tuning")], 42, 0.3);
  assert.deepEqual(a, b);
  assert.ok(a.over);
  assert.ok(a.score >= a.launch);
});
