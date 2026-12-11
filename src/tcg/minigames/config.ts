/**
 * The quick games (Stat Duel and Pit Lane Rush): every number you might want to tune is here. Pure, so the browser and the
 * server read the same values.
 *
 * Rewards are Drift XP only (no P-Credits), they do not count towards the Battle Pass, and only the first
 * `dailyRewardedRuns` runs of each game each UTC day pay out. After that a game is still playable, for fun and a best score.
 */
export const MINIGAMES = {
  /** Runs per game, per UTC day, that earn XP. */
  dailyRewardedRuns: 10,
  /** The shortest gap between starting two runs of the same game. */
  minSecondsBetweenRuns: 3,
  /** How long a started run can be finished for. */
  runTtlSeconds: 15 * 60,

  duel: {
    /** Cards dealt to the player (one is played in each round). */
    handSize: 5,
    /** Car cards needed to play. */
    minCars: 3,
    winXp: 6,
    /** Extra XP for winning every round. */
    flawlessBonusXp: 3,
    lossXp: 1,
    /** The quickest a run of this many rounds can honestly be played. */
    minMsPerRound: 700,
  },

  rush: {
    /** Gates in a full run. Clearing all of them ends the run. */
    maxGates: 60,
    /** XP per gate cleared, up to `maxXp`. */
    xpPerGate: 1,
    maxXp: 10,
    /** The quickest a gate can honestly be played, including the pause that shows the result. */
    minMsPerGate: 550,
    /** The most a car's grip and steer can widen the green zone, as a fraction. */
    maxCarBonus: 0.1,
    /** A Mythic car always widens it by this much (a Mythic has the best stats there are, so it is the top bonus). */
    mythicCarBonus: 0.12,
    /** Repair units (durability) a run uses up on the car that races. At 0 the car breaks down and needs a repair consumable. */
    wearPerRun: 1,
  },
} as const;

export type MiniGameId = "duel" | "rush";
