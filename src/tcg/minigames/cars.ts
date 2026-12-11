import { redis } from "@/lib/redis";
import { cardKind, type MemberCard } from "@/lib/card-roll";
import { memberCardKey, memberCardsIndexKey, parseStoredCard } from "@/lib/member-card-store";
import { publicCard } from "@/tcg/trade-store";
import { shuffled, type SeededRng } from "./rng";

/**
 * Finding a member's cars for the quick games without reading their whole collection. A big collection is hundreds of cards
 * and every one costs CPU to fetch and decode, but a game needs five cars (Stat Duel) or one (Pit Lane Rush). So the card ids are
 * read (small) and only a few cards at a time are fetched, in a random order, until enough cars have been found.
 * Server only.
 */

/** Cards fetched per round trip. Most of a collection is cars, so one or two rounds are usually enough. */
const CHUNK = 12;

/** A real, finished car the member owns: not a Crew or Repair Kit card, not set aside. */
function playableCar(raw: unknown, userId: string): MemberCard | null {
  const stored = parseStoredCard(raw);
  if (!stored || stored.userId !== userId || stored.archived || stored.kept === false) return null;
  const card = publicCard(stored);
  return cardKind(card) === "car" ? card : null;
}

/** Up to `want` different cars chosen at random from the member's collection (fewer if they own fewer). */
export async function sampleCars(userId: string, want: number, rng: SeededRng): Promise<MemberCard[]> {
  const ids = ((await redis.zrange(memberCardsIndexKey(userId), 0, -1)) as unknown[]).map(String);
  const order = shuffled(ids, rng);
  const found: MemberCard[] = [];
  for (let i = 0; i < order.length && found.length < want; i += CHUNK) {
    const rows = await redis.mget(...order.slice(i, i + CHUNK).map(memberCardKey));
    for (const row of rows) {
      const car = playableCar(row, userId);
      if (car && found.length < want) found.push(car);
    }
  }
  return found;
}

/** One of the member's cars by id, or null if it isn't theirs or isn't a car. */
export async function loadCar(userId: string, carId: string): Promise<MemberCard | null> {
  return playableCar(await redis.get(memberCardKey(carId)), userId);
}

/** Whether the member owns at least one car (it stops as soon as one is found). */
export async function ownsAnyCar(userId: string): Promise<boolean> {
  const ids = ((await redis.zrange(memberCardsIndexKey(userId), 0, -1)) as unknown[]).map(String);
  for (let i = 0; i < ids.length; i += CHUNK) {
    const rows = await redis.mget(...ids.slice(i, i + CHUNK).map(memberCardKey));
    if (rows.some((row) => playableCar(row, userId))) return true;
  }
  return false;
}
