import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const load = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } });
const { score, judge, resolve, start, route } = load("../src/tcg/tandem/rushRules.ts");
const { ABILITIES } = load("../src/tcg/car-abilities.ts");

const car = (talent, stats, tier) => ({
  id: talent + JSON.stringify(stats),
  name: talent,
  stats,
  talent: ABILITIES.find((a) => a.id === talent),
  image: "",
  loan: true,
  source: tier ? { installedAbility: { id: talent, tier } } : undefined,
});
const crew = (id, category) => ({ id, name: id, kind: "Crew", rule: "", effect: "", category });
const rival = car("steady", { drift: 1, accel: 1, grip: 1, steer: 1 });
// crew-27 adds +1 to every stat and +4 flat, giving the spec's 20/16/17/15 example car.
const judgeCrew = crew("crew-27-one-more-time", "Judge Favor");
const example = car("launch", { drift: 19, accel: 15, grip: 16, steer: 14 });

test("worked example reproduces the 88-point chain", () => {
  const first = score(example, judgeCrew, rival, 2, true, false, 0);
  assert.deepEqual(first.stats, { drift: 20, accel: 16, grip: 17, steer: 15 });
  assert.equal(first.window, 156);
  assert.equal(first.gold, 55);
  assert.equal(judge(55, first), "Perfect");
  assert.equal(judge(156, first), "Clean");
  assert.equal(judge(157, first), "Miss");
  const linked = resolve(start, first, "Perfect", false);
  assert.equal(linked.pot, 46);
  const clean30 = { ...first, clean: 30, next: 0 };
  assert.equal(resolve(linked, clean30, "Clean", true).safe, 88);
  const banked = resolve(start, first, "Perfect", true);
  assert.equal(resolve(banked, clean30, "Clean", true).safe, 76);
  const missed = resolve(linked, clean30, "Miss", true);
  assert.equal(missed.safe, 0);
  assert.equal(resolve(banked, clean30, "Miss", true).safe, 46);
});

test("contested line penalty is blocked by Guard and leftovers become style", () => {
  const plain = crew("none", "Pit Crew Tuning");
  const steady = car("steady", { drift: 10, accel: 10, grip: 10, steer: 10 }, 3);
  const open = score(steady, plain, rival, 2, false, false, 0);
  const clash = score(steady, plain, rival, 2, false, true, 0);
  // Steady Hands T3 gives 2 + 2 = 4 protection, exactly cancelling the 4-point clash.
  assert.equal(open.clean - clash.clean, 4);
  assert.match(clash.receipt, /Blocked 4/);
});

test("Boost primes the next corner and a missed source car primes nothing", () => {
  const plain = crew("none", "Pit Crew Tuning");
  const sw = car("switch", { drift: 10, accel: 10, grip: 10, steer: 10 }, 5);
  assert.equal(score(sw, plain, rival, 1, false, false, 0).next, 9);
  assert.equal(score(sw, plain, rival, 0, false, false, 0).next, 0);
  const home = car("home", { drift: 10, accel: 10, grip: 10, steer: 10 });
  assert.equal(score(home, plain, rival, 0, false, false, 0).next, 4);
  const p = score(home, plain, rival, 0, false, false, 0);
  const missed = resolve(start, p, "Miss", false);
  assert.equal(missed.boost, 0);
  assert.equal(missed.pot, 0);
});

test("transition corner tag matches printed chase specialists", () => {
  assert.equal(route[2].tag, "chase");
  const base = car("steady", { drift: 10, accel: 10, grip: 10, steer: 10 });
  const spec = score(base, crew("crew-30-twin-drift-sync", "Corner Specialist"), rival, 2, false, false, 0);
  assert.match(spec.receipt, /\+5 crew/);
});

test("stats are clamped to 1–50 and every tier raises the Hit bonus", () => {
  const plain = crew("none", "Pit Crew Tuning");
  for (let tier = 1; tier <= 5; tier++) {
    const c = car("closer", { drift: 60, accel: 0, grip: 10, steer: 10 }, tier);
    const s = score(c, plain, rival, 2, false, false, 0);
    assert.equal(s.stats.drift, 50);
    assert.equal(s.stats.accel, 1);
    assert.match(s.receipt, new RegExp("\\+" + (4 + tier) + " hit"));
  }
});
