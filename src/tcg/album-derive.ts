import { collectibleIdOf } from "@/lib/collectible-id";
import type { MemberCard } from "@/lib/card-roll";
import type { FullArtCardData } from "@/lib/full-art-card";
import type { AlbumCard, AlbumCataloguePack, AlbumData, AlbumPack, AlbumSummary, AlbumSummaryCatalogue } from "./album-types";

/**
 * Working out the album from the member's own cards, in the browser. A card counts while the member owns it (the cards of their
 * collection, which leave out any that were re-rolled away), so selling or trading one away greys it out again. This is the same
 * rule the server used to apply by reading the whole collection, now done with the cards the page already holds.
 */

/** Every set card id the member's cards stand for. */
export function ownedSetCardIds(cards: ReadonlyArray<MemberCard>): Set<string> {
  const owned = new Set<string>();
  for (const card of cards) {
    if (card.archived) continue;
    const id = collectibleIdOf(card);
    if (id) owned.add(id);
  }
  return owned;
}

/** The counts for the Home page: how much of each pack is collected, and of the whole album. */
export function deriveAlbumSummary(catalogue: AlbumSummaryCatalogue, cards: ReadonlyArray<MemberCard>): AlbumSummary {
  const owned = ownedSetCardIds(cards);
  const allIds = new Set<string>();
  const allCollected = new Set<string>();
  const packs = catalogue.packs.map((pack) => {
    let collected = 0;
    for (const id of pack.ids) {
      allIds.add(id);
      if (owned.has(id)) {
        collected++;
        allCollected.add(id);
      }
    }
    return { packId: pack.packId, name: pack.name, total: pack.ids.length, collected };
  });
  return { packs, ids: [...allIds], total: allIds.size, collected: allCollected.size };
}

/** The full album pages, each card marked collected or not. */
export function markAlbum(catalogue: ReadonlyArray<AlbumCataloguePack>, cards: ReadonlyArray<MemberCard>): AlbumData {
  const owned = ownedSetCardIds(cards);
  const has = (id: string | undefined) => Boolean(id) && owned.has(id as string);
  const mark = (card: FullArtCardData): AlbumCard => ({ card, collected: has(card.id) });

  const allIds = new Set<string>();
  const allCollected = new Set<string>();
  const packs: AlbumPack[] = catalogue.map((page) => {
    let collected = 0;
    for (const id of page.ids) {
      allIds.add(id);
      if (owned.has(id)) {
        collected++;
        allCollected.add(id);
      }
    }
    return {
      packId: page.packId,
      name: page.name,
      tiers: page.tiers.map((t) => ({ tier: t.tier, cards: t.cards.map(mark) })),
      bonus: page.bonus.map(mark),
      total: page.ids.length,
      collected,
      hasDrawnCards: page.hasDrawnCards,
    };
  });
  return { packs, total: allIds.size, collected: allCollected.size };
}
