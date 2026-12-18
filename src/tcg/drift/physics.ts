/**
 * Drift Run car physics: a two-axle ("bicycle") car model with real tyre slip, so a drift comes from the throttle, the brakes
 * and the steering, not from a canned animation. The rear wheels drive. Pushing the rear tyres with power, or lifting the
 * weight off them with the brakes, uses up their grip, and the tail steps out. Counter-steer and throttle hold the angle.
 *
 * It runs at a fixed step (STEP seconds) and only uses plain arithmetic, so the same inputs always give the same run. That lets
 * the server replay a run later to check its score.
 */
import { datan2, dcos, dhypot, dsin, dtan } from "./dmath";
import type { CarSetup } from "./upgrades";

export const STEP = 1 / 120;

/** The car's body, for collisions and drawing (metres). */
export const CAR_HALF_WIDTH = 0.95;
export const CAR_HALF_LENGTH = 2.2;

const MASS = 1250;
const INERTIA = 1650;
/** Centre of mass to the front and rear axles, and its height. */
const CG_FRONT = 1.15;
const CG_REAR = 1.35;
const WHEELBASE = CG_FRONT + CG_REAR;
const CG_HEIGHT = 0.5;
const G = 9.81;
const CORNER_FRONT = 95_000;
const CORNER_REAR = 115_000;
const AIR_DRAG = 1.25;
const ROLLING = 45;
/** The rear tyres can only put down this share of their grip as drive (the rest spins up into smoke). */
const DRIVE_SHARE = 0.92;
const BRAKE_FRONT_SHARE = 0.62;
const REVERSE_FORCE = 3_200;
const REVERSE_TOP = 7;

export interface CarInput {
  /** -1 full left to 1 full right. */
  steer: number;
  /** 0 to 1. */
  throttle: number;
  /** 0 to 1. Held at a standstill, it reverses. */
  brake: number;
}

export interface CarState {
  x: number;
  z: number;
  /** Heading: 0 drives toward +z, positive turns right (toward +x). */
  h: number;
  /** World velocity. */
  vx: number;
  vz: number;
  /** Yaw rate, positive turning right. */
  w: number;
  /** Front wheel angle now (radians), and the throttle after it has ramped. */
  steer: number;
  throttle: number;
  /** Smoothed forward acceleration, for the weight moving front to back. */
  ax: number;
  /** Rear wheel slip this step, 0 to 1: how hard the rear tyres are sliding (for smoke and sound). */
  rearSlide: number;
  /** The slip angle last step, so the stabiliser can see how fast it is changing. */
  beta: number;
}

