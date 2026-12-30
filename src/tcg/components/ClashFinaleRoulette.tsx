"use client";

import { useEffect, useRef, useState } from "react";
import { FINALE_MODES, FINALE_MODE_INFO, type FinaleMode } from "../finale";

/** The first flick lasts this long; every later one lasts longer, so the draw slows to a stop. */
const FIRST_TICK_MS = 70;
/** How much longer each flick gets (ms per flick, squared). Gives a spin of about 2.5 seconds. */
const SLOWDOWN = 0.8;
/** Roughly how many flicks a draw makes, whatever the number of games, so every draw takes about as long. */
const TARGET_FLICKS = 17;
/** How long the winning game stays lit before it starts. */
const LANDED_HOLD_MS = 1100;
/** With reduced motion there is no spin: the result shows and holds this long. */
const REDUCED_HOLD_MS = 1600;

export interface DrawOption {
  id: string;
  icon: string;
  title: string;
}

/**
 * The draw for one of a corner's mini-games: every game in the pool lights up one after another, slowing down, and stops on
 * the one that was drawn. Calls `onDone` once, after the winning game has been shown for a moment.
 */
export function GameDrawRoulette({
  options,
  drawn,
  heading,
  tone = "cyan",
  onDone,
}: {
  options: DrawOption[];
  /** The id of the game that was drawn. The spin always lands on it. */
  drawn: string;
  heading: string;
  tone?: "cyan" | "rose";
  onDone: () => void;
}) {
  const target = Math.max(0, options.findIndex((o) => o.id === drawn));
  const count = options.length;
  const [lit, setLit] = useState(0);
  const [landed, setLanded] = useState(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const timers: number[] = [];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      timers.push(
        window.setTimeout(() => {
          setLit(target);
          setLanded(true);
        }, 0),
        window.setTimeout(() => onDoneRef.current(), REDUCED_HOLD_MS)
      );
      return () => timers.forEach((t) => window.clearTimeout(t));
    }
    // Flick round and round so the last flick lands on the drawn game: after `flicks` flicks the lit game is
    // (flicks - 1) % count, which is `target` when flicks = count * rounds + target + 1.
    const rounds = Math.max(2, Math.floor(TARGET_FLICKS / Math.max(1, count)));
    const flicks = count * rounds + target + 1;
    let elapsed = 0;
    for (let i = 0; i < flicks; i++) {
      elapsed += FIRST_TICK_MS + SLOWDOWN * i * i;
      const index = i % count;
      const last = i === flicks - 1;
      timers.push(
        window.setTimeout(() => {
          setLit(index);
          if (last) setLanded(true);
        }, elapsed)
      );
    }
    timers.push(window.setTimeout(() => onDoneRef.current(), elapsed + LANDED_HOLD_MS));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [target, count]);

  const info = options[target];
  const rose = tone === "rose";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md animate-in fade-in duration-200">
      <div
        role="status"
        aria-live="polite"
        className={`w-full max-w-lg rounded-3xl border-2 bg-zinc-950 p-4 text-center sm:p-6 ${
          rose ? "border-rose-500/70 shadow-[0_0_60px_rgba(244,63,94,0.35)]" : "border-cyan-400/70 shadow-[0_0_60px_rgba(34,211,238,0.35)]"
        }`}
      >
        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${
            rose ? "border-rose-500/60 bg-rose-500/15 text-rose-300" : "border-cyan-400/60 bg-cyan-500/15 text-cyan-300"
          }`}
        >
          <span className="text-[11px] font-black uppercase tracking-wider">{heading}</span>
        </div>
        {/* Every game in the pool, so you can't tell from the board which one is coming. */}
        <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3" aria-hidden>
          {options.map((o, i) => {
            const isLit = lit === i;
            const isWinner = landed && isLit;
            return (
              <div
                key={o.id}
                className={`flex min-h-[5.5rem] flex-col items-center justify-center gap-1 rounded-2xl border-2 px-1.5 py-4 transition-all duration-75 ${
                  isWinner
                    ? "scale-105 border-amber-400 bg-amber-500/20 shadow-[0_0_35px_rgba(245,158,11,0.7)]"
                    : isLit
                      ? rose
                        ? "border-rose-300 bg-rose-500/20 shadow-[0_0_25px_rgba(244,63,94,0.5)]"
                        : "border-cyan-300 bg-cyan-500/20 shadow-[0_0_25px_rgba(34,211,238,0.5)]"
                      : "border-zinc-800 bg-zinc-900/60 opacity-60"
                }`}
              >
                <span className="text-3xl">{o.icon}</span>
                <span className="text-[11px] font-black uppercase leading-tight tracking-wider text-white sm:text-xs">{o.title}</span>
              </div>
            );
          })}
        </div>
        <p className="mt-4 min-h-6 text-sm font-black uppercase tracking-wider text-amber-300">
          {landed && info ? `${info.icon} ${info.title}!` : "Drawing…"}
        </p>
      </div>
    </div>
  );
}

const FINALE_OPTIONS: DrawOption[] = FINALE_MODES.map((m) => ({ id: m, ...FINALE_MODE_INFO[m] }));

/** The draw for the corner's final showdown. */
export function ClashFinaleRoulette({ mode, cornerNumber, onDone }: { mode: FinaleMode; cornerNumber: number; onDone: () => void }) {
  return (
    <GameDrawRoulette
      options={FINALE_OPTIONS}
      drawn={mode}
      heading={`Corner ${cornerNumber} · Drawing the final showdown`}
      onDone={onDone}
    />
  );
}
