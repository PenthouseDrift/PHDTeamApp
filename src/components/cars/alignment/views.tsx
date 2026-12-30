"use client";
import { useState } from "react";
import {
  chassis,
  chassisState,
  frontWheels,
  benchWheels,
  rearAlignment,
  type Corners,
  shockMount,
  shockRatio,
  squat,
  still,
  turnCentres,
  type Alignment,
} from "@/lib/alignment";
import {
  deg,
  fmt,
  handle,
  hint,
  rad,
  Stat,
  svgBox,
  Toggle,
  tyre,
  useClock,
  useDrag,
  type SetValue,
} from "./shared";

type Lesson = { a: Alignment; set: SetValue };

/** Draw above the opaque tyre. Pointer events stay on the draggable part. */
function Centre({
  x,
  y,
  top,
  bottom = top,
  angle = 0,
  reference = 0,
  colour = "#57eee0",
}: {
  x: number;
  y: number;
  top: number;
  bottom?: number;
  angle?: number;
  reference?: number;
  colour?: string;
}) {
  return (
    <g
      pointerEvents="none"
      aria-hidden="true"
      transform={`translate(${x} ${y})`}
      strokeLinecap="round"
    >
      <path
        d={`M0 ${-top} V${bottom}`}
        transform={`rotate(${angle})`}
        stroke={colour}
        strokeWidth={4}
      />
      <path
        d={`M0 ${-top} V${bottom}`}
        transform={`rotate(${reference})`}
        stroke="#fff"
        strokeDasharray="0.2 5.5"
        strokeWidth={2.8}
      />
    </g>
  );
}

// ─── Steering & Ackermann ──────────────────────────────────────────────────

export function SteeringLesson({ a, set }: Lesson) {
  const [manual, setManual] = useState(0.55);
  const [sweep, setSweep] = useState(false);
  const t = useClock(sweep);
  const input = sweep
    ? Math.sin(t * Math.PI * 0.5 + Math.asin(manual))
    : manual;
  const stop = (v: number) => {
    setSweep(false);
    setManual(v);
  };
  const wheels = frontWheels(a, input);
  const centres = turnCentres(wheels.steer);
  const [inside, outside] =
    input >= 0
      ? [wheels.steer.left, wheels.steer.right]
      : [wheels.steer.right, wheels.steer.left];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Toggle
          on={sweep}
          set={(on) => {
            if (!on) setManual(input);
            setSweep(on);
          }}
        >
          {sweep ? "❚❚ Stop sweep" : "▶ Sweep steering"}
        </Toggle>
      </div>
      <SteeringView
        a={a}
        input={input}
        wheels={wheels}
        centres={centres}
        onSteer={stop}
        onToe={(v) => set("rearToe", v)}
      />
      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300">
        Steering input · {Math.abs(Math.round(input * 100))}%{" "}
        {input > 0.01 ? "left" : input < -0.01 ? "right" : ""}
        <input
          type="range"
          min={-100}
          max={100}
          value={Math.round(input * 100)}
          onChange={(e) => stop(+e.target.value / 100)}
          className="mt-1 w-full accent-amber-500"
        />
      </label>
      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <Stat label="Left wheel" value={fmt(wheels.steer.left)} />
        <Stat label="Right wheel" value={fmt(wheels.steer.right)} />
        <Stat
          label="Inside − outside"
          value={
            Math.abs(input) < 0.01
              ? fmt(0)
              : fmt(Math.abs(inside) - Math.abs(outside))
          }
        />
        <Stat
          label="Turn centre gap"
          value={
            centres.left === null || centres.right === null
              ? "—"
              : Math.abs(centres.left - centres.right) > 9999
                ? "> 10 m"
                : Math.round(Math.abs(centres.left - centres.right)) + " mm"
          }
        />
      </dl>
      <p className={hint}>
        Drag a front wheel sideways to steer. The dashed lines run along each
        front wheel&apos;s axle. Where they cross the rear axle line is the
        point that wheel wants to turn around. When the points split, one wheel
        scrubs against the other.
      </p>
    </>
  );
}

function SteeringView({
  a,
  input,
  wheels,
  centres,
  onSteer,
  onToe,
}: {
  a: Alignment;
  input: number;
  wheels: ReturnType<typeof frontWheels>;
  centres: ReturnType<typeof turnCentres>;
  onSteer: (input: number) => void;
  onToe: (toe: number) => void;
}) {
  const drag = useDrag();
  // 1 SVG unit = 1 mm. The car's nose points up.
  const cx = 200,
    rearY = 380,
    frontY = rearY - chassis.wheelbase,
    half = chassis.track / 2;
  const toSvg = (x: number) => cx + x;
  // Each front wheel's axle line, through its hub and out to both edges.
  // Steering angles are counter-clockwise, so in SVG (y down) the axle direction is (cos, -sin).
  const axis = (x: number, steer: number, colour: string) => {
    const dx = Math.cos(rad(steer)) * 900,
      dy = -Math.sin(rad(steer)) * 900;
    return (
      <line
        x1={toSvg(x) - dx}
        y1={frontY - dy}
        x2={toSvg(x) + dx}
        y2={frontY + dy}
        className={colour}
      />
    );
  };
  return (
    <svg
      viewBox="0 0 400 470"
      role="img"
      aria-label={`Top view. Left front wheel ${wheels.steer.left.toFixed(1)} degrees, right front ${wheels.steer.right.toFixed(1)} degrees.`}
      className={svgBox}
      {...drag.bind}
    >
      <Grid w={400} h={470} />
      <line
        x1="-2000"
        y1={rearY}
        x2="2400"
        y2={rearY}
        className="stroke-zinc-400 dark:stroke-zinc-600"
        strokeDasharray="4 4"
      />
      <Car cx={cx} frontY={frontY} rearY={rearY} half={half} />
      <g strokeWidth="1.5" strokeDasharray="6 4">
        {axis(-half, wheels.steer.left, "stroke-amber-500")}
        {axis(half, wheels.steer.right, "stroke-sky-500")}
      </g>
      {[centres.left, centres.right].map((c, i) => {
        if (c === null) return null;
        const colour = i ? "fill-sky-500" : "fill-amber-500";
        const x = toSvg(c);
        if (x >= 0 && x <= 400)
          return <circle key={i} cx={x} cy={rearY} r="5" className={colour} />;
        // Off the drawing: point to it from the edge and say how far out it is.
        const left = x < 0,
          edge = left ? 6 : 394,
          y = rearY + (i ? 70 : 54);
        const far =
          Math.abs(c) > 9999 ? "> 10 m" : Math.round(Math.abs(c)) + " mm";
        return (
          <g key={i} className={colour}>
            <path
              d={left ? `M${edge} ${y}l10 -6v12z` : `M${edge} ${y}l-10 -6v12z`}
            />
            <text
              x={left ? edge + 14 : edge - 14}
              y={y + 4}
              textAnchor={left ? "start" : "end"}
              className={`${colour} text-[11px] font-bold`}
            >
              {i ? "R" : "L"} centre {far}
            </text>
          </g>
        );
      })}
      {(
        [
          [-half, wheels.steer.left, "L"],
          [half, wheels.steer.right, "R"],
        ] as const
      ).map(([x, steer, name]) => (
        <Wheel
          key={name}
          x={toSvg(x)}
          y={frontY}
          angle={-steer}
          mark="stroke-amber-500"
          onPointerDown={(e) =>
            drag.start(
              e,
              (from) => (p) =>
                onSteer(Math.max(-1, Math.min(1, input - (p.x - from.x) / 90))),
            )
          }
        />
      ))}
      {(
        [
          [-half, a.rearToe, 1],
          [half, -a.rearToe, -1],
        ] as const
      ).map(([x, angle, side]) => (
        <Wheel
          key={x}
          x={toSvg(x)}
          y={rearY}
          angle={angle}
          mark="stroke-sky-500"
          onPointerDown={(e) =>
            drag.start(
              e,
              () => (p) =>
                onToe(
                  side *
                    deg(Math.atan2(p.x - toSvg(x), -Math.min(-8, p.y - rearY))),
                ),
            )
          }
        />
      ))}
    </svg>
  );
}

