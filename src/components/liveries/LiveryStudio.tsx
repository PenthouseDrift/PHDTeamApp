"use client";
import dynamic from "next/dynamic";
import { useState, useEffect, useRef, type PointerEvent } from "react";
import { loadLivery, listLiveries, saveLivery } from "@/actions/liveries";
import {
  blank,
  models,
  panels,
  kitPanels,
  isKitPanel,
  normalize,
  layer,
  uid,
  sizes,
  upload,
  compact,
  renderPanel,
  nobleSheet,
  finishes,
  type Layer,
  type Panel,
  type Model,
  type Design,
} from "./art";
import { kits, piece, type Kit } from "./templates";
import {
  frames,
  bounds,
  sections,
  sectionPath,
  groups,
  dimensions,
  stencil,
  sheet as originalSheet,
} from "./noble";
import ui from "./studio.module.css";
const Preview = dynamic(
  () => import("./CarPreview").then((m) => m.CarPreview),
  { ssr: false, loading: () => <p>Loading 3D…</p> },
);
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        step="0.1"
        min={min}
        max={max}
        key={value}
        defaultValue={+value.toFixed(2)}
        onBlur={(e) => {
          const v = clamp(Number(e.target.value) || 0, min, max);
          e.target.value = String(v);
          if (v !== value) onChange(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}
function Colour({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [input, edit] = useState<string | null>(null);
  const draft = input ?? value.toUpperCase();
  const valid = /^#?[0-9a-f]{6}$/i.test(draft);
  return (
    <div className={ui.colour}>
      <input
        type="color"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <label>
        {label}
        <input
          type="text"
          spellCheck={false}
          aria-label={label + " hex"}
          value={draft}
          maxLength={7}
          aria-invalid={!valid}
          onChange={(e) => edit(e.target.value.toUpperCase())}
          onFocus={(e) => e.target.select()}
          onBlur={() => {
            if (valid) {
              const code = "#" + draft.replace("#", "").toLowerCase();
              if (code !== value.toLowerCase()) onChange(code);
              edit(null);
            } else edit(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") edit(null);
          }}
        />
      </label>
    </div>
  );
}
function Finish({ value, set }: { value: string; set: (v: string) => void }) {
  return (
    <select
      aria-label="Finish"
      value={value}
      onChange={(e) => set(e.target.value)}
    >
      {finishes.map((f) => (
        <option key={f} value={f}>
          {f === "carbon" ? "Carbon fibre" : f}
        </option>
      ))}
    </select>
  );
}
const kitKeys = Object.keys(kits) as Kit[];
function createKit(kind: Kit) {
  const next: Design = { ...blank(), kind };
  for (const key of panels) {
    const part = piece(kind, key);
    if (part) next.dimensions[key] = [part[1], part[2]];
  }
  return next;
}
function Guide({ active, three = false }: { active?: Panel; three?: boolean }) {
  const sheet = three ? bounds : originalSheet;
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.resetTransform();
    ctx.clearRect(0, 0, sheet[2], sheet[3]);
    ctx.translate(-sheet[0], -sheet[1]);
    for (const p of three ? sections : kitPanels) {
      ctx.fillStyle = active && active !== p ? "#81899e" : "#ffca54";
      ctx.fill(three ? sectionPath(p) : stencil(p), "evenodd");
      if (three) {
        const [, x, y, w, h] = frames[p];
        ctx.strokeStyle = "#929ab1";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      }
    }
  }, [active, three, sheet]);
  return (
    <canvas
      ref={ref}
      width={sheet[2]}
      height={sheet[3]}
      className={ui.guide}
      aria-label="Noble NB4 sticker sheet"
    />
  );
}
export function LiveryStudio() {
  const [picker, pick] = useState(false);

  const [d, set] = useState<Design>(blank),
    [home, landing] = useState(true),
    [loading, loaded] = useState(true),
    [query, search] = useState(""),
    [p, choose] = useState<Panel>("left"),
    [id, select] = useState(""),
    [name, title] = useState("Track edition"),
    [savedId, identify] = useState<string | null>(null),
    [library, librarySet] = useState<Awaited<ReturnType<typeof listLiveries>>>(
      [],
    ),
    [msg, tell] = useState(""),
    [busy, lock] = useState(false),
    [base, include] = useState(false),
    [textures, show] = useState<Record<string, string>>({}),
    [dirty, mark] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const main = root.current?.closest("main");
    if (main) main.scrollTop = 0;
  }, [home, picker]);
  const [undo, setUndo] = useState<Design[]>([]),
    stage = useRef<HTMLDivElement>(null),
    drag = useRef<{
      old: Design;
      l: Layer;
      x: number;
      y: number;
      resize: boolean;
    } | null>(null);
  const kind = d.kind ?? "body",
    flat = kind !== "body";
  const nb4 = d.controller === "nb4";
  const three = nb4 && !!d.threeSections,
    sheet = three ? bounds : originalSheet,
    available: readonly Panel[] = three ? sections : flat ? kitPanels : panels,
    frameWidth = three ? 141 : 227;
  const measured = +wScale(d.dimensions.hood[0]).toFixed(2);
  function wScale(value: number) {
    return three ? (value * 141) / 312 : value;
  }
  const labelFor = (key: Panel) =>
    nb4 && isKitPanel(key)
      ? (three ? frames : groups)[key][0]
      : (piece(kind, key)?.[0] ?? key);
  const layers = d.layers[p],
    l = layers.find((v) => v.id === id),
    [w, h] = d.dimensions[p];
  useEffect(() => {
    listLiveries()
      .then(librarySet)
      .catch(() => tell("Could not load saved designs."))
      .finally(() => loaded(false));
  }, []);
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (home) return;
    let live = true;
    const timer = setTimeout(() => {
      const artwork = three
        ? import("./nb4Print").then(({ printAssets }) => printAssets(d))
        : Promise.resolve(d.assets);
      artwork
        .then((assets) =>
          Promise.all(
            (flat ? [p] : panels).map(async (key) => [
              key,
              flat || d.layers[key].length
                ? await renderPanel(
                    { ...d, assets },
                    key,
                    Math.min(
                      flat ? 16 : 5,
                      1400 / Math.max(...d.dimensions[key]),
                    ),
                    flat,
                  )
                : "",
            ]),
          ),
        )
        .then((rows) => {
          if (live) show(Object.fromEntries(rows.filter((row) => row[1])));
        })
        .catch(() => {
          if (live) tell("Image could not be rendered.");
        });
    }, 45);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [d, p, flat, home, three]);
  function commit(next: Design) {
    setUndo([...undo.slice(-19), d]);
    set(next);
    mark(true);
    tell("");
  }
  function replace(next: Layer[]) {
    commit({ ...d, layers: { ...d.layers, [p]: next } });
  }
  function patch(change: Partial<Layer>) {
    replace(layers.map((a) => (a === l ? { ...a, ...change } : a)));
  }
  function add(kind: string) {
    const item = layer(kind);
    if (kind === "circle") item.w = (item.h * h) / w;
    replace([...layers, item]);
    select(item.id);
  }
  function point(e: PointerEvent) {
    const r = stage.current!.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * 100,
      ((e.clientY - r.top) / r.height) * 100,
    ];
  }
  function start(e: PointerEvent, a: Layer, resize = false) {
    e.stopPropagation();
    if (drag.current) return;
    stage.current!.setPointerCapture(e.pointerId);
    const [x, y] = point(e);
    select(a.id);
    drag.current = { x, y, l: a, old: d, resize };
  }
  function move(e: PointerEvent) {
    const t = drag.current;
    if (!t) return;
    const [x, y] = point(e),
      dx = x - t.x,
      dy = y - t.y,
      rad = (t.l.r * Math.PI) / 180;
    const changes = t.resize
      ? {
          w: clamp(
            t.l.w + 2 * (dx * Math.cos(rad) + ((dy * h) / w) * Math.sin(rad)),
            1,
            200,
          ),
          h: clamp(
            t.l.h + 2 * (dy * Math.cos(rad) - ((dx * w) / h) * Math.sin(rad)),
            1,
            200,
          ),
        }
      : { x: clamp(t.l.x + dx, 0, 100), y: clamp(t.l.y + dy, 0, 100) };
    set({
      ...d,
      layers: {
        ...d.layers,
        [p]: layers.map((a) => (a.id === t.l.id ? { ...a, ...changes } : a)),
      },
    });
    mark(true);
  }
  function stop() {
    if (drag.current && d !== drag.current.old)
      setUndo([...undo.slice(-19), drag.current.old]);
    drag.current = null;
  }
  async function run(task: () => Promise<void>) {
    lock(true);
    tell("");
    try {
      await task();
    } catch (e) {
      tell(e instanceof Error ? e.message : "Action failed. Please retry.");
    } finally {
      lock(false);
    }
  }
  function files(items: File[]) {
    if (!items.length || busy) return;
    void run(async () => {
      const next = compact(d),
        added: Layer[] = [];
      for (const file of items) {
        if (!/^image\/(png|jpeg|webp)$/.test(file.type))
          throw Error("Choose PNG, JPEG or WebP files.");
        const { url, ratio } = await upload(file),
          asset = uid(),
          height = Math.min(55, (65 * w) / h / ratio);
        next.assets[asset] = url;
        added.push({
          ...layer("image"),
          text: file.name,
          asset,
          h: height,
          w: ((height * h) / w) * ratio,
          x: 50 + (added.length % 5) * 3,
        });
      }
      next.layers = { ...d.layers, [p]: [...layers, ...added] };
      if (JSON.stringify(next).length > 24000000)
        throw Error("Use smaller images to keep the design below 24 MB.");
      commit(next);
      select(added[added.length - 1].id);
    });
  }
  function save(copy = false) {
    void run(async () => {
      const label =
        (name.trim() || "Untitled").slice(0, copy ? 73 : 80) +
        (copy ? " copy" : "");
      const key = await saveLivery(
        copy ? null : savedId,
        label,
        JSON.stringify({ ...compact(d), printBase: base }),
        kind,
      );
      identify(key);
      title(label);
      mark(false);
      tell("Saved to your profile.");
      librarySet(await listLiveries());
    });
  }
  function open(
    key: string | null,
    label: string,
    type: Kit = "body",
    copy = false,
    noble = false,
    triple = false,
  ) {
    if (dirty && !confirm("Discard your unsaved changes?")) return;
    void run(async () => {
      const next: Design = key
        ? JSON.parse(await loadLivery(key))
        : createKit(type);
      if (!key && noble) {
        next.controller = "nb4";
        next.threeSections = triple;
        if (!triple)
          next.dimensions = { ...next.dimensions, ...dimensions(56) };
        next.paint = "#ef4638";
        next.finish = "matte";
      }
      pick(false);
      landing(false);
      show({});
      include(
        next.printBase ??
          (next.kind === "chassis" || next.kind === "controller"),
      );
      set(normalize(next));
      title(copy ? label.slice(0, 75) + " copy" : label);
      identify(copy ? null : key);
      choose("left");
      select("");
      mark(copy);
      setUndo([]);
    });
  }
  function a4(action: "print" | "download" | "test") {
    void run(async () => {
      const proof = action === "test";
      if (!proof && !base && !sections.some((key) => d.layers[key].length))
        throw Error("Include base colour or add artwork.");
      tell("Preparing three A4 pages…");
      const { nb4Pages, printNB4 } = await import("./nb4Print");
      const pages = await nb4Pages(d, base, proof);
      const { printKit } = await import("./print");
      if (action === "print") {
        await printNB4(pages);
        tell("If the print dialogue did not open, download the PDF.");
      } else {
        await printKit(proof ? "NB4-paper-test" : name, pages);
        tell("Choose A4, Actual size and one-sided printing.");
      }
    });
  }
  function proof() {
    if (three) return a4("test");
    void run(async () => {
      const { printKit } = await import("./print");
      await printKit("NB4 test " + measured + " mm", [
        await nobleSheet(d, false, true),
      ]);
      tell(
        "Print at 100% and check the 50 mm line. Test the frame against the radio.",
      );
    });
  }
  function pdf() {
    if (three) return a4("download");
    void run(async () => {
      if (nb4 && !three && !d.calibrated)
        throw Error("Enter the measured frame width before exporting.");
      if (nb4 && !base && !panels.some((key) => d.layers[key].length))
        throw Error("Include base colour or add artwork.");
      const rows = nb4 ? [await nobleSheet(d, base)] : [];
      if (!nb4)
        for (const key of panels) {
          if (
            (!base || flat) &&
            !d.layers[key].length &&
            !(base && flat && key === p)
          )
            continue;
          const [width, height] = d.dimensions[key];
          rows.push({
            label: labelFor(key),
            width,
            height,
            url: await renderPanel(
              d,
              key,
              Math.min(300 / 25.4, 7000 / Math.max(width, height)),
              base,
            ),
          });
        }
      if (!rows.length)
        throw Error("Add a decal or include paint before printing.");
      const { printKit } = await import("./print");
      await printKit(name, rows);
      tell("Print at actual size and check the 50 mm line.");
    });
  }
  if (home && picker)
    return (
      <div className={ui.shell}>
        <fieldset disabled={busy} className={ui.body}>
          <div className={ui.hero}>
            <button onClick={() => pick(false)}>← Studio</button>
            <h1>Choose a controller</h1>
            <p>Choose the radio you’re wrapping to load its sticker layout.</p>
          </div>
          <button
            className={ui.radio}
            onClick={() =>
              open(
                null,
                "Noble NB4 · Three sections",
                "controller",
                false,
                true,
                true,
              )
            }
          >
            <Guide three />
            <small>Flysky</small>
            <h2>Noble NB4 · Three sections</h2>
            <p>Strips, grips and frames · A4 paper test available</p>
          </button>
          <button
            className={ui.radio}
            onClick={() => open(null, "Custom controller", "controller")}
          >
            <h2>Custom controller</h2>
            <p>Adjust generic shapes or import your own PNG outlines.</p>
          </button>
          <p role="status">{msg}</p>
        </fieldset>
      </div>
    );
  if (home) {
    const results = library.filter((row) =>
      row.name.toLowerCase().includes(query.trim().toLowerCase()),
    );
    return (
      <div ref={root} className={ui.shell}>
        <fieldset disabled={busy} className={ui.body}>
          <div className={ui.hero}>
            <small>Penthouse Drift / Design</small>
            <h1>Livery studio</h1>
            <p>Start a kit or pick up where you left off.</p>
          </div>
          <div className={ui.choices}>
            {kitKeys.map((key) => (
              <button
                key={key}
                onClick={() =>
                  key === "controller"
                    ? pick(true)
                    : open(
                        null,
                        "Untitled " + kits[key].title.toLowerCase(),
                        key,
                      )
                }
              >
                <svg viewBox="0 0 64 40" width="76" aria-hidden="true">
                  <path
                    fill="currentColor"
                    fillRule="evenodd"
                    d={kits[key].icon}
                  />
                </svg>
                <span>
                  <strong>{kits[key].title}</strong>
                  <p>{kits[key].description}</p>
                </span>
                <b>＋</b>
              </button>
            ))}
          </div>
          <section className={ui.panel} id="saved">
            <div className={ui.bar}>
              <h2>My designs · {library.length}</h2>
              {library.length > 0 && (
                <input
                  type="search"
                  placeholder="Search designs"
                  aria-label="Search designs"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              )}
            </div>
            <p role="status">
              {busy
                ? "Opening design…"
                : msg ||
                  (loading
                    ? "Loading designs…"
                    : !library.length
                      ? "Your saved designs will appear here."
                      : !results.length
                        ? "No matching designs."
                        : "")}
            </p>
            {results.map((row) => {
              const type =
                row.kind === "controller" || row.kind === "chassis"
                  ? row.kind
                  : "body";
              return (
                <div key={row.id} className={ui.record}>
                  <button onClick={() => open(row.id, row.name)}>
                    <strong>{row.name}</strong>
                    <p>
                      {kits[type].title} ·{" "}
                      {new Date(row.updatedAt).toLocaleDateString()}
                    </p>
                  </button>
                  <button onClick={() => open(row.id, row.name, type, true)}>
                    Duplicate
                  </button>
                </div>
              );
            })}
          </section>
        </fieldset>
      </div>
    );
  }
  return (
    <div ref={root} className={ui.shell}>
      <section className={ui.dock} aria-label="Live car preview">
        {flat ? (
          <div className={ui.proof}>
            <div
              role="img"
              aria-label={labelFor(p) + " sticker preview"}
              style={{
                backgroundImage: textures[p]
                  ? "url(" + textures[p] + ")"
                  : undefined,
              }}
            />
            <p>
              {nb4 ? "NB4 · " : ""}
              {labelFor(p)} · {+w.toFixed(1)} × {+h.toFixed(1)} mm
              {nb4 && !d.calibrated ? " (estimate)" : ""}
            </p>
          </div>
        ) : (
          <Preview
            model={d.model}
            paint={d.paint}
            finish={d.finish}
            textures={textures}
          />
        )}
        <div className={ui.legend}>
          <span style={{ backgroundColor: d.paint }} /> Base{" "}
          {d.paint.toUpperCase()} ·{" "}
          {d.finish === "carbon" ? "Carbon fibre" : d.finish}
          {l && !l.asset && (
            <>
              {" "}
              <span style={{ backgroundColor: l.color }} /> Layer{" "}
              {l.color.toUpperCase()}
            </>
          )}
        </div>
      </section>
      <div className={ui.head}>
        <div>
          <small>LIVERY STUDIO</small>
          <h1>{nb4 ? "Flysky Noble NB4" : kits[kind].title}</h1>
        </div>
        <p role="status">
          {busy
            ? "Working…"
            : msg ||
              (dirty ? "Unsaved changes" : savedId ? "Saved" : "New design")}
        </p>
      </div>
      <fieldset disabled={busy} className={ui.body}>
        <div className={ui.bar}>
          <input
            aria-label="Design name"
            maxLength={80}
            value={name}
            onChange={(e) => {
              title(e.target.value);
              mark(true);
              tell("");
            }}
          />
          <button
            onClick={() => {
              if (dirty && !confirm("Discard your unsaved changes?")) return;
              mark(false);
              tell("");
              search("");
              landing(true);
            }}
          >
            ← My designs
          </button>
          <button onClick={() => save(true)}>Save a copy</button>
          <button className={ui.primary} onClick={() => save()}>
            Save
          </button>
          {three && (
            <button className={ui.primary} onClick={() => a4("print")}>
              Print A4
            </button>
          )}
          <button onClick={pdf}>Download PDF ↓</button>
        </div>
        <div className={ui.layout}>
          <div className={ui.panel}>
            <div className={ui.bar}>
              <h2>{flat ? "Sticker base" : "Shell"}</h2>
              {!flat && (
                <select
                  aria-label="Reference model"
                  value={d.model}
                  onChange={(e) => {
                    const model = e.target.value as Model;
                    if (
                      confirm(
                        "Reset panel dimensions to the new shell’s estimates? Artwork will scale to fit.",
                      )
                    )
                      commit({ ...d, model, dimensions: sizes(model) });
                  }}
                >
                  {Object.entries(models).map(([key, v]) => (
                    <option key={key} value={key}>
                      {v}
                    </option>
                  ))}
                </select>
              )}
              <Colour
                label="Base colour"
                value={d.paint}
                onChange={(colour) => commit({ ...d, paint: colour })}
              />
              <Finish
                value={d.finish}
                set={(finish) => commit({ ...d, finish })}
              />
            </div>

            {nb4 && (
              <div className={ui.scale}>
                <Guide active={p} three={three} />
                <div>
                  {three ? (
                    <>
                      <strong>Fixed frame width · {measured} mm</strong>
                      <p>
                        Provisional size. Use A4, one-sided, at Actual size
                        (100%). Turn off Fit to page. Check the 50 mm line and
                        test the fit on paper first.
                      </p>
                    </>
                  ) : (
                    <>
                      <strong>
                        {d.calibrated ? "Sheet scale" : "Set sheet scale"}
                      </strong>
                      <p>
                        Measure the outside width of the large rectangular frame
                        with the open centre, just right of the top trim. Enter
                        that width to scale every piece together.
                      </p>
                      <form
                        key={
                          String(d.dimensions.hood[0]) + String(d.calibrated)
                        }
                        onSubmit={(event) => {
                          event.preventDefault();
                          const width = Number(
                            new FormData(event.currentTarget).get("frame"),
                          );
                          if (width >= 20 && width <= 125)
                            commit({
                              ...d,
                              calibrated: true,
                              dimensions: {
                                ...d.dimensions,
                                ...dimensions(width),
                              },
                            });
                        }}
                        className={ui.bar}
                      >
                        <label>
                          Frame width · mm
                          <input
                            required
                            name="frame"
                            type="number"
                            min="20"
                            max="125"
                            step="0.01"
                            placeholder="Measure"
                            defaultValue={d.calibrated ? measured : undefined}
                          />
                        </label>
                        <button type="submit">Confirm width</button>
                      </form>
                    </>
                  )}
                  <button onClick={proof}>
                    Paper test · {measured} mm frame
                  </button>
                  {three ? (
                    <p>3 A4 pages · 400 dpi · One section per page</p>
                  ) : (
                    <p>
                      {d.calibrated ? "Sheet" : "Estimated sheet"} ·{" "}
                      {((sheet[2] * measured) / frameWidth).toFixed(1)} ×{" "}
                      {((sheet[3] * measured) / frameWidth).toFixed(1)} mm
                    </p>
                  )}
                </div>
              </div>
            )}
            <div className={ui.bar}>
              {available.map((key) => (
                <button
                  key={key}
                  aria-pressed={p === key}
                  onClick={() => {
                    choose(key);
                    select("");
                  }}
                >
                  {labelFor(key)}
                </button>
              ))}
            </div>
            <div className={ui.bar}>
              {!nb4 && (
                <>
                  {" "}
                  <NumberField
                    label="Width · mm"
                    value={w}
                    min={10}
                    max={600}
                    onChange={(width) =>
                      commit({
                        ...d,
                        dimensions: { ...d.dimensions, [p]: [width, h] },
                      })
                    }
                  />
                  <NumberField
                    label="Height · mm"
                    min={10}
                    max={400}
                    value={h}
                    onChange={(height) =>
                      commit({
                        ...d,
                        dimensions: { ...d.dimensions, [p]: [w, height] },
                      })
                    }
                  />
                </>
              )}{" "}
              <button
                disabled={!undo.length}
                onClick={() => {
                  set(undo[undo.length - 1]);
                  setUndo(undo.slice(0, -1));
                  mark(true);
                  tell("");
                }}
              >
                Undo
              </button>
            </div>
            <p>
              {flat
                ? labelFor(p)
                : p === "left" || p === "right"
                  ? "← Nose"
                  : p === "rear"
                    ? "Viewed from behind"
                    : p === "front"
                      ? "Viewed from the front"
                      : "↑ Nose"}{" "}
              · Drag artwork to position. Drag the corner to resize.
            </p>
            <div
              className={ui.mat}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                files(Array.from(e.dataTransfer.files));
              }}
            >
              <div
                ref={stage}
                className={ui.stage}
                style={{
                  aspectRatio: w / h,
                  width: Math.min(100, (100 * w) / h) + "%",
                  maxWidth: (430 * w) / h,
                  backgroundColor: flat ? "transparent" : d.paint,
                  backgroundImage: textures[p]
                    ? "url(" + textures[p] + ")"
                    : undefined,
                }}
                onPointerDown={() => select("")}
                onPointerMove={move}
                onPointerUp={stop}
                onPointerCancel={stop}
              >
                {layers.map((a) => (
                  <div
                    key={a.id}
                    className={ui.hit}
                    data-active={a === l}
                    onPointerDown={(e) => start(e, a)}
                    style={{
                      left: a.x + "%",
                      top: a.y + "%",
                      width: a.w + "%",
                      height: a.h + "%",
                      transform: "translate(-50%,-50%) rotate(" + a.r + "deg)",
                    }}
                  >
                    {a === l && (
                      <span onPointerDown={(e) => start(e, a, true)} />
                    )}
                  </div>
                ))}
              </div>
            </div>
            {flat && !nb4 && (
              <details>
                <summary>Custom outline · {labelFor(p)}</summary>
                <p>
                  Upload a filled PNG with a transparent background and cutouts.
                  The outline replaces this shape. Set its printed width and
                  height above.
                </p>
                <label className={ui.upload}>
                  Import PNG outline
                  <input
                    type="file"
                    accept="image/png"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      void run(async () => {
                        if (file.type !== "image/png")
                          throw Error("Use a transparent PNG.");
                        const { url, ratio } = await upload(file);
                        const height = Math.round((w / ratio) * 10) / 10;
                        if (height < 10 || height > 400)
                          throw Error(
                            "Adjust the panel width before importing this aspect ratio.",
                          );
                        commit({
                          ...d,
                          masks: { ...d.masks, [p]: url },
                          dimensions: { ...d.dimensions, [p]: [w, height] },
                        });
                      });
                    }}
                  />
                </label>
                {d.masks?.[p] && (
                  <button
                    onClick={() =>
                      commit({ ...d, masks: { ...d.masks, [p]: undefined } })
                    }
                  >
                    Restore starter outline
                  </button>
                )}
              </details>
            )}
            <label className={ui.check}>
              <input
                type="checkbox"
                checked={base}
                onChange={(e) => {
                  include(e.target.checked);
                  mark(true);
                  tell("");
                }}
              />{" "}
              Include base colour in print
            </label>
            {!three && (
              <p>
                {nb4 ? (
                  "Traced from a reference image. Check all cutouts on paper first. The PDF combines all sections."
                ) : (
                  <>
                    Estimated sizes. Measure your hardware and adjust each panel
                    before printing.{" "}
                    {flat
                      ? "The preview shows the base colour. With colour enabled the PDF includes this piece and all decorated pieces."
                      : "The model is a visual guide."}
                  </>
                )}{" "}
                Print a paper test at 100% before cutting vinyl.
              </p>
            )}
          </div>
          <div className={ui.panel}>
            <h2>Artwork</h2>
            <label className={ui.upload}>
              ＋ Upload images
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  files(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
            </label>
            <div className={ui.bar}>
              {["text", "stripe", "circle", "rectangle", "triangle"].map(
                (k) => (
                  <button key={k} onClick={() => add(k)}>
                    {k}
                  </button>
                ),
              )}
            </div>
            <h2>
              {labelFor(p)} · {layers.length} layers
            </h2>
            <div className={ui.stack}>
              {[...layers].reverse().map((a) => (
                <button
                  key={a.id}
                  aria-pressed={a === l}
                  onClick={() => select(a.id)}
                >
                  {a.kind === "text" || a.asset ? a.text || "Text" : a.kind}
                </button>
              ))}
            </div>
            {l && (
              <>
                {l.kind === "text" && (
                  <input
                    aria-label="Lettering"
                    maxLength={80}
                    value={l.text}
                    onChange={(e) => patch({ text: e.target.value })}
                  />
                )}
                {!l.asset && (
                  <div className={ui.bar}>
                    <Colour
                      key={l.id}
                      label="Layer colour"
                      value={l.color}
                      onChange={(colour) => patch({ color: colour })}
                    />
                    <Finish
                      value={l.finish}
                      set={(finish) => patch({ finish })}
                    />
                  </div>
                )}
                <div className={ui.bar}>
                  {(["x", "y", "w", "h"] as const).map((k, i) => {
                    const factor = (i % 2 ? h : w) / 100;
                    return (
                      <NumberField
                        key={l.id + k}
                        label={["X", "Y", "Width", "Height"][i] + " · mm"}
                        min={i < 2 ? 0 : 0.1}
                        max={factor * (i < 2 ? 100 : 200)}
                        value={l[k] * factor}
                        onChange={(n) => patch({ [k]: n / factor })}
                      />
                    );
                  })}
                </div>
                <label>
                  Rotation · {l.r}°
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={l.r}
                    onChange={(e) => patch({ r: +e.target.value })}
                  />
                </label>
                <label>
                  Opacity · {l.opacity}%
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={l.opacity}
                    onChange={(e) => patch({ opacity: +e.target.value })}
                  />
                </label>
                {l.asset && (
                  <details>
                    <summary>Crop image</summary>
                    {["Left", "Top", "Right", "Bottom"].map((side, i) => (
                      <label key={side}>
                        {side} · {l.crop[i]}%
                        <input
                          type="range"
                          min={0}
                          max={95 - l.crop[(i + 2) % 4]}
                          value={l.crop[i]}
                          onChange={(e) =>
                            patch({
                              [i % 2 ? "h" : "w"]:
                                ((i % 2 ? l.h : l.w) *
                                  (100 -
                                    l.crop[(i + 2) % 4] -
                                    +e.target.value)) /
                                (100 - l.crop[(i + 2) % 4] - l.crop[i]),
                              crop: l.crop.map((v, j) =>
                                i === j ? +e.target.value : v,
                              ),
                            })
                          }
                        />
                      </label>
                    ))}
                  </details>
                )}
                <div className={ui.bar}>
                  <button
                    aria-pressed={l.flipX}
                    onClick={() => patch({ flipX: !l.flipX })}
                  >
                    Flip ↔
                  </button>
                  <button
                    aria-pressed={l.flipY}
                    onClick={() => patch({ flipY: !l.flipY })}
                  >
                    Flip ↕
                  </button>
                  <button
                    onClick={() =>
                      replace([...layers.filter((a) => a !== l), l])
                    }
                  >
                    Front
                  </button>
                  <button
                    onClick={() =>
                      replace([l, ...layers.filter((a) => a !== l)])
                    }
                  >
                    Back
                  </button>
                  <button
                    onClick={() => {
                      const a = { ...l, id: uid(), x: clamp(l.x + 4, 0, 100) };
                      replace([...layers, a]);
                      select(a.id);
                    }}
                  >
                    Duplicate
                  </button>
                  <button
                    onClick={() => replace(layers.filter((a) => a !== l))}
                  >
                    Remove
                  </button>
                </div>
                <select
                  aria-label="Copy layer to panel"
                  value=""
                  onChange={(e) => {
                    const key = e.target.value as Panel;
                    const a = { ...l, id: uid() };
                    commit({
                      ...d,
                      layers: { ...d.layers, [key]: [...d.layers[key], a] },
                    });
                    choose(key);
                    select(a.id);
                  }}
                >
                  <option value="" disabled>
                    Copy layer to…
                  </option>
                  {available
                    .filter((k) => k !== p)
                    .map((key) => (
                      <option key={key} value={key}>
                        {labelFor(key)}
                      </option>
                    ))}
                </select>
              </>
            )}
          </div>
        </div>
      </fieldset>
    </div>
  );
}
