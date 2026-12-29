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
const { carSetup } = await import("../src/tcg/drift-pro/upgrades.ts");
const { DriftSim } = await import("../src/tcg/drift-pro/sim.ts");
const { newCar, carMotion, stepCar } =
  await import("../src/tcg/drift-pro/physics.ts");
const { districts, collideCity, limit } =
  await import("../src/tcg/drift-pro/city.ts");
const { buildTrack, ARENA_TRACK } =
  await import("../src/tcg/drift-pro/track.ts");
const track = buildTrack(ARENA_TRACK);
const free = { ...track, freeRoam: true };
const idle = { steer: 0, brake: 0, throttle: 0 };
const stats = { accel: 8, steer: 8, grip: 8, drift: 8 };
const setup = carSetup(stats);
for (const [name, tune] of [
  ["stock", setup],
  ["upgraded", carSetup(stats, { engine: 5, angleKit: 5, gyro: 5, tyres: 5 })],
]) {
  test(
    name + " can sustain and recover from a powered slide in both directions",
    () => {
      for (const steer of [-1, 1]) {
        const car = newCar(0, 0, 0);
        for (let i = 0; i < 840; i++) {
          stepCar(
            car,
            {
              steer: i > 360 ? steer : 0,
              brake: 0,
              throttle: 1,
              handbrake: i > 390 && i < 419,
            },
            tune,
          );
          if (i > 480) {
            const angle = (-steer * carMotion(car).slip * 180) / Math.PI;
            assert.ok(angle > 12 && angle < 65, String(angle));
          }
        }
        for (let i = 0; i < 240; i++) stepCar(car, idle, tune);
        assert.ok(Math.abs(carMotion(car).slip) < 0.05);
      }
    },
  );
}
test("roam has no timeout or idle distance, timed tracks expire", () => {
  for (const t of [track, free]) {
    const sim = new DriftSim(t, setup);
    for (let i = 0; i < (track.def.startTime + 5) * 120; i++) sim.step(idle);
    assert.equal(sim.over, !t.freeRoam);
    if (t.freeRoam) assert.equal(sim.progress, 0);
  }
});
test("travel clears combo, keeps banked score and adds no distance", () => {
  const sim = new DriftSim(free, setup);
  sim.chain = 250;
  sim.bank();
  for (const [i, d] of districts.entries()) {
    sim.chain = 100;
    sim.comboTime = 4;
    sim.travel(i);
    assert.equal(sim.totals.score, 250);
    assert.equal(sim.chain + sim.comboTime, 0);
    assert.equal(sim.progress, 0);
    sim.step(idle);
    assert.deepEqual([sim.car.x, sim.car.z], [d.x, d.z]);
  }
});
test("walls and plaza islands stop high speed impacts", () => {
  for (const [x, z, end] of [
    [0, limit - 3, limit],
    [70, 58, 61.5],
  ]) {
    const car = newCar(x, z, 0);
    car.vz = 75;
    let hit = 0;
    for (let i = 0; i < 20; i++) {
      stepCar(car, idle, setup);
      hit = Math.max(hit, collideCity(car));
      assert.ok(car.z <= end - 2.3);
    }
    assert.ok(hit > 60);
  }
});
const { freeTrack } = await import("../src/tcg/drift-pro/track.ts");
const { motors } = await import("../src/tcg/drift-pro/motor.ts");
const { lot } = await import("../src/tcg/drift-pro/fleet.ts");
test("every garage car has its own motor profile", () => {
  const profiles = lot.map((c) => motors[c.body]);
  assert.ok(profiles.every(Boolean));
  assert.equal(
    new Set(profiles.map((p) => JSON.stringify(p))).size,
    lot.length,
  );
});
test("Tokyo spawns and Cedar Pass resets are safe and untimed", () => {
  for (const place of [1, 2]) {
    const t = freeTrack(place);
    const sim = new DriftSim(t, setup);
    for (let i = 0; i < districts.length; i++) {
      sim.travel(i);
      const { x, z } = sim.car;
      sim.step(idle);
      assert.deepEqual([sim.car.x, sim.car.z], [x, z]);
    }
    for (let i = 0; i < 2400; i++) sim.step({ ...idle, throttle: 1 });
    assert.ok(!sim.over && sim.progress > 100);
    if (t.mountain) {
      assert.ok(sim.totals.wallHits > 0);
      sim.travel();
      assert.equal(sim.fix.d, 0);
      assert.ok(t.length > 1500);
    }
  }
});
const { tune } = await import("../src/tcg/drift-pro/fleet.ts");
const { NO_PARTS } = await import("../src/tcg/drift-pro/upgrades.ts");
test("restored E30 launch and braking stay near the 1988 M3 road test", () => {
  // https://www.caranddriver.com/reviews/a15140693/1988-bmw-m3-road-test-review/
  const setup = tune(
    lot.findIndex((c) => c.body === "e30"),
    7,
    NO_PARTS,
  );
  const car = newCar(0, 0, 0);
  let ticks = 0;
  while (car.vz < 26.8224 && ticks < 1200) {
    stepCar(car, { ...idle, throttle: 1 }, setup);
    ticks++;
  }
  assert.ok(Math.abs(ticks / 120 - 6.9) < 0.5);
  const braking = newCar(0, 0, 0);
  braking.vz = 31.2928;
  for (let i = 0; i < 720 && braking.vz > 0.8; i++)
    stepCar(braking, { ...idle, brake: 1 }, setup);
  assert.ok(Math.abs(braking.z / 0.3048 - 179) < 8);
});
test("every worn build can link opposite slides and recover on lift", () => {
  for (const [i, spec] of lot.entries()) {
    const setup = tune(i, 0, NO_PARTS),
      car = newCar(0, 0, 0);
    car.vz = 16;
    for (let k = 0; k < 720; k++) {
      stepCar(
        car,
        {
          steer: k < 240 ? 1 : k < 480 ? -1 : 0,
          throttle: k < 480 ? 1 : 0.1,
          brake: 0,
          handbrake: k >= 30 && k < 60,
        },
        setup,
      );
      const angle = (carMotion(car).slip * 180) / Math.PI;
      if (k === 239) assert.ok(angle < -15, spec.name);
      if (k === 479) assert.ok(angle > 15, spec.name);
      if (k === 719) assert.ok(Math.abs(angle) < 3, spec.name);
    }
  }
});

