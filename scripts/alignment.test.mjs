import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";
const load = createJiti(import.meta.url);
const {
  insideAngle,
  frontWheels,
  turnCentres,
  baseline,
  clamp,
  behaviour,
  limits,
} = load("../src/lib/alignment.ts");
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} ≉ ${b}`);
const flat = { ...baseline, frontToe: 0, frontCamber: 0, frontCaster: 0 };

test("Parallel steering turns both wheels equally", () => {
  near(insideAngle(30, 0), 30);
  near(insideAngle(-30, 0), -30);
});
test("Full Ackermann puts both wheel axes through one point on the rear axle", () => {
  const { steer } = frontWheels(
    { ...flat, ackermann: 100, steeringAngle: 30 },
    1,
  );
  assert.ok(steer.left > steer.right, "inside (left) wheel turns more");
  const c = turnCentres(steer);
  near(c.left, c.right, 0.05);
});
test("Reverse Ackermann turns the inside wheel less, and pro turns it more", () => {
  assert.ok(insideAngle(30, -50) < 30);
  assert.ok(insideAngle(30, 50) > 30);
  for (const k of [-100, 100])
    for (const a of [0, 45, 89, 90]) {
      const i = insideAngle(a, k);
      assert.ok(i >= 0 && i <= 90, `${k}% at ${a}° gave ${i}`);
    }
});
test("Toe-in points both wheels towards the centre line when straight", () => {
  const { steer } = frontWheels({ ...flat, frontToe: 2 }, 0);
  near(steer.left, -2);
  near(steer.right, 2);
});
test("Caster adds negative camber to the outside wheel and positive to the inside", () => {
  for (const input of [1, -1]) {
    const { camber } = frontWheels(
      { ...flat, frontCamber: -5, frontCaster: 10 },
      input,
    );
    const [outside, inside] =
      input > 0 ? [camber.right, camber.left] : [camber.left, camber.right];
    assert.ok(outside < -5 && inside > -5, JSON.stringify(camber));
  }
  const none = frontWheels(
    { ...flat, frontCamber: -5, frontCaster: 0 },
    1,
  ).camber;
  near(none.left, -5);
  near(none.right, -5);
});
test("Values snap to the setup form's steps and ranges", () => {
  for (const key of ["frontCamber", "rearCamber", "frontToe", "rearToe"]) {
    for (const angle of [-20, -0.5, 0, 0.5, 20]) {
      assert.equal(clamp(key, angle), angle);
    }
    assert.equal(clamp(key, -21), -20);
    assert.equal(clamp(key, 21), 20);
  }
  assert.equal(clamp("frontToe", 1.26), 1.5);
  assert.equal(clamp("ackermann", 42), 40);
});
test("Every setting has guidance across its whole range", () => {
  for (const key of Object.keys(limits)) {
    const [min, max] = limits[key];
    for (const v of [min, (min + max) / 2, max]) {
      const note = behaviour({ ...baseline, [key]: v })[key];
      assert.ok(note.title && note.text.length > 20, key);
    }
  }
});

const { chassisState, squat, shockSoftness, still } = load(
  "../src/lib/alignment.ts",
);
test("At rest every corner sits at static camber and toe", () => {
  const { corners, pitch, roll } = chassisState(baseline, still);
  near(corners.rl.camber, baseline.rearCamber);
  near(corners.rl.heading, -baseline.rearToe);
  near(corners.rr.heading, baseline.rearToe);
  near(corners.fl.heading, -baseline.frontToe);
  near(pitch, 0);
  near(roll, 0);
});
test("Anti-squat squats less than pro-squat, and laid-down shocks squat more", () => {
  assert.ok(
    squat({ ...baseline, antiSquat: 3 }, 1) <
      squat({ ...baseline, antiSquat: -3 }, 1),
  );
  assert.ok(
    squat({ ...baseline, rearShockAngle: 40 }, 1) >
      squat({ ...baseline, rearShockAngle: 0 }, 1),
  );
  near(shockSoftness(0), 1);
  const s = chassisState(baseline, { ...still, throttle: 1 });
  assert.ok(s.pitch < 0, "throttle lifts the nose");
});
test("Cornering load compresses the outside and rolls the chassis that way", () => {
  const s = chassisState(baseline, { ...still, roll: 1 });
  assert.ok(s.corners.fr.compression > 0 && s.corners.fl.compression < 0);
  assert.ok(s.roll > 0);
});
test("Active camber and toe follow compression", () => {
  const a = {
    ...baseline,
    frontCaster: 0,
    frontCamberGain: -2,
    rearCamberGain: -2,
    rearToeGain: 2,
  };
  const { corners } = chassisState(a, { ...still, bump: 1 });
  near(corners.fl.compression, 5);
  near(corners.fl.camber, a.frontCamber - 2);
  near(corners.rr.camber, a.rearCamber - 2);
  near(corners.rr.heading, a.rearToe + 2);
  near(corners.rl.heading, -(a.rearToe + 2));
});
test("Front bump steer changes toe symmetrically without changing rear geometry", () => {
  const a = { ...baseline, frontToeGain: 2 };
  const bump = chassisState(a, { ...still, bump: 1 }).corners;
  near(bump.fl.heading, -a.frontToe - 2);
  near(bump.fr.heading, a.frontToe + 2);
  near(bump.rl.heading, -a.rearToe - a.rearToeGain);
  near(chassisState(a, still).corners.fl.camber, a.frontCamber);
});
test("Both axles resist a shared roll moment", () => {
  const sim = (frontShockAngle) =>
    chassisState(
      { ...baseline, frontShockAngle, rearShockAngle: 0 },
      { ...still, roll: 0.5 },
    ).corners;
  near(sim(0).fr.compression, 2);
  near(sim(45).fr.compression, (2 * 2) / 1.5);
  near(sim(45).rr.compression, sim(45).fr.compression);
});
test("Lower eye moves keep the upper fixed and redistribute roll stiffness", () => {
  const { adjustMount, shockMount, springBalance } = load(
    "../src/lib/alignment.ts",
  );
  for (const front of [true, false]) {
    const key = front ? "frontShockLower" : "rearShockLower";
    const angle = front ? "frontShockAngle" : "rearShockAngle";
    const a = adjustMount(baseline, key, 85);
    assert.equal(a[key], 85);
    assert.ok(
      Math.abs(
        shockMount(front, 190, 85, a[angle]).top -
          shockMount(front, 190, 72, baseline[angle]).top,
      ) < 0.001,
    );
    assert.equal(
      springBalance(a).frontShare > springBalance(baseline).frontShare,
      front,
    );
    const turn = { ...still, roll: 0.35 };
    assert.ok(chassisState(a, turn).roll < chassisState(baseline, turn).roll);
    assert.notEqual(
      chassisState(a, turn).corners.rr.toe,
      chassisState(baseline, turn).corners.rr.toe,
    );
    if (!front) assert.ok(squat(a, 1) < squat(baseline, 1));
  }
});
test("Toe readouts stay independent of steering and match the loaded wheel heading", () => {
  const a = { ...baseline, frontToeGain: 1.5 };
  const load = { ...still, input: 0.7, bump: 1 };
  const c = chassisState(a, load).corners,
    steer = frontWheels({ ...a, frontToe: 0 }, load.input).steer;
  near(c.fl.toe, a.frontToe + 1.5);
  near(c.fl.heading, steer.left - c.fl.toe);
  near(c.fr.heading, steer.right + c.fr.toe);
  near(c.rl.toe, -c.rl.heading);
  near(c.rr.toe, c.rr.heading);
});

test("Parallel steering reference matches zero Ackermann at the same load and toe", () => {
  for (const input of [-0.8, 0, 0.8]) {
    const load = { ...still, input, roll: 0.4 };
    const a = { ...baseline, frontToeGain: 1, ackermann: 60 };
    const live = chassisState(a, load);
    const zero = chassisState({ ...a, ackermann: 0 }, load);
    near(live.parallelSteer - live.corners.fl.toe, zero.corners.fl.heading);
    near(live.parallelSteer + live.corners.fr.toe, zero.corners.fr.heading);
  }
});
test("Shock bench follows wheel rate and gains, including zero gain", () => {
  const { benchWheels } = load("../src/lib/alignment.ts");
  const a = {
    ...baseline,
    frontShockAngle: 0,
    frontToeGain: 0,
    frontCamberGain: -2,
  };
  const upright = benchWheels(a, 0.5);
  const angled = benchWheels({ ...a, frontShockAngle: 45 }, 0.5);
  near(upright.fl.compression, 2);
  near(angled.fl.compression, 4);
  near(angled.fl.toe, a.frontToe);
  near(angled.fr.camber, a.frontCamber - 1.6);
  assert.deepEqual(angled.rr, upright.rr);
  assert.deepEqual(benchWheels(a, 0), chassisState(a, still).corners);
});
test("Pro-squat changes rear toe and camber under power only", () => {
  const sim = (antiSquat, throttle) =>
    chassisState({ ...baseline, antiSquat }, { ...still, throttle }).corners;
  assert.deepEqual(sim(-2, 0), sim(2, 0));
  const pro = sim(-2, 0.6),
    anti = sim(2, 0.6);
  for (const k of ["rl", "rr"]) {
    assert.ok(pro[k].compression > anti[k].compression);
    assert.ok(pro[k].toe > anti[k].toe);
    assert.ok(pro[k].camber < anti[k].camber);
  }
  assert.deepEqual(pro.fl, anti.fl);
});
test("Rear arm height couples camber and toe through the trailing pickup", () => {
  const { rearAlignment } = load("../src/lib/alignment.ts");
  const moved = { ...baseline, rearUpperHeight: 3 };
  const normal = rearAlignment(baseline, 5),
    raised = rearAlignment(moved, 5);
  near(raised.camber, normal.camber + 0.64, 0.02);
  assert.ok(raised.toe < normal.toe);
  assert.ok(
    rearAlignment(moved, -4).camber < rearAlignment(baseline, -4).camber,
  );
  near(
    rearAlignment({ ...moved, rearToePickup: 0 }, 5).toe,
    rearAlignment({ ...baseline, rearToePickup: 0 }, 5).toe,
  );
  const tie = rearAlignment({ ...baseline, rearToeHeight: 2 }, 5);
  near(tie.camber, normal.camber);
  assert.ok(tie.toe > normal.toe);
});
test("Rear links preserve ride height angles and apply the same geometry on the bench and chassis", () => {
  const { rearAlignment, benchWheels } = load("../src/lib/alignment.ts");
  const a = {
    ...baseline,
    rearUpperOffset: 4,
    rearUpperHeight: -3,
    rearToeHeight: 1,
    rearToePickup: 16,
  };
  assert.deepEqual(rearAlignment(a, 0), {
    toe: a.rearToe,
    camber: a.rearCamber,
  });
  for (const c of [
    benchWheels(a, 0.8),
    chassisState(a, { ...still, roll: 0.4, throttle: 0.7 }).corners,
  ]) {
    for (const w of [c.rl, c.rr]) {
      const ref = rearAlignment(a, w.compression);
      near(w.toe, ref.toe);
      near(w.camber, ref.camber);
    }
    near(c.rl.heading, -c.rl.toe);
    near(c.rr.heading, c.rr.toe);
  }
});
