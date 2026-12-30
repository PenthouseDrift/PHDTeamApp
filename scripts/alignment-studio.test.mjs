import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
});
const { baseline, limits, chassisState, stockSize } = load(
  "../src/lib/alignment.ts",
);
const { loadAt, stages, valid, order, tips } = load(
  "../src/components/cars/alignment/run.ts",
);
test("All settings have inputs and track guidance", () => {
  assert.deepEqual([...order].sort(), Object.keys(limits).sort());
  for (const k of order) {
    assert.ok(tips[k]);
    assert.ok(valid(k, String(baseline[k])));
    assert.equal(valid(k, ""), false);
    assert.equal(valid(k, String(limits[k][1] + 1)), false);
  }
});
test("Scrubbing lands on each phase without changing the original setup", () => {
  const setup = Object.freeze({ ...baseline, frontCaster: 9 });
  for (const [i, s] of stages.entries()) assert.deepEqual(loadAt(i), s.load);
  for (let i = 0; i < 5; i += 0.05) {
    const pose = chassisState(setup, loadAt(i));
    assert.ok(
      Object.values(pose.corners).every((c) =>
        Object.values(c).every(Number.isFinite),
      ),
    );
  }
  assert.ok(loadAt(2).input * loadAt(2).roll < 0);
  assert.equal(setup.frontCaster, 9);
});
test("Wheelbase and track affect steering, pitch and roll", () => {
  const a = { ...baseline, ackermann: 100 };
  const load = { input: 0.35, bump: 0, roll: 0.5, throttle: 0.6 };
  const ref = chassisState(a, load);
  const wide = chassisState(a, load, {
    ...stockSize,
    frontTrackWidth: 205,
    rearTrackWidth: 205,
  });
  assert.ok(wide.roll < ref.roll);
  assert.ok(wide.corners.fl.heading > ref.corners.fl.heading);
  assert.ok(
    Math.abs(chassisState(a, load, { ...stockSize, wheelbase: 290 }).pitch) <
      Math.abs(ref.pitch),
  );
});
