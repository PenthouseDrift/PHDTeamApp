import { redis } from "@/lib/redis";
import { collectibleIdOf, type CollectibleCardLike } from "@/lib/collectible-id";
import { memberCardKey, memberCardsIndexKey, parseStoredCard } from "@/lib/member-card-store";

/**
 * The album: which set cards a member has. A card counts while the member OWNS it. If they sell it, quick sell it or trade it
 * away it goes grey again, and if they get it back it fills in again. Nothing extra is stored: it is worked out from the cards in
 * the member's collection (the same ones "My Deck" lists), so the album can never disagree with the deck.
 */

type CardLike = CollectibleCardLike;
export { collectibleIdOf };

/**
 * Every set card id the member owns right now. Archived cards (re-rolled away) are not owned. Cards listed on the marketplace
 * still are, until they sell. `ignoreCardIds` leaves out member cards by id (used to look at what was owned before a pack).
 */
export async function getOwnedSetCardIds(userId: string, ignoreCardIds: ReadonlySet<string> = new Set()): Promise<Set<string>> {
  const cardIds = ((await redis.zrange(memberCardsIndexKey(userId), 0, -1)) as unknown[]).map(String).filter((id) => !ignoreCardIds.has(id));
  const owned = new Set<string>();
  // Read in slices so a large collection does not become one huge request.
  for (let i = 0; i < cardIds.length; i += 100) {
    const rows = await redis.mget(...cardIds.slice(i, i + 100).map(memberCardKey));
    for (const raw of rows) {
      const card = parseStoredCard(raw);
      if (!card || card.archived || card.userId !== userId) continue;
      const id = collectibleIdOf(card);
      if (id) owned.add(id);
    }
  }
  return owned;
}

/**
 * Which of the cards just given out are new to the member: the first copy of a set card they did not own before this pack.
 * Returns those member card ids, so the pack opening can mark them. If a pack holds the same new set card twice, only the
 * first copy is new. Call it once the cards are saved: the new cards are left out of what counts as already owned.
 *
 * Best effort: a failure here is logged and nothing is marked new, because it must never stop a pack that was already paid
 * for and saved from being given out.
 */
export async function findNewCards(userId: string, cards: Array<CardLike & { id: string }>): Promise<string[]> {
  try {
    if (!cards.some((card) => collectibleIdOf(card))) return [];
    const owned = await getOwnedSetCardIds(userId, new Set(cards.map((c) => c.id)));
    const seen = new Set<string>();
    const fresh: string[] = [];
    for (const card of cards) {
      const setId = collectibleIdOf(card);
      if (!setId || owned.has(setId) || seen.has(setId)) continue;
      seen.add(setId);
      fresh.push(card.id);
    }
    return fresh;
  } catch (error) {
    console.error("[collection] could not work out which cards are new:", error);
    return [];
  }
}
