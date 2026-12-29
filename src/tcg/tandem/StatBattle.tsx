import { useState, type ReactNode } from "react";
import type { Car } from "./deck";
import { CarArt } from "./Art";
import { Street } from "./Street";
import { Race as Intro, useFx } from "./Battle";
import { buzz } from "../ui/feedback";
import {
  compare,
  explain,
  deal,
  duel,
  effects,
  perk,
  score,
  statNames,
  strength,
  type Effect,
  type Race,
  type Result,
} from "./duel";
import s from "./game.module.css";
import a from "./duel.module.css";

function Numbers({ turn }: { turn: Result }) {
  const t = turn;
  return (
    <div className={a.numbers}>
      <div>
        <b>{t.car.name}</b>
        <span>{t.base} base</span>
        {t.talent > 0 && (
          <span className={a.plus}>
            +{t.talent} {t.car.talent.name}
          </span>
        )}
        {t.buff > 0 && (
          <span className={a.plus}>
            +{t.buff} {t.effect}
          </span>
        )}
        {t.rivalDebuff > 0 && <span className={a.minus}>−{t.rivalDebuff} Rival smoke</span>}
      </div>
      <div>
        <b>{t.round.name}</b>
        <span>{t.round.value} base</span>
        {t.rivalBuff > 0 && <span className={a.plus}>+{t.rivalBuff} Rival turbo</span>}
        {t.debuff > 0 && <span className={a.minus}>−{t.debuff} Your smoke</span>}
      </div>
    </div>
  );
}
function RecordList({ history }: { history: Result[] }) {
  return (
    <div>
      {history.map((turn, index) => (
        <details key={index} className={s.guide}>
          <summary>
            {index + 1} · {statNames[turn.round.stat]} · {turn.you}–{turn.rival} · {turn.outcome}
          </summary>
          <Numbers turn={turn} />
        </details>
      ))}
    </div>
  );
}
type Session = { wins: number; losses: number; draws: number };
export function StatBattle({
  cars,
  onBack,
  arcade,
  children,
  record,
  save,
  top,
}: {
  cars: Car[];
  record: Session;
  save: (update: (prev: Session) => Session) => void;
  onBack: () => void;
  arcade: () => void;
  children: ReactNode;
  top: () => void;
}) {
  const [game, setGame] = useState<Race>();
  const [selected, pick] = useState<Car>();
  const [action, choose] = useState<Effect>();
  const [reveal, show] = useState(false);
  const [leaving, leave] = useState(false);

  const { fx, muted, toggle } = useFx();
  function clear() {
    pick(undefined);
    choose(undefined);
    show(false);
    leave(false);
    top();
  }
  function start() {
    clear();
    setGame(deal(cars));
    fx("go");
  }
  function lobby() {
    clear();
    setGame(undefined);
  }
  const history = game?.history ?? [];
  const match = score(history);
  const i = history.length - Number(reveal);
  const round = game?.rounds[i];
  const turn = reveal ? history[i] : round && selected ? compare(selected, round, i, action) : undefined;
  function race() {
    if (!game || !selected || reveal) return;
    const next = duel(game, selected, action);
    if (next === game) return;
    const final = score(next.history);
    if (final.done)
      save((prev) => ({
        wins: prev.wins + Number(final.winner === "Victory"),
        losses: prev.losses + Number(final.winner === "Defeat"),
        draws: prev.draws + Number(final.winner === "Draw"),
      }));
    setGame(next);
    show(true);
    buzz(30);
    fx(next.history[i].outcome === "Win" ? "win" : "miss");
    top();
  }
  const session = (
    <small>
      Session · {record.wins} won · {record.losses} lost · {record.draws} drawn
    </small>
  );
  const rivalBase = round ? round.value + Number(round.tactic === "Turbo") * 2 : 0;
  return (
    <>
      <header className={s.row}>
        <button className={s.mini} onClick={() => (game ? (match.done ? lobby() : leave(!leaving)) : onBack())}>
          ‹ {game ? (match.done ? "Lineup" : "Leave") : "Play"}
        </button>
        <span className={s.brand}>
          TANDEM <em>CLASH</em>
        </span>
        <button className={s.mini} onClick={toggle}>
          {muted ? "Sound off" : "Sound on"}
        </button>
      </header>
      {leaving ? (
        <>
          <h2>Leave this match?</h2>
          <p>You’ll lose these rounds. Your cards stay safe.</p>
          <button className={s.primary} onClick={() => leave(false)}>
            Keep playing
          </button>
          <button className={s.mini} onClick={lobby}>
            Leave match
          </button>
        </>
      ) : !game || !round ? (
        <>
          <Intro paint={0} />
          <h2>Win two rounds</h2>
          <p>
            Each round tests <b>one stat</b>. Pick a car, then boost your stat or lower your rival’s. The higher number
            wins.
          </p>
          <div className={a.example}>
            <b>Example · Drift</b>
            <span>
              18 + 4 Tyres = <b>22</b> beats 20
            </span>
          </div>
          <small>
            Each car and effect can be played once. All return next match. After three rounds, most wins takes it. Equal
            wins draw.
          </small>
          {children}
          <div className={s.cars}>
            {cars.map((c, j) => (
              <div className={a.thumb} key={c.id}>
                <CarArt car={c} index={j} />
                <b>{c.name}</b>
                {c.loan && <small>Loan</small>}
              </div>
            ))}
          </div>
          <button className={s.primary} onClick={start}>
            Start card battle →
          </button>
          {session}
          <button className={s.mini} onClick={arcade}>
            Arcade · Six timed challenges →
          </button>
        </>
      ) : (
        <>
          <div className={a.score}>
            <b>You {match.you}</b>
            <span>{match.done ? "Full time" : "Round " + (i + 1) + " of 3"}</span>
            <b>{match.rival} Rival</b>
          </div>
          <div className={a.progress}>
            {game.rounds.map((r, j) => (
              <div key={r.stat} data-active={j === i}>
                <b>
                  {j + 1} · {statNames[r.stat]}
                </b>
                <span>
                  {history[j]?.outcome ??
                    (match.done ? "Not needed" : j === i ? "Now" : j === i + 1 ? "Next" : "Later")}
                </span>
              </div>
            ))}
          </div>
          <div className={a.road}>
            <Street
              gap={reveal && turn ? Math.sign(turn.you - turn.rival) * 18 : 0}
              paint={selected ? game.cars.indexOf(selected) : 0}
              impact={reveal}
              finish={match.done}
              move={
                reveal ? (round.stat === "accel" ? "Speed" : round.stat === "drift" ? "Angle" : "Precision") : undefined
              }
            />
            <div className={s.hud}>
              <b>You · {turn?.you ?? "?"}</b>
              <b>
                {turn?.rival ?? rivalBase} · {round.name}
              </b>
            </div>
          </div>
          {reveal && turn ? (
            <>
              <div role="status" className={a.summary}>
                <h2>
                  {turn.outcome === "Draw" ? "Round drawn" : turn.outcome === "Win" ? "Round won" : "Round lost"} ·{" "}
                  {turn.you}–{turn.rival}
                </h2>
                <p>{explain(turn)}</p>
                <Numbers turn={turn} />
              </div>
              {match.done ? (
                <>
                  <div className={a.example}>
                    <b>
                      Match · {match.winner} {match.you}–{match.rival}
                    </b>
                    {session}
                  </div>
                  <button className={s.primary} onClick={start}>
                    Rematch · Reset all cards
                  </button>
                  <button className={s.mini} onClick={lobby}>
                    Change lineup
                  </button>
                </>
              ) : (
                <>
                  <small>
                    {turn.car.name}
                    {turn.effect ? " and " + turn.effect : ""} used.{" "}
                    {match.you === 1
                      ? "Win one more to take the match."
                      : match.rival === 1
                        ? "Win the next round to stop your rival."
                        : i === 1
                          ? "Last round decides the match."
                          : "First to two wins."}
                  </small>
                  <button
                    className={s.primary}
                    onClick={() => {
                      clear();
                      fx("pick");
                    }}
                  >
                    Round {i + 2} · {statNames[game.rounds[i + 1].stat]} →
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <div className={a.objective}>
                <strong>
                  Beat {turn?.rival ?? rivalBase} {statNames[round.stat]}
                </strong>
                <small>
                  {round.name} · {round.value} base
                  {round.tactic === "Turbo" ? " + 2 Turbo" : ""}
                  {turn?.debuff ? " − 3 from your Smoke" : ""}
                </small>
                {round.tactic === "Smoke" && (
                  <small className={a.minus}>Rival Smoke lowers your {statNames[round.stat]} by 2.</small>
                )}
              </div>
              <b>1. Pick a car · {statNames[round.stat]}</b>
              <div className={s.cars}>
                {game.cars.map((car, j) => {
                  const used = history.some((t) => t.car.id === car.id);
                  const bonus = perk(car, round, i).bonus;
                  return (
                    <button
                      key={car.id}
                      aria-pressed={selected === car}
                      disabled={used}
                      onClick={() => {
                        pick(car);
                        fx("pick");
                        buzz(8);
                      }}
                    >
                      <strong>{car.name}</strong>
                      <CarArt car={car} index={j} />
                      <div className={a.stat}>
                        {used ? "Used" : car.stats[round.stat]}
                        {!used && bonus > 0 && <em> +{bonus}</em>}
                      </div>
                    </button>
                  );
                })}
              </div>
              {selected && turn && (
                <>
                  <b>2. Boost, weaken or save your effect</b>
                  <div className={a.effects}>
                    {effects.map((e) => {
                      const used = history.some((t) => t.effect === e);
                      return (
                        <button
                          disabled={used}
                          aria-pressed={action === e}
                          key={e}
                          onClick={() => {
                            choose(action === e ? undefined : e);
                            fx("pick");
                          }}
                        >
                          <b>{e}</b>
                          <span>{used ? "Used" : e === "Smoke" ? "Rival −3" : "You +" + strength(e, round.stat)}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className={a.preview} aria-live="polite">
                    <div className={s.row}>
                      <b>
                        Preview · {turn.you}–{turn.rival}
                      </b>
                      <b>{turn.outcome}</b>
                    </div>
                    <Numbers turn={turn} />
                  </div>
                  <button className={s.primary} onClick={race}>
                    Play {selected.name}
                    {action ? " + " + action : " without effect"} →
                  </button>
                  <small>
                    Tap the effect again to save it. {selected.talent.name} gives +{perk(selected, round, i).points} (
                    {perk(selected, round, i).condition}).
                  </small>
                </>
              )}
            </>
          )}
          {history.length > 0 && <RecordList history={history} />}
        </>
      )}
    </>
  );
}
