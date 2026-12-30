"use client";
import {
  useMemo,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { useBottomChromeHeight } from "../ui/useBottomChrome";
import type { MemberCard } from "@/lib/card-roll";
import { abilityTier } from "../car-abilities";
import { buildPool, power, type Car, type Support } from "./deck";
import { Face, CrewArt } from "./Garage";
import { CarArt } from "./Art";
import {
  bank,
  bankValue,
  begin,
  calm,
  crewCategory,
  crewMoves,
  ghost,
  heatRange,
  nextHeat,
  push,
  pushValue,
  spinChance,
  talentText,
  playCrew,
  type Show,
} from "./smokeRules";
import s from "./smoke.module.css";

const academy = buildPool([]);
const academyCrew = academy.supports.filter((c) => c.kind === "Crew");
const nerves = [
  { name: "Careful", nerve: 0.08 },
  { name: "Steady", nerve: 0.15 },
  { name: "Wild", nerve: 0.25 },
];
type Mode = "daily" | "practice";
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
function today() {
  const d = new Date();
  return (
    d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate()
  );
}
function rivalFor(seed: number) {
  const car = academy.cars[seed % academy.cars.length];
  const crew = [
    academyCrew[seed % academyCrew.length],
    academyCrew[(seed + 1) % academyCrew.length],
  ];
  const style = nerves[Math.floor(seed / 7) % nerves.length];
  return { car, crew, style };
}

// localStorage holds the best scores and setup, so render only after the client mounts.
export function SmokeShow(props: { cards: MemberCard[]; userId: string }) {
  const mounted = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  return mounted ? <Game {...props} /> : <main className={s.smoke} />;
}

function Game({ cards, userId }: { cards: MemberCard[]; userId: string }) {
  const pool = useMemo(() => buildPool(cards), [cards]);
  const crew = useMemo(
    () => pool.supports.filter((c) => c.kind === "Crew"),
    [pool],
  );
  const key = "smoke-show-v1:" + userId;
  const [setup, setSetup] = useState(() => {
    const saved = read<{ car: string; crew: string[] }>(key + ":setup", {
      car: "",
      crew: [],
    });
    const car = pool.cars.some((c) => c.id === saved.car)
      ? saved.car
      : (pool.cars[0]?.id ?? "");
    const picked = saved.crew
      .filter((id) => crew.some((c) => c.id === id))
      .slice(0, 2);
    return {
      car,
      crew: picked.length === 2 ? picked : crew.slice(0, 2).map((c) => c.id),
    };
  });
  const [best, setBest] = useState<Record<string, number>>(() =>
    read(key + ":best", {}),
  );
  const [mode, setMode] = useState<Mode>("daily");
  const [practiceSeed, setPracticeSeed] = useState(() =>
    Math.floor(Math.random() * 1e6),
  );
  const [show, setShow] = useState<Show | null>(null);
  // The app's tab bar is fixed to the bottom on phones; keep our controls above it.
  const chrome = useBottomChromeHeight();
  const frame = { "--chrome": chrome + "px" } as CSSProperties;

  const seed = mode === "daily" ? today() : practiceSeed;
  const car = pool.cars.find((c) => c.id === setup.car) ?? pool.cars[0];
  const helpers = setup.crew
    .map((id) => crew.find((c) => c.id === id))
    .filter((c): c is Support => !!c);
  const rival = rivalFor(seed);
  const target = useMemo(
    () =>
      ghost(
        rival.car,
        rival.crew,
        seed + 101,
        rival.style.nerve,
        car ? power(car) : 0,
      ).score,
    [rival.car, rival.crew, rival.style.nerve, seed, car],
  );
  const bestKey = mode === "daily" ? "daily:" + seed : "practice";

  function start(at = seed) {
    if (!car || helpers.length !== 2) return;
    save(key + ":setup", setup);
    // The seed fixes the rival and its target; your own heat and spin rolls are fresh every attempt,
    // so retrying the daily is a new drift against the same score rather than a replay.
    const rolls = Math.floor(Math.random() * 2 ** 31);
    setShow(begin(car, helpers, rolls, power(rivalFor(at).car)));
  }
  // Daily keeps the same rival all day; practice deals a new rival each go.
  function again() {
    if (mode === "daily") return start();
    const next = Math.floor(Math.random() * 1e6);
    setPracticeSeed(next);
    start(next);
  }
  function update(next: Show) {
    if (next.over && !show?.over) {
      const b = {
        ...best,
        [bestKey]: Math.max(best[bestKey] ?? 0, next.score),
      };
      setBest(b);
      save(key + ":best", b);
    }
    setShow(next);
  }
  const header = (
    <header className={s.top}>
      <a href="/cards?tab=play">← Play</a>
      <b>
        SMOKE <i>SHOW</i>
      </b>
      <small>PRIVATE</small>
    </header>
  );

  if (!show || !car) {
    return (
      <main className={s.smoke} style={frame}>
        {header}
        <section className={s.hero}>
          <small>
            {mode === "daily" ? "DAILY DRIFT · " + seed : "PRACTICE"}
          </small>
          <h1>
            SMOKE
            <br />
            <i>SHOW</i>
          </h1>
          <p>Push for more angle. Bank before you spin.</p>
        </section>
        <div className={s.row} role="group" aria-label="Mode">
          {(["daily", "practice"] as const).map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {m === "daily" ? "Daily" : "Practice"}
            </button>
          ))}
        </div>
        <div className={s.rival}>
          <span>
            <small>RIVAL · {rival.style.name.toUpperCase()}</small>
            <b>{rival.car.name}</b>
          </span>
          <span>
            <small>TO BEAT</small>
            <b className={s.big}>{target}</b>
          </span>
        </div>
        <h2>Your car</h2>
        <div className={s.grid}>
          {pool.cars.map((c) => (
            <CarCard
              key={c.id}
              car={c}
              selected={c.id === car.id}
              onClick={() => setSetup({ ...setup, car: c.id })}
            />
          ))}
        </div>
        <h2>
          Crew{" "}
          <small>{helpers.length}/2 · each one is used once mid-drift</small>
        </h2>
        <div className={s.grid}>
          {crew.map((c) => {
            const on = setup.crew.includes(c.id);
            return (
              <CrewCard
                key={c.id}
                crew={c}
                selected={on}
                onClick={() =>
                  setSetup({
                    ...setup,
                    crew: on
                      ? setup.crew.filter((id) => id !== c.id)
                      : [...setup.crew, c.id].slice(-2),
                  })
                }
              />
            );
          })}
        </div>
        {createPortal(
          <div className={s.dock} style={{ bottom: chrome + 8 }}>
            <small>
              Best {best[bestKey] ?? 0}
              {mode === "practice" && (
                <>
                  {" · "}
                  <button
                    className={s.link}
                    onClick={() =>
                      setPracticeSeed(Math.floor(Math.random() * 1e6))
                    }
                  >
                    New rival
                  </button>
                </>
              )}
            </small>
            <button
              className={s.go}
              disabled={helpers.length !== 2}
              onClick={() => start()}
            >
              Start drift →
            </button>
          </div>,
          // Drawn on the body: the page sits inside pull-to-refresh, whose transform would stop a fixed bar pinning.
          document.body,
        )}
      </main>
    );
  }

  const [lo, hi] = heatRange(show);
  const chance = Math.round(spinChance(show) * 100);
  const value = pushValue(show);
  const total = show.over ? show.score : bankValue(show);
  const angle = Math.min(48, show.push * 7);
  const pct = (h: number) =>
    Math.max(0, Math.min(100, (h / show.limit) * 100)) + "%";
  const won = show.over && show.score > target;
  return (
    <main className={s.smoke} style={frame} data-playing>
      {header}
      <div className={s.rival}>
        <span>
          <small>RIVAL {rival.car.name}</small>
          <b>{target}</b>
        </span>
        <span>
          <small>{show.over ? "FINAL" : "IF YOU BANK"}</small>
          <b className={s.big} data-ahead={total > target}>
            {total}
          </b>
        </span>
      </div>
      <section
        className={s.stage}
        data-state={show.over ?? "live"}
        data-hot={show.heat >= show.limit * 0.7}
      >
        <div
          className={s.car}
          style={{ transform: "rotate(" + -angle + "deg)" }}
          key={show.push}
        >
          <CarArt car={car} index={0} />
        </div>
        {Array.from({ length: Math.min(show.push, 10) }, (_, i) => (
          <span
            key={i}
            className={s.puff}
            style={{ left: 8 + i * 6 + "%", animationDelay: i * 0.12 + "s" }}
          />
        ))}
        <strong className={s.callout} key={show.last + show.push}>
          {show.last || "Launch +" + show.launch}
        </strong>
      </section>
      <div
        className={s.heat}
        aria-label={"Heat " + show.heat + " of " + show.limit}
      >
        <span className={s.calm} style={{ width: pct(calm(show)) }} />
        <span className={s.fill} style={{ width: pct(show.heat) }} />
        {!show.over && (
          <span
            className={s.risk}
            style={{
              left: pct(show.heat + (show.peek ? nextHeat(show) : lo)),
              width: show.peek ? "3px" : "calc(" + pct(hi - lo) + " + 3px)",
            }}
          />
        )}
        <small>
          Heat {Math.min(show.heat, show.limit)} / {show.limit}
          {show.net && " · 🛟 net ready"}
        </small>
      </div>
      {show.over ? (
        <section className={s.result}>
          <h1>
            {show.over === "spun"
              ? "Spun out"
              : won
                ? "You win"
                : show.score === target
                  ? "Draw"
                  : "Not enough"}
          </h1>
          <p>
            {show.push} pushes ·{" "}
            {show.over === "spun"
              ? "kept launch " + show.launch
              : "banked " + show.score}{" "}
            · rival {target} · best {best[bestKey] ?? show.score}
          </p>
          <button className={s.go} onClick={again}>
            Go again
          </button>
          <div className={s.row}>
            {mode === "practice" && (
              <button
                onClick={() => {
                  setPracticeSeed(Math.floor(Math.random() * 1e6));
                  setShow(null);
                }}
              >
                New rival
              </button>
            )}
            <button onClick={() => setShow(null)}>Change car</button>
          </div>
        </section>
      ) : (
        <div className={s.controls}>
          <div className={s.row}>
            <button className={s.push} onClick={() => update(push(show))}>
              PUSH +{value}
              <small>
                {show.peek
                  ? "heat +" + nextHeat(show)
                  : "heat +" + lo + "–" + hi}{" "}
                · {chance}% spin
              </small>
            </button>
            <button
              className={s.bank}
              disabled={!show.push}
              onClick={() => update(bank(show))}
            >
              BANK
              <small>{show.push ? total : "push first"}</small>
            </button>
          </div>
          <div className={s.row}>
            {show.crew.map((c, i) => (
              <button
                key={c.id}
                className={s.crew}
                disabled={c.used}
                onClick={() => update(playCrew(show, i))}
              >
                {crewMoves[c.category].name}
                <small>{c.used ? "used" : crewMoves[c.category].text}</small>
              </button>
            ))}
          </div>
          <small className={s.talent}>
            {car.talent.name} T{show.tier} ·{" "}
            {talentText[show.talent]?.(show.tier - 1)}
          </small>
        </div>
      )}
    </main>
  );
}

