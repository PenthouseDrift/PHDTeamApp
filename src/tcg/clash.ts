"use server";

import { ukMonthKey } from "./battle-pass/config";
import { seasonResult } from "./clash-season";
import { driveSettings } from "./car-abilities";
import { randomInt } from "crypto";
import { auth } from "@/lib/auth";
import { createTtlCache } from "@/lib/ttl-cache";
import { redis } from "@/lib/redis";
import { CREW_CARD_SET, crewDefinitionToCardData, isCrewCard } from "@/lib/crew-cards";
import {
  ALL_MEMBER_CARDS_INDEX,
  COMMUNITY_POOL_INDEX,
  ensureCommunityPool,
  memberCardKey,
  mgetCards,
  memberCardsIndexKey,
  parseStoredCard,
} from "@/lib/member-card-store";
import type { MemberCard, StoredMemberCard } from "@/lib/card-roll";
import { getMemberIds } from "@/lib/member-roster";
import { cleanHazardSample, type HazardGarageSample } from "@/lib/track-hazards";
import type { ActionResult } from "@/types";
import {
  CLASH_TRACK_CONDITIONS,
  DAILY_CLASH_WIN_REWARD_PCREDITS,
  STARTER_LOANER_CREW_CARD,
  STARTER_LOANER_CREW_CARDS,
  STREAK_MILESTONE_REWARD_PCREDITS,
  getCardPower,
  optimizeLineupForTrack,
} from "./progression";
import { matchCars, matchCrew, profileOf, targetsFor, type PlayerProfile } from "./opponent-matching";
import { loadArtPoolCached } from "./campaign/art-pool";
import { matchFacesToTiers } from "./campaign/generate";
import { getPCredits, grantPCredits } from "./storage";
import { battleReportProblem, gameXpFor, type GameXpBreakdown } from "./game-xp";
import { addGameXp, ensureGameXpBackfilled } from "./game-xp-store";
import { buildLeaderboard, freshenViewerRow, lbSetWins } from "./leaderboard";
import type {
  ClashOpponent,
  ClashPlayerStats,
  DriftClashLeaderboardEntry,
} from "./types";

const clashStatsKey = (userId: string) => `tcg:clash:stats:${userId}`;
const clashDailyWinKey = (userId: string, utcDate: string) =>
  `tcg:clash:daily:${userId}:${utcDate}`;
const clashStreakBonusKey = (userId: string, utcDate: string) =>
  `tcg:clash:streakbonus:${userId}:${utcDate}`;

const CLASH_EARLY_ACCESS_SET = "tcg:clash_early_access_users";

/**
 * Check whether a user has permission to play the Tandem Clash arena.
 * Tandem Clash is open to all registered drivers and members.
 */
export async function hasClashEarlyAccess(
  userId?: string | null,
  role?: string | null
): Promise<boolean> {
  if (!userId) return false;
  return true;
}

export async function grantClashEarlyAccess(userId: string): Promise<boolean> {
  if (!userId) return false;
  await redis.sadd(CLASH_EARLY_ACCESS_SET, userId);
  await redis.hset(`member:${userId}`, { clashEarlyAccess: "true" }).catch(() => null);
  return true;
}

export async function revokeClashEarlyAccess(userId: string): Promise<boolean> {
  if (!userId) return false;
  await redis.srem(CLASH_EARLY_ACCESS_SET, userId);
  await redis.hset(`member:${userId}`, { clashEarlyAccess: "false" }).catch(() => null);
  return true;
}

