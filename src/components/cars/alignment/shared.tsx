"use client";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { limits, type Alignment } from "@/lib/alignment";

export type Key = keyof Alignment;
export type SetValue = (key: Key, value: number) => void;

export const panel =
  "rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-5";
export const chip =
  "gx-tap min-h-10 rounded-lg px-3 text-xs font-black uppercase tracking-wide transition-colors disabled:opacity-50";
export const outline =
  "border border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200";
export const svgBox =
  "w-full touch-none select-none overflow-hidden rounded-xl bg-zinc-100 dark:bg-zinc-950";
export const tyre =
  "fill-zinc-800 stroke-zinc-950 dark:fill-zinc-950 dark:stroke-zinc-500";
export const handle = "cursor-grab touch-none";
export const hint = "text-xs text-zinc-500 dark:text-zinc-400";
export const heading = "font-black text-zinc-900 dark:text-zinc-100";

export const fmt = (n: number, unit = "°") =>
  (n > 0.04 ? "+" : n < -0.04 ? "" : "") +
  (Math.abs(n) < 0.05 ? 0 : n).toFixed(1) +
  unit;
export const deg = (r: number) => (r * 180) / Math.PI;
export const rad = (d: number) => (d * Math.PI) / 180;

/** Labels for every setting, in the order they're listed. */
export const settings: {
  key: Key;
  label: string;
  unit: string;
  group: string;
  ends?: [string, string];
  signed?: boolean;
}[] = [
  {
    key: "steeringAngle",
    label: "Steering angle (max lock)",
    unit: "°",
    group: "Steering",
  },
  {
    key: "ackermann",
    label: "Ackermann",
    unit: "%",
    group: "Steering",
    ends: ["Reverse", "Pro"],
    signed: true,
  },
  {
    key: "frontToe",
    label: "Front toe (per wheel)",
    unit: "°",
    group: "Toe",
    ends: ["Out", "In"],
    signed: true,
  },
  {
    key: "rearToe",
    label: "Rear toe (per wheel)",
    unit: "°",
    group: "Toe",
    ends: ["Out", "In"],
    signed: true,
  },
  {
    key: "frontCamber",
    label: "Front camber",
    unit: "°",
    group: "Camber & caster",
    signed: true,
  },
  {
    key: "rearCamber",
    label: "Rear camber",
    unit: "°",
    group: "Camber & caster",
    signed: true,
  },
  { key: "frontCaster", label: "Caster", unit: "°", group: "Camber & caster" },
  {
    key: "antiSquat",
    label: "Anti-squat",
    unit: "°",
    group: "Suspension",
    ends: ["Pro-squat", "Anti-squat"],
    signed: true,
  },
  {
    key: "frontShockAngle",
    label: "Front shock angle",
    unit: "°",
    group: "Suspension",
    ends: ["Upright", "Laid down"],
  },
  {
    key: "rearShockAngle",
    label: "Rear shock angle",
    unit: "°",
    group: "Suspension",
    ends: ["Upright", "Laid down"],
  },
  {
    key: "frontCamberGain",
    label: "Active camber · front (per 5 mm)",
    unit: "°",
    group: "Active geometry",
    ends: ["More negative", "Less"],
    signed: true,
  },
  {
    key: "rearCamberGain",
    label: "Active camber · rear (per 5 mm)",
    unit: "°",
    group: "Active geometry",
    ends: ["More negative", "Less"],
    signed: true,
  },
  {
    key: "frontToeGain",
    label: "Active toe · front (per 5 mm)",
    unit: "°",
    group: "Active geometry",
    ends: ["Toe-out", "Toe-in"],
    signed: true,
  },
  {
    key: "rearToeGain",
    label: "Active toe · rear (per 5 mm)",
    unit: "°",
    group: "Active geometry",
    ends: ["Toe-out", "Toe-in"],
    signed: true,
  },
];
export const meta = Object.fromEntries(
  settings.map((s) => [s.key, s]),
) as Record<Key, (typeof settings)[number]>;

export function Slider({
  k,
  a,
  set,
  onFocus,
}: {
  k: Key;
  a: Alignment;
  set: SetValue;
  onFocus?: (k: Key) => void;
}) {
  const { label, unit, ends, signed } = meta[k];
  const [min, max, step] = limits[k];
  return (
    <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300">
      <span className="flex justify-between gap-2">
        <span>{label}</span>
        <output className="tabular-nums text-zinc-900 dark:text-zinc-100">
          {signed ? fmt(a[k], unit) : a[k] + unit}
        </output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={a[k]}
        onChange={(e) => set(k, +e.target.value)}
        onFocus={() => onFocus?.(k)}
        className="mt-1 w-full accent-amber-500"
      />
      {ends && (
        <span className="flex justify-between text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
          <span>← {ends[0]}</span>
          <span>{ends[1]} →</span>
        </span>
      )}
    </label>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-zinc-100 px-2.5 py-2 dark:bg-zinc-800">
      <dt className="text-[10px] font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {label}
      </dt>
      <dd className="font-black tabular-nums text-zinc-900 dark:text-zinc-100">
        {value}
      </dd>
    </div>
  );
}

export function Toggle({
  on,
  set,
  children,
}: {
  on: boolean;
  set: (on: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => set(!on)}
      className={`${chip} ${on ? "bg-amber-500 text-black" : outline}`}
    >
      {children}
    </button>
  );
}

export function Segments<T extends string>({
  label,
  value,
  options,
  set,
}: {
  label: string;
  value: T;
  options: readonly T[];
  set: (v: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800"
    >
      {options.map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => set(k)}
          className={`${chip} min-h-8 ${value === k ? "bg-amber-500 text-black" : "text-zinc-600 dark:text-zinc-300"}`}
        >
          {k}
        </button>
      ))}
    </div>
  );
}

/** Seconds since `on` last became true, updated every animation frame. */
export function useClock(on: boolean) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!on) return;
    let frame = 0;
    const begin = performance.now();
    const tick = (now: number) => {
      setT((now - begin) / 1000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [on]);
  return t;
}

export type Point = { x: number; y: number };

/** Converts a pointer position to the SVG's own coordinates. */
export function svgPoint(e: ReactPointerEvent, svg: SVGSVGElement): Point {
  const m = svg.getScreenCTM();
  if (!m) return { x: 0, y: 0 };
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
}
const svgOf = (e: ReactPointerEvent) => {
  const el = e.currentTarget as SVGElement;
  return el instanceof SVGSVGElement ? el : el.ownerSVGElement;
};

/**
 * One draggable thing at a time. `begin` gets the starting point and returns
 * the function that turns each later pointer position into a change.
 */
export function useDrag() {
  const active = useRef<((p: Point) => void) | null>(null);
  const stop = () => {
    active.current = null;
  };
  function start(
    e: ReactPointerEvent,
    begin: (from: Point) => (p: Point) => void,
  ) {
    const svg = svgOf(e);
    if (!svg) return;
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    const from = svgPoint(e, svg);
    active.current = begin(from);
    active.current(from);
  }
  function onPointerMove(e: ReactPointerEvent) {
    const svg = svgOf(e);
    if (active.current && svg) active.current(svgPoint(e, svg));
  }
  return {
    start,
    bind: { onPointerMove, onPointerUp: stop, onPointerCancel: stop },
  };
}
