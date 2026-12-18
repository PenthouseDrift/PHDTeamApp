"use client";

import { useState } from "react";
import type { RushBoardData, RushBoardRow } from "@/tcg/minigames/rush-board";

type Tab = "today" | "allTime";

const MEDAL = ["🥇", "🥈", "🥉"];

/**
 * The Pit Lane Rush leaderboard: the best runs today and of all time. The member's own row is lit up, and when they are not in
 * the top rows their place is shown underneath.
 */
export function RushBoard({
  board,
  loading = false,
  initialTab = "today",
  title = "Pit Lane Rush leaderboard",
  unit = "gates",
}: {
  board: RushBoardData | null;
  loading?: boolean;
  initialTab?: Tab;
  /** For screen readers (Drift Run uses the same board). */
  title?: string;
  /** What the score counts. */
  unit?: string;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const rows: RushBoardRow[] = board ? (tab === "today" ? board.today : board.allTime) : [];
  const rank = board ? (tab === "today" ? board.me.todayRank : board.me.allTimeRank) : null;
  const best = board ? (tab === "today" ? board.me.todayBest : board.me.allTimeBest) : 0;
  const meShown = rows.some((r) => r.isMe);

  return (
    <section aria-label={title} className="w-full rounded-2xl border border-white/10 bg-white/5 p-3 text-left backdrop-blur-sm">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[11px] font-black uppercase tracking-[0.2em] text-zinc-300">
          <span aria-hidden>🏆 </span>Leaderboard
        </h4>
        <div role="tablist" aria-label="Leaderboard period" className="flex rounded-full bg-black/40 p-0.5">
          {(["today", "allTime"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`min-h-8 rounded-full px-3 text-[11px] font-black uppercase tracking-wide transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                tab === t ? "bg-amber-500 text-black" : "text-zinc-300 hover:text-white"
              }`}
            >
              {t === "today" ? "Today" : "All time"}
            </button>
          ))}
        </div>
      </div>

      {loading && !board ? (
        <p className="py-6 text-center text-xs text-zinc-400" role="status">
          Loading the board…
        </p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-xs text-zinc-400">{tab === "today" ? "No runs yet today. Set the first score!" : "No runs yet."}</p>
      ) : (
        <ol className="mt-2.5 space-y-1">
          {rows.map((r) => (
            <li
              key={r.rank}
              aria-current={r.isMe ? "true" : undefined}
              className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 ${r.isMe ? "bg-amber-500/20 ring-1 ring-amber-400/70" : "bg-black/30"}`}
            >
              <span className="w-7 shrink-0 text-center text-sm font-black tabular-nums text-zinc-300">
                {MEDAL[r.rank - 1] ? <span aria-label={`Rank ${r.rank}`}>{MEDAL[r.rank - 1]}</span> : r.rank}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-bold text-white">
                {r.name}
                {r.isMe && <span className="ml-1.5 text-[10px] font-black uppercase tracking-wider text-amber-300">You</span>}
              </span>
              <span className="shrink-0 text-base font-black tabular-nums text-white">
                {r.gates.toLocaleString()}
                <span className="ml-1 text-[10px] font-bold uppercase tracking-wide text-zinc-400">{unit}</span>
              </span>
            </li>
          ))}
        </ol>
      )}

      {board && !meShown && best > 0 && rank !== null && (
        <p className="mt-2 rounded-xl bg-amber-500/15 px-3 py-2 text-center text-xs text-amber-200">
          You&apos;re <strong>#{rank}</strong> {tab === "today" ? "today" : "all time"} with {best.toLocaleString()} {unit}.
        </p>
      )}
      {board && best === 0 && rows.length > 0 && <p className="mt-2 text-center text-[11px] text-zinc-400">Play a run to get on the board.</p>}
    </section>
  );
}
