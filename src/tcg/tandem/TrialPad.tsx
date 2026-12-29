import { useEffect, useRef, useState } from "react";
import { buzz } from "../ui/feedback";
import { timingBonus } from "./engine";
import { completion, instructions, reaction, settings, type Trial } from "./trials";
import s from "./game.module.css";

export function TrialPad({
  trial,
  seed,
  level,
  finish,
  label,
}: {
  trial: Trial;
  seed: number;
  level: number;
  finish: (points: 0 | 2 | 4) => void;
  label: string;
}) {
  const { count, sequence, aim, width, duration, wait } = settings(trial, level, seed);
  const [hits, setHits] = useState(0),
    [errors, setErrors] = useState(0),
    [green, setGreen] = useState(false),
    [held, setHeld] = useState(false);
  const stats = useRef({ hits: 0, errors: 0, start: 0, held: 0, green: 0, p: 0, scale: 1 });
  const meter = useRef<HTMLDivElement>(null),
    pad = useRef<HTMLDivElement>(null);
  const done = useRef(finish);
  useEffect(() => {
    done.current = finish;
  }, [finish]);
  const gauge = trial === "brake" || trial === "apex";
  useEffect(() => {
    const state = stats.current;
    state.scale = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1.6 : 1;
    pad.current?.querySelector("button")?.focus({ preventScroll: true });
    let frame = 0;
    function tick(time: number) {
      if (!state.start) state.start = time;
      const elapsed = (time - state.start) / state.scale;
      if (trial === "launch" && !state.green && elapsed >= wait) {
        state.green = time;
        setGreen(true);
      }
      const p =
        trial === "brake"
          ? state.held
            ? Math.max(0, time - state.held) / state.scale / duration
            : 0
          : trial === "launch"
            ? Math.max(0, elapsed - wait) / duration
            : elapsed / duration;
      state.p = p;
      if (meter.current) {
        if (gauge) meter.current.style.left = 100 * p + "%";
        else meter.current.style.transform = "scaleX(" + Math.max(0, 1 - p) + ")";
      }
      if (p >= 1 || (trial === "brake" && !state.held && elapsed > 3300)) {
        done.current(gauge || trial === "launch" ? 0 : completion(state.hits, count, 1, state.errors));
        return;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [count, duration, gauge, trial, wait]);
  function press(value = 0) {
    const state = stats.current;
    if (trial === "launch") return finish(state.green ? reaction(state.p * duration, level) : 0);
    if (gauge) return finish(timingBonus(((state.p - aim) * 0.17) / width));
    if ((trial === "clip" && value !== state.hits + 1) || (trial === "shift" && value !== sequence[state.hits])) {
      buzz(50);
      setErrors(++state.errors);
      if (state.errors >= 2) finish(0);
      return;
    }
    buzz(8);
    setHits(++state.hits);
    if (state.hits === count) finish(completion(count, count, state.p, state.errors));
  }
  function hold() {
    if (!stats.current.held) {
      stats.current.held = performance.now();
      setHeld(true);
      buzz(10);
    }
  }
  const action =
    trial === "brake"
      ? held
        ? "Release!"
        : "Hold brake"
      : trial === "launch"
        ? green
          ? "GO!"
          : "Wait…"
        : trial === "turbo"
          ? "BOOST × " + (count - hits)
          : "TAP";
  return (
    <div ref={pad} className={s.apex}>
      <small>{label} · Good +2 · Perfect +4</small>
      <strong>{instructions[trial]}</strong>
      {gauge ? (
        <div className={s.gauge}>
          <i style={{ left: (aim - width) * 100 + "%", width: width * 200 + "%" }} />
          <div ref={meter} />
        </div>
      ) : (
        <div className={s.timer}>
          <div ref={meter} />
        </div>
      )}
      {trial === "clip" ? (
        <div className={s.gates}>
          {sequence.map((value) => (
            <button key={value} disabled={value <= hits} onClick={() => press(value)}>
              {value <= hits ? "✓" : value}
            </button>
          ))}
        </div>
      ) : trial === "shift" ? (
        <>
          <div className={s.arrows}>
            {sequence.map((dir, i) => (
              <b key={i} data-current={i === hits}>
                {i < hits ? "✓" : dir ? "→" : "←"}
              </b>
            ))}
          </div>
          <div className={s.levels}>
            <button onClick={() => press(0)}>←</button>
            <button onClick={() => press(1)}>→</button>
          </div>
        </>
      ) : (
        <button
          className={s.pad}
          data-state={trial === "launch" ? (green ? "go" : "wait") : "normal"}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if (trial === "brake") {
              e.currentTarget.setPointerCapture(e.pointerId);
              hold();
            } else press();
          }}
          onPointerUp={(e) => {
            if (trial === "brake" && e.currentTarget.hasPointerCapture(e.pointerId)) press();
          }}
          onPointerCancel={() => {
            if (trial === "brake") finish(0);
          }}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              if (!e.repeat) {
                if (trial === "brake") hold();
                else press();
              }
            }
          }}
          onKeyUp={(e) => {
            if (trial === "brake" && (e.key === " " || e.key === "Enter")) press();
          }}
          onClick={(e) => {
            if (e.detail === 0) {
              if (trial === "brake" && !held) hold();
              else press();
            }
          }}
        >
          {action}
        </button>
      )}
      {(trial === "shift" || trial === "clip") && (
        <small role="status">{errors ? "One more mistake ends the combo" : hits + " / " + count}</small>
      )}
    </div>
  );
}
