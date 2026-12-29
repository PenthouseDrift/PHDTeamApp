import { collideCity, districts, district, tokyoStops } from "./city";
/**
 * A Drift Run: the car on the track, the walls, the clock, and the scoring. One `step` is one fixed physics step.
 *
 * Scoring:
 *  - Drifting builds up a drift chain: speed × angle, times a combo that grows the longer the drifts are linked. The chain is
 *    only banked into the score once the car straightens up (for COMBO_GAP seconds). Hitting a wall hard or spinning loses
 *    the whole chain, so a long chain is a gamble.
 *  - Angle zones (the corners) grade how close the angle stays to the zone's target.
 *  - Clipping points grade how close the car's tail gets to the outside wall at the marker.
 *  - Checkpoints add time to the clock. Reach the finish before it runs out for a time bonus.
 *  - Hitting a wall hard, or spinning, also costs points.
 *
 * Pure and deterministic like the physics: the inputs are rounded before use, so a list of inputs replays to the same score.
 */
import { datan2, dcos, dsin } from "./dmath";
import {
  CAR_HALF_LENGTH,
  CAR_HALF_WIDTH,
  STEP,
  carMotion,
  newCar,
  stepCar,
  type CarInput,
  type CarState,
} from "./physics";
import { ZONE_TOLERANCE_DEG, locate, type Track } from "./track";
import type { CarSetup } from "./upgrades";

const DEG = 180 / Math.PI;

/** A slide counts as a drift from this angle, at this speed. */
export const DRIFT_MIN_ANGLE = 12;
const DRIFT_MIN_SPEED = 6;
/** The combo ends this long after the last drift. */
export const COMBO_GAP = 1.3;
const COMBO_STEP_SECONDS = 1.6;
const COMBO_MAX = 5;
/** Drift chain points per (m/s × degree) per second, before the combo. */
const DRIFT_RATE = 0.36;
const WALL_HIT_SPEED = 3;
const WALL_PENALTY = 150;
const SPIN_PENALTY = 250;
const SPIN_ANGLE = 105;
const FINISH_BONUS_PER_SECOND = 60;
export const ZONE_MAX_POINTS = 1200;
export const CLIP_POINTS = {
  perfect: 1000,
  great: 650,
  good: 350,
  ok: 120,
} as const;
/** Gap from the tail to the wall for each clip grade (metres). */
export const CLIP_GAPS = {
  perfect: 0.4,
  great: 0.9,
  good: 1.6,
  ok: 2.6,
} as const;
const CLIP_WINDOW = 6;
/** The average closeness to the target angle (0 to 1) each zone grade needs. */
export const ZONE_GRADES = {
  perfect: 0.8,
  great: 0.6,
  good: 0.35,
  ok: 0.1,
} as const;

export type Grade = "perfect" | "great" | "good" | "ok" | "miss";

export type DriftEvent =
  /** `hit` is true when the clip was spoiled by hitting the wall. */
  | { kind: "checkpoint"; n: number; added: number }
  | { kind: "lap"; lap: number }
  | {
      kind: "zone";
      grade: Grade;
      points: number;
      angle: number;
      target: number;
    }
  | { kind: "clip"; grade: Grade; points: number; gap: number; hit: boolean }
  | { kind: "wall"; penalty: number }
  | { kind: "spin"; penalty: number }
  | { kind: "combo"; mult: number }
  /** A drift chain was banked into the score, or lost to a crash. */
  | { kind: "bank"; points: number; mult: number }
  | { kind: "lost"; points: number }
  | { kind: "finish"; bonus: number }
  | { kind: "timeup" };

export interface RunTotals {
  score: number;
  driftPoints: number;
  zonePoints: number;
  clipPoints: number;
  finishBonus: number;
  penalties: number;
  zones: Grade[];
  clips: Grade[];
  bestCombo: number;
  /** The biggest single drift chain banked. */
  bestChain: number;
  longestDrift: number;
  wallHits: number;
  spins: number;
  finished: boolean;
  time: number;
}

