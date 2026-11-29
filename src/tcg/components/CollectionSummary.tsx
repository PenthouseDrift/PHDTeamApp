"use client";

import { useEffect, useState } from "react";
import { getAlbumSummaryAction } from "@/tcg/actions";
import type { AlbumSummary } from "@/tcg/album-types";
import { Shimmer } from "@/tcg/ui/Shimmer";

const sectionTitle = "text-sm font-black uppercase tracking-wider text-zinc-900 dark:text-zinc-100";
const linkBtn =
  "gx-tap inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-xs font-black text-amber-600 hover:bg-amber-500/10 dark:text-amber-400";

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
 * A summary of the member's collections for the game's Home page: how much of the album they have in all, and how far
 * through each pack. Tapping a pack opens its page in the album. It only shows once the counts have loaded, and says nothing
 * at all if they can't be loaded or no pack has cards to collect, so it never leaves a gap or an error on the Home page.
 */
export function CollectionSummary({ onOpenAlbum }: { onOpenAlbum: (packId?: string) => void }) {
  const [state, setState] = useState<{ summary: AlbumSummary | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAlbumSummaryAction()
      .then((res) => {
        if (!cancelled) setState({ summary: res.success ? res.data : null });
      })
      .catch(() => {
        if (!cancelled) setState({ summary: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state && (!state.summary || state.summary.packs.length === 0)) return null;
  const summary = state?.summary ?? null;

  return (
    <section aria-label="Your collections" className="gx-fade-up space-y-2.5" style={{ animationDelay: "90ms" }}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className={sectionTitle}>Your collections</h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Find every card in every pack</p>
        </div>
        <button type="button" onClick={() => onOpenAlbum()} className={linkBtn}>
          Open album →
        </button>
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        {!summary ? (
          <div className="space-y-3" role="status" aria-label="Loading your collections">
            <Shimmer className="h-6 w-1/3" />
            <Shimmer className="h-2 w-full" />
            <Shimmer className="h-10 w-full" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200">Cards collected</span>
                <span className="text-xl font-black tabular-nums text-amber-600 dark:text-amber-400">
                  {summary.collected}
                  <span className="text-sm text-zinc-400"> / {summary.total}</span>
                </span>
              </div>
              <Bar done={summary.collected} total={summary.total} label="All cards collected" complete={summary.collected === summary.total} />
            </div>

            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {summary.packs.map((p) => {
                const complete = p.total > 0 && p.collected === p.total;
                return (
                  <li key={p.packId}>
                    <button
                      type="button"
                      onClick={() => onOpenAlbum(p.packId)}
                      aria-label={`${p.name}: ${p.collected} of ${p.total} collected${complete ? ", complete" : ""}. Open in the album`}
                      className="gx-tap flex min-h-12 w-full items-center gap-3 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                    >
                      <span className="min-w-0 flex-1 space-y-1.5">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-bold text-zinc-900 dark:text-zinc-100">{p.name}</span>
                          <span
                            className={`shrink-0 text-xs font-bold tabular-nums ${complete ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-500 dark:text-zinc-400"}`}
                          >
                            {complete ? "✓ Complete" : `${p.collected} / ${p.total}`}
                          </span>
                        </span>
                        <Bar done={p.collected} total={p.total} label={`${p.name} collected`} complete={complete} />
                      </span>
                      <span aria-hidden className="text-zinc-400">
                        →
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
