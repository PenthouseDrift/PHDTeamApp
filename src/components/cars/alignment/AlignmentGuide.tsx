"use client";
import { stockSize, type CarSize } from "@/lib/alignment";
import dynamic from "next/dynamic";
import { useMemo, useState, useRef, useEffect } from "react";
import { alignmentPresets } from "@/actions/alignment-presets";
import {
  adjustMount,
  springBalance,
  baseline,
  limits,
  clamp,
  chassisState,
  type Alignment,
} from "@/lib/alignment";
import {
  stages,
  rearLinks,
  loadAt,
  order,
  names,
  unit,
  tips,
  valid,
  type Key,
} from "./run";
import {
  ActiveLesson,
  CamberLesson,
  CasterLesson,
  SquatLesson,
  RearLinkLesson,
  SteeringLesson,
  ToeLesson,
  WheelEffects,
  ShockLesson,
} from "./views";
import ui from "./lab.module.css";

const Model = dynamic(() => import("./Chassis3D").then((m) => m.Chassis3D), {
  ssr: false,
  loading: () => <p>Loading chassis…</p>,
});
const topics = [
  [
    "Front toe",
    "How quickly the car turns in",
    "Look down at the front tyres. Toe-out spreads their leading edges apart and can sharpen turn-in. Toe-in tends to calm the car on a straight.",
    ToeLesson,
    ["frontToe"],
  ],
  [
    "Rear toe",
    "How easily the rear rotates",
    "Rear toe-in can make the car easier to hold on throttle. Move closer to parallel for a freer rear end.",
    ToeLesson,
    ["rearToe"],
  ],
  [
    "Front camber",
    "Front contact at lock",
    "Negative camber leans the tops of the tyres inward. Watch how caster alters that lean when you steer.",
    CamberLesson,
    ["frontCamber"],
  ],
  [
    "Rear camber",
    "Rear contact under power",
    "As the rear squats the angle can change. Look for a contact patch that works both upright and mid-slide.",
    CamberLesson,
    ["rearCamber"],
  ],
  [
    "Caster",
    "Steering return",
    "Caster tilts the steering axis backwards. More positive caster can help the wheels self-centre and changes camber as you steer.",
    CasterLesson,
    ["frontCaster"],
  ],
  [
    "Steering & Ackermann",
    "How the front wheels share lock",
    "Lock sets the available throw. Ackermann changes the difference between the two steering angles. At zero the wheels turn equally before toe is added.",
    SteeringLesson,
    ["steeringAngle", "ackermann"],
  ],
  [
    "Anti & pro-squat",
    "How the rear settles on throttle",
    "The rear arm pivot angle changes how drive force loads the suspension. Anti-squat resists compression. Pro-squat encourages it.",
    SquatLesson,
    ["antiSquat", "rearCamberGain", "rearToeGain"],
  ],
  [
    "Shock angles",
    "How the car takes a set",
    "An upright shock resists wheel travel more strongly than a laid-down shock with the same spring and leverage.",
    ShockLesson,
    ["frontShockAngle", "frontShockLower", "rearShockAngle", "rearShockLower"],
  ],
  [
    "Front active toe & camber",
    "Steering over bumps",
    "Measure toe and camber at ride height and again after 5 mm of compression. The difference is the gain. Toe change can steer the car over a bump.",
    ActiveLesson,
    ["frontToeGain", "frontCamberGain"],
  ],
  [
    "Rear active toe & camber",
    "Rear grip as the car rolls",
    "One corner compresses as the other extends. Rear toe and camber gain let the two tyres take different angles through the slide.",
    ActiveLesson,
    ["rearToeGain", "rearCamberGain"],
  ],
  [
    "Rear upper arm & toe link",
    "How the rear wheels steer under load",
    "Drag the violet upper mount and mint toe mount. Compare the white ride-height lines with the loaded wheels. This example uses a separate toe link behind the axle.",
    RearLinkLesson,
    rearLinks,
  ],
] as const;
type Car = { carId: string; name: string };
type Preset = Awaited<ReturnType<typeof alignmentPresets>>[number];
const entries = (a: Alignment) =>
  Object.fromEntries(order.map((k) => [k, String(a[k])])) as Record<
    Key,
    string
  >;
