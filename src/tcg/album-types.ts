import type { FullArtCardData, FullArtTier } from "@/lib/full-art-card";

/**
 * The sticker book ("Album"): every pack's fixed set cards, each marked as collected or not. Types only, so the server
 * action that builds it and the page that shows it share one definition.
 */

export interface AlbumCard {
  /** The card as the pack gives it out. `card.id` is the set card id the sticker book is keyed by. */
  card: FullArtCardData;
  /** The member owns this card right now. Selling or trading it away greys it out again. */
  collected: boolean;
}

export interface AlbumTier {
  tier: FullArtTier;
  cards: AlbumCard[];
}

export interface AlbumPack {
  packId: string;
  name: string;
  /** Rarest rarity first. Only rarities that have fixed cards in them. */
  tiers: AlbumTier[];
  /** The rare extra cards the pack can hold, if it has any. */
  bonus: AlbumCard[];
  /** How many different cards the pack has, and how many of them the member has collected. */
  total: number;
  collected: number;
  /** True when some of what the pack gives is drawn from a car, which can't be collected. */
  hasDrawnCards: boolean;
}

/** Only the counts, for the summary on the game's Home page. */
export interface AlbumSummary {
  packs: Array<{ packId: string; name: string; total: number; collected: number }>;
  /** Every set card id the packs list, so the page can tell which of the member's cards belong to no pack ("Other"). */
  ids: string[];
  total: number;
  collected: number;
}

export interface AlbumData {
  packs: AlbumPack[];
  /** Different cards across every pack (a card in two packs counts once), and how many of them are collected. */
  total: number;
  collected: number;
}

/**
 * What the album is made of, the same for every member: each pack's collectable cards, with nothing marked. The browser marks them
 * from the cards the member already has, so working out the album never needs a read of their collection on the server.
 */
export interface AlbumCataloguePack {
  packId: string;
  name: string;
  tiers: Array<{ tier: AlbumTier["tier"]; cards: FullArtCardData[] }>;
  bonus: FullArtCardData[];
  /** Every set card id on the page. */
  ids: string[];
  hasDrawnCards: boolean;
}

/** Just the ids of each pack, for the counts on the game's Home page (no pictures or card details). */
export interface AlbumSummaryCatalogue {
  packs: Array<{ packId: string; name: string; ids: string[] }>;
}
