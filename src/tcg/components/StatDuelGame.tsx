"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { FullArtCard } from "@/components/cards/FullArtCard";
import { buzz } from "@/tcg/ui/feedback";
import { MINIGAMES } from "@/tcg/minigames/config";
import {
  DUEL_STATS,
  DUEL_STAT_LABEL,
  describeRule,
  playerWins,
  readoutLabel,
  ruleReadout,
  ruleStats,
  type DuelRule,
  type DuelStats,
} from "@/tcg/minigames/duel";
import {
  finishDuelAction,
  loadMiniGamesAction,
  startDuelAction,
  type DuelResult,
  type DuelRun,
  type MiniGameSummary,
} from "@/tcg/minigames/actions";
import { Burst, CountUp, GameStage, XpLine, prefersReducedMotion, stageBtnPrimary, stageBtnSecondary, type StageCue } from "./GameStage";

/** How the beat of a round goes: you play a card, the rival's card shakes, turns over, and the verdict lands. */
const SUSPENSE_MS = 550;
const FLIP_MS = 650;
/** How long the verdict stays up before the next round (tap it to go on sooner). */
const HOLD_MS = 1300;

type Phase = "lobby" | "dealing" | "playing" | "saving" | "done";
type Beat = "idle" | "suspense" | "flip" | "verdict";

interface RoundLog {
  rule: DuelRule;
  rivalName: string;
  mine: number;
  rival: number;
  won: boolean;
}

/**
 * Stat Duel. You are dealt five of your own cars, and every round has a rule ("lowest Grip", "Drift closest to 12"). You see the
 * rule and the rival, but not the rival's numbers: you play a card, the rival's card turns over, and the numbers decide it. Each
 * card plays once, and the most rounds wins. A mix of cards beats a hand of only big ones. The server dealt the rounds and plays
 * your picks back to get the result, so it can't be made up. (The rival's numbers are only hidden on screen: they come with the
 * deal, so this keeps the game honest for players, not against someone reading network traffic.)
 */
