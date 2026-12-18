"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { cardKind, type MemberCard } from "@/lib/card-roll";
import { isCarBroken } from "@/lib/mechanical-faults";
import { getNormalizedCardStats } from "@/tcg/progression";
import { buzz } from "@/tcg/ui/feedback";
import { MINIGAMES } from "@/tcg/minigames/config";
import { carWidthBonus, isHit, markerPosition, rushGate } from "@/tcg/minigames/rush";
import {
  finishRushAction,
  loadRushLobbyAction,
  startRushAction,
  type MiniGameSummary,
  type RushResult,
  type RushRun,
} from "@/tcg/minigames/actions";
import type { RushBoardData } from "@/tcg/minigames/rush-board";
import { RushBoard } from "./RushBoard";
import { favouritesFirst, useFavouriteCars } from "@/tcg/favourite-cars";
import { RushCarPicker, type RushCarOption } from "./RushCarPicker";
import { Burst, CountUp, GameStage, XpLine, prefersReducedMotion, stageBtnPrimary, stageBtnSecondary, type StageCue } from "./GameStage";

// The repair screen is only needed when a broken car is tapped, so it is loaded then, not with the game.
const PitGarageRepairModal = dynamic(() => import("@/components/member-cards/PitGarageRepairModal").then((m) => m.PitGarageRepairModal), {
  ssr: false,
});

/** The countdown before the first gate (a beat each for 3, 2, 1, GO), and how long a hit or a miss stays on screen. */
const COUNT_MS = 450;
const HIT_MS = 450;
const MISS_MS = 950;
/** People who ask their device for less motion get a slower marker. The server only checks where it was stopped. */
const REDUCED_MOTION_SLOWDOWN = 0.6;
/** The marker's speed at the first gate, and the fastest. Used for the speed gauge. */
const FIRST_SPEED = 0.7;
const TOP_SPEED = 2.4;

type Phase = "lobby" | "starting" | "ready" | "running" | "flash" | "done";

/** A member's cars with how much each widens the green zone and how worn it is, the widest gate first (broken or not). */
function carOptions(cards: MemberCard[]): RushCarOption[] {
  return cards
    .filter((c) => cardKind(c) === "car" && c.kept !== false && !c.archived)
    .map((card) => ({
      card,
      bonus: carWidthBonus(getNormalizedCardStats(card), card.tier),
      left: typeof card.battlesRemaining === "number" ? card.battlesRemaining : typeof card.maxBattles === "number" ? card.maxBattles : null,
      max: typeof card.maxBattles === "number" ? card.maxBattles : null,
      broken: isCarBroken(card),
    }))
    // Widest gate first, whether or not the car needs a repair, so the order never jumps about.
    .sort((a, b) => b.bonus - a.bonus || a.card.name.localeCompare(b.card.name));
}

const percent = (fraction: number) => `${Math.round(fraction * 1000) / 10}%`;

/** A line for how the run is going, for the HUD. */
function streakLabel(score: number): string | null {
  if (score >= 20) return "🚀 Unstoppable";
  if (score >= 10) return "🔥 On fire";
  if (score >= 5) return "⚡ Warming up";
  return null;
}

/**
 * Pit Lane Rush. A marker sweeps along the pit lane and you tap to stop it inside the green gate. Each gate is narrower and the
 * marker faster, and one miss ends the run. Your car only widens the gate a few percent, so it is won on timing. The server
 * dealt the gates and plays back where you stopped, so a score can't be made up.
 */