const fields = [
  [
    "Wheel alignment",
    "Toe is per wheel. Positive points in, negative points out. Negative camber tips the tyre top inward. Positive tips it outward.",
    order.slice(0, 4),
  ],
  [
    "Steering",
    "Zero Ackermann gives parallel steering. Negative values give reverse Ackermann.",
    order.slice(4, 7),
  ],
  [
    "Suspension",
    "Positive pivot means anti-squat. Measure shock lean from vertical, positive inward. Lower mount % = pivot-to-eye distance divided by pivot-to-ball-joint distance × 100.",
    order.slice(7, 12),
  ],
  [
    "Active geometry",
    "Enter the change in degrees over 5 mm of compression. Use zero for no change.",
    order.slice(12, 16),
  ],
  [
    "Rear links · optional",
    "Start with measured gains above. Enter changes from your current inner mounts in mm. Positive means higher or further out. The example toe pickup sits 14 mm above the lower pivot. Leave defaults for fixed rear hubs.",
    rearLinks,
  ],
] as const;

export function AlignmentGuide({ cars = [] }: { cars?: Car[] }) {
  const [step, go] = useState(0),
    [index, choose] = useState(0),
    [sandbox, tryIt] = useState(baseline);
  const [title, tagline, description, Diagram, keys] = topics[index];
  const [draft, edit] = useState(() => entries(baseline)),
    [current, record] = useState(baseline),
    [trial, change] = useState(baseline);
  const [presets, list] = useState<Preset[]>([]),
    [source, select] = useState(""),
    [preset, pick] = useState(""),
    [status, report] = useState("");
  const root = useRef<HTMLDivElement>(null),
    request = useRef(0);
  const invalid = order.filter((k) => !valid(k, draft[k]));
  const [sizeFields, resize] = useState({
    wheelbase: "257",
    frontTrackWidth: "190",
    rearTrackWidth: "190",
  });
  const sizeInputs = [
    ["wheelbase", "Wheelbase", 160, 300],
    ["frontTrackWidth", "Front track", 130, 250],
    ["rearTrackWidth", "Rear track", 130, 250],
  ] as const;
  const badSize = sizeInputs.some(
    ([key, , min, max]) =>
      !(+sizeFields[key] >= min && +sizeFields[key] <= max),
  );
  const size = useMemo(
    () => ({
      wheelbase: +sizeFields.wheelbase,
      frontTrackWidth: +sizeFields.frontTrackWidth,
      rearTrackWidth: +sizeFields.rearTrackWidth,
    }),
    [sizeFields],
  );
  const [tested, test] = useState(false);
  function move(n: number) {
    go(n);
    root.current?.scrollIntoView({ block: "start" });
  }
  async function getCar(id: string) {
    const ticket = ++request.current;
    if (preset && id !== source) {
      if (
        !confirm("Clear the previous calibration and return to example values?")
      )
        return;
      edit(entries(baseline));
      resize({
        wheelbase: "257",
        frontTrackWidth: "190",
        rearTrackWidth: "190",
      });
    }
    select(id);
    list([]);
    pick("");
    report(id ? "Loading calibrations…" : "");
    if (!id) return;
    try {
      const rows = await alignmentPresets(id);
      if (ticket !== request.current) return;
      list(rows);
      report(
        rows.length
          ? ""
          : "No saved calibrations yet. Enter your measurements below.",
      );
    } catch {
      if (ticket === request.current)
        report(
          "Could not load calibrations. You can still enter values manually.",
        );
    }
  }
  function applySetup() {
    if (invalid.length || badSize) {
      move(1);
      return;
    }
    const next = { ...baseline };
    for (const k of order) next[k] = Number(draft[k]);
    if (!tested || order.some((k) => next[k] !== current[k])) {
      if (
        tested &&
        order.some((k) => trial[k] !== current[k]) &&
        !confirm("Replace your test changes with this new starting setup?")
      )
        return;
      record(next);
      change({ ...next });
    }
    test(true);
    move(2);
  }
  return (
    <div ref={root} className={ui.lab}>
      <header className={ui.mast}>
        <div>
          <small>
            <i /> RC DRIFT &nbsp; / &nbsp; 1:10 RWD
          </small>
          <h1>Alignment studio</h1>
        </div>
        <svg
          aria-hidden="true"
          viewBox="0 0 180 62"
          width="168"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path d="M1 54H177M11 46L20 32L56 26L80 11H121L146 24L172 25L169 46H152M123 46H59M28 46H11M66 26L84 14H102V26ZM107 14H120L139 25H107ZM155 23L158 15H173M19 35H40M60 31H123" />
          {[44, 137].map((x) => (
            <g key={x}>
              <circle cx={x} cy="41" r="13" />
              <circle cx={x} cy="41" r="7" />
              <path d={`M${x - 6} 41h12M${x} 35v12`} />
            </g>
          ))}
          <path stroke="#ffad45" strokeWidth="3" d="M63 41L82 33H118M8 51H26" />
        </svg>
      </header>
      <nav className={ui.steps} aria-label="Alignment workflow">
        {["Learn", "My setup", "3D test"].map((label, i) => (
          <button
            key={label}
            type="button"
            aria-current={i === step ? "step" : undefined}
            onClick={() => (i === 2 && step !== 2 ? applySetup() : move(i))}
          >
            <b>0{i + 1}</b>
            {label}
          </button>
        ))}
      </nav>
      {step === 0 ? (
        <div className={ui.learn}>
          <article key={index} className={ui.copy}>
            <small>
              SETTING {String(index + 1).padStart(2, "0")} / {topics.length}
            </small>
            <select
              aria-label="Choose an adjustment"
              value={index}
              onChange={(e) => choose(+e.target.value)}
            >
              {topics.map(([label], i) => (
                <option key={label} value={i}>
                  {label}
                </option>
              ))}
            </select>
            <h2>{tagline}</h2>
            <p>{description}</p>
            <div className={ui.next}>
              <button
                disabled={!index}
                onClick={() => choose(index - 1)}
                aria-label="Previous lesson"
              >
                ←
              </button>
              <button
                onClick={() =>
                  index === topics.length - 1 ? move(1) : choose(index + 1)
                }
              >
                {index === topics.length - 1
                  ? "Enter settings"
                  : topics[index + 1][0]}{" "}
                →
              </button>
            </div>
            <button className={ui.primary} onClick={() => move(1)}>
              Enter my setup →
            </button>
            <p className={ui.muted}>
              Try the drawing freely. It won’t change your own setup.
            </p>
          </article>
          <div className={ui.diagram} key={title}>
            <div className={ui.row}>
              <strong>{title}</strong>
              <button onClick={() => tryIt(baseline)}>Reset demo</button>
            </div>
            <Diagram
              axle={title.startsWith("Rear") ? "rear" : "front"}
              a={sandbox}
              set={(k, v) => tryIt((prev) => adjustMount(prev, k, clamp(k, v)))}
            />
            <p className={ui.muted}>
              White dots mark the reference centre. Solid lines follow the
              wheel. Active geometry uses the unloaded angle as its reference.
            </p>
            {keys.map((k) => (
              <label key={k}>
                {names[k]}{" "}
                <output>
                  {sandbox[k]}
                  {unit(k)}
                </output>
                <input
                  type="range"
                  min={limits[k][0]}
                  max={limits[k][1]}
                  step={limits[k][2]}
                  value={sandbox[k]}
                  onChange={(e) =>
                    tryIt(adjustMount(sandbox, k, +e.target.value))
                  }
                />
              </label>
            ))}
          </div>
        </div>
      ) : step === 1 ? (
        <section className={ui.sheet}>
          <div className={ui.row}>
            <h2>My current setup</h2>
            <button
              onClick={() => {
                edit(entries(baseline));
                resize({
                  wheelbase: "257",
                  frontTrackWidth: "190",
                  rearTrackWidth: "190",
                });
                pick("");
              }}
            >
              Use example
            </button>
          </div>
          <p>
            Use your measurements or load a saved calibration. The starting
            numbers are examples. Your Garage records stay unchanged.
          </p>
          {cars.length > 0 && (
            <div className={ui.inputs}>
              <label>
                Garage car
                <select
                  value={source}
                  onChange={(e) => void getCar(e.target.value)}
                >
                  <option value="">Manual entry</option>
                  {cars.map((c) => (
                    <option key={c.carId} value={c.carId}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Saved calibration
                <select
                  disabled={!presets.length}
                  value={preset}
                  onChange={(e) => {
                    const id = e.target.value,
                      row = presets.find((x) => x.id === id);
                    if (!row) return;
                    pick(id);
                    resize({
                      wheelbase: String(
                        row.size.wheelbase || stockSize.wheelbase,
                      ),
                      frontTrackWidth: String(
                        row.size.frontTrackWidth || stockSize.frontTrackWidth,
                      ),
                      rearTrackWidth: String(
                        row.size.rearTrackWidth || stockSize.rearTrackWidth,
                      ),
                    });
                    edit({
                      ...entries(baseline),
                      ...Object.fromEntries(
                        Object.entries(row.values).map(([k, v]) => [
                          k,
                          String(v),
                        ]),
                      ),
                    });
                  }}
                >
                  <option value="" disabled>
                    Choose calibration
                  </option>
                  {presets.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {status && <p role="status">{status}</p>}
          {preset && (
            <p className={ui.callout}>
              Loaded steering and alignment. Missing dimensions use the example
              values. Check the example suspension and active geometry values
              below.
            </p>
          )}
          <fieldset>
            <strong>Chassis dimensions · mm</strong>
            <p>
              Measure axle to axle and between wheel centres. Adjust these to
              match your car.
            </p>
            <div className={ui.sizes}>
              {sizeInputs.map(([key, label, min, max]) => (
                <label key={key}>
                  {label}
                  <input
                    type="number"
                    min={min}
                    max={max}
                    step="any"
                    aria-invalid={
                      !(+sizeFields[key] >= min && +sizeFields[key] <= max)
                    }
                    value={sizeFields[key]}
                    onChange={(e) =>
                      resize({ ...sizeFields, [key]: e.target.value })
                    }
                  />
                  {!(+sizeFields[key] >= min && +sizeFields[key] <= max) && (
                    <em>
                      {min}–{max} mm
                    </em>
                  )}
                </label>
              ))}
            </div>
          </fieldset>
          <div className={ui.sheetGrid}>
            {fields.map(([name, help, items], i) => (
              <fieldset key={name}>
                <strong>
                  <b>0{i + 1}</b> {name}
                </strong>
                <p>{help}</p>
                <div className={ui.inputs}>
                  {items.map((k) => (
                    <label key={k}>
                      {names[k]}
                      <span className={ui.field}>
                        <input
                          type="number"
                          step="any"
                          min={limits[k][0]}
                          max={limits[k][1]}
                          value={draft[k]}
                          aria-invalid={invalid.includes(k)}
                          onChange={(e) =>
                            edit({ ...draft, [k]: e.target.value })
                          }
                        />
                        <span>{unit(k)}</span>
                      </span>
                      {invalid.includes(k) && (
                        <em>
                          {limits[k][0]} to {limits[k][1]} required
                        </em>
                      )}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
          <button
            className={ui.primary}
            disabled={!!invalid.length || badSize}
            onClick={applySetup}
          >
            Test my setup in 3D →
          </button>
        </section>
      ) : (
        <Test
          size={size}
          current={current}
          trial={trial}
          change={change}
          back={() => move(1)}
        />
      )}
    </div>
  );
}
function Test({
  size,
  current,
  trial,
  change,
  back,
}: {
  size: CarSize;
  current: Alignment;
  trial: Alignment;
  change: React.Dispatch<React.SetStateAction<Alignment>>;
  back: () => void;
}) {
  const [t, seek] = useState(2),
    [playing, play] = useState(false),
    [original, compare] = useState(false),
    [focus, select] = useState<Key>("frontToe"),
    [guides, lines] = useState({ toe: true, camber: false, ackermann: false }),
    [big, magnify] = useState(false);
  const start = useRef(0),
    resume = useRef(false);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const begin = performance.now();
    function tick(now: number) {
      const next = start.current + (now - begin) / 2200;
      seek(Math.min(5, next));
      if (next >= 5) play(false);
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  const [useOriginal, setOriginal] = useState(false);
  const stage = stages[Math.round(t)],
    load = loadAt(t);
  const before = chassisState(current, load, size),
    after = chassisState(trial, load, size);
  const changes = order.filter((k) => current[k] !== trial[k]);
  function editPart(key: Key, value?: number) {
    play(false);
    select(key);
    if (value !== undefined) {
      change((prev) => adjustMount(prev, key, value, size));
      compare(false);
    }
  }
  function tune(v: number) {
    const [lo, hi] = limits[focus];
    change(
      adjustMount(
        trial,
        focus,
        Math.max(lo, Math.min(hi, Number(v.toFixed(3)))),
        size,
      ),
    );
    compare(false);
  }
  const [min, max, step] = limits[focus];
  const metric =
    focus.includes("Camber") ||
    focus.startsWith("rearUpper") ||
    focus === "frontCaster"
      ? "camber"
      : focus.includes("Toe")
        ? "toe"
        : focus === "steeringAngle" || focus === "ackermann"
          ? "heading"
          : "compression";
  const display = (v: number) =>
    v.toFixed(2) + (metric === "compression" ? " mm" : "°");
  const corners = ["fl", "fr", "rl", "rr"] as const;
  const diff = (k: (typeof corners)[number]) =>
    after.corners[k][metric] - before.corners[k][metric];
  const wheel = corners.reduce((best, k) =>
    Math.abs(diff(k)) > Math.abs(diff(best)) ? k : best,
  );
  const location = {
    fl: "Front left",
    fr: "Front right",
    rl: "Rear left",
    rr: "Rear right",
  }[wheel];
  const baseRates = springBalance(current, size),
    rates = springBalance(trial, size);
  const shift = rates.frontShare - baseRates.frontShare;
  const shocks = focus.includes("Shock");
  const linkage = rearLinks.includes(focus);
  const suspension = linkage || shocks || focus === "antiSquat";
  const frontPair = focus.startsWith("front");
  const shown = original ? before : after;
  const effect = metric === "compression" ? "travel" : metric;
  return (
    <section>
      <div className={ui.row}>
        <h2>Chassis workshop</h2>
        <button onClick={back}>Edit my setup</button>
      </div>
      <div className={ui.test}>
        <div className={ui.viewer}>
          <div className={ui.switcher}>
            {["Original", "With changes"].map((label, i) => (
              <button
                key={label}
                aria-pressed={original === (i === 0)}
                onClick={() => {
                  play(false);
                  compare(!i);
                }}
              >
                {label}
                {i === 1 ? " (" + changes.length + ")" : ""}
              </button>
            ))}
          </div>
          <Model
            size={size}
            a={original ? current : trial}
            state={original ? before : after}
            initialView={0}
            options={{
              edit: editPart,
              focus,
              guides,
              reference: useOriginal ? before : undefined,
              locked: original,
              spin: playing ? 1.3 : 0,
              exaggerate: big,
            }}
          />
          <div className={ui.guides} aria-label="Alignment guides">
            <span>Lines</span>
            {(["toe", "camber", "ackermann"] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={guides[key]}
                onClick={() => lines({ ...guides, [key]: !guides[key] })}
              >
                {key}
              </button>
            ))}
          </div>
          {(guides.toe || guides.camber) && (
            <label
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                fontSize: 12,
                color: "white",
              }}
            >
              ···· Toe / camber
              <select
                aria-label="Dotted toe and camber reference"
                value={useOriginal ? "original" : "zero"}
                onChange={(e) => setOriginal(e.target.value === "original")}
                style={{
                  width: "auto",
                  minHeight: 30,
                  padding: "3px 8px",
                  fontSize: 12,
                }}
              >
                <option value="zero">Zero alignment</option>
                <option value="original">My setup</option>
              </select>
            </label>
          )}
          {guides.ackermann && (
            <div
              className={ui.readings}
              style={{ justifyContent: "center", gap: 16 }}
            >
              <b style={{ color: "white" }}>···· 0% reference</b>
              <b style={{ color: "#ffbd47" }}>
                ━ {(original ? current : trial).ackermann}% current
              </b>
            </div>
          )}
          <div className={ui.readings}>
            <span>{stage.name}</span>
            <span>
              Steer {Math.round(Math.abs(load.input) * 100)}%{" "}
              {load.input <= -0.005 ? "R" : load.input >= 0.005 ? "L" : ""}
            </span>
            <span>Throttle {Math.round(load.throttle * 100)}%</span>
          </div>
          <div className={ui.direct}>
            <label className={ui.row}>
              Drag{" "}
              <select
                aria-label="Adjustment"
                value={focus}
                onChange={(e) => {
                  const k = e.target.value as Key;
                  select(k);
                  play(false);
                  if (k === "ackermann" || k === "steeringAngle") {
                    if (Math.abs(load.input) < 0.05) seek(2);
                  }
                  if ((k.endsWith("Gain") || rearLinks.includes(k)) && t === 0)
                    seek(5);
                  if (rearLinks.includes(k))
                    lines({ ...guides, camber: true, toe: true });
                  compare(false);
                }}
              >
                {fields.map(([label, , items]) => (
                  <optgroup key={label} label={label}>
                    {items.map((k) => (
                      <option key={k} value={k}>
                        {names[k]}
                        {changes.includes(k) ? " •" : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>{" "}
            <strong>
              {(original ? current : trial)[focus]}
              {unit(focus)}
            </strong>
          </div>
          <div className={ui.highlight}>
            {suspension ? (
              <div className={ui.wheelReadout}>
                <b>{original ? "Locked" : frontPair ? "Front" : "Rear"}</b>
                <span>Travel</span>
                <span>Toe</span>
                <span>Camber</span>
                {(frontPair
                  ? (["fl", "fr"] as const)
                  : (["rl", "rr"] as const)
                ).map((k, i) => {
                  const c = shown.corners[k];
                  return (
                    <div key={k}>
                      <b>
                        {frontPair ? "F" : "R"}
                        {i ? "R" : "L"}
                      </b>
                      <span>{c.compression.toFixed(2)} mm</span>
                      <span>{c.toe.toFixed(2)}°</span>
                      <span>{c.camber.toFixed(2)}°</span>
                    </div>
                  );
                })}
              </div>
            ) : original ? (
              "Original locked · select With changes to edit"
            ) : !changes.length ? (
              "Drag a mint wheel or gold handle · orbit on empty space"
            ) : Math.abs(diff(wheel)) < 0.005 ? (
              "No measurable " + effect + " change at this load."
            ) : (
              <>
                {location} {effect}{" "}
                <strong>
                  {display(before.corners[wheel][metric])} →{" "}
                  {display(after.corners[wheel][metric])}
                </strong>
              </>
            )}
          </div>
        </div>
        <div className={ui.tools}>
          <details className={ui.help}>
            <summary>How to drag parts & read the lines</summary>
            <p>
              Pull a mint handle to adjust both wheels on that axle. Choose the
              angle in Drag. Tap a shock to reveal both mounts. Drag gold across
              the tower or blue along the lower arm. Alternatively, choose
              caster or squat to reveal pivot handles. Drag empty space to
              orbit.
            </p>
            {guides.toe && (
              <p>
                <strong>Toe</strong> · Mint shows each tyre’s direction. White
                dots show{" "}
                {useOriginal
                  ? "your original heading at this load"
                  : "zero toe at this steering input"}
                .
              </p>
            )}
            {guides.camber && (
              <p>
                <strong>Camber</strong> · Violet shows tyre lean against the
                {useOriginal ? "dots for your original setup" : "vertical dots"}
                . Try Front or Rear.
              </p>
            )}
            {guides.ackermann && (
              <p>
                <strong>Ackermann</strong> · White dots show 0% at the same
                steering input and toe. Gold follows the tyre. The outside wheel
                stays on the dotted line. Use Top to see the inside wheel
                change.
              </p>
            )}
          </details>
          <section>
            <small>01 / DRIFT PHASE</small>
            <div className={ui.row}>
              <button
                aria-label={playing ? "Pause run" : "Play run"}
                onClick={() => {
                  start.current = !resume.current || t >= 5 ? 0 : t;
                  resume.current = true;
                  play(!playing);
                }}
              >
                {playing ? "Ⅱ Pause" : "▶ Play"}
              </button>
              <select
                aria-label="Drift phase"
                value={Math.round(t)}
                onChange={(e) => {
                  const n = +e.target.value;
                  play(false);
                  seek(n);
                }}
              >
                {stages.map((s, i) => (
                  <option key={s.name} value={i}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              aria-label="Scrub through the drift"
              type="range"
              min={0}
              max={5}
              step={0.01}
              value={t}
              onChange={(e) => {
                play(false);
                seek(+e.target.value);
              }}
            />
            <p>{stage.hint}</p>
          </section>
          <section>
            <small>02 / FINE ADJUSTMENT</small>
            <p>
              My setup{" "}
              <strong>
                {current[focus]}
                {unit(focus)}
              </strong>{" "}
              → Trial{" "}
              <strong>
                {trial[focus]}
                {unit(focus)}
              </strong>
              {focus.endsWith("Gain") ? " per 5 mm" : ""}
            </p>
            <div className={ui.row}>
              <button
                aria-label="Decrease trial setting"
                disabled={trial[focus] <= min}
                onClick={() => tune(trial[focus] - step)}
              >
                −
              </button>
              <input
                aria-label={names[focus]}
                type="range"
                min={min}
                max={max}
                step={step}
                value={trial[focus]}
                onChange={(e) => tune(+e.target.value)}
              />
              <button
                aria-label="Increase trial setting"
                disabled={trial[focus] >= max}
                onClick={() => tune(trial[focus] + step)}
              >
                +
              </button>
            </div>
            <p className={ui.callout}>{tips[focus]}</p>
            <label>
              <input
                type="checkbox"
                checked={big}
                onChange={(e) => magnify(e.target.checked)}
              />{" "}
              Magnify toe and pivot angles ×4, travel ×3
            </label>
          </section>
        </div>
        <div className={ui.results}>
          <small>03 / COMPARE AT THE SAME LOAD</small>
          {(suspension ||
            changes.some(
              (k) =>
                k.includes("Shock") ||
                rearLinks.includes(k) ||
                k === "antiSquat",
            )) && (
            <>
              <WheelEffects
                base={before.corners}
                loaded={after.corners}
                comparison
              />
              <p className={ui.callout}>
                {linkage
                  ? "Try a bump, then a transition. Watch toe and camber on both rear wheels."
                  : focus === "antiSquat"
                    ? "Try Power out. Anti-squat reduces rear compression under throttle. Pro-squat adds compression."
                    : "Try Turn in to compare the loaded and unloaded sides. Softer shocks allow more roll."}{" "}
                Measured gains describe the starting setup. Moving a rear link
                changes its path through travel. Static angles stay fixed.
              </p>
            </>
          )}
          {(shocks || changes.some((k) => k.includes("Shock"))) && (
            <>
              <h2>Cornering balance</h2>
              <table>
                <thead>
                  <tr>
                    <th>Estimate</th>
                    <th>My setup</th>
                    <th>Trial</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      [
                        "Front wheel rate",
                        baseRates.front * 100,
                        rates.front * 100,
                        "%",
                      ],
                      [
                        "Rear wheel rate",
                        baseRates.rear * 100,
                        rates.rear * 100,
                        "%",
                      ],
                      [
                        "Front roll share",
                        baseRates.frontShare,
                        rates.frontShare,
                        "%",
                      ],
                      ["Body roll", before.roll, after.roll, "°"],
                    ] as const
                  ).map(([name, a, b, u]) => (
                    <tr key={name}>
                      <th>{name}</th>
                      <td>
                        {a.toFixed(1)}
                        {u}
                      </td>
                      <td>
                        {b.toFixed(1)}
                        {u}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className={ui.callout}>
                {Math.abs(shift) < 0.1
                  ? "Similar roll balance. Compare body roll at turn-in."
                  : shift > 0
                    ? "More roll stiffness at the front. The car may push wider on entry."
                    : "More roll stiffness at the rear. The car may rotate more readily on entry."}
              </p>
              <p>
                Wheel rate is a percentage of spring rate. Front roll share
                measures how much of the springs’ roll resistance comes from the
                front. Assumes equal springs and no anti-roll bars. Tyre grip,
                damping and drift angle are not simulated.
              </p>
            </>
          )}
          <h2>
            {metric === "compression" ? "Suspension travel" : "Wheel " + metric}
          </h2>
          <table>
            <thead>
              <tr>
                <th>Wheel</th>
                <th>My setup</th>
                <th>Trial</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {(["fl", "fr", "rl", "rr"] as const).map((k, i) => {
                const a = before.corners[k][metric],
                  b = after.corners[k][metric],
                  delta = b - a;
                return (
                  <tr key={k}>
                    <th>{["Front L", "Front R", "Rear L", "Rear R"][i]}</th>
                    <td>{display(a)}</td>
                    <td>{display(b)}</td>
                    <td className={Math.abs(delta) >= 0.005 ? ui.delta : ""}>
                      {Math.abs(delta) < 0.005
                        ? "—"
                        : (delta > 0 ? "+" : "") + display(delta)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p>
            {metric === "compression"
              ? "Positive travel means compression. Negative travel means droop."
              : metric === "camber"
                ? "Negative camber tips the tyre top inward. Positive tips it outward."
                : metric === "heading"
                  ? "Positive heading turns left. Negative turns right."
                  : "Positive toe points inward. Negative toe points outward."}
          </p>
        </div>
        <div className={ui.summary}>
          <div className={ui.row}>
            <strong>Changes to try</strong>
            <button
              disabled={!changes.length}
              onClick={() => {
                change({ ...current });
                compare(false);
              }}
            >
              Reset all
            </button>
          </div>
          {!changes.length ? (
            <p>
              Move a slider to start a comparison. Your original setup stays
              intact.
            </p>
          ) : (
            changes.map((k) => (
              <div className={ui.row} key={k}>
                <button onClick={() => select(k)}>{names[k]}</button>
                <span>
                  {current[k]} → {trial[k]}
                  {unit(k)}
                </span>
                <button
                  aria-label={"Undo " + names[k]}
                  onClick={() => change({ ...trial, [k]: current[k] })}
                >
                  ↶
                </button>
              </div>
            ))
          )}
        </div>
      </div>
      <p className={ui.muted}>
        Wheelbase {size.wheelbase} mm · Track {size.frontTrackWidth} mm front /{" "}
        {size.rearTrackWidth} mm rear. The model shows alignment under scripted
        loads. Actual handling depends on tyres, gyro, surface and chassis
        geometry. Test one change at a time on track. Changes last until you
        leave this page.
      </p>
    </section>
  );
}