/** Round an input the same way every time, so a recorded run replays exactly. */
export function quantise(input: CarInput): CarInput {
  return {
    steer: Math.round(Math.max(-1, Math.min(1, input.steer)) * 64) / 64,
    throttle: Math.round(Math.max(0, Math.min(1, input.throttle)) * 16) / 16,
    brake: Math.round(Math.max(0, Math.min(1, input.brake)) * 16) / 16,
    handbrake: !!input.handbrake,
  };
}

function zoneGrade(q: number): Grade {
  // With a 30° tolerance: perfect is within about 6° on average, great 12°, good 19°.
  return q >= ZONE_GRADES.perfect
    ? "perfect"
    : q >= ZONE_GRADES.great
      ? "great"
      : q >= ZONE_GRADES.good
        ? "good"
        : q > ZONE_GRADES.ok
          ? "ok"
          : "miss";
}

export class DriftSim {
  readonly track: Track;
  readonly setup: CarSetup;
  car: CarState;
  /** Seconds since GO, and on the clock. */
  time = 0;
  clock: number;
  /** Distance driven along the lap, counting laps (it can go down if the car goes backwards). */
  progress: number;
  lap = 0;
  fix: { i: number; s: number; d: number };
  over = false;

  // Live numbers for the HUD.
  angle = 0;
  drifting = false;
  combo = 1;
  comboTime = 0;
  /** Points in the drift chain that haven't been banked yet. */
  chain = 0;
  /** The angle zone the car is in now (index), and the clip it is lining up (index). */
  zoneIndex = -1;
  clipIndex = -1;
  clipGap = Infinity;
  /** Distance to the nearest wall from the car's body, for the HUD's wall meter. */
  wallGap = Infinity;

  totals: RunTotals = {
    score: 0,
    driftPoints: 0,
    zonePoints: 0,
    clipPoints: 0,
    finishBonus: 0,
    penalties: 0,
    zones: [],
    clips: [],
    bestCombo: 1,
    bestChain: 0,
    longestDrift: 0,
    wallHits: 0,
    spins: 0,
    finished: false,
    time: 0,
  };

  private sinceDrift = 99;
  private driftRun = 0;
  private spun = false;
  private nextCheckpoint = 0;
  private checkpointMarks: number[];
  private zoneSum = 0;
  private zoneTime = 0;
  private zoneAngleSum = 0;
  private wallCooldown = 0;
  /** A hard hit on the wall near the clipping point spoils it. */
  private clipSpoiled = false;
  private events: DriftEvent[] = [];

  constructor(track: Track, setup: CarSetup) {
    this.track = track;
    this.setup = setup;
    const start = track.samples[2];
    this.car = newCar(start.x, start.z, datan2(start.tx, start.tz), setup);
    this.fix = { i: 2, s: start.s, d: 0 };
    this.progress = track.freeRoam ? 0 : start.s;
    if (track.freeRoam && !track.mountain) this.travel(0);
    this.clock = track.def.startTime;
    // Every checkpoint of every lap, then the finish. A lap line in the middle of the run counts as a checkpoint too.
    const marks: number[] = [];
    for (let l = 0; l < track.def.laps; l++) {
      for (const cp of track.checkpoints) marks.push(l * track.length + cp);
      marks.push((l + 1) * track.length);
    }
    this.checkpointMarks = marks;
  }

  /** The run's length in metres, from the start line to the finish. */
  get distance(): number {
    return this.track.def.laps * this.track.length;
  }

  /** Every checkpoint mark (metres of progress), the last one being the finish. */
  get marks(): readonly number[] {
    return this.checkpointMarks;
  }

  get checkpointsPassed(): number {
    return this.nextCheckpoint;
  }

  /** Take the events since the last call (for the HUD's pop-ups). */
  drain(): DriftEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  travel(index?: number) {
    if (!this.track.freeRoam) return;
    if (this.track.mountain) {
      const i = this.fix.i,
        p = this.track.samples[i];
      this.car = newCar(p.x, p.z, datan2(p.tx, p.tz), this.setup);
      this.fix = { i, s: p.s, d: 0 };
    } else {
      const spawn =
        (this.track.tokyo ? tokyoStops : districts)[index ?? -1] ??
        district(this.car.x, this.car.z, this.track.tokyo);
      this.car = newCar(spawn.x, spawn.z, 0, this.setup);
    }
    this.chain = 0;
    this.breakCombo();
    this.spun = false;
    this.drifting = false;
    this.angle = 0;
  }

