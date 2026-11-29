"use client";

import { useMemo } from "react";
import type { MemberCard } from "@/lib/card-roll";
import { otherCollectionCards } from "@/lib/collectible-id";
import { useAlbumSummary } from "@/tcg/components/CollectionSummary";
import { Shimmer } from "@/tcg/ui/Shimmer";

/**
 * The way into the Album, at the top of My Deck: how much of the album is collected (pack cards plus the "Other" one of a
 * kind cards, counted the same way as the Album page) and a tap to open it.
 */
export function AlbumLinkCard({ cards, onOpenAlbum }: { cards: MemberCard[]; onOpenAlbum: () => void }) {
  const state = useAlbumSummary(cards);
  const summary = state?.summary ?? null;
  const otherCount = useMemo(() => (summary ? otherCollectionCards(cards, new Set(summary.ids)).length : 0), [cards, summary]);
  const total = (summary?.total ?? 0) + otherCount;
  const collected = (summary?.collected ?? 0) + otherCount;
  const pct = total > 0 ? Math.round((collected / total) * 100) : 0;
  const complete = total > 0 && collected === total;

  return (
    <button
      type="button"
      onClick={onOpenAlbum}
      aria-label={summary ? `My Collection: ${collected} of ${total} cards collected. Open My Collection` : "Open My Collection"}
      className="gx-tap flex w-full items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-3.5 text-left shadow-sm transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-zinc-800 dark:bg-zinc-900 sm:p-4"
    >
      <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-xl">
        📖
      </span>
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-black uppercase tracking-wider text-zinc-900 dark:text-zinc-100">My Collection</span>
          {summary ? (
            <span
              className={`shrink-0 text-xs font-bold tabular-nums ${complete ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}
            >
              {complete ? "✓ Complete" : `${collected} / ${total}`}
              <span className="ml-1.5 text-zinc-400">{pct}%</span>
            </span>
          ) : state ? null : (
            <Shimmer className="h-3 w-16" />
          )}
        </span>
        {summary ? (
          <span aria-hidden className="block h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <span
              className={`block h-full rounded-full transition-all ${complete ? "bg-emerald-500" : "bg-amber-500"}`}
              style={{ width: `${pct}%` }}
            />
          </span>
        ) : state ? (
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">See every card you can collect</span>
        ) : (
          <Shimmer className="h-2 w-full" />
        )}
      </span>
      <span aria-hidden className="shrink-0 text-zinc-400">
        →
      </span>
    </button>
  );
}
