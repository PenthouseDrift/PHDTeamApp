/**
 * Drift Run car physics: a planar four-tyre car model with real tyre slip, so a drift comes from the throttle, the brakes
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
export const CAR_HALF_LENGTH = 2.31;

const CG_HEIGHT = 0.5;
const G = 9.81;
const CORNER_FRONT = 95_000;
const CORNER_REAR = 115_000;
const AIR_DRAG = 1.25;
const ROLLING = 45;
/** The rear tyres can only put down this share of their grip as drive (the rest spins up into smoke). */
const DRIVE_SHARE = 0.96;
const BRAKE_FRONT_SHARE = 0.62;
const REVERSE_FORCE = 3_200;
const REVERSE_TOP = 7;

type Gearbox = {
  redline: number;
  shift: number;
  // Road speed at the limiter in each gear (m/s), assuming no wheelspin.
  speeds: readonly number[];
};

// Gameplay calibrations for the available builds. The older cars have wider
// ratios, and the newer gearboxes have shorter torque interruptions.
const gearboxes: Record<string, Gearbox> = {
  ae86: { redline: 8100, shift: 0.15, speeds: [17, 28, 39, 52, 66] },
  sx180: { redline: 7200, shift: 0.14, speeds: [18, 30, 43, 58, 73] },
  s15: { redline: 7600, shift: 0.12, speeds: [18, 29, 40, 52, 65, 77] },
  r32: { redline: 8100, shift: 0.14, speeds: [19, 32, 47, 64, 80] },
  e30: { redline: 7400, shift: 0.15, speeds: [18, 29, 42, 56, 70] },
  fc: { redline: 8500, shift: 0.14, speeds: [19, 31, 44, 59, 72] },
  m4: { redline: 7300, shift: 0.075, speeds: [18, 29, 42, 55, 70, 88] },
  mustang: { redline: 5700, shift: 0.18, speeds: [20, 34, 51, 71] },
  roush: { redline: 7500, shift: 0.11, speeds: [20, 32, 46, 60, 75, 89] },
};
function gearbox(setup?: CarSetup) {
  return gearboxes[setup?.body ?? ""] ?? gearboxes.s15;
}
const IDLE = 850;

export interface CarInput {
  /** -1 full left to 1 full right. */
  steer: number;
  /** 0 to 1. */
  throttle: number;
  /** 0 to 1. Held at a standstill, it reverses. */
  brake: number;
  handbrake?: boolean;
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
  handPressure: number;
  wheelLateral: [number, number, number, number];
  pitchRate: number;
  rollRate: number;
  /** First gear is 1. Reverse is -1. */
  gear: number;
  rpm: number;
  redline: number;
  /** Seconds left in the clutch handover. */
  shiftTime: number;
  /** 0–1 driven-wheel overspeed, separate from lateral tyre slip. */
  wheelspin: number;
  /** Body lateral acceleration for left/right weight transfer. */
  ay: number;
  /** Front left, front right, rear left, rear right. Newtons and m/s. */
  wheelLoad: [number, number, number, number];
  wheelSpeed: [number, number, number, number];
  /** Forces delivered by the rear differential, left and right (N). */
  wheelDrive: [number, number];
}

export function newCar(
  x: number,
  z: number,
  h: number,
  setup?: CarSetup,
): CarState {
  return {
    x,
    z,
    h,
    vx: 0,
    vz: 0,
    w: 0,
    steer: 0,
    throttle: 0,
    ax: 0,
    rearSlide: 0,
    handPressure: 0,
    wheelLateral: [0, 0, 0, 0],
    pitchRate: 0,
    rollRate: 0,
    gear: 1,
    rpm: IDLE,
    redline: gearbox(setup).redline,
    shiftTime: 0,
    wheelspin: 0,
    ay: 0,
    wheelLoad: [0, 0, 0, 0],
    wheelSpeed: [0, 0, 0, 0],
    wheelDrive: [0, 0],
    beta: 0,
  };
}

const clamp = (v: number, lo: number, hi: number) =>
  v < lo ? lo : v > hi ? hi : v;

/** Speed and the slip angle: how far the direction of travel is from where the car points (radians, positive = moving to its right). */
export function carMotion(c: CarState): {
  speed: number;
  forward: number;
  lateral: number;
  slip: number;
} {
  const fx = dsin(c.h);
  const fz = dcos(c.h);
  const forward = c.vx * fx + c.vz * fz;
  const lateral = c.vx * fz - c.vz * fx;
  const speed = dhypot(c.vx, c.vz);
  const slip =
    speed > 1.5
      ? datan2(
          lateral,
          Math.max(0.01, Math.abs(forward)) * Math.sign(forward || 1),
        )
      : 0;
  return { speed, forward, lateral, slip };
}