export function newCar(x: number, z: number, h: number): CarState {
  return { x, z, h, vx: 0, vz: 0, w: 0, steer: 0, throttle: 0, ax: 0, rearSlide: 0, beta: 0 };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Speed and the slip angle: how far the direction of travel is from where the car points (radians, positive = moving to its right). */
export function carMotion(c: CarState): { speed: number; forward: number; lateral: number; slip: number } {
  const fx = dsin(c.h);
  const fz = dcos(c.h);
  const forward = c.vx * fx + c.vz * fz;
  const lateral = c.vx * fz - c.vz * fx;
  const speed = dhypot(c.vx, c.vz);
  const slip = speed > 1.5 ? datan2(lateral, Math.max(0.01, Math.abs(forward)) * Math.sign(forward || 1)) : 0;
  return { speed, forward, lateral, slip };
}

/** Advance the car one fixed step. Changes `c` in place. */
export function stepCar(c: CarState, input: CarInput, setup: CarSetup, dt = STEP): void {
  const fx = dsin(c.h);
  const fz = dcos(c.h);
  // Right-hand side of the car.
  const rx = fz;
  const rz = -fx;
  let vx = c.vx * fx + c.vz * fz; // forward speed
  let vy = c.vx * rx + c.vz * rz; // sideways speed, to the right
  const speed = dhypot(vx, vy);

  // Throttle ramps up and down a little, so a tap feathers it.
  const thrTarget = clamp(input.throttle, 0, 1);
  c.throttle += clamp(thrTarget - c.throttle, -8 * dt, 5 * dt);
  const brake = clamp(input.brake, 0, 1);

  // Steering: the stick sets the target angle, the wheels turn toward it at the car's steering speed. The gyro adds
  // counter-steer by pointing the front wheels along the slide.
  const beta = speed > 3 ? datan2(vy, Math.abs(vx)) : 0;
  const assist = speed > 3 ? setup.gyro * clamp(beta, -setup.lock, setup.lock) : 0;
  // Sideways, the stick has less say (the gyro is doing the catching), so holding it into the corner adjusts the angle
  // rather than scrubbing the front tyres.
  const authority = 1 - 0.45 * Math.min(1, Math.abs(beta) / 0.45);
  const steerTarget = clamp(clamp(input.steer, -1, 1) * setup.lock * authority + assist, -setup.lock, setup.lock);
  c.steer += clamp(steerTarget - c.steer, -setup.steerRate * dt, setup.steerRate * dt);
  const delta = c.steer;

  // Weight moves forward under braking (the rear goes light) and back under power.
  const transfer = (MASS * c.ax * CG_HEIGHT) / WHEELBASE;
  const loadF = Math.max(800, (MASS * G * CG_REAR) / WHEELBASE - transfer);
  const loadR = Math.max(800, (MASS * G * CG_FRONT) / WHEELBASE + transfer);
  const gripF = setup.mu * loadF;
  const gripR = setup.mu * loadR;

  // Drive and brakes.
  let driveR = 0;
  let brakeF = 0;
  let brakeR = 0;
  const reversing = brake > 0.4 && thrTarget < 0.05 && vx < 0.8;
  if (reversing) {
    driveR = vx > -REVERSE_TOP ? -REVERSE_FORCE * brake : 0;
  } else {
    const engine = c.throttle * Math.min(setup.maxDrive, setup.power / Math.max(1, Math.abs(vx)));
    driveR = Math.min(engine, DRIVE_SHARE * gripR);
    if (brake > 0 && Math.abs(vx) > 0.2) {
      const total = brake * 0.95 * setup.mu * MASS * G;
      const dir = -Math.sign(vx);
      // Braking in a straight line uses all four wheels. Braking with the stick turned works like a handbrake: it is mostly
      // the rear wheels, so the tail steps out to start a drift.
      const turned = Math.min(1, Math.abs(input.steer));
      const frontShare = BRAKE_FRONT_SHARE * (1 - turned) + 0.12 * turned;
      brakeF = dir * Math.min(total * frontShare, gripF * 0.95);
      brakeR = dir * Math.min(total * (1 - frontShare), gripR * 0.98);
    }
  }
  const longR = driveR + brakeR;
  const longF = brakeF;

  // Grip left over for cornering after the drive and brakes have taken their share (the friction circle).
  const latCapF = Math.sqrt(Math.max(0, gripF * gripF - longF * longF));
  const latCapR = Math.sqrt(Math.max(0, gripR * gripR - longR * longR));

  // Tyre slip angles. Below walking pace the angles mean little, so the speed under them is held up.
  const vxa = Math.max(3, Math.abs(vx));
  const sgn = vx >= 0 ? 1 : -1;
  const slipF = datan2(vy + CG_FRONT * c.w, vxa) - delta * sgn;
  const slipR = datan2(vy - CG_REAR * c.w, vxa);
  const wantF = CORNER_FRONT * slipF;
  const wantR = CORNER_REAR * slipR;
  const fyF = -clamp(wantF, -latCapF, latCapF);
  // A sliding tyre grips a little less than one just at its limit.
  const slidingR = Math.abs(wantR) > latCapR;
  const fyR = -clamp(wantR, -latCapR, latCapR) * (slidingR ? 0.94 : 1);
  c.rearSlide = clamp(Math.abs(slipR) / 0.35 + (driveR > 0.85 * DRIVE_SHARE * gripR && speed > 2 ? 0.25 : 0), 0, 1) * (speed > 2 ? 1 : 0);

  const cosD = dcos(delta);
  const sinD = dsin(delta);
  let fLong = longR + longF * cosD - fyF * sinD - AIR_DRAG * vx * speed - ROLLING * vx;
  let fLat = fyR + fyF * cosD + longF * sinD - AIR_DRAG * vy * speed;
  let torque = CG_FRONT * (fyF * cosD + longF * sinD) - CG_REAR * fyR;

  // The drift stabiliser (the Drift stat and the gyro): a sliding car's angle is held steady instead of swinging back and forth.
  // It resists the slip angle changing, so the angle follows the throttle and steering smoothly.
  if (speed > 4 && Math.abs(beta) > 0.1) {
    const betaRate = (beta - c.beta) / dt;
    torque += betaRate * setup.stabiliser * INERTIA;
  }
  c.beta = beta;

  // The spin guard: past the car's safe angle it pushes the nose back toward the slide.
  const excess = Math.abs(beta) - setup.guardAngle;
  if (excess > 0) {
    // Turning the heading toward the direction of travel reduces the slip.
    torque += Math.sign(beta) * excess * setup.guard * INERTIA * 14;
    // And it damps the part of the spin that is making it worse.
    if (Math.sign(c.w) === -Math.sign(beta)) torque -= c.w * setup.guard * INERTIA * 1.6;
  }

  // At a crawl with nothing pressed the car settles instead of creeping.
  if (speed < 1 && thrTarget === 0 && !reversing) {
    fLong -= vx * MASS * 4;
    fLat -= vy * MASS * 4;
    torque -= c.w * INERTIA * 6;
  }

  vx += (fLong / MASS) * dt;
  vy += (fLat / MASS) * dt;
  c.w += (torque / INERTIA) * dt;
  // Low speed: the yaw follows the steering geometry, so parking-speed turns are tidy.
  if (speed < 4) {
    const kinematic = (vx / WHEELBASE) * dtan(delta);
    const blend = 1 - speed / 4;
    c.w += (kinematic - c.w) * blend * 0.5;
  }
  c.ax += ((fLong / MASS) - c.ax) * Math.min(1, dt * 8);

  // Back to the world (the forces were worked out in this step's heading), then the car turns.
  c.vx = vx * fx + vy * rx;
  c.vz = vx * fz + vy * rz;
  c.h += c.w * dt;
  c.x += c.vx * dt;
  c.z += c.vz * dt;
}
