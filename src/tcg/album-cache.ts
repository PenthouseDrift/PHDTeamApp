"use client";

import { cardKind, type MemberCard } from "@/lib/card-roll";
import { getAlbumCatalogueAction, getAlbumSummaryCatalogueAction } from "@/tcg/actions";
import { deriveAlbumSummary, markAlbum } from "@/tcg/album-derive";
import type { AlbumCataloguePack, AlbumData, AlbumSummary, AlbumSummaryCatalogue } from "@/tcg/album-types";

/**
 * The album in the browser. The server only sends what the album is made of (every pack's collectable cards), which is the same
 * for everyone and is kept in memory there. What the member owns is worked out here, from the cards the page already holds, so
 * opening the Home page or the album no longer reads their whole collection on the server, and a pack opened, a card sold or a
 * trade changes the counts at once without asking the server anything.
 */

/**
 * Stable fingerprint of the member's active car cards.
 * Only changes when a car card is added, removed, or re-rolled (pack opened, trade/gift received, card sold).
 * Switching tabs, playing matches, or using repair kits leaves this identical.
 */
export function carCardsFingerprint(cards: MemberCard[]): string {
  const ids: string[] = [];
  for (const c of cards) {
    if (!c.archived && cardKind(c) === "car") ids.push(c.id);
  }
  ids.sort();
  return `${ids.length}:${ids.join(",")}`;
}

// What each page of the book is made of, fetched once per visit to the site and kept. A failed read is not kept, so the next
// look tries again.
let summaryCatalogue: AlbumSummaryCatalogue | undefined;
let summaryCataloguePromise: Promise<AlbumSummaryCatalogue | null> | null = null;
let fullCatalogue: AlbumCataloguePack[] | undefined;
let fullCataloguePromise: Promise<{ catalogue: AlbumCataloguePack[] | null; error: string | null }> | null = null;

/** The pack ids and card ids of the album, if they have been loaded already. */
export function peekAlbumSummaryCatalogue(): AlbumSummaryCatalogue | undefined {
  // The full catalogue has everything the summary does.
  if (summaryCatalogue) return summaryCatalogue;
  if (fullCatalogue) return { packs: fullCatalogue.map((p) => ({ packId: p.packId, name: p.name, ids: p.ids })) };
  return undefined;
}

export function loadAlbumSummaryCatalogue(): Promise<AlbumSummaryCatalogue | null> {
  const have = peekAlbumSummaryCatalogue();
  if (have) return Promise.resolve(have);
  if (!summaryCataloguePromise) {
    const promise = getAlbumSummaryCatalogueAction()
      .then((res) => {
        if (res.success) summaryCatalogue = res.data;
        return res.success ? res.data : null;
      })
      .catch(() => null)
      .finally(() => {
        if (summaryCataloguePromise === promise) summaryCataloguePromise = null;
      });
    summaryCataloguePromise = promise;
  }
  return summaryCataloguePromise;
}

/** The counts for the Home page from the cards, or null while the album's pages haven't loaded. */
export function peekAlbumSummary(cards: MemberCard[]): { summary: AlbumSummary | null } | null {
  const catalogue = peekAlbumSummaryCatalogue();
  return catalogue ? { summary: deriveAlbumSummary(catalogue, cards) } : null;
}

/** The full album from the cards, if the pages have been loaded already. */
export function peekAlbumData(cards: MemberCard[]): { data: AlbumData | null; error: string | null } | null {
  return fullCatalogue ? { data: markAlbum(fullCatalogue, cards), error: null } : null;
}

/** Loads the album's pages (once) and marks them from the member's cards. `force` fetches the pages again (the "Try again" button). */
export async function loadAlbumData(cards: MemberCard[], options?: { force?: boolean }): Promise<{ data: AlbumData | null; error: string | null }> {
  if (options?.force) {
    fullCatalogue = undefined;
    fullCataloguePromise = null;
  }
  if (!fullCatalogue) {
    if (!fullCataloguePromise) {
      const promise = getAlbumCatalogueAction()
        .then((res) => {
          if (res.success) fullCatalogue = res.data;
          return { catalogue: res.success ? res.data : null, error: res.success ? null : res.error };
        })
        .catch(() => ({ catalogue: null, error: "Could not load your collection. Please try again." }))
        .finally(() => {
          if (fullCataloguePromise === promise) fullCataloguePromise = null;
        });
      fullCataloguePromise = promise;
    }
    const result = await fullCataloguePromise;
    if (!result.catalogue) return { data: null, error: result.error ?? "Could not load your collection. Please try again." };
  }
  return { data: markAlbum(fullCatalogue as AlbumCataloguePack[], cards), error: null };
}