  step(raw: CarInput): void {
    if (this.over) return;
    const input = quantise(raw);
    const dt = STEP;
    const { x, z } = this.car;
    stepCar(this.car, input, this.setup, dt);
    this.time += dt;

    this.wallCooldown = Math.max(0, this.wallCooldown - dt);

    if (this.track.freeRoam) {
      if (this.track.mountain) this.collide();
      else if (
        collideCity(this.car, this.track.tokyo) > WALL_HIT_SPEED &&
        this.wallCooldown === 0
      ) {
        this.wallCooldown = 0.8;
        this.totals.wallHits++;
        this.penalise(WALL_PENALTY);
        this.events.push({ kind: "wall", penalty: WALL_PENALTY });
      }
      this.progress += Math.hypot(this.car.x - x, this.car.z - z);
      this.score(dt);
      return;
    }
    this.clock -= dt;
    this.collide();
    this.track_();
    this.score(dt);

    if (this.clock <= 0 && !this.over) {
      this.clock = 0;
      this.end(false);
    }
  }

  private collide(): void {
    const { track, car } = this;
    const fix = locate(track, car.x, car.z, this.fix.i);
    const sm = track.samples[fix.i];
    // How far the body reaches across the track, given which way it points.
    const fx = dsin(car.h);
    const fz = dcos(car.h);
    const along = Math.abs(fx * sm.nx + fz * sm.nz);
    const across = Math.sqrt(Math.max(0, 1 - along * along));
    const reach = along * CAR_HALF_LENGTH + across * CAR_HALF_WIDTH;
    const hw = track.halfWidth;
    this.wallGap = Math.max(0, hw - (Math.abs(fix.d) + reach));
    for (const side of [1, -1] as const) {
      const pen = side * fix.d + reach - hw;
      if (pen <= 0) continue;
      const nx = sm.nx * side;
      const nz = sm.nz * side;
      car.x -= nx * pen;
      car.z -= nz * pen;
      const vn = car.vx * nx + car.vz * nz;
      if (vn > 0) {
        // Bounce off a little, lose some speed along the wall, and the spin is knocked down.
        car.vx -= 1.3 * vn * nx;
        car.vz -= 1.3 * vn * nz;
        const keep = 1 - 0.12 * Math.min(1, vn / 6);
        car.vx *= keep;
        car.vz *= keep;
        car.w *= 0.75;
        if (vn > WALL_HIT_SPEED && this.wallCooldown === 0) {
          this.wallCooldown = 0.8;
          this.totals.wallHits++;
          this.penalise(WALL_PENALTY);
          this.events.push({ kind: "wall", penalty: WALL_PENALTY });
          if (this.clipIndex >= 0) this.clipSpoiled = true;
        }
      }
    }
    this.fix = locate(track, car.x, car.z, fix.i);
  }

  /** Progress, laps and checkpoints. */
  private track_(): void {
    const L = this.track.length;
    const prevS = this.progress - Math.floor(this.progress / L) * L;
    let ds = this.fix.s - prevS;
    if (ds < -L / 2) ds += L;
    if (ds > L / 2) ds -= L;
    this.progress += ds;
    while (
      this.nextCheckpoint < this.checkpointMarks.length &&
      this.progress >= this.checkpointMarks[this.nextCheckpoint]
    ) {
      const n = this.nextCheckpoint++;
      if (n === this.checkpointMarks.length - 1) {
        this.end(true);
        return;
      }
      const lapLine = (n + 1) % (this.track.checkpoints.length + 1) === 0;
      this.clock += this.track.def.checkpointTime;
      if (lapLine) {
        this.lap++;
        this.events.push({ kind: "lap", lap: this.lap + 1 });
      }
      this.events.push({
        kind: "checkpoint",
        n: n + 1,
        added: this.track.def.checkpointTime,
      });
    }
  }

