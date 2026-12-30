import { abilityScore, driveSettings, type DrivingStyle } from "./car-abilities";
import { CLASH_SECTOR_POOL, computeSectorStatScore, type ClashSectorId, type ClashSectorSpec } from "./clash-corners";
import type { MemberCard } from "@/lib/card-roll";
import type { FullArtTier } from "@/lib/full-art-card";
import {
  CREW_CARD_SET,
  DEBUFF_CARD_SET,
  DYNAMIC_TRACK_BUFF_PRESETS,
  LOANER_CREW_DEFINITIONS,
  STARTER_LOANER_CREW_DEFINITION,
  UK_TRACK_CARD_SET,
  crewDefinitionToCardData,
  getCrewCardDefinition,
  rollClashRarityTier,
  scaleCrewCardDefinition,
  scaleDebuffCardDefinition,
  type CrewCardDefinition,
  type CrewCardModifiers,
  type DebuffCardDefinition,
  type TrackCardDefinition,
} from "@/lib/crew-cards";
import { rollTrackHazardPreset, type HazardGarageSample } from "@/lib/track-hazards";

/**
 * The highest a stat can reach DURING a battle once Crew and track buffs are added. A card's own stats stop at 25 (see
 * `getNormalizedCardStats`), but buffs are meant to take their full effect on top of that, so a 25 still gains from a Crew
 * card. This is far above anything the cards can add today (a Legend Crew card gives +8, track buffs are small), so in
 * practice nothing is clipped; it is only a safety net against a badly configured custom card.
 */
export const BATTLE_STAT_CEILING = 50;

/**
 * DriftClash Gamified Progression, UK Track Cards, Random Debuff Cards & Crew Advantage Scoring Engine
 */

export const STARTER_LOANER_CREW_CARD: MemberCard = {
  id: "loaner-crew-ziptie",
  userId: "loaner",
  ...crewDefinitionToCardData(STARTER_LOANER_CREW_DEFINITION),
  styleIds: [],
  kept: true,
  rerolled: false,
  createdAt: 0,
};

export const STARTER_LOANER_CREW_CARDS: [MemberCard, MemberCard, MemberCard] = [
  {
    id: "loaner-crew-1",
    userId: "loaner",
    ...crewDefinitionToCardData(LOANER_CREW_DEFINITIONS[0]),
    styleIds: [],
    kept: true,
    rerolled: false,
    createdAt: 0,
  },
  {
    id: "loaner-crew-2",
    userId: "loaner",
    ...crewDefinitionToCardData(LOANER_CREW_DEFINITIONS[1]),
    styleIds: [],
    kept: true,
    rerolled: false,
    createdAt: 0,
  },
  {
    id: "loaner-crew-3",
    userId: "loaner",
    ...crewDefinitionToCardData(LOANER_CREW_DEFINITIONS[2]),
    styleIds: [],
    kept: true,
    rerolled: false,
    createdAt: 0,
  },
];

export const TIER_BASE_POWER: Record<FullArtTier, number> = {
  bronze: 20,
  silver: 45,
  gold: 95,
  legend: 210,
  mythic: 450,
};

export const TIER_CLASH_BONUS: Record<FullArtTier, number> = {
  bronze: 0,
  silver: 2,
  gold: 5,
  legend: 8,
  mythic: 12,
};

export const DAILY_CLASH_WIN_REWARD_PCREDITS = 25;
export const STREAK_MILESTONE_REWARD_PCREDITS = 10;

/**
 * Calculates remaining time until next 00:00:00 UTC.
 */