// Smoothly saturate at the available grip, then bleed grip beyond peak slip.
function tyreForce(demand: number, cap: number, slip: number) {
  const ratio = demand / Math.max(1, cap);
  return (
    (-demand / Math.sqrt(Math.sqrt(1 + ratio ** 4))) *
    (1 - 0.09 * clamp((Math.abs(slip) - 0.1) / 0.42, 0, 1))
  );
}

/** Advance the car one fixed step. Changes `c` in place. */
export function stepCar(
  c: CarState,
  input: CarInput,
  setup: CarSetup,
  dt = STEP,
): void {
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
  const pace = clamp((vx - 3) / 12, 0, 1);
  const slide = clamp(Math.abs(beta) / 0.5, 0, 1);
  // Leave normal cornering alone. Blend in the catch only once the body
  // starts sliding, so yaw from a clean turn never cancels the driver's input.
  const intervention = clamp((Math.abs(beta) - 0.035) / 0.32, 0, 1);
  const assist =
    intervention *
    clamp((vx - 2) / 5, 0, 1) *
    setup.gyro *
    (beta * (1 + 0.4 * slide) - 0.115 * c.w);
  // Keep full lock for parking and manual catches. Give the centre of the stick finer control at speed.
  const stick = clamp(input.steer, -1, 1);
  const range = setup.lock / (1 + (0.005 * vx * vx) / (1 + 0.012 * vx));
  const catching = stick * beta > 0 ? slide : 0;
  const authority =
    range * (1 - 0.68 * slide * setup.gyro * intervention) +
    (setup.lock - range) * catching;
  const steerTarget = clamp(
    stick * (0.68 + 0.32 * Math.abs(stick)) * authority + assist,
    -setup.lock,
    setup.lock,
  );
  const rate = setup.steerRate * (c.steer * stick <= 0 ? 1.18 : 1);
  c.steer += clamp(
    (steerTarget - c.steer) * Math.min(1, dt * (14 + 6 * slide)),
    -rate * dt,
    rate * dt,
  );
  const delta = c.steer;

  const MASS = setup.chassis?.mass ?? 1540;
  const WHEELBASE = setup.chassis?.wheelbase ?? 2.81;
  const CG_REAR = WHEELBASE * (setup.chassis?.frontShare ?? 1.43 / 2.81);
  const CG_FRONT = WHEELBASE - CG_REAR;
  const INERTIA = setup.chassis ? MASS * setup.chassis.yawRadius ** 2 : 2470;
  // Weight moves forward under braking (the rear goes light) and back under power.
  const transfer = (MASS * c.ax * CG_HEIGHT) / WHEELBASE;
  const loadF = Math.max(800, (MASS * G * CG_REAR) / WHEELBASE - transfer);
  const loadR = Math.max(800, (MASS * G * CG_FRONT) / WHEELBASE + transfer);
  // Lateral weight transfer loads the left side in a right-hand turn.
  // A loaded tyre gains slightly less grip than the inside tyre loses.
  const trackWidth = clamp(0.57 * WHEELBASE, 1.38, 1.65);
  const leftShare = clamp(
    0.5 + (c.ay * CG_HEIGHT) / (G * trackWidth),
    0.14,
    0.86,
  );
  const rightShare = 1 - leftShare;
  const loads = c.wheelLoad;
  loads[0] = loadF * leftShare;
  loads[1] = loadF * rightShare;
  loads[2] = loadR * leftShare;
  loads[3] = loadR * rightShare;
  const muLeft = setup.mu * (1 - 0.11 * (leftShare - 0.5));
  const muRight = setup.mu * (1 - 0.11 * (rightShare - 0.5));
  const gripFL = muLeft * loads[0],
    gripFR = muRight * loads[1];
  const gripRL = muLeft * loads[2],
    gripRR = muRight * loads[3];
  const gripF = gripFL + gripFR,
    gripR = gripRL + gripRR;

  // Hold the gear through a drift. Use road speed for shift scheduling so
  // a burst of wheelspin by itself cannot trigger a shift mid-corner.
  const box = gearbox(setup);
  c.redline = box.redline;
  const reversing = brake > 0.4 && thrTarget < 0.05 && vx < 0.8;
  c.shiftTime = Math.max(0, c.shiftTime - dt);
  if (reversing || (vx < -0.8 && thrTarget === 0)) {
    c.gear = -1;
    c.shiftTime = 0;
  } else if (c.gear < 1 || vx < 1) {
    c.gear = 1;
    c.shiftTime = 0;
  } else if (!c.shiftTime) {
    const shiftAt = box.speeds[c.gear - 1] * (0.935 + 0.065 * slide);
    if (vx >= shiftAt && c.gear < box.speeds.length) {
      c.gear++;
      c.shiftTime = box.shift;
    } else if (
      c.gear > 1 &&
      vx < box.speeds[c.gear - 2] * (0.72 - 0.22 * slide)
    ) {
      c.gear--;
      c.shiftTime = box.shift;
    }
  }
  const gearedSpeed = c.gear < 0 ? 12 : box.speeds[c.gear - 1];
  const roadRev = Math.abs(vx) / gearedSpeed;
  const shaftRev = roadRev * (1 + 0.24 * c.wheelspin);
  const clutchRev =
    (reversing ? brake : c.throttle) * (0.24 + 0.11 * c.wheelspin);
  const targetRev = clamp(Math.max(clutchRev, shaftRev), IDLE / c.redline, 1);
  c.rpm += ((targetRev * c.redline - c.rpm) * dt) / (dt + 0.055);
  const rev = c.rpm / c.redline;
  // Smooth torque dip while the clutch disengages and takes up again.
  const phase = c.shiftTime / box.shift;
  const connected = 1 - 4 * phase * (1 - phase) * (0.6 - 0.4 * slide);

  let driveR = 0;
  let brakeF = 0;
  let brakeR = 0;
  const traction = (DRIVE_SHARE - 0.1 * slide) * gripR;
  let requested = 0;
  if (reversing) {
    driveR = vx > -REVERSE_TOP ? -REVERSE_FORCE * brake : 0;
  } else {
    const ratio = 1 / Math.sqrt(1 + (vx * vx) / 1550);
    const torqueBand = 1.05 - 0.17 * (rev - 0.67) ** 2;
    const limiter = clamp((1.02 - roadRev) / 0.035, 0, 1);
    requested =
      c.throttle *
      connected *
      limiter *
      Math.min(
        setup.maxDrive * ratio * torqueBand,
        (0.84 * setup.power) / Math.max(1, Math.abs(vx)),
      );
    const coast =
      clamp(vx / 6, 0, 1) * clamp(1 - c.throttle * 5, 0, 1) * (1 - brake);
    driveR = Math.min(requested, traction) - coast * rev * 350;
    if (brake > 0 && Math.abs(vx) > 0.2) {
      const total = brake * 0.86 * setup.mu * MASS * G;
      const dir = -Math.sign(vx);
      const frontShare = setup.chassis
        ? clamp(loadF / (MASS * G), 0.55, 0.74)
        : BRAKE_FRONT_SHARE;
      brakeF = dir * Math.min(total * frontShare, gripF * 0.95);
      brakeR = dir * Math.min(total * (1 - frontShare), gripR * 0.98);
    }
  }
  // Cable tension builds quickly, with a slower recovery as the wheels spin back up.
  c.handPressure += clamp(
    (input.handbrake ? 1 : 0) - c.handPressure,
    -dt * 4.8,
    dt * 12,
  );
  // Limited-slip differential. Each tyre takes half the demand until
  // one saturates. Bias the excess to the loaded side, with a 3:1 cap.
  const limitL = (traction * gripRL) / gripR,
    limitR = (traction * gripRR) / gripR;
  const driveL =
    driveR > 0
      ? Math.min(limitL, 3 * limitR, Math.max(0.5 * driveR, driveR - limitR))
      : driveR * 0.5;
  const driveRight =
    driveR > 0
      ? Math.min(limitR, 3 * limitL, Math.max(0.5 * driveR, driveR - limitL))
      : driveR * 0.5;
  const released = 1 - c.handPressure;
  c.wheelDrive[0] = driveL * released;
  c.wheelDrive[1] = driveRight * released;
  const lockRatio = -clamp(vx * 2, -1, 1) * 0.996 * c.handPressure;
  const brakeRatio = (brakeR / gripR) * released + lockRatio;
  const longRL = c.wheelDrive[0] + brakeRatio * gripRL;
  const longRR = c.wheelDrive[1] + brakeRatio * gripRR;
  const longR = longRL + longRR;
  const longF = brakeF;

  // Front ABS distributes braking in proportion to available grip.
  // At the rear, each tyre's drive demand consumes its own friction budget.
  const latCapF = Math.sqrt(Math.max(0, gripF * gripF - longF * longF));
  const halfTrack = trackWidth * 0.5;
  const yawSpeed = halfTrack * c.w;
  const vxa = Math.max(3, Math.abs(vx));
  const slipR = datan2(vy - CG_REAR * c.w, vxa);
  // Evaluate slip at each contact patch, using its local hub velocity.
  // Each tyre builds force over a rolling distance and retains its own
  // lateral force history during quick direction changes.
  const lateral = c.wheelLateral;
  for (let i = 0; i < 4; i++) {
    const front = i < 2,
      left = i % 2 === 0;
    const hub = vx + (left ? yawSpeed : -yawSpeed);
    const speedAtHub = Math.max(3, Math.abs(hub));
    const slip =
      datan2(vy + (front ? CG_FRONT : -CG_REAR) * c.w, speedAtHub) -
      (front ? delta * Math.sign(vx || 1) : 0);
    const grip = left ? gripRL : gripRR;
    const cap = front
      ? (latCapF * (left ? gripFL : gripFR)) / gripF
      : Math.sqrt(Math.max(0, grip ** 2 - (left ? longRL : longRR) ** 2));
    const stiffness =
      ((front ? CORNER_FRONT : CORNER_REAR) *
        (left ? leftShare : rightShare) *
        MASS) /
      1540;
    const response =
      dt / (dt + Math.min(0.024, 0.36 / speedAtHub) * clamp(speed / 6, 0, 1));
    lateral[i] = clamp(
      lateral[i] +
        response * (tyreForce(stiffness * slip, cap, slip) - lateral[i]),
      -cap,
      cap,
    );
  }
  const fyF = lateral[0] + lateral[1],
    fyR = lateral[2] + lateral[3];
  // Rear slip builds progressively when drive and lateral demand exceed
  // the traction budget. Wheelspin decays quickly as the driver lifts.
  const excessDrive = clamp((requested / traction - 0.87) * 2.4, 0, 1);
  const lateralSlip = clamp(Math.abs(slipR) / 0.35, 0, 1);
  const spinTarget =
    Math.max(excessDrive, c.throttle * lateralSlip) *
    (1 - c.handPressure) *
    (1 - brake);
  c.wheelspin +=
    ((spinTarget - c.wheelspin) * dt) /
    (dt + (spinTarget > c.wheelspin ? 0.12 : 0.07));
  c.rearSlide =
    Math.max(lateralSlip, c.wheelspin * 0.8, c.handPressure) *
    clamp((speed - 1) / 4, 0, 1);

  const cosD = dcos(delta);
  const sinD = dsin(delta);
  const frontSide = (vy + CG_FRONT * c.w) * sinD;
  c.wheelSpeed[0] = (vx + yawSpeed) * cosD + frontSide;
  c.wheelSpeed[1] = (vx - yawSpeed) * cosD + frontSide;
  const tyreSpeed = (vx + Math.max(0, vx) * 0.24 * c.wheelspin) * released;
  const speedDifference = yawSpeed * released * (1 - 0.84 * c.wheelspin);
  c.wheelSpeed[2] = tyreSpeed + speedDifference;
  c.wheelSpeed[3] = tyreSpeed - speedDifference;
  let fLong =
    longR + longF * cosD - fyF * sinD - AIR_DRAG * vx * speed - ROLLING * vx;
  let fLat = fyR + fyF * cosD + longF * sinD - AIR_DRAG * vy * speed;
  let torque =
    CG_FRONT * (fyF * cosD + longF * sinD) -
    CG_REAR * fyR +
    halfTrack *
      (c.wheelDrive[0] - c.wheelDrive[1] - (lateral[0] - lateral[1]) * sinD);

  // The drift stabiliser (the Drift stat and the gyro): a sliding car's angle is held steady instead of swinging back and forth.
  // It resists the slip angle changing, so the angle follows the throttle and steering smoothly.
  if (vx > 3) {
    const betaRate =
      pace * Math.min(1, slide * 3) * clamp((beta - c.beta) / dt, -3, 3);
    torque += betaRate * setup.stabiliser * INERTIA;
  }
  c.beta = beta;

  // The spin guard: past the car's safe angle it pushes the nose back toward the slide.
  const excess = Math.abs(beta) - setup.guardAngle;
  if (excess > 0) {
    // Turning the heading toward the direction of travel reduces the slip.
    torque += Math.sign(beta) * excess * setup.guard * INERTIA * 14;
    // And it damps the part of the spin that is making it worse.
    if (Math.sign(c.w) === -Math.sign(beta))
      torque -= c.w * setup.guard * INERTIA * 1.6;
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
  // Damped sprung-body modes. ax/ay are equivalent accelerations at the
  // springs, used for both tyre loading and the visible pitch/roll.
  const frequency = 13 * Math.sqrt(1540 / MASS);
  c.rollRate +=
    dt * (frequency ** 2 * (fLat / MASS - c.ay) - 1.5 * frequency * c.rollRate);
  c.pitchRate +=
    dt *
    (frequency ** 2 * (fLong / MASS - c.ax) - 1.65 * frequency * c.pitchRate);
  c.ay += dt * c.rollRate;
  c.ax += dt * c.pitchRate;

  // Back to the world (the forces were worked out in this step's heading), then the car turns.
  c.vx = vx * fx + vy * rx;
  c.vz = vx * fz + vy * rz;
  c.h += c.w * dt;
  c.x += c.vx * dt;
  c.z += c.vz * dt;
}
