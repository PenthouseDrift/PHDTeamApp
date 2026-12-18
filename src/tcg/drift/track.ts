/**
 * Drift Run tracks. A track is a closed loop made of straights and arcs (like a real circuit drawing), sampled every metre, with
 * walls on both sides. Each arc big enough to drift gets an angle zone (hold a target drift angle through it) and a clipping
 * point on its outside wall (get the car's tail as close to the wall as you dare). Checkpoints split the lap.
 *
 * Pure maths only (no three.js, no browser), so the same track can be rebuilt on the server to check a run later.
 */
import { dcos, dsin, sq } from "./dmath";

export type TrackSegment =
  | { kind: "straight"; length: number }
  /** `turn` 1 is a right-hand corner, -1 a left. `angle` in degrees. */
  | { kind: "arc"; radius: number; angle: number; turn: 1 | -1 };

export interface TrackDef {
  id: string;
  name: string;
  /** Wall to wall, in metres. */
  width: number;
  /** The loop, starting on the start line heading +z. The turns must add up to a full 360° to the right. */
  segments: TrackSegment[];
  /** Two straights (indexes into `segments`) pointing different ways. Their lengths are worked out so the loop closes exactly. */
  closeWith: [number, number];
  /** Laps in a run. */
  laps: number;
  /** Checkpoints as fractions of the lap (the start line is 0, and crossing it to start a new lap counts as one too). */
  checkpoints: number[];
  /** Seconds on the clock at the start, and added at each checkpoint. */
  startTime: number;
  checkpointTime: number;
}

export interface TrackSample {
  x: number;
  z: number;
  /** Unit direction of travel. */
  tx: number;
  tz: number;
  /** Unit normal pointing to the right-hand wall. */
  nx: number;
  nz: number;
  /** Distance along the lap. */
  s: number;
  /** Signed curvature (1/radius): positive turns right. */
  k: number;
}

export interface AngleZone {
  s0: number;
  s1: number;
  /** The drift angle to hold, in degrees. */
  target: number;
  /** 1 for a right-hand corner, -1 for a left. */
  turn: 1 | -1;
}

export interface ClipPoint {
  s: number;
  /** Which wall: 1 is the right-hand wall in the direction of travel, -1 the left. */
  side: 1 | -1;
}

export interface Track {
  def: TrackDef;
  /** The segments with the closing straights' lengths filled in. */
  segments: TrackSegment[];
  samples: TrackSample[];
  length: number;
  halfWidth: number;
  /** Checkpoints in metres along the lap, in order. */
  checkpoints: number[];
  zones: AngleZone[];
  clips: ClipPoint[];
}

/** How many degrees either side of the target still score in an angle zone. */
export const ZONE_TOLERANCE_DEG = 30;

const DEG = Math.PI / 180;

/** Heading 0 drives toward +z; turning right (positive) swings toward +x. */
const dirOf = (h: number) => [dsin(h), dcos(h)] as const;

/** Where the loop ends up, and the heading before each segment. */
function walk(segments: TrackSegment[]): { x: number; z: number; headings: number[] } {
  let x = 0;
  let z = 0;
  let h = 0;
  const headings: number[] = [];
  for (const seg of segments) {
    headings.push(h);
    if (seg.kind === "straight") {
      const [dx, dz] = dirOf(h);
      x += dx * seg.length;
      z += dz * seg.length;
    } else {
      const a = seg.angle * DEG * seg.turn;
      // Chord of the arc.
      const chord = 2 * seg.radius * dsin((seg.angle * DEG) / 2);
      const [dx, dz] = dirOf(h + a / 2);
      x += dx * chord;
      z += dz * chord;
      h += a;
    }
  }
  return { x, z, headings };
}

/** Stretch or shrink the two closing straights so the loop meets itself. */
function closeLoop(def: TrackDef): TrackSegment[] {
  const segs = def.segments.map((s) => ({ ...s }));
  const [ia, ib] = def.closeWith;
  const a = segs[ia];
  const b = segs[ib];
  if (a.kind !== "straight" || b.kind !== "straight") throw new Error(`${def.id}: closeWith must name two straights`);
  const { x, z, headings } = walk(segs);
  const [ax, az] = dirOf(headings[ia]);
  const [bx, bz] = dirOf(headings[ib]);
  // Solve  da * A + db * B = -(x, z)  for the change in each straight.
  const det = ax * bz - az * bx;
  if (Math.abs(det) < 1e-6) throw new Error(`${def.id}: the closing straights are parallel`);
  const da = (-x * bz + z * bx) / det;
  const db = (-z * ax + x * az) / det;
  a.length += da;
  b.length += db;
  if (a.length < 4 || b.length < 4) throw new Error(`${def.id}: the loop can't close with those straights`);
  return segs;
}