export function getUtcMidnightCountdown(now = new Date()): {
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
  totalMs: number;
} {
  const nextMidnight = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      0,
      0,
      0,
      0
    )
  );
  const diffMs = Math.max(0, nextMidnight.getTime() - now.getTime());
  const totalSeconds = Math.floor(diffMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const formatted = `${hours}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
  return { hours, minutes, seconds, formatted, totalMs: diffMs };
}

export interface CardStatsObject {
  drift?: unknown;
  accel?: unknown;
  grip?: unknown;
  steer?: unknown;
}

/** Check if card stats are strictly on the legacy 1..10 scale (all 4 stats <= 10). */
export function isLegacyCardStats(stats?: CardStatsObject | null): boolean {
  if (!stats) return false;
  const vals = [
    Number(stats.drift),
    Number(stats.accel),
    Number(stats.grip),
    Number(stats.steer),
  ].filter((n) => Number.isFinite(n) && n > 0);
  if (vals.length === 0) return false;
  // A legacy card had all 4 stats on a 1..10 scale.
  // If ANY stat is > 10, the card was rolled on the 1..25 scale.
  return Math.max(...vals) <= 10;
}

/** Retrieve normalized stats for a card (1..25 scale). Self-heals legacy 1..10 cards only if all stats <= 10. */
export function getNormalizedCardStats(card?: { stats?: CardStatsObject; tier?: string } | CardStatsObject | null): {
  drift: number;
  accel: number;
  grip: number;
  steer: number;
} {
  const isCard = Boolean(card && typeof card === "object" && "stats" in card);
  const stats = (isCard ? (card as { stats?: CardStatsObject }).stats : card) as CardStatsObject | undefined;
  const isMythic = isCard && (card as { tier?: string }).tier === "mythic";

  if (isMythic) {
    return { drift: 25, accel: 25, grip: 25, steer: 25 };
  }

  const isLegacy = isLegacyCardStats(stats);
  const scale = (val: unknown): number => {
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0) return 1;
    if (isLegacy) {
      return Math.min(25, Math.max(1, Math.round(num * 2.5)));
    }
    return Math.min(25, Math.max(1, Math.round(num)));
  };

  return {
    drift: scale(stats?.drift),
    accel: scale(stats?.accel),
    grip: scale(stats?.grip),
    steer: scale(stats?.steer),
  };
}

/** Normalize stat value to 1..25 scale. If card/stats context is provided and it's a legacy card, scale by 2.5x. */
export function normalizeStatValue(
  val: unknown,
  cardOrStats?: { stats?: CardStatsObject; tier?: string } | CardStatsObject
): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 1;

  if (cardOrStats && typeof cardOrStats === "object") {
    const isCard = "stats" in cardOrStats;
    if (isCard && (cardOrStats as { tier?: string }).tier === "mythic") return 25;
    const stats = (isCard ? (cardOrStats as { stats?: CardStatsObject }).stats : cardOrStats) as CardStatsObject | undefined;
    if (isLegacyCardStats(stats)) {
      return Math.min(25, Math.max(1, Math.round(num * 2.5)));
    }
  }

  return Math.min(25, Math.max(1, Math.round(num)));
}

export function getCardPower(card: Pick<MemberCard, "tier" | "stats" | "cardType" | "crewCardId">): number {
  const base = TIER_BASE_POWER[card.tier] ?? 20;
  if (card.cardType === "crew" || card.crewCardId) {
    return base + 45;
  }
  const s = getNormalizedCardStats(card);
  const statSum = s.drift + s.accel + s.grip + s.steer;
  return base + statSum * 3;
}

export interface CollectorRankInfo {
  level: number;
  rankTitle: string;
  rankIcon: string;
  rankColorClass: string;
  totalPower: number;
  xp: number;
  currentLevelFloorXp: number;
  nextLevelXp: number;
  progressPct: number;
  tierCounts: Record<FullArtTier, number>;
}

const RANKS: Array<{
  minLevel: number;
  title: string;
  icon: string;
  colorClass: string;
}> = [
  {
    minLevel: 25,
    title: "Mythic Overlord",
    icon: "💎",
    colorClass: "border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300",
  },
  {
    minLevel: 15,
    title: "Penthouse Legend",
    icon: "👑",
    colorClass: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  {
    minLevel: 10,
    title: "Twin-Turbo Pro",
    icon: "⚡",
    colorClass: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
  },
  {
    minLevel: 6,
    title: "Tandem Specialist",
    icon: "🔥",
    colorClass: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  },
  {
    minLevel: 3,
    title: "Street Slider",
    icon: "🛞",
    colorClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  {
    minLevel: 1,
    title: "Rookie Drifter",
    icon: "🌱",
    colorClass: "border-zinc-500/40 bg-zinc-500/15 text-zinc-300",
  },
];

export function getRankForLevel(level: number) {
  return RANKS.find((r) => level >= r.minLevel) ?? RANKS[RANKS.length - 1];
}

/** The totals a collector's rank is worked out from, so it can be had without holding every card (the Hall of Fame keeps these per member). */
export interface CollectorTotals {
  totalPower: number;
  tierCounts: Record<FullArtTier, number>;
}

/** Add up a list of cards: how many of each rarity, and their total power. */
export function totalCollection(cards: MemberCard[]): CollectorTotals {
  const tierCounts: Record<FullArtTier, number> = { bronze: 0, silver: 0, gold: 0, legend: 0, mythic: 0 };
  let totalPower = 0;
  for (const card of cards) {
    tierCounts[card.tier] = (tierCounts[card.tier] ?? 0) + 1;
    totalPower += getCardPower(card);
  }
  return { totalPower, tierCounts };
}

/** The level, rank and progress for a collection's totals, with the member's Clash wins and packs opened. */
export function getCollectorProgressFromTotals(totals: CollectorTotals, clashWins = 0, packsOpened = 0): CollectorRankInfo {
  const { totalPower, tierCounts } = totals;
  const xp = totalPower + clashWins * 40 + packsOpened * 15;
  const level = Math.max(1, Math.floor(Math.sqrt(xp / 60)) + 1);
  const currentLevelFloorXp = 60 * Math.pow(level - 1, 2);
  const nextLevelXp = 60 * Math.pow(level, 2);
  const span = Math.max(1, nextLevelXp - currentLevelFloorXp);
  const progressPct = Math.min(100, Math.max(4, Math.round(((xp - currentLevelFloorXp) / span) * 100)));

  const rank = getRankForLevel(level);

  return {
    level,
    rankTitle: rank.title,
    rankIcon: rank.icon,
    rankColorClass: rank.colorClass,
    totalPower,
    xp,
    currentLevelFloorXp,
    nextLevelXp,
    progressPct,
    tierCounts,
  };
}

export function getCollectorProgress(cards: MemberCard[], clashWins = 0, packsOpened = 0): CollectorRankInfo {
  return getCollectorProgressFromTotals(totalCollection(cards), clashWins, packsOpened);
}

// ── Track Sectors & Randomised Match Corners ───────────────────────────────

// The corner types, and how each scores a car, live in clash-corners.ts.
export { CLASH_SECTOR_POOL };
export type { ClashSectorId, ClashSectorSpec };

/**
 * Randomises 3 distinct corner sectors for a fresh Drift Clash match so corner 1 isn't always predictable.
 */
export function rollThreeClashSectors(rng: () => number = Math.random): [ClashSectorSpec, ClashSectorSpec, ClashSectorSpec] {
  const shuffled = [...CLASH_SECTOR_POOL];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picked = shuffled.slice(0, 3);
  return [
    { ...picked[0], number: 1, name: `Corner 1 · ${picked[0].name}` },
    { ...picked[1], number: 2, name: `Corner 2 · ${picked[1].name}` },
    { ...picked[2], number: 3, name: `Corner 3 · ${picked[2].name}` },
  ];
}

export const CLASH_SECTORS: ClashSectorSpec[] = [
  { ...CLASH_SECTOR_POOL[0], number: 1, name: `Corner 1 · ${CLASH_SECTOR_POOL[0].name}` },
  { ...CLASH_SECTOR_POOL[1], number: 2, name: `Corner 2 · ${CLASH_SECTOR_POOL[1].name}` },
  { ...CLASH_SECTOR_POOL[2], number: 3, name: `Corner 3 · ${CLASH_SECTOR_POOL[2].name}` },
];

// ── Dynamic Track Conditions & Spin-Out Hazards ─────────────────────────────

export interface ClashTrackCondition {
  id: string;
  name: string;
  icon: string;
  badgeColor: string;
  summary: string;
  spinOutWarning: string;
}

export const CLASH_TRACK_CONDITIONS: ClashTrackCondition[] = [
  {
    id: "track-ice",
    name: "Polished Concrete Ice Rink",
    icon: "❄️",
    badgeColor: "border-cyan-500/50 bg-cyan-500/15 text-cyan-200",
    summary: "Low-grip warehouse concrete! Smooth throttle & high GRIP win.",
    spinOutWarning: "⚠️ SPIN-OUT RISK: Any car with ACCEL >= 20 and GRIP < 17 spins out (-15 pts)! Cars with GRIP >= 17 gain +8 pts.",
  },
  {
    id: "track-touge",
    name: "Tight Technical Switchbacks",
    icon: "⛰️",
    badgeColor: "border-emerald-500/50 bg-emerald-500/15 text-emerald-200",
    summary: "Narrow hairpin layout! High STEER lock dominates.",
    spinOutWarning: "⚠️ WALL-TAP RISK: Any car with ACCEL >= 22 and STEER < 20 understeers into the rail (-15 pts)! STEER >= 20 gains +8 pts.",
  },
  {
    id: "track-rain",
    name: "Blue-Hour Wet Asphalt",
    icon: "🌧️",
    badgeColor: "border-blue-500/50 bg-blue-500/15 text-blue-200",
    summary: "Standing water on the racing line! Balanced GRIP & STEER required.",
    spinOutWarning: "⚠️ OVER-ROTATE RISK: Cars with DRIFT >= 22 and GRIP < 17 spin out (-12 pts)! Cars with GRIP >= 17 gain +10 pts.",
  },
  {
    id: "track-grassroots",
    name: "Grassroots Underdog Night",
    icon: "📣",
    badgeColor: "border-amber-500/50 bg-amber-500/15 text-amber-200",
    summary: "Street-spec showcase! Judges reward low-tier builds and penalize supercars.",
    spinOutWarning: "⚖️ BRACKET HANDICAP: Bronze cars get +12 pts & Silver cars get +8 pts! Legend/Mythic cars carry -10 pts ballast.",
  },
  {
    id: "track-meihan",
    name: "Meihan Concrete Wall Entry",
    icon: "🔥",
    badgeColor: "border-rose-500/50 bg-rose-500/15 text-rose-200",
    summary: "High-speed wall ride! Judges demand massive DRIFT angle.",
    spinOutWarning: "⚠️ SHALLOW ANGLE PENALTY: Cars with DRIFT < 17 lose -12 pts! Cars with DRIFT >= 20 gain +8 pts.",
  },
  {
    id: "track-standard",
    name: "Penthouse Championship P-Tile",
    icon: "🏁",
    badgeColor: "border-purple-500/50 bg-purple-500/15 text-purple-200",
    summary: "Official PHD competition carpet/P-Tile layout.",
    spinOutWarning: "⚠️ WHEELSPIN CHECK: Unbalanced builds with ACCEL >= 22 and GRIP <= 13 lose -12 pts from wheelspin!",
  },
];

export function rollTrackCondition(): ClashTrackCondition {
  const idx = Math.floor(Math.random() * CLASH_TRACK_CONDITIONS.length);
  return CLASH_TRACK_CONDITIONS[idx] ?? CLASH_TRACK_CONDITIONS[0];
}

function applyTrackConditionModifier(
  cardTier: FullArtTier,
  stats: { drift: number; accel: number; grip: number; steer: number },
  trackCondition?: ClashTrackCondition | null,
  halfSpinPenalty = false
): { delta: number; label: string | null } {
  if (!trackCondition) return { delta: 0, label: null };
  const { drift, accel, grip, steer } = stats;
  const scalePen = (pen: number) => (halfSpinPenalty ? -Math.ceil(Math.abs(pen) / 2) : pen);

  if (trackCondition.id === "track-ice") {
    if (accel >= 20 && grip < 17) {
      const d = scalePen(-15);
      return { delta: d, label: `❄️ Ice Spin-Out (${d} pts)` };
    }
    if (grip >= 17) return { delta: 8, label: "❄️ Ice Grip (+8 pts)" };
  } else if (trackCondition.id === "track-touge") {
    if (accel >= 22 && steer < 20) {
      const d = scalePen(-15);
      return { delta: d, label: `⛰️ Hairpin Understeer (${d} pts)` };
    }
    if (steer >= 20) return { delta: 8, label: "⛰️ Touge Angle (+8 pts)" };
  } else if (trackCondition.id === "track-rain") {
    if (drift >= 22 && grip < 17) {
      const d = scalePen(-12);
      return { delta: d, label: `🌧️ Wet Over-Rotate (${d} pts)` };
    }
    if (grip >= 17) return { delta: 10, label: "🌧️ Wet Traction (+10 pts)" };
  } else if (trackCondition.id === "track-grassroots") {
    if (cardTier === "bronze") return { delta: 12, label: "📣 Grassroots Bronze (+12 pts)" };
    if (cardTier === "silver") return { delta: 8, label: "📣 Grassroots Silver (+8 pts)" };
    if (cardTier === "legend" || cardTier === "mythic") {
      return { delta: -10, label: "⚖️ Supercar Ballast (-10 pts)" };
    }
  } else if (trackCondition.id === "track-meihan") {
    if (drift < 17) {
      const d = scalePen(-12);
      return { delta: d, label: `🔥 Shallow Entry (${d} pts)` };
    }
    if (drift >= 20) return { delta: 8, label: "🔥 Wall Commitment (+8 pts)" };
  } else if (trackCondition.id === "track-standard") {
    if (accel >= 22 && grip <= 13) {
      const d = scalePen(-12);
      return { delta: d, label: `⚠️ Wheelspin (${d} pts)` };
    }
  }

  return { delta: 0, label: null };
}

// ── Base Sector Score Calculation (Single Side Preview & Self-Buffs) ────────

export function scoreCardForSector(
  card: Pick<MemberCard, "tier" | "stats">,
  sectorId: ClashSectorSpec["id"],
  trackCondition?: ClashTrackCondition | null,
  crewCard?: Pick<MemberCard, "crewCardId" | "name" | "tier"> | null
): {
  total: number;
  statScore: number;
  tierBonus: number;
  breakdown: string;
  warning?: string | null;
} {
  const { drift: rawDrift, accel: rawAccel, grip: rawGrip, steer: rawSteer } = getNormalizedCardStats(card);

  let drift = rawDrift;
  let accel = rawAccel;
  let grip = rawGrip;
  let steer = rawSteer;

  const crewId = crewCard?.crewCardId ?? crewCard?.name ?? null;
  const rawCrewDef = crewId ? getCrewCardDefinition(crewId) : null;
  const crewDef = rawCrewDef && crewCard?.tier
    ? scaleCrewCardDefinition(rawCrewDef, crewCard.tier)
    : rawCrewDef;
  const crewMods = crewDef?.modifiers;

  // Symmetric / Self Stat Modifiers from Crew Card (100% positive buffs, capped at BATTLE_STAT_CEILING)
  if (crewMods) {
    if (crewMods.minStatFloor && crewMods.minStatFloor > 0) {
      drift = Math.max(drift, crewMods.minStatFloor);
      accel = Math.max(accel, crewMods.minStatFloor);
      grip = Math.max(grip, crewMods.minStatFloor);
      steer = Math.max(steer, crewMods.minStatFloor);
    }
    if (crewMods.boostWeakestStat && crewMods.boostWeakestStat > 0) {
      const minVal = Math.min(drift, accel, grip, steer);
      if (drift === minVal) drift = Math.max(drift, Math.min(BATTLE_STAT_CEILING, drift + crewMods.boostWeakestStat));
      else if (accel === minVal) accel = Math.max(accel, Math.min(BATTLE_STAT_CEILING, accel + crewMods.boostWeakestStat));
      else if (grip === minVal) grip = Math.max(grip, Math.min(BATTLE_STAT_CEILING, grip + crewMods.boostWeakestStat));
      else steer = Math.max(steer, Math.min(BATTLE_STAT_CEILING, steer + crewMods.boostWeakestStat));
    }
    if (crewMods.driftBonus && crewMods.driftBonus > 0) {
      drift = Math.max(drift, Math.min(BATTLE_STAT_CEILING, drift + crewMods.driftBonus));
    }
    if (crewMods.accelBonus && crewMods.accelBonus > 0) {
      accel = Math.max(accel, Math.min(BATTLE_STAT_CEILING, accel + crewMods.accelBonus));
    }
    if (crewMods.gripBonus && crewMods.gripBonus > 0) {
      grip = Math.max(grip, Math.min(BATTLE_STAT_CEILING, grip + crewMods.gripBonus));
    }
    if (crewMods.steerBonus && crewMods.steerBonus > 0) {
      steer = Math.max(steer, Math.min(BATTLE_STAT_CEILING, steer + crewMods.steerBonus));
    }
  }

  const sectorCalc = computeSectorStatScore(sectorId, { drift, accel, grip, steer });
  const statScore = sectorCalc.score;
  const breakdown = sectorCalc.breakdown;

  const tierBonus =
    crewId === "crew-11-tech-scrutineer" ? 0 : TIER_CLASH_BONUS[card.tier] ?? 0;

  const halfSpin = crewId === "crew-24-dual-gain-gyro";
  const trackMod = applyTrackConditionModifier(
    card.tier,
    { drift, accel, grip, steer },
    trackCondition,
    halfSpin
  );
  let extra = trackMod.delta;
  const warning = trackMod.label;

  if (crewId === "crew-01-polished-ice" && grip >= 17) extra += 8;
  if (crewId === "crew-02-rain-tarmac" && grip >= 17) extra += 8;
  if (crewId === "crew-03-wall-clip-zone" && (sectorId === "wallride" || sectorId === "infield")) extra += 5;
  if (
    crewId === "crew-04-boost-ban" &&
    rawDrift <= 20 &&
    rawAccel <= 20 &&
    rawGrip <= 20 &&
    rawSteer <= 20
  ) {
    extra += 8;
  }
  if (crewId === "crew-09-grassroots-hero") {
    if (card.tier === "bronze") extra += 18;
    else if (card.tier === "silver") extra += 10;
  }
  if (crewId === "crew-11-tech-scrutineer") {
    extra += card.tier === "bronze" || card.tier === "silver" ? 12 : 8;
  }
  if (crewId === "crew-12-ziptie-tuner") extra += 3;
  if (crewId === "crew-14-home-track-line") {
    extra += card.tier === "bronze" || card.tier === "silver" ? 10 : 5;
  }
  if (crewId === "crew-15-touge-hairpins" && steer >= 17) extra += 8;
  if (
    crewId === "crew-16-meihan-wall-ride" &&
    (sectorId === "entry" || sectorId === "sweeper" || sectorId === "wallride") &&
    drift >= 20
  ) {
    extra += 10;
  }
  if (crewId === "crew-17-fresh-asphalt") extra += 3;
  if (
    crewId === "crew-18-smoke-screen" &&
    (sectorId === "entry" || sectorId === "sweeper" || sectorId === "wallride") &&
    drift >= 17
  ) {
    extra += 5;
  }
  if (
    crewId === "crew-20-proximity-laser" &&
    (sectorId === "chase" || sectorId === "hairpin" || sectorId === "wallride") &&
    steer >= 17
  ) {
    extra += 8;
  }
  if (crewId === "crew-25-ti-turnbuckles") extra += 5;
  if (crewId === "crew-28-vip-judge-box") extra += 10;
  if (crewId === "crew-29-p1-qualifier") {
    if (sectorId === "entry" || sectorId === "sweeper") extra += 10;
    if (sectorId === "wallride" || sectorId === "infield") extra += 5;
  }
  if (crewId === "crew-30-twin-drift-sync") {
    if (sectorId === "chase" || sectorId === "hairpin") extra += 12;
    if (sectorId === "wallride" || sectorId === "infield") extra += 8;
  }

  const total = Math.max(5, statScore + tierBonus + extra);
  return {
    total,
    statScore,
    tierBonus,
    breakdown: `${breakdown}${tierBonus ? ` + ${tierBonus} Tier` : ""}${extra !== 0 ? ` (${extra > 0 ? `+${extra}` : extra} Mod)` : ""}`,
    warning,
  };
}

/**
 * Auto-optimizes a pool of Car Cards for the 3 Clash Sectors given a Track Condition and equipped Crew Card.
 * Used for both the Player's "Auto-Optimize" button and the Rival Challenger's automatic sector assignment.
 */
export function optimizeLineupForTrack(
  carCards: MemberCard[],
  trackCondition: ClashTrackCondition,
  crewCard: MemberCard | null,
  sectors: ClashSectorSpec[] = CLASH_SECTORS
): [MemberCard, MemberCard, MemberCard] {
  const pool = carCards.slice();
  while (pool.length < 3 && pool.length > 0) {
    pool.push(pool[0]);
  }
  const usedIndices = new Set<number>();
  const picked: MemberCard[] = [];

  for (const sector of sectors) {
    let bestIdx = pool.findIndex((_, idx) => !usedIndices.has(idx));
    if (bestIdx === -1) bestIdx = 0;
    let bestScore = -999;

    for (let i = 0; i < pool.length; i++) {
      if (usedIndices.has(i)) continue;
      const s = scoreCardForSector(pool[i], sector.id, trackCondition, crewCard).total;
      if (s > bestScore) {
        bestScore = s;
        bestIdx = i;
      }
    }

    usedIndices.add(bestIdx);
    picked.push(pool[bestIdx]);
  }

  return [picked[0], picked[1], picked[2]];
}

// ── Full 3-Sector Head-to-Head Matchup Evaluation (Both Crew Cards Active) ──

export interface EvaluatedSectorResult {
  sector: ClashSectorSpec;
  playerCard: MemberCard;
  rivalCard: MemberCard;
  playerScore: number;
  rivalScore: number;
  playerBreakdown: string;
  rivalBreakdown: string;
  effectsTriggered: string[];
  won: boolean;
  tied: boolean;
}

function evaluateOneSideInSector(params: {
  myCard: MemberCard;
  oppCard: MemberCard;
  myCrewCard: MemberCard | null;
  oppCrewCard: MemberCard | null;
  sector: ClashSectorSpec;
  trackCondition: ClashTrackCondition;
  isMyAceSector: boolean;
  sideLabel: "You" | "Rival";
  effectsTriggered: string[];
}): {
  score: number;
  breakdown: string;
} {
  const {
    myCard,
    oppCard,
    myCrewCard,
    oppCrewCard,
    sector,
    trackCondition,
    isMyAceSector,
    sideLabel,
    effectsTriggered,
  } = params;

  const myCrewDef = getCrewCardDefinition(myCrewCard?.crewCardId ?? myCrewCard?.name ?? myCrewCard?.id);
  const oppCrewDef = getCrewCardDefinition(oppCrewCard?.crewCardId ?? oppCrewCard?.name ?? oppCrewCard?.id);
  const myCrewId = myCrewDef?.id ?? myCrewCard?.crewCardId ?? null;
  const oppCrewId = oppCrewDef?.id ?? oppCrewCard?.crewCardId ?? null;

  const rawDrift = Number(myCard.stats?.drift) || 0;
  const rawAccel = Number(myCard.stats?.accel) || 0;
  const rawGrip = Number(myCard.stats?.grip) || 0;
  const rawSteer = Number(myCard.stats?.steer) || 0;
  const myRawTotal = rawDrift + rawAccel + rawGrip + rawSteer;

  const oppRawDrift = Number(oppCard.stats?.drift) || 0;
  const oppRawAccel = Number(oppCard.stats?.accel) || 0;
  const oppRawGrip = Number(oppCard.stats?.grip) || 0;
  const oppRawSteer = Number(oppCard.stats?.steer) || 0;
  const oppRawTotal = oppRawDrift + oppRawAccel + oppRawGrip + oppRawSteer;

  let drift = rawDrift;
  let accel = rawAccel;
  let grip = rawGrip;
  let steer = rawSteer;

  // 1. Self Crew Stat Buffs
  if (myCrewId === "crew-19-inverted-grid") {
    if (drift <= 10) drift = 18;
    if (accel <= 10) accel = 18;
    if (grip <= 10) grip = 18;
    if (steer <= 10) steer = 18;
  }
  if (myCrewId === "crew-12-ziptie-tuner") {
    const minVal = Math.min(drift, accel, grip, steer);
    if (minVal < 18) {
      if (drift === minVal) drift = Math.min(18, drift + 3);
      else if (accel === minVal) accel = Math.min(18, accel + 3);
      else if (grip === minVal) grip = Math.min(18, grip + 3);
      else steer = Math.min(18, steer + 3);
    }
  }
  if (myCrewId === "crew-06-shallow-protest") steer = Math.min(BATTLE_STAT_CEILING, steer + 3);
  if (myCrewId === "crew-17-fresh-asphalt") grip = Math.min(BATTLE_STAT_CEILING, grip + 3);
  if (myCrewId === "crew-21-turbo-map") {
    accel = Math.min(BATTLE_STAT_CEILING, accel + 3);
    drift = Math.min(BATTLE_STAT_CEILING, drift + 3);
  }
  if (myCrewId === "crew-22-ackerman-knuckles") {
    steer = Math.min(BATTLE_STAT_CEILING, steer + 3);
    drift = Math.min(BATTLE_STAT_CEILING, drift + 3);
  }
  if (myCrewId === "crew-23-brass-bulkhead") {
    grip = Math.min(BATTLE_STAT_CEILING, grip + 3);
    accel = Math.min(BATTLE_STAT_CEILING, accel + 3);
  }
  if (myCrewId === "crew-24-dual-gain-gyro") steer = Math.min(BATTLE_STAT_CEILING, steer + 3);
  if (
    myCrewId === "crew-26-carbon-flex-deck" &&
    (sector.id === "chase" || sector.id === "wallride")
  ) {
    grip = Math.min(BATTLE_STAT_CEILING, grip + 3);
    steer = Math.min(BATTLE_STAT_CEILING, steer + 3);
  }

  // 2. Opponent Crew Stat Debuffs against this car
  if (oppCrewId === "crew-19-inverted-grid") {
    if (drift >= 24 || accel >= 24 || grip >= 24 || steer >= 24) {
      if (drift >= 24) drift = 20;
      if (accel >= 24) accel = 20;
      if (grip >= 24) grip = 20;
      if (steer >= 24) steer = 20;
      effectsTriggered.push(`🔄 Inverted Grid: ${sideLabel} top stats trimmed to 20`);
    }
  }
  if (oppCrewId === "crew-08-rf-glitch") {
    steer = Math.max(1, steer - 1);
    drift = Math.max(1, drift - 1);
    effectsTriggered.push(`📡 Signal Glitch: ${sideLabel} -1 STEER & -1 DRIFT`);
  }

  // 3. Symmetric Works Spec Cap (if either side equipped it)
  if (myCrewId === "crew-04-boost-ban" || oppCrewId === "crew-04-boost-ban") {
    if (drift > 20 || accel > 20 || grip > 20 || steer > 20) {
      drift = Math.min(20, drift);
      accel = Math.min(20, accel);
      grip = Math.min(20, grip);
      steer = Math.min(20, steer);
      effectsTriggered.push(`🚨 Factory Spec Cap: ${sideLabel} stats capped at 20`);
    }
  }

  // 4. Base Sector Stat Score
  const sectorCalc = computeSectorStatScore(sector.id, { drift, accel, grip, steer });
  const statScore = sectorCalc.score;
  const breakdown = sectorCalc.breakdown;

  // 5. Tier Bonus
  const nullifyTier =
    myCrewId === "crew-11-tech-scrutineer" ||
    oppCrewId === "crew-11-tech-scrutineer" ||
    (oppCrewId === "crew-28-vip-judge-box" && sector.id === "wallride");
  const tierBonus = nullifyTier ? 0 : TIER_CLASH_BONUS[myCard.tier] ?? 0;

  if (
    oppCrewId === "crew-28-vip-judge-box" &&
    sector.id === "wallride" &&
    (TIER_CLASH_BONUS[myCard.tier] ?? 0) > 0
  ) {
    effectsTriggered.push(`🕶️ VIP Judge Box: ${sideLabel} S3 Tier Bonus cancelled`);
  }

  // 6. Track Condition Modifier
  const halfSpin = myCrewId === "crew-24-dual-gain-gyro";
  const trackMod = applyTrackConditionModifier(
    myCard.tier,
    { drift, accel, grip, steer },
    trackCondition,
    halfSpin
  );
  let extra = trackMod.delta;
  if (trackMod.label) {
    effectsTriggered.push(`${sideLabel}: ${trackMod.label}`);
  }

  // 7. Self Crew Flat Bonuses
  if (myCrewId === "crew-01-polished-ice" && grip >= 17) extra += 8;
  if (myCrewId === "crew-02-rain-tarmac" && grip >= 17) extra += 8;
  if (myCrewId === "crew-03-wall-clip-zone" && sector.id === "wallride") extra += 5;
  if (
    myCrewId === "crew-04-boost-ban" &&
    rawDrift <= 20 &&
    rawAccel <= 20 &&
    rawGrip <= 20 &&
    rawSteer <= 20
  ) {
    extra += 8;
  }
  if (myCrewId === "crew-09-grassroots-hero") {
    if (myCard.tier === "bronze") {
      extra += 7;
      effectsTriggered.push(`📣 Grassroots Favorite: ${sideLabel} +7 pts (Bronze)`);
    } else if (myCard.tier === "silver") {
      extra += 4;
      effectsTriggered.push(`📣 Grassroots Favorite: ${sideLabel} +4 pts (Silver)`);
    }
  }
  if (myCrewId === "crew-10-box-stock-killer" && myRawTotal < oppRawTotal) {
    extra += 5;
    effectsTriggered.push(`📦 Box-Stock Killer: ${sideLabel} +5 pts (${myRawTotal}/100 vs ${oppRawTotal}/100)`);
  }
  if (myCrewId === "crew-11-tech-scrutineer") {
    extra += myCard.tier === "bronze" || myCard.tier === "silver" ? 5 : 3;
  }
  if (myCrewId === "crew-12-ziptie-tuner") extra += 1;
  if (
    myCrewId === "crew-13-giant-slayer" &&
    myCard.tier !== "legend" &&
    myCard.tier !== "mythic" &&
    (oppCard.tier === "legend" || oppCard.tier === "mythic")
  ) {
    extra += 4;
    effectsTriggered.push(`🗡️ Giant Slayer: ${sideLabel} +4 pts vs Legend`);
  }
  if (myCrewId === "crew-14-home-track-line") {
    extra += myCard.tier === "bronze" || myCard.tier === "silver" ? 4 : 2;
  }
  if (myCrewId === "crew-15-touge-hairpins" && steer >= 17) extra += 8;
  if (
    myCrewId === "crew-16-meihan-wall-ride" &&
    (sector.id === "entry" || sector.id === "wallride") &&
    drift >= 20
  ) {
    extra += 8;
  }
  if (myCrewId === "crew-17-fresh-asphalt") extra += 3;
  if (
    myCrewId === "crew-18-smoke-screen" &&
    (sector.id === "entry" || sector.id === "wallride") &&
    drift >= 17
  ) {
    extra += 5;
  }
  if (
    myCrewId === "crew-20-proximity-laser" &&
    (sector.id === "chase" || sector.id === "wallride") &&
    steer >= 17
  ) {
    extra += 8;
  }
  if (myCrewId === "crew-25-ti-turnbuckles") extra += 2;
  if (myCrewId === "crew-28-vip-judge-box") extra += 4;
  if (myCrewId === "crew-29-p1-qualifier") {
    if (sector.id === "entry") extra += 4;
    if (sector.id === "wallride") extra += 2;
  }
  if (myCrewId === "crew-30-twin-drift-sync") {
    if (sector.id === "chase") extra += 5;
    if (sector.id === "wallride") extra += 3;
  }

  const score = Math.max(5, statScore + tierBonus + extra);
  return {
    score,
    breakdown: `${breakdown}${tierBonus ? ` + ${tierBonus} Tier` : ""}${extra !== 0 ? ` (${extra > 0 ? `+${extra}` : extra} Mod)` : ""}`,
  };
}

export function evaluateClashMatchup(params: {
  playerCards: MemberCard[];
  rivalCards: MemberCard[];
  crewCard: MemberCard | null;
  rivalCrewCard?: MemberCard | null;
  trackCondition: ClashTrackCondition;
}): EvaluatedSectorResult[] {
  const {
    playerCards,
    rivalCards,
    crewCard,
    rivalCrewCard = STARTER_LOANER_CREW_CARD,
    trackCondition,
  } = params;

  const rawPCrewDef = getCrewCardDefinition(crewCard?.crewCardId ?? crewCard?.name ?? crewCard?.id);
  const pCrewDef = rawPCrewDef && crewCard?.tier ? scaleCrewCardDefinition(rawPCrewDef, crewCard.tier) : rawPCrewDef;
  const rawRCrewDef = getCrewCardDefinition(rivalCrewCard?.crewCardId ?? rivalCrewCard?.name ?? rivalCrewCard?.id);
  const rCrewDef = rawRCrewDef && rivalCrewCard?.tier ? scaleCrewCardDefinition(rawRCrewDef, rivalCrewCard.tier) : rawRCrewDef;
  const pCrewId = pCrewDef?.id ?? crewCard?.crewCardId ?? null;
  const rCrewId = rCrewDef?.id ?? rivalCrewCard?.crewCardId ?? null;

  // Identify each side's highest base-scoring sector (for #07 Rear Tire De-Bead)
  const rawPlayerScores = CLASH_SECTORS.map((sec, idx) => {
    const pc = playerCards[idx] ?? playerCards[0];
    return scoreCardForSector(pc, sec.id, trackCondition, null).total;
  });
  let maxPlayerIdx = 0;
  for (let i = 1; i < rawPlayerScores.length; i++) {
    if (rawPlayerScores[i] > rawPlayerScores[maxPlayerIdx]) maxPlayerIdx = i;
  }

  const rawRivalScores = CLASH_SECTORS.map((sec, idx) => {
    const rc = rivalCards[idx] ?? rivalCards[0];
    return scoreCardForSector(rc, sec.id, trackCondition, null).total;
  });
  let maxRivalIdx = 0;
  for (let i = 1; i < rawRivalScores.length; i++) {
    if (rawRivalScores[i] > rawRivalScores[maxRivalIdx]) maxRivalIdx = i;
  }

  return CLASH_SECTORS.map((sector, idx) => {
    const pCard = playerCards[idx] ?? playerCards[0];
    const rCard = rivalCards[idx] ?? rivalCards[0];
    const effectsTriggered: string[] = [];

    const pRes = evaluateOneSideInSector({
      myCard: pCard,
      oppCard: rCard,
      myCrewCard: crewCard,
      oppCrewCard: rivalCrewCard,
      sector,
      trackCondition,
      isMyAceSector: idx === maxPlayerIdx,
      sideLabel: "You",
      effectsTriggered,
    });

    const rRes = evaluateOneSideInSector({
      myCard: rCard,
      oppCard: pCard,
      myCrewCard: rivalCrewCard,
      oppCrewCard: crewCard,
      sector,
      trackCondition,
      isMyAceSector: idx === maxRivalIdx,
      sideLabel: "Rival",
      effectsTriggered,
    });

    let pScore = pRes.score;
    let rScore = rRes.score;

    // #27 "One More Time!" Crowd Call — clutch overtake if trailing by 5 pts or less
    if (pCrewId === "crew-27-one-more-time" && rScore > pScore && rScore - pScore <= 5) {
      pScore += 6;
      effectsTriggered.push('📢 "One More Time!" Call: You +6 pts clutch overtake!');
    }
    if (rCrewId === "crew-27-one-more-time" && pScore > rScore && pScore - rScore <= 5) {
      rScore += 6;
      effectsTriggered.push('📢 "One More Time!" Call: Rival +6 pts clutch overtake!');
    }

    if (effectsTriggered.length === 0) {
      if (pCrewDef) effectsTriggered.push(`You: ${pCrewDef.icon} ${pCrewDef.name}`);
      if (rCrewDef) effectsTriggered.push(`Rival: ${rCrewDef.icon} ${rCrewDef.name}`);
    }

    return {
      sector,
      playerCard: pCard,
      rivalCard: rCard,
      playerScore: pScore,
      rivalScore: rScore,
      playerBreakdown: pRes.breakdown,
      rivalBreakdown: rRes.breakdown,
      effectsTriggered,
      won: pScore > rScore,
      tied: pScore === rScore,
    };
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// NEW 3-CORNER TANDEM CLASH ENGINE:
//  - UK Track Card (Buff + Debuff)
//  - 1 Played Crew Advantage Card per Corner (out of 3)
//  - 1 Random Debuff Card per Corner applied to BOTH drivers
// ═════════════════════════════════════════════════════════════════════════════

/**
 * Rolls a random UK Track venue (all Gold venue cards), then independently rolls a random Track Buff
 * and a random Track Hazard from the dynamic presets pool, so every match gets a fresh randomised combo.
 */
export function rollUkTrackCard(
  pool: TrackCardDefinition[] = UK_TRACK_CARD_SET,
  rng: () => number = Math.random,
  /** Members and their garage cars. When given, hazards built around them can come up too. */
  hazardSamples: HazardGarageSample[] = []
): TrackCardDefinition {
  const list = pool.length > 0 ? pool : UK_TRACK_CARD_SET;
  const venue = list[Math.floor(rng() * list.length)] ?? UK_TRACK_CARD_SET[0];

  const buffPreset =
    DYNAMIC_TRACK_BUFF_PRESETS[Math.floor(rng() * DYNAMIC_TRACK_BUFF_PRESETS.length)] ??
    DYNAMIC_TRACK_BUFF_PRESETS[0];
  const hazardPreset = rollTrackHazardPreset(rng, hazardSamples);

  const b = buffPreset.rules ?? {};
  const d = hazardPreset.rules ?? {};

  return {
    ...venue,
    tier: "gold",
    ability: `BUFF: ${buffPreset.name.toUpperCase()} · HAZARD: ${hazardPreset.name.toUpperCase()}`.slice(0, 60),
    effect: `${venue.region}. Dynamic match conditions — 🇬🇧 Track Buff: ${buffPreset.label}. ⚠️ Track Hazard: ${hazardPreset.label}.`,
    buffLabel: buffPreset.label,
    debuffLabel: hazardPreset.label,
    rules: {
      driftBuff: b.driftBuff,
      accelBuff: b.accelBuff,
      gripBuff: b.gripBuff,
      steerBuff: b.steerBuff,
      buffCondition: b.buffCondition,
      debuffCondition: d.debuffCondition,
    },
  };
}

export function rollThreeDebuffCards(
  pool: DebuffCardDefinition[] = DEBUFF_CARD_SET,
  rng: () => number = Math.random
): [DebuffCardDefinition, DebuffCardDefinition, DebuffCardDefinition] {
  const list = (pool.length >= 3 ? pool : DEBUFF_CARD_SET).slice();
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  // Odds spin on Debuff rarities: Bronze (Standard 72.5%), Silver (1 in 5, 20%), Gold (1 in 20, 5%), Legend (1 in 40, 2.5%)
  return [
    scaleDebuffCardDefinition(list[0], rollClashRarityTier(rng)),
    scaleDebuffCardDefinition(list[1] ?? list[0], rollClashRarityTier(rng)),
    scaleDebuffCardDefinition(list[2] ?? list[0], rollClashRarityTier(rng)),
  ];
}

export interface DebuffBreakdown {
  driftPenalty: number;
  accelPenalty: number;
  gripPenalty: number;
  steerPenalty: number;
  effectiveDriftPenalty: number;
  effectiveAccelPenalty: number;
  effectiveGripPenalty: number;
  effectiveSteerPenalty: number;
  hasCondition: boolean;
  conditionMet: boolean;
  conditionStat?: "drift" | "accel" | "grip" | "steer";
  conditionOp?: ">=" | "<=";
  conditionThreshold: number;
  conditionExtraPenalty: number;
  effectiveConditionPenalty: number;
  conditionLabel?: string;
  flatPenalty: number;
  effectiveFlatPenalty: number;
  hasTrackHazard: boolean;
  trackHazardMet: boolean;
  trackHazardPenalty: number;
  effectiveTrackHazardPenalty: number;
  trackHazardLabel?: string;
  totalDebuffPoints: number;
  shieldPercent: number;
  hasAnyDebuff: boolean;
  statSummaryParts: string[];
  pointSummaryParts: string[];
  totalSummary: string;
}

/**
 * What is left of a penalty after a Crew shield. The shield blocks `shield` (0 to 1) of the penalty, rounded to the
 * nearest whole point, with halves going to the shielded player. So a 100% shield blocks everything, a 50% shield
 * blocks half (a 3-point penalty becomes 1), and no shield above 0% ever blocks nothing from a penalty it could
 * reasonably stop. Every shielded penalty in the game goes through this one rule.
 */
export function shieldedPenalty(penalty: number, shield: number): number {
  if (!(penalty > 0)) return 0;
  const s = Math.min(1, Math.max(0, shield));
  const blocked = Math.floor(penalty * s + 0.5);
  return Math.max(0, penalty - blocked);
}

export function computeDebuffBreakdown(params: {
  card: MemberCard;
  debuffCard?: DebuffCardDefinition | null;
  trackCard?: TrackCardDefinition | null;
  shield?: number;
}): DebuffBreakdown {
  const { card, debuffCard, trackCard, shield: rawShield = 0 } = params;
  const shield = Math.min(1, Math.max(0, rawShield));
  const shieldPercent = Math.round(shield * 100);

  const { drift: rawDrift, accel: rawAccel, grip: rawGrip, steer: rawSteer } = getNormalizedCardStats(card);
  const rawMap = { drift: rawDrift, accel: rawAccel, grip: rawGrip, steer: rawSteer };

  const pen = debuffCard?.penalties ?? {};
  const driftPenalty = pen.driftPenalty ?? 0;
  const accelPenalty = pen.accelPenalty ?? 0;
  const gripPenalty = pen.gripPenalty ?? 0;
  const steerPenalty = pen.steerPenalty ?? 0;

  const effectiveDriftPenalty = shieldedPenalty(driftPenalty, shield);
  const effectiveAccelPenalty = shieldedPenalty(accelPenalty, shield);
  const effectiveGripPenalty = shieldedPenalty(gripPenalty, shield);
  const effectiveSteerPenalty = shieldedPenalty(steerPenalty, shield);

  // Condition
  const hasCondition = Boolean(pen.condition);
  let conditionMet = false;
  const conditionStat = pen.condition?.stat;
  const conditionOp = pen.condition?.op;
  let conditionThreshold = 0;
  const conditionExtraPenalty = pen.condition?.extraPenalty ?? 0;
  let effectiveConditionPenalty = 0;
  let conditionLabel = "";

  if (pen.condition) {
    conditionThreshold =
      pen.condition.threshold <= 10
        ? Math.round(pen.condition.threshold * 2.5)
        : pen.condition.threshold;
    const statVal = rawMap[pen.condition.stat];
    conditionMet =
      pen.condition.op === ">="
        ? statVal >= conditionThreshold
        : statVal <= conditionThreshold;
  }

  // Flat penalty. The flat and conditional point penalties are shielded together and rounded once, so the shield
  // takes off the right share of the total and the two lines always add up to it.
  const flatPenalty = pen.flatPenalty ?? 0;
  const pointPenaltyAfterShield = shieldedPenalty(flatPenalty + (conditionMet ? conditionExtraPenalty : 0), shield);
  const effectiveFlatPenalty = Math.min(pointPenaltyAfterShield, shieldedPenalty(flatPenalty, shield));
  effectiveConditionPenalty = pointPenaltyAfterShield - effectiveFlatPenalty;
  if (pen.condition && conditionMet) {
    conditionLabel = `${pen.condition.stat.toUpperCase()} ${pen.condition.op} ${conditionThreshold} (-${effectiveConditionPenalty} PTS)`;
  }

  // Track Hazard
  const tRules = trackCard?.rules ?? {};
  const hasTrackHazard = Boolean(tRules.debuffCondition);
  let trackHazardMet = false;
  let trackHazardPenalty = 0;
  let effectiveTrackHazardPenalty = 0;
  let trackHazardLabel = "";

  if (tRules.debuffCondition) {
    const dc = tRules.debuffCondition;
    const resolveDcThreshold = (th?: number, fallback = 20) => {
      if (th === undefined) return fallback;
      return th <= 10 ? Math.round(th * 2.5) : th;
    };
    if (dc.type === "high_tier" && (card.tier === "legend" || card.tier === "mythic")) {
      trackHazardMet = true;
    } else if (dc.type === "stat_min" && dc.stat && rawMap[dc.stat] >= resolveDcThreshold(dc.threshold, 22)) {
      trackHazardMet = true;
    } else if (dc.type === "stat_max" && dc.stat && rawMap[dc.stat] <= resolveDcThreshold(dc.threshold, 15)) {
      trackHazardMet = true;
    }
    if (trackHazardMet) {
      trackHazardPenalty = dc.penaltyPoints;
      effectiveTrackHazardPenalty = shieldedPenalty(dc.penaltyPoints, shield);
      trackHazardLabel = `Track Hazard (-${effectiveTrackHazardPenalty} PTS)`;
    }
  }

  const totalDebuffPoints = effectiveFlatPenalty + effectiveConditionPenalty;

  const statSummaryParts: string[] = [];
  if (effectiveDriftPenalty > 0) statSummaryParts.push(`-${effectiveDriftPenalty} DRIFT`);
  if (effectiveAccelPenalty > 0) statSummaryParts.push(`-${effectiveAccelPenalty} ACCEL`);
  if (effectiveGripPenalty > 0) statSummaryParts.push(`-${effectiveGripPenalty} GRIP`);
  if (effectiveSteerPenalty > 0) statSummaryParts.push(`-${effectiveSteerPenalty} STEER`);

  const pointSummaryParts: string[] = [];
  if (conditionMet && effectiveConditionPenalty > 0) {
    pointSummaryParts.push(`-${effectiveConditionPenalty} PTS (${pen.condition?.stat.toUpperCase()} ${pen.condition?.op} ${conditionThreshold})`);
  }
  if (effectiveFlatPenalty > 0) {
    pointSummaryParts.push(`-${effectiveFlatPenalty} PTS`);
  }

  const hasAnyDebuff = statSummaryParts.length > 0 || totalDebuffPoints > 0;

  let totalSummary = "None";
  if (hasAnyDebuff) {
    const items: string[] = [];
    if (statSummaryParts.length > 0) {
      items.push(statSummaryParts.join(", "));
    }
    if (totalDebuffPoints > 0) {
      items.push(`-${totalDebuffPoints} PTS`);
    }
    totalSummary = items.join(" & ");
    if (shieldPercent > 0) {
      totalSummary += ` (🛡️ ${shieldPercent}% shielded)`;
    }
  }

  return {
    driftPenalty,
    accelPenalty,
    gripPenalty,
    steerPenalty,
    effectiveDriftPenalty,
    effectiveAccelPenalty,
    effectiveGripPenalty,
    effectiveSteerPenalty,
    hasCondition,
    conditionMet,
    conditionStat,
    conditionOp,
    conditionThreshold,
    conditionExtraPenalty,
    effectiveConditionPenalty,
    conditionLabel,
    flatPenalty,
    effectiveFlatPenalty,
    hasTrackHazard,
    trackHazardMet,
    trackHazardPenalty,
    effectiveTrackHazardPenalty,
    trackHazardLabel,
    totalDebuffPoints,
    shieldPercent,
    hasAnyDebuff,
    statSummaryParts,
    pointSummaryParts,
    totalSummary,
  };
}

export interface TrackBreakdownBadge {
  text: string;
  type: "buff" | "hazard" | "neutral";
}

export interface TrackBreakdown {
  trackName: string;
  trackIcon: string;
  region: string;
  statBuffParts: string[];
  buffConditionMet: boolean;
  buffPoints: number;
  buffConditionLabel?: string;
  hazardTriggered: boolean;
  hazardPenalty: number;
  effectiveHazardPenalty: number;
  hazardLabel?: string;
  totalNetPoints: number;
  totalSummary: string;
  badges: TrackBreakdownBadge[];
}

/**
 * The stat points a track gives one car. When the track's buff has a condition (a rarity, a low stat and so on) the stats
 * only go to cars that meet it, matching the track's own wording. Without a condition every car gets them.
 */
export function trackStatBuffs(
  card: MemberCard,
  trackCard?: TrackCardDefinition | null
): { drift: number; accel: number; grip: number; steer: number } {
  const r = trackCard?.rules ?? {};
  const applies = !r.buffCondition || computeTrackBreakdown({ card, trackCard }).buffConditionMet;
  return applies
    ? { drift: r.driftBuff ?? 0, accel: r.accelBuff ?? 0, grip: r.gripBuff ?? 0, steer: r.steerBuff ?? 0 }
    : { drift: 0, accel: 0, grip: 0, steer: 0 };
}

export function computeTrackBreakdown(params: {
  card: MemberCard;
  trackCard?: TrackCardDefinition | null;
  shield?: number;
}): TrackBreakdown {
  const { card, trackCard, shield: rawShield = 0 } = params;
  const shield = Math.min(1, Math.max(0, rawShield));
  const shieldPercent = Math.round(shield * 100);

  const tRules = trackCard?.rules ?? {};
  const stats = getNormalizedCardStats(card);
  const rawDrift = stats.drift;
  const rawAccel = stats.accel;
  const rawGrip = stats.grip;
  const rawSteer = stats.steer;
  const rawTotal = rawDrift + rawAccel + rawGrip + rawSteer;
  const rawMap = { drift: rawDrift, accel: rawAccel, grip: rawGrip, steer: rawSteer };

  // 2. Conditional Buff Points
  let buffConditionMet = false;
  let buffPoints = 0;
  let buffConditionLabel: string | undefined;

  if (tRules.buffCondition) {
    const bc = tRules.buffCondition;
    const resolveStatThreshold = (th?: number, fallback = 15) => {
      if (th === undefined) return fallback;
      return th <= 10 ? Math.round(th * 2.5) : th;
    };

    if (bc.type === "always") {
      buffConditionMet = true;
      buffConditionLabel = `+${bc.bonusPoints} PTS (Track Bonus)`;
    } else if (bc.type === "underdog_tier" && (card.tier === "bronze" || card.tier === "silver")) {
      buffConditionMet = true;
      buffConditionLabel = `+${bc.bonusPoints} PTS (Underdog Tier: ${card.tier.toUpperCase()})`;
    } else if (
      bc.type === "balanced_stats" &&
      Math.min(rawDrift, rawAccel, rawGrip, rawSteer) >= resolveStatThreshold(bc.threshold, 15)
    ) {
      buffConditionMet = true;
      buffConditionLabel = `+${bc.bonusPoints} PTS (Balanced Setup)`;
    } else if (
      bc.type === "stat_min" &&
      bc.stat &&
      rawMap[bc.stat] >= resolveStatThreshold(bc.threshold, 20)
    ) {
      buffConditionMet = true;
      const th = resolveStatThreshold(bc.threshold, 20);
      buffConditionLabel = `+${bc.bonusPoints} PTS (${bc.stat.toUpperCase()} >= ${th})`;
    } else if (
      bc.type === "stat_max" &&
      bc.stat &&
      rawMap[bc.stat] <= resolveStatThreshold(bc.threshold, 15)
    ) {
      buffConditionMet = true;
      const th = resolveStatThreshold(bc.threshold, 15);
      buffConditionLabel = `+${bc.bonusPoints} PTS (${bc.stat.toUpperCase()} <= ${th})`;
    } else if (
      bc.type === "low_total" &&
      rawTotal <= (bc.threshold && bc.threshold > 40 ? bc.threshold : bc.threshold ? Math.round(bc.threshold * 2.5) : 67)
    ) {
      buffConditionMet = true;
      buffConditionLabel = `+${bc.bonusPoints} PTS (Club Spec Total)`;
    }

    if (buffConditionMet) {
      buffPoints = bc.bonusPoints;
    }
  }

  // 1b. Stat Buffs. A track whose buff has a condition ("Bronze & Silver cars gain ...") only gives the stats to cars that meet it.
  const statBuffParts: string[] = [];
  if (!tRules.buffCondition || buffConditionMet) {
    if (tRules.driftBuff && tRules.driftBuff > 0) statBuffParts.push(`+${tRules.driftBuff} DRIFT`);
    if (tRules.accelBuff && tRules.accelBuff > 0) statBuffParts.push(`+${tRules.accelBuff} ACCEL`);
    if (tRules.gripBuff && tRules.gripBuff > 0) statBuffParts.push(`+${tRules.gripBuff} GRIP`);
    if (tRules.steerBuff && tRules.steerBuff > 0) statBuffParts.push(`+${tRules.steerBuff} STEER`);
  }

  // 3. Track Hazard Debuff
  let hazardTriggered = false;
  let hazardPenalty = 0;
  let effectiveHazardPenalty = 0;
  let hazardLabel: string | undefined;

  if (tRules.debuffCondition) {
    const dc = tRules.debuffCondition;
    const resolveDcThreshold = (th?: number, fallback = 20) => {
      if (th === undefined) return fallback;
      return th <= 10 ? Math.round(th * 2.5) : th;
    };

    if (dc.type === "high_tier" && (card.tier === "legend" || card.tier === "mythic")) {
      hazardTriggered = true;
      hazardLabel = `High Tier Penalty (-${dc.penaltyPoints} PTS)`;
    } else if (dc.type === "stat_min" && dc.stat && rawMap[dc.stat] >= resolveDcThreshold(dc.threshold, 22)) {
      hazardTriggered = true;
      const th = resolveDcThreshold(dc.threshold, 22);
      hazardLabel = `${dc.stat.toUpperCase()} >= ${th} (-${dc.penaltyPoints} PTS)`;
    } else if (dc.type === "stat_max" && dc.stat && rawMap[dc.stat] <= resolveDcThreshold(dc.threshold, 15)) {
      hazardTriggered = true;
      const th = resolveDcThreshold(dc.threshold, 15);
      hazardLabel = `${dc.stat.toUpperCase()} <= ${th} (-${dc.penaltyPoints} PTS)`;
    }

    if (hazardTriggered) {
      hazardPenalty = dc.penaltyPoints;
      effectiveHazardPenalty = shieldedPenalty(dc.penaltyPoints, shield);
      if (shield > 0 && effectiveHazardPenalty < hazardPenalty) {
        hazardLabel = `${hazardLabel} (🛡️ -${effectiveHazardPenalty} PTS)`;
      }
    }
  }

  const totalNetPoints = buffPoints - effectiveHazardPenalty;

  // Build badges
  const badges: TrackBreakdownBadge[] = [];
  statBuffParts.forEach((sb) => {
    badges.push({ text: sb, type: "buff" });
  });
  if (buffConditionMet && buffConditionLabel) {
    badges.push({ text: buffConditionLabel, type: "buff" });
  }
  if (hazardTriggered) {
    badges.push({
      text: `Track Hazard: -${effectiveHazardPenalty} PTS${hazardLabel ? ` (${hazardLabel})` : ""}`,
      type: "hazard",
    });
  }
  if (badges.length === 0) {
    badges.push({ text: "Neutral track conditions", type: "neutral" });
  }

  // Summary
  const summaryParts: string[] = [];
  if (statBuffParts.length > 0) {
    summaryParts.push(statBuffParts.join(", "));
  }
  if (totalNetPoints > 0) {
    summaryParts.push(`+${totalNetPoints} PTS`);
  } else if (totalNetPoints < 0) {
    summaryParts.push(`${totalNetPoints} PTS`);
  } else if (buffPoints > 0 && effectiveHazardPenalty > 0) {
    summaryParts.push(`0 PTS (+${buffPoints}/-${effectiveHazardPenalty})`);
  }
  let totalSummary = summaryParts.length > 0 ? summaryParts.join(" & ") : "Neutral";
  if (hazardTriggered && shieldPercent > 0 && effectiveHazardPenalty < hazardPenalty) {
    totalSummary += ` (🛡️ ${shieldPercent}% shielded)`;
  }

  return {
    trackName: trackCard?.name ?? "UK Drift Circuit",
    trackIcon: trackCard?.icon ?? "🇬🇧",
    region: trackCard?.region ?? "UK",
    statBuffParts,
    buffConditionMet,
    buffPoints,
    buffConditionLabel,
    hazardTriggered,
    hazardPenalty,
    effectiveHazardPenalty,
    hazardLabel,
    totalNetPoints,
    totalSummary,
    badges,
  };
}

/** A car's four stats (1 to 25) once Crew, track buffs and debuffs have all been applied for a corner. */
export interface CornerFinalStats {
  drift: number;
  accel: number;
  grip: number;
  steer: number;
}

/**
 * A car's stats at each step of a corner, so the reveal can show every buff and debuff: the card's own stats, then
 * with the Crew card (stat floor, weakest-stat boost and bonuses), then with the track's buffs, then with the debuff.
 */
export interface CornerStatStages {
  base: CornerFinalStats;
  afterCrew: CornerFinalStats;
  afterTrack: CornerFinalStats;
  final: CornerFinalStats;
}

/**
 * What the corner score is made of. Always: score = statScore + tierBonus + crewPts + trackPts + debuffPts + abilityPts
 * + boostPts + chemistryPts + stylePts
 * + finalePts + floorAdjust.
 */
export interface CornerScoreParts {
  abilityPts?: number;
  /** Points a Boost ability on the previous corner charged into this one. */
  boostPts?: number;
  /** Debuff and track losses a Guard ability cancelled (already counted inside `abilityPts`). */
  blockedPts?: number;
  /** Points this corner's Boost ability charges into the next corner (not part of this score). */
  boostOut?: number;
  chemistryPts?: number;
  stylePts?: number;
  /** Points from the corner's formula applied to the final stats. */
  statScore: number;
  /** The working for `statScore`, e.g. "(TOTAL 64 = 64, then ×0.933 + 9.4 = 69)". */
  statFormula: string;
  tierBonus: number;
  /** Flat and conditional points from the Crew card. */
  crewPts: number;
  /** The track's bonus points minus its hazard penalty (can be negative). */
  trackPts: number;
  /** Debuff points (0 or negative). */
  debuffPts: number;
  /** Points added to lift a score up to the engine's floor of 5 (usually 0). */
  floorAdjust: number;
  /** Points the finale added or took off (0 until the finale is settled). */
  finalePts: number;
}

export interface EvaluatedCornerResult {
  cornerIdx: 0 | 1 | 2;
  sector: ClashSectorSpec;
  playerCard: MemberCard;
  rivalCard: MemberCard;
  playerCrewCard: MemberCard;
  rivalCrewCard: MemberCard;
  playerDebuffCard: DebuffCardDefinition;
  rivalDebuffCard: DebuffCardDefinition;
  debuffCard: DebuffCardDefinition;
  trackCard: TrackCardDefinition;
  playerScore: number;
  rivalScore: number;
  playerBreakdown: string;
  rivalBreakdown: string;
  playerCrewBonusLabel: string;
  rivalCrewBonusLabel: string;
  playerDebuffBreakdown?: DebuffBreakdown;
  rivalDebuffBreakdown?: DebuffBreakdown;
  playerTrackBreakdown?: TrackBreakdown;
  rivalTrackBreakdown?: TrackBreakdown;
  debuffImpactLabel: string;
  trackImpactLabel: string;
  effectsTriggered: string[];
  /** Each car's stats at the end of the corner (after Crew, track and debuffs). Used by the finale. */
  playerFinalStats?: CornerFinalStats;
  rivalFinalStats?: CornerFinalStats;
  /** Every step of each car's stats (see `CornerStatStages`) and what each score is made of. */
  playerStatStages?: CornerStatStages;
  rivalStatStages?: CornerStatStages;
  playerScoreParts?: CornerScoreParts;
  rivalScoreParts?: CornerScoreParts;
  /** Points the finale added to (or took from) each side. 0 until the finale has been resolved. */
  playerFinalePoints?: number;
  rivalFinalePoints?: number;
  /** What happened in the finale, for the summary line. */
  finaleSummary?: string;
  /** The corner scores before the finale's points were added (the reveal shows these until the final total). */
  playerScoreBeforeFinale?: number;
  rivalScoreBeforeFinale?: number;
  won: boolean;
  tied: boolean;
}

/**
 * A car's stats after a Crew card's stat effects: the stat floor, the boost to the weakest stat, then the per-stat
 * bonuses (each stat is capped at 25). The arena shows exactly these numbers, so it uses this same function.
 */
export function applyCrewModsToStats(
  base: CornerFinalStats,
  mods?: CrewCardModifiers | null
): CornerFinalStats {
  if (!mods) return { ...base };
  let { drift, accel, grip, steer } = base;

  // 1. Stat floor (only lifts stats up, never lowers them)
  if (mods.minStatFloor && mods.minStatFloor > 0) {
    drift = Math.max(drift, mods.minStatFloor);
    accel = Math.max(accel, mods.minStatFloor);
    grip = Math.max(grip, mods.minStatFloor);
    steer = Math.max(steer, mods.minStatFloor);
  }
  // 2. Boost the weakest stat
  if (mods.boostWeakestStat && mods.boostWeakestStat > 0) {
    const minVal = Math.min(drift, accel, grip, steer);
    if (drift === minVal) drift = Math.min(BATTLE_STAT_CEILING, drift + mods.boostWeakestStat);
    else if (accel === minVal) accel = Math.min(BATTLE_STAT_CEILING, accel + mods.boostWeakestStat);
    else if (grip === minVal) grip = Math.min(BATTLE_STAT_CEILING, grip + mods.boostWeakestStat);
    else steer = Math.min(BATTLE_STAT_CEILING, steer + mods.boostWeakestStat);
  }
  // 3. Stat bonuses
  if (mods.driftBonus && mods.driftBonus > 0) drift = Math.min(BATTLE_STAT_CEILING, drift + mods.driftBonus);
  if (mods.accelBonus && mods.accelBonus > 0) accel = Math.min(BATTLE_STAT_CEILING, accel + mods.accelBonus);
  if (mods.gripBonus && mods.gripBonus > 0) grip = Math.min(BATTLE_STAT_CEILING, grip + mods.gripBonus);
  if (mods.steerBonus && mods.steerBonus > 0) steer = Math.min(BATTLE_STAT_CEILING, steer + mods.steerBonus);
  return { drift, accel, grip, steer };
}

function evaluateDriverOnCorner(params: {
  cornerIdx: number;
  style?: DrivingStyle;
  myCard: MemberCard;
  oppCard: MemberCard;
  myCrewCard: MemberCard;
  debuffCard: DebuffCardDefinition;
  trackCard: TrackCardDefinition;
  sector: ClashSectorSpec;
  sideLabel: "You" | "Rival";
  crewPool: CrewCardDefinition[];
  effectsTriggered: string[];
  boostIn?: number;
}): {
  score: number;
  breakdown: string;
  crewBonusLabel: string;
  debuffBreakdown: DebuffBreakdown;
  trackBreakdown: TrackBreakdown;
  finalStats: CornerFinalStats;
  statStages: CornerStatStages;
  scoreParts: CornerScoreParts;
} {
  const {
    myCard,
    oppCard,
    myCrewCard,
    debuffCard,
    trackCard,
    sector,
    sideLabel,
    crewPool,
    effectsTriggered,
  } = params;

  const rawCrewDef =
    getCrewCardDefinition(myCrewCard.crewCardId ?? myCrewCard.name ?? myCrewCard.id, crewPool) ??
    STARTER_LOANER_CREW_DEFINITION;
  const targetTier = myCrewCard.tier ?? rawCrewDef.tier ?? "bronze";
  const crewDef = scaleCrewCardDefinition(rawCrewDef, targetTier);
  const mods = crewDef.modifiers ?? {};
  const shield = Math.min(1, Math.max(0, mods.debuffShield ?? 0) + (params.style === "conservative" ? 0.25 : 0));

  const myStats = getNormalizedCardStats(myCard);
  const oppStats = getNormalizedCardStats(oppCard);

  const rawDrift = myStats.drift;
  const rawAccel = myStats.accel;
  const rawGrip = myStats.grip;
  const rawSteer = myStats.steer;
  const myRawTotal = rawDrift + rawAccel + rawGrip + rawSteer;

  const oppRawTotal = oppStats.drift + oppStats.accel + oppStats.grip + oppStats.steer;

  let drift = rawDrift;
  let accel = rawAccel;
  let grip = rawGrip;
  let steer = rawSteer;

  // 1 & 2. Crew Card stat floor, weakest-stat boost and stat bonuses (Advantage!)
  ({ drift, accel, grip, steer } = applyCrewModsToStats({ drift, accel, grip, steer }, mods));

  // The stats after Crew, kept for the reveal's breakdown (base -> Crew -> track -> debuff -> final).
  const afterCrew: CornerFinalStats = { drift, accel, grip, steer };

  // 3. UK Track Card Stat Buffs
  const trackBuffs = trackStatBuffs(myCard, trackCard);
  drift = Math.min(BATTLE_STAT_CEILING, drift + trackBuffs.drift);
  accel = Math.min(BATTLE_STAT_CEILING, accel + trackBuffs.accel);
  grip = Math.min(BATTLE_STAT_CEILING, grip + trackBuffs.grip);
  steer = Math.min(BATTLE_STAT_CEILING, steer + trackBuffs.steer);
  const afterTrack: CornerFinalStats = { drift, accel, grip, steer };

  // 4. Random Corner Debuff Stat Penalties (Applied to both, reduced by Crew debuffShield!)
  const debuffBreakdown = computeDebuffBreakdown({
    card: myCard,
    debuffCard,
    trackCard,
    shield,
  });
  drift = Math.max(1, drift - debuffBreakdown.effectiveDriftPenalty);
  accel = Math.max(1, accel - debuffBreakdown.effectiveAccelPenalty);
  grip = Math.max(1, grip - debuffBreakdown.effectiveGripPenalty);
  steer = Math.max(1, steer - debuffBreakdown.effectiveSteerPenalty);

  // 5. Compute Corner Formula Stat Score
  const sectorCalc = computeSectorStatScore(sector.id, { drift, accel, grip, steer });
  const statScore = sectorCalc.score;
  const formulaStr = sectorCalc.breakdown;

  const tierBonus = TIER_CLASH_BONUS[myCard.tier] ?? 0;

  // 6. Crew Card Flat & Conditional Advantage Points
  let crewPts = mods.flatBonus ?? 0;
  if (
    mods.underdogBonus &&
    (myCard.tier === "bronze" || myCard.tier === "silver")
  ) {
    crewPts += mods.underdogBonus;
    if (mods.bronzeExtraBonus && myCard.tier === "bronze") {
      crewPts += mods.bronzeExtraBonus;
    }
  }
  if (
    mods.cornerSpecialist &&
    (mods.cornerSpecialist.corners.some(c => c === sector.id) ||
      (sector.category && mods.cornerSpecialist.corners.some(c => c === sector.category)))
  ) {
    crewPts += mods.cornerSpecialist.bonusPoints;
  }
  if (mods.giantSlayerBonus && myRawTotal < oppRawTotal) {
    crewPts += mods.giantSlayerBonus;
  }

  // 7. UK Track Conditional Buff & Debuff Points
  const trackBreakdown = computeTrackBreakdown({
    card: myCard,
    trackCard,
    shield,
  });
  const trackPts = trackBreakdown.totalNetPoints;

  // 8. Random Corner Debuff Flat & Conditional Penalty
  const debuffPts = -(debuffBreakdown.effectiveFlatPenalty + debuffBreakdown.effectiveConditionPenalty);

  if (shield > 0 && debuffBreakdown.hasAnyDebuff) {
    effectsTriggered.push(
      `🛡️ ${sideLabel}: ${crewDef.icon} ${crewDef.name} shielded ${Math.round(shield * 100)}% of Debuff!`
    );
  }

  // Guard abilities cancel what the debuff and the track take off this corner before scoring any leftover:
  // the debuff's flat penalty, the stat points its penalties cost on this corner's formula, and any net track loss.
  const debuffStatLoss = Math.max(0, computeSectorStatScore(sector.id, afterTrack).score - statScore);
  const loss = -debuffPts + debuffStatLoss + Math.max(0, -trackPts);
  const { ability, abilityPts, blocked, boostOut, chemistryPts } = abilityScore(
    myCard, params.cornerIdx, myRawTotal < oppRawTotal, trackPts, shield, crewDef.category, loss,
    driveSettings(params.style).power
  );
  const boostPts = Math.max(0, Math.round(params.boostIn ?? 0));
  const stylePts = driveSettings(params.style).pts;
  const bonusText = [
    boostPts ? ` + ${boostPts} Boost` : "",
    abilityPts && ability ? ` + ${abilityPts} ${ability.name}${blocked ? ` (blocked ${blocked})` : ""}` : "",
    chemistryPts ? ` + ${chemistryPts} Chemistry` : "",
    stylePts ? ` ${stylePts > 0 ? "+" : "-"} ${Math.abs(stylePts)} Style` : "",
  ].join("");
  if (bonusText) effectsTriggered.push(`${sideLabel} ·${bonusText}`);
  if (boostOut && ability) effectsTriggered.push(`⚡ ${sideLabel}: ${ability.name} charges +${boostOut} for the next corner`);
  const totalExtra = crewPts + trackPts + debuffPts + abilityPts + boostPts + chemistryPts + stylePts;
  const unfloored = statScore + tierBonus + totalExtra;
  const score = Math.max(5, unfloored);
  const scoreParts: CornerScoreParts = {
    abilityPts, boostPts, blockedPts: blocked, boostOut, chemistryPts, stylePts,
    statScore,
    statFormula: formulaStr,
    tierBonus,
    crewPts,
    trackPts,
    debuffPts,
    floorAdjust: score - unfloored,
    finalePts: 0,
  };

  const crewSummaryParts: string[] = [];
  if (mods.driftBonus) crewSummaryParts.push(`+${mods.driftBonus} DRIFT`);
  if (mods.accelBonus) crewSummaryParts.push(`+${mods.accelBonus} ACCEL`);
  if (mods.gripBonus) crewSummaryParts.push(`+${mods.gripBonus} GRIP`);
  if (mods.steerBonus) crewSummaryParts.push(`+${mods.steerBonus} STEER`);
  if (mods.minStatFloor) crewSummaryParts.push(`Floor ${mods.minStatFloor}`);
  if (mods.boostWeakestStat) crewSummaryParts.push(`+${mods.boostWeakestStat} Low Stat`);
  if (crewPts > 0) crewSummaryParts.push(`+${crewPts} Pts`);
  if (shield > 0) crewSummaryParts.push(`${Math.round(shield * 100)}% Shield`);

  const debuffBreakdownText = debuffBreakdown.pointSummaryParts.length > 0
    ? ` - ${debuffBreakdown.effectiveFlatPenalty + debuffBreakdown.effectiveConditionPenalty} Debuff (${debuffBreakdown.pointSummaryParts.join(", ")})`
    : debuffPts < 0
      ? ` - ${Math.abs(debuffPts)} Debuff`
      : "";

  return {
    score,
    breakdown: `${formulaStr}${tierBonus ? ` + ${tierBonus} Tier` : ""}${crewPts > 0 ? ` + ${crewPts} Crew` : ""}${trackPts !== 0 ? ` ${trackPts > 0 ? `+ ${trackPts}` : `- ${Math.abs(trackPts)}`} Track` : ""}${debuffBreakdownText}${bonusText}${scoreParts.floorAdjust > 0 ? ` + ${scoreParts.floorAdjust} Min score` : ""}`,
    crewBonusLabel: `${crewDef.icon} ${crewDef.name} (${crewSummaryParts.join(" · ") || "Active"})`,
    debuffBreakdown,
    trackBreakdown,
    finalStats: { drift, accel, grip, steer },
    statStages: {
      base: { drift: rawDrift, accel: rawAccel, grip: rawGrip, steer: rawSteer },
      afterCrew,
      afterTrack,
      final: { drift, accel, grip, steer },
    },
    scoreParts,
  };
}

/** The Boost each side carries into the corner after `prev` (nothing before the first corner). */
export function boostInto(prev?: EvaluatedCornerResult | null) {
  return {
    playerBoostIn: prev?.playerScoreParts?.boostOut ?? 0,
    rivalBoostIn: prev?.rivalScoreParts?.boostOut ?? 0,
  };
}

export function evaluateCornerMatchup(params: {
  playerStyle?: DrivingStyle;
  rivalStyle?: DrivingStyle;
  cornerIdx: 0 | 1 | 2;
  sector?: ClashSectorSpec;
  playerCard: MemberCard;
  rivalCard: MemberCard;
  playerCrewCard: MemberCard | null;
  rivalCrewCard: MemberCard | null;
  playerDebuffCard: DebuffCardDefinition;
  rivalDebuffCard: DebuffCardDefinition;
  trackCard: TrackCardDefinition;
  crewPool?: CrewCardDefinition[];
  /** Points each side's Boost ability charged on the previous corner (`scoreParts.boostOut` of that result). */
  playerBoostIn?: number;
  rivalBoostIn?: number;
}): EvaluatedCornerResult {
  const {
    cornerIdx,
    sector: customSector,
    playerCard,
    rivalCard,
    playerCrewCard,
    rivalCrewCard,
    playerDebuffCard,
    rivalDebuffCard,
    trackCard,
    crewPool = CREW_CARD_SET,
  } = params;

  const sector = customSector ?? CLASH_SECTORS[cornerIdx] ?? CLASH_SECTORS[0];
  const pCrew = playerCrewCard ?? STARTER_LOANER_CREW_CARDS[cornerIdx];
  const rCrew = rivalCrewCard ?? STARTER_LOANER_CREW_CARDS[cornerIdx];
  const effectsTriggered: string[] = [
    `🇬🇧 Track: ${trackCard.icon} ${trackCard.name}`,
    `⚠️ Your Debuff: ${playerDebuffCard.icon} ${playerDebuffCard.name}`,
    `⚠️ Rival Debuff: ${rivalDebuffCard.icon} ${rivalDebuffCard.name}`,
  ];

  const pRes = evaluateDriverOnCorner({
    cornerIdx,
    style: params.playerStyle,
    myCard: playerCard,
    oppCard: rivalCard,
    myCrewCard: pCrew,
    debuffCard: playerDebuffCard,
    trackCard,
    sector,
    sideLabel: "You",
    crewPool,
    effectsTriggered,
    boostIn: params.playerBoostIn,
  });

  const rRes = evaluateDriverOnCorner({
    cornerIdx,
    style: params.rivalStyle,
    myCard: rivalCard,
    oppCard: playerCard,
    myCrewCard: rCrew,
    debuffCard: rivalDebuffCard,
    trackCard,
    sector,
    sideLabel: "Rival",
    crewPool,
    effectsTriggered,
    boostIn: params.rivalBoostIn,
  });

  if (pRes.debuffBreakdown.hasAnyDebuff) {
    effectsTriggered.push(
      `⚠️ Your Debuff: ${playerDebuffCard.icon} ${playerDebuffCard.name} → Total Penalty: ${pRes.debuffBreakdown.totalSummary}`
    );
  }
  if (rRes.debuffBreakdown.hasAnyDebuff) {
    effectsTriggered.push(
      `⚠️ Rival Debuff: ${rivalDebuffCard.icon} ${rivalDebuffCard.name} → Total Penalty: ${rRes.debuffBreakdown.totalSummary}`
    );
  }

  return {
    cornerIdx,
    sector,
    playerCard,
    rivalCard,
    playerCrewCard: pCrew,
    rivalCrewCard: rCrew,
    playerDebuffCard,
    rivalDebuffCard,
    debuffCard: playerDebuffCard,
    trackCard,
    playerScore: pRes.score,
    rivalScore: rRes.score,
    playerBreakdown: pRes.breakdown,
    rivalBreakdown: rRes.breakdown,
    playerCrewBonusLabel: pRes.crewBonusLabel,
    rivalCrewBonusLabel: rRes.crewBonusLabel,
    playerDebuffBreakdown: pRes.debuffBreakdown,
    rivalDebuffBreakdown: rRes.debuffBreakdown,
    playerTrackBreakdown: pRes.trackBreakdown,
    rivalTrackBreakdown: rRes.trackBreakdown,
    debuffImpactLabel: `You: ${playerDebuffCard.name} (${pRes.debuffBreakdown.totalSummary}) · Rival: ${rivalDebuffCard.name} (${rRes.debuffBreakdown.totalSummary})`,
    trackImpactLabel: `${trackCard.icon} ${trackCard.name}: ${trackCard.ability}`,
    effectsTriggered,
    playerFinalStats: pRes.finalStats,
    rivalFinalStats: rRes.finalStats,
    playerStatStages: pRes.statStages,
    rivalStatStages: rRes.statStages,
    playerScoreParts: pRes.scoreParts,
    rivalScoreParts: rRes.scoreParts,
    won: pRes.score > rRes.score,
    tied: pRes.score === rRes.score,
  };
}
