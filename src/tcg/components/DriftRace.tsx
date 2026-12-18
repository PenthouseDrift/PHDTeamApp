"use client";

/**
 * The Drift Run race screen: the 3D view, the HUD and the controls over the whole screen.
 *
 * HUD layout (styled after arcade drift games: slanted panels, italic numbers, orange accents):
 *  - top left: the banked score and your best
 *  - top centre: the live drift chain (points not banked yet, the multiplier and its progress, and the bank timer), with the
 *    drift angle bar and the wall gap under it. It sits above the car, so it never covers it.
 *  - top right: the clock, lap and checkpoints, and pause
 *  - right side: the event feed (grades, checkpoints, crashes), sliding in from the edge and out again
 *  - bottom centre (wide screens): the speedo
 *
 * Everything that changes every frame is written straight into the page (no React re-render); React only re-renders for the
 * occasional event. The panels are solid see-through black, not blurred glass: a blur over a 3D view that redraws every frame
 * has to be redone every frame, which is costly on phones.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { buzz } from "@/tcg/ui/feedback";
import { STEP, carMotion, type CarInput } from "@/tcg/drift/physics";
import { DriftSim, quantise, type DriftEvent, type Grade, type RunTotals } from "@/tcg/drift/sim";
import { ZONE_TOLERANCE_DEG, type Track } from "@/tcg/drift/track";
import type { CarSetup } from "@/tcg/drift/upgrades";
import { createDriftView, type DriftLook, type DriftView } from "@/tcg/drift/scene";
import { DriftControls } from "./DriftControls";
import { prefersReducedMotion, stageBtnPrimary, stageBtnSecondary } from "./GameStage";

export const COUNT_MS = 700;
const FEED_MS = 2400;
const FEED_MAX = 4;
const ANGLE_MAX = 90;
const CLIP_GAP_SCALE = 2.6;

const GRADE_WORD: Record<Grade, string> = { perfect: "Perfect", great: "Great", good: "Good", ok: "OK", miss: "Miss" };
/** Accent colour per kind of feed item. */
const TONE = {
  perfect: "#36e7a0",
  great: "#4cc9ff",
  good: "#a5f3fc",
  ok: "#e4e4e7",
  miss: "#ff4d5e",
  info: "#4cc9ff",
  drift: "#ffb020",
  bad: "#ff4d5e",
  white: "#ffffff",
} as const;

interface FeedItem {
  id: number;
  title: string;
  sub?: string;
  value?: string;
  tone: string;
  big?: boolean;
}

/** A slanted HUD panel with an accent edge. The content is straightened back up. */
function Panel({ children, accent = TONE.drift, className = "" }: { children: ReactNode; accent?: string; className?: string }) {
  return (
    <div className={`relative -skew-x-12 overflow-hidden rounded-md border border-white/10 bg-black/65 shadow-[0_4px_24px_rgba(0,0,0,0.45)] ${className}`}>
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: accent }} />
      <div className="skew-x-12">{children}</div>
    </div>
  );
}

