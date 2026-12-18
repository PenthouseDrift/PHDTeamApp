"use client";

import { useEffect, useState, type ReactNode } from "react";
import { loadGameBoardAction, type BoardGame } from "@/tcg/minigames/actions";
import type { RushBoardData } from "@/tcg/minigames/rush-board";
import { RushBoard } from "./RushBoard";

type View = "hall" | BoardGame;

const VIEWS: Array<{ id: View; icon: string; label: string }> = [
  { id: "hall", icon: "🏆", label: "Hall of Fame" },
  { id: "drift", icon: "💨", label: "Drift Run" },
  { id: "rush", icon: "🏎️", label: "Pit Lane Rush" },
  { id: "duel", icon: "🃏", label: "Stat Duel" },
];

const GAME_INFO: Record<BoardGame, { title: string; unit: string; blurb: string }> = {
  drift: { title: "Drift Run", unit: "pts", blurb: "The best single run: drift chains, angle zones, wall clips and the time bonus." },
  rush: { title: "Pit Lane Rush", unit: "gates", blurb: "The most gates cleared in one run." },
  duel: { title: "Stat Duel", unit: "wins", blurb: "The longest run of Stat Duel wins in a row." },
};

/**
 * The Leaderboards page: the Hall of Fame (collectors and Drift level), and a board for each quick game. A game's board is only
 * read when it is opened, and kept for the visit.
 */
export function GameLeaderboards({ hallOfFame }: { hallOfFame: ReactNode }) {
  const [view, setView] = useState<View>("hall");
  const [boards, setBoards] = useState<Partial<Record<BoardGame, RushBoardData>>>({});
  const [failed, setFailed] = useState<Partial<Record<BoardGame, string>>>({});

  useEffect(() => {
    if (view === "hall" || boards[view]) return;
    let cancelled = false;
    const game = view;
    loadGameBoardAction(game)
      .then((res) => {
        if (cancelled) return;
        if (res.success) setBoards((b) => ({ ...b, [game]: res.data }));
        else setFailed((f) => ({ ...f, [game]: res.error }));
      })
      .catch(() => {
        if (!cancelled) setFailed((f) => ({ ...f, [game]: "Couldn't load this board. Check your connection." }));
      });
    return () => {
      cancelled = true;
    };
  }, [view, boards]);

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Leaderboards" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:justify-center">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            onClick={() => setView(v.id)}
            className={`gx-tap shrink-0 rounded-xl border px-3.5 py-2 text-xs font-black uppercase tracking-wide transition sm:text-sm ${
              view === v.id
                ? "border-amber-500 bg-amber-500 text-black shadow-sm"
                : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            }`}
          >
            <span aria-hidden>{v.icon} </span>
            {v.label}
          </button>
        ))}
      </div>

      {view === "hall" ? (
        hallOfFame
      ) : (
        <section className="space-y-3 rounded-3xl bg-zinc-950 p-3 text-white shadow-sm sm:p-5 lg:mx-auto lg:max-w-3xl">
          <div className="px-1">
            <h2 className="text-xl font-black uppercase italic tracking-tight sm:text-2xl">
              {VIEWS.find((v) => v.id === view)?.icon} {GAME_INFO[view].title}
            </h2>
            <p className="text-xs text-zinc-400">{GAME_INFO[view].blurb}</p>
          </div>
          {failed[view] ? (
            <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {failed[view]}
            </p>
          ) : (
            <RushBoard key={view} board={boards[view] ?? null} loading title={`${GAME_INFO[view].title} leaderboard`} unit={GAME_INFO[view].unit} />
          )}
        </section>
      )}
    </div>
  );
}
