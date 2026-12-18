"use client";

/**
 * A member's favourite car cards, starred in the "Choose your car" pickers (Drift Run and Pit Lane Rush) and listed first.
 * It is a display preference, so it is kept on this device (localStorage), per member. Everything read back is checked.
 */

import { useCallback, useState } from "react";

const keyFor = (userId: string) => `phd:favourite-cars:v1:${userId}`;
const MAX_FAVOURITES = 500;

function read(userId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(keyFor(userId));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(list)) return new Set();
    return new Set(list.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 80).slice(0, MAX_FAVOURITES));
  } catch {
    return new Set();
  }
}

function write(userId: string, ids: Set<string>): void {
  try {
    window.localStorage.setItem(keyFor(userId), JSON.stringify([...ids].slice(0, MAX_FAVOURITES)));
  } catch {
    // Storage can be full or blocked (private browsing). The stars just aren't kept this time.
  }
}

/** The member's favourite car ids, and a way to star or unstar one. Browser only (the games load with ssr: false). */
export function useFavouriteCars(userId: string | undefined): [ReadonlySet<string>, (cardId: string) => void] {
  const [favourites, setFavourites] = useState<Set<string>>(() => (userId && typeof window !== "undefined" ? read(userId) : new Set()));
  const toggle = useCallback(
    (cardId: string) => {
      setFavourites((prev) => {
        const next = new Set(prev);
        if (next.has(cardId)) next.delete(cardId);
        else next.add(cardId);
        if (userId) write(userId, next);
        return next;
      });
    },
    [userId]
  );
  return [favourites, toggle];
}

/** Favourites first, keeping the existing order inside each group (the sort is stable). */
export function favouritesFirst<T extends { card: { id: string } }>(options: T[], favourites: ReadonlySet<string>): T[] {
  if (favourites.size === 0) return options;
  return [...options].sort((a, b) => Number(favourites.has(b.card.id)) - Number(favourites.has(a.card.id)));
}
