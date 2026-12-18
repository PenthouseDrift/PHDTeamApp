"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { rarityLabel, type MemberCard } from "@/lib/card-roll";
import { getMemberAceCardsAction } from "@/tcg/actions";
import { MemberAceCardsStrip } from "@/tcg/components/AceCardsShowcase";
import { loadGameBoardAction, type BoardGame } from "@/tcg/minigames/actions";
import type { RushBoardData } from "@/tcg/minigames/rush-board";
import type { DriftClashLeaderboardEntry } from "@/tcg/types";
import { useBottomChromeHeight } from "@/tcg/ui/useBottomChrome";

type LeaderboardSort = "power" | "mythics" | "wins" | "drift" | "cups";
type BoardPeriod = "today" | "allTime";

/** The quick games' boards, shown after the collector sorts. */
const GAME_TABS: { id: BoardGame; label: string; chip: string; icon: string; unit: string; valueLabel: string; tone: string }[] = [
  { id: "drift", label: "Drift Run", chip: "Drift Run", icon: "💨", unit: "pts", valueLabel: "Best run", tone: "text-sky-600 dark:text-sky-400" },
  { id: "rush", label: "Pit Lane Rush", chip: "Rush", icon: "🏎️", unit: "gates", valueLabel: "Best run", tone: "text-rose-600 dark:text-rose-400" },
  { id: "duel", label: "Stat Duel", chip: "Duel", icon: "🃏", unit: "wins", valueLabel: "Win streak", tone: "text-violet-600 dark:text-violet-400" },
];

/** How long a game board loaded here is reused before switching back to it fetches it again. */
const GAME_BOARD_TTL_MS = 60_000;

const SORT_TABS: { id: LeaderboardSort; label: string; icon: string }[] = [
  { id: "drift", label: "Drift", icon: "🏁" },
  { id: "cups", label: "Cups", icon: "🏆" },
  { id: "power", label: "Power", icon: "⚡" },
  { id: "mythics", label: "Rare cards", icon: "💎" },
  { id: "wins", label: "Wins", icon: "⚔️" },
];

/** The numbers shown for a collector, in the order they are listed. */
function statsFor(entry: DriftClashLeaderboardEntry): Record<LeaderboardSort, { label: string; value: string; tone: string }> {
  return {
    power: {
      label: "Power",
      value: `⚡ ${entry.collectorPower.toLocaleString()}`,
      tone: "text-amber-600 dark:text-amber-400",
    },
    mythics: {
      label: "Mythic · Legend",
      value: `💎 ${entry.mythicCount} · 👑 ${entry.legendCount}`,
      tone: "text-zinc-900 dark:text-zinc-100",
    },
    wins: {
      label: "Clash wins",
      value: `⚔️ ${entry.clashWins.toLocaleString()}`,
      tone: "text-emerald-600 dark:text-emerald-400",
    },
    cups: {
      label: "Tournaments won",
      value: `🏆 ${(entry.cupsWon ?? 0).toLocaleString()}`,
      tone: "text-yellow-600 dark:text-yellow-400",
    },
    drift: {
      label: "Drift level",
      value: `🏁 Lv ${entry.driftLevel} · ${entry.driftXp.toLocaleString()} XP`,
      tone: "text-cyan-600 dark:text-cyan-400",
    },
  };
}

function medalFor(rank: number): string {
  return rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : `#${rank}`;
}

function medalClass(rank: number): string {
  return rank === 1
    ? "bg-amber-400 text-black"
    : rank === 2
      ? "bg-zinc-300 text-black"
      : rank === 3
        ? "bg-amber-700 text-white"
        : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";
}

/** A driver's picture, or their initial when they have none or it won't load. */
function Avatar({ url, name, big = false }: { url: string | null; name: string; big?: boolean }) {
  const size = big ? "h-16 w-16 text-xl" : "h-10 w-10 text-sm";
  // Remembers which address failed, so a new picture gets its own try.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  if (url && failedUrl !== url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        width={40}
        height={40}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
        className={`${size.split(" ").slice(0, 2).join(" ")} shrink-0 rounded-full border border-zinc-300 object-cover dark:border-zinc-700`}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`${size} flex shrink-0 items-center justify-center rounded-full bg-zinc-200 font-black text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300`}
    >
      {initials || "?"}
    </span>
  );
}

/**
 * The top three as a podium (second, first, third), for a desktop. A phone shows the plain list instead. The first place card stands
 * tallest. Each card carries what the list's expanded row would, because those three rows are hidden on a desktop.
 */