  private score(dt: number): void {
    const { car, track } = this;
    const m = carMotion(car);
    // 0 is straight; past 90 the car is going backwards.
    this.angle =
      m.forward < 0 && m.speed < 8 && Math.abs(m.lateral) < 2
        ? 0
        : Math.abs(m.slip) * DEG;

    // Spinning: the car ends up pointing well away from where it is going.
    if (this.angle > SPIN_ANGLE && m.speed > 3) {
      if (!this.spun) {
        this.spun = true;
        this.totals.spins++;
        this.penalise(SPIN_PENALTY);
        this.events.push({ kind: "spin", penalty: SPIN_PENALTY });
      }
    } else if (this.angle < 30) {
      this.spun = false;
    }

    this.drifting =
      !this.spun &&
      this.angle >= DRIFT_MIN_ANGLE &&
      this.angle <= SPIN_ANGLE &&
      m.speed >= DRIFT_MIN_SPEED;
    if (this.drifting) {
      this.sinceDrift = 0;
      this.comboTime += dt;
      this.driftRun += dt;
      this.totals.longestDrift = Math.max(
        this.totals.longestDrift,
        this.driftRun,
      );
      const mult = Math.min(
        COMBO_MAX,
        1 + Math.floor(this.comboTime / COMBO_STEP_SECONDS) * 0.5,
      );
      if (mult > this.combo) {
        this.combo = mult;
        this.totals.bestCombo = Math.max(this.totals.bestCombo, mult);
        this.events.push({ kind: "combo", mult });
      }
      // The drift chain is the main source of points: about 180 a second for a 40° slide at 45 km/h, times the combo.
      this.chain +=
        dt * m.speed * Math.min(this.angle, 70) * DRIFT_RATE * this.combo;
    } else {
      this.sinceDrift += dt;
      this.driftRun = 0;
      if (this.sinceDrift > COMBO_GAP) this.bank();
    }

    if (track.freeRoam) return;
    // Where the car is in the lap (0 to length).
    const s = this.fix.s;
    const lapS = (from: number, to: number) =>
      from <= to ? s >= from && s <= to : s >= from || s <= to;

    // Angle zones: the average closeness to the target, over the time spent in the zone.
    const zi = track.zones.findIndex((z) => lapS(z.s0, z.s1));
    if (zi !== this.zoneIndex) {
      if (this.zoneIndex >= 0) this.closeZone();
      this.zoneIndex = zi;
      this.zoneSum = 0;
      this.zoneTime = 0;
      this.zoneAngleSum = 0;
    }
    if (zi >= 0) {
      const z = track.zones[zi];
      // The right way round for this corner: tail out to the outside.
      const rightWay = Math.sign(-m.slip) === z.turn || this.angle < 3;
      const a = this.drifting && rightWay ? this.angle : 0;
      const q = Math.max(0, 1 - Math.abs(a - z.target) / ZONE_TOLERANCE_DEG);
      this.zoneSum += q * dt;
      this.zoneTime += dt;
      this.zoneAngleSum += a * dt;
    }

    // Clipping points: the closest the tail gets to that wall near the marker, while drifting.
    const ci = track.clips.findIndex((c) =>
      lapS(c.s - CLIP_WINDOW, c.s + CLIP_WINDOW),
    );
    if (ci !== this.clipIndex) {
      if (this.clipIndex >= 0) this.closeClip();
      this.clipIndex = ci;
      this.clipGap = Infinity;
      this.clipSpoiled = false;
    }
    if (ci >= 0 && this.drifting) {
      const clip = track.clips[ci];
      const sm = track.samples[this.fix.i];
      const fx = dsin(car.h);
      const fz = dcos(car.h);
      const rx = fz;
      const rz = -fx;
      // The two rear corners of the body.
      for (const side of [1, -1]) {
        const cx = car.x - fx * CAR_HALF_LENGTH + rx * CAR_HALF_WIDTH * side;
        const cz = car.z - fz * CAR_HALF_LENGTH + rz * CAR_HALF_WIDTH * side;
        const d = (cx - sm.x) * sm.nx + (cz - sm.z) * sm.nz;
        const gap = Math.max(0, track.halfWidth - clip.side * d);
        if (gap < this.clipGap) this.clipGap = gap;
      }
    }
  }