export function DriftRace({
  track,
  trackLabel,
  setup,
  look,
  best,
  onFinish,
  onQuit,
}: {
  track: Track;
  /** The layout's name and code, shown during the countdown. */
  trackLabel: string;
  setup: CarSetup;
  look: DriftLook;
  best: number;
  onFinish: (totals: RunTotals, inputs: CarInput[]) => void;
  onQuit: () => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const input = useRef<CarInput>({ steer: 0, throttle: 0, brake: 0 });
  const paused = useRef(false);
  const onFinishRef = useRef(onFinish);
  useEffect(() => {
    onFinishRef.current = onFinish;
  });

  // Written every frame.
  const scoreEl = useRef<HTMLSpanElement>(null);
  const scoreBox = useRef<HTMLDivElement>(null);
  const clockEl = useRef<HTMLSpanElement>(null);
  const lapEl = useRef<HTMLSpanElement>(null);
  const speedEl = useRef<HTMLSpanElement>(null);
  const speedSmallEl = useRef<HTMLSpanElement>(null);
  const chainBox = useRef<HTMLDivElement>(null);
  const chainEl = useRef<HTMLSpanElement>(null);
  const multEl = useRef<HTMLSpanElement>(null);
  const multBox = useRef<HTMLSpanElement>(null);
  const comboBar = useRef<HTMLSpanElement>(null);
  const bankBar = useRef<HTMLSpanElement>(null);
  const angleBox = useRef<HTMLDivElement>(null);
  const angleEl = useRef<HTMLSpanElement>(null);
  const angleMarker = useRef<HTMLSpanElement>(null);
  const clipBox = useRef<HTMLDivElement>(null);
  const clipEl = useRef<HTMLSpanElement>(null);
  const clipBar = useRef<HTMLSpanElement>(null);
  const pipsEl = useRef<HTMLSpanElement>(null);

  const [count, setCount] = useState(3);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [chainFx, setChainFx] = useState<{ id: number; kind: "bank" | "lost"; points: number } | null>(null);
  const [ending, setEnding] = useState<{ finished: boolean; bonus: number } | null>(null);
  const [zoneTarget, setZoneTarget] = useState<number | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [desktop] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches);
  const marks = track.def.laps * (track.checkpoints.length + 1);

  // The countdown: 3, 2, 1, GO, then it clears.
  useEffect(() => {
    const t = [1, 2, 3, 4].map((i) => setTimeout(() => setCount(3 - i), COUNT_MS * i));
    return () => t.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // A new canvas every time this runs. A canvas keeps its WebGL context for life, and the old one is shut down when the view
    // is cleaned up, so reusing the same canvas (React runs effects twice in development) would start on a dead context.
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 block h-full w-full";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Drift Run, 3D view of your car on the track");
    stage.prepend(canvas);
    let view: DriftView;
    try {
      view = createDriftView(canvas, track, look);
    } catch (err) {
      console.error("[drift-run] could not start the 3D view:", err);
      canvas.remove();
      const reason = err instanceof Error && err.message ? ` (${err.message})` : "";
      const t = setTimeout(
        () =>
          setError(
            `Your browser couldn't start the 3D view${reason}. Check that hardware acceleration is turned on in the browser's settings, or try another browser.`
          ),
        0
      );
      return () => clearTimeout(t);
    }
    const sim = new DriftSim(track, setup);
    const inputs: CarInput[] = [];
    const idle: CarInput = { steer: 0, throttle: 0, brake: 0 };
    const goAt = performance.now() + COUNT_MS * 3;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const reduced = prefersReducedMotion();
    const gatesPerLap = track.checkpoints.length + 1;
    let feedId = 0;
    let last = performance.now();
    let acc = 0;
    let raf = 0;
    let done = false;
    let lastZone = -1;
    const shown: Record<string, string | number | boolean> = {};

    const bump = (el: Element | null, scale = 1.18) => {
      if (!el || reduced) return;
      el.animate([{ transform: "scale(1)" }, { transform: `scale(${scale})` }, { transform: "scale(1)" }], { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" });
    };

    const push = (item: Omit<FeedItem, "id">) => {
      const id = ++feedId;
      setFeed((f) => [{ ...item, id }, ...f].slice(0, FEED_MAX));
      timers.push(setTimeout(() => setFeed((f) => f.filter((x) => x.id !== id)), FEED_MS + 100));
    };

    const handle = (e: DriftEvent) => {
      switch (e.kind) {
        case "checkpoint": {
          const within = (e.n - 1) % gatesPerLap;
          view.flashGate(within < track.checkpoints.length ? within + 1 : 0);
          push({ title: "Checkpoint", value: `+${e.added.toFixed(1)}s`, tone: TONE.info });
          bump(clockEl.current?.parentElement ?? null, 1.12);
          buzz(10);
          break;
        }
        case "lap":
          push({ title: e.lap >= track.def.laps ? "Final lap" : `Lap ${e.lap}`, tone: TONE.white });
          break;
        case "zone":
          push(
            e.grade === "miss"
              ? { title: "Angle zone missed", sub: `${e.angle}° of ${e.target}°`, tone: TONE.miss }
              : { title: `${GRADE_WORD[e.grade]} angle`, sub: `${e.angle}° of ${e.target}°`, value: `+${e.points.toLocaleString()}`, tone: TONE[e.grade] }
          );
          if (e.grade === "perfect") buzz(18);
          break;
        case "clip":
          push(
            e.hit
              ? { title: "Clip lost", sub: "Hit the wall", tone: TONE.bad }
              : e.grade === "miss"
                ? { title: "Clip missed", sub: "Get the tail closer to the wall", tone: TONE.miss }
                : { title: `${GRADE_WORD[e.grade]} clip`, sub: `${e.gap.toFixed(1)} m from the wall`, value: `+${e.points.toLocaleString()}`, tone: TONE[e.grade] }
          );
          if (e.grade === "perfect") buzz(18);
          break;
        case "wall":
          push({ title: "Wall hit", value: `−${e.penalty}`, tone: TONE.bad });
          buzz(35);
          break;
        case "spin":
          push({ title: "Spun out", value: `−${e.penalty}`, tone: TONE.bad });
          buzz(60);
          break;
        case "combo":
          bump(multBox.current, 1.35);
          break;
        case "bank":
          setChainFx({ id: ++feedId, kind: "bank", points: e.points });
          push({ title: "Drift", sub: e.mult > 1 ? `×${e.mult} combo` : undefined, value: `+${e.points.toLocaleString()}`, tone: TONE.drift, big: e.points >= 1500 });
          timers.push(setTimeout(() => bump(scoreBox.current, 1.1), 650));
          break;
        case "lost":
          setChainFx({ id: ++feedId, kind: "lost", points: e.points });
          push({ title: "Crashed", sub: "Drift chain lost", value: `−${e.points.toLocaleString()}`, tone: TONE.bad });
          break;
        case "finish":
          view.flashGate(0);
          setEnding({ finished: true, bonus: e.bonus });
          buzz(30);
          break;
        case "timeup":
          setEnding({ finished: false, bonus: 0 });
          buzz(40);
          break;
      }
    };

    const text = (el: HTMLElement | null, key: string, value: string) => {
      if (!el || shown[key] === value) return;
      shown[key] = value;
      el.textContent = value;
    };
    const style = (el: HTMLElement | null, key: string, prop: "transform" | "opacity" | "color", value: string) => {
      if (!el || shown[key] === value) return;
      shown[key] = value;
      el.style[prop] = value;
    };

    const hud = () => {
      const m = carMotion(sim.car);
      text(scoreEl.current, "score", Math.round(sim.totals.score).toLocaleString());
      text(clockEl.current, "clock", sim.clock.toFixed(1));
      style(clockEl.current, "clockC", "color", sim.clock < 5 ? "#ff4d5e" : "");
      text(lapEl.current, "lap", `Lap ${Math.min(track.def.laps, sim.lap + 1)}/${track.def.laps}`);
      const kmh = `${Math.round(m.speed * 3.6)}`;
      text(speedEl.current, "speed", kmh);
      text(speedSmallEl.current, "speedS", kmh);
      if (pipsEl.current && shown.pips !== sim.checkpointsPassed) {
        shown.pips = sim.checkpointsPassed;
        Array.from(pipsEl.current.children).forEach((p, i) => ((p as HTMLElement).dataset.on = i < sim.checkpointsPassed ? "1" : ""));
      }

      // The drift chain: shown while there are unbanked points.
      const live = sim.chain >= 1;
      style(chainBox.current, "chainO", "opacity", live ? "1" : "0");
      if (live) {
        text(chainEl.current, "chain", Math.round(sim.chain).toLocaleString());
        text(multEl.current, "mult", `×${sim.combo}`);
        style(comboBar.current, "combo", "transform", `scaleX(${Math.round(sim.comboProgress * 50) / 50})`);
        style(bankBar.current, "bank", "transform", `scaleX(${Math.round((sim.bankIn / 1.3) * 40) / 40})`);
      }

      // The angle bar: shown while sliding, with the zone's target window.
      const angle = sim.drifting ? Math.min(ANGLE_MAX, sim.angle) : 0;
      style(angleBox.current, "angleO", "opacity", sim.drifting || sim.zoneIndex >= 0 ? "1" : "0");
      text(angleEl.current, "angle", `${Math.round(angle)}°`);
      style(angleMarker.current, "angleM", "transform", `translate3d(${Math.round((angle / ANGLE_MAX) * 1000) / 10}%,0,0)`);
      if (sim.zoneIndex >= 0 && angleEl.current) {
        const target = track.zones[sim.zoneIndex].target;
        const off = Math.abs(angle - target);
        style(angleEl.current, "angleC", "color", !sim.drifting ? "#a1a1aa" : off <= 6 ? TONE.perfect : off <= 12 ? TONE.great : off <= 19 ? TONE.good : "#ffffff");
      } else {
        style(angleEl.current, "angleC", "color", "#ffffff");
      }

      // The wall gap at a clipping point.
      const inClip = sim.clipIndex >= 0;
      style(clipBox.current, "clipO", "opacity", inClip ? "1" : "0");
      if (inClip) {
        const gap = sim.clipGap;
        text(clipEl.current, "clip", Number.isFinite(gap) ? `${gap.toFixed(1)} m` : "Drift to the wall");
        const near = Number.isFinite(gap) ? Math.max(0, Math.min(1, 1 - gap / CLIP_GAP_SCALE)) : 0;
        style(clipBar.current, "clipB", "transform", `scaleX(${Math.round(near * 40) / 40})`);
      }

      if (sim.zoneIndex !== lastZone) {
        lastZone = sim.zoneIndex;
        setZoneTarget(sim.zoneIndex >= 0 ? track.zones[sim.zoneIndex].target : null);
      }
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = (now - last) / 1000;
      last = now;
      if (paused.current) return;
      const live = now >= goAt && !sim.over;
      if (live) {
        acc += Math.min(0.1, dt);
        let steps = 0;
        while (acc >= STEP && steps < 10) {
          const q = quantise(input.current);
          inputs.push(q);
          sim.step(q);
          acc -= STEP;
          steps++;
          if (sim.over) break;
        }
        if (steps >= 10) acc = 0;
        for (const e of sim.drain()) handle(e);
      }
      view.frame(sim, reduced ? Math.min(dt, 1 / 30) : dt, live ? input.current : idle);
      hud();
      if (sim.over && !done) {
        done = true;
        const totals = { ...sim.totals };
        timers.push(setTimeout(() => onFinishRef.current(totals, inputs), 1600));
      }
    };
    raf = requestAnimationFrame(loop);

    const ro = new ResizeObserver(() => view.resize());
    ro.observe(canvas);
    // Switching away pauses the run (a phone call, another app).
    const onVis = () => {
      if (document.hidden && !done) {
        paused.current = true;
        setIsPaused(true);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    // The graphics chip was reset (a driver update, too many tabs): pause and say so instead of freezing.
    const onLost = (e: Event) => {
      e.preventDefault();
      paused.current = true;
      setError("The 3D view was interrupted by the browser. Go back and start the run again.");
    };
    canvas.addEventListener("webglcontextlost", onLost);

    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("webglcontextlost", onLost);
      view.dispose();
      canvas.remove();
    };
  }, [track, setup, look]);

  // The chain's bank / crash effect clears itself.
  useEffect(() => {
    if (!chainFx) return;
    const t = setTimeout(() => setChainFx(null), 950);
    return () => clearTimeout(t);
  }, [chainFx]);

  const setPausedState = (p: boolean) => {
    paused.current = p;
    setIsPaused(p);
  };

  // Escape pauses (and resumes) the run instead of closing the whole game. It is caught before the game screen's own Escape.
  // Focus moves onto the race, so Space doesn't press a button left focused on the screen underneath.
  useEffect(() => {
    stageRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const next = !paused.current;
      paused.current = next;
      setIsPaused(next);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const safeTop = "top-[max(0.6rem,env(safe-area-inset-top))]";
  const winLo = zoneTarget !== null ? Math.max(0, zoneTarget - ZONE_TOLERANCE_DEG * 0.65) : 0;
  const winHi = zoneTarget !== null ? Math.min(ANGLE_MAX, zoneTarget + ZONE_TOLERANCE_DEG * 0.65) : 0;
  const perfLo = zoneTarget !== null ? Math.max(0, zoneTarget - ZONE_TOLERANCE_DEG * 0.2) : 0;
  const perfHi = zoneTarget !== null ? Math.min(ANGLE_MAX, zoneTarget + ZONE_TOLERANCE_DEG * 0.2) : 0;
  const pct = (deg: number) => `${(deg / ANGLE_MAX) * 100}%`;

  return (
    <div ref={stageRef} tabIndex={-1} className="dr-hud fixed inset-0 z-40 touch-none select-none overflow-hidden bg-black italic outline-none">
      {error && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-black/85 p-6 text-center not-italic">
          <p role="alert" className="text-sm text-rose-200">
            {error}
          </p>
          <button type="button" onClick={onQuit} className={stageBtnSecondary}>
            Back
          </button>
        </div>
      )}

      {/* Score, top left */}
      <div className={`pointer-events-none absolute left-3 ${safeTop} pl-1`}>
        <div ref={scoreBox} className="origin-left">
          <Panel className="px-3.5 py-1.5">
            <p className="text-[9px] font-black uppercase not-italic tracking-[0.3em] text-orange-300">Score</p>
            <span ref={scoreEl} className="block text-3xl font-black leading-none tabular-nums text-white sm:text-4xl">
              0
            </span>
            {best > 0 && <p className="mt-0.5 text-[10px] font-bold not-italic text-zinc-400">Best {best.toLocaleString()}</p>}
          </Panel>
        </div>
      </div>

      {/* Clock, lap, checkpoints and pause, top right */}
      <div className={`absolute right-3 ${safeTop} flex items-start gap-2`}>
        <div className="pointer-events-none">
          <Panel accent={TONE.info} className="px-3.5 py-1.5 text-right">
            <p className="flex items-center justify-end gap-2 text-[9px] font-black uppercase not-italic tracking-[0.3em] text-sky-300">
              <span ref={lapEl}>Lap 1/{track.def.laps}</span>
            </p>
            <p className="leading-none">
              <span ref={clockEl} className="inline-block text-3xl font-black tabular-nums text-white sm:text-4xl">
                {track.def.startTime.toFixed(1)}
              </span>
              <span className="ml-0.5 text-xs font-black text-zinc-400">s</span>
            </p>
            <span ref={pipsEl} aria-hidden className="mt-1 flex justify-end gap-0.5">
              {Array.from({ length: marks }).map((_, i) => (
                <span key={i} className="h-1 w-3 rounded-sm bg-white/15 data-[on='1']:bg-sky-400" />
              ))}
            </span>
            <p className="mt-0.5 text-[10px] font-bold not-italic text-zinc-400 sm:hidden">
              <span ref={speedSmallEl}>0</span> km/h
            </p>
          </Panel>
        </div>
        <button
          type="button"
          onClick={() => setPausedState(true)}
          aria-label="Pause"
          className="inline-flex h-11 w-11 -skew-x-12 items-center justify-center rounded-md border border-white/20 bg-black/55 text-sm font-black not-italic text-white hover:bg-white/15"
        >
          <span aria-hidden className="skew-x-12">
            ❚❚
          </span>
        </button>
      </div>

      {/* Drift chain, angle and wall gap, top centre (above the car) */}
      <div className={`pointer-events-none absolute inset-x-0 ${safeTop} flex flex-col items-center gap-1.5`}>
        <div className="relative">
          <div ref={chainBox} className="transition-opacity duration-200" style={{ opacity: 0 }}>
            <Panel className="flex items-center gap-3 py-1.5 pl-2.5 pr-4">
              <div className="flex items-center gap-3">
                <span ref={multBox} className="inline-flex -skew-x-12 items-center rounded bg-gradient-to-b from-orange-400 to-orange-600 px-2 py-0.5">
                  <span ref={multEl} className="skew-x-12 text-lg font-black text-black">
                    ×1
                  </span>
                </span>
                <div className="min-w-[7.5rem]">
                  <span ref={chainEl} className="block text-3xl font-black leading-none tabular-nums text-white drop-shadow-[0_0_10px_rgba(255,160,40,0.45)] sm:text-4xl">
                    0
                  </span>
                  {/* Combo progress (orange) and the bank timer (white, drains once the car straightens) */}
                  <span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-white/10">
                    <span ref={comboBar} className="block h-full origin-left bg-gradient-to-r from-orange-500 to-amber-300" style={{ transform: "scaleX(0)" }} />
                  </span>
                  <span aria-hidden className="mt-0.5 block h-0.5 overflow-hidden rounded-full bg-white/5">
                    <span ref={bankBar} className="block h-full origin-left bg-white/70" style={{ transform: "scaleX(1)" }} />
                  </span>
                </div>
              </div>
            </Panel>
          </div>
          {chainFx && (
            <span
              key={chainFx.id}
              aria-hidden
              className={`absolute inset-0 flex items-center justify-center text-3xl font-black tabular-nums sm:text-4xl ${chainFx.kind === "bank" ? "dr-bank text-amber-300" : "dr-lost text-[#ff4d5e]"}`}
            >
              {chainFx.kind === "bank" ? `+${chainFx.points.toLocaleString()}` : "CRASHED"}
            </span>
          )}
        </div>

        <div ref={angleBox} className="w-52 transition-opacity duration-200 sm:w-64" style={{ opacity: 0 }}>
          <div className="flex items-baseline justify-between px-1">
            <span className="text-[9px] font-black uppercase not-italic tracking-[0.3em] text-zinc-300">Angle</span>
            <span className="text-sm font-black tabular-nums">
              <span ref={angleEl}>0°</span>
              {zoneTarget !== null && <span className="ml-1 text-[11px] text-cyan-300">/ {zoneTarget}°</span>}
            </span>
          </div>
          <div className="relative mt-0.5 h-2 -skew-x-12 overflow-hidden rounded-sm bg-black/55 ring-1 ring-white/10">
            {zoneTarget !== null && (
              <>
                <span aria-hidden className="absolute inset-y-0 bg-cyan-400/35" style={{ left: pct(winLo), width: pct(winHi - winLo) }} />
                <span aria-hidden className="absolute inset-y-0 bg-[#36e7a0]" style={{ left: pct(perfLo), width: pct(perfHi - perfLo) }} />
              </>
            )}
            <span ref={angleMarker} aria-hidden className="absolute inset-0 will-change-transform" style={{ transform: "translate3d(0,0,0)" }}>
              <span className="absolute inset-y-[-2px] left-0 w-1 -translate-x-1/2 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]" />
            </span>
          </div>
        </div>

        <div ref={clipBox} className="w-40 transition-opacity duration-200" style={{ opacity: 0 }}>
          <div className="flex items-baseline justify-between px-1">
            <span className="text-[9px] font-black uppercase not-italic tracking-[0.3em] text-amber-300">Wall</span>
            <span ref={clipEl} className="text-sm font-black tabular-nums text-amber-200">
              –
            </span>
          </div>
          <span aria-hidden className="mt-0.5 block h-1.5 -skew-x-12 overflow-hidden rounded-sm bg-black/55 ring-1 ring-white/10">
            <span ref={clipBar} className="block h-full origin-left bg-gradient-to-r from-amber-500 to-[#36e7a0]" style={{ transform: "scaleX(0)" }} />
          </span>
        </div>
      </div>

      {/* Event feed, right side (above the pedals) */}
      <div className="pointer-events-none absolute right-3 top-[calc(max(0.6rem,env(safe-area-inset-top))+6.5rem)] flex w-52 flex-col items-end gap-1.5 sm:w-60" aria-live="polite">
        {feed.map((f) => (
          <div key={f.id} className="dr-feed relative w-full overflow-hidden rounded-md border border-white/10 bg-black/60" style={{ transform: "skewX(-12deg)" }}>
            <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: f.tone }} />
            <span aria-hidden className="dr-shine absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent" />
            <div className="flex items-center justify-between gap-2 py-1.5 pl-3.5 pr-3" style={{ transform: "skewX(12deg)" }}>
              <div className="min-w-0">
                <p className={`truncate font-black uppercase leading-tight ${f.big ? "text-base" : "text-sm"}`} style={{ color: f.tone }}>
                  {f.title}
                </p>
                {f.sub && <p className="truncate text-[10px] font-bold not-italic text-zinc-300">{f.sub}</p>}
              </div>
              {f.value && <span className={`shrink-0 font-black tabular-nums text-white ${f.big ? "text-xl" : "text-base"}`}>{f.value}</span>}
            </div>
          </div>
        ))}
      </div>

      {/* Speedo, bottom centre on wide screens (between the stick and the pedals) */}
      <div
        className={`pointer-events-none absolute inset-x-0 hidden justify-center sm:flex ${desktop ? "bottom-9" : "bottom-[max(1rem,env(safe-area-inset-bottom))]"}`}
      >
        <div className="text-center">
          <span ref={speedEl} className="block text-5xl font-black leading-none tabular-nums text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
            0
          </span>
          <span className="text-[10px] font-black uppercase not-italic tracking-[0.35em] text-zinc-300">km/h</span>
        </div>
      </div>

      {/* Countdown */}
      {count >= 0 && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          {count === 3 && (
            <div className="dr-slam absolute top-[27%]">
              <Panel className="px-5 py-2 text-center">
                <p className="text-[9px] font-black uppercase not-italic tracking-[0.35em] text-orange-300">🎲 New layout</p>
                <p className="text-lg font-black uppercase text-white">{trackLabel}</p>
              </Panel>
            </div>
          )}
          <span
            key={count}
            className={`dr-count text-8xl font-black uppercase drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] ${count === 0 ? "bg-gradient-to-b from-amber-200 to-orange-500 bg-clip-text pr-3 text-transparent" : "text-white"}`}
          >
            {count === 0 ? "GO!" : count}
          </span>
        </div>
      )}

      {/* The end of the run */}
      {ending && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/25">
          <span
            className={`dr-slam text-6xl font-black uppercase drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] sm:text-7xl ${ending.finished ? "bg-gradient-to-b from-white to-amber-300 bg-clip-text pr-3 text-transparent" : "text-[#ff4d5e]"}`}
          >
            {ending.finished ? "Finish" : "Time up"}
          </span>
          {ending.finished && ending.bonus > 0 && (
            <div className="dr-rise">
              <Panel accent={TONE.perfect} className="px-4 py-1">
                <p className="text-sm font-black uppercase text-white">
                  Time bonus <span className="ml-2 text-[#36e7a0]">+{ending.bonus.toLocaleString()}</span>
                </p>
              </Panel>
            </div>
          )}
        </div>
      )}

      <DriftControls inputRef={input} disabled={isPaused} />

      {desktop && (
        <p className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-black/45 px-2.5 py-1 text-center text-[10px] font-bold not-italic text-zinc-300">
          <Kbd>←</Kbd> <Kbd>→</Kbd> steer · <Kbd>↑</Kbd> gas (<Kbd>Shift</Kbd> less) · <Kbd>↓</Kbd>/<Kbd>Space</Kbd> brake · <Kbd>Esc</Kbd> pause
        </p>
      )}

      {isPaused && (
        <div role="dialog" aria-modal="true" aria-label="Paused" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/75 p-6 not-italic">
          <p className="-skew-x-12 text-4xl font-black uppercase italic tracking-widest text-white">Paused</p>
          <div className="grid w-full max-w-xs gap-2">
            <button type="button" onClick={() => setPausedState(false)} className={stageBtnPrimary} autoFocus>
              Resume
            </button>
            <button type="button" onClick={onQuit} className={stageBtnSecondary}>
              Quit run
            </button>
          </div>
          <p className="text-xs text-zinc-400">Quitting still uses the run&apos;s repair unit.</p>
        </div>
      )}
    </div>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-white/25 bg-white/10 px-1 py-px font-sans text-[10px] not-italic text-white">{children}</kbd>;
}
