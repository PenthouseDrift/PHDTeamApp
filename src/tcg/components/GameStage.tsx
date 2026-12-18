"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * The full screen stage the quick games (Stat Duel and Pit Lane Rush) play on. It sits over the page like stepping into the
 * game: an entrance splash, an arena backdrop, and the game filling the screen. The page is still there underneath, and
 * leaving (the X, or Escape) goes straight back to it.
 */

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export const stageBtnPrimary =
  "gx-tap inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-amber-400 to-amber-600 px-6 text-base font-black uppercase tracking-[0.15em] text-black shadow-[0_0_24px_rgba(245,158,11,0.4)] transition hover:from-amber-300 hover:to-amber-500 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/70 [touch-action:manipulation]";
export const stageBtnSecondary =
  "gx-tap inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-5 text-sm font-black uppercase tracking-wider text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 [touch-action:manipulation]";

/** Something to do to the whole stage: a flash of colour, or a shake. `n` changes every time so the same cue can repeat. */
export interface StageCue {
  kind: "good" | "bad" | "shake";
  n: number;
}

type Accent = "sky" | "rose" | "emerald" | "amber";

const ACCENT: Record<Accent, { glow: string; ring: string; text: string }> = {
  sky: { glow: "rgba(56,189,248,0.28)", ring: "border-sky-400/50", text: "text-sky-300" },
  rose: { glow: "rgba(244,63,94,0.28)", ring: "border-rose-400/50", text: "text-rose-300" },
  emerald: { glow: "rgba(52,211,153,0.28)", ring: "border-emerald-400/50", text: "text-emerald-300" },
  amber: { glow: "rgba(245,158,11,0.28)", ring: "border-amber-400/50", text: "text-amber-300" },
};

export function GameStage({
  icon,
  title,
  tagline,
  accent,
  runsLeft,
  maxRuns,
  onClose,
  cue,
  backdrop,
  splash: showSplash = true,
  children,
}: {
  icon: string;
  title: string;
  tagline: string;
  accent: Accent;
  /** Rewarded runs left today, or null until known. */
  runsLeft: number | null;
  maxRuns: number;
  onClose: () => void;
  cue?: StageCue | null;
  /** Extra moving background, drawn behind the game. */
  backdrop?: ReactNode;
  /** Play the entrance splash (default). Turn it off for a screen that should open straight onto its content. */
  splash?: boolean;
  children: ReactNode;
}) {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [splash, setSplash] = useState(() => showSplash && !prefersReducedMotion());
  const root = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const colors = ACCENT[accent];
  // The latest onClose, so a new function each render doesn't restart the effect below (and take the focus back).
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // Entering: the splash plays, then gives way to the game.
  useEffect(() => {
    if (!splash) return;
    const t = setTimeout(() => setSplash(false), 1450);
    return () => clearTimeout(t);
  }, [splash]);

  // Leaving: Escape, and the page behind doesn't scroll while the game is up.
  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [mounted]);

  // The page behind is covered, so it is switched off while the game is up: not painted, not focusable. Otherwise the browser keeps
  // drawing and animating a whole screen nobody can see, which is what makes a game on top of it stutter.
  useEffect(() => {
    if (!mounted) return;
    const self = root.current;
    if (!self) return;
    const switchedOff: Array<{ el: HTMLElement; visibility: string; inert: boolean }> = [];
    for (const el of Array.from(document.body.children)) {
      if (el === self || !(el instanceof HTMLElement)) continue;
      const tag = el.tagName;
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "LINK" || tag === "NOSCRIPT") continue;
      switchedOff.push({ el, visibility: el.style.visibility, inert: el.hasAttribute("inert") });
      el.style.visibility = "hidden";
      el.setAttribute("inert", "");
    }
    return () => {
      for (const { el, visibility, inert } of switchedOff) {
        el.style.visibility = visibility;
        if (!inert) el.removeAttribute("inert");
      }
    };
  }, [mounted]);

  // Cues: a colour flash over the stage, or a shake of it.
  const cueN = cue?.n ?? 0;
  const cueKind = cue?.kind;
  useEffect(() => {
    if (!cueN || !cueKind || prefersReducedMotion()) return;
    if (cueKind === "shake" || cueKind === "bad") {
      body.current?.animate(
        [
          { transform: "translateX(0)" },
          { transform: "translateX(-9px)" },
          { transform: "translateX(8px)" },
          { transform: "translateX(-6px)" },
          { transform: "translateX(4px)" },
          { transform: "translateX(0)" },
        ],
        { duration: 420, easing: "ease-out" }
      );
    }
    if (cueKind !== "shake" && flash.current) {
      flash.current.style.background = cueKind === "good" ? "rgba(52,211,153,0.45)" : "rgba(244,63,94,0.5)";
      flash.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: "ease-out" });
    }
  }, [cueN, cueKind]);

  if (!mounted) return null;

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="mg-stage fixed inset-0 z-[100] flex flex-col overflow-hidden bg-black text-white"
    >
      {/* The arena: a glow that drifts, a spotlight from above, and darker corners */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-zinc-900 via-zinc-950 to-black" />
      <div
        aria-hidden
        className="mg-glow-drift pointer-events-none absolute -top-1/4 left-1/2 h-[70%] w-[130%] -translate-x-1/2 rounded-full will-change-transform"
        style={{ background: `radial-gradient(closest-side, ${colors.glow}, transparent)` }}
      />
      {backdrop}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 [background:radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.75)_100%)]"
      />

      <header className="gx-safe-t relative z-10 flex items-center gap-2.5 px-3 pb-2">
        <button
          ref={closeBtn}
          type="button"
          onClick={onClose}
          aria-label={`Leave ${title}`}
          className="gx-tap inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-lg font-black text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          <span aria-hidden>✕</span>
        </button>
        <div className="min-w-0 flex-1">
          <h2 className={`truncate text-sm font-black uppercase tracking-[0.18em] ${colors.text}`}>
            <span aria-hidden>{icon} </span>
            {title}
          </h2>
        </div>
        {runsLeft !== null && (
          <p
            className="shrink-0 rounded-xl border border-white/15 bg-black/40 px-2.5 py-1 text-center text-[10px] font-bold uppercase leading-tight tracking-wide text-zinc-300"
            title="Runs that still earn XP today. You can keep playing after that, for fun."
          >
            <span className={`text-sm font-black ${runsLeft > 0 ? "text-emerald-400" : "text-zinc-500"}`}>
              {runsLeft}/{maxRuns}
            </span>
            <br />
            XP runs left
          </p>
        )}
      </header>

      <div ref={body} className="relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-xl">{children}</div>
      </div>

      <div ref={flash} aria-hidden className="pointer-events-none absolute inset-0 z-20 opacity-0" />

      {splash && (
        <div
          className="mg-splash absolute inset-0 z-30 flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-black"
          onClick={() => setSplash(false)}
          aria-hidden
        >
          <div className="mg-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
          <p className="text-6xl">{icon}</p>
          <p className={`mg-splash-title mt-3 text-4xl font-black uppercase sm:text-5xl ${colors.text}`}>{title}</p>
          <p className="mt-2 text-xs font-bold uppercase tracking-[0.3em] text-zinc-400">{tagline}</p>
        </div>
      )}
    </div>,
    document.body
  );
}

