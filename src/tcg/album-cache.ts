"use client";

import { cardKind, type MemberCard } from "@/lib/card-roll";
import { getAlbumAction, getAlbumSummaryAction } from "@/tcg/actions";
import type { AlbumData, AlbumSummary } from "@/tcg/album-types";

/**
 * Stable fingerprint of the member's active car cards.
 * Only changes when a car card is added, removed, or re-rolled (pack opened, trade/gift received, card sold).
 * Switching tabs, playing matches, or using repair kits leaves this identical so no re-fetch is triggered.
 */
export function carCardsFingerprint(cards: MemberCard[]): string {
  const ids: string[] = [];
  for (const c of cards) {
    if (!c.archived && cardKind(c) === "car") ids.push(c.id);
  }
  ids.sort();
  return `${ids.length}:${ids.join(",")}`;
}

interface CacheEntry<T> {
  key: string;
  value?: T;
  promise?: Promise<T>;
}

let summaryCache: CacheEntry<AlbumSummary | null> | null = null;
let albumCache: CacheEntry<{ data: AlbumData | null; error: string | null }> | null = null;

/** Synchronous cache lookup for the Home / Deck summary, or null if not yet loaded for this fingerprint. */
export function peekAlbumSummary(key: string): { summary: AlbumSummary | null } | null {
  if (summaryCache && summaryCache.key === key && summaryCache.value !== undefined) {
    return { summary: summaryCache.value };
  }
  return null;
}

/** Fetches the album summary once per car-card fingerprint (and deduplicates concurrent calls). */
export function loadAlbumSummary(key: string): Promise<AlbumSummary | null> {
  if (summaryCache && summaryCache.key === key) {
    if (summaryCache.value !== undefined) return Promise.resolve(summaryCache.value);
    if (summaryCache.promise) return summaryCache.promise;
  }

  const entry: CacheEntry<AlbumSummary | null> = { key };
  const promise = getAlbumSummaryAction()
    .then((res) => {
      const value = res.success ? res.data : null;
      if (summaryCache === entry) {
        entry.value = value;
        entry.promise = undefined;
        // Don't keep a failed read stuck in cache.
        if (!res.success) summaryCache = null;
      }
      return value;
    })
    .catch(() => {
      if (summaryCache === entry) summaryCache = null;
      return null;
    });

  entry.promise = promise;
  summaryCache = entry;
  return promise;
}

/** Synchronous cache lookup for the full My Collection page, or null if not yet loaded for this fingerprint. */
export function peekAlbumData(key: string): { data: AlbumData | null; error: string | null } | null {
  if (albumCache && albumCache.key === key && albumCache.value !== undefined) {
    return albumCache.value;
  }
  return null;
}

/** Fetches the full My Collection data once per car-card fingerprint (and populates the summary cache for free). */
export function loadAlbumData(key: string, options?: { force?: boolean }): Promise<{ data: AlbumData | null; error: string | null }> {
  if (!options?.force && albumCache && albumCache.key === key) {
    if (albumCache.value !== undefined) return Promise.resolve(albumCache.value);
    if (albumCache.promise) return albumCache.promise;
  }

  const entry: CacheEntry<{ data: AlbumData | null; error: string | null }> = { key };
  const promise = getAlbumAction()
    .then((res) => {
      const result = res.success ? { data: res.data, error: null } : { data: null, error: res.error };
      if (albumCache === entry) {
        if (res.success) {
          entry.value = result;
          entry.promise = undefined;
          // Also warm the summary cache so navigating back to Home/Deck is instant.
          const ids = new Set<string>();
          for (const p of res.data.packs) {
            for (const t of p.tiers) for (const c of t.cards) if (c.card.id) ids.add(c.card.id);
            for (const c of p.bonus) if (c.card.id) ids.add(c.card.id);
          }
          summaryCache = {
            key,
            value: {
              total: res.data.total,
              collected: res.data.collected,
              packs: res.data.packs.map((p) => ({ packId: p.packId, name: p.name, total: p.total, collected: p.collected })),
              ids: [...ids],
            },
          };
        } else {
          albumCache = null;
        }
      }
      return result;
    })
    .catch(() => {
      if (albumCache === entry) albumCache = null;
      return { data: null, error: "Could not load your collection. Please try again." };
    });

  entry.promise = promise;
  albumCache = entry;
  return promise;
}
