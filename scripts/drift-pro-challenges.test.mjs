import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
registerHooks({
  resolve(s, ctx, next) {
    return next(
      (s.startsWith("./") || s.startsWith("../")) && !/\.[jt]s$/.test(s)
        ? s + ".ts"
        : s,
      ctx,
    );
  },
});
const { ChallengeRun } = await import("../src/tcg/drift-pro/challenges.ts");
const { freeTrack, buildTrack, ARENA_TRACK } =
  await import("../src/tcg/drift-pro/track.ts");
const { DriftSim } = await import("../src/tcg/drift-pro/sim.ts");
const { STEP } = await import("../src/tcg/drift-pro/physics.ts");
const { carSetup } = await import("../src/tcg/drift-pro/upgrades.ts");

function session(place) {
  const track = place === -1 ? buildTrack(ARENA_TRACK) : freeTrack(place);
  const run = new ChallengeRun(track);
  const sim = new DriftSim(
    track,
    carSetup({ accel: 10, grip: 10, steer: 10, drift: 10 }),
  );
  // Feed controlled snapshots for exact duration, direction and location boundaries.
  function slide(seconds, angle = 30, speed = 18) {
    sim.car.vx = speed * Math.sin((angle * Math.PI) / 180);
    sim.car.vz = speed * Math.cos((angle * Math.PI) / 180);
    sim.angle = Math.abs(angle);
    sim.drifting = sim.angle >= 12 && speed >= 6;
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      sim.time += STEP;
      run.update(sim);
    }
  }
  return { track, sim, run, slide };
}

test("timed circuits ignore free roam bonuses", () => {
  const { run, slide } = session(-1);
  slide(5);
  assert.equal(run.hud, "");
  assert.equal(run.bonus, 0);
});

test("stops, penalties and fast travel break holds", () => {
  const { run, slide, sim } = session(0);
  slide(0.9);
  slide(0.1, 0);
  slide(0.8);
  sim.totals.penalties += 150;
  slide(0.8);
  sim.travel(2);
  run.resetChain();
  slide(0.8);
  assert.equal(run.completed, 0);
  slide(0.2);
  assert.equal(run.bonus, 150);
  assert.equal(sim.totals.score, 0);
});

test("Pulse requires deliberate linked drifts and a sustained high-angle finish", () => {
  const { run, slide } = session(0);
  slide(1);
  slide(0.5);
  slide(1.3, 0);
  slide(0.5, -30);
  assert.equal(run.completed, 1);
  slide(0.15, 0);
  slide(0.2);
  assert.equal(run.completed, 1);
  slide(0.25);
  assert.equal(run.bonus, 450);
  slide(2, 21);
  slide(2, 85);
  assert.equal(run.completed, 2);
  slide(1.5, 28);
  assert.equal(run.completed, run.total);
  run.resetChain();
  slide(20);
  assert.equal(run.bonus, 950);
});

test("Tokyo requires distinct junctions and a fast drift", () => {
  const { run, slide, sim } = session(1);
  slide(1);
  sim.car.z = 0;
  slide(0.5);
  sim.car.z = 60;
  slide(1);
  sim.car.z = 0;
  slide(1);
  assert.match(run.hud, /junctions .*1\/2/);
  sim.car.z = 140;
  slide(0.4);
  assert.equal(run.completed, 2);
  slide(2, 27, 16);
  assert.equal(run.completed, 2);
  slide(1, 27, 17);
  assert.equal(run.bonus, 950);
});

test("Cedar counts separate hairpins and net distance within one bend", () => {
  const { run, slide, sim, track } = session(2);
  function at(i) {
    sim.fix = { i, s: track.samples[i].s, d: 0 };
  }
  slide(1);
  const first = track.samples.findIndex((p) => p.k > 0);
  const second = track.samples.findIndex((p) => p.k < 0);
  at(first);
  slide(0.5);
  at(first + 40);
  slide(0.5);
  assert.equal(run.completed, 1);
  at(second);
  slide(0.4);
  assert.equal(run.completed, 2);
  for (let i = 0; i < 30; i++) {
    at(second + (i % 10));
    slide(0.07);
  }
  assert.equal(run.completed, 2);
  for (let i = 10; i <= 22; i++) {
    at(second + i);
    slide(0.07);
  }
  assert.equal(run.completed, 3);
});

test("an actual assisted free roam slide earns a challenge", () => {
  const { run, sim } = session(0);
  sim.car.vz = 16;
  for (let i = 0; i < 300; i++) {
    sim.step({ steer: 1, throttle: 1, brake: 0, handbrake: i >= 30 && i < 60 });
    run.update(sim);
  }
  assert.equal(run.bonus, 150);
});

test("challenge bonuses enter the final score and payout once", async () => {
  const { reward } = await import("../src/tcg/drift-pro/garage.ts");
  const { sim, run, slide } = session(0);
  const baseline = reward(sim);
  slide(1);
  const summary = reward(sim, run);
  assert.equal(summary.score, baseline.score + 150);
  assert.equal(summary.completed, 1);
  assert.equal(summary.xp, baseline.xp + 6);
  assert.ok(summary.points > baseline.points);
  assert.deepEqual(reward(sim, run), summary);
  assert.deepEqual(reward(sim), baseline);
});