test("assists preserve normal turn-in before a slide in either direction", () => {
  const index = lot.findIndex((c) => c.body === "ae86");
  for (const direction of [-1, 1]) {
    const turn = (assist) => {
      const setup = tune(index, 0, NO_PARTS);
      setup.gyro *= assist;
      setup.guard *= assist;
      setup.stabiliser *= assist;
      const car = newCar(0, 0, 0);
      car.vz = 16;
      for (let tick = 0; tick < 240; tick++) {
        stepCar(
          car,
          { ...idle, steer: direction * 0.22, throttle: 0.5 },
          setup,
        );
      }
      return direction * Math.atan2(car.vx, car.vz);
    };
    const manual = turn(0);
    assert.ok(manual > 0.55);
    for (const assist of [0.45, 1])
      assert.ok(Math.abs(turn(assist) - manual) < 0.02);
  }
});

test("Tokyo keeps the left lane open and the station forecourt solid", () => {
  const sim = new DriftSim(freeTrack(1), setup);
  assert.ok(sim.car.x < 0);
  for (let z = -100; z <= 180; z++) {
    const c = newCar(-3, z, 0);
    c.vz = 20;
    assert.equal(collideCity(c, true), 0);
    assert.deepEqual([c.x, c.z], [-3, z]);
  }
  const car = newCar(-44, 15, 0);
  car.vz = 16;
  assert.ok(collideCity(car, true) > 0);
  assert.ok(car.vz < 0);
});