export function buildTrack(def: TrackDef): Track {
  const segments = closeLoop(def);
  const samples: TrackSample[] = [];
  const zones: AngleZone[] = [];
  const clips: ClipPoint[] = [];
  let x = 0;
  let z = 0;
  let h = 0;
  let s = 0;
  const push = (k: number) => {
    const [tx, tz] = dirOf(h);
    samples.push({ x, z, tx, tz, nx: tz, nz: -tx, s, k });
  };
  for (const seg of segments) {
    if (seg.kind === "straight") {
      const steps = Math.max(1, Math.round(seg.length));
      const step = seg.length / steps;
      const [dx, dz] = dirOf(h);
      for (let i = 0; i < steps; i++) {
        push(0);
        x += dx * step;
        z += dz * step;
        s += step;
      }
    } else {
      const arcLen = seg.radius * seg.angle * DEG;
      const steps = Math.max(2, Math.round(arcLen));
      const dh = (seg.angle * DEG * seg.turn) / steps;
      const step = arcLen / steps;
      const s0 = s;
      for (let i = 0; i < steps; i++) {
        push(seg.turn / seg.radius);
        // Midpoint rule keeps the sampled arc on the true circle.
        const [dx, dz] = dirOf(h + dh / 2);
        const chord = 2 * seg.radius * dsin(Math.abs(dh) / 2);
        x += dx * chord;
        z += dz * chord;
        h += dh;
        s += step;
      }
      if (seg.angle >= 45) {
        // Tighter corners ask for more angle.
        const target = seg.radius < 20 ? 48 : seg.radius < 32 ? 40 : 32;
        // The zone starts a little in (time to get the car sideways) and runs a little past the exit.
        zones.push({ s0: s0 + arcLen * 0.12, s1: s0 + arcLen * 1.05, target, turn: seg.turn });
        // The tail swings to the outside wall past the middle of the corner.
        clips.push({ s: s0 + arcLen * 0.6, side: seg.turn === 1 ? -1 : 1 });
      }
    }
  }
  const length = s;

  return {
    def,
    segments,
    samples,
    length,
    halfWidth: def.width / 2,
    checkpoints: def.checkpoints.map((f) => f * length),
    zones,
    clips,
  };
}

export interface TrackFix {
  /** Nearest sample. */
  i: number;
  /** Distance along the lap. */
  s: number;
  /** Signed distance from the centre line: positive is toward the right-hand wall. */
  d: number;
}

/**
 * Where a point is on the track. Searches near the last known sample (`hint`), so it is cheap every step and can't jump to a
 * different part of the lap that happens to be close by.
 */
export function locate(track: Track, x: number, z: number, hint: number, window = 24): TrackFix {
  const { samples } = track;
  const n = samples.length;
  let best = hint;
  let bestD = Infinity;
  for (let o = -window; o <= window; o++) {
    const i = (((hint + o) % n) + n) % n;
    const sm = samples[i];
    const d = sq(x - sm.x) + sq(z - sm.z);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const sm = samples[best];
  const along = (x - sm.x) * sm.tx + (z - sm.z) * sm.tz;
  let s = sm.s + along;
  if (s < 0) s += track.length;
  if (s >= track.length) s -= track.length;
  return { i: best, s, d: (x - sm.x) * sm.nx + (z - sm.z) * sm.nz };
}

/** Index of the sample nearest a distance along the lap. */
export function sampleAt(track: Track, s: number): number {
  const n = track.samples.length;
  const wrapped = ((s % track.length) + track.length) % track.length;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track.samples[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The first track: a short indoor arena loop with a fast sweeper, a left flick into a hairpin, and a long finishing bowl. */
export const ARENA_TRACK: TrackDef = {
  id: "phd-arena",
  name: "PHD Arena",
  width: 14,
  segments: [
    { kind: "straight", length: 40 },
    { kind: "arc", radius: 28, angle: 120, turn: 1 },
    { kind: "straight", length: 18 },
    { kind: "arc", radius: 24, angle: 60, turn: -1 },
    { kind: "arc", radius: 19, angle: 165, turn: 1 },
    { kind: "straight", length: 30 },
    { kind: "arc", radius: 32, angle: 135, turn: 1 },
    { kind: "straight", length: 20 },
  ],
  closeWith: [0, 5],
  laps: 2,
  checkpoints: [1 / 3, 2 / 3],
  startTime: 15,
  checkpointTime: 7,
};

export const DRIFT_TRACKS: TrackDef[] = [ARENA_TRACK];