export function StatDuelGame({ onBack, onGameXp }: { onBack: () => void; onGameXp?: (total: number) => void }) {
  const [summary, setSummary] = useState<MiniGameSummary | null>(null);
  const [phase, setPhase] = useState<Phase>("lobby");
  const [run, setRun] = useState<DuelRun | null>(null);
  const [round, setRound] = useState(0);
  const [picks, setPicks] = useState<number[]>([]);
  const [log, setLog] = useState<RoundLog[]>([]);
  const [beat, setBeat] = useState<Beat>("idle");
  const [result, setResult] = useState<DuelResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cue, setCue] = useState<StageCue | null>(null);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const cueCount = useRef(0);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const sendCue = (kind: StageCue["kind"]) => setCue({ kind, n: ++cueCount.current });

  useEffect(() => {
    let cancelled = false;
    loadMiniGamesAction()
      .then((res) => {
        if (!cancelled && res.success) setSummary(res.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      clearTimers();
    };
  }, []);

  const start = async () => {
    clearTimers();
    setError(null);
    setPhase("dealing");
    try {
      const res = await startDuelAction();
      if (!res.success) {
        setError(res.error);
        setPhase("lobby");
        return;
      }
      setRun(res.data);
      setRound(0);
      setPicks([]);
      setLog([]);
      setBeat("idle");
      setResult(null);
      setPhase("playing");
    } catch {
      setError("Could not start. Please try again.");
      setPhase("lobby");
    }
  };

  const finish = useCallback(
    async (runId: string, allPicks: number[]) => {
      setPhase("saving");
      try {
        const res = await finishDuelAction({ runId, picks: allPicks });
        if (!res.success) {
          setError(res.error);
          setPhase("done");
          return;
        }
        setResult(res.data);
        if (res.data.summary) setSummary(res.data.summary);
        if (res.data.gameXp !== null) onGameXp?.(res.data.gameXp);
        setPhase("done");
        sendCue(res.data.outcome.won ? "good" : "bad");
      } catch {
        setError("Could not save that game. Please try again.");
        setPhase("done");
      }
    },
    [onGameXp]
  );

  /** Move on from a round's verdict: the next round, or the end. */
  const advance = (nextPicks: number[]) => {
    clearTimers();
    if (!run) return;
    setBeat("idle");
    if (nextPicks.length >= run.rounds.length) void finish(run.runId, nextPicks);
    else setRound(nextPicks.length);
  };

  const play = (handIndex: number) => {
    if (!run || beat !== "idle" || phase !== "playing" || picks.includes(handIndex)) return;
    const r = run.rounds[round];
    const mine = run.hand[handIndex].stats;
    const won = playerWins(r.rule, mine, r.rival.stats);
    const nextPicks = [...picks, handIndex];
    setPicks(nextPicks);
    setLog((l) => [
      ...l,
      { rule: r.rule, rivalName: r.rival.name, mine: ruleReadout(r.rule, mine), rival: ruleReadout(r.rule, r.rival.stats), won },
    ]);
    buzz(10);

    const quick = prefersReducedMotion();
    setBeat("suspense");
    later(() => setBeat("flip"), quick ? 0 : SUSPENSE_MS);
    later(() => {
      setBeat("verdict");
      sendCue(won ? "good" : "bad");
      buzz(won ? 18 : 40);
    }, quick ? 0 : SUSPENSE_MS + FLIP_MS);
    later(() => advance(nextPicks), (quick ? 0 : SUSPENSE_MS + FLIP_MS) + HOLD_MS);
  };

  const c = MINIGAMES.duel;

  return (
    <GameStage
      icon="🃏"
      title="Stat Duel"
      tagline="Play the right card"
      accent="sky"
      runsLeft={summary ? summary.duelRunsLeft : null}
      maxRuns={MINIGAMES.dailyRewardedRuns}
      onClose={onBack}
      cue={cue}
    >
      {(phase === "lobby" || phase === "dealing") && (
        <div className="flex min-h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-5 py-4 text-center">
          <div className="mg-slide-in">
            <p className="mg-bounce text-6xl" aria-hidden>
              🃏
            </p>
            <h3 className="mt-2 bg-gradient-to-b from-white to-sky-300 bg-clip-text text-4xl font-black uppercase tracking-tight text-transparent sm:text-5xl">
              Stat Duel
            </h3>
            <p className="mt-1 text-sm text-sky-100/80">Five cars. Five rules. Beat the rival.</p>
          </div>

          <ul className="grid w-full gap-2 text-left">
            {[
              ["🎴", "Play one car each round", "Every car plays once, so spend them wisely."],
              ["📜", "The rule changes every round", "Highest, lowest, or closest to a number."],
              ["🎭", "The rival's card is face down", "You only see their numbers when it flips."],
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

          <p className="text-[11px] text-zinc-400">
            Save your low cards for the low rules. Win {c.winXp} XP, a clean sweep {c.winXp + c.flawlessBonusXp} XP.
            {summary && summary.duel.runs > 0 && (
              <>
                {" "}
                You&apos;ve won {summary.duel.wins} of {summary.duel.runs}
                {summary.duel.bestStreak > 0 && <> · best streak {summary.duel.bestStreak} 🔥</>}.
              </>
            )}
          </p>

          {error && (
            <p role="alert" className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}
          <button type="button" onClick={start} disabled={phase === "dealing"} className={`${stageBtnPrimary} ${phase === "dealing" ? "" : "mg-cta-pulse"}`}>
            {phase === "dealing" ? "Shuffling…" : "Deal me in"}
          </button>
        </div>
      )}

      {(phase === "playing" || phase === "saving") && run && (
        <DuelTable run={run} round={round} picks={picks} log={log} beat={beat} saving={phase === "saving"} onPlay={play} onNext={() => advance(picks)} />
      )}

      {phase === "done" && run && (
        <DuelResultView run={run} log={log} result={result} error={error} onAgain={start} onLeave={onBack} />
      )}
    </GameStage>
  );
}

// ── The table: rule, the two cards, the verdict and your hand ───────────────

function DuelTable({
  run,
  round,
  picks,
  log,
  beat,
  saving,
  onPlay,
  onNext,
}: {
  run: DuelRun;
  round: number;
  picks: number[];
  log: RoundLog[];
  beat: Beat;
  saving: boolean;
  onPlay: (handIndex: number) => void;
  onNext: () => void;
}) {
  const current = run.rounds[round];
  const rule = describeRule(current.rule);
  const label = readoutLabel(current.rule);
  const focus = new Set<string>(ruleStats(current.rule));
  const last = round === run.rounds.length - 1;
  const played = beat !== "idle" ? picks[picks.length - 1] : undefined;
  const entry = beat === "verdict" ? log[log.length - 1] : undefined;
  const wonSoFar = log.filter((l, i) => l.won && (i < round || beat === "verdict")).length;

  return (
    <div className="space-y-3 pb-2">
      {/* Progress */}
      <div className="flex items-center justify-between gap-3 px-1">
        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-sky-300">
          Round {round + 1} / {run.rounds.length}
        </p>
        <div
          className="flex gap-1.5"
          role="img"
          aria-label={`${wonSoFar} rounds won so far`}
        >
          {run.rounds.map((_, i) => {
            const done = i < log.length && (i < round || beat === "verdict");
            return (
              <span
                key={i}
                className={`h-2 w-7 rounded-full transition-colors duration-300 ${done ? (log[i].won ? "bg-emerald-400" : "bg-rose-500") : i === round ? "bg-sky-300" : "bg-zinc-700"}`}
              />
            );
          })}
        </div>
      </div>

      {/* The rule */}
      <div key={round} className="mg-slide-in rounded-2xl border border-sky-400/40 bg-gradient-to-br from-sky-950/80 via-zinc-950/80 to-black/80 p-3 shadow-[0_0_28px_rgba(56,189,248,0.18)]">
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-2xl">
            {rule.icon}
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-sky-300/80">This round</p>
            <p className="text-xl font-black uppercase leading-tight tracking-tight text-white">{rule.title}</p>
            <p className="text-xs text-zinc-300">{rule.hint}</p>
          </div>
        </div>
      </div>

      {/* The table: your card, VS, the rival's card */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="mx-auto w-full max-w-[9.5rem]">
          {played !== undefined ? (
            <div key={`play-${round}`} className="mg-play-in">
              <FullArtCard card={run.hand[played].card} showDurability={false} className="drop-shadow-2xl" />
            </div>
          ) : (
            <div className="flex aspect-[63/88] w-full items-center justify-center rounded-xl border-2 border-dashed border-white/25 bg-white/5 px-2 text-center text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Your card
            </div>
          )}
        </div>

        <span
          aria-hidden
          className={`flex h-10 w-10 items-center justify-center rounded-full border-2 text-xs font-black transition ${beat === "idle" ? "border-white/30 bg-white/10 text-white" : "border-amber-400 bg-amber-500 text-black shadow-[0_0_20px_rgba(245,158,11,0.7)]"}`}
        >
          VS
        </span>

        <div className="mx-auto w-full max-w-[9.5rem]">
          <RivalCard key={round} rival={current.rival} rule={current.rule} focus={focus} beat={beat} label={label} />
        </div>
      </div>

      {/* The verdict */}
      <div aria-live="polite" className="relative flex min-h-[4.5rem] items-center justify-center">
        {entry ? (
          <button
            type="button"
            onClick={onNext}
            className={`gx-tap relative w-full rounded-2xl border-2 px-4 py-2.5 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${entry.won ? "border-emerald-400/70 bg-emerald-500/15" : "border-rose-400/70 bg-rose-500/15"}`}
          >
            {entry.won && <Burst count={20} spread={110} />}
            <span className={`mg-slam block text-2xl font-black uppercase tracking-wide ${entry.won ? "text-emerald-300" : "text-rose-300"}`}>
              {entry.won ? "You win the round!" : entry.mine === entry.rival ? "Tie goes to the rival" : "Rival wins the round"}
            </span>
            <span className="mt-0.5 block text-xs text-zinc-200">
              {label}: you {entry.mine} · {entry.rivalName} {entry.rival}
              <span className="ml-2 font-black uppercase tracking-wider text-white/80">{last ? "Result →" : "Next →"}</span>
            </span>
          </button>
        ) : (
          <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-zinc-400" role="status">
            {saving ? "Counting up…" : beat === "idle" ? "Pick a card to play" : "…"}
          </p>
        )}
      </div>

      {/* Your hand */}
      <ul className="grid grid-cols-5 gap-1.5 sm:gap-3" aria-label="Your hand">
        {run.hand.map((h, i) => {
          const usedAt = picks.indexOf(i);
          const used = usedAt !== -1;
          const value = ruleReadout(current.rule, h.stats);
          return (
            <li key={h.card.id} className="min-w-0 mg-deal" style={{ "--i": i, "--r": `${(i - 2) * 7}deg` } as CSSProperties}>
              <button
                type="button"
                disabled={used || beat !== "idle" || saving}
                onClick={() => onPlay(i)}
                aria-label={used ? `${h.card.name}, already played` : `Play ${h.card.name}. ${label} ${value}`}
                className={`gx-tap relative block w-full rounded-xl border-2 p-0.5 transition duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 [touch-action:manipulation] ${
                  used ? "border-transparent opacity-30 grayscale" : "border-white/20 hover:-translate-y-1 hover:border-amber-400 active:-translate-y-2"
                }`}
              >
                <FullArtCard card={h.card} showDurability={false} />
                <span className={`mt-0.5 block rounded-lg py-1 text-center text-base font-black leading-none ${used ? "bg-zinc-800 text-zinc-500" : "bg-amber-500 text-black shadow-[0_0_12px_rgba(245,158,11,0.5)]"}`}>
                  {value}
                </span>
                {used && log[usedAt] && (beat === "verdict" || usedAt < round) && (
                  <span aria-hidden className="absolute right-1 top-1 rounded-full bg-black/80 px-1 text-[10px]">
                    {log[usedAt].won ? "✅" : "❌"}
                  </span>
                )}
              </button>
            </li>
          );
        })}
        {Array.from({ length: Math.max(0, 5 - run.hand.length) }).map((_, i) => (
          <li key={`gap-${i}`} aria-hidden />
        ))}
      </ul>
      <p className="text-center text-[11px] text-zinc-500">The number under each card is its {label}.</p>
    </div>
  );
}

/** The rival's card: face down until you've played, then it turns over and the numbers count up. */
function RivalCard({
  rival,
  rule,
  focus,
  beat,
  label,
}: {
  rival: { name: string; stats: DuelStats };
  rule: DuelRule;
  focus: Set<string>;
  beat: Beat;
  label: string;
}) {
  const flipped = beat === "flip" || beat === "verdict";
  const readout = ruleReadout(rule, rival.stats);
  return (
    <div className={`mg-flip aspect-[63/88] w-full ${beat === "suspense" ? "mg-suspense" : ""}`}>
      <div className="mg-flip-inner" data-flipped={flipped}>
        {/* Face down */}
        <div aria-hidden={flipped} className="mg-face mg-back-glow flex flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-sky-400/60 bg-gradient-to-br from-sky-950 via-zinc-900 to-black">
          <div aria-hidden className="absolute inset-0 opacity-20 [background:repeating-linear-gradient(45deg,#38bdf8_0_2px,transparent_2px_12px)]" />
          <span aria-hidden className="relative text-6xl font-black text-sky-300/90 drop-shadow-[0_0_14px_rgba(56,189,248,0.8)]">
            ?
          </span>
          <span className="relative mt-2 px-2 text-center text-[11px] font-black uppercase tracking-wider text-sky-100">{rival.name}</span>
          <span className="sr-only">The rival&apos;s card is face down</span>
        </div>

        {/* Face up */}
        <div aria-hidden={!flipped} className="mg-face mg-face-back flex flex-col overflow-hidden rounded-xl border-2 border-amber-400/70 bg-gradient-to-b from-zinc-800 via-zinc-900 to-black p-1.5 shadow-[0_0_24px_rgba(245,158,11,0.35)]">
          <p className="truncate text-center text-[10px] font-black uppercase tracking-wider text-amber-300">{rival.name}</p>
          <p className="mt-0.5 text-center text-[9px] font-bold uppercase tracking-widest text-zinc-400">{label}</p>
          <p className="text-center text-4xl font-black leading-none text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.4)]">
            <CountUp value={readout} active={flipped} />
          </p>
          <dl className="mt-auto grid grid-cols-2 gap-1">
            {DUEL_STATS.map((k) => (
              <div key={k} className={`rounded-md px-1 py-1 text-center ${focus.has(k) ? "bg-amber-500/25 ring-1 ring-amber-400/70" : "bg-white/5"}`}>
                <dt className="text-[8px] font-bold uppercase tracking-wide text-zinc-400">{DUEL_STAT_LABEL[k]}</dt>
                <dd className="text-sm font-black leading-none text-white">
                  <CountUp value={rival.stats[k]} active={flipped} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}

// ── The end: the whole run, with every rival's numbers ──────────────────────

function DuelResultView({
  run,
  log,
  result,
  error,
  onAgain,
  onLeave,
}: {
  run: DuelRun;
  log: RoundLog[];
  result: DuelResult | null;
  error: string | null;
  onAgain: () => void;
  onLeave: () => void;
}) {
  const outcome = result?.outcome;
  return (
    <div className="space-y-4 py-3 text-center">
      {outcome ? (
        <>
          <div className="relative pt-2">
            {outcome.won && <Burst count={34} spread={170} />}
            <p className="mg-bounce text-6xl" aria-hidden>
              {outcome.flawless ? "🏆" : outcome.won ? "🎉" : "😬"}
            </p>
            <h3 className={`mg-slam mt-2 text-4xl font-black uppercase tracking-tight ${outcome.won ? "text-emerald-300" : "text-rose-300"}`}>
              {outcome.flawless ? "Clean sweep!" : outcome.won ? "You win!" : "Rival wins"}
            </h3>
            <p className="mt-1 text-sm text-zinc-300">
              You won {outcome.wins} of {run.rounds.length} rounds
            </p>
          </div>
          {result && <XpLine xp={result.xp} rewarded={result.rewarded} />}
          {result?.summary && result.summary.duel.streak > 1 && (
            <p className="text-xs font-bold text-amber-400">🔥 {result.summary.duel.streak} runs won in a row</p>
          )}

          {/* Every round, now with the rival's numbers */}
          <ol className="space-y-1.5 text-left" aria-label="Round by round">
            {log.map((l, i) => {
              const d = describeRule(l.rule);
              return (
                <li
                  key={i}
                  style={{ "--i": i } as CSSProperties}
                  className={`mg-deal flex items-center gap-3 rounded-xl border px-3 py-2 ${l.won ? "border-emerald-400/30 bg-emerald-500/10" : "border-rose-400/30 bg-rose-500/10"}`}
                >
                  <span aria-hidden className="text-xl">
                    {d.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-black uppercase tracking-wide text-white">{d.title}</span>
                    <span className="block text-[11px] text-zinc-300">
                      You {l.mine} · {l.rivalName} {l.rival}
                    </span>
                  </span>
                  <span aria-label={l.won ? "Won" : "Lost"} className="text-lg">
                    {l.won ? "✅" : "❌"}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {error ?? "Something went wrong."}
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={onAgain} className={stageBtnPrimary}>
          Play again
        </button>
        <button type="button" onClick={onLeave} className={stageBtnSecondary}>
          Leave
        </button>
      </div>
    </div>
  );
}
