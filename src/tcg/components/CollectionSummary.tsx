"use client";

import { useEffect, useMemo, useState } from "react";
import { cardKind, type MemberCard } from "@/lib/card-roll";
import { otherCollectionCards } from "@/lib/collectible-id";
import { loadAlbumSummaryCatalogue, peekAlbumSummaryCatalogue } from "@/tcg/album-cache";
import { deriveAlbumSummary } from "@/tcg/album-derive";
import type { AlbumSummary, AlbumSummaryCatalogue } from "@/tcg/album-types";
import { Shimmer } from "@/tcg/ui/Shimmer";


function Bar({ done, total, label, complete }: { done: number; total: number; label: string; complete?: boolean }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
    >
      <div className={`h-full rounded-full transition-all ${complete ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * The member's album counts. The server sends what each pack is made of once (the same for everyone), and the counts are worked
 * out here from the member's own cards, so they follow a pack opened, a card sold or a trade at once with no request.
 */
export function useAlbumSummary(cards: MemberCard[]) {
  const [catalogue, setCatalogue] = useState<AlbumSummaryCatalogue | null | undefined>(() => peekAlbumSummaryCatalogue());

  useEffect(() => {
    if (catalogue !== undefined) return;
    let cancelled = false;
    loadAlbumSummaryCatalogue().then((loaded) => {
      if (!cancelled) setCatalogue(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [catalogue]);

  return useMemo(() => {
    if (catalogue === undefined) return null;
    return { summary: catalogue ? deriveAlbumSummary(catalogue, cards) : null };
  }, [catalogue, cards]);
}

/**
 * The top of the game's Home page: one bar for the whole album and how many cards the member owns in all.
 * Tapping it opens the album. Hidden if the counts can't be loaded.
 */
export function CollectionTotal({
  state,
  cards,
  onOpenAlbum,
}: {
  state: { summary: AlbumSummary | null } | null;
  /** The member's cards. */
  cards: MemberCard[];
  onOpenAlbum: (packId?: string) => void;
}) {
  const summary = state?.summary ?? null;
  // Every car card the member owns, duplicates included (no Crew, Repair Kit or other game cards).
  const totalCards = useMemo(() => cards.filter((c) => !c.archived && cardKind(c) === "car").length, [cards]);
  // One of a kind cards that belong to no pack: the album's "Other" collection. Owned, so each counts as collected.
  const otherCount = useMemo(() => (summary ? otherCollectionCards(cards, new Set(summary.ids)).length : 0), [cards, summary]);
  if (state && (!summary || summary.total + otherCount === 0)) return null;
  const total = (summary?.total ?? 0) + otherCount;
  const collected = (summary?.collected ?? 0) + otherCount;
  const pct = total > 0 ? Math.round((collected / total) * 100) : 0;
  const complete = !!summary && collected === total;

  return (
    <section aria-label="Collection total" className="gx-fade-up">
      <button
        type="button"
        onClick={() => onOpenAlbum()}
        className="gx-tap block w-full rounded-2xl border border-zinc-200 bg-white p-4 text-left shadow-sm transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-zinc-800 dark:bg-zinc-900"
      >
        {!summary ? (
          <span className="block space-y-3" role="status" aria-label="Loading your collection">
            <Shimmer className="h-6 w-1/2" />
            <Shimmer className="h-2 w-full" />
          </span>
        ) : (
          <span className="block space-y-2.5">
            <span className="flex items-end justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-xs font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Collection</span>
                <span className="block text-2xl font-black tabular-nums text-amber-600 dark:text-amber-400">
                  {pct}%
                  <span className="ml-1.5 text-sm font-bold text-zinc-400">
                    {collected} / {total}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-xs font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Car cards owned</span>
                <span className="block text-2xl font-black tabular-nums text-zinc-900 dark:text-zinc-100">{totalCards.toLocaleString()}</span>
              </span>
            </span>
            <Bar done={collected} total={total} label="Collection complete" complete={complete} />
          </span>
        )}
      </button>
    </section>
  );
}
