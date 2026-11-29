/**
 * Which album card a member card stands for. Pure (no server imports) so the server that records the sticker book and the
 * album page in the browser use the same rule.
 */

import { cardKind, type MemberCard } from "@/lib/card-roll";

/** Set cards are stored by this id pattern; anything else is not a set card id. */
const SET_CARD_ID = /^[a-z0-9-]{8,64}$/i;

export type CollectibleCardLike = Pick<MemberCard, "setCardId" | "featured" | "bonus" | "cardType"> & { bonusFromCardId?: string };

/**
 * The set card a member card stands for, or null when it is not one (a card drawn from the member's own car, a community
 * card, a Crew or Repair Kit card).
 *
 * Cards from packs with a setup carry `setCardId`. Cards from older packs are marked `featured` and keep the set card's
 * id in `bonusFromCardId`. `bonusFromCardId` alone is not enough: on other cards it holds a community card id or a Crew id.
 */
export function collectibleIdOf(card: CollectibleCardLike): string | null {
  if (card.cardType === "crew" || card.cardType === "maintenance") return null;
  const id = card.setCardId || (card.featured && !card.bonus ? card.bonusFromCardId : undefined);
  return id && SET_CARD_ID.test(id) ? id : null;
}

/**
 * The album's "Other" collection: car cards the member owns that are not part of any pack's collection. That is the one of a
 * kind cards (drawn from a car, community cards, custom made cards) and cards whose set card is no longer in a live pack.
 * `albumIds` is every set card id the album's packs list.
 */
export function otherCollectionCards<T extends MemberCard>(cards: T[], albumIds: ReadonlySet<string>): T[] {
  return cards.filter((c) => {
    if (c.archived || cardKind(c) !== "car") return false;
    const id = collectibleIdOf(c);
    return !id || !albumIds.has(id);
  });
}