  private closeZone(): void {
    const z = this.track.zones[this.zoneIndex];
    const q = this.zoneTime > 0 ? this.zoneSum / this.zoneTime : 0;
    const grade = zoneGrade(q);
    const points = grade === "miss" ? 0 : Math.round(q * ZONE_MAX_POINTS);
    this.totals.zonePoints += points;
    this.totals.score += points;
    this.totals.zones.push(grade);
    const angle =
      this.zoneTime > 0 ? Math.round(this.zoneAngleSum / this.zoneTime) : 0;
    this.events.push({ kind: "zone", grade, points, angle, target: z.target });
  }

  private closeClip(): void {
    const gap = this.clipGap;
    const grade: Grade = this.clipSpoiled
      ? "miss"
      : gap <= CLIP_GAPS.perfect
        ? "perfect"
        : gap <= CLIP_GAPS.great
          ? "great"
          : gap <= CLIP_GAPS.good
            ? "good"
            : gap <= CLIP_GAPS.ok
              ? "ok"
              : "miss";
    const points = grade === "miss" ? 0 : CLIP_POINTS[grade];
    this.totals.clipPoints += points;
    this.totals.score += points;
    this.totals.clips.push(grade);
    this.events.push({
      kind: "clip",
      grade,
      points,
      gap: Number.isFinite(gap) ? Math.round(gap * 100) / 100 : -1,
      hit: this.clipSpoiled,
    });
  }

  /** How far the combo is toward its next step, 0 to 1 (1 at the top step). */
  get comboProgress(): number {
    if (this.combo >= COMBO_MAX) return 1;
    return (this.comboTime % COMBO_STEP_SECONDS) / COMBO_STEP_SECONDS;
  }

  /** Seconds until an unbanked chain is banked (0 while drifting). */
  get bankIn(): number {
    return this.drifting ? COMBO_GAP : Math.max(0, COMBO_GAP - this.sinceDrift);
  }

  private breakCombo(): void {
    this.combo = 1;
    this.comboTime = 0;
  }

  /** The car straightened up: the chain goes into the score. */
  bank(): void {
    if (this.chain >= 1) {
      const points = Math.round(this.chain);
      this.totals.driftPoints += points;
      this.totals.score += points;
      this.totals.bestChain = Math.max(this.totals.bestChain, points);
      this.events.push({ kind: "bank", points, mult: this.combo });
    }
    this.chain = 0;
    this.breakCombo();
  }

  private penalise(points: number): void {
    // A crash throws away the chain that hadn't been banked yet.
    if (this.chain >= 1)
      this.events.push({ kind: "lost", points: Math.round(this.chain) });
    this.chain = 0;
    this.totals.penalties += points;
    this.totals.score = Math.max(0, this.totals.score - points);
    this.breakCombo();
  }

  private end(finished: boolean): void {
    if (this.over) return;
    // Bank the drift still going, and grade whatever zone or clip the car was in at the end.
    this.bank();
    if (this.zoneIndex >= 0) this.closeZone();
    if (this.clipIndex >= 0) this.closeClip();
    this.zoneIndex = -1;
    this.clipIndex = -1;
    this.over = true;
    this.totals.finished = finished;
    this.totals.time = this.time;
    if (finished) {
      const bonus = Math.round(this.clock * FINISH_BONUS_PER_SECOND);
      this.totals.finishBonus = bonus;
      this.totals.score += bonus;
      this.events.push({ kind: "finish", bonus });
    } else {
      this.events.push({ kind: "timeup" });
    }
    this.totals.score = Math.round(this.totals.score);
  }
}

/** D-Credits a run earns: one per 150 points, and 15 for reaching the finish. */
export function dCreditsFor(totals: RunTotals): number {
  return Math.floor(totals.score / 150) + (totals.finished ? 15 : 0);
}

/** Play a recorded list of inputs (one per step) back through a fresh run. The server can use this to check a score. */
export function replayDrift(
  track: Track,
  setup: CarSetup,
  inputs: CarInput[],
): RunTotals {
  const sim = new DriftSim(track, setup);
  for (const input of inputs) {
    if (sim.over) break;
    sim.step(input);
  }
  return sim.totals;
}
