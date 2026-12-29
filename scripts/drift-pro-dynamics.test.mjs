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
const { newCar, stepCar } = await import("../src/tcg/drift-pro/physics.ts");
const { lot, tune } = await import("../src/tcg/drift-pro/fleet.ts");
const { NO_PARTS } = await import("../src/tcg/drift-pro/upgrades.ts");
const { motors } = await import("../src/tcg/drift-pro/motor.ts");
const gas = { throttle: 1, brake: 0, steer: 0 };
const m4 = tune(
  lot.findIndex((c) => c.body === "m4"),
  7,
  NO_PARTS,
);

test("each car shifts up under load, settles at lower RPM and downshifts when braking", () => {
  for (const [index, spec] of lot.entries()) {
    const setup = tune(index, 7, NO_PARTS);
    const c = newCar(0, 0, 0, setup);
    assert.equal(c.redline, motors[spec.body].redline, spec.name);
    let ticks = 0;
    while (c.gear === 1 && ticks++ < 1200) stepCar(c, gas, setup);
    assert.equal(c.gear, 2, spec.name);
    assert.ok(c.shiftTime > 0);
    const before = c.rpm;
    for (let i = 0; i < 36; i++) {
      stepCar(c, gas, setup);
      assert.ok(c.rpm <= c.redline);
    }
    assert.equal(c.shiftTime, 0);
    assert.ok(c.rpm < before * 0.92, spec.name);
    for (let k = 0; k < 360 && c.gear > 1; k++)
      stepCar(c, { ...gas, brake: 1, throttle: 0 }, setup);
    assert.equal(c.gear, 1, spec.name);
  }
});

test("limited-slip torque is biased to the outside rear wheel under load and respects its 3:1 limit", () => {
  for (const dir of [-1, 1]) {
    const c = newCar(0, 0, 0, m4);
    c.vz = 14;
    for (let i = 0; i < 120; i++) stepCar(c, { ...gas, steer: 0.75 * dir }, m4);
    const [fl, fr, rl, rr] = c.wheelLoad;
    assert.ok(Math.abs(fl + fr + rl + rr - m4.chassis.mass * 9.81) < 0.001);
    assert.ok((fl - fr) * dir > 0 && (rl - rr) * dir > 0);
    const [left, right] = c.wheelDrive;
    assert.ok((left - right) * dir > 0);
    assert.ok(Math.max(left, right) <= Math.min(left, right) * 3 + 0.001);
    assert.ok((c.wheelSpeed[0] - c.wheelSpeed[1]) * dir > 0);
  }
});

test("rear wheelspin builds under power, decays on lift, and stops with the handbrake", () => {
  const c = newCar(0, 0, 0, m4);
  c.vz = 10;
  for (let i = 0; i < 80; i++) stepCar(c, gas, m4);
  const peak = c.wheelspin;
  assert.ok(peak > 0.35);
  assert.ok(c.wheelSpeed[2] > c.wheelSpeed[0]);
  for (let i = 0; i < 48; i++) stepCar(c, { ...gas, throttle: 0 }, m4);
  assert.ok(c.wheelspin < peak * 0.1);
  for (let i = 0; i < 22; i++) stepCar(c, { ...gas, handbrake: true }, m4);
  assert.ok(c.wheelSpeed[0] > 0);
  assert.equal(c.wheelSpeed[2], 0);
  assert.equal(c.wheelSpeed[3], 0);
  assert.deepEqual(c.wheelDrive, [0, 0]);
});

test("reverse turns all four tyres backwards and forward gear takes over on throttle", () => {
  const c = newCar(0, 0, 0, m4);
  for (let i = 0; i < 120; i++)
    stepCar(c, { ...gas, brake: 1, throttle: 0 }, m4);
  assert.equal(c.gear, -1);
  assert.ok(c.wheelSpeed.every((v) => v < 0));
  for (let i = 0; i < 240; i++) stepCar(c, gas, m4);
  assert.equal(c.gear, 1);
  assert.ok(c.wheelSpeed.every((v) => v > 0));
});

test("tyre forces mirror through left and right turns and sprung load settles", () => {
  const pair = [newCar(0, 0, 0, m4), newCar(0, 0, 0, m4)];
  for (const c of pair) c.vz = 16;
  for (let i = 0; i < 100; i++) {
    for (const [j, c] of pair.entries())
      stepCar(c, { ...gas, steer: j ? 0.45 : -0.45, throttle: 0.4 }, m4);
  }
  const [left, right] = pair;
  assert.ok(Math.abs(left.wheelLateral[0] - left.wheelLateral[1]) > 1);
  for (let i = 0; i < 4; i++)
    assert.ok(
      Math.abs(left.wheelLateral[i] + right.wheelLateral[i ^ 1]) < 0.01,
    );
  const c = newCar(0, 0, 0, m4);
  c.vz = 20;
  for (let i = 0; i < 50; i++)
    stepCar(c, { steer: 0, throttle: 0, brake: 1 }, m4);
  assert.ok(c.ax < -5);
  for (let i = 0; i < 180; i++)
    stepCar(c, { steer: 0, throttle: 0, brake: 0 }, m4);
  assert.ok(Math.abs(c.pitchRate) < 0.25 && Math.abs(c.ax) < 1);
});
