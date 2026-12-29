import { useCallback, useEffect, useRef, useState } from "react";
import { TrialPad } from "./TrialPad";
import { instructions, levels } from "./trials";
import { buzz } from "../ui/feedback";
import { recovery, type Move, type Support } from "./deck";
import { legal, play, resolveSide, sector, scout, type Match } from "./engine";
import { Street } from "./Street";
import s from "./game.module.css";

export function useFx() {
  const audio = useRef<AudioContext | null>(null);
  const [muted, mute] = useState(false);
  useEffect(
    () => () => {
      void audio.current?.close();
      audio.current = null;
    },
    [],
  );
  const fx = useCallback(
    (cue: "go" | "hit" | "miss" | "win" | "pick") => {
      if (muted) return;
      try {
        const ctx = (audio.current ??= new AudioContext());
        if (ctx.state === "suspended") void ctx.resume();
        const osc = ctx.createOscillator(),
          gain = ctx.createGain(),
          t = ctx.currentTime;
        const [from, to, duration] = {
          go: [58, 210, 0.65],
          hit: [320, 940, 0.23],
          miss: [145, 49, 0.26],
          win: [230, 1540, 0.48],
          pick: [380, 560, 0.09],
        }[cue];
        osc.type = cue === "go" ? "sawtooth" : "triangle";
        osc.frequency.setValueAtTime(from, t);
        osc.frequency.exponentialRampToValueAtTime(to, t + duration);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(cue === "go" ? 0.035 : 0.12, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(t + duration);
      } catch {
        /* Audio may be blocked by the browser. */
      }
    },
    [muted],
  );
  return { fx, muted, toggle: () => mute(!muted) };
}
type Fx = ReturnType<typeof useFx>["fx"];
export function Race({ m, paint, move }: { m?: Match; paint: number; move?: Move }) {
  const turn = m?.turns.at(-1),
    impact = m?.phase === "result",
    done = m?.phase === "finished";
  const diff = m ? m.you.score - m.rival.score : 0;
  const gap = m
    ? diff === 0
      ? done
        ? m.winner === "You"
          ? 17
          : -17
        : 0
      : Math.sign(diff) * Math.min(21, 7 + Math.abs(diff) * 1.4)
    : 10;
  const win = turn && turn.you.total > turn.rival.total;
  const tie = turn && turn.you.total === turn.rival.total;
  const overtake = turn && win && diff > 0 && diff - turn.you.total + turn.rival.total <= 0;
  return (
    <div className={s.arena}>
      <Street
        gap={gap}
        paint={paint}
        move={move?.line}
        rival={move && m?.plan?.move.line}
        impact={impact}
        finish={done}
      />
      {m && !done && (
        <div className={s.hud}>
          <b>
            {m.you.car?.name} · {m.you.score}
          </b>
          <b>
            {m.rival.score} · {m.rival.car?.name}
          </b>
        </div>
      )}
      {!m && (
        <div className={s.title}>
          MIDNIGHT
          <br />
          <em>DUEL</em>
        </div>
      )}
      {move && <div className={s.slam}>{move.name}</div>}
      {impact && turn && (
        <div role="status" className={s.slam}>
          {turn.you.timing === 4
            ? "Perfect!"
            : overtake
              ? "Overtake!"
              : tie
                ? "Dead heat"
                : win
                  ? "Corner won!"
                  : "Rival wins"}
          <span>
            +{turn.you.total} &nbsp; / &nbsp; +{turn.rival.total}
          </span>
        </div>
      )}
      {done && (
        <div className={s.slam}>
          {m.winner === "You" ? "Victory!" : "Rival wins"}
          <span>
            {m.you.score} – {m.rival.score}
          </span>
        </div>
      )}
      {((done && m.winner === "You") || (impact && turn?.you.timing === 4)) &&
        Array.from({ length: 21 }, (_, i) => (
          <i className={s.spark} key={i} style={{ left: i * 5 + "%", animationDelay: (i % 5) * 0.07 + "s" }} />
        ))}
    </div>
  );
}

function Stroke({ move }: { move: Move }) {
  return (
    <svg viewBox="0 0 84 46" aria-hidden>
      <path d="M0 43L84 8M0 35L84 0M0 51L84 16" stroke="currentColor" opacity=".35" />
      <path
        fill="currentColor"
        d={
          move.line === "Speed"
            ? "M4 38L32 9H51L36 21H78L34 42L45 29Z"
            : move.line === "Angle"
              ? "M10 41Q8 6 52 15L53 5L77 25L47 37L50 27Q25 20 10 41"
              : "M9 34L27 10H65L75 23L59 38H20L14 31H53L63 23L59 18H33L19 34Z"
        }
      />
      <path stroke="white" strokeWidth="2" d="M5 26L24 7M3 21L14 10" />
    </svg>
  );
}

export function Battle({ m, commit, fx, paint }: { m: Match; commit: (m: Match) => void; fx: Fx; paint: number }) {
  const [manual, setManual] = useState<Support | null>();
  const [shot, shoot] = useState<{ move: Move; support?: Support }>();
  const [open, show] = useState(false);
  const locked = useRef(false);
  const d = m.you,
    i = m.turns.length,
    track = sector(i),
    trial = m.trials[i];
  const support = m.scout ?? manual;
  function pair(move: Move) {
    if (support !== undefined) return support ?? undefined;
    if (move === recovery) return;
    let best: Support | undefined,
      value = -1;
    for (const s of d.supports) {
      if (!legal(d, move, s) || s.effect === "scout") continue;
      const preview = resolveSide(d, m.rival, i, i < 3, { move, support: s });
      const score =
        preview.support +
        preview.chemistry +
        preview.combo +
        (s.kind === "Disruptions" ? 1 : s.effect === "tune" && d.boost < 2 ? 2 : 0);
      if (score > value && (s.kind !== "Signatures" || preview.support)) {
        best = s;
        value = score;
      }
    }
    return best;
  }
  function launch(move: Move) {
    if (shot) return;
    buzz(12);
    fx("go");
    shoot({ move, support: pair(move) });
  }
  function hit(skill: 0 | 2 | 4) {
    if (!shot || locked.current) return;
    locked.current = true;
    const next = play(m, shot.move, shot.support, { skill });
    const bonus = next.turns.at(-1)?.you.timing;
    buzz(bonus ? 48 : 12);
    fx(bonus ? "hit" : "miss");
    commit(next);
  }
  if (m.phase !== "play") {
    const t = m.turns.at(-1)!;
    return (
      <>
        <Race m={m} paint={paint} />
        {m.phase === "result" && (
          <div className={s.clash}>
            <div>
              <Stroke move={t.you.move} />
              {t.you.move.name}
              <small>
                {t.you.card?.name ?? "Solo"} · {t.you.timing ? "Skill +" + t.you.timing : "Miss"}
              </small>
            </div>
            <em>{t.you.total === t.rival.total ? "=" : "VS"}</em>
            <div>
              <Stroke move={t.rival.move} />
              {t.rival.move.name}
              <small>
                {t.rival.card?.name ?? "Solo"} · Skill +{t.rival.timing}
              </small>
            </div>
            <strong>
              {t.you.penalty
                ? "Hit! −" + t.you.penalty + " pts "
                : t.rival.penalty
                  ? "Counter! −" + t.rival.penalty + " rival pts "
                  : t.you.role
                    ? "Line bonus +" + t.you.role
                    : ""}
              {t.you.chemistry ? " Crew +2" : ""}
            </strong>
          </div>
        )}
      </>
    );
  }
  const rival = m.scout ? m.plan!.move.line : m.plan!.tell.join(" / ");
  return (
    <>
      <Race m={m} paint={paint} move={shot?.move} />
      {shot ? (
        <TrialPad trial={trial} seed={m.seed} level={m.level} finish={hit} label={shot.move.name} />
      ) : (
        <>
          <div className={s.row}>
            <b>
              {i < 3 ? "Lead" : i < 6 ? "Chase" : "Overtime"} · {i + 1}/{i < 6 ? 6 : 7}
            </b>
            <small>Rival · {rival}</small>
          </div>
          <div className={s.row}>
            <strong>Tap a card · {levels[m.level]}</strong>
            <span className={s.tag}>{track.line} +2</span>
          </div>
          <small>Up next · {instructions[trial]}</small>
          <div className={s.hand}>
            {d.hand.map((move) => {
              const pairCard = pair(move);
              const ok = legal(d, move, pairCard);
              const r = resolveSide(d, m.rival, i, i < 3, { move, support: pairCard });
              return (
                <button key={move.id} disabled={!ok} data-line={move.line} onClick={() => launch(move)}>
                  <small>{move.line}</small>
                  <Stroke move={move} />
                  <b>{move.name}</b>
                  <strong>{ok ? r.total + " pts" : r.grip < 0 ? "Low grip" : "Low boost"}</strong>
                  <small>{pairCard?.name ?? "Solo"}</small>
                </button>
              );
            })}
          </div>
          <div className={s.row}>
            <small>
              ⚡ {d.boost} boost · ◉ {d.grip} grip · ★ {d.momentum} momentum
            </small>
            <button className={s.mini} onClick={() => launch(recovery)}>
              Regroup +2
            </button>
          </div>
          <button className={s.mini} disabled={!!m.scout} aria-expanded={open} onClick={() => show(!open)}>
            Support · {support === undefined ? "Auto combo" : (support?.name ?? "Solo")}{" "}
            {m.scout ? "✓" : open ? "−" : "+"}
          </button>
          {open && (
            <div className={s.chips}>
              <button
                onClick={() => {
                  setManual(undefined);
                  show(false);
                }}
              >
                Auto combo
              </button>
              <button
                onClick={() => {
                  setManual(null);
                  show(false);
                }}
              >
                Solo
              </button>
              {d.supports.map((sup) => (
                <button
                  key={sup.id}
                  disabled={sup.kind === "Signatures" && !d.momentum}
                  onClick={() => {
                    fx("pick");
                    if (sup.effect === "scout") commit(scout(m, sup));
                    else setManual(sup);
                    show(false);
                  }}
                >
                  {sup.name}
                  <small>{sup.rule}</small>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
