"use client";
import { useEffect, useRef, useState, useMemo, useSyncExternalStore } from "react";
import type { MemberCard } from "@/lib/card-roll";
import { abilityTier } from "../car-abilities";
import { buildPool, type Car, type Support } from "./deck";
import { Face, CrewArt } from "./Garage";
import { CarArt } from "./Art";
import {
  route,
  shuffle,
  start,
  score,
  judge,
  resolve,
  type Grade,
} from "./rushRules";
import s from "./rush.module.css";

const academy = buildPool([]);
const skills = {
  launch: "Entry hit",
  switch: "Wallride → boost",
  closer: "Final hit",
  guard: "Guard contested lines",
  rain: "Guard negative track",
  home: "Boost on positive track",
  steady: "Always guard",
  hunter: "Hit stronger cars",
};
type Mode = "Arcade" | "Tap only" | "Untimed";
type Run = {
  seed: number;
  mode: Mode;
  cars: string[];
  crew: string[];
  you: typeof start;
  ai: typeof start;
  log: string[];
  phase: "pick" | "result" | "draw" | "finish";
  grade?: Grade;
  lost?: number;
};
const noSubscription = () => () => {};
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
function Gate({
  n,
  mode,
  plan,
  done,
}: {
  n: number;
  mode: Mode;
  plan: ReturnType<typeof score>;
  done: (g: Grade) => void;
}) {
  const needle = useRef<HTMLDivElement>(null),
    origin = useRef(0),
    locked = useRef(false),
    pressed = useRef<number | null>(null);
  function hit() {
    if (locked.current || !origin.current) return;
    locked.current = true;
    done(judge(performance.now() - origin.current - 1300, plan));
  }
  useEffect(() => {
    let id = 0;
    function tick(now: number) {
      if (locked.current || document.hidden) return;
      if (!origin.current) origin.current = now;
      const elapsed = now - origin.current;
      if (needle.current)
        needle.current.style.left =
          Math.max(0, Math.min(100, (elapsed - 700) / 12)) + "%";
      if (elapsed >= 1900) {
        locked.current = true;
        done("Miss");
        return;
      }
      id = requestAnimationFrame(tick);
    }
    function reset() {
      cancelAnimationFrame(id);
      origin.current = 0;
      pressed.current = null;
      if (!document.hidden) id = requestAnimationFrame(tick);
    }
    reset();
    document.addEventListener("visibilitychange", reset);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("visibilitychange", reset);
    };
  }, [done]);
  const action = mode === "Tap only" ? 0 : n;
  return (
    <button
      className={s.pad}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          if (!e.repeat) hit();
        }
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pressed.current = e.clientX;
        if (!action) hit();
      }}
      onPointerMove={(e) => {
        if (
          action === 2 &&
          pressed.current !== null &&
          e.clientX - pressed.current >= 24
        )
          hit();
      }}
      onPointerCancel={() => {
        pressed.current = null;
      }}
      onPointerUp={() => {
        if (action === 1 && pressed.current !== null) hit();
        pressed.current = null;
      }}
    >
      {route[action].action}
      <span className={s.meter}>
        <i style={{ width: plan.window / 6 + "%" }} />
        <b style={{ width: plan.gold / 6 + "%" }} />
        <span ref={needle} />
      </span>
      <small>Mint = Clean · Gold = Perfect +6</small>
    </button>
  );
}

