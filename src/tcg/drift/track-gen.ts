/**
 * Random Drift Run tracks. Every run gets a fresh seed, and the seed alone decides the whole layout: how many corners, which
 * way each turns, how tight and how long, the straights between them and the track width. The same seed always gives the
 * same track (in the browser and on a server), so a run can still be replayed and checked.
 *
 * A layout is a loop of straights and arcs. Two of the straights are stretched or shortened so the loop closes exactly, then
 * it is checked: a sensible length, nowhere too tight, and no part of the track running into another. A seed that fails moves
 * on to the next number, so every seed ends in a good track.
 */
import { sq } from "./dmath";
import { seededRng, shuffled, type SeededRng } from "@/tcg/minigames/rng";
import { ARENA_TRACK, buildTrack, type Track, type TrackDef, type TrackSegment } from "./track";

const MIN_LAP = 260;
const MAX_LAP = 520;
/** Parts of the lap further apart than this along the track must be at least a track width plus this gap apart in space. */
const FAR_ALONG = 45;
const CLEARANCE = 9;
const MAX_ATTEMPTS = 400;
/** Average speed the clock is set for (m/s), and the spare seconds on top for the first stretch. */
const CLOCK_SPEED = 16;
const CLOCK_SPARE = 7.8;

const FIRST = ["Neon", "Midnight", "Carbon", "Smoke", "Chrome", "Concrete", "Thunder", "Velvet", "Static", "Rubber", "Ghost", "Ember"];
const SECOND = ["Hairpin", "Sweeper", "Bowl", "Switchback", "Loop", "Bend", "Circuit", "Ring", "Snake", "Horseshoe", "Kink", "Run"];

const between = (rng: SeededRng, lo: number, hi: number) => lo + rng() * (hi - lo);

/** A track's name, from its seed. */
export function trackName(seed: number): string {
  const rng = seededRng(seed ^ 0x5bd1e995);
  return `${FIRST[Math.floor(rng() * FIRST.length)]} ${SECOND[Math.floor(rng() * SECOND.length)]}`;
}

/** A short code for the layout, so players can see it is a new one (and quote it). */
export const trackCode = (seed: number) => (seed >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(-6);

/** A seed for a new run. */
export function newTrackSeed(): number {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  }
  return Math.floor(Math.random() * 4294967296);
}

/** One attempt at a layout from a random stream, or null if the numbers didn't work out. */
function attempt(rng: SeededRng): Omit<TrackDef, "id" | "name"> | null {
  const corners = 4 + Math.floor(rng() * 3); // 4 to 6
  const lefts = rng() < 0.25 ? 0 : rng() < 0.65 ? 1 : 2;
  const rights = corners - lefts;
  if (rights < 3) return null;

  // Left-handers first (they make the loop turn further the other way), then the right-handers share what's needed to come
  // all the way round.
  const leftAngles = Array.from({ length: lefts }, () => between(rng, 40, 100));
  const needed = 360 + leftAngles.reduce((a, b) => a + b, 0);
  const weights = Array.from({ length: rights }, () => between(rng, 0.6, 1.4));
  const wsum = weights.reduce((a, b) => a + b, 0);
  const rightAngles = weights.map((w) => (w / wsum) * needed);
  if (rightAngles.some((a) => a < 45 || a > 200)) return null;

  const arcs: TrackSegment[] = shuffled(
    [
      ...leftAngles.map((angle) => ({ angle, turn: -1 as const })),
      ...rightAngles.map((angle) => ({ angle, turn: 1 as const })),
    ],
    rng
  ).map(({ angle, turn }) => ({
    kind: "arc" as const,
    // Bigger turns get a little more room.
    radius: Math.round(between(rng, 13, 33) + Math.min(8, angle / 25)),
    angle: Math.round(angle * 10) / 10,
    turn,
  }));
  // Two lefts in a row just make one long left; spread them out.
  for (let i = 0; i < arcs.length; i++) {
    const a = arcs[i] as Extract<TrackSegment, { kind: "arc" }>;
    const b = arcs[(i + 1) % arcs.length] as Extract<TrackSegment, { kind: "arc" }>;
    if (a.turn === -1 && b.turn === -1) return null;
  }

  // Start straight, then corner, straight, corner... A short straight between an S-bend's two halves keeps it flowing.
  const segments: TrackSegment[] = [{ kind: "straight", length: Math.round(between(rng, 34, 46)) }];
  arcs.forEach((arc, i) => {
    segments.push(arc);
    if (i < arcs.length - 1) segments.push({ kind: "straight", length: Math.round(between(rng, 6, 34)) });
  });
  segments.push({ kind: "straight", length: Math.round(between(rng, 10, 30)) });

  const straights = segments.map((s, i) => (s.kind === "straight" ? i : -1)).filter((i) => i >= 0);
  // Every pair of straights, in a random order: the first pair that closes the loop well is used.
  const pairs: Array<[number, number]> = [];
  for (let a = 0; a < straights.length; a++) for (let b = a + 1; b < straights.length; b++) pairs.push([straights[a], straights[b]]);
  const width = Math.round(between(rng, 13, 15.5) * 2) / 2;
  for (const closeWith of shuffled(pairs, rng)) {
    const def = {
      width,
      segments,
      closeWith,
      laps: 2,
      checkpoints: [1 / 3, 2 / 3],
      startTime: 0,
      checkpointTime: 0,
    };
    try {
      const t = buildTrack({ ...def, id: "check", name: "check" });
      if (!valid(t)) continue;
      // The clock: enough for each third of a lap at a steady pace, plus some spare for the standing start.
      const third = t.length / 3 / CLOCK_SPEED;
      return { ...def, startTime: Math.round((third + CLOCK_SPARE) * 10) / 10, checkpointTime: Math.round(third * 10) / 10 };
    } catch {
      // That pair can't close it (parallel, or a straight would go negative).
    }
  }
  return null;
}

/** A built layout passes if it is a fair length, its straights stayed sensible, and it never runs into itself. */
function valid(t: Track): boolean {
  if (t.length < MIN_LAP || t.length > MAX_LAP) return false;
  for (const [i, seg] of t.segments.entries()) {
    if (seg.kind !== "straight") continue;
    if (seg.length < (i === 0 ? 24 : 5) || seg.length > 110) return false;
  }
  if (t.zones.length < 3) return false;
  const { samples, length } = t;
  const need = sq(t.halfWidth * 2 + CLEARANCE);
  for (let i = 0; i < samples.length; i += 2) {
    for (let j = i + 2; j < samples.length; j += 2) {
      const along = Math.abs(samples[i].s - samples[j].s);
      if (Math.min(along, length - along) < FAR_ALONG) continue;
      const dx = samples[i].x - samples[j].x;
      const dz = samples[i].z - samples[j].z;
      if (dx * dx + dz * dz < need) return false;
    }
  }
  return true;
}

/** The track for a seed. Always the same track for the same seed. */
export function generateTrack(seed: number): Track {
  const s = seed >>> 0;
  for (let n = 0; n < MAX_ATTEMPTS; n++) {
    const def = attempt(seededRng((s + Math.imul(n, 0x9e3779b1)) >>> 0));
    if (def) return buildTrack({ ...def, id: `gen-${trackCode(s)}`, name: trackName(s) });
  }
  // Practically never reached; the hand-made arena is the safety net.
  return buildTrack(ARENA_TRACK);
}
