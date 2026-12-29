"use client";
import { divisionFor } from "../clash-season";
import type { ClashPlayerStats } from "../types";

import { DAILY_CLASH_WIN_REWARD_PCREDITS } from "@/tcg/progression";

export type PlayMode = "tandem" | "practice" | "weekly" | "quick" | "challenges" | "campaign" | "duel" | "rush" | "drift" | "drift-pro";

interface ModeCard {
  mode: PlayMode;
  icon: string;
  title: string;
  blurb: string;
  /** Small highlighted tag on the card, e.g. the daily win bonus. */
  tag?: string;
  cta: string;
  /** Classes for the card surface. Written out in full so Tailwind can see them. */
  surface: string;
  ctaCls: string;
}

/**
 * The Play landing page: every way to play DriftClash in one place. Picking a mode opens it, and each mode
 * has a way back here. The modes themselves (arena, challenges, Campaign) are rendered by TcgApp.
 */
export function PlayHub({
  showKnockout = false,
  onSelect,
  wins,
  losses,
  streak,
  dailyWinAvailable,
  liveChallenges,
  weeklyMake, season,
}: {
  showKnockout?: boolean;
  onSelect: (mode: PlayMode) => void;
  wins: number;
  losses: number;
  streak: number;
  dailyWinAvailable: boolean;
  /** Challenge cups the member has not won yet. */
  liveChallenges: number;
  weeklyMake?: string;
  season?: ClashPlayerStats["season"];
}) {
  const division = divisionFor(season?.points ?? 0);
  const modes: ModeCard[] = [
    {
      mode: "tandem",
      icon: "🏎️",
      title: showKnockout ? "Drift Knockout" : "Tandem Clash",
      blurb: showKnockout
        ? "Pick your target, shield a teammate and knock out all three rival cars."
        : "Buff your cars, weaken your rival and take two rounds to win. Timed Arcade is here too.",
      tag: showKnockout ? "Private · 3v3" : "Card battles",
      cta: "Play cards",
      surface: "border-cyan-400/60 from-cyan-950 via-slate-950 to-black",
      ctaCls: "bg-cyan-300 text-black",
    },
    {
      mode: "quick",
      icon: "⚔️",
      title: "Quick Clash",
      blurb: "Ranked · Match abilities with your Crew and win two of three corners. Cars wear as you race.",
      tag: dailyWinAvailable ? `Daily win +${DAILY_CLASH_WIN_REWARD_PCREDITS}P` : undefined,
      cta: "Play now",
      surface: "border-amber-500/50 from-amber-950/70 via-zinc-950 to-black shadow-[0_0_30px_rgba(245,158,11,0.15)]",
      ctaCls: "bg-amber-500 text-black",
    },
    {
      mode: "challenges",
      icon: "🏆",
      title: "Challenges",
      blurb: "Themed cups with their own rules and prizes.",
      tag: liveChallenges > 0 ? `${liveChallenges} live` : undefined,
      cta: "View cups",
      surface: "border-purple-500/40 from-purple-950/60 via-zinc-950 to-black",
      ctaCls: "bg-purple-500 text-white",
    },
  ];

  modes.push({
    mode: "campaign",
    icon: "🏅",
    title: "Drift Tournaments",
    blurb: "A six round knockout cup. Beat one driver per round to be champion.",
    tag: "New",
    cta: "Open Tournaments",
    surface: "border-emerald-500/40 from-emerald-950/60 via-zinc-950 to-black",
    ctaCls: "bg-emerald-500 text-black",
  });

  if (weeklyMake) modes.push({
    mode: "practice", icon: "🛠️", title: "Test Session",
    blurb: "Try a new lineup against a gentler rival. No wear, rewards or streak changes.",
    cta: "Practice", surface: "border-sky-400/40 from-sky-950 via-zinc-950 to-black", ctaCls: "bg-sky-300 text-black",
  }, {
    mode: "weekly", icon: "🏁", title: weeklyMake + " Week",
    blurb: "Challenge the boss with three healthy " + weeklyMake + " cars. No wear or rewards. Changes Monday UTC.",
    cta: "Enter event", surface: "border-orange-400/40 from-orange-950 via-zinc-950 to-black", ctaCls: "bg-orange-300 text-black",
  });

  const [primary, ...others] = modes;

  // Short games that are over in a minute. Kept apart from the main modes so the layout above is unchanged.
  const quickGames: ModeCard[] = [
    {
      mode: "duel",
      icon: "🃏",
      title: "Stat Duel",
      blurb: "Five cars, five rules. Play the right card for each rule, like lowest Grip or closest to 12.",
      tag: "New",
      cta: "Deal me in",
      surface: "border-sky-500/40 from-sky-950/60 via-zinc-950 to-black",
      ctaCls: "bg-sky-500 text-black",
    },
    {
      mode: "rush",
      icon: "🏎️",
      title: "Pit Lane Rush",
      blurb: "Stop the marker in the green gate. It gets faster and narrower every gate. How far can you go?",
      tag: "New",
      cta: "Start rushing",
      surface: "border-rose-500/40 from-rose-950/60 via-zinc-950 to-black",
      ctaCls: "bg-rose-500 text-black",
    },
    {
      mode: "drift-pro",
      icon: "🏎️",
      title: "Drift Run Pro",
      blurb: "Choose a project car, restore it and chase the perfect slide in 3D. Nine cars and a separate garage saved on this device.",
      tag: "New",
      cta: "Choose your car",
      surface: "border-teal-400/60 from-teal-950 via-zinc-950 to-black",
      ctaCls: "bg-teal-300 text-zinc-950",
    },
    {
      mode: "drift",
      icon: "💨",
      title: "Drift Run",
      blurb: "Drive your car card in 3D. Hold the angle, clip the wall, beat the clock, and build your car in the garage.",
      tag: "Card garage",
      cta: "Start drifting",
      surface: "border-amber-500/40 from-amber-950/60 via-zinc-950 to-black",
      ctaCls: "bg-amber-500 text-black",
    },
  ];

  return (
    <section aria-label="Play DriftClash" className="space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-black uppercase tracking-tight text-zinc-900 dark:text-zinc-100 sm:text-2xl">Play</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Choose how you want to race.</p>
        </div>
        <p className="rounded-lg bg-zinc-900 px-2.5 py-1.5 text-[11px] font-bold text-zinc-300">
          ⚔️ <strong className="text-emerald-400">{wins}W</strong>/{losses}L
          {streak > 0 && <span className="ml-1.5 text-amber-400">🔥{streak}</span>}
        </p>
      </div>

      {season && <details className="rounded-2xl border border-amber-400/20 bg-gradient-to-r from-zinc-950 to-slate-900 px-4 py-3 text-white">
        <summary className="cursor-pointer text-sm font-bold">
          <span className="uppercase tracking-wider text-amber-300">{division.title} · {season.points} RP</span>
          <span className="ml-3 text-xs text-zinc-300">{division.next ? (division.next-season.points) + " to promotion" : "Top division"} · {season.month}</span>
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/10">
            <span className="block h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-200"
              style={{ width: (division.next ? 100*(season.points-division.start)/(division.next-division.start) : 100) + "%" }} />
          </span>
        </summary>
        <p className="mt-3 text-xs text-zinc-300">Best badge this season · {divisionFor(season.peak).title}. Ranked matches and challenge cups give 10 rating points for a win, 13 for a sweep. Losses cost 3. Resets each month on UK time.</p>
      </details>}
      {/* A phone stacks the modes. From a desktop the main mode is a large panel with the other two stacked beside it. */}
      <div className="space-y-3 sm:space-y-4 lg:grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-stretch lg:gap-5 lg:space-y-0">
        <ModeButton card={primary} onSelect={onSelect} featured />

        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 lg:grid-cols-2 lg:gap-4">
          {others.map((card) => (
            <li key={card.mode} className="flex">
              <ModeButton card={card} onSelect={onSelect} />
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2 pt-1 sm:space-y-3">
        <h3 className="text-sm font-black uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
          Quick games <span className="text-[11px] font-bold normal-case tracking-normal text-zinc-500 dark:text-zinc-400">· over in a minute</span>
        </h3>
        <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-2">
          {quickGames.map((card) => (
            <li key={card.mode} className="flex">
              <ModeButton card={card} onSelect={onSelect} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * The Play button on the game's Home page. It opens the Play page, where the game modes are listed.
 */
export function PlayBanner({
  onPlay,
  wins,
  losses,
  streak,
  dailyWinAvailable,
}: {
  onPlay: () => void;
  wins: number;
  losses: number;
  streak: number;
  dailyWinAvailable: boolean;
}) {
  return (
    <section
      aria-label="Play"
      className="relative overflow-hidden rounded-3xl border-2 border-amber-500/50 bg-gradient-to-br from-amber-950/70 via-zinc-950 to-black p-4 text-white shadow-[0_0_30px_rgba(245,158,11,0.15)] sm:p-6 lg:flex lg:items-center lg:justify-between lg:gap-10 lg:p-10"
    >
      <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-amber-500/20 blur-3xl" aria-hidden />
      <div className="relative min-w-0 lg:flex-1">
      <div className="relative flex flex-wrap items-center justify-between gap-2 lg:justify-start lg:gap-4">
        <p className="text-[11px] font-black uppercase tracking-widest text-amber-400">DriftClash</p>
        <p className="rounded-lg bg-zinc-900 px-2.5 py-1.5 text-[11px] font-bold text-zinc-300">
          ⚔️ <strong className="text-emerald-400">{wins}W</strong>/{losses}L
          {streak > 0 && <span className="ml-1.5 text-amber-400">🔥{streak}</span>}
        </p>
      </div>
      <h2 className="relative mt-2 text-2xl font-black uppercase tracking-tight sm:text-3xl lg:mt-4 lg:text-5xl">Ready to drift?</h2>
      <p className="relative mt-1 text-sm text-zinc-300 lg:mt-3 lg:max-w-xl lg:text-base">
        {dailyWinAvailable
          ? `Your daily win bonus is waiting: +${DAILY_CLASH_WIN_REWARD_PCREDITS}P for your first win today.`
          : "Tandem Clash, challenges and more game modes."}
      </p>
      </div>
      <button
        type="button"
        onClick={onPlay}
        className="gx-tap relative mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 px-6 text-sm font-black uppercase tracking-wider text-black shadow-[0_0_24px_rgba(245,158,11,0.45)] transition-all hover:bg-amber-400 active:scale-[0.98] lg:mt-0 lg:min-h-16 lg:w-auto lg:shrink-0 lg:px-12 lg:text-base"
      >
        <span aria-hidden>▶</span> Play now <span aria-hidden>→</span>
      </button>
    </section>
  );
}

function ModeButton({
  card,
  onSelect,
  featured = false,
}: {
  card: ModeCard;
  onSelect: (mode: PlayMode) => void;
  featured?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(card.mode)}
      aria-label={`${card.title}. ${card.blurb}`}
      className={`gx-tap group flex w-full flex-col gap-3 rounded-3xl border-2 bg-gradient-to-br p-4 text-left text-white transition-transform hover:scale-[1.01] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 sm:p-5 ${featured ? "lg:min-h-[22rem] lg:justify-between lg:p-8" : "lg:p-6"} ${card.surface}`}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={`flex shrink-0 items-center justify-center rounded-2xl bg-white/10 ${featured ? "h-14 w-14 text-3xl lg:h-20 lg:w-20 lg:text-5xl" : "h-12 w-12 text-2xl"}`}
        >
          {card.icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={`font-black uppercase tracking-tight ${featured ? "text-xl sm:text-2xl lg:text-4xl" : "text-lg"}`}>{card.title}</h3>
            {card.tag && (
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
                {card.tag}
              </span>
            )}
          </div>
          <p className={`mt-1 text-xs leading-snug text-zinc-300 sm:text-sm ${featured ? "lg:mt-3 lg:max-w-md lg:text-base" : ""}`}>{card.blurb}</p>
        </div>
      </div>
      <span
        aria-hidden
        className={`mt-auto inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-black uppercase tracking-wider ${featured ? "lg:min-h-14 lg:w-fit lg:self-start lg:px-8 lg:text-base" : "lg:w-fit"} ${card.ctaCls}`}
      >
        {featured && "▶"} {card.cta} <span className="transition-transform group-hover:translate-x-0.5">→</span>
      </span>
    </button>
  );
}