export function PitLaneRush({
  userId,
  cards,
  onBack,
  onGameXp,
  onCardsUpdated,
  pCredits,
  onPCreditsChange,
}: {
  /** The member, for their favourite cars (kept on this device). */
  userId?: string;
  cards: MemberCard[];
  /** The member's P-Credits, for the instant repair of a broken car. */
  pCredits?: number;
  onPCreditsChange?: (pCredits: number) => void;
  onBack: () => void;
  onGameXp?: (total: number) => void;
  /** Cards that changed (a car that wore down or was repaired) and cards that were used up (repair consumables). */
  onCardsUpdated?: (updated: MemberCard[], removedIds?: string[]) => void;
}) {
  const [favourites, toggleFavourite] = useFavouriteCars(userId);
  // Favourites first, then the widest gate.
  const options = useMemo(() => favouritesFirst(carOptions(cards), favourites), [cards, favourites]);
  const [pickedId, setPickedId] = useState<string>("");
  const [repairing, setRepairing] = useState<MemberCard | null>(null);
  const [summary, setSummary] = useState<MiniGameSummary | null>(null);
  const [board, setBoard] = useState<RushBoardData | null>(null);
  const [phase, setPhase] = useState<Phase>("lobby");
  const [run, setRun] = useState<RushRun | null>(null);
  const [gate, setGate] = useState(0);
  const [score, setScore] = useState(0);
  const [count, setCount] = useState(3);
  const [flash, setFlash] = useState<{ kind: "hit" | "miss"; n: number; at: number } | null>(null);
  const [result, setResult] = useState<RushResult | null>(null);
  // The end screen shows at once with the score the game already knows; the server's answer (XP, rank, the board) fills in after.
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cue, setCue] = useState<StageCue | null>(null);
  const [slow] = useState(() => (prefersReducedMotion() ? REDUCED_MOTION_SLOWDOWN : 1));

  const markerRef = useRef<HTMLDivElement>(null);
  const gateStart = useRef(0);
  const stops = useRef<number[]>([]);
  const locked = useRef(false);
  const cueCount = useRef(0);
  // The car's worn card is given to the rest of the app after the run, not at the start: updating the whole game's state just
  // before a countdown would make it stutter.
  const pendingCar = useRef<MemberCard | null>(null);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  // The car that will race: the one tapped if it is still ready, else the best ready car. A car that just broke drops out by itself.
  const selectedOption = options.find((o) => o.card.id === pickedId && !o.broken) ?? options.find((o) => !o.broken) ?? null;
  const carId = selectedOption?.card.id ?? "";
  const needsRepair = options.length > 0 && !selectedOption;

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const flushCar = () => {
    const car = pendingCar.current;
    pendingCar.current = null;
    if (car) onCardsUpdated?.([car]);
  };

  useEffect(() => {
    let cancelled = false;
    // The member's numbers and the leaderboard, in one request.
    loadRushLobbyAction()
      .then((res) => {
        if (cancelled || !res.success) return;
        setSummary(res.data.summary);
        setBoard(res.data.board);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      clearTimers();
      // Leaving in the middle of a run: the car still wore, so the rest of the app is told now.
      flushCar();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The marker moves with a transform (done on the graphics chip, no layout), never with left/top.
  const place = (position: number) => {
    if (markerRef.current) markerRef.current.style.transform = `translate3d(${position * 100}%,0,0)`;
  };

  // The marker: while a gate is live it follows the clock, and it starts over at each new gate.
  useEffect(() => {
    if (phase !== "running" || !run) return;
    const g = rushGate(run.seed, gate, run.widthBonus);
    gateStart.current = performance.now();
    locked.current = false;
    let raf = 0;
    const loop = () => {
      place(markerPosition(((performance.now() - gateStart.current) / 1000) * slow, g.speed));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase, run, gate, slow]);

  const finish = async (current: RushRun) => {
    // Show the end screen straight away. The run is saved and checked on the server in the background.
    setSaving(true);
    setResult(null);
    setPhase("done");
    later(flushCar, 400);
    try {
      const res = await finishRushAction({ runId: current.runId, stops: stops.current });
      if (!res.success) {
        setError(res.error);
        return;
      }
      setResult(res.data);
      if (res.data.summary) setSummary(res.data.summary);
      if (res.data.board) setBoard(res.data.board);
      if (res.data.gameXp !== null) onGameXp?.(res.data.gameXp);
      if (res.data.newBest) setCue({ kind: "good", n: ++cueCount.current });
    } catch {
      setError("Could not save that run. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const start = async () => {
    clearTimers();
    setError(null);
    setResult(null);
    setSaving(false);
    setPhase("starting");
    try {
      const res = await startRushAction({ carId: carId || null });
      if (!res.success) {
        setError(res.error);
        setPhase("lobby");
        return;
      }
      stops.current = [];
      locked.current = true;
      // The car has used its repair unit. The rest of the app is told once the run is over.
      pendingCar.current = res.data.car;
      setRun(res.data);
      setGate(0);
      setScore(0);
      setFlash(null);
      setCount(3);
      place(0);
      setPhase("ready");
      later(() => setCount(2), COUNT_MS);
      later(() => setCount(1), COUNT_MS * 2);
      later(() => setCount(0), COUNT_MS * 3);
      later(() => setPhase("running"), COUNT_MS * 4);
    } catch {
      setError("Could not start. Please try again.");
      setPhase("lobby");
    }
  };

  const stop = () => {
    if (phase !== "running" || !run || locked.current) return;
    locked.current = true;
    const g = rushGate(run.seed, gate, run.widthBonus);
    const position = markerPosition(((performance.now() - gateStart.current) / 1000) * slow, g.speed);
    stops.current.push(position);
    place(position);

    const hit = isHit(g, position);
    setFlash({ kind: hit ? "hit" : "miss", n: gate + 1, at: hit ? g.center : position });
    setPhase("flash");
    if (hit) {
      buzz(14);
      setScore(score + 1);
      if (gate + 1 >= MINIGAMES.rush.maxGates) {
        later(() => void finish(run), HIT_MS);
      } else {
        later(() => {
          setFlash(null);
          setGate(gate + 1);
          setPhase("running");
        }, HIT_MS);
      }
    } else {
      buzz(40);
      setCue({ kind: "bad", n: ++cueCount.current });
      later(() => void finish(run), MISS_MS);
    }
  };

  const live = phase === "ready" || phase === "running" || phase === "flash";
  const g = run ? rushGate(run.seed, gate, run.widthBonus) : null;
  const speedFraction = g ? Math.min(1, Math.max(0, (g.speed - FIRST_SPEED) / (TOP_SPEED - FIRST_SPEED))) : 0;
  const label = streakLabel(score);
  // The end screen: the score the game already knows, and what the car has left (the card the server returned already has this
  // run's wear, while the rest of the app is told a moment later).
  const shownScore = result?.score ?? score;
  const nextCar = selectedOption ? (run?.car && run.car.id === selectedOption.card.id ? run.car : selectedOption.card) : null;
  const nextLeft = nextCar ? (typeof nextCar.battlesRemaining === "number" ? nextCar.battlesRemaining : (nextCar.maxBattles ?? null)) : null;
  const nextIsLastRun = nextCar !== null && nextLeft !== null && nextLeft <= MINIGAMES.rush.wearPerRun && !isCarBroken(nextCar);

  // Streaking road lines behind the game, faster as the marker is.
  const backdrop = (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 top-1/4 overflow-hidden opacity-80">
      <div
        className="mg-lines absolute inset-y-0 left-0 will-change-transform"
        style={{ width: "calc(100% + 130px)", "--mg-lines-speed": `${(live && g ? 1.7 / (g.speed / FIRST_SPEED) : 1.7).toFixed(2)}s` } as CSSProperties}
      />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-rose-600/20 to-transparent" />
    </div>
  );

  return (
    <GameStage
      icon="🏎️"
      title="Pit Lane Rush"
      tagline="One tap. One gate."
      accent="rose"
      runsLeft={summary ? summary.rushRunsLeft : null}
      maxRuns={MINIGAMES.dailyRewardedRuns}
      onClose={onBack}
      cue={cue}
      backdrop={backdrop}
    >
      {(phase === "lobby" || phase === "starting") && (
        <div className="flex min-h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-5 py-4 text-center">
          <div className="mg-slide-in">
            <p className="mg-bounce text-6xl" aria-hidden>
              🏎️
            </p>
            <h3 className="mt-2 bg-gradient-to-b from-white to-rose-300 bg-clip-text text-4xl font-black uppercase tracking-tight text-transparent sm:text-5xl">
              Pit Lane Rush
            </h3>
            <p className="mt-1 text-sm text-rose-100/80">Stop the marker in the green gate. How far can you go?</p>
          </div>

          <ul className="grid w-full gap-2 text-left">
            {[
              ["👆", "Tap STOP in the green gate", "Every gate is narrower and faster. One miss ends the run."],
              [
                "🏁",
                `Your car widens the gate: up to ${percent(MINIGAMES.rush.maxCarBonus)}, a Mythic ${percent(MINIGAMES.rush.mythicCarBonus)}`,
                "A small help. The rest is timing.",
              ],
              [
                "🔧",
                `Every run uses ${MINIGAMES.rush.wearPerRun} repair unit of your car`,
                "At 0 it breaks down. A repair consumable, or an instant repair with P-Credits, gets it racing again.",
              ],
            ].map(([icon, head, sub], i) => (
              <li
                key={head}
                style={{ "--i": i + 2 } as CSSProperties}
                className="mg-deal flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 backdrop-blur-sm"
              >
                <span aria-hidden className="text-2xl">
                  {icon}
                </span>
                <span>
                  <span className="block text-sm font-black uppercase tracking-wide text-white">{head}</span>
                  <span className="block text-xs text-zinc-400">{sub}</span>
                </span>
              </li>
            ))}
          </ul>

          {options.length > 0 ? (
            <RushCarPicker
              options={options}
              selectedId={carId}
              onSelect={setPickedId}
              onRepair={setRepairing}
              wearPerRun={MINIGAMES.rush.wearPerRun}
              favourites={favourites}
              onToggleFavourite={toggleFavourite}
            />
          ) : (
            <p className="text-xs text-zinc-400">No car cards yet. You can still play with the standard gate.</p>
          )}

          <p className="text-[11px] text-zinc-400">
            {MINIGAMES.rush.xpPerGate} XP a gate, up to {MINIGAMES.rush.maxXp} XP a run.
            {summary && summary.rush.runs > 0 && <> Your best is {summary.rush.best} gates.</>}
          </p>

          {error && (
            <p role="alert" className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}
          {needsRepair && (
            <p role="status" className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              🔧 All your cars have broken down. Tap a car above to repair it with a repair consumable or P-Credits, then you can race again.
            </p>
          )}
          <button
            type="button"
            onClick={start}
            disabled={phase === "starting" || needsRepair}
            className={`${stageBtnPrimary} ${phase === "starting" || needsRepair ? "" : "mg-cta-pulse"}`}
          >
            {phase === "starting" ? "Warming up…" : needsRepair ? "Repair a car to race" : "Start run"}
          </button>

          <RushBoard board={board} loading />
        </div>
      )}

      {live && g && (
        <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-4 py-2">
          {/* The dashboard */}
          <div className="flex items-end justify-between gap-3 px-1">
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.25em] text-rose-300">Gate {gate + 1}</p>
              <p className="flex items-baseline gap-2 text-6xl font-black leading-none text-white drop-shadow-[0_0_14px_rgba(255,255,255,0.35)]" aria-live="polite">
                <span key={score} className={score > 0 ? "mg-count-pop inline-block" : "inline-block"}>
                  {score}
                </span>
                <span className="text-xs font-bold uppercase tracking-widest text-zinc-400">cleared</span>
              </p>
            </div>
            <div className="w-28 text-right">
              {label && (
                <p key={label} className="mg-slide-in mb-1 text-xs font-black uppercase tracking-wider text-amber-300">
                  {label}
                </p>
              )}
              <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Speed</p>
              <div
                role="img"
                aria-label={`Speed ${Math.round(speedFraction * 100)} percent`}
                className="mt-1 h-2 overflow-hidden rounded-full bg-white/10"
              >
                <div
                  className="h-full origin-left rounded-full bg-gradient-to-r from-amber-400 to-rose-500 transition-transform duration-300"
                  style={{ transform: `scaleX(${Math.max(0.06, speedFraction)})` }}
                />
              </div>
              {summary && summary.rush.best > 0 && <p className="mt-1 text-[10px] text-zinc-500">Best {summary.rush.best}</p>}
              {run?.car && (
                <p className="mt-0.5 text-[10px] text-zinc-500">
                  🔧 {run.car.battlesRemaining ?? 0} left on {run.car.name}
                </p>
              )}
            </div>
          </div>

          {/* The pit lane */}
          <div
            role="img"
            aria-label={phase === "ready" ? "Get ready" : "Pit lane. Tap stop when the marker is inside the green gate."}
            onPointerDown={(e) => {
              e.preventDefault();
              stop();
            }}
            className={`relative h-32 touch-manipulation select-none overflow-hidden rounded-2xl border-2 bg-black/70 shadow-[0_0_40px_rgba(0,0,0,0.6)] ${
              flash?.kind === "hit" ? "border-emerald-400" : flash?.kind === "miss" ? "border-rose-500" : "border-white/25"
            }`}
          >
            {/* Start and finish strips, and the line down the middle */}
            <div aria-hidden className="absolute inset-y-0 left-0 w-3 opacity-60 [background:repeating-conic-gradient(#fff_0_25%,#000_0_50%)_0_0/12px_12px]" />
            <div aria-hidden className="absolute inset-y-0 right-0 w-3 opacity-60 [background:repeating-conic-gradient(#fff_0_25%,#000_0_50%)_0_0/12px_12px]" />
            <div aria-hidden className="absolute inset-x-3 top-1/2 border-t-2 border-dashed border-white/15" />

            {/* The green gate */}
            <div
              aria-hidden
              className="absolute inset-y-0 border-x-2 border-emerald-300 bg-emerald-500/35 shadow-[inset_0_0_20px_rgba(52,211,153,0.5),0_0_20px_rgba(52,211,153,0.45)]"
              style={{ left: `${(g.center - g.half) * 100}%`, width: `${g.half * 200}%` }}
            >
              <span className="mg-gate-pulse absolute inset-0 bg-emerald-300/30" />
            </div>

            {/* The marker */}
            <div ref={markerRef} aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-full will-change-transform" style={{ transform: "translate3d(0,0,0)" }}>
              <span className="absolute inset-y-0 left-0 w-2 -translate-x-1/2 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-200 shadow-[0_0_18px_4px_rgba(251,191,36,0.85)]" />
            </div>

            {/* A hit: a ring and a +1 where the gate is. A miss: a crash where it was stopped. */}
            {flash?.kind === "hit" && (
              <>
                <span
                  key={`ring-${flash.n}`}
                  aria-hidden
                  className="mg-ring absolute top-1/2 h-24 w-24 rounded-full border-4 border-emerald-300"
                  style={{ left: `${flash.at * 100}%` }}
                />
                <span
                  key={`plus-${flash.n}`}
                  aria-hidden
                  className="mg-float-up absolute top-3 text-xl font-black text-emerald-300"
                  style={{ left: `${flash.at * 100}%` }}
                >
                  +1
                </span>
              </>
            )}
            {flash?.kind === "miss" && (
              <span
                key="crash"
                aria-hidden
                className="mg-slam absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-5xl"
                style={{ left: `${Math.min(88, Math.max(12, flash.at * 100))}%` }}
              >
                💥
              </span>
            )}

            {phase === "ready" && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/55">
                <span
                  key={count}
                  className={`mg-countdown text-6xl font-black uppercase ${count === 0 ? "text-emerald-300" : "text-white"}`}
                >
                  {count === 0 ? "GO!" : count}
                </span>
              </div>
            )}
          </div>

          <p
            className={`min-h-6 text-center text-sm font-black uppercase tracking-[0.25em] ${flash?.kind === "miss" ? "text-rose-300" : flash?.kind === "hit" ? "text-emerald-300" : "text-transparent"}`}
            aria-live="assertive"
          >
            {flash?.kind === "miss" ? "Missed the gate" : flash?.kind === "hit" ? "Clean!" : "."}
          </p>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              stop();
            }}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                stop();
              }
            }}
            disabled={phase === "ready"}
            aria-label="Stop the marker"
            className="gx-tap mt-auto flex min-h-36 w-full select-none items-center justify-center rounded-3xl border-2 border-amber-300 bg-gradient-to-b from-amber-400 to-amber-600 text-4xl font-black uppercase tracking-[0.25em] text-black shadow-[0_0_36px_rgba(245,158,11,0.45)] focus:outline-none focus-visible:ring-4 focus-visible:ring-white/70 disabled:opacity-50 [touch-action:manipulation]"
          >
            Stop
          </button>
        </div>
      )}

      {phase === "done" && (
        <div className="flex min-h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-5 py-4 text-center">
          <div className="relative">
            {result?.newBest && <Burst count={34} spread={170} />}
            <p className="mg-bounce text-6xl" aria-hidden>
              {result?.newBest ? "🏆" : shownScore >= 10 ? "🔥" : "🏁"}
            </p>
            <h3 className="mg-slam mt-2 text-3xl font-black uppercase tracking-tight text-white">{result?.newBest ? "New best!" : "Run over"}</h3>
            <p className="mt-2 text-7xl font-black leading-none text-white drop-shadow-[0_0_18px_rgba(244,63,94,0.6)]">
              <CountUp value={shownScore} active ms={700} />
            </p>
            <p className="mt-1 text-xs font-bold uppercase tracking-[0.3em] text-zinc-400">gates cleared</p>
            {result && <p className="mt-2 text-xs text-zinc-400">Your best: {result.best}</p>}
          </div>

          {saving ? (
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-zinc-500" role="status">
              Saving your run…
            </p>
          ) : result ? (
            <XpLine xp={result.xp} rewarded={result.rewarded} />
          ) : error ? (
            <p role="alert" className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          ) : null}

          {run?.breakdown && (
            <p role="status" className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {run.breakdown.faultIcon} <strong>{run.breakdown.carName}</strong> broke down: {run.breakdown.faultName}. Use a repair
              consumable, or an instant repair, to get it racing again.
            </p>
          )}
          {nextIsLastRun && nextCar && (
            <p role="status" className="w-full rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              🔧 <strong>{nextCar.name}</strong> is on its last run. Its next one breaks it, so pick a car before you race again.
            </p>
          )}
          {result?.board?.me.todayRank && (
            <p className="text-xs font-bold text-zinc-300">
              {result.board.me.todayRank === 1 ? "🥇 You hold today's top score" : `You're #${result.board.me.todayRank} today`}
            </p>
          )}

          <div className="grid w-full gap-2">
            {options.length === 0 ? (
              <button type="button" onClick={start} className={stageBtnPrimary}>
                Go again
              </button>
            ) : selectedOption && !nextIsLastRun ? (
              <>
                <button type="button" onClick={start} className={stageBtnPrimary}>
                  Go again (−{MINIGAMES.rush.wearPerRun} 🔧)
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setPhase("lobby")} className={stageBtnSecondary}>
                    Change car
                  </button>
                  <button type="button" onClick={onBack} className={stageBtnSecondary}>
                    Leave
                  </button>
                </div>
              </>
            ) : (
              // A car on its last run, or every car broken: choose a car (or repair one) before anything starts.
              <>
                <button type="button" onClick={() => setPhase("lobby")} className={stageBtnPrimary}>
                  {selectedOption ? "Change car" : "Repair a car"}
                </button>
                <button type="button" onClick={onBack} className={stageBtnSecondary}>
                  Leave
                </button>
              </>
            )}
          </div>

          <RushBoard board={board} />
        </div>
      )}

      {/* Repairing a broken car, with the same screen as the collection. It sits over the game. */}
      {repairing &&
        typeof document !== "undefined" &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label="Repair a car" className="fixed inset-0 z-[110] flex flex-col bg-zinc-950 text-white">
            <PitGarageRepairModal
              car={cards.find((c) => c.id === repairing.id) ?? repairing}
              allCards={cards}
              onBack={() => setRepairing(null)}
              onClose={() => setRepairing(null)}
              pCredits={pCredits}
              onPCreditsChange={onPCreditsChange}
              onRepairSuccess={(updatedCar, usedKitId) => {
                onCardsUpdated?.([updatedCar], usedKitId ? [usedKitId] : []);
                if (!isCarBroken(updatedCar)) setPickedId(updatedCar.id);
                setRepairing(null);
              }}
            />
          </div>,
          document.body
        )}
    </GameStage>
  );
}