function CarCard({
  car,
  selected,
  onClick,
}: {
  car: Car;
  selected: boolean;
  onClick: () => void;
}) {
  const tier = abilityTier(car.source);
  const { drift, accel, grip, steer } = car.stats;
  return (
    <button className={s.card} aria-pressed={selected} onClick={onClick}>
      <div className={s.face}>
        <Face car={car} />
      </div>
      <strong>{car.name}</strong>
      <small>
        {car.talent.name} T{tier}
      </small>
      <small>{talentText[car.talent.id]?.(tier - 1)}</small>
      <small className={s.stats}>
        Pts {8 + Math.floor(drift / 2)} · Launch {accel} · Limit {80 + grip} ·
        Swing {Math.max(6, 34 - steer)}
      </small>
      {car.loan && <em>Loaner</em>}
    </button>
  );
}
function CrewCard({
  crew,
  selected,
  onClick,
}: {
  crew: Support;
  selected: boolean;
  onClick: () => void;
}) {
  const move = crewMoves[crewCategory(crew)];
  return (
    <button className={s.card} aria-pressed={selected} onClick={onClick}>
      <CrewArt crew={crew} />
      <strong>{crew.name}</strong>
      <small>{move.name}</small>
      <small>{move.text}</small>
      {crew.loan && <em>Loaner</em>}
    </button>
  );
}