function Podium({
  top,
  sortBy,
  currentUserId,
  expandedId,
  aceCache,
  loadingAces,
  onSelectMember,
}: {
  top: DriftClashLeaderboardEntry[];
  sortBy: LeaderboardSort;
  currentUserId: string;
  expandedId: string | null;
  aceCache: Record<string, MemberCard[]>;
  loadingAces: Record<string, boolean>;
  onSelectMember: (userId: string) => void;
}) {
  // Second place on the left, first in the middle, third on the right.
  const order = [1, 0, 2].filter((i) => top[i]);
  return (
    <ol className="hidden items-end gap-5 lg:grid lg:grid-cols-3" aria-label="Top three collectors">
      {order.map((i) => {
        const entry = top[i];
        const rank = i + 1;
        const isMe = entry.userId === currentUserId;
        const open = expandedId === entry.userId;
        const stats = statsFor(entry);
        const key = stats[sortBy];
        return (
          <li
            key={entry.userId}
            id={`gx-podium-${entry.userId}`}
            className={`scroll-mt-32 rounded-3xl border p-5 text-center shadow-sm ${
              rank === 1 ? "pb-8 pt-8" : "pb-6 pt-6"
            } ${
              isMe
                ? "border-amber-500 bg-amber-500/10"
                : rank === 1
                  ? "border-amber-400/60 bg-gradient-to-b from-amber-500/15 to-white dark:to-zinc-900"
                  : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
            }`}
          >
            <span className={`mx-auto flex h-10 w-10 items-center justify-center rounded-xl text-xl font-black ${medalClass(rank)}`}>
              <span className="sr-only">Rank </span>
              {medalFor(rank)}
            </span>
            <div className="mt-3 flex justify-center">
              <Avatar url={entry.avatarUrl} name={entry.driverName} big />
            </div>
            <p className="mt-2 flex items-center justify-center gap-1.5">
              <span className="truncate text-base font-black text-zinc-900 dark:text-zinc-100">{entry.driverName}</span>
              {isMe && (
                <span className="shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-black uppercase leading-none text-black">You</span>
              )}
            </p>
            <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              {entry.rankIcon} {entry.rankTitle} · Collector Lv.{entry.level}
            </p>
            <p className={`mt-3 font-black leading-tight ${key.tone} ${rank === 1 ? "text-2xl" : "text-xl"}`}>{key.value}</p>
            <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-400">{key.label}</p>
            <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
              {entry.totalCards.toLocaleString()} cards · {entry.packsOpened.toLocaleString()} packs opened
            </p>
            {entry.topCard && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Top car: <strong className="text-zinc-700 dark:text-zinc-200">{entry.topCard.carName}</strong> ({rarityLabel(entry.topCard.tier)})
              </p>
            )}
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onSelectMember(entry.userId)}
              className="gx-tap mt-3 inline-flex min-h-9 items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-black text-amber-600 hover:bg-amber-500/20 dark:text-amber-400"
            >
              <span aria-hidden>⭐</span>
              {open ? "Hide Ace Cards" : "View Ace Cards"}
            </button>
            {open && (
              <div className="mt-3 border-t border-zinc-200/70 pt-3 text-left dark:border-zinc-800">
                <MemberAceCardsStrip
                  driverName={entry.driverName}
                  cards={aceCache[entry.userId] ?? null}
                  loading={Boolean(loadingAces[entry.userId])}
                />
                {!loadingAces[entry.userId] && (aceCache[entry.userId]?.length ?? 0) === 0 && (
                  <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">No Ace Cards showcased yet.</p>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** A quick game's board (top 25 today or of all time), in the Hall of Fame's style, with the member's own place pinned. */
function GameBoardView({
  game,
  board,
  loading,
  error,
  period,
  onPeriod,
  onRetry,
  chromeHeight,
}: {
  game: (typeof GAME_TABS)[number];
  board: RushBoardData | null;
  loading: boolean;
  error: string | null;
  period: BoardPeriod;
  onPeriod: (period: BoardPeriod) => void;
  onRetry: () => void;
  chromeHeight: number;
}) {
  const rows = board ? (period === "today" ? board.today : board.allTime) : [];
  const myRank = board ? (period === "today" ? board.me.todayRank : board.me.allTimeRank) : null;
  const myBest = board ? (period === "today" ? board.me.todayBest : board.me.allTimeBest) : 0;
  const meShown = rows.some((r) => r.isMe);

  function jumpToMe() {
    const row = document.getElementById("gx-game-me");
    if (!row) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 lg:mx-auto lg:max-w-3xl">
        <h3 className="min-w-0 truncate text-sm font-black text-zinc-900 dark:text-zinc-100">
          <span aria-hidden>{game.icon} </span>
          {game.label}
        </h3>
        <div role="tablist" aria-label="Board period" className="flex shrink-0 rounded-full bg-zinc-200 p-0.5 dark:bg-zinc-800">
          {(["today", "allTime"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={period === p}
              onClick={() => onPeriod(p)}
              className={`gx-tap min-h-9 rounded-full px-3 text-xs font-black transition-colors ${
                period === p ? "bg-amber-500 text-black" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
              }`}
            >
              {p === "today" ? "Today" : "All time"}
            </button>
          ))}
        </div>
      </div>

      {loading && !board ? (
        <section role="status" className="rounded-2xl border border-zinc-200 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-sm font-bold text-zinc-600 dark:text-zinc-400">Loading the {game.label} board…</p>
        </section>
      ) : error && !board ? (
        <section className="rounded-2xl border border-zinc-200 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <p role="alert" className="text-sm font-bold text-zinc-600 dark:text-zinc-400">
            {error}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="gx-tap mt-3 min-h-11 rounded-xl bg-amber-500 px-4 text-xs font-black uppercase tracking-wide text-black hover:bg-amber-400"
          >
            Try again
          </button>
        </section>
      ) : rows.length === 0 ? (
        <section className="rounded-2xl border border-zinc-200 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-sm font-bold text-zinc-600 dark:text-zinc-400">
            {period === "today" ? `No ${game.label} scores yet today.` : `No ${game.label} scores yet.`} Play it from Home to claim the #1
            spot!
          </p>
        </section>
      ) : (
        <ol className="space-y-2 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0" aria-label={`${game.label} leaderboard`}>
          {rows.map((r) => (
            <li
              key={r.rank}
              id={r.isMe ? "gx-game-me" : undefined}
              aria-current={r.isMe ? "true" : undefined}
              className={`scroll-mt-32 flex min-h-[64px] items-center gap-2.5 rounded-2xl border p-3 ${
                r.isMe
                  ? "border-amber-500 bg-amber-500/10 shadow-sm"
                  : r.rank <= 3
                    ? "border-amber-500/30 bg-white dark:bg-zinc-900"
                    : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
              }`}
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-black sm:h-10 sm:w-10 ${medalClass(r.rank)}`}>
                <span className="sr-only">Rank </span>
                {medalFor(r.rank)}
              </span>
              <Avatar url={r.avatarUrl ?? null} name={r.name} />
              <span className="flex min-w-0 flex-1 items-center gap-1.5">
                <span className="truncate text-sm font-black text-zinc-900 dark:text-zinc-100">{r.name}</span>
                {r.isMe && (
                  <span className="shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-black uppercase leading-none text-black">You</span>
                )}
              </span>
              <span className="shrink-0 text-right">
                <span className={`block text-base font-black leading-tight tabular-nums ${game.tone}`}>
                  {r.gates.toLocaleString()} <span className="text-xs">{game.unit}</span>
                </span>
                <span className="block text-[11px] font-bold uppercase tracking-wide text-zinc-400">{game.valueLabel}</span>
              </span>
            </li>
          ))}
        </ol>
      )}

      {board && (myBest > 0 && myRank !== null ? (
        <div
          style={{ bottom: chromeHeight + 8 }}
          className="sticky z-20 flex items-center justify-between gap-3 rounded-2xl border border-amber-500 bg-zinc-950/95 p-2 pl-4 text-zinc-100 shadow-xl backdrop-blur"
        >
          <p className="min-h-11 min-w-0 truncate py-3 text-sm font-black leading-5">
            <span className="text-amber-400">Your place #{myRank}</span>
            <span className="ml-2 text-xs font-bold text-zinc-300">
              {myBest.toLocaleString()} {game.unit} {period === "today" ? "today" : "all time"}
            </span>
          </p>
          {meShown && (
            <button
              type="button"
              onClick={jumpToMe}
              className="gx-tap min-h-11 shrink-0 rounded-xl bg-amber-500 px-4 text-xs font-black uppercase tracking-wide text-black hover:bg-amber-400"
            >
              Jump to me
            </button>
          )}
        </div>
      ) : (
        rows.length > 0 && (
          <p
            role="note"
            className="rounded-xl border border-zinc-300 bg-zinc-100 px-3 py-2.5 text-sm font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
          >
            {period === "today" ? "You haven't scored today." : "You haven't scored yet."} Play {game.label} to get on the board.
          </p>
        )
      ))}
    </>
  );
}

export function DriftClashLeaderboard({
  entries,
  currentUserId,
}: {
  entries: DriftClashLeaderboardEntry[];
  currentUserId: string;
}) {
  const [sortBy, setSortBy] = useState<LeaderboardSort>("drift");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [aceCache, setAceCache] = useState<Record<string, MemberCard[]>>({});
  const [loadingAces, setLoadingAces] = useState<Record<string, boolean>>({});
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const chromeHeight = useBottomChromeHeight();

  // A quick game's board, when one is picked instead of a collector sort. Each is fetched on first pick and reused for a minute.
  const [game, setGame] = useState<BoardGame | null>(null);
  const [period, setPeriod] = useState<BoardPeriod>("today");
  const [boards, setBoards] = useState<Partial<Record<BoardGame, RushBoardData>>>({});
  const [boardLoading, setBoardLoading] = useState<Partial<Record<BoardGame, boolean>>>({});
  const [boardError, setBoardError] = useState<Partial<Record<BoardGame, string>>>({});
  const boardFetchedAt = useRef<Partial<Record<BoardGame, number>>>({});
  const boardInFlight = useRef(new Set<BoardGame>());

  const fetchBoard = useCallback((target: BoardGame) => {
    if (boardInFlight.current.has(target)) return;
    boardInFlight.current.add(target);
    setBoardLoading((l) => ({ ...l, [target]: true }));
    setBoardError((e) => ({ ...e, [target]: undefined }));
    loadGameBoardAction(target)
      .then((res) => {
        if (res.success) {
          boardFetchedAt.current[target] = Date.now();
          setBoards((b) => ({ ...b, [target]: res.data }));
        } else {
          setBoardError((e) => ({ ...e, [target]: res.error }));
        }
      })
      .catch(() => setBoardError((e) => ({ ...e, [target]: "Couldn't load the board. Check your connection." })))
      .finally(() => {
        boardInFlight.current.delete(target);
        setBoardLoading((l) => ({ ...l, [target]: false }));
      });
  }, []);

  const pickGame = useCallback(
    (target: BoardGame) => {
      setGame(target);
      const fetchedAt = boardFetchedAt.current[target];
      if (!fetchedAt || Date.now() - fetchedAt > GAME_BOARD_TTL_MS) fetchBoard(target);
    },
    [fetchBoard]
  );

  function pickSort(target: LeaderboardSort) {
    setGame(null);
    setSortBy(target);
  }

  const toggleMember = useCallback(
    (targetUserId: string) => {
      setExpandedId((prev) => {
        const next = prev === targetUserId ? null : targetUserId;
        if (next && !(next in aceCache) && !loadingAces[next]) {
          setLoadingAces((l) => ({ ...l, [next]: true }));
          getMemberAceCardsAction(next)
            .then((res) => {
              setAceCache((c) => ({ ...c, [next]: res.success ? res.data : [] }));
            })
            .catch(() => {
              setAceCache((c) => ({ ...c, [next]: [] }));
            })
            .finally(() => {
              setLoadingAces((l) => ({ ...l, [next]: false }));
            });
        }
        return next;
      });
    },
    [aceCache, loadingAces]
  );

  const sorted = useMemo(() => {
    const copy = [...entries];
    copy.sort((a, b) => {
      if (sortBy === "mythics") {
        if (b.mythicCount !== a.mythicCount) return b.mythicCount - a.mythicCount;
        if (b.legendCount !== a.legendCount) return b.legendCount - a.legendCount;
        return b.collectorPower - a.collectorPower;
      }
      if (sortBy === "wins") {
        if (b.clashWins !== a.clashWins) return b.clashWins - a.clashWins;
        return b.collectorPower - a.collectorPower;
      }
      if (sortBy === "cups") {
        if ((b.cupsWon ?? 0) !== (a.cupsWon ?? 0)) return (b.cupsWon ?? 0) - (a.cupsWon ?? 0);
        if (b.driftXp !== a.driftXp) return b.driftXp - a.driftXp;
        return b.collectorPower - a.collectorPower;
      }
      if (sortBy === "drift") {
        if (b.driftXp !== a.driftXp) return b.driftXp - a.driftXp;
        if (b.clashWins !== a.clashWins) return b.clashWins - a.clashWins;
        return b.collectorPower - a.collectorPower;
      }
      return b.collectorPower - a.collectorPower;
    });
    return copy;
  }, [entries, sortBy]);

  const myIndex = sorted.findIndex((e) => e.userId === currentUserId);
  const me = myIndex >= 0 ? sorted[myIndex] : null;
  const outsideList = sorted.length > 0 && !me && Boolean(currentUserId);
  const activeGame = game ? (GAME_TABS.find((t) => t.id === game) ?? null) : null;

  function jumpToMe() {
    const listRow = rowRefs.current.get(currentUserId);
    // On a desktop the top three rows are hidden (the podium shows them), so go to the podium card instead.
    const row = listRow && listRow.offsetParent !== null ? listRow : (document.getElementById(`gx-podium-${currentUserId}`) ?? listRow);
    if (!row) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    row.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }

  return (
    <div className="space-y-3">
      {/* Header */}
      <section className="rounded-3xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-5 lg:p-6 lg:text-center">
        <span className="text-[11px] font-black uppercase tracking-wider text-amber-500">
          Shared rankings · Penthouse Drift &amp; DriftClash
        </span>
        <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100 sm:text-2xl">🏆 DriftClash Hall of Fame</h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Live rankings by Drift level, tournaments won, deck power, Mythic &amp; Legend pulls and Tandem Clash wins, plus the
          quick games: Drift Run, Pit Lane Rush and Stat Duel.
        </p>
      </section>

      {/* Sort: sticky chip bar. It scrolls sideways on a phone; the quick games follow the collector sorts. */}
      <div
        role="group"
        aria-label="Rank by"
        className="sticky gx-sticky-top z-[35] flex gap-1 overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-950/95 p-1.5 shadow-lg backdrop-blur [scrollbar-width:none] lg:mx-auto lg:max-w-3xl lg:flex-wrap lg:justify-center [&::-webkit-scrollbar]:hidden"
      >
        {SORT_TABS.map((tab) => {
          const active = game === null && sortBy === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => pickSort(tab.id)}
              className={`gx-tap min-h-11 shrink-0 whitespace-nowrap rounded-xl px-3 text-xs font-black transition-colors sm:text-sm ${
                active ? "bg-amber-500 text-black shadow-sm" : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              <span aria-hidden>{tab.icon} </span>
              {tab.label}
            </button>
          );
        })}
        <span aria-hidden className="mx-0.5 w-px shrink-0 self-stretch bg-zinc-700" />
        {GAME_TABS.map((tab) => {
          const active = game === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              aria-label={`${tab.label} leaderboard`}
              onClick={() => pickGame(tab.id)}
              className={`gx-tap min-h-11 shrink-0 whitespace-nowrap rounded-xl px-3 text-xs font-black transition-colors sm:text-sm ${
                active ? "bg-amber-500 text-black shadow-sm" : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              <span aria-hidden>{tab.icon} </span>
              {tab.chip}
            </button>
          );
        })}
      </div>

      {activeGame ? (
        <GameBoardView
          game={activeGame}
          board={boards[activeGame.id] ?? null}
          loading={Boolean(boardLoading[activeGame.id])}
          error={boardError[activeGame.id] ?? null}
          period={period}
          onPeriod={setPeriod}
          onRetry={() => fetchBoard(activeGame.id)}
          chromeHeight={chromeHeight}
        />
      ) : (
        <>
          {outsideList && (
            <p
              role="note"
              className="rounded-xl border border-zinc-300 bg-zinc-100 px-3 py-2.5 text-sm font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
            >
              You are outside the top {entries.length}. Open packs and win Clashes to climb the board.
            </p>
          )}

          {/* Leaderboard List */}
          {sorted.length === 0 ? (
            <section className="rounded-2xl border border-zinc-200 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-sm font-bold text-zinc-600 dark:text-zinc-400">
                No collectors on the leaderboard yet. Open your first pack to claim the #1 spot!
              </p>
            </section>
          ) : (
            <>
              <Podium
                top={sorted.slice(0, 3)}
                sortBy={sortBy}
                currentUserId={currentUserId}
                expandedId={expandedId}
                aceCache={aceCache}
                loadingAces={loadingAces}
                onSelectMember={toggleMember}
              />
              <ol className="space-y-2 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0" aria-label="Leaderboard">
                {sorted.map((entry, idx) => {
                  const rank = idx + 1;
                  const isMe = entry.userId === currentUserId;
                  const open = expandedId === entry.userId;
                  const stats = statsFor(entry);
                  const key = stats[sortBy];
                  const others = SORT_TABS.filter((t) => t.id !== sortBy).map((t) => stats[t.id].value);
                  const panelId = `gx-lb-${rank}-details`;

                  return (
                    <li
                      key={entry.userId}
                      ref={(el) => {
                        if (el) rowRefs.current.set(entry.userId, el);
                        else rowRefs.current.delete(entry.userId);
                      }}
                      className={`gx-cv-auto scroll-mt-32 overflow-hidden rounded-2xl border ${rank <= 3 ? "lg:hidden" : ""} ${
                        isMe
                          ? "border-amber-500 bg-amber-500/10 shadow-sm"
                          : rank <= 3
                            ? "border-amber-500/30 bg-white dark:bg-zinc-900"
                            : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-controls={panelId}
                        onClick={() => toggleMember(entry.userId)}
                        className="gx-tap flex min-h-[72px] w-full items-center gap-2.5 p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400"
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-black sm:h-10 sm:w-10 ${medalClass(rank)}`}
                        >
                          <span className="sr-only">Rank </span>
                          {medalFor(rank)}
                        </span>

                        <Avatar url={entry.avatarUrl} name={entry.driverName} />

                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-black text-zinc-900 dark:text-zinc-100">
                              {entry.driverName}
                            </span>
                            {isMe && (
                              <span className="shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-black uppercase leading-none text-black">
                                You
                              </span>
                            )}
                          </span>
                          <span className="block truncate text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 sm:text-xs">
                            Collector Lv.{entry.level} · {others.join(" · ")}
                          </span>
                        </span>

                        <span className="shrink-0 text-right">
                          <span className={`block text-base font-black leading-tight ${key.tone}`}>{key.value}</span>
                          <span className="block text-[11px] font-bold uppercase tracking-wide text-zinc-400">
                            {key.label}
                          </span>
                        </span>

                        <svg
                          aria-hidden
                          viewBox="0 0 24 24"
                          className={`h-4 w-4 shrink-0 text-zinc-400 motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2.4}
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
                        </svg>
                      </button>

                      {open && (
                        <div id={panelId} className="space-y-3 border-t border-zinc-200/70 px-3 pb-3 pt-3 dark:border-zinc-800">
                          <MemberAceCardsStrip
                            driverName={entry.driverName}
                            cards={aceCache[entry.userId] ?? null}
                            loading={Boolean(loadingAces[entry.userId])}
                          />
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                            {SORT_TABS.map((t) => (
                              <div
                                key={t.id}
                                className="rounded-xl bg-zinc-100 px-2 py-2 text-center dark:bg-zinc-950"
                              >
                                <span className="block text-[11px] font-bold uppercase text-zinc-500 dark:text-zinc-400">
                                  {stats[t.id].label}
                                </span>
                                <span className={`block text-xs font-black ${stats[t.id].tone}`}>{stats[t.id].value}</span>
                              </div>
                            ))}
                          </div>
                          <p className="text-xs text-zinc-600 dark:text-zinc-300">
                            {entry.rankIcon} {entry.rankTitle} · {entry.totalCards.toLocaleString()} cards ·{" "}
                            {entry.packsOpened.toLocaleString()} packs opened
                          </p>
                          {entry.topCard && (
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">
                              Ace card:{" "}
                              <strong className="text-zinc-700 dark:text-zinc-200">{entry.topCard.carName}</strong> (
                              {rarityLabel(entry.topCard.tier)})
                            </p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>

              {/* Pinned "your rank" bar, just above the bottom bars */}
              {me && (
                <div
                  style={{ bottom: chromeHeight + 8 }}
                  className="sticky z-20 flex items-center justify-between gap-3 rounded-2xl border border-amber-500 bg-zinc-950/95 p-2 pl-4 text-zinc-100 shadow-xl backdrop-blur"
                >
                  <p className="min-w-0 truncate text-sm font-black">
                    <span className="text-amber-400">Your rank #{myIndex + 1}</span>
                    <span className="ml-2 text-xs font-bold text-zinc-300">{statsFor(me)[sortBy].value}</span>
                  </p>
                  <button
                    type="button"
                    onClick={jumpToMe}
                    className="gx-tap min-h-11 shrink-0 rounded-xl bg-amber-500 px-4 text-xs font-black uppercase tracking-wide text-black hover:bg-amber-400"
                  >
                    Jump to me
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