// ─── Toe ──────────────────────────────────────────────────────────────────

export function ToeLesson({
  a,
  set,
  axle = "front",
}: Lesson & { axle?: "front" | "rear" }) {
  const [big, setBig] = useState(true),
    [play, animate] = useState(false);
  const t = useClock(play),
    drag = useDrag();
  const front = axle === "front",
    key = front ? "frontToe" : "rearToe",
    toe = a[key],
    ex = big ? 4 : 1;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Toggle on={play} set={animate}>
          {play ? "Pause" : "▶ Roll forward"}
        </Toggle>
        <Toggle on={big} set={setBig}>
          Magnify ×4
        </Toggle>
      </div>
      <svg
        viewBox="0 0 400 250"
        className={svgBox}
        role="img"
        aria-label={axle + " toe " + fmt(toe) + " per wheel"}
        {...drag.bind}
      >
        <Grid w={400} h={250} />
        <path
          d="M200 30V230 M28 0V250M372 0V250"
          stroke="#94a3b8"
          strokeDasharray="12 12"
          strokeDashoffset={(t * 100) % 24}
        />
        <rect x="151" y="120" width="98" height="89" rx="14" fill="#374151" />
        <path d="M86 161H314" stroke="#71717a" strokeWidth="9" />
        <text
          x="200"
          y="23"
          textAnchor="middle"
          className="fill-zinc-500 text-xs font-black"
        >
          ↑ FORWARD
        </text>
        <text x="200" y="149" fill="white" textAnchor="middle" fontSize="12">
          {axle.toUpperCase()}
        </text>
        <text
          x="200"
          y="175"
          textAnchor="middle"
          fontSize="15"
          fill={front ? "#fbbf24" : "#38bdf8"}
        >
          {toe > 0 ? "TOE IN" : toe < 0 ? "TOE OUT" : "PARALLEL"}
        </text>
        {[1, -1].map((side) => {
          const x = 200 - side * 110,
            angle = side * toe * ex,
            color = front ? "#f59e0b" : "#0ea5e9";
          return (
            <g key={side}>
              <g
                transform={`rotate(${angle} ${x} 161)`}
                className={handle}
                onPointerDown={(e) =>
                  drag.start(
                    e,
                    (from) => (pt) =>
                      set(key, toe + (side * (pt.x - from.x)) / 10),
                  )
                }
              >
                <path
                  d={`M${x} 161V15m-6 8 6 -9 6 9`}
                  stroke={color}
                  strokeWidth="2.5"
                  fill="none"
                />
                <rect
                  x={x - 23}
                  y="111"
                  width="46"
                  height="100"
                  rx="10"
                  className={tyre}
                />
                <path
                  d={`M${x - 13} 118v85M${x + 13} 118v85`}
                  stroke="#71717a"
                  strokeWidth="2"
                />
                <circle cx={x} cy="128" r="9" fill={color} />
              </g>
              <Centre
                x={x}
                y={161}
                top={Math.min(
                  145,
                  78 / Math.max(0.01, Math.abs(Math.sin(rad(angle)))),
                )}
                bottom={56}
                angle={angle}
                colour={color}
              />
              <text
                x={x}
                y="236"
                textAnchor="middle"
                className="fill-zinc-600 dark:fill-zinc-300 text-sm font-bold"
              >
                {fmt(toe)}
              </text>
            </g>
          );
        })}
      </svg>
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <Stat label="Per wheel" value={fmt(toe)} />
        <Stat label="Total toe" value={fmt(2 * toe)} />
      </dl>
      <p className={hint}>
        Drag either tyre sideways. The arrows show rolling direction. Point both
        towards the centre for toe-in, or apart for toe-out. Only the {axle}{" "}
        axle changes.
      </p>
    </>
  );
}