/** What a finished run earned, in one line. */
export function XpLine({ xp, rewarded }: { xp: number; rewarded: boolean }) {
  if (xp > 0) {
    return (
      <p className="mg-slam inline-block rounded-full border border-emerald-400/50 bg-emerald-500/15 px-4 py-1.5 text-sm font-black uppercase tracking-wider text-emerald-300" role="status">
        +{xp} Drift XP
      </p>
    );
  }
  return (
    <p className="text-xs text-zinc-400" role="status">
      {rewarded ? "No XP this time." : "You've used today's XP runs. Keep playing for your best score."}
    </p>
  );
}

const CONFETTI = ["#fbbf24", "#34d399", "#38bdf8", "#f472b6", "#fb7185", "#ffffff"];

/** A burst of confetti from the middle of its parent (which must be `relative`). It plays once when it appears. */
export function Burst({ count = 26, spread = 150 }: { count?: number; spread?: number }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 overflow-visible">
      {Array.from({ length: count }).map((_, i) => {
        const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.17;
        const distance = spread * (0.55 + ((i * 37) % 45) / 100);
        const style = {
          "--dx": `${Math.round(Math.cos(angle) * distance)}px`,
          "--dy": `${Math.round(Math.sin(angle) * distance - 24)}px`,
          "--rot": `${(i * 53) % 360}deg`,
          "--c": CONFETTI[i % CONFETTI.length],
          "--d": (i % 6) * 25,
        } as CSSProperties;
        return <span key={i} className="mg-burst-bit" style={style} />;
      })}
    </span>
  );
}

/** A number that counts up to `value` once `active` turns true. */
export function CountUp({ value, active, ms = 500 }: { value: number; active: boolean; ms?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!active) return;
    if (prefersReducedMotion() || value <= 0) {
      const t = setTimeout(() => setShown(value), 0);
      return () => clearTimeout(t);
    }
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [active, value, ms]);
  return <>{active ? shown : 0}</>;
}
