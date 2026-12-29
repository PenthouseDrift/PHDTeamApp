"use client";
import { prepare, type Resources } from "./vehicle";
import React, { useState, useEffect, useMemo, useRef } from "react";
import { controls, clear, createEngine, type Mode } from "./engine";
import {
  blocks,
  districts,
  figureEight,
  tokyoBlocks,
  tokyoStops,
} from "./city";
import { buildTrack, ARENA_TRACK, freeTrack, destinations } from "./track";
import { generateTrack, trackName } from "./track-gen";
import {
  starterIds,
  lot,
  jobs,
  restore,
  take,
  fix,
  tune,
  type Fleet,
} from "./fleet";
import { PARTS, partEffect } from "./upgrades";
import { COSMETIC_SLOTS, SLOT_BY_ID, type SlotId } from "./cosmetics";
import { starter, purchase, quote, type Item, type Profile } from "./garage";
import { credits, soundCredits } from "./credits";
import { Places } from "./Places";
import { css } from "./style";

type Props = {
  exit: () => Promise<void>;

  initial: string;
  store: (raw: string) => Promise<void>;
};

const seeds = [0, 391, 708];

export default function Run({ exit, initial, store }: Props) {
  const [fleet, setFleet] = useState(() => restore(initial));
  const [id, drive] = useState(fleet.active < 0 ? starterIds[0] : fleet.active);
  const first = fleet.active < 0,
    spec = lot[id],
    owned = !!fleet.cars[id],
    fixed = fleet.fixed[id] ?? (first ? 0 : 7);
  const [shopping, browse] = useState(first);
  const p: Profile = {
    ...(fleet.cars[id] ?? starter()),
    points: fleet.points,
    xp: fleet.xp,
  };
  function commit(next: Fleet) {
    setFleet(next);
    store(JSON.stringify(next)).catch(() => warn(true));
  }
  function chooseCar() {
    const next = take(fleet, id);
    if (next.active !== id) return;
    commit(next);
    browse(false);
    preview(null);
    part("power");
  }
  const [place, setPlace] = useState(1),
    [sound, setSound] = useState(true);
  const [seed, route] = useState(0),
    [assist, help] = useState(1);
  const [slot, part] = useState<SlotId | "power">("power");
  const [item, preview] = useState<Item | null>(null);
  const [mode, setMode] = useState<Mode>("garage");
  const input = useRef(controls()),
    [serial, restart] = useState(0);
  const [lite, setLite] = useState(false);
  const [attempt, retry] = useState(0);
  const [failed, fail] = useState(""),
    [warning, warn] = useState(false);
  const [result, report] = useState({
    xp: 0,
    points: 0,
    score: 0,
    bonus: 0,
    completed: 0,
    total: 0,
    metres: 0,
    chain: 0,
    seconds: 0,
    hits: 0,
    spins: 0,
    newBest: false,
  });
  const stage = useRef<HTMLDivElement>(null),
    state = useRef<Mode>("garage");
  const track = useMemo(
    () =>
      seed === -1
        ? freeTrack(place)
        : seed
          ? generateTrack(seed)
          : buildTrack(ARENA_TRACK),
    [seed, place],
  );
  const roam = seed === -1;
  const label = roam
    ? destinations[place]
    : seed
      ? trackName(seed)
      : "PHD Arena";
  const routeId = roam ? "place-" + place : "circuit-" + seed;
  const record = p.records?.[routeId];
  const xs = track.samples.map((t) => t.x),
    ys = track.samples.map((t) => -t.z);
  function change(m: Mode) {
    if (m === "pause") input.current.motor.silence();
    if (m === "result" || m === "garage") input.current.motor.close();
    clear(input.current);
    input.current.reset = false;
    state.current = m;
    setMode(m);
  }
  function save(next: Profile) {
    commit({
      ...fleet,
      xp: next.xp,
      points: next.points,
      cars: { ...fleet.cars, [id]: { ...next, points: 0, xp: 0 } },
    });
  }
  const finish = React.useEffectEvent((r: Omit<typeof result, "newBest">) => {
    if (state.current !== "drive") return;
    report({ ...r, newBest: r.score > (record?.score ?? 0) });
    change("result");
    save({
      ...p,
      xp: p.xp + r.xp,
      points: p.points + r.points,
      best: Math.max(r.score, p.best),
      records: {
        ...p.records,
        [routeId]: {
          score: Math.max(record?.score ?? 0, r.score),
          chain: Math.max(record?.chain ?? 0, r.chain),
          completed: Math.max(record?.completed ?? 0, r.completed),
        },
      },
    });
  });
  const body = JSON.stringify(
    item && "slot" in item ? { ...p.build, [item.slot]: item.value } : p.build,
  );
  const parts = JSON.stringify(p.parts);
  const name = spec.name;
  const [resource, loaded] = useState<Resources>();
  const assets = resource?.key === spec.body ? resource : undefined;
  useEffect(() => {
    let current = true;
    if (lite) return;
    prepare(spec.body)
      .then((r) => {
        if (current) loaded(r);
      })
      .catch((err) => {
        if (current) {
          console.error(err);
          fail("Car assets • " + String(err).slice(0, 180));
        }
      });
    return () => {
      current = false;
    };
  }, [spec.body, attempt, lite]);
  useEffect(() => {
    if (!assets && !lite) return;
    const setup = tune(id, fixed, JSON.parse(parts));
    setup.gyro *= assist;
    setup.guard *= assist;
    setup.stabiliser *= assist;
    try {
      return createEngine(
        lite ? undefined : assets,
        stage.current!,
        track,
        {
          build: { ...JSON.parse(body), body: spec.body },
          worn: !(fixed & 4),
          body: spec.color,
          glow: "#ffbc50",
          name,
          seed: String(id),
          team: "PHD",
        },
        setup,
        input.current,
        () => state.current,
        (r) => finish(r),
      );
    } catch (e) {
      console.error(e);
      queueMicrotask(() => fail("3D scene • " + String(e).slice(0, 180)));
    }
  }, [
    assets,
    track,
    body,
    parts,
    id,
    name,
    fixed,
    spec,
    assist,
    input,
    serial,
    attempt,
    lite,
  ]);
  const pause = React.useEffectEvent(() => {
    clear(input.current);
    if (state.current === "drive" || state.current === "ready") change("pause");
  });
  const keyboard = React.useEffectEvent((e: KeyboardEvent) => {
    if (state.current === "garage" || state.current === "result") return;
    if (e.code === "Escape" || e.code === "KeyP") {
      if (!e.repeat) {
        if (state.current === "pause") change("drive");
        else pause();
      }
      return;
    }
    if (state.current === "pause") return;
    if (
      [
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "KeyA",
        "KeyD",
        "KeyS",
        "KeyW",
        "Space",
      ].includes(e.code)
    ) {
      e.preventDefault();
      if (state.current === "ready") change("drive");
      input.current.keys.add(e.code);
    }
    if (e.code === "KeyC" && !e.repeat)
      input.current.close = !input.current.close;
    if (e.code === "KeyR") input.current.reset = true;
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => keyboard(e),
      up = (e: KeyboardEvent) => input.current.keys.delete(e.code),
      blur = () => pause();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", blur);
    };
  }, [input]);
  function pedal(name: string, e: React.PointerEvent<HTMLButtonElement>) {
    function read(e: React.PointerEvent<HTMLButtonElement>) {
      const rect = e.currentTarget.getBoundingClientRect();
      const value =
        name === "steer"
          ? Math.min(
              1,
              Math.max(-1, ((e.clientX - rect.left) / rect.width) * 2 - 1),
            )
          : name === "gas" || name === "brake"
            ? Math.min(
                1,
                Math.max(
                  0.15,
                  name === "gas"
                    ? (1.75 * (rect.bottom - e.clientY)) / rect.height
                    : 0.95 +
                        (rect.top + rect.height / 2 - e.clientY) / rect.height,
                ),
              )
            : 1;
      if (name === "gas")
        e.currentTarget.style.setProperty(
          "--gas-level",
          Math.round(value * 100) + "%",
        );
      input.current.touch.set(e.pointerId, { name, value });
      e.currentTarget.style.setProperty("--pct", (value + 1) * 50 + "%");
    }
    if (e.type === "pointerdown") {
      if (state.current === "ready") change("drive");
      e.currentTarget.setPointerCapture(e.pointerId);
      read(e);
    } else if (e.type === "pointermove") {
      if (input.current.touch.has(e.pointerId)) read(e);
    } else {
      input.current.touch.delete(e.pointerId);
      e.currentTarget.style.setProperty("--pct", "50%");
    }
  }
  useEffect(() => {
    const audio = input.current.motor;
    return () => audio.close();
  }, []);
  function enableAudio() {
    setSound(
      input.current.motor.start(spec.body, p.build.exhaust, () =>
        setSound(false),
      ),
    );
  }
  function start() {
    if (sound) enableAudio();
    preview(null);
    restart((x) => x + 1);
    change("ready");
  }
  const q = item && quote(p, item);
  const garage = mode === "garage";
  return (
    <div
      className={"dr " + (garage ? "garage" : "race")}
      onContextMenu={(e) => e.preventDefault()}
    >
      <style>{css}</style>
      <div
        className="scene"
        ref={stage}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (garage && e.currentTarget.hasPointerCapture(e.pointerId))
            input.current.angle += e.movementX * 0.013;
        }}
      />
      {!assets && !lite && !failed && (
        <div className="error">Preparing {name}…</div>
      )}
      {warning && <div className="error">Unable to save progress locally</div>}
      {failed ? (
        <div className="modal">
          <h2>Scene unavailable</h2>
          <p style={{ overflowWrap: "anywhere" }}>{failed}</p>
          {!lite && (
            <button
              onClick={() => {
                fail("");
                setLite(true);
              }}
            >
              Play in overhead mode
            </button>
          )}
          <button
            onClick={() => {
              fail("");
              setLite(false);
              retry((x) => x + 1);
            }}
          >
            Retry
          </button>
          <button onClick={() => exit()}>Back to games</button>
        </div>
      ) : garage ? (
        <>
          <button
            style={{ position: "absolute", top: 68, right: 14, zIndex: 5 }}
            onClick={() => {
              setLite(!lite);
              retry((x) => x + 1);
            }}
          >
            {lite ? "Try 3D" : "Overhead"}
          </button>
          <header>
            <button onClick={() => exit()}>‹ Games</button>
            <strong>
              DRIFT <em>RUN PRO</em>
            </strong>
            <span>
              {p.xp} XP · <em>{p.points} PT</em>
            </span>
          </header>
          <section>
            <small>
              {first
                ? "01 / CHOOSE ONE FREE PROJECT"
                : shopping
                  ? "DEALERSHIP  /  " + fleet.points + " PT"
                  : "MY GARAGE  /  BEST " + p.best}
            </small>
            <h2>{name}</h2>
            <p>
              {spec.feel} · {fixed === 7 ? "Restored" : "Project car"}
            </p>
            {shopping ? (
              <>
                <div className="grid lot">
                  {lot.map((car, i) =>
                    first && !starterIds.includes(i) ? null : (
                      <button
                        key={i}
                        aria-pressed={i === id}
                        className={i === id ? "active" : ""}
                        onClick={() => {
                          drive(i);
                          preview(null);
                        }}
                      >
                        <i style={{ background: car.color }} />
                        {car.name}
                        <small>
                          {first
                            ? "Starter"
                            : fleet.cars[i]
                              ? "Owned"
                              : car.price + " PT"}
                        </small>
                      </button>
                    ),
                  )}
                </div>
                <p>
                  {first
                    ? "Progress saves on this device. Your first car has tired tyres, faded paint and a worn engine. Drive it as-is, then restore it or save for another car."
                    : "Points and XP are shared across the garage. Purchased cars arrive in full working order. Your builds stay with each car."}
                </p>
                {!first && (
                  <button
                    onClick={() => {
                      drive(fleet.active);
                      browse(false);
                    }}
                  >
                    Cancel · Back to {lot[fleet.active].name}
                  </button>
                )}
              </>
            ) : (
              <>
                <div className="line">
                  <button
                    className={!roam ? "go" : ""}
                    aria-pressed={!roam}
                    onClick={() => route(roam ? 0 : seed)}
                  >
                    Timed circuit
                  </button>
                  <button
                    className={roam ? "go" : ""}
                    aria-pressed={roam}
                    onClick={() => route(-1)}
                  >
                    Free roam
                  </button>
                </div>
                {roam && <Places place={place} select={setPlace} />}
                <div className="line">
                  {!roam && (
                    <select
                      aria-label="Circuit"
                      value={seed}
                      onChange={(e) => route(+e.target.value)}
                    >
                      {seeds.map((s) => (
                        <option key={s} value={s}>
                          {s ? trackName(s) : "PHD Arena"}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    aria-label="Steering assistance"
                    value={assist}
                    onChange={(e) => help(+e.target.value)}
                  >
                    <option value={1}>Assisted</option>
                    <option value={0.45}>Sport</option>
                    <option value={0}>Manual steering</option>
                  </select>
                </div>
                <div className="record">
                  <span>
                    {roam
                      ? "Untimed · " +
                        (record?.completed ?? 0) +
                        "/3 challenges"
                      : track.def.laps +
                        " laps · " +
                        Math.round(track.length) +
                        " m / lap"}
                  </span>
                  <span>
                    Best <em>{record?.score ?? 0}</em>
                  </span>
                </div>
                <div className="line">
                  <button
                    className="buy"
                    onClick={() => {
                      preview(null);
                      browse(true);
                    }}
                  >
                    Switch car / Dealership →
                  </button>
                </div>
                {fixed !== 7 && (
                  <details open>
                    <summary>
                      Restoration ·{" "}
                      {jobs.filter((_, i) => fixed & (1 << i)).length}/3
                    </summary>
                    {jobs.map((job, i) => (
                      <button
                        className="job"
                        key={job.title}
                        disabled={!!(fixed & (1 << i)) || p.points < job.cost}
                        onClick={() => commit(fix(fleet, i))}
                      >
                        <span>
                          {job.title}
                          <small>{job.detail}</small>
                        </span>
                        <em>{fixed & (1 << i) ? "Done" : job.cost + " PT"}</em>
                      </button>
                    ))}
                  </details>
                )}
                <nav>
                  {["Performance", "Style"].map((n, i) => (
                    <button
                      key={n}
                      className={(slot === "power") === (i === 0) ? "on" : ""}
                      onClick={() => {
                        part(i ? "paint" : "power");
                        preview(null);
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </nav>
                {slot === "power" ? (
                  <div className="grid">
                    {PARTS.map((a) => (
                      <button
                        key={a.id}
                        className={
                          item && "part" in item && item.part === a.id
                            ? "active"
                            : ""
                        }
                        onClick={() => preview({ part: a.id })}
                      >
                        {a.name} · {p.parts[a.id]}/5
                        <small>
                          {partEffect(a.id, spec.stats, p.parts, (levels) =>
                            tune(id, fixed, levels),
                          )}
                        </small>
                      </button>
                    ))}
                  </div>
                ) : (
                  <>
                    <select
                      aria-label="Style category"
                      value={slot}
                      onChange={(e) => {
                        part(e.target.value as SlotId);
                        preview(null);
                      }}
                    >
                      {COSMETIC_SLOTS.filter((s) =>
                        [
                          "wing",
                          "frontBumper",
                          "skirts",
                          "rearBumper",
                          "exhaust",
                          "tips",
                          "roof",
                          "paint",
                          "camber",
                          "rideHeight",
                          "finish",
                          "tint",
                          "rimColour",
                          "underglow",
                          "smoke",
                          "livery",
                        ].includes(s.id),
                      ).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.group} / {s.name}
                        </option>
                      ))}
                    </select>
                    <div className="choices">
                      {SLOT_BY_ID[slot].options
                        .filter(
                          (o) =>
                            o.id !== "missile" &&
                            !(
                              slot === "roof" &&
                              ![
                                "none",
                                "rack",
                                "box",
                                "touring",
                                "scoop",
                              ].includes(o.id)
                            ) &&
                            !(slot === "exhaust" && o.id === "hood") &&
                            (slot !== "livery" ||
                              ["stock", "none", "twotone", "checker"].includes(
                                o.id,
                              )),
                        )
                        .map((o) => (
                          <button
                            key={o.id}
                            className={
                              item && "slot" in item && item.value === o.id
                                ? "active"
                                : ""
                            }
                            onClick={() => {
                              input.current.angle =
                                [
                                  "wing",
                                  "rearBumper",
                                  "exhaust",
                                  "tips",
                                ].includes(slot) &&
                                o.id !== "side" &&
                                !(slot === "tips" && p.build.exhaust === "side")
                                  ? -1.05
                                  : [
                                        "skirts",
                                        "camber",
                                        "rideHeight",
                                        "rimColour",
                                        "exhaust",
                                        "tips",
                                      ].includes(slot)
                                    ? 0.15
                                    : 1.04;
                              preview({ slot, value: o.id });
                            }}
                          >
                            {o.swatch && (
                              <i style={{ backgroundColor: o.swatch }} />
                            )}
                            {slot === "livery" && o.id === "stock"
                              ? "Racing stripes"
                              : o.name}
                            {p.build[slot] === o.id ? " ✓" : ""}
                          </button>
                        ))}
                    </div>
                  </>
                )}
                {item && q ? (
                  <>
                    <p>
                      {"part" in item
                        ? PARTS.find((a) => a.id === item.part)?.blurb
                        : item.slot === "smoke"
                          ? "Tyre smoke appears while drifting."
                          : "Preview only until equipped."}
                    </p>
                    <div className="line">
                      <button onClick={() => preview(null)}>Cancel</button>
                      <button
                        className="buy"
                        disabled={
                          q.installed || p.xp < q.xp || p.points < q.cost
                        }
                        onClick={() => {
                          save(purchase(p, item));
                          preview(null);
                        }}
                      >
                        {q.installed
                          ? "Installed"
                          : p.xp < q.xp
                            ? "Unlock at " + q.xp + " XP · " + q.cost + " PT"
                            : q.cost
                              ? "Buy & fit · " + q.cost + " PT"
                              : "Equip"}
                      </button>
                    </div>
                  </>
                ) : (
                  <p>
                    Drive to earn garage XP and points. Select a part to see its
                    unlock cost.
                  </p>
                )}
              </>
            )}
            <details>
              <summary>Vehicle sound credits</summary>
              <p>
                Freesound recordings edited, filtered, looped and pitch shifted.
                The Mustangs share V8 recordings. The AE86, S15, 180SX and RX-7
                use a 4A-GE loop. BMWs share an M3 track and the Skyline uses a
                six-cylinder hillclimb recording. Idle and tyre sounds are
                shared.
              </p>
              {soundCredits.map(([name, artist, num, license]) => (
                <p key={num}>
                  <a
                    href={
                      "https://freesound.org/people/" +
                      artist +
                      "/sounds/" +
                      num +
                      "/"
                    }
                  >
                    {name}
                  </a>{" "}
                  by {artist} ·{" "}
                  <a
                    href={
                      license === "CC0"
                        ? "https://creativecommons.org/publicdomain/zero/1.0/"
                        : "https://creativecommons.org/licenses/by/4.0/"
                    }
                  >
                    {license}
                  </a>
                </p>
              ))}
            </details>
            <details>
              <summary>Model & scenery credits</summary>
              <p>
                Adapted from Objaverse. Meshes optimised, re-painted and rigged
                for driving.{" "}
                <a href="https://creativecommons.org/licenses/by/4.0/">
                  CC BY 4.0
                </a>
              </p>
              {credits.map(([car, artist, url]) => (
                <p key={url}>
                  <a href={url}>{car}</a> by {artist}
                </p>
              ))}
              <p>
                BMW M4 Competition M Package by{" "}
                <a href="https://sketchfab.com/3d-models/bmw-m4-competition-m-package-5c0a2dafb1ad408d9fc9eeef9aee531b">
                  𝙎𝙍𝙏 𝙋𝙚𝙧𝙛𝙤𝙧𝙢𝙖𝙣𝙘𝙚™
                </a>{" "}
                ·{" "}
                <a href="https://creativecommons.org/licenses/by/4.0/">
                  CC BY 4.0
                </a>
                . Optimized mesh, revised wheels, paint, lights and aero. HDRI
                and asphalt by Poly Haven.
              </p>
            </details>
          </section>
          <footer>
            {shopping ? (
              <button
                className="go"
                disabled={
                  (!assets && !lite) ||
                  (!first && !owned && p.points < spec.price)
                }
                onClick={chooseCar}
              >
                {first
                  ? "Choose " + name
                  : owned
                    ? "Drive " + name
                    : p.points < spec.price
                      ? "Need " + (spec.price - p.points) + " more PT"
                      : "Buy for " + spec.price + " PT"}
              </button>
            ) : (
              <button
                className="go"
                disabled={!assets && !lite}
                onClick={start}
              >
                Drive {label} →
              </button>
            )}
          </footer>
        </>
      ) : null}
      <div className="hud" hidden={garage || !!failed}>
        <header>
          <div>
            <small>SCORE</small>
            <b data-hud="score">0</b>
          </div>
          <div>
            <small data-hud="area">{label}</small>
            <b data-hud="clock" />
          </div>
          <button onClick={() => change("pause")}>Ⅱ Pause</button>
        </header>
        <div className="tools">
          <button onClick={() => (input.current.close = !input.current.close)}>
            Cam
          </button>
          <button onClick={() => (input.current.reset = true)}>Reset</button>
        </div>
        {roam && place !== 2 ? (
          <svg
            data-hud="map"
            className="map"
            viewBox="-170 -100 340 340"
            style={{
              background: "#101921cc",
              borderRadius: 16,
              aspectRatio: "1",
              height: "auto",
              overflow: "hidden",
            }}
          >
            {place !== 1 && (
              <polyline
                points={figureEight.map((p) => p.x + "," + -p.z).join(" ")}
                stroke="#65e1ce"
                opacity=".75"
                strokeWidth="5"
                fill="none"
              />
            )}
            {(place === 1 ? tokyoBlocks : blocks).map((b, i) => (
              <rect
                key={i}
                x={b.x - b.w / 2}
                y={-b.z - b.d / 2}
                width={b.w}
                height={b.d}
                fill={b.kind === "park" ? "#3d927a" : "#71869a"}
              />
            ))}
            <path
              data-hud="dot"
              d="M0 -24 L16 16 L0 9 L-16 16 Z"
              stroke="white"
              strokeWidth="3"
              fill="#ff9420"
            />
          </svg>
        ) : (
          <svg
            className="map"
            viewBox={[
              Math.min(...xs) - 12,
              Math.min(...ys) - 12,
              Math.max(...xs) - Math.min(...xs) + 24,
              Math.max(...ys) - Math.min(...ys) + 24,
            ].join(" ")}
          >
            <polyline
              points={xs.map((x, i) => x + "," + ys[i]).join(" ")}
              fill="none"
              stroke="#fff"
              strokeWidth="5"
            />
            <circle
              data-hud="dot"
              r="8"
              fill="#ffac24"
              stroke="#111"
              strokeWidth="2"
            />
          </svg>
        )}
        {roam && (
          <div className="mission">
            <small data-hud="goal" />
            <span data-hud="objective" />
          </div>
        )}
        <div className="meter">
          <div className="dash">
            <strong data-hud="gear">1</strong>
            <div>
              <b data-hud="speed" /> <span>KM/H</span>
            </div>
            <div className="revs">
              <span data-hud="rpm" /> RPM
              <div>
                <div data-hud="revbar" />
              </div>
            </div>
          </div>
          <em data-hud="combo" />
          <div data-hud="bank" />
        </div>
        <div className="feed" data-hud="feed" />
        {mode === "ready" && (
          <div className="hint">
            <strong>{label}</strong>
            <p>WASD or arrows · Space to handbrake · C camera · R reset</p>Slide
            to steer. Hold gas to start. Slide down on gas to ease off.{" "}
            {roam
              ? "Optional challenges earn bonus score. Pause to finish."
              : "Drift through blue zones and straighten to bank."}
          </div>
        )}
        <div className="controls">
          <button
            className="steer"
            onPointerDown={(e) => pedal("steer", e)}
            onPointerMove={(e) => pedal("steer", e)}
            onLostPointerCapture={(e) => pedal("steer", e)}
            onPointerCancel={(e) => pedal("steer", e)}
            onPointerUp={(e) => pedal("steer", e)}
          >
            ‹　 STEER　 ›
          </button>
          <div>
            <button
              onPointerDown={(e) => pedal("hand", e)}
              onPointerMove={(e) => pedal("hand", e)}
              onLostPointerCapture={(e) => pedal("hand", e)}
              onPointerCancel={(e) => pedal("hand", e)}
              onPointerUp={(e) => pedal("hand", e)}
            >
              E-BRAKE
            </button>
            <button
              onPointerDown={(e) => pedal("brake", e)}
              onPointerMove={(e) => pedal("brake", e)}
              onLostPointerCapture={(e) => pedal("brake", e)}
              onPointerCancel={(e) => pedal("brake", e)}
              onPointerUp={(e) => pedal("brake", e)}
            >
              BRAKE
              <br /> REV
            </button>
            <button
              className="gas"
              onPointerDown={(e) => pedal("gas", e)}
              onPointerMove={(e) => pedal("gas", e)}
              onLostPointerCapture={(e) => pedal("gas", e)}
              onPointerCancel={(e) => pedal("gas", e)}
              onPointerUp={(e) => pedal("gas", e)}
            >
              GAS
            </button>
          </div>
        </div>
        {mode === "drive" && (
          <button className="end" onClick={() => change("pause")}>
            End run
          </button>
        )}
        {mode === "pause" && (
          <div className="modal">
            <h2>Paused</h2>
            <button
              aria-pressed={sound}
              onClick={() => {
                if (sound) {
                  input.current.motor.close();
                  setSound(false);
                } else enableAudio();
              }}
            >
              Sound · {sound ? "On" : "Off"}
            </button>
            {roam && place !== 2 && (
              <select
                aria-label="Fast travel"
                value=""
                onChange={(e) => {
                  input.current.destination = Number(e.target.value);
                  change("drive");
                  input.current.reset = true;
                }}
              >
                <option disabled value="">
                  Fast travel · clears active combo
                </option>
                {(place === 1 ? tokyoStops : districts).map((d, i) => (
                  <option key={d.name} value={i}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
            <button className="go" onClick={() => change("drive")}>
              Resume
            </button>
            <button onClick={() => finishPaused()}>Bank score & finish</button>
            <button onClick={start}>Restart without rewards</button>
          </div>
        )}
        {mode === "result" && (
          <div className="modal">
            <small>
              {label} {result.newBest ? " · NEW PERSONAL BEST" : ""}
            </small>
            <h2>{result.score.toLocaleString()} drift score</h2>
            <strong>
              +{result.xp} XP　 +{result.points} PT
            </strong>
            <div className="summary">
              <div>
                <small>Distance</small>
                {result.metres.toLocaleString()} m
              </div>
              <div>
                <small>Best chain</small>
                {result.chain.toLocaleString()}
              </div>
              <div>
                <small>Drive time</small>
                {Math.floor(result.seconds / 60)}:
                {String(result.seconds % 60).padStart(2, "0")}
              </div>
              <div>
                <small>Hits / spins</small>
                {result.hits} / {result.spins}
              </div>
            </div>
            {roam && (
              <div className="record">
                <span>
                  {result.completed}/{result.total} challenges
                </span>
                <em>+{result.bonus} included</em>
              </div>
            )}
            <button className="go" onClick={() => change("garage")}>
              Garage →
            </button>
            <button onClick={start}>Drive again</button>
          </div>
        )}
      </div>
    </div>
  );
  function finishPaused() {
    input.current.finish = true;
    change("drive");
  }
}