export function WheelEffects({
  base,
  loaded,
  comparison = false,
}: {
  base: Corners;
  loaded: Corners;
  comparison?: boolean;
}) {
  const signed = (v: number) =>
    Math.abs(v) < 0.005 ? "0" : (v > 0 ? "+" : "") + v.toFixed(2);
  return (
    <div className="grid gap-2">
      <strong>
        {comparison ? "Wheel changes under load" : "What happens at the wheels"}
      </strong>
      <svg
        viewBox="0 0 320 228"
        role="img"
        aria-label="Front and rear wheel travel, toe seen from above and camber seen from behind"
        style={{
          width: "100%",
          borderRadius: 10,
          background: "#101720",
          fontSize: 11,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {["Wheel", "Travel · mm", "Toe · °", "Camber · °"].map((v, i) => (
          <text
            key={v}
            x={[9, 100, 185, 270][i]}
            y={16}
            fill="#becde0"
            textAnchor={i ? "middle" : "start"}
          >
            {v}
          </text>
        ))}
        {(["fl", "fr", "rl", "rr"] as const).map((k, i) => {
          const b = base[k],
            c = loaded[k],
            side = i % 2 ? -1 : 1;
          return (
            <g key={k} transform={`translate(0 ${48 + i * 50})`}>
              <path d="M8 -25H312" stroke="#293747" />
              <text x={9} y={4} fill="#fff">
                {["Front L", "Front R", "Rear L", "Rear R"][i]}
              </text>
              {(["compression", "toe", "camber"] as const).map((m, j) => {
                const transform = (v: number) =>
                  j === 0
                    ? `translate(0 ${-v * 1.5})`
                    : `rotate(${side * v * (j === 1 ? 1 : -1)})`;
                const colour = ["#ffbc55", "#5ae9d8", "#e2a6ff"][j];
                return (
                  <g key={m} transform={`translate(${73 + j * 85} 0)`}>
                    <rect
                      x="-5"
                      y={j ? -12 : -6}
                      width="10"
                      height={j ? 24 : 12}
                      rx="3"
                      fill={colour}
                      transform={transform(c[m])}
                    />
                    <rect
                      x="-6"
                      y={j ? -13 : -7}
                      width="12"
                      height={j ? 26 : 14}
                      rx="3"
                      fill="none"
                      stroke="white"
                      strokeDasharray="3 2"
                      transform={transform(b[m])}
                    />
                    <g pointerEvents="none" strokeLinecap="round">
                      <path
                        d={j ? "M0 -22V22" : "M-12 0H12"}
                        transform={transform(c[m])}
                        stroke={colour}
                        strokeWidth={4}
                      />
                      <path
                        d={j ? "M0 -22V22" : "M-12 0H12"}
                        transform={transform(c[m])}
                        stroke="#101720"
                        strokeWidth={2.4}
                      />
                      <path
                        d={j ? "M0 -22V22" : "M-12 0H12"}
                        transform={transform(b[m])}
                        stroke="white"
                        strokeWidth={2.2}
                        strokeDasharray=".1 4"
                      />
                    </g>
                    <text x="16" y="4" fill={colour}>
                      {signed(c[m])}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      <p className={hint}>
        White dotted centres and outlines show{" "}
        {comparison
          ? "your original setup at the same load. Colours show the trial."
          : "the unloaded wheels. Colours show the loaded wheels."}{" "}
        Positive travel means compression, negative means droop. Positive toe
        points in. Negative camber tips the tyre top inward.
      </p>
    </div>
  );
}

export function ShockLesson({ a, set }: Lesson) {
  const [play, animate] = useState(false),
    [load, adjust] = useState(0.6),
    drag = useDrag(),
    t = useClock(play);
  const force = play ? (1 - Math.cos(t * 2)) / 2 : load;
  const loaded = benchWheels(a, force);
  return (
    <>
      <Toggle on={play} set={animate}>
        {play ? "Pause" : "▶ Cycle load"}
      </Toggle>
      <svg
        viewBox="0 0 400 253"
        className={svgBox}
        {...drag.bind}
        role="img"
        aria-label="Compare front and rear spring angles under equal load"
      >
        <Grid w={400} h={253} />
        {(["frontShockAngle", "rearShockAngle"] as const).map((key, i) => {
          const lowerKey = i ? "rearShockLower" : "frontShockLower",
            lower = a[lowerKey],
            angle = a[key],
            geom = shockMount(!i, chassis.track, lower, angle),
            pivot = i ? 34 : 30,
            scale = 1.8,
            origin = 44 + i * 195,
            arm = (chassis.track / 2 - 19 - pivot) * scale,
            cx = origin + arm * geom.fraction,
            top = origin + (geom.top - pivot) * scale,
            rise = geom.height * scale,
            dy = (i ? loaded.rr : loaded.fr).compression * 4,
            colour = "#f59e0b";
          const y = 170 - rise + dy,
            len = Math.hypot(cx - top, 170 - y);
          return (
            <g key={key}>
              <text
                x={origin + 50}
                y="25"
                textAnchor="middle"
                className="fill-zinc-500 text-xs font-bold"
              >
                {i ? "REAR" : "FRONT"} · {angle}°
              </text>
              <path
                d={`M${origin - 28} ${y}h146 M${origin} ${y}V170h${arm + 10}`}
                fill="none"
                stroke="#64748b"
                strokeWidth="7"
              />
              <rect
                transform={`rotate(${(i ? loaded.rr : loaded.fr).camber} ${origin + arm + 23} 167)`}
                x={origin + arm + 10}
                y="131"
                width="26"
                height="72"
                rx="5"
                className={tyre}
              />
              <Centre
                x={origin + arm + 23}
                y={167}
                top={74}
                bottom={58}
                angle={(i ? loaded.rr : loaded.fr).camber}
                reference={i ? a.rearCamber : a.frontCamber}
                colour="#e6a3ff"
              />
              <path
                d={`M${cx} 52V170`}
                stroke="#94a3b8"
                strokeDasharray="4 4"
              />
              <g
                transform={`translate(${top} ${y}) rotate(${-deg(Math.atan2(cx - top, 170 - y))})`}
              >
                <line y2={len} stroke="#71717a" strokeWidth="7" />
                <polyline
                  points={Array.from({ length: 17 }, (_, j) =>
                    [j % 2 ? 9 : -9, len * (0.15 + (0.7 * j) / 16)].join(","),
                  ).join(" ")}
                  stroke={colour}
                  strokeWidth="3"
                  fill="none"
                />
              </g>
              <circle
                cx={top}
                cy={y}
                r="11"
                fill={colour}
                className={handle}
                onPointerDown={(e) =>
                  drag.start(
                    e,
                    (from) => (pt) =>
                      set(
                        key,
                        deg(Math.atan((cx - top + from.x - pt.x) / rise)),
                      ),
                  )
                }
              />
              <circle
                cx={cx}
                cy={170}
                r={10}
                fill="#409cff"
                className={handle}
                onPointerDown={(e) =>
                  drag.start(
                    e,
                    (from) => (pt) =>
                      set(lowerKey, lower + (100 * (pt.x - from.x)) / arm),
                  )
                }
              />
              <text
                x={origin + 50}
                y="243"
                className="fill-zinc-600 dark:fill-zinc-300 text-xs font-bold"
                textAnchor="middle"
              >
                {Math.round(100 * shockRatio(angle, lower) ** 2)}% wheel rate
              </text>
            </g>
          );
        })}
      </svg>
      <label className={hint}>
        Equal load · {Math.round(force * 100)}%
        <input
          className="w-full accent-amber-500"
          type="range"
          value={Math.round(force * 100)}
          onChange={(e) => {
            animate(false);
            adjust(+e.target.value / 100);
          }}
        />
      </label>
      <WheelEffects base={benchWheels(a, 0)} loaded={loaded} />
      <p className={hint}>
        A softer wheel rate allows more compression. Gains and rear link
        positions determine how the wheels lean and steer. Drag the blue lower
        eyes along the arms or move the upper eyes on the towers. Wheel rate is
        shown as a percentage of spring rate. With equal springs and leverage,
        leaning a shock reduces its effective vertical rate. Compare travel
        under the same force. Motion is enlarged.
      </p>
    </>
  );
}

// ─── Camber ───────────────────────────────────────────────────────────────

export function CamberLesson({
  a,
  set,
  axle = "front",
}: Lesson & { axle?: "front" | "rear" }) {
  const [lock, setLock] = useState(false);
  const live = frontWheels(a, lock ? 1 : 0).camber;
  const camber =
    axle === "front" ? live : { left: a.rearCamber, right: a.rearCamber };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {axle === "front" && (
          <Toggle on={lock} set={setLock}>
            Full left lock
          </Toggle>
        )}
      </div>
      <CamberView
        axle={axle}
        staticCamber={axle === "front" ? a.frontCamber : a.rearCamber}
        camber={camber}
        onCamber={(v) =>
          set(axle === "front" ? "frontCamber" : "rearCamber", v)
        }
      />
      <p className={hint}>
        Drag the top of a tyre to set camber.{" "}
        {axle === "front"
          ? lock
            ? "At full lock, caster leans the outside (right) wheel further in and the inside wheel upright. The dashed outline is the static setting."
            : "Turn on full lock to see the camber that caster adds when the wheels turn."
          : "Rear camber changes with suspension travel. See Rear upper arm & toe link for passive steering."}
      </p>
    </>
  );
}

function CamberView({
  axle,
  staticCamber,
  camber,
  onCamber,
}: {
  axle: string;
  staticCamber: number;
  camber: { left: number; right: number };
  onCamber: (v: number) => void;
}) {
  const drag = useDrag();
  const ground = 150,
    h = 92,
    w = 30;
  // Seen from the front, the car's left wheel is on the viewer's right.
  // Negative camber leans the top of the wheel towards the car's centre.
  const sides = [
    { name: "Right", x: 95, lean: -1, value: camber.right },
    { name: "Left", x: 305, lean: 1, value: camber.left },
  ];
  return (
    <svg
      viewBox="0 0 400 190"
      role="img"
      aria-label={`${axle} axle from the front. Left camber ${camber.left.toFixed(1)} degrees, right ${camber.right.toFixed(1)} degrees.`}
      className={svgBox}
      {...drag.bind}
    >
      <line
        x1="0"
        y1={ground}
        x2="400"
        y2={ground}
        className="stroke-zinc-400 dark:stroke-zinc-600"
        strokeWidth="2"
      />
      <rect
        x="130"
        y="70"
        width="140"
        height="22"
        rx="6"
        className="fill-zinc-300 dark:fill-zinc-800"
      />
      {sides.map(({ name, x, lean, value }) => (
        <g key={name}>
          <path
            d={`M${x + lean * -40} 81H${x}`}
            className="stroke-zinc-500"
            strokeWidth="5"
            strokeLinecap="round"
          />
          {Math.abs(value - staticCamber) > 0.05 && (
            <rect
              x={x - w / 2}
              y={ground - h}
              width={w}
              height={h}
              rx="7"
              transform={`rotate(${lean * staticCamber} ${x} ${ground})`}
              className="fill-none stroke-zinc-400"
              strokeDasharray="4 3"
            />
          )}
          <g
            transform={`rotate(${lean * value} ${x} ${ground})`}
            className={handle}
            onPointerDown={(e) =>
              drag.start(e, () => (p) => {
                const angle = deg(
                  Math.atan2(p.x - x, -Math.min(-10, p.y - ground)),
                );
                // Undo the caster gain so dragging sets the static value.
                onCamber(lean * angle - (value - staticCamber));
              })
            }
          >
            <rect
              x={x - w / 2}
              y={ground - h}
              width={w}
              height={h}
              rx="7"
              className={tyre}
              strokeWidth="2"
            />
            <circle cx={x} cy={ground - h} r="7" className="fill-amber-500" />
          </g>
          <Centre
            x={x}
            y={ground}
            top={h + 12}
            bottom={0}
            angle={lean * value}
            colour="#e6a3ff"
          />
          <text
            x={x}
            y={ground + 26}
            textAnchor="middle"
            className="fill-zinc-600 text-[13px] font-black tabular-nums dark:fill-zinc-300"
          >
            {name} {fmt(value)}
          </text>
        </g>
      ))}
    </svg>
  );
}

// ─── Caster ───────────────────────────────────────────────────────────────

export function CasterLesson({ a, set }: Lesson) {
  const drag = useDrag();
  const caster = a.frontCaster;
  // Nose to the right. Positive caster tilts the top of the kingpin back.
  const hubX = 200,
    hubY = 98,
    r = 52,
    ground = hubY + r,
    t = rad(caster);
  const top = { x: hubX - Math.sin(t) * 90, y: hubY - Math.cos(t) * 90 };
  const hit = hubX + Math.tan(t) * r;
  // RC drift tyres are about 64 mm across, so the hub sits ~32 mm up.
  const trail = 32 * Math.tan(t);
  const lock = frontWheels(a, 1).camber;
  return (
    <>
      <svg
        viewBox="0 0 400 190"
        role="img"
        aria-label={`Side view. Caster ${caster} degrees, about ${trail.toFixed(1)} millimetres of trail.`}
        className={svgBox}
        {...drag.bind}
      >
        <line
          x1="0"
          y1={ground}
          x2="400"
          y2={ground}
          className="stroke-zinc-400 dark:stroke-zinc-600"
          strokeWidth="2"
        />
        <text
          x="384"
          y="24"
          textAnchor="end"
          className="fill-zinc-500 text-[11px] font-bold"
        >
          FRONT →
        </text>
        <circle cx={hubX} cy={hubY} r={r} className={tyre} strokeWidth="2" />
        <circle cx={hubX} cy={hubY} r="18" className="fill-zinc-500" />
        <line
          x1={top.x}
          y1={top.y}
          x2={hit}
          y2={ground}
          className="stroke-amber-500"
          strokeWidth="3"
        />
        <path
          d={`M${hubX} ${hubY - r - 14}V${ground}`}
          stroke="white"
          strokeWidth="2.3"
          strokeDasharray=".2 5"
          strokeLinecap="round"
          pointerEvents="none"
        />
        {caster > 0.5 && (
          <>
            <path
              d={`M${hubX} ${ground + 10}H${hit}`}
              className="stroke-sky-500"
              strokeWidth="3"
            />
            <text
              x={(hubX + hit) / 2}
              y={ground + 28}
              textAnchor="middle"
              className="fill-sky-600 text-[11px] font-bold dark:fill-sky-400"
            >
              trail ≈ {trail.toFixed(1)} mm
            </text>
          </>
        )}
        <circle
          cx={top.x}
          cy={top.y}
          r="10"
          className={`${handle} fill-amber-500`}
          onPointerDown={(e) =>
            drag.start(
              e,
              () => (p) =>
                set(
                  "frontCaster",
                  deg(Math.atan2(hubX - p.x, -Math.min(-10, p.y - hubY))),
                ),
            )
          }
        />
        <text
          x="16"
          y="24"
          className="fill-zinc-600 text-[13px] font-black tabular-nums dark:fill-zinc-300"
        >
          Caster {caster}°
        </text>
      </svg>
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <Stat
          label="Outside wheel camber at full lock"
          value={fmt(lock.right)}
        />
        <Stat label="Inside wheel camber at full lock" value={fmt(lock.left)} />
      </dl>
      <p className={hint}>
        Drag the top of the kingpin line. The gap between where it meets the
        ground and the tyre&apos;s contact point is the trail, which pulls the
        wheels back to centre. Caster also tilts the wheels as they steer: the
        figures show the camber at full lock with your static camber.
      </p>
    </>
  );
}

// ─── Squat & shocks ───────────────────────────────────────────────────────

function RearUnderLoad({
  a,
  set,
  travel,
}: {
  a: Alignment;
  set: SetValue;
  travel: number;
}) {
  const drag = useDrag();
  const live = rearAlignment(a, travel);
  const [big, magnify] = useState(true);
  const factor = big ? 4 : 1;
  const lean = a.rearCamber + (live.camber - a.rearCamber) * factor;
  const yaw = a.rearToe + (live.toe - a.rearToe) * factor;
  const drop = travel * 2;
  const num = (v: number) => v.toFixed(2) + "°";
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <strong>Rear under load</strong>
        <Toggle on={big} set={magnify}>
          Change ×4
        </Toggle>
      </div>
      <svg
        viewBox="0 0 400 246"
        {...drag.bind}
        className={svgBox}
        role="img"
        aria-label={`Rear camber ${num(live.camber)}, toe ${num(live.toe)} per wheel`}
      >
        <Grid w={400} h={246} />
        <text
          x={200}
          y={20}
          textAnchor="middle"
          fontSize={13}
          fontWeight="bold"
        >
          CAMBER · {num(a.rearCamber)} → {num(live.camber)}
        </text>
        <path d="M14 141H386" stroke="#52637a" strokeWidth={2} />
        <g transform={`translate(0 ${drop})`}>
          <rect x={138} y={66} width={124} height={46} rx={8} fill="#34465a" />
          <rect x={118} y={106} width={164} height={9} rx={3} fill="#8393a8" />
          <text
            x={200}
            y={94}
            textAnchor="middle"
            fontSize={15}
            fontWeight="bold"
          >
            {travel.toFixed(1)} mm
          </text>
        </g>
        {([-1, 1] as const).map((side) => {
          const x = 200 + side * 148;
          const upper = 200 + side * (51 + a.rearUpperOffset * 2);
          const innerY = 58 + drop - a.rearUpperHeight * 2;
          const toeY = 82 + drop - a.rearToeHeight * 2;
          const target = x - side * 23;
          const knob = (
            key: "rearUpperHeight" | "rearToeHeight",
            px: number,
            py: number,
            col: string,
          ) => (
            <circle
              cx={px}
              cy={py}
              r={9}
              fill={col}
              stroke="#101720"
              strokeWidth={2}
              className={handle}
              onPointerDown={(e) =>
                drag.start(
                  e,
                  (from) => (pt) => set(key, a[key] + (from.y - pt.y) / 2),
                )
              }
            />
          );
          return (
            <g key={side}>
              <path
                d={`M${200 + side * 66} ${110 + drop} L${target} 111`}
                stroke="#a0afc2"
                strokeWidth={7}
              />
              <path
                d={`M${upper} ${innerY} L${target + side * 52 * Math.sin(rad(lean))} 59 L${target} 111`}
                stroke="#e6a3ff"
                strokeWidth={4}
                fill="none"
              />
              <path
                d={`M${200 + side * 72} ${toeY} L${target + side * a.rearToePickup * 2 * Math.sin(rad(lean))} ${111 - a.rearToePickup * 2}`}
                stroke="#57eee0"
                strokeWidth={3}
              />
              <rect
                x={x - 17}
                y={40}
                width={34}
                height={100}
                rx={8}
                className={tyre}
                transform={`rotate(${side * lean} ${x} 140)`}
              />
              <Centre
                x={x}
                y={140}
                top={110}
                bottom={2}
                angle={side * lean}
                reference={side * a.rearCamber}
                colour="#e6a3ff"
              />
              {knob("rearUpperHeight", upper, innerY, "#e6a3ff")}
              {knob("rearToeHeight", 200 + side * 72, toeY, "#57eee0")}
              <rect
                x={x - 14}
                y={164}
                width={28}
                height={67}
                rx={6}
                transform={`rotate(${-side * yaw} ${x} 197)`}
                className={tyre}
              />
              <Centre
                x={x}
                y={197}
                top={41}
                angle={-side * yaw}
                reference={-side * a.rearToe}
              />
            </g>
          );
        })}
        <text x={200} y={176} textAnchor="middle" fontSize={12}>
          ↑ FRONT · TOP VIEW
        </text>
        <text
          x={200}
          y={201}
          textAnchor="middle"
          fontSize={14}
          fontWeight="bold"
        >
          TOE PER WHEEL
        </text>
        <text x={200} y={222} textAnchor="middle" fontSize={15}>
          {num(a.rearToe)} → {num(live.toe)}
        </text>
      </svg>
      <p className={hint}>
        White dots show ride height. Drag the violet upper arm or mint toe link
        up and down. {big ? "Only the angle change is enlarged. " : ""}Readings
        are actual model angles.
      </p>
    </>
  );
}

export function RearLinkLesson({ a, set }: Lesson) {
  const [travel, move] = useState(5);
  return (
    <>
      <RearUnderLoad a={a} set={set} travel={travel} />
      <label>
        Travel · {travel} mm
        <input
          type="range"
          min={-6}
          max={8}
          step={0.5}
          value={travel}
          onChange={(e) => move(+e.target.value)}
        />
      </label>
      <p className={hint}>
        Positive travel compresses the suspension. Raising the inner upper mount
        changes camber gain. As the upright leans, the toe pickup also moves
        sideways. Its height and the toe link angle determine how much the wheel
        steers. This example assumes a trailing pickup and re-set static
        alignment. Keep the offsets at zero and the pickup at 14 mm to use
        measured gains alone.
      </p>
    </>
  );
}
export function SquatLesson({ a, set }: Lesson) {
  const [manual, setManual] = useState(0.8);
  const [play, setPlay] = useState(false);
  const t = useClock(play);
  const throttle = play ? (1 - Math.cos(t * 2.4)) / 2 : manual;
  const drag = useDrag();
  const ex = 5; // movement drawn five times larger
  const state = chassisState(a, { ...still, throttle });
  const rearDrop =
    ((state.corners.rl.compression + state.corners.rr.compression) / 2) * ex;
  const frontDrop =
    ((state.corners.fl.compression + state.corners.fr.compression) / 2) * ex;
  // Nose to the right.
  const rearX = 105,
    frontX = 325,
    r = 40,
    ground = 200,
    hubY = ground - r,
    rest = 120;
  const yAt = (x: number) =>
    rest + rearDrop + ((frontDrop - rearDrop) * (x - rearX)) / (frontX - rearX);
  const ch = (x: number, dy = 0) => `${x} ${yAt(x) + dy}`;
  const pivotX = 190,
    pivotY = yAt(pivotX) + 14;
  // Lateral shock inclination is hidden in this side projection.
  const lower = { x: rearX + 14, y: hubY - 6 };
  const top = { x: lower.x, y: lower.y - 74 + (yAt(lower.x) - rest) };
  const pin = rad(-a.antiSquat * 4);
  const lift = a.antiSquat * throttle * 9;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Toggle
          on={play}
          set={(on) => {
            if (!on) setManual(throttle);
            setPlay(on);
          }}
        >
          {play ? "❚❚ Stop" : "▶ Pulse throttle"}
        </Toggle>
      </div>
      <svg
        viewBox="0 0 400 230"
        role="img"
        aria-label={`Side view under ${Math.round(throttle * 100)}% throttle. Rear squats ${(rearDrop / ex).toFixed(1)} mm.`}
        className={svgBox}
        {...drag.bind}
      >
        <line
          x1="0"
          y1={ground}
          x2="400"
          y2={ground}
          className="stroke-zinc-400 dark:stroke-zinc-600"
          strokeWidth="2"
        />
        <text
          x="384"
          y="22"
          textAnchor="end"
          className="fill-zinc-500 text-[11px] font-bold"
        >
          FRONT →
        </text>
        {/* Rest position of the chassis */}
        <path
          d={`M60 ${rest}H370`}
          className="stroke-zinc-300 dark:stroke-zinc-700"
          strokeDasharray="4 4"
        />
        {/* Chassis, pitched by squat and nose lift */}
        <path
          d={`M${ch(60)}L${ch(370)}L${ch(370, 12)}L${ch(60, 12)}Z`}
          className="fill-zinc-300 stroke-zinc-400 dark:fill-zinc-800 dark:stroke-zinc-700"
        />
        <path
          d={`M${ch(80, 0)}L${ch(80, -46)}L${ch(Math.max(150, top.x + 6), -46)}`}
          className="stroke-zinc-400 dark:stroke-zinc-600"
          strokeWidth="4"
          fill="none"
        />
        {/* Wheels stay on the ground */}
        {[rearX, frontX].map((x) => (
          <g key={x}>
            <circle cx={x} cy={hubY} r={r} className={tyre} strokeWidth="2" />
            <circle cx={x} cy={hubY} r="12" className="fill-zinc-500" />
            <path
              d={`M${x} ${hubY - r}V${ground}`}
              stroke="white"
              strokeWidth="2"
              strokeDasharray=".2 5"
              strokeLinecap="round"
              pointerEvents="none"
            />
          </g>
        ))}
        {/* Rear arm from its pivot to the hub, and the pivot pin's angle */}
        <line
          x1={pivotX}
          y1={pivotY}
          x2={rearX}
          y2={hubY}
          className="stroke-zinc-500"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <line
          x1={pivotX - Math.cos(pin) * 22}
          y1={pivotY - Math.sin(pin) * 22}
          x2={pivotX + Math.cos(pin) * 22}
          y2={pivotY + Math.sin(pin) * 22}
          className="stroke-amber-500"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <line
          x1={pivotX - 40}
          y1={pivotY}
          x2={pivotX + 40}
          y2={pivotY}
          className="stroke-zinc-400"
          strokeDasharray="3 3"
        />
        {/* Shock */}
        <line
          x1={lower.x}
          y1={lower.y}
          x2={top.x}
          y2={top.y}
          className="stroke-sky-500"
          strokeWidth="4"
        />
        <line
          x1={(lower.x + top.x) / 2}
          y1={(lower.y + top.y) / 2}
          x2={top.x}
          y2={top.y}
          className="stroke-sky-600"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <circle cx={top.x} cy={top.y} r="6" className="fill-sky-500" />
        <circle
          cx={pivotX + Math.cos(pin) * 22}
          cy={pivotY + Math.sin(pin) * 22}
          r="8"
          className={`${handle} fill-amber-500`}
          onPointerDown={(e) =>
            drag.start(
              e,
              () => (p) =>
                set(
                  "antiSquat",
                  -deg(Math.atan2(p.y - pivotY, Math.max(8, p.x - pivotX))) / 4,
                ),
            )
          }
        />
        {/* Drive force at the contact patch, and the lift or push from the arm angle */}
        {throttle > 0.02 && (
          <path
            d={`M${rearX} ${ground - 4}h${12 + throttle * 50}`}
            className="stroke-emerald-500"
            strokeWidth="4"
            markerEnd="url(#align-arrow)"
          />
        )}
        {Math.abs(lift) > 0.5 && (
          <path
            d={`M${rearX} ${hubY - r - 8}v${-lift * 3}`}
            className={lift > 0 ? "stroke-amber-500" : "stroke-rose-500"}
            strokeWidth="4"
          />
        )}
        <defs>
          <marker
            id="align-arrow"
            viewBox="0 0 10 10"
            refX="5"
            refY="5"
            markerWidth="4"
            markerHeight="4"
            orient="auto"
          >
            <path d="M0 0L10 5L0 10z" className="fill-emerald-500" />
          </marker>
        </defs>
      </svg>
      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300">
        Throttle · {Math.round(throttle * 100)}%
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(throttle * 100)}
          onChange={(e) => {
            setPlay(false);
            setManual(+e.target.value / 100);
          }}
          className="mt-1 w-full accent-amber-500"
        />
      </label>
      <RearUnderLoad a={a} set={set} travel={state.corners.rl.compression} />
      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <Stat label="Rear squat" value={(rearDrop / ex).toFixed(1) + " mm"} />
        <Stat label="Nose lift" value={(-frontDrop / ex).toFixed(1) + " mm"} />
        <Stat
          label="Squat at full throttle"
          value={Math.min(8, squat(a, 1)).toFixed(1) + " mm"}
        />
        <Stat
          label="Effective rear rate"
          value={
            Math.round(
              100 * shockRatio(a.rearShockAngle, a.rearShockLower) ** 2,
            ) + "%"
          }
        />
      </dl>
      <WheelEffects
        base={chassisState(a, still).corners}
        loaded={state.corners}
      />
      <p className={hint}>
        Anti-squat reduces rear compression under throttle. Pro-squat increases
        it. With positive rear toe gain and negative camber gain, more squat
        points the rear tyres further inward and leans their tops in.
      </p>
      <p className={hint}>
        Drag the amber pin to angle the rear arm pivots. Adjust the blue shock
        sideways in Shock angles. The green arrow shows drive force. The amber
        arrow is the arm pushing the rear up (anti-squat), red is pulling it
        down (pro-squat). Movement and pin angle are drawn larger than life; the
        effective rate is compared with spring rate.
      </p>
    </>
  );
}

// ─── Active camber & toe ──────────────────────────────────────────────────

export function ActiveLesson({
  a,
  set,
  axle = "front",
}: Lesson & { axle?: "front" | "rear" }) {
  const [manual, setManual] = useState(5);
  const [play, setPlay] = useState(false);
  const t = useClock(play);
  const travel = play ? 1 + Math.sin(t * 2) * 7 : manual;
  const drag = useDrag();
  const gainKey = axle === "front" ? "frontCamberGain" : "rearCamberGain";
  const toeKey = axle === "front" ? "frontToeGain" : "rearToeGain";
  const { camber, toe } =
    axle === "rear"
      ? rearAlignment(a, travel)
      : {
          camber: a.frontCamber + (a.frontCamberGain * travel) / 5,
          toe: a.frontToe + (a.frontToeGain * travel) / 5,
        };
  // Front view of the car's left corner: chassis on the left, wheel on the right.
  const ground = 205,
    wx = 285,
    h = 100,
    ex = 4;
  const dy = travel * ex; // the chassis moves down as the suspension compresses
  // SVG rotates clockwise: negative camber turns the top towards the chassis (left).
  const lean = camber;
  const rot = (x: number, y: number) => {
    const c = Math.cos(rad(lean)),
      s = Math.sin(rad(lean));
    const px = x - wx,
      py = y - ground;
    return { x: wx + px * c - py * s, y: ground + px * s + py * c };
  };
  const upper = rot(wx - 30, ground - h + 22),
    lower = rot(wx - 30, ground - 22);
  const toeAngle = toe * 4;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Toggle
          on={play}
          set={(on) => {
            if (!on) setManual(Math.round(travel));
            setPlay(on);
          }}
        >
          {play ? "❚❚ Stop" : "▶ Cycle suspension"}
        </Toggle>
      </div>
      <svg
        viewBox="0 0 400 240"
        role="img"
        aria-label={`${axle} left corner at ${travel.toFixed(1)} millimetres of compression. Camber ${camber.toFixed(1)} degrees.`}
        className={svgBox}
        {...drag.bind}
      >
        <line
          x1="0"
          y1={ground}
          x2="400"
          y2={ground}
          className="stroke-zinc-400 dark:stroke-zinc-600"
          strokeWidth="2"
        />
        <text x="12" y="20" className="fill-zinc-500 text-[11px] font-bold">
          {axle.toUpperCase()} · LEFT CORNER FROM THE FRONT
        </text>
        <path
          d={`M20 ${92}H180`}
          className="stroke-zinc-300 dark:stroke-zinc-700"
          strokeDasharray="4 4"
        />
        {/* Chassis and shock tower, moving with compression */}
        <rect
          x="20"
          y={92 + dy}
          width="160"
          height="26"
          rx="6"
          className="fill-zinc-300 dark:fill-zinc-800"
        />
        <path
          d={`M150 ${92 + dy}V${40 + dy}H180`}
          className="stroke-zinc-400 dark:stroke-zinc-600"
          strokeWidth="5"
          fill="none"
        />
        {/* Upper and lower arms to the upright */}
        <line
          x1="172"
          y1={62 + dy}
          x2={upper.x}
          y2={upper.y}
          className="stroke-zinc-500"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <line
          x1="178"
          y1={112 + dy}
          x2={lower.x}
          y2={lower.y}
          className="stroke-zinc-500"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <line
          x1={upper.x}
          y1={upper.y}
          x2={lower.x}
          y2={lower.y}
          className="stroke-amber-500"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <line
          x1="180"
          y1={44 + dy}
          x2={(upper.x + lower.x) / 2}
          y2={(upper.y + lower.y) / 2 + 6}
          className="stroke-sky-500"
          strokeWidth="5"
        />
        {/* Static camber outline, then the wheel at this compression */}
        <rect
          x={wx - 16}
          y={ground - h}
          width="32"
          height={h}
          rx="8"
          transform={`rotate(${axle === "front" ? a.frontCamber : a.rearCamber} ${wx} ${ground})`}
          className="fill-none stroke-zinc-400"
          strokeDasharray="4 3"
        />
        <g transform={`rotate(${lean} ${wx} ${ground})`}>
          <rect
            x={wx - 16}
            y={ground - h}
            width="32"
            height={h}
            rx="8"
            className={tyre}
            strokeWidth="2"
          />
        </g>
        <Centre
          x={wx}
          y={ground}
          top={h + 9}
          bottom={0}
          angle={lean}
          reference={axle === "front" ? a.frontCamber : a.rearCamber}
          colour="#e6a3ff"
        />
        <text
          x={wx}
          y={ground + 24}
          textAnchor="middle"
          className="fill-zinc-600 text-[13px] font-black tabular-nums dark:fill-zinc-300"
        >
          Camber {fmt(camber)}
        </text>
        {/* Draggable handle on the upper arm sets the camber gain */}
        <circle
          cx={upper.x}
          cy={upper.y}
          r="9"
          className={`${handle} fill-amber-500`}
          onPointerDown={(e) =>
            drag.start(e, (from) => {
              const start = a[gainKey];
              return (p) => set(gainKey, start + (p.x - from.x) / 12);
            })
          }
        />
        <g>
          <rect
            x="320"
            y="30"
            width="72"
            height="90"
            rx="10"
            className="fill-white/60 stroke-zinc-300 dark:fill-zinc-900/80 dark:stroke-zinc-700"
          />
          <text
            x="356"
            y="44"
            textAnchor="middle"
            className="fill-zinc-500 text-[9px] font-bold"
          >
            TOP · TOE
          </text>
          {/* Left wheel seen from above: toe-in turns its front to the right */}
          <g
            transform={`rotate(${toeAngle} 356 84)`}
            className={handle}
            onPointerDown={(e) =>
              drag.start(e, (from) => {
                const start = a[toeKey];
                return (p) => set(toeKey, start + (p.x - from.x) / 10);
              })
            }
          >
            <rect
              x="346"
              y="58"
              width="20"
              height="52"
              rx="5"
              className={tyre}
              strokeWidth="2"
            />
            <line
              x1="356"
              y1="52"
              x2="356"
              y2="60"
              className="stroke-sky-500"
              strokeWidth="3"
            />
          </g>
          <Centre
            x={356}
            y={84}
            top={32}
            angle={toeAngle}
            reference={4 * (axle === "front" ? a.frontToe : a.rearToe)}
          />
          <text
            x="356"
            y="134"
            textAnchor="middle"
            className="fill-zinc-600 text-[11px] font-black dark:fill-zinc-300"
          >
            {toe > 0 ? "IN " : toe < 0 ? "OUT " : ""}
            {Math.abs(toe).toFixed(1)}°
          </text>
        </g>
      </svg>
      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300">
        Suspension travel ·{" "}
        {travel >= 0
          ? `${travel.toFixed(1)} mm compressed`
          : `${(-travel).toFixed(1)} mm droop`}
        <input
          type="range"
          min={-6}
          max={8}
          step={0.5}
          value={+travel.toFixed(1)}
          onChange={(e) => {
            setPlay(false);
            setManual(+e.target.value);
          }}
          className="mt-1 w-full accent-amber-500"
        />
      </label>
      <p className={hint}>
        Cycle the suspension to see the wheel lean as it moves. Drag the amber
        upper-arm joint sideways to change how much camber it gains, or drag the
        small wheel to adjust active toe. The dashed line marks the static
        angle. Movement and toe are magnified ×4.
      </p>
    </>
  );
}

// ─── Shared drawing pieces ────────────────────────────────────────────────

function Grid({ w, h }: { w: number; h: number }) {
  return (
    <>
      <defs>
        <pattern
          id="align-grid"
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M20 0H0V20"
            fill="none"
            className="stroke-zinc-200 dark:stroke-zinc-900"
          />
        </pattern>
      </defs>
      <rect width={w} height={h} fill="url(#align-grid)" />
    </>
  );
}

function Car({
  cx,
  frontY,
  rearY,
  half,
}: {
  cx: number;
  frontY: number;
  rearY: number;
  half: number;
}) {
  return (
    <>
      <rect
        x={cx - 42}
        y={frontY - 40}
        width="84"
        height={rearY - frontY + 80}
        rx="18"
        className="fill-zinc-300 stroke-zinc-400 dark:fill-zinc-800 dark:stroke-zinc-700"
      />
      <path
        d={`M${cx - half} ${frontY}H${cx + half}M${cx - half} ${rearY}H${cx + half}`}
        className="stroke-zinc-500"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path d={`M${cx} ${frontY - 32}l-10 16h20z`} className="fill-amber-500" />
      <text
        x={cx}
        y={frontY - 50}
        textAnchor="middle"
        className="fill-zinc-500 text-[11px] font-bold"
      >
        FRONT
      </text>
    </>
  );
}

/** A tyre seen from above. `angle` is clockwise in degrees. */
function Wheel({
  x,
  y,
  angle,
  mark,
  onPointerDown,
}: {
  x: number;
  y: number;
  angle: number;
  mark: string;
  onPointerDown: (e: React.PointerEvent) => void;
}) {
  return (
    <>
      {" "}
      <g
        transform={`rotate(${angle} ${x} ${y})`}
        className={handle}
        onPointerDown={onPointerDown}
      >
        <rect
          x={x - 13}
          y={y - 32}
          width="26"
          height="64"
          rx="6"
          className={tyre}
          strokeWidth="2"
        />
        <line
          x1={x}
          y1={y - 40}
          x2={x}
          y2={y - 30}
          className={mark}
          strokeWidth="3"
        />
      </g>
      <Centre x={x} y={y} top={39} angle={angle} colour="#ffbd47" />
    </>
  );
}