export async function getClashEarlyAccessUserIds(): Promise<string[]> {
  try {
    const members = await redis.smembers(CLASH_EARLY_ACCESS_SET);
    return (members as string[]) || [];
  } catch {
    return [];
  }
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function publicCard(stored: StoredMemberCard): MemberCard {
  const { referenceUrl, ...card } = stored;
  void referenceUrl;
  return card;
}

function makeBossCrewCard(crewId: string): MemberCard {
  const def = CREW_CARD_SET.find((c) => c.id === crewId);
  if (def) {
    return {
      id: `boss_${def.id}`,
      userId: "boss",
      ...crewDefinitionToCardData(def),
      styleIds: [],
      kept: true,
      rerolled: false,
      createdAt: 0,
    };
  }
  return STARTER_LOANER_CREW_CARD;
}

interface FallbackBossCrew {
  driverName: string;
  teamName: string;
  title: string;
  cards: MemberCard[];
  crewCards: [MemberCard, MemberCard, MemberCard];
}

const FALLBACK_BOSS_CREWS: FallbackBossCrew[] = [
  {
    driverName: "K. Takahashi",
    teamName: "PHD Works",
    title: "Track Boss · P-Tile Phantom",
    cards: [
      {
        id: "boss-phd-1",
        userId: "boss-phd",
        name: "Nissan S15 Spec-R Works",
        ability: "Yokomo MD2.0",
        effect: "Acuvance Fledge 10.5T · Futaba 10PX · Carbon Chassis",
        driver: "K. Takahashi",
        team: "PHD Works",
        tier: "mythic",
        styleIds: ["touge", "cyber"],
        stats: { drift: "25", accel: "25", grip: "25", steer: "25" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
      {
        id: "boss-phd-2",
        userId: "boss-phd",
        name: "GR Supra A90 Works",
        ability: "Reve D RDX",
        effect: "Hobbywing XD10 Pro · Futaba GYD550",
        driver: "K. Takahashi",
        team: "PHD Works",
        tier: "legend",
        styleIds: ["cyber"],
        stats: { drift: "24", accel: "23", grip: "23", steer: "24" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
      {
        id: "boss-phd-3",
        userId: "boss-phd",
        name: "Mazda RX-7 FD3S Spirit R",
        ability: "Overdose Galm Ver.2",
        effect: "Sanwa Super Vortex Gen2 · PGS-LH Servo",
        driver: "K. Takahashi",
        team: "PHD Works",
        tier: "gold",
        styleIds: ["touge"],
        stats: { drift: "20", accel: "19", grip: "19", steer: "19" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
    ],
    crewCards: [
      makeBossCrewCard("crew-28-vip-judge-box"),
      makeBossCrewCard("crew-04-boost-ban"),
      makeBossCrewCard("crew-01-polished-ice"),
    ],
  },
  {
    driverName: "Marcus Vance",
    teamName: "ASBO Racing UK",
    title: "Tandem Assassin · Apex Killer",
    cards: [
      {
        id: "boss-asbo-1",
        userId: "boss-asbo",
        name: "BMW E30 M3 V8 Works",
        ability: "MST MRX-GT",
        effect: "Hobbywing XR10 Pro G2 · Sanwa M17 · Quick-Steer Rack",
        driver: "Marcus Vance",
        team: "ASBO Racing UK",
        tier: "mythic",
        styleIds: ["touge", "cyber"],
        stats: { drift: "25", accel: "25", grip: "25", steer: "25" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
      {
        id: "boss-asbo-2",
        userId: "boss-asbo",
        name: "Toyota Chaser JZX100 Tourer V",
        ability: "Rhino Shark DDSS",
        effect: "OMG Predator 10.5T · FlySky Noble Pro",
        driver: "Marcus Vance",
        team: "ASBO Racing UK",
        tier: "legend",
        styleIds: ["cyber"],
        stats: { drift: "24", accel: "23", grip: "23", steer: "24" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
      {
        id: "boss-asbo-3",
        userId: "boss-asbo",
        name: "Nissan Silvia S14 Kouki",
        ability: "Yokomo YD-2ZX",
        effect: "Acuvance Rad · Sanwa CL-II Gyro Combo",
        driver: "Marcus Vance",
        team: "ASBO Racing UK",
        tier: "gold",
        styleIds: ["touge"],
        stats: { drift: "20", accel: "19", grip: "19", steer: "20" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
    ],
    crewCards: [
      makeBossCrewCard("crew-30-twin-drift-sync"),
      makeBossCrewCard("crew-08-rf-glitch"),
      makeBossCrewCard("crew-27-one-more-time"),
    ],
  },
  {
    driverName: "Leon Mercer",
    teamName: "Slide House Masters",
    title: "Carpet King · Angle Maestro",
    cards: [
      {
        id: "boss-slide-1",
        userId: "boss-slide",
        name: "Subaru BRZ Rocket Bunny",
        ability: "SHIBATA GRK5 Purple",
        effect: "Futaba MC970CR · Sanwa PGS-HR · Active High Caster",
        driver: "Leon Mercer",
        team: "Slide House Masters",
        tier: "mythic",
        styleIds: ["cyber"],
        stats: { drift: "25", accel: "25", grip: "25", steer: "25" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
      {
        id: "boss-slide-2",
        userId: "boss-slide",
        name: "Mazda RX-8 RE-Amemiya",
        ability: "Yokomo RD2.0 Premium",
        effect: "Hobbywing XD10 · Revox Gyro · Big-Bore Shocks",
        driver: "Leon Mercer",
        team: "Slide House Masters",
        tier: "legend",
        styleIds: ["touge"],
        stats: { drift: "24", accel: "23", grip: "23", steer: "24" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
      {
        id: "boss-slide-3",
        userId: "boss-slide",
        name: "Nissan 180SX Type X",
        ability: "Reve D RDX Carbon",
        effect: "Acuvance XARVIS XX · Yokomo SP03D V2",
        driver: "Leon Mercer",
        team: "Slide House Masters",
        tier: "gold",
        styleIds: ["touge", "cyber"],
        stats: { drift: "20", accel: "19", grip: "19", steer: "20" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
    ],
    crewCards: [
      makeBossCrewCard("crew-16-meihan-wall-ride"),
      makeBossCrewCard("crew-24-dual-gain-gyro"),
      makeBossCrewCard("crew-03-wall-clip-zone"),
    ],
  },
  {
    driverName: "Tatsuya Ken",
    teamName: "Team Overdose UK",
    title: "Chassis Sorcerer · High-Roll Elite",
    cards: [
      {
        id: "boss-overdose-1",
        userId: "boss-overdose",
        name: "Toyota GR86 Pandem V3",
        ability: "Overdose Galm Ver.2+ Anti+",
        effect: "Acuvance Fledge 10.5T · Overdose High Traction Chassis",
        driver: "Tatsuya Ken",
        team: "Team Overdose UK",
        tier: "mythic",
        styleIds: ["cyber"],
        stats: { drift: "25", accel: "25", grip: "25", steer: "25" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
      {
        id: "boss-overdose-2",
        userId: "boss-overdose",
        name: "Nissan Skyline R34 GT-R Drift",
        ability: "Yokomo MD1.0",
        effect: "Hobbywing XD10 Pro · Futaba 7PXR · Rear Bulkhead Weight",
        driver: "Tatsuya Ken",
        team: "Team Overdose UK",
        tier: "legend",
        styleIds: ["touge"],
        stats: { drift: "24", accel: "24", grip: "23", steer: "23" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
      {
        id: "boss-overdose-3",
        userId: "boss-overdose",
        name: "Toyota Mark II JZX90 Vertex",
        ability: "SHIBATA GRK-M",
        effect: "Sanwa SV-Plus · PGS-CL · High Steer Kingpins",
        driver: "Tatsuya Ken",
        team: "Team Overdose UK",
        tier: "gold",
        styleIds: ["touge", "cyber"],
        stats: { drift: "20", accel: "19", grip: "19", steer: "20" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
    ],
    crewCards: [
      makeBossCrewCard("crew-20-proximity-laser"),
      makeBossCrewCard("crew-04-boost-ban"),
      makeBossCrewCard("crew-26-carbon-flex-deck"),
    ],
  },
  {
    driverName: "Dan Wright",
    teamName: "Soul RC Syndicate",
    title: "UK Pro Master · Clipping Zone Hunter",
    cards: [
      {
        id: "boss-soul-1",
        userId: "boss-soul",
        name: "Nissan Fairlady 370Z Nismo",
        ability: "MST RMX-EX Carbon",
        effect: "Hobbywing XD10 Pro · Futaba 10PX · Titanium Axles",
        driver: "Dan Wright",
        team: "Soul RC Syndicate",
        tier: "mythic",
        styleIds: ["cyber", "touge"],
        stats: { drift: "25", accel: "25", grip: "25", steer: "25" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
      {
        id: "boss-soul-2",
        userId: "boss-soul",
        name: "Toyota Soarer 1JZ Drift",
        ability: "Reve D RDX Alu Hop-ups",
        effect: "Acuvance Rad · Sanwa PGS-LH · Brass Front Mount",
        driver: "Dan Wright",
        team: "Soul RC Syndicate",
        tier: "legend",
        styleIds: ["touge"],
        stats: { drift: "24", accel: "23", grip: "23", steer: "24" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
      {
        id: "boss-soul-3",
        userId: "boss-soul",
        name: "Mitsubishi Lancer Evo IX RWD",
        ability: "Yokomo YD-2SX3",
        effect: "OMG Polar 10.5T · Power HD S15 · High Traction Rear",
        driver: "Dan Wright",
        team: "Soul RC Syndicate",
        tier: "gold",
        styleIds: ["cyber"],
        stats: { drift: "20", accel: "19", grip: "19", steer: "20" },
        imageUrl: "/icons/icon-512.png",
        imageZoom: 106,
        imageX: 50,
        imageY: 50,
        kept: true,
        rerolled: false,
        createdAt: 0,
      },
    ],
    crewCards: [
      makeBossCrewCard("crew-29-p1-qualifier"),
      makeBossCrewCard("crew-27-one-more-time"),
      makeBossCrewCard("crew-07-tire-bead-pop"),
    ],
  },
];

export async function getPlayerClashStats(userId: string): Promise<ClashPlayerStats> {
  try {
    const today = todayUtc();
    const [rawStats, dailyClaimed] = await Promise.all([
      redis.hgetall<Record<string, unknown>>(clashStatsKey(userId)),
      redis.get(clashDailyWinKey(userId, today)),
    ]);

    const month = ukMonthKey();
    const wins = Math.max(0, Number(rawStats?.wins) || 0);
    const losses = Math.max(0, Number(rawStats?.losses) || 0);
    let gameXp = Math.max(0, Number(rawStats?.gameXp) || 0);

    // One-time catch-up: Drift XP came after some drivers had already played, so the first time their stats are read they
    // are given XP for the games they had on record (see ensureGameXpBackfilled).
    try {
      gameXp = await ensureGameXpBackfilled(userId, { wins, losses, gameXp, alreadyDone: Boolean(rawStats?.gameXpBackfilled) });
    } catch (error) {
      console.error("[driftClash] Drift XP catch-up failed:", error);
    }

    return {
      wins,
      losses,
      season: {
        month,
        points: rawStats?.seasonMonth === month ? Number(rawStats?.seasonPoints) || 0 : 0,
        peak: rawStats?.seasonMonth === month ? Number(rawStats?.seasonPeak) || 0 : 0,
      },
      streak: Math.max(0, Number(rawStats?.streak) || 0),
      bestStreak: Math.max(0, Number(rawStats?.bestStreak) || 0),
      dailyWinClaimed: Boolean(dailyClaimed),
      gameXp,
    };
  } catch (error) {
    console.error("[driftClash] getPlayerClashStats error:", error);
    return {
      wins: 0,
      losses: 0,
      streak: 0,
      bestStreak: 0,
      dailyWinClaimed: false,
      gameXp: 0,
    };
  }
}

/**
 * A real car card: not a Crew card, a Repair Kit (maintenance), a debuff or a track card. A member's collection
 * holds all of these, and only the first kind can be driven. (Challenges use the same test.)
 */
function isPlainCarCard(card: Pick<MemberCard, "cardType" | "crewCardId" | "name">): boolean {
  return !card.cardType && !card.crewCardId && !isCrewCard(card);
}

/**
 * A member's car and Crew cards (not archived), newest first, de-duplicated. The player's own collection is read in full (every
 * car counts towards how strong they are, however many they have). A rival is only a sample: their newest `RIVAL_SAMPLE` cards.
 */
const RIVAL_SAMPLE = 200;
async function loadCollection(userId: string, requireImage = true, limit: number | null = RIVAL_SAMPLE): Promise<{ cars: MemberCard[]; crew: MemberCard[] }> {
  const ids = ((await redis.zrange(memberCardsIndexKey(userId), 0, limit === null ? -1 : limit - 1, { rev: true })) as string[]) || [];
  if (ids.length === 0) return { cars: [], crew: [] };
  const rows = await mgetCards(ids);
  const cars = new Map<string, MemberCard>();
  const crew = new Map<string, MemberCard>();
  for (const row of rows) {
    const parsed = parseStoredCard(row);
    if (!parsed || parsed.archived || parsed.userId !== userId) continue;
    if (requireImage && !parsed.imageUrl) continue;
    if (isCrewCard(parsed)) crew.set(parsed.id, publicCard(parsed));
    else if (isPlainCarCard(parsed)) cars.set(parsed.id, publicCard(parsed));
  }
  return { cars: [...cars.values()], crew: [...crew.values()] };
}

// Picking a rival read a lot for every battle: the player's collection, up to six other members' collections, and a hundred
// community cards. Rivals' collections and the community cards are the same whoever asks and change slowly, and the player's own
// barely changes between two battles, so each is kept for a short while on the server instead of being read again every time.
const rivalCollectionCache = createTtlCache<{ cars: MemberCard[]; crew: MemberCard[] }>(90_000, 24);
const ownCollectionCache = createTtlCache<{ cars: MemberCard[]; crew: MemberCard[] }>(20_000, 24);

const loadRivalCollection = (userId: string) => rivalCollectionCache.get(userId, () => loadCollection(userId));
const loadOwnCollection = (userId: string) => ownCollectionCache.get(userId, () => loadCollection(userId, false, null));

const RIVAL_TITLES = ["Tandem Challenger", "P-Tile Specialist", "Night Touge Runner", "Outer-Clip Hunter", "Penthouse Contender"];
/** How many members are looked at to find the closest match to the player. */
const MATCH_CANDIDATES = 6;

/** The `userId` that opponent-matching.ts gives the cars it generates to fill a gap in a collection. */
const GENERATED_RIVAL_USER = "matched-rival";

/**
 * A matched opponent's generated cars come with the app icon as their picture and placeholder text. Give each one a real car
 * picture of its own rarity from the art pool (the same pool the Campaign uses), never one of `avoid` (the player's own pictures)
 * or one already on this roster. Real cards are left exactly as they are. The picture does not affect scoring. If the pool is
 * empty or cannot be read, the cars are returned unchanged.
 */
async function withRealArt(cars: MemberCard[], avoid: Set<string>): Promise<MemberCard[]> {
  const generatedAt = cars.map((c, i) => (c.userId === GENERATED_RIVAL_USER ? i : -1)).filter((i) => i >= 0);
  if (generatedAt.length === 0) return cars;
  try {
    const pool = await loadArtPoolCached();
    const taken = new Set(avoid);
    for (const c of cars) if (c.userId !== GENERATED_RIVAL_USER && c.imageUrl) taken.add(c.imageUrl);
    const skinned = matchFacesToTiers(generatedAt.map((i) => cars[i]), pool, taken, Math.random);
    const out = [...cars];
    generatedAt.forEach((carIndex, n) => {
      const before = cars[carIndex];
      const after = skinned[n];
      // Only a car that really got a new picture also gets the new text; one that found no art stays as it was.
      out[carIndex] = after.imageUrl !== before.imageUrl ? { ...after, ability: "Community Spec", effect: "Tuned for the Drift Clash." } : before;
    });
    return out;
  } catch (error) {
    console.error("[clash] could not load pictures for the generated rival cars:", error);
    return cars;
  }
}

/** Put an opponent together from three matched cars and three matched Crew cards. */
function assembleOpponent(args: { idPrefix: string; driverName: string; teamName: string; title: string; cars: MemberCard[]; crew: MemberCard[] }): ClashOpponent {
  const crew = args.crew.slice(0, 3) as [MemberCard, MemberCard, MemberCard];
  const lead = crew[0] ?? STARTER_LOANER_CREW_CARD;
  const cars = optimizeLineupForTrack(args.cars.slice(0, 3) as [MemberCard, MemberCard, MemberCard], CLASH_TRACK_CONDITIONS[0], lead);
  const crewPower = cars.reduce((sum, c) => sum + getCardPower(c), 0) + crew.reduce((sum, c) => sum + getCardPower(c), 0);
  return {
    id: `${args.idPrefix}_${Date.now()}_${randomInt(1000, 9999)}`,
    driverName: args.driverName,
    teamName: args.teamName,
    title: args.title,
    crewPower,
    cards: cars,
    crewCard: lead,
    crewCards: crew,
  };
}

/**
 * An opponent built to the player's strength (see opponent-matching.ts): among a few members, the one whose collection fits
 * the player's three cars best, with any gap filled by a generated car. Returns null when there is no member to use.
 */
async function pickMatchedOpponent(profile: PlayerProfile, candidateIds: string[], avoidImages: Set<string>): Promise<ClashOpponent | null> {
  const targets = targetsFor(profile, Math.random);
  let best: { userId: string; match: ReturnType<typeof matchCars>; crew: MemberCard[]; lead: MemberCard } | null = null;
  for (const userId of candidateIds.slice(0, MATCH_CANDIDATES)) {
    const col = await loadRivalCollection(userId).catch(() => null);
    if (!col || col.cars.length === 0) continue;
    const lead = [...col.cars].sort((a, b) => getCardPower(b) - getCardPower(a))[0];
    const match = matchCars(targets, col.cars, Math.random, { driver: lead.driver?.trim() || "PHD Rival", team: lead.team?.trim() || "Community Crew" }, profile.carPoints);
    if (!best || match.fit < best.match.fit) best = { userId, match, crew: col.crew, lead };
    // A member with real cards that all fit closely can't be beaten, so stop looking.
    if (match.generated === 0 && match.fit <= 0.08) break;
  }
  if (!best) return null;

  const memberHash = await redis.hmget<Record<string, unknown>>(`member:${best.userId}`, "nickname", "name").catch(() => null);
  const nickname = typeof memberHash?.nickname === "string" ? memberHash.nickname.trim() : "";
  const fullName = typeof memberHash?.name === "string" ? memberHash.name.trim() : "";
  return assembleOpponent({
    idPrefix: "opp",
    driverName: nickname || fullName || best.lead.driver?.trim() || "PHD Rival",
    teamName: best.lead.team?.trim() || "Community Crew",
    title: RIVAL_TITLES[randomInt(0, RIVAL_TITLES.length)],
    cars: await withRealArt(best.match.cars, avoidImages),
    crew: matchCrew(profile.crewTiers, best.crew, Math.random),
  });
}

/** The same, from one of the built-in bosses, for when no member has a car to use. */
async function pickMatchedBoss(profile: PlayerProfile, avoidImages: Set<string>): Promise<ClashOpponent> {
  const boss = FALLBACK_BOSS_CREWS[randomInt(0, FALLBACK_BOSS_CREWS.length)];
  const match = matchCars(targetsFor(profile, Math.random), boss.cards, Math.random, { driver: boss.driverName, team: boss.teamName }, profile.carPoints);
  return assembleOpponent({
    idPrefix: "boss",
    driverName: boss.driverName,
    teamName: boss.teamName,
    title: boss.title,
    cars: await withRealArt(match.cars, avoidImages),
    crew: matchCrew(profile.crewTiers, boss.crewCards ?? [], Math.random),
  });
}

/** The newest community cards (a sample of up to 100), read and decoded once and kept for a minute. */
const communityPoolCache = createTtlCache<StoredMemberCard[]>(60_000, 1);
async function loadCommunityPoolSample(): Promise<StoredMemberCard[]> {
  await ensureCommunityPool();
  let poolIds = (await redis.zrange(COMMUNITY_POOL_INDEX, 0, 199, { rev: true })) as string[];
  if (!poolIds || poolIds.length < 3) {
    poolIds = (await redis.zrange(ALL_MEMBER_CARDS_INDEX, 0, 199, { rev: true })) as string[];
  }
  if (!poolIds || poolIds.length === 0) return [];
  const rawRows = await redis.mget(...poolIds.slice(0, 100).map((id) => memberCardKey(String(id))));
  return rawRows.map(parseStoredCard).filter((c): c is StoredMemberCard => Boolean(c && !c.archived && c.imageUrl));
}

export async function pickClashOpponent(excludeUserId?: string): Promise<ClashOpponent> {
  let profile: PlayerProfile | null = null;
  // The pictures of the player's own cars, so a generated rival is never given one of them.
  let avoidImages = new Set<string>();
  try {
    // If excludeUserId was not provided, try to extract current user session
    if (!excludeUserId) {
      const session = await auth();
      excludeUserId = session?.user?.id;
    }

    // How strong the player is, so the opponent can be built to match. Without a collection to read, the old pick is used.
    if (excludeUserId) {
      const mine = await loadOwnCollection(excludeUserId).catch(() => null);
      // Every car counts, including ones in for repair: having your best cards in the garage must not make the rival easier.
      profile = mine ? profileOf(mine.cars, mine.crew) : null;
      avoidImages = new Set((mine?.cars ?? []).map((car) => car.imageUrl).filter(Boolean));
    }

    // The community cards to pick rivals from are the same for everyone, so they are kept for a minute.
    const validCards = await communityPoolCache.get("pool", loadCommunityPoolSample);
    if (validCards.length > 0) {
      // Strictly filter community cars: NEVER include the player's own cards
      const rivalCars = validCards
        .filter((c) => isPlainCarCard(c))
        .filter((c) => Boolean(c.userId && (!excludeUserId || c.userId !== excludeUserId)));

      // Collect distinct rival users who have cards in the pool and are NOT the player
      const rivalUserMap = new Map<string, StoredMemberCard[]>();
      for (const car of rivalCars) {
        if (!car.userId || (excludeUserId && car.userId === excludeUserId)) continue;
        const list = rivalUserMap.get(car.userId) || [];
        list.push(car);
        rivalUserMap.set(car.userId, list);
      }
      const rivalUserIds = Array.from(rivalUserMap.keys());

      // If at least 1 genuine rival user exists (never the player):
      if (rivalUserIds.length > 0 && profile) {
        const matched = await pickMatchedOpponent(profile, rivalUserIds.slice().sort(() => Math.random() - 0.5), avoidImages);
        if (matched) return matched;
      }

      if (rivalUserIds.length > 0) {
        // Shuffle rival user candidates so all eligible community members get turns
        const shuffledRivalUserIds = rivalUserIds.slice().sort(() => Math.random() - 0.5);

        for (const candidateUserId of shuffledRivalUserIds) {
          let driverCars: MemberCard[] = [];
          let driverCrewCards: MemberCard[] = [];

          // Check user's card collection from their personal index
          const userCardIds = (await redis.zrange(memberCardsIndexKey(candidateUserId), 0, 99, {
            rev: true,
          })) as string[];

          // Combine with any cards already seen for this user in sample
          const seenCardIds = (rivalUserMap.get(candidateUserId) || []).map((c) => c.id);
          const combinedCardIds = Array.from(new Set([...(userCardIds || []), ...seenCardIds]));

          if (combinedCardIds.length > 0) {
            const userRows = await redis.mget(
              ...combinedCardIds.map((id) => memberCardKey(String(id)))
            );
            for (const row of userRows) {
              const parsed = parseStoredCard(row);
              if (!parsed || parsed.archived || !parsed.imageUrl) continue;
              // STRICT GUARD: Must strictly belong to this rival user, and NEVER to the current player
              if (parsed.userId !== candidateUserId) continue;
              if (excludeUserId && parsed.userId === excludeUserId) continue;

              if (isCrewCard(parsed)) {
                driverCrewCards.push(publicCard(parsed));
              } else if (isPlainCarCard(parsed)) {
                driverCars.push(publicCard(parsed));
              }
              // Repair Kits, debuff and track cards are neither: the rival can't drive them.
            }
          }

          // Deduplicate cards by ID
          const uniqueCarsMap = new Map<string, MemberCard>();
          for (const car of driverCars) {
            uniqueCarsMap.set(car.id, car);
          }
          driverCars = Array.from(uniqueCarsMap.values());

          // STRICT REQUIREMENT: Only accept this rival if they actually own AT LEAST 3 car cards!
          // We NEVER pad with cards from other users or fake loaners.
          if (driverCars.length < 3) {
            continue; // Skip to next candidate rival who actually has 3+ cars
          }

          // STRICT REQUIREMENT: The opponent picks their BEST cards (highest power)
          driverCars.sort((a, b) => getCardPower(b) - getCardPower(a));
          const candidateCars: [MemberCard, MemberCard, MemberCard] = [
            driverCars[0],
            driverCars[1],
            driverCars[2],
          ];

          // Deduplicate crew cards by ID
          const uniqueCrewMap = new Map<string, MemberCard>();
          for (const crew of driverCrewCards) {
            uniqueCrewMap.set(crew.id, crew);
          }
          driverCrewCards = Array.from(uniqueCrewMap.values());
          driverCrewCards.sort((a, b) => getCardPower(b) - getCardPower(a));

          // Select Challenger's 3 Crew Cards: pick their BEST owned Crew Cards, filling missing slots with Loaners
          const rivalCrewThree: [MemberCard, MemberCard, MemberCard] = [
            driverCrewCards[0] ?? STARTER_LOANER_CREW_CARDS[0],
            driverCrewCards[1] ?? STARTER_LOANER_CREW_CARDS[1],
            driverCrewCards[2] ?? STARTER_LOANER_CREW_CARDS[2],
          ];
          const selectedRivalCrewCard: MemberCard = rivalCrewThree[0];

          // Optimize Challenger's 3 cars for track + best crew card
          const optimizedThree = optimizeLineupForTrack(
            candidateCars,
            CLASH_TRACK_CONDITIONS[0],
            selectedRivalCrewCard
          );

          // Fetch opponent member profile for accurate nickname/name
          const memberHash = await redis.hmget<Record<string, unknown>>(
            `member:${candidateUserId}`,
            "nickname",
            "name"
          );
          const nickname =
            typeof memberHash?.nickname === "string" ? memberHash.nickname.trim() : "";
          const fullName =
            typeof memberHash?.name === "string" ? memberHash.name.trim() : "";
          const lead = candidateCars[0];
          const driverName = nickname || fullName || lead.driver?.trim() || "PHD Rival";
          const teamName = lead.team?.trim() || "Community Crew";

          const crewPower =
            optimizedThree.reduce((sum, c) => sum + getCardPower(c), 0) +
            rivalCrewThree.reduce((sum, c) => sum + getCardPower(c), 0);
          const titles = [
            "Tandem Challenger",
            "P-Tile Specialist",
            "Night Touge Runner",
            "Outer-Clip Hunter",
            "Penthouse Contender",
          ];
          const title = titles[randomInt(0, titles.length)];

          return {
            id: `opp_${Date.now()}_${randomInt(1000, 9999)}`,
            driverName,
            teamName,
            title,
            crewPower,
            cards: optimizedThree,
            crewCard: selectedRivalCrewCard,
            crewCards: rivalCrewThree,
          };
        }
      }
    }
  } catch (error) {
    console.error("[driftClash] pickClashOpponent error:", error);
  }

  // Fallback when no other community drivers exist: a built-in boss, built to the player's strength when it is known.
  if (profile) return pickMatchedBoss(profile, avoidImages);
  const boss = FALLBACK_BOSS_CREWS[randomInt(0, FALLBACK_BOSS_CREWS.length)];
  const bossCrewCards = boss.crewCards ?? STARTER_LOANER_CREW_CARDS;
  const leadBossCrewCard = bossCrewCards[0] ?? STARTER_LOANER_CREW_CARD;
  const sortedBossCars = [...boss.cards].sort((a, b) => getCardPower(b) - getCardPower(a)).slice(0, 3);
  const optimizedBossCards = optimizeLineupForTrack(
    sortedBossCars,
    CLASH_TRACK_CONDITIONS[0],
    leadBossCrewCard
  );
  const crewPower =
    optimizedBossCards.reduce((sum, c) => sum + getCardPower(c), 0) +
    bossCrewCards.reduce((sum, c) => sum + getCardPower(c), 0);
  return {
    id: `boss_${Date.now()}_${randomInt(1000, 9999)}`,
    driverName: boss.driverName,
    teamName: boss.teamName,
    title: boss.title,
    crewPower,
    cards: optimizedBossCards,
    crewCard: leadBossCrewCard,
    crewCards: bossCrewCards,
  };
}

/**
 * The rival for the Tandem Clash lobby, picked when the Clash screen opens rather than on every page load (picking one
 * reads and scores a lot of cards). Any signed-in member can have one, as before; entering a match is what needs early access.
 */
export async function loadClashOpponentAction(weeklyBoss = false): Promise<ActionResult<ClashOpponent>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Please sign in to battle." };
    if (weeklyBoss === true && await hasClashEarlyAccess(session.user.id, session.user.role)) {
      const week = Math.floor((Date.now() + 3 * 86400000) / 604800000);
      const boss = FALLBACK_BOSS_CREWS[week % FALLBACK_BOSS_CREWS.length];
      const rival = assembleOpponent({
        idPrefix: "weekly", driverName: boss.driverName, teamName: boss.teamName, title: boss.title,
        cars: await withRealArt(boss.cards.map(c => ({...c, userId: GENERATED_RIVAL_USER})), new Set()), crew: boss.crewCards,
      });
      return {success:true, data:{...rival,aiSkill:0.92}};
    }
    return { success: true, data: await pickClashOpponent(session.user.id) };
  } catch (error) {
    console.error("[driftClash] loadClashOpponentAction error:", error);
    return { success: false, error: "Could not find a rival crew." };
  }
}

export async function findNewClashOpponentAction(): Promise<ActionResult<ClashOpponent>> {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: "Please sign in to battle." };
    }
    const hasAccess = await hasClashEarlyAccess(session.user.id, session.user.role);
    if (!hasAccess) {
      return {
        success: false,
        error: "Tandem Clash is currently in private Early Access. Please ask an admin to grant you access.",
      };
    }
    const opponent = await pickClashOpponent(session.user.id);
    return { success: true, data: opponent };
  } catch (error) {
    console.error("[driftClash] findNewClashOpponentAction error:", error);
    return { success: false, error: "Could not find a new rival crew." };
  }
}

/** How many member and garage car pairs to send, and how many members to look at to find them. */
const HAZARD_SAMPLE_COUNT = 6;
const HAZARD_MEMBERS_TO_CHECK = 14;

/**
 * Random members and one car from each of their GARAGES (the cars added in "My cars", not trading cards), used to
 * fill in the member Track Hazards. Only a display name and a car name leave the server, never ids, emails or
 * photos. The name is the member's nickname, or the first word of their name. The signed-in player is left out.
 * Returns an empty list on any problem, in which case the member hazards simply don't come up.
 */
export async function getHazardGarageSamplesAction(): Promise<HazardGarageSample[]> {
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) return [];

    const ids = (await getMemberIds()).filter((id) => id !== userId && !id.startsWith("guest_"));
    // Shuffle with a proper random source (Fisher-Yates), then look at a handful of members.
    for (let i = ids.length - 1; i > 0; i--) {
      const j = randomInt(0, i + 1);
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    const candidates = ids.slice(0, HAZARD_MEMBERS_TO_CHECK);
    if (candidates.length === 0) return [];

    const garages = await Promise.all(
      candidates.map(async (id) => {
        const carIds = ((await redis.smembers(`member:${id}:cars`)) as unknown[]).map(String);
        return { id, carId: carIds.length > 0 ? carIds[randomInt(0, carIds.length)] : null };
      })
    );

    const samples: HazardGarageSample[] = [];
    for (const { id, carId } of garages) {
      if (!carId || samples.length >= HAZARD_SAMPLE_COUNT) continue;
      const [member, carName] = await Promise.all([
        redis.hmget<Record<string, unknown>>(`member:${id}`, "nickname", "name"),
        redis.hget(`car:${carId}`, "name"),
      ]);
      const nickname = typeof member?.nickname === "string" ? member.nickname.trim() : "";
      const fullName = typeof member?.name === "string" ? member.name.trim() : "";
      const user = nickname || fullName.split(/\s+/)[0] || "";
      const car = typeof carName === "string" ? carName.trim() : "";
      const sample = cleanHazardSample({ user, car });
      if (sample) samples.push(sample);
    }
    return samples;
  } catch (error) {
    console.error("[driftClash] getHazardGarageSamplesAction error:", error);
    return [];
  }
}

/** What a finished Clash game sends: who won, the cars used, and the points and corners that set its Drift XP. */
export interface ClashBattleInput {
  won: boolean;
  playedCarCardIds?: string[];
  drivingStyles?: Record<string, import("./car-abilities").DrivingStyle>;
  /** The two sides' points totals and the corners each side won. They set the Drift XP, and must add up (see battleReportProblem). */
  playerTotalScore?: number;
  opponentTotalScore?: number;
  playerCorners?: number;
  opponentCorners?: number;
  /** One id for this game, made when it finished and kept for a Retry, so a result that was saved but whose reply was lost is never paid twice. */
  battleId?: string;
}

/** The fastest a real game can be reported after the last one: three corners of racing, with a pick of cars before them. */
const MIN_SECONDS_BETWEEN_BATTLES = 12;
const BATTLE_RECEIPT_SECONDS = 3600;

/**
 * Record a finished Clash game: wins, streak, Drift XP, daily rewards and car wear (see recordClashBattle). Before anything is
 * paid it checks that the report adds up, that it isn't coming faster than a game can be played, and that this exact game
 * hasn't already been recorded: a Retry of a game that did save gets the same answer back instead of being paid again.
 */
export async function completeClashBattleAction(input: ClashBattleInput): Promise<ClashBattleResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { success: false, error: "Please sign in to record your Clash result." };

  const problem = battleReportProblem({
    won: Boolean(input?.won),
    playerCorners: input?.playerCorners,
    opponentCorners: input?.opponentCorners,
    playerTotal: input?.playerTotalScore,
    opponentTotal: input?.opponentTotalScore,
  });
  if (problem) {
    console.warn(`[driftClash] rejected a result from ${userId}: ${problem}`);
    return { success: false, error: "That result could not be verified. Refresh the game and play the battle through." };
  }

  // This exact game, if it was sent before: finished, or still being saved.
  const battleId = typeof input.battleId === "string" && /^[A-Za-z0-9-]{8,64}$/.test(input.battleId) ? input.battleId : null;
  const receiptKey = battleId ? `tcg:clash:battle:${userId}:${battleId}` : null;
  const spacingKey = `tcg:clash:lastbattle:${userId}`;
  try {
    if (receiptKey) {
      // Held for a minute while the game is recorded (so a crash can't block a Retry for long), then kept as a receipt.
      const claimed = await redis.set(receiptKey, "pending", { nx: true, ex: 60 });
      if (claimed === null) {
        const prior = await redis.get<unknown>(receiptKey);
        if (prior && prior !== "pending") {
          try {
            const stored = typeof prior === "string" ? JSON.parse(prior) : prior;
            if (stored && typeof stored === "object" && (stored as { success?: unknown }).success === true) return stored as ClashBattleResult;
          } catch {
            /* fall through to the message below */
          }
        }
        return { success: false, error: "That result is already being saved. Give it a moment and tap Retry." };
      }
    }
    const spaced = await redis.set(spacingKey, "1", { nx: true, ex: MIN_SECONDS_BETWEEN_BATTLES });
    if (spaced === null) {
      if (receiptKey) await redis.del(receiptKey).catch(() => 0);
      return { success: false, error: "That result came in too soon after your last battle. Play the battle through and try again." };
    }
  } catch (error) {
    console.error("[driftClash] could not check the battle receipt:", error);
    // If the checks themselves can't run, don't pay.
    return { success: false, error: "Could not save your result. Please try again." };
  }

  const result = await recordClashBattle(input);
  if (result.success) {
    if (receiptKey) await redis.set(receiptKey, JSON.stringify(result), { ex: BATTLE_RECEIPT_SECONDS }).catch(() => 0);
  } else {
    // Nothing was recorded, so a Retry must be allowed straight away.
    await Promise.all([receiptKey ? redis.del(receiptKey) : Promise.resolve(0), redis.del(spacingKey)]).catch(() => 0);
  }
  return result;
}

type ClashBattleResult = Awaited<ReturnType<typeof recordClashBattle>>;

async function recordClashBattle(input: {
  won: boolean;
  playedCarCardIds?: string[];
  drivingStyles?: Record<string, import("./car-abilities").DrivingStyle>;
  playerTotalScore?: number;
  opponentTotalScore?: number;
  playerCorners?: number;
}): Promise<
  ActionResult<{
    stats: ClashPlayerStats;
    /** The Drift XP this game paid, split into its parts. */
    xp: GameXpBreakdown;
    rewardGranted: number;
    streakBonusGranted: number;
    pCredits: number;
    faultEvents: Array<{
      type: "fault" | "repaired";
      cardId: string;
      cardName: string;
      faultName?: string;
      faultIcon?: string;
      battlesNeeded?: number;
      freshBattles?: number;
    }>;
    updatedCars?: MemberCard[];
  }>
> {
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) {
      return { success: false, error: "Please sign in to record your Clash result." };
    }
    const hasAccess = await hasClashEarlyAccess(userId, session.user?.role);
    if (!hasAccess) {
      return {
        success: false,
        error: "Tandem Clash is currently in private Early Access. Please ask an admin to grant you access.",
      };
    }

    const current = await getPlayerClashStats(userId);
    const today = todayUtc();

    const nextWins = input.won ? current.wins + 1 : current.wins;
    const nextLosses = input.won ? current.losses : current.losses + 1;
    const nextStreak = input.won ? current.streak + 1 : 0;
    const nextBestStreak = Math.max(current.bestStreak, nextStreak);

    const month = ukMonthKey();
    const previous = current.season?.month === month ? current.season : undefined;
    const points = seasonResult(previous?.points ?? 0, input.won, input.playerCorners ?? 0);
    const peak = Math.max(points, previous?.peak ?? 0);
    await redis.hset(clashStatsKey(userId), {
      seasonMonth: month, seasonPoints: points, seasonPeak: peak,
      wins: nextWins,
      losses: nextLosses,
      streak: nextStreak,
      bestStreak: nextBestStreak,
      updatedAt: Date.now(),
    });

    // Drift XP: the margin of the win, plus a bonus for a clean sweep. A loss still pays a little for playing.
    const xp = gameXpFor({
      won: input.won,
      playerTotal: input.playerTotalScore,
      opponentTotal: input.opponentTotalScore,
      playerCorners: input.playerCorners,
    });
    const nextGameXp = await addGameXp(userId, xp.total);
    // The Hall of Fame ranks on wins, so its sorted list is kept in step (Drift XP is kept in step by addGameXp).
    await lbSetWins(userId, nextWins);

    let rewardGranted = 0;
    let streakBonusGranted = 0;
    let dailyWinClaimed = current.dailyWinClaimed;

    if (input.won) {
      const dailyKey = clashDailyWinKey(userId, today);
      const claimedNow = await redis.set(dailyKey, "1", { nx: true, ex: 172800 });
      if (claimedNow === "OK") {
        rewardGranted = DAILY_CLASH_WIN_REWARD_PCREDITS;
        dailyWinClaimed = true;
      }

      // Award +10 P-Credits when hitting a 3-win streak milestone (once per UTC day)
      if (nextStreak > 0 && nextStreak % 3 === 0) {
        const streakKey = clashStreakBonusKey(userId, today);
        const streakClaimed = await redis.set(streakKey, "1", { nx: true, ex: 172800 });
        if (streakClaimed === "OK") {
          streakBonusGranted = STREAK_MILESTONE_REWARD_PCREDITS;
        }
      }
    }

    const totalGrant = rewardGranted + streakBonusGranted;
    const pCredits =
      totalGrant > 0 ? await grantPCredits(userId, totalGrant) : await getPCredits(userId);

    // Mechanical Faults & Pit Maintenance Countdown
    const faultEvents: Array<{
      type: "fault" | "repaired";
      cardId: string;
      cardName: string;
      faultName?: string;
      faultIcon?: string;
      battlesNeeded?: number;
      freshBattles?: number;
    }> = [];
    const savedCardsList: StoredMemberCard[] = [];

    try {
      const { memberCardKey, parseStoredCard } = await import("@/lib/member-card-store");
      const { rollCarInitialDurability, rollMechanicalFault } = await import(
        "@/lib/mechanical-faults"
      );

      const playedSet = new Set(
        (input.playedCarCardIds || []).filter((id) => id && !id.startsWith("loaner-"))
      );

      // Only the cars that raced change after a battle, so only those are read (by id), not the member's whole collection. Every
      // card is checked to be theirs below. (A broken car no longer mends by sitting out battles, so nothing else needs a look.)
      const playedIds = [...playedSet].slice(0, 3);

      if (playedIds.length > 0) {
        const rows = await redis.mget(...playedIds.map((id) => memberCardKey(String(id))));

        for (const row of rows) {
          const c = parseStoredCard(row);
          if (!c || c.userId !== userId) continue;
          if (
            c.cardType === "crew" ||
            c.cardType === "maintenance" ||
            c.cardType === "debuff" ||
            c.cardType === "track"
          ) {
            continue;
          }

          // A car that raced wears down. A broken car stays broken until it is repaired (a consumable, or an instant repair).
          if (playedSet.has(c.id) && !c.archived && !c.fault && !c.crewCardId) {
            const wear = driveSettings(input.drivingStyles?.[c.id]).wear;
            c.career = {
              starts: (c.career?.starts ?? 0) + 1,
              wins: (c.career?.wins ?? 0) + Number(input.won),
              lastRaceAt: Date.now(),
            };
            const currentDurability =
              typeof c.battlesRemaining === "number"
                ? c.battlesRemaining
                : (c.maxBattles ?? rollCarInitialDurability());

            if (currentDurability > wear) {
              c.battlesRemaining = currentDurability - wear;
              savedCardsList.push(c);
            } else {
              // Durability exhausted -> breaks down!
              c.battlesRemaining = 0;
              const fault = rollMechanicalFault();
              c.fault = fault;
              savedCardsList.push(c);
              faultEvents.push({
                type: "fault",
                cardId: c.id,
                cardName: c.name,
                faultName: fault.name,
                faultIcon: fault.icon,
                battlesNeeded: fault.battlesNeeded,
              });
            }
          }
        }

        if (savedCardsList.length > 0) {
          await Promise.all(
            savedCardsList.map((c) => redis.set(memberCardKey(c.id), JSON.stringify(c)))
          );
        }
      }
    } catch (err) {
      console.error("[driftClash] error processing mechanical faults:", err);
    }

    // No revalidatePath here: it would make the server draw the whole Cards page again after every battle just to send back what
    // this response already carries (the stats, the wallet and the worn cars), and the game applies those as soon as it has them.

    const updatedCars = savedCardsList.map((c) => {
      const { referenceUrl, ...rest } = c;
      void referenceUrl;
      return rest;
    });

    return {
      success: true,
      data: {
        stats: {
          wins: nextWins,
          losses: nextLosses,
          streak: nextStreak,
          bestStreak: nextBestStreak,
          dailyWinClaimed,
          gameXp: nextGameXp,
          season: { month, points, peak },
        },
        xp,
        rewardGranted,
        streakBonusGranted,
        pCredits,
        faultEvents,
        updatedCars,
      },
    };
  } catch (error) {
    console.error("[driftClash] completeClashBattleAction error:", error);
    return { success: false, error: "Failed to record Clash result." };
  }
}

/**
 * The Hall of Fame. Each member's cards are added up once into a small summary and the board is read from sorted lists (see
 * leaderboard.ts), so building it costs the same however many members and cards there are. The finished board is kept in Redis
 * for a short while and shared by everyone, so a busy day costs one build a minute, not one per page view. The viewer's own row
 * is always read fresh, so their packs opened, wins and XP are never out of date.
 */
const LEADERBOARD_CACHE_SECONDS = 60;
const leaderboardCacheKey = (limit: number) => `tcg:clash:leaderboard:v3:${limit}`;

export async function getDriftClashLeaderboard(
  limit = 25,
  viewerId?: string
): Promise<DriftClashLeaderboardEntry[]> {
  let entries: DriftClashLeaderboardEntry[] | null = null;
  try {
    const cached = await redis.get<DriftClashLeaderboardEntry[] | string>(leaderboardCacheKey(limit));
    if (cached) {
      const parsed = typeof cached === "string" ? JSON.parse(cached) : cached;
      if (Array.isArray(parsed)) entries = parsed as DriftClashLeaderboardEntry[];
    }
  } catch (error) {
    console.error("[driftClash] leaderboard cache read failed, rebuilding:", error);
  }

  if (!entries) {
    try {
      entries = await buildLeaderboard(limit, {
        backfillXp: (uid, current) => ensureGameXpBackfilled(uid, current),
      });
    } catch (error) {
      console.error("[driftClash] getDriftClashLeaderboard error:", error);
      return [];
    }
    // An empty result can mean the build failed, so only a real board is kept.
    if (entries.length > 0) {
      try {
        await redis.set(leaderboardCacheKey(limit), JSON.stringify(entries), { ex: LEADERBOARD_CACHE_SECONDS });
      } catch (error) {
        console.error("[driftClash] leaderboard cache write failed:", error);
      }
    }
  }
  return viewerId ? freshenViewerRow(entries, viewerId) : entries;
}
