import { redis } from "@/lib/redis";
import type { MemberCard } from "@/lib/card-roll";
import { memberCardKey, memberCardsIndexKey, parseStoredCard } from "@/lib/member-card-store";

/**
 * The sticker book: which set cards a member has ever collected.
 *
 *   member:<userId>:collected       set of set card ids (the saved full art card ids that packs hand out)
 *   member:<userId>:collected:init  flag: the set has been filled in from the cards the member already had
 *
 * It is kept apart from the member's cards on purpose. A card that is quick sold or sold on the marketplace is deleted
 * or moves to someone else, but it stays collected, so a page of the book never goes grey again.
 *
 * Every grant path (opening a pack, buying from the marketplace, receiving a trade) calls `recordCollected`. A member
 * who had cards before this existed is filled in once, the first time anything here is used for them.
 */
export const collectedKey = (userId: string) => `member:${userId}:collected`;
const initKey = (userId: string) => `member:${userId}:collected:init`;

/** Set cards are stored by this id pattern; anything else is not a set card id. */
const SET_CARD_ID = /^[a-z0-9-]{8,64}$/i;

type CardLike = Pick<MemberCard, "setCardId" | "featured" | "bonus" | "cardType"> & { bonusFromCardId?: string };

/**
 * The set card a member card stands for, or null when it is not one (a card drawn from the member's own car, a community
 * card, a Crew or Repair Kit card).
 *
 * Cards from packs with a setup carry `setCardId`. Cards from older packs are marked `featured` and keep the set card's
 * id in `bonusFromCardId`. `bonusFromCardId` alone is not enough: on other cards it holds a community card id or a Crew id.
 */
export function collectibleIdOf(card: CardLike): string | null {
  if (card.cardType === "crew" || card.cardType === "maintenance") return null;
  const id = card.setCardId || (card.featured && !card.bonus ? card.bonusFromCardId : undefined);
  return id && SET_CARD_ID.test(id) ? id : null;
}

/**
 * Fill the member's collected set from the cards they already have, once. Call it BEFORE writing new cards, so cards that
 * are about to be given out are not counted as already owned (which would stop them showing as new).
 */
export async function ensureCollectionInitialised(userId: string): Promise<void> {
  if (await redis.get(initKey(userId))) return;

  const cardIds = ((await redis.zrange(memberCardsIndexKey(userId), 0, -1)) as unknown[]).map(String);
  const found = new Set<string>();
  // Read in slices so a large collection does not become one huge request.
  for (let i = 0; i < cardIds.length; i += 100) {
    const rows = await redis.mget(...cardIds.slice(i, i + 100).map(memberCardKey));
    for (const raw of rows) {
      const card = parseStoredCard(raw);
      if (!card || card.archived || card.userId !== userId) continue;
      const id = collectibleIdOf(card);
      if (id) found.add(id);
    }
  }
  if (found.size > 0) await redis.sadd(collectedKey(userId), ...(found as unknown as [string, ...string[]]));
  await redis.set(initKey(userId), "1");
}

/** Every set card id the member has collected. */
export async function getCollectedIds(userId: string): Promise<Set<string>> {
  await ensureCollectionInitialised(userId);
  const ids = (await redis.smembers(collectedKey(userId))) as unknown[];
  return new Set(ids.map(String));
}

/**
 * Add the set cards in `cards` to the member's collection. Returns the ids of the member cards that were new to them
 * (the first copy of a set card they had never had), so the pack opening can mark them. If a pack holds the same new
 * set card twice, only the first copy is new.
 *
 * Best effort: a failure here is logged and nothing is marked new, because it must never stop a pack that was already paid
 * for and saved from being given out.
 */
export async function recordCollected(userId: string, cards: Array<CardLike & { id: string }>): Promise<string[]> {
  try {
    const wanted = cards
      .map((card) => ({ cardId: card.id, setId: collectibleIdOf(card) }))
      .filter((c): c is { cardId: string; setId: string } => Boolean(c.setId));
    if (wanted.length === 0) return [];

    await ensureCollectionInitialised(userId);
    const added = new Set<string>();
    const newCardIds: string[] = [];
    for (const { cardId, setId } of wanted) {
      if (added.has(setId)) continue;
      // SADD says whether the id was really added, so a card is only new if it was not in the set already.
      if ((await redis.sadd(collectedKey(userId), setId)) === 1) {
        added.add(setId);
        newCardIds.push(cardId);
      }
    }
    return newCardIds;
  } catch (error) {
    console.error("[collection] could not record collected cards:", error);
    return [];
  }
}