// Saved runs live in localStorage, so the game only renders once the client has mounted.
export function DriftRush(props: { cards: MemberCard[]; userId: string }) {
  const mounted = useSyncExternalStore(noSubscription, () => true, () => false);
  return mounted ? <RushGame {...props} /> : <main className={s.rush} />;
}
function RushGame({
  cards,
  userId,
}: {
  cards: MemberCard[];
  userId: string;
}) {
  const pool = useMemo(() => buildPool(cards), [cards]);
  const crew = pool.supports.filter((c) => c.kind === "Crew");
  const all = [...pool.cars, ...crew];
  const key = "drift-rush-v1:" + userId;
  const [team, setTeam] = useState(() => {
    const saved = read<string[]>(key + "team", []);
    return valid(saved)
      ? saved
      : [...pool.cars.slice(0, 3), ...crew.slice(0, 4)].map((c) => c.id);
  });
  const [mode, setMode] = useState<Mode>("Arcade"),
    [edit, editing] = useState(false),
    [run, set] = useState<Run | null>(() => {
      const last = read<Run | null>(key, null);
      return last &&
        last.phase !== "finish" &&
        [...last.cars, ...last.crew].every((id) => all.some((c) => c.id === id))
        ? last
        : null;
    }),
    [best, record] = useState<Record<string, number>>(() =>
      read(key + "best", {}),
    );
  const [carId, carPick] = useState(""),
    [crewId, crewPick] = useState(""),
    [wall, line] = useState(false),
    [live, launch] = useState(false);
  function valid(ids: string[]) {
    return (
    new Set(ids).size === 7 &&
    ids.length === 7 &&
    ids.filter((id) => pool.cars.some((c) => c.id === id)).length === 3 &&
    ids.every((id) => all.some((c) => c.id === id))
    );
  }
  function commit(next: Run | null) {
    save(key, next);
    set(next);
    launch(false);
  }
  // After a miss there is no Bank or Link choice, so move to the next corner automatically.
  useEffect(() => {
    if (!run || run.phase !== "result" || run.grade !== "Miss") return;
    const id = window.setTimeout(() => commit({ ...run, phase: "draw" }), 1600);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  function begin(seed = Math.floor(Math.random() * 1000000), style = mode) {
    save(key + "team", team);
    setMode(style);
    carPick("");
    crewPick("");
    line(false);
    commit({
      seed,
      mode: style,
      cars: pool.cars.filter((c) => team.includes(c.id)).map((c) => c.id),
      crew: shuffle(
        crew.filter((c) => team.includes(c.id)).map((c) => c.id),
        seed,
      ),
      you: start,
      ai: start,
      log: [],
      phase: "pick",
    });
  }
  function card(
    c: Car | Support,
    selected: boolean,
    onClick: () => void,
    extra = "",
  ) {
    const car = "talent" in c;
    return (
      <button
        key={c.id}
        className={s.card}
        onClick={onClick}
        aria-pressed={selected}
      >
        {car ? (
          <div className={s.face}>
            <Face car={c} />
          </div>
        ) : (
          <CrewArt crew={c} />
        )}
        <strong>{c.name}</strong>
        <small>
          {car ? c.talent.name + " · T" + abilityTier(c.source) : c.category}
        </small>
        {c.loan && <small>Loaner</small>}
        {extra && <em>{extra}</em>}
      </button>
    );
  }
  const header = (
    <header>
      <a href="/cards?tab=play">← Play</a>
      <b>
        DRIFT <i>RUSH</i>
      </b>
      <small>PRIVATE</small>
    </header>
  );
  if (!run) {
    const count = pool.cars.filter((c) => team.includes(c.id)).length;
    const deck = (list: (Car | Support)[], max: number, used: number) => (
      <div className={s.grid}>
        {list.map((c) =>
          card(
            c,
            team.includes(c.id),
            () =>
              setTeam(
                team.includes(c.id)
                  ? team.filter((id) => id !== c.id)
                  : used < max
                    ? [...team, c.id]
                    : team,
              ),
            "talent" in c
              ? skills[c.talent.id] + " · " + c.talent.crew
              : (c.source?.tier ?? ""),
          ),
        )}
      </div>
    );
    return (
      <main className={s.rush}>
        {header}
        {edit ? (
          <>
            <div className={s.bar}>
              <b>
                Cars {count}/3 · Crew {team.length - count}/4
              </b>
              <button
                disabled={!valid(team)}
                onClick={() => {
                  save(key + "team", team);
                  editing(false);
                }}
              >
                Save deck
              </button>
            </div>
            <p>
              Tap a selected card to free a slot. Matching crew adds 2 points.
            </p>
            <h2>Cars</h2>
            {deck(pool.cars, 3, count)}
            <h2>Crew</h2>
            {deck(crew, 4, team.length - count)}
          </>
        ) : (
          <>
            <div className={s.hero}>
              <small>01 / MIDNIGHT DOCKS</small>
              <h1>
                DRIFT
                <br />
                <i>RUSH</i>
              </h1>
              <CarArt car={academy.cars[0]} index={0} />
            </div>
            <h2>Three corners. Beat the rival.</h2>
            <p>
              Play a car and crew. Hit the gold zone. Bank your points or risk
              them for +12 on the next drift.
            </p>
            <div className={s.fan}>
              {pool.cars
                .filter((c) => team.includes(c.id))
                .map((c) => card(c, false, () => editing(true)))}
            </div>
            <div className={s.row}>
              <button onClick={() => editing(true)}>Change deck</button>
              <select
                aria-label="Controls"
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode)}
              >
                {["Arcade", "Tap only", "Untimed"].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
            <button className={s.go} onClick={() => begin()}>
              Start run →
            </button>
            <p>
              Best {best[mode] ?? 0} ·{" "}
              {mode === "Untimed"
                ? "Clean only · no timing"
                : "Perfect +6 · miss loses linked points"}{" "}
              · Practice only
            </p>
          </>
        )}
      </main>
    );
  }
  const current = run;
  const { you, ai, phase, log, seed } = current;
  const n = Math.min(log.length, 2),
    result = phase === "result" || phase === "finish";
  const rivalCars = shuffle(academy.cars, seed + 29),
    rival = rivalCars[n];
  const rivalCrew = shuffle(
    academy.supports.filter((c) => c.kind === "Crew"),
    seed + 17,
  )[n];
  const enemyWall = Boolean((seed >> (n + 2)) & 1),
    clash = wall === enemyWall;
  const cars = pool.cars.filter((c) => run.cars.includes(c.id));
  const hand = run.crew.slice(0, 2).map((id) => crew.find((c) => c.id === id)!);
  const car = cars.find((c) => c.id === carId),
    helper = hand.find((c) => c.id === crewId);
  const plan =
    car && helper ? score(car, helper, rival, n, wall, clash, you.boost) : null;
  const enemy = score(
    rival,
    rivalCrew,
    car ?? cars[0] ?? rival,
    n,
    enemyWall,
    clash,
    ai.boost,
  );
  const advance = (bank: boolean) => {
    carPick("");
    crewPick("");
    line(false);
    commit({
      ...current,
      phase: "draw",
      you: bank ? { ...you, safe: you.safe + you.pot, pot: 0 } : you,
    });
  };
  function finish(grade: Grade) {
    if (!plan || !car || !helper) return;
    const last = n === 2;
    const theirGrade = judge(((seed * (n + 5) + 31 * n) % 281) - 140, enemy);
    const next = resolve(you, plan, grade, last);
    const bot = resolve(ai, enemy, theirGrade, last || ((seed >> n) & 1) === 0);
    const gain = next.safe + next.pot - you.safe - you.pot;
    const report =
      car.name +
      " × " +
      helper.name +
      " • " +
      grade +
      " " +
      (gain >= 0 ? "+" : "") +
      gain +
      " / Rival " +
      theirGrade +
      " " +
      (bot.safe + bot.pot - ai.safe - ai.pot);
    if (last) {
      const b = {
        ...best,
        [current.mode]: Math.max(next.safe, best[current.mode] ?? 0),
      };
      record(b);
      save(key + "best", b);
    }
    commit({
      ...current,
      cars: current.cars.filter((x) => x !== car.id),
      crew: current.crew.filter((x) => x !== helper.id),
      log: [...log, report],
      grade,
      lost: grade === "Miss" ? you.pot : 0,
      phase: last ? "finish" : "result",
      you: next,
      ai: bot,
    });
  }
  const diff =
    you.safe - ai.safe || you.perfect - ai.perfect || ai.miss - you.miss;
  return (
    <main className={s.rush}>
      {header}
      <div className={s.row}>
        <b>
          You {you.safe} <i>+{you.pot}</i>
        </b>
        <small>SAFE + LINKED</small>
        <b>
          Rival {ai.safe} <i>+{ai.pot}</i>
        </b>
      </div>
      {result ? (
        <div className={s.result} key={log.length}>
          <small>
            {route[log.length - 1].name} / {log.length} OF 3
          </small>
          <h1>
            {phase === "finish"
              ? diff > 0
                ? "Victory"
                : diff < 0
                  ? "Defeat"
                  : "Draw"
              : run.grade === "Miss"
                ? "Miss"
                : (run.grade ?? "") + " · " + you.pot + " pts"}
          </h1>
          {run.grade === "Miss" && phase !== "finish" && (
            <p>
              Miss · lost {run.lost ?? 0} linked · {you.safe} safe
            </p>
          )}
          {log.map((l, i) => (
            <p key={i}>{l}</p>
          ))}
          {phase === "finish" ? (
            <>
              <p>
                Perfects {you.perfect} · Best {best[run.mode]} · {run.mode}
              </p>
              <button className={s.go} onClick={() => begin(seed, run.mode)}>
                Rematch
              </button>
              <button onClick={() => begin(undefined, run.mode)}>
                New rival
              </button>
            </>
          ) : run.grade !== "Miss" && you.pot ? (
            <>
              <button className={s.go} onClick={() => advance(true)}>
                Bank {you.pot} → {you.safe + you.pot} safe
              </button>
              <button onClick={() => advance(false)}>
                Link for +12 · risk {you.pot}
              </button>
              <p>
                Land the next drift to keep the chain. A miss loses linked
                points.
              </p>
            </>
          ) : (
            <button className={s.go} onClick={() => advance(true)}>
              Next corner →
            </button>
          )}
          <button onClick={() => commit(null)}>Back to garage</button>
        </div>
      ) : (
        <>
          <div className={s.track} data-live={live}>
            <strong>
              0{n + 1} / {route[n].name} · {route[n].track > 0 ? "+" : ""}
              {route[n].track} track
            </strong>
            <div>
              <CarArt car={rival} index={n} />
              <CarArt car={car ?? cars[0]} index={2} />
            </div>
            <small>
              Rival · {rival.name} × {rivalCrew.name} ·{" "}
              {enemyWall ? "Wall" : "Clip"}{" "}
              {car ? "· " + enemy.clean + " Clean" : ""}
            </small>
          </div>
          {live && plan ? (
            <Gate n={n} mode={run.mode} plan={plan} done={finish} />
          ) : phase === "draw" ? (
            <button
              className={s.go}
              onClick={() => commit({ ...run, phase: "pick" })}
            >
              ▤ Draw crew · {run.crew.length - 1} left
            </button>
          ) : (
            <>
              <h2>
                {!car
                  ? "1 / Pick a car"
                  : !helper
                    ? "2 / Pair a crew card"
                    : "3 / Choose your line"}{" "}
                {you.boost > 0 && <i>+{you.boost} boost</i>}
              </h2>
              <div className={s.fan}>
                {cars.map((c) =>
                  card(c, car === c, () => carPick(c.id), skills[c.talent.id]),
                )}
              </div>
              <div className={s.row}>
                {hand.map((c) =>
                  card(
                    c,
                    helper === c,
                    () => crewPick(c.id),
                    car
                      ? (car.talent.crew === c.category ? "★ Pair · " : "") +
                          score(car, c, rival, n, wall, clash, you.boost)
                            .clean +
                          " Clean"
                      : "",
                  ),
                )}
              </div>
              {plan && (
                <>
                  <div className={s.row}>
                    {["Clip · wider", "Wall +8"].map((l, i) => (
                      <button
                        key={l}
                        aria-pressed={wall === !!i}
                        onClick={() => line(!!i)}
                      >
                        {l}
                        {enemyWall === !!i ? " ⚡" : ""}
                      </button>
                    ))}
                  </div>
                  <p>
                    {plan.receipt} {you.pot ? "· +12 link" : ""}
                  </p>
                  <small>
                    {clash ? "⚡ Contested · " : ""}Grip {plan.stats.grip} ±{plan.window}ms ·
                    Steer {plan.stats.steer} ±{plan.gold}ms
                  </small>
                  <button
                    className={s.go}
                    onClick={() =>
                      run.mode === "Untimed" ? finish("Clean") : launch(true)
                    }
                  >
                    {run.mode === "Untimed"
                      ? "Take Clean"
                      : route[run.mode === "Tap only" ? 0 : n].action}{" "}
                    · {plan.clean + (you.pot ? 12 : 0)} pts
                  </button>
                </>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
