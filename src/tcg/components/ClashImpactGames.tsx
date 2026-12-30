"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { DebuffCardDefinition } from "@/lib/crew-cards";
import { buzz } from "../ui/feedback";
import {
  ATTACK_GAMES,
  DEFEND_GAMES,
  DEFENCE_MAX_BLOCK,
  DODGE_COUNT,
  IMPACT_GAME_INFO,
  SLIDE_PROMPTS,
  TARGET_RUSH_COUNT,
  attackBonus,
  baseCutFor,
  bonusMaxFor,
  debuffStatsFor,
  dodgeFallSeconds,
  hitShare,
  pitBoardAccuracy,
  pitBoardLength,
  pitBoardShowMs,
  slideScore,
  slideWindowMs,
  targetWindowMs,
  type AttackGame,
  type DefendGame,
} from "../debuff-impact";
import { ClashImpactPanel } from "./ClashImpactPanel";
import { ClashBracePanel } from "./ClashBracePanel";
import { GameDrawRoulette } from "./ClashFinaleRoulette";

/** A random roll for the games' events. Only ever called from timers and handlers, never while rendering. */
const roll = () => Math.random();
/** How long a result stays on screen before it is handed back. */
const RESULT_MS = 900;
/** With reduced motion on, every timed window is this much longer. */
const REDUCED_SLOWDOWN = 1.6;

type GameProps = {
  cornerNumber: number;
  /** The debuff the game is about: the one you played (attack) or the one coming at you (defend). */
  debuff: DebuffCardDefinition;
  /** Whose car it lands on, for the heading. */
  subject: string;
  /** Called once with the player's accuracy, 0 to 1. */
  onSubmit: (accuracy: number) => void;
  /** Settle with an average result instead of playing. */
  onSkip: () => void;
};

const ATTACK_OPTIONS = ATTACK_GAMES.map((id) => ({ id, ...IMPACT_GAME_INFO[id] }));
const DEFEND_OPTIONS = DEFEND_GAMES.map((id) => ({ id, ...IMPACT_GAME_INFO[id] }));
/** `skipDraw` leaves out the draw animation (the Quick pace). */
type DrawProps = { skipDraw?: boolean };

/** The attack game drawn for this corner, after the draw animation lands on it. Every one ends in an accuracy from 0 to 1. */
export function ClashAttackGame({ game, skipDraw, ...props }: GameProps & DrawProps & { game: AttackGame }) {
  const [drawing, setDrawing] = useState(!skipDraw);
  if (drawing)
    return (
      <GameDrawRoulette
        options={ATTACK_OPTIONS}
        drawn={game}
        tone="rose"
        heading={`Corner ${props.cornerNumber} · Drawing your attack`}
        onDone={() => setDrawing(false)}
      />
    );
  if (game === "target_rush") return <TargetRush {...props} />;
  if (game === "pit_board") return <PitBoard {...props} />;
  return <ClashImpactPanel {...props} />;
}
/** The defend game drawn for this corner, after the draw animation lands on it. */
export function ClashDefendGame({ game, skipDraw, ...props }: GameProps & DrawProps & { game: DefendGame }) {
  const [drawing, setDrawing] = useState(!skipDraw);
  if (drawing)
    return (
      <GameDrawRoulette
        options={DEFEND_OPTIONS}
        drawn={game}
        heading={`Corner ${props.cornerNumber} · Drawing your defence`}
        onDone={() => setDrawing(false)}
      />
    );
  if (game === "dodge") return <DebrisDodge {...props} />;
  if (game === "catch_slide") return <CatchTheSlide {...props} />;
  return <ClashBracePanel {...props} />;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}
