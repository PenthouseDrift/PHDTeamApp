/**
 * Drift Run car setup: how a car card's four stats and the parts bought for it with D-Credits turn into the numbers the car
 * physics uses. Each part lines up with one card stat, so a part is a way to lift a stat the card is weak in.
 *
 * Upgrades are worth about as much as the whole spread between a weak and a strong card in that stat, so a fully built Bronze
 * can keep up with a stock Legend, while a Mythic is still the best car to start with.
 */

export type DriftStatKey = "drift" | "accel" | "grip" | "steer";
export type DriftStats = Record<DriftStatKey, number>;

export type PartId = "engine" | "tyres" | "angleKit" | "gyro";
export type PartLevels = Record<PartId, number>;

export const MAX_PART_LEVEL = 5;

/** D-Credits to go from level i to level i + 1. */
// A run pays about 40 to 90, so the first level is a run or two and a fully built car (all four parts) is a long project.
export const PART_COSTS = [60, 120, 200, 320, 480] as const;

export const PARTS: {
  id: PartId;
  name: string;
  icon: string;
  stat: DriftStatKey;
  blurb: string;
}[] = [
  {
    id: "engine",
    name: "Engine",
    icon: "⚙️",
    stat: "accel",
    blurb:
      "More power: quicker out of corners and easier to keep the tail out.",
  },
  {
    id: "tyres",
    name: "Tyres",
    icon: "🛞",
    stat: "grip",
    blurb: "More grip: more speed through a drift and a cleaner catch.",
  },
  {
    id: "angleKit",
    name: "Angle kit",
    icon: "📐",
    stat: "steer",
    blurb: "More steering lock and faster steering, for bigger angles.",
  },
  {
    id: "gyro",
    name: "Gyro",
    icon: "🧭",
    stat: "drift",
    blurb: "Counter-steers for you and stops spins. Holds an angle steady.",
  },
];

export const NO_PARTS: PartLevels = {
  engine: 0,
  tyres: 0,
  angleKit: 0,
  gyro: 0,
};

/** What the next level of a part costs, or null at the top level. */
export function nextPartCost(level: number): number | null {
  return level >= MAX_PART_LEVEL ? null : PART_COSTS[Math.max(0, level)];
}

export interface CarSetup {
  body?: string;
  chassis?: {
    mass: number;
    wheelbase: number;
    frontShare: number;
    yawRadius: number;
  };
  /** Engine power in watts, and the most push the engine gives at low speed (N). */
  power: number;
  maxDrive: number;
  /** Tyre friction (1 is a road tyre). */
  mu: number;
  /** Most steering lock, in radians, and how fast the wheels turn (rad/s). */
  lock: number;
  steerRate: number;
  /** Counter-steer help, 0 to 1: how much of the slide the front wheels follow by themselves. */
  gyro: number;
  /** Past this slip angle (radians) the car pushes back against spinning, this hard. */
  guardAngle: number;
  guard: number;
  /** How hard a slide's angle is held steady (1/s). */
  stabiliser: number;
}

const unit = (stat: number) => Math.min(1, Math.max(0, (stat - 1) / 24));
const part = (level: number) =>
  Math.min(1, Math.max(0, level / MAX_PART_LEVEL));
const DEG = Math.PI / 180;

/** Turn a card's stats (1 to 25 each) and its parts into the car physics numbers. */
export function carSetup(
  stats: DriftStats,
  parts: PartLevels = NO_PARTS,
): CarSetup {
  const accel = unit(stats.accel);
  const grip = unit(stats.grip);
  const steer = unit(stats.steer);
  const drift = unit(stats.drift);
  return {
    power: 267_000 + 85_000 * accel + 125_000 * part(parts.engine),
    maxDrive: 9_500 + 2_000 * accel + 3_000 * part(parts.engine),
    mu: 0.98 + 0.14 * grip + 0.12 * part(parts.tyres),
    lock: (44 + 9 * steer + 8 * part(parts.angleKit)) * DEG,
    steerRate: 3.4 + 1.6 * steer + 1.2 * part(parts.angleKit),
    gyro: 0.75 + 0.12 * drift + 0.13 * part(parts.gyro),
    guardAngle: (52 + 8 * drift + 6 * part(parts.gyro)) * DEG,
    guard: 0.5 + 0.35 * drift + 0.35 * part(parts.gyro),
    stabiliser: 1.5 + 1.5 * drift + 1.5 * part(parts.gyro),
  };
}

/** A part's effect in words, for the upgrade screen. */
export function partEffect(
  id: PartId,
  stats: DriftStats,
  parts: PartLevels,
  setup: (levels: PartLevels) => CarSetup = (levels) => carSetup(stats, levels),
): string {
  const now = setup(parts);
  const next = setup({
    ...parts,
    [id]: Math.min(MAX_PART_LEVEL, parts[id] + 1),
  });
  switch (id) {
    case "engine":
      return `${Math.round(now.power / 1000)} kW${parts[id] < MAX_PART_LEVEL ? ` → ${Math.round(next.power / 1000)} kW` : ""}`;
    case "tyres":
      return `Grip ${now.mu.toFixed(2)}${parts[id] < MAX_PART_LEVEL ? ` → ${next.mu.toFixed(2)}` : ""}`;
    case "angleKit":
      return `${Math.round(now.lock / DEG)}° lock${parts[id] < MAX_PART_LEVEL ? ` → ${Math.round(next.lock / DEG)}°` : ""}`;
    case "gyro":
      return `${Math.round(now.gyro * 100)}% assist${parts[id] < MAX_PART_LEVEL ? ` → ${Math.round(next.gyro * 100)}%` : ""}`;
  }
}