/** Timers that are all cleared when the game closes (for example when the player skips). */
function useTimers() {
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  return (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
}

const attackButton =
  "flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-6 py-3 text-xs font-black uppercase tracking-wider text-white shadow-[0_0_30px_rgba(245,158,11,0.6)] transition-all hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98] [touch-action:manipulation] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none sm:text-sm";
const defendButton =
  "flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-sky-500 to-indigo-500 px-6 py-3 text-xs font-black uppercase tracking-wider text-white shadow-[0_0_30px_rgba(34,211,238,0.5)] transition-all hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98] [touch-action:manipulation] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none sm:text-sm";
const padButton =
  "flex min-h-16 flex-1 cursor-pointer select-none items-center justify-center rounded-2xl border-2 text-2xl font-black [touch-action:manipulation] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white";

/** The dialog every new game sits in: heading, what is at stake, the play area, a pinned action and Skip. */
function Shell({
  kind,
  game,
  cornerNumber,
  debuff,
  subject,
  how,
  verdict,
  action,
  onSkip,
  children,
}: {
  kind: "attack" | "defend";
  game: AttackGame | DefendGame;
  cornerNumber: number;
  debuff: DebuffCardDefinition;
  subject: string;
  how: string;
  verdict: string;
  action: ReactNode;
  onSkip: () => void;
  children: ReactNode;
}) {
  const [footerEl, setFooterEl] = useState<HTMLDivElement | null>(null);
  const info = IMPACT_GAME_INFO[game];
  const { primary, secondary } = debuff.clash ?? debuffStatsFor(debuff);
  const baseCut = debuff.clash?.baseCut ?? baseCutFor(debuff.tier);
  const bonusMax = debuff.clash?.bonusMax ?? bonusMaxFor(debuff.tier);
  const attack = kind === "attack";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 backdrop-blur-md animate-in fade-in duration-200 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="impact-game-title"
        className={`relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border-2 border-b-0 bg-zinc-950 text-center sm:max-h-[90dvh] sm:rounded-3xl sm:border-b-2 ${
          attack ? "border-rose-500/70 shadow-[0_0_60px_rgba(244,63,94,0.35)]" : "border-cyan-400/70 shadow-[0_0_60px_rgba(34,211,238,0.35)]"
        }`}
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 sm:px-6">
          <div className="gx-safe-t sm:pt-6">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${
                attack ? "border-rose-500/60 bg-rose-500/15 text-rose-300" : "border-cyan-400/60 bg-cyan-500/15 text-cyan-200"
              }`}
            >
              <span className="text-xs" aria-hidden>
                {info.icon}
              </span>
              <span className="text-[11px] font-black uppercase tracking-wider">
                Corner {cornerNumber} · {attack ? "Attack" : "Defend"} · {info.title}
              </span>
            </div>
            <h3 id="impact-game-title" className="mt-2 text-lg font-black uppercase tracking-tight text-white sm:text-xl">
              {attack ? `Land the hit on ${subject}` : `Protect ${subject}`}
            </h3>
            <p className="mt-1 text-sm text-zinc-300">{how}</p>
            <p className="mt-2 text-xs font-black text-amber-300">
              {debuff.icon} {debuff.name} · <span className="uppercase">{debuff.tier}</span>
            </p>
            <p className="mt-0.5 text-[11px] font-bold text-zinc-400">
              {attack ? (
                <>
                  Always <span className="text-rose-300">-{baseCut} {primary.toUpperCase()}</span>. Your hit can add up to{" "}
                  <span className="text-rose-300">-{bonusMax} {secondary.toUpperCase()}</span> on top.
                </>
              ) : (
                <>A perfect defence blocks {Math.round(DEFENCE_MAX_BLOCK * 100)}% of this debuff.</>
              )}
            </p>
          </div>
          <div className="mt-4">{children}</div>
          <p className="mt-2 min-h-5 text-sm font-black text-amber-300" aria-live="assertive">
            {verdict}
          </p>
        </div>
        <div className="gx-safe-b shrink-0 border-t border-zinc-800 bg-zinc-950 px-4 pt-3 sm:px-6 sm:pb-5">
          <div ref={setFooterEl} />
          {footerEl && createPortal(action, footerEl)}
          <button
            type="button"
            onClick={onSkip}
            className="gx-tap mt-1 flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl px-3 text-xs font-bold text-zinc-400 [touch-action:manipulation] hover:text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            Skip (average result)
          </button>
        </div>
      </div>
    </div>
  );
}

const attackVerdict = (debuff: DebuffCardDefinition, accuracy: number) => {
  const secondary = (debuff.clash ?? debuffStatsFor(debuff)).secondary;
  return `${Math.round(accuracy * 100)}% · +${attackBonus(debuff.tier, accuracy)} ${secondary.toUpperCase()}`;
};
const defendVerdict = (accuracy: number) => `${Math.round(accuracy * 100)}% · blocks ${Math.round(accuracy * DEFENCE_MAX_BLOCK * 100)}%`;

// ── Attack: Target Rush ─────────────────────────────────────────────────────
// Targets pop up one at a time on a 3 × 3 grid. Tap each before it vanishes. A wrong tap loses that target.
function TargetRush({ cornerNumber, debuff, subject, onSubmit, onSkip }: GameProps) {
  const reduced = useReducedMotion();
  const later = useTimers();
  const [state, setState] = useState<"ready" | "running" | "done">("ready");
  const [lit, setLit] = useState<number | null>(null);
  const [hits, setHits] = useState(0);
  const [shown, setShown] = useState(0);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const roundRef = useRef(0);
  const hitsRef = useRef(0);
  const answeredRef = useRef(true);
  const windowMs = targetWindowMs(debuff.tier) * (reduced ? REDUCED_SLOWDOWN : 1);
  const finish = () => {
    const acc = hitShare(hitsRef.current, TARGET_RUSH_COUNT);
    setLit(null);
    setAccuracy(acc);
    setState("done");
    later(() => onSubmit(acc), RESULT_MS);
  };
  const next = () => {
    if (roundRef.current >= TARGET_RUSH_COUNT) return finish();
    const round = ++roundRef.current;
    answeredRef.current = false;
    setShown(round);
    setLit(Math.floor(roll() * 9));
    later(() => {
      if (roundRef.current !== round || answeredRef.current) return;
      answeredRef.current = true;
      setLit(null);
      later(next, 250);
    }, windowMs);
  };
  const tapCell = (cell: number) => {
    if (state !== "running" || answeredRef.current) return;
    answeredRef.current = true;
    if (cell === lit) {
      hitsRef.current += 1;
      setHits(hitsRef.current);
      buzz(15);
    }
    setLit(null);
    later(next, 250);
  };
  // Number keys 1 to 9 match the grid like a phone keypad.
  useEffect(() => {
    if (state !== "running") return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= 9) tapCell(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <Shell
      kind="attack"
      game="target_rush"
      cornerNumber={cornerNumber}
      debuff={debuff}
      subject={subject}
      how={`Tap each target before it vanishes. ${TARGET_RUSH_COUNT} targets, and a wrong tap loses that one.`}
      verdict={accuracy === null ? (state === "running" ? `${hits} hit · target ${shown} of ${TARGET_RUSH_COUNT}` : "") : attackVerdict(debuff, accuracy)}
      onSkip={onSkip}
      action={
        state === "ready" ? (
          <button
            type="button"
            className={attackButton}
            autoFocus
            onClick={() => {
              setState("running");
              later(next, 400);
            }}
          >
            Start <span aria-hidden>→</span>
          </button>
        ) : (
          <button type="button" disabled className={attackButton}>
            {state === "done" ? "Locked in" : "Tap the targets!"}
          </button>
        )
      }
    >
      <div className="mx-auto grid w-64 max-w-full grid-cols-3 gap-2">
        {Array.from({ length: 9 }, (_, cell) => (
          <button
            key={cell}
            type="button"
            aria-label={lit === cell ? "Target" : `Empty cell ${cell + 1}`}
            disabled={state !== "running"}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              tapCell(cell);
            }}
            className={`aspect-square rounded-2xl border-2 text-3xl transition-colors [touch-action:manipulation] ${
              lit === cell ? "border-rose-400 bg-rose-500/40 shadow-[0_0_20px_rgba(244,63,94,0.7)]" : "border-zinc-800 bg-zinc-900/60"
            }`}
          >
            {lit === cell ? "🎯" : ""}
          </button>
        ))}
      </div>
    </Shell>
  );
}

// ── Attack: Pit Board ───────────────────────────────────────────────────────
// The crew flash a sequence of calls on the pit board. Repeat it from memory once it is gone.
const CALLS = ["←", "↑", "→", "↓"] as const;
const CALL_KEYS: Record<string, string> = { ArrowLeft: "←", ArrowUp: "↑", ArrowRight: "→", ArrowDown: "↓" };
function PitBoard({ cornerNumber, debuff, subject, onSubmit, onSkip }: GameProps) {
  const reduced = useReducedMotion();
  const later = useTimers();
  const length = pitBoardLength(debuff.tier);
  const [sequence] = useState(() => Array.from({ length }, () => CALLS[Math.floor(Math.random() * CALLS.length)]));
  const [state, setState] = useState<"ready" | "showing" | "input" | "done">("ready");
  const [entered, setEntered] = useState<string[]>([]);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const press = (call: string) => {
    if (state !== "input") return;
    buzz(10);
    const next = [...entered, call];
    setEntered(next);
    if (next.length >= length) {
      const acc = pitBoardAccuracy(sequence, next);
      setAccuracy(acc);
      setState("done");
      later(() => onSubmit(acc), RESULT_MS);
    }
  };
  useEffect(() => {
    if (state !== "input") return;
    const onKey = (e: KeyboardEvent) => {
      const call = CALL_KEYS[e.key];
      if (call) {
        e.preventDefault();
        press(call);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <Shell
      kind="attack"
      game="pit_board"
      cornerNumber={cornerNumber}
      debuff={debuff}
      subject={subject}
      how={`The pit board flashes ${length} calls. Once it goes blank, tap them back in the same order.`}
      verdict={accuracy === null ? "" : attackVerdict(debuff, accuracy)}
      onSkip={onSkip}
      action={
        state === "ready" ? (
          <button
            type="button"
            className={attackButton}
            autoFocus
            onClick={() => {
              setState("showing");
              later(() => setState("input"), pitBoardShowMs(debuff.tier) * (reduced ? REDUCED_SLOWDOWN : 1));
            }}
          >
            Show the board <span aria-hidden>→</span>
          </button>
        ) : state === "input" ? (
          <div className="grid grid-cols-4 gap-2">
            {CALLS.map((call) => (
              <button key={call} type="button" onClick={() => press(call)} className={`${padButton} border-amber-400/60 bg-amber-500/15 text-amber-100`}>
                {call}
              </button>
            ))}
          </div>
        ) : (
          <button type="button" disabled className={attackButton}>
            {state === "done" ? "Locked in" : "Memorise it…"}
          </button>
        )
      }
    >
      <div className="mx-auto flex min-h-20 max-w-xs items-center justify-center gap-2 rounded-2xl border-2 border-zinc-700 bg-zinc-900 px-3 py-4 text-3xl font-black text-white">
        {state === "showing"
          ? sequence.map((c, i) => <span key={i}>{c}</span>)
          : state === "ready"
            ? <span className="text-base text-zinc-500">Board ready</span>
            : Array.from({ length }, (_, i) => (
                <span
                  key={i}
                  className={
                    state === "done" ? (entered[i] === sequence[i] ? "text-emerald-300" : "text-rose-400") : entered[i] ? "text-amber-200" : "text-zinc-600"
                  }
                >
                  {state === "done" ? sequence[i] : (entered[i] ?? "•")}
                </span>
              ))}
      </div>
    </Shell>
  );
}

// ── Defend: Debris Dodge ────────────────────────────────────────────────────
// Debris from the hazard falls into one of three lanes. Be in a different lane when it lands.
function DebrisDodge({ cornerNumber, debuff, subject, onSubmit, onSkip }: GameProps) {
  const reduced = useReducedMotion();
  const later = useTimers();
  const fallMs = dodgeFallSeconds(debuff.tier) * 1000 * (reduced ? REDUCED_SLOWDOWN : 1);
  const [state, setState] = useState<"ready" | "running" | "done">("ready");
  const [lane, setLane] = useState(1);
  const [piece, setPiece] = useState<{ lane: number; id: number } | null>(null);
  const [dodged, setDodged] = useState(0);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const laneRef = useRef(1);
  const dodgedRef = useRef(0);
  const move = (to: number) => {
    if (state !== "running") return;
    const l = Math.max(0, Math.min(2, to));
    laneRef.current = l;
    setLane(l);
  };
  const drop = (n: number) => {
    if (n >= DODGE_COUNT) {
      const acc = hitShare(dodgedRef.current, DODGE_COUNT);
      setPiece(null);
      setAccuracy(acc);
      setState("done");
      later(() => onSubmit(acc), RESULT_MS);
      return;
    }
    // Usually it falls where your car is, so standing still rarely works.
    const target = roll() < 0.6 ? laneRef.current : Math.floor(roll() * 3);
    setPiece({ lane: target, id: n });
    later(() => {
      if (laneRef.current !== target) {
        dodgedRef.current += 1;
        setDodged(dodgedRef.current);
      } else buzz(40);
      setPiece(null);
      later(() => drop(n + 1), 220);
    }, fallMs);
  };
  useEffect(() => {
    if (state !== "running") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") move(laneRef.current - 1);
      if (e.key === "ArrowRight") move(laneRef.current + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <Shell
      kind="defend"
      game="dodge"
      cornerNumber={cornerNumber}
      debuff={debuff}
      subject={subject}
      how={`Debris is falling. Switch lanes so your car isn't under it when it lands. ${DODGE_COUNT} pieces.`}
      verdict={accuracy === null ? (state === "running" ? `${dodged} dodged` : "") : defendVerdict(accuracy)}
      onSkip={onSkip}
      action={
        state === "ready" ? (
          <button
            type="button"
            className={defendButton}
            autoFocus
            onClick={() => {
              setState("running");
              later(() => drop(0), 400);
            }}
          >
            Start <span aria-hidden>→</span>
          </button>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {["Left", "Middle", "Right"].map((name, i) => (
              <button
                key={name}
                type="button"
                disabled={state !== "running"}
                aria-pressed={lane === i}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  move(i);
                }}
                className={`${padButton} text-sm ${lane === i ? "border-cyan-300 bg-cyan-500/30 text-white" : "border-cyan-400/40 bg-cyan-500/10 text-cyan-100"}`}
              >
                {name}
              </button>
            ))}
          </div>
        )
      }
    >
      <div className="relative mx-auto grid h-48 w-64 max-w-full grid-cols-3 overflow-hidden rounded-2xl border-2 border-zinc-700 bg-zinc-900" aria-hidden>
        {[0, 1, 2].map((l) => (
          <div key={l} className="relative border-x border-dashed border-zinc-800">
            {piece?.lane === l && (
              <span
                key={piece.id}
                className="absolute left-1/2 top-0 -translate-x-1/2 text-3xl"
                style={{ animation: `impact-fall ${fallMs}ms linear forwards` }}
              >
                🪨
              </span>
            )}
            {lane === l && <span className="absolute bottom-2 left-1/2 -translate-x-1/2 text-3xl">🏎️</span>}
          </div>
        ))}
      </div>
      <style>{`@keyframes impact-fall { from { transform: translate(-50%, -10%); } to { transform: translate(-50%, 520%); } }`}</style>
    </Shell>
  );
}

// ── Defend: Catch the Slide ─────────────────────────────────────────────────
// The car snaps sideways at random moments. Counter-steer the right way as fast as you can. Steering early is a spin.
function CatchTheSlide({ cornerNumber, debuff, subject, onSubmit, onSkip }: GameProps) {
  const reduced = useReducedMotion();
  const later = useTimers();
  const windowMs = slideWindowMs(debuff.tier) * (reduced ? REDUCED_SLOWDOWN : 1);
  const [state, setState] = useState<"ready" | "running" | "done">("ready");
  const [prompt, setPrompt] = useState<"left" | "right" | null>(null);
  const [last, setLast] = useState("");
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const roundRef = useRef(0);
  const scoresRef = useRef<number[]>([]);
  const shownAtRef = useRef(0);
  const promptRef = useRef<"left" | "right" | null>(null);
  const waitingRef = useRef(false);
  const settle = (score: number, note: string) => {
    scoresRef.current.push(score);
    promptRef.current = null;
    waitingRef.current = false;
    setPrompt(null);
    setLast(note);
    later(nextSlide, 300);
  };
  const nextSlide = () => {
    if (roundRef.current >= SLIDE_PROMPTS) {
      const acc = scoresRef.current.reduce((a, b) => a + b, 0) / SLIDE_PROMPTS;
      setAccuracy(acc);
      setState("done");
      later(() => onSubmit(acc), RESULT_MS);
      return;
    }
    const round = ++roundRef.current;
    waitingRef.current = true;
    later(() => {
      if (roundRef.current !== round || !waitingRef.current) return;
      const side = roll() < 0.5 ? "left" : "right";
      promptRef.current = side;
      shownAtRef.current = performance.now();
      setPrompt(side);
      later(() => {
        if (roundRef.current === round && promptRef.current) settle(0, "Too slow");
      }, windowMs);
    }, 500 + roll() * 900);
  };
  const steer = (side: "left" | "right") => {
    if (state !== "running" || !waitingRef.current) return;
    buzz(15);
    // The car slides one way; you counter-steer into it, so a slide to the left needs Left.
    if (!promptRef.current) return settle(0, "Too early, spun!");
    const score = slideScore(side === promptRef.current, performance.now() - shownAtRef.current, windowMs);
    settle(score, side === promptRef.current ? `${Math.round(score * 100)}%` : "Wrong way!");
  };
  useEffect(() => {
    if (state !== "running") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") steer("left");
      if (e.key === "ArrowRight") steer("right");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <Shell
      kind="defend"
      game="catch_slide"
      cornerNumber={cornerNumber}
      debuff={debuff}
      subject={subject}
      how={`The rear steps out without warning. Steer the way it slides, as fast as you can. Steering early spins you. ${SLIDE_PROMPTS} slides.`}
      verdict={accuracy === null ? last : defendVerdict(accuracy)}
      onSkip={onSkip}
      action={
        state === "ready" ? (
          <button
            type="button"
            className={defendButton}
            autoFocus
            onClick={() => {
              setState("running");
              later(nextSlide, 300);
            }}
          >
            Start <span aria-hidden>→</span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {(["left", "right"] as const).map((side) => (
              <button
                key={side}
                type="button"
                disabled={state !== "running"}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  steer(side);
                }}
                className={`${padButton} border-cyan-400/60 bg-cyan-500/15 text-cyan-100`}
              >
                {side === "left" ? "← Left" : "Right →"}
              </button>
            ))}
          </div>
        )
      }
    >
      <div
        className={`mx-auto flex h-40 w-64 max-w-full items-center justify-center rounded-2xl border-2 text-6xl transition-colors ${
          prompt ? "border-rose-400 bg-rose-500/20" : "border-zinc-700 bg-zinc-900"
        }`}
        aria-live="assertive"
      >
        {prompt === "left" ? "⬅️" : prompt === "right" ? "➡️" : state === "running" ? <span className="text-base text-zinc-500">Hold steady…</span> : "🏎️"}
      </div>
    </Shell>
  );
}
