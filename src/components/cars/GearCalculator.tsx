"use client";

import { useState } from "react";
import Link from "next/link";
import { computeGearRatio, finalDrive, validSetup, type GearSetup } from "@/lib/calculator";
import { saveGearRatio } from "@/actions/calculator";
import { chassisPresets } from "@/lib/chassis-data";
import { trackTarget, inTrackRange, trackPair, type GearPart } from "@/lib/gear-stock";
import { GearPreview } from "./GearPreview";
import { GearShop } from "./GearShop";
import "./gears.css";

const scaleMin = 1;
const scaleMax = 13;

// Reserve the middle 10% for 8.5–9.5, then scale each outer segment separately.
const targetInset = 45;
function scalePosition(fdr: number) {
  const slowEdge = trackTarget + 0.5;
  const fastEdge = trackTarget - 0.5;
  if (fdr > slowEdge) return targetInset * Math.max(0, scaleMax - fdr) / (scaleMax - slowEdge);
  if (fdr < fastEdge) return 100 - targetInset * Math.max(0, fdr - scaleMin) / (fastEdge - scaleMin);
  return 50 + (trackTarget - fdr) * (100 - 2 * targetInset);
}

type CarOption = { carId: string; name: string; chassis?: string };
// Optional gearbox alternatives for the calculator. Keep the garage's existing defaults intact.
const presets = [
  ...chassisPresets.map((p) => ({
    name: p.brand + " " + p.model,
    brand: p.brand,
    internalRatio: p.internalRatio,
  })),
  { brand: "MST", name: "MST RMX 4 (3.0)", internalRatio: 3 },
  { brand: "MST", name: "MST MRX GT (6.5934)", internalRatio: 6.5934 },
  { brand: "MST", name: "MST FRX S Pro", internalRatio: 8.1818 },
  { brand: "MST", name: "MST RMX 2.0 (36/17)", internalRatio: 36 / 17 },
  { brand: "Overdose", name: "Overdose GALM (39/12)", internalRatio: 39 / 12 },
  { brand: "Overdose", name: "Overdose GALM (33/12)", internalRatio: 33 / 12 },
  { brand: "Overdose", name: "Overdose GALM V2 / V2+ (2.86)", internalRatio: 2.86 },
  { brand: "Team Associated", name: "Team Associated DC10", internalRatio: 2.6 },
];
const brands = [...new Set(presets.map((p) => p.brand))].sort();
const chassisOptions = brands.map((b) => (
  <optgroup label={b} key={b}>
    {presets
      .filter((p) => p.brand === b)
      .map((c) => (
        <option key={c.name} value={c.name}>
          {c.name}
        </option>
      ))}
  </optgroup>
));
const preset = (name?: string) => presets.find((p) => p.name === name);
const defaults = { spur: 80, pinion: 25, chassis: "", internal: 2.6 };
const drive = (s: GearSetup) => finalDrive(s.spur, s.pinion, s.internal);

function GearControl({
  name,
  value,
  update,
}: {
  name: "Pinion" | "Spur";
  value: string;
  update: (v: string) => void;
}) {
  const [min, max] = name === "Pinion" ? [10, 60] : [30, 130];
  const n = Math.min(max, Math.max(min, Math.round(Number(value)) || min));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <label className="text-sm font-bold" htmlFor={name}>
          {name}{" "}
          <span className="gear-note">
            {min}–{max}T
          </span>
        </label>
        <input
          id={name}
          type="number"
          min={min}
          max={max}
          inputMode="numeric"
          value={value}
          onChange={(e) => update(e.target.value)}
        />
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={"Decrease " + name}
          disabled={Number(value) === min}
          onClick={() => update(String(Math.max(min, n - 1)))}
        >
          −
        </button>
        <input
          aria-label={name + " teeth"}
          className="min-w-0 flex-1"
          type="range"
          min={min}
          max={max}
          value={n}
          onChange={(e) => update(e.target.value)}
        />
        <button
          type="button"
          aria-label={"Increase " + name}
          disabled={Number(value) === max}
          onClick={() => update(String(Math.min(max, n + 1)))}
        >
          +
        </button>
      </div>
    </div>
  );
}

export function GearCalculator({
  userId,
  cars,
  initialCarId,
  onAddCar,
  onEditCars,
  shared,
  stock,
  carError,
}: {
  userId: string;
  cars: CarOption[];
  initialCarId?: string;
  onAddCar?: () => void;
  onEditCars?: () => void;
  shared?: GearSetup;
  stock?: GearPart[] | null;
  carError?: boolean;
}) {
  const first = cars.find((c) => c.carId === initialCarId) ?? cars[0];
  const [carId, setCarId] = useState(first?.carId ?? "");
  const start = preset(first?.chassis);
  const baseline = {
    ...defaults,
    chassis: start?.name ?? "",
    internal: start?.internalRatio ?? defaults.internal,
  };
  const initial = shared ?? baseline;
  const [chassis, setChassis] = useState(preset(initial.chassis)?.name ?? "");
  const [internal, setInternal] = useState(String(initial.internal));
  const [pinion, setPinion] = useState(String(initial.pinion));
  const [spur, setSpur] = useState(String(initial.spur));
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [link, setLink] = useState("");
  const [saved, setSaved] = useState<GearSetup[] | null>(null);
  const storageKey = "phd:gearing:" + userId;
  const setup = { pinion: Number(pinion), spur: Number(spur), internal: Number(internal), chassis };
  const valid = validSetup(setup);
  const fdr = valid ? drive(setup) : 0;
  const ratio = valid ? computeGearRatio(setup.spur, setup.pinion) : 0;
  const selected = preset(chassis);
  const suggested = valid && stock ? trackPair(stock, setup.pinion, setup.spur, setup.internal) : null;
  const canImprove = suggested && Math.abs(suggested.fdr - trackTarget) < Math.abs(fdr - trackTarget) - 0.000001;
  const changed = () => {
    setMessage("");
    setLink("");
  };
  function apply(s: GearSetup) {
    changed();
    setPinion(String(s.pinion));
    setSpur(String(s.spur));
    setInternal(String(s.internal));
    setChassis(s.chassis);
  }
  function chooseChassis(value: string) {
    changed();
    setChassis(value);
    const found = preset(value);
    if (found) setInternal(String(found.internalRatio));
  }
  function readSaved(): GearSetup[] {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      return Array.isArray(data) ? data.filter(validSetup).slice(0, 12) : [];
    } catch {
      return [];
    }
  }
  function storeSaved(next: GearSetup[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
    } catch {
      setMessage("This browser cannot save comparisons. Copy the setup link instead.");
    }
  }
  async function copy() {
    const url = new URL("/calculator", window.location.origin);
    Object.entries(setup).forEach(([k, v]) => url.searchParams.set(k, String(v)));
    try {
      await navigator.clipboard.writeText(url.href);
      setMessage("Setup link copied.");
    } catch {
      setLink(url.href);
    }
  }
  async function save() {
    if (!valid || !carId || saving) return;
    setSaving(true);
    try {
      const result = await saveGearRatio(carId, userId, {
        spur: setup.spur,
        pinion: setup.pinion,
        internalRatio: setup.internal,
        ratio,
        fdr: Number(fdr.toFixed(2)),
      });
      setMessage(
        result.success
          ? "Saved " + fdr.toFixed(2) + ":1 to " + cars.find((c) => c.carId === carId)?.name + "."
          : result.error,
      );
    } catch {
      setMessage("Could not save the setup. Please try again.");
    } finally {
      setSaving(false);
    }
  }
  const slider = (name: "Pinion" | "Spur", value: string, set: (n: string) => void) => (
    <GearControl
      name={name}
      value={value}
      update={(v) => {
        changed();
        set(v);
      }}
    />
  );
  return (
    <div className="gear-tool space-y-4">
      <section className="gear-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>Gearing</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                const current = preset(cars.find((c) => c.carId === carId)?.chassis);
                apply({
                  ...defaults,
                  chassis: current?.name ?? "",
                  internal: current?.internalRatio ?? defaults.internal,
                });
              }}
            >
              Reset
            </button>
            <button type="button" aria-expanded={!!saved} onClick={() => setSaved(saved ? null : readSaved())}>
              My setups
            </button>
          </div>
        </div>
        {saved && (
          <div className="space-y-2 rounded-xl bg-zinc-100 p-3 dark:bg-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="gear-note">Compare up to 12 setups on this device</span>
              <button
                type="button"
                disabled={
                  !valid ||
                  saved.length >= 12 ||
                  saved.some(
                    (s) =>
                      s.chassis === chassis &&
                      s.internal === setup.internal &&
                      s.pinion === setup.pinion &&
                      s.spur === setup.spur,
                  )
                }
                onClick={() => storeSaved([setup, ...saved])}
              >
                Save current
              </button>
            </div>
            {saved.map((s, i) => (
              <div className="flex items-center gap-2" key={i}>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => apply(s)}>
                  {s.chassis || "Custom"} · {s.pinion}T / {s.spur}T × {s.internal} · {drive(s).toFixed(2)}:1
                  {valid && (
                    <span className="block font-normal">
                      Wheel speed {drive(s) > fdr ? "+" : ""}
                      {((drive(s) / fdr - 1) * 100).toFixed(1)}% vs saved at equal RPM
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={"Remove comparison " + (i + 1)}
                  onClick={() => storeSaved(saved.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="gear-columns gear-layout">
          <div className="gear-setup min-w-0 space-y-1.5">
            {cars.length > 0 && (
              <label className="gear-profile">
                Car profile
                <select
                  value={carId}
                  onChange={(e) => {
                    setCarId(e.target.value);
                    chooseChassis(preset(cars.find((c) => c.carId === e.target.value)?.chassis)?.name ?? "");
                  }}
                >
                  {cars.map((c) => (
                    <option key={c.carId} value={c.carId}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="grid grid-cols-[minmax(0,1fr)_5.75rem] gap-2">
              <label>
                Chassis
                <select value={chassis} onChange={(e) => chooseChassis(e.target.value)}>
                  <option value="">Custom</option>
                  {chassisOptions}
                </select>
              </label>
              <label>
                Internal ratio
                <input
                  type="number"
                  min="0.001"
                  max="100"
                  step="any"
                  inputMode="decimal"
                  value={internal}
                  onChange={(e) => {
                    changed();
                    setInternal(e.target.value);
                  }}
                />
              </label>
            </div>
            <p className="gear-note">
              {selected
                ? selected.internalRatio === setup.internal
                  ? "Chassis preset"
                  : "Custom ratio"
                : "Manual ratio"}{" "}
              · Check your gearbox manual.
            </p>
          </div>
          <div className="gear-diagram">
            {valid ? (
              <>
                <GearPreview spur={setup.spur} pinion={setup.pinion} />
                <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-300">Final drive ratio</div>
                    <output aria-label="Final drive ratio" className="text-4xl font-black tracking-tight text-amber-300">
                      {fdr.toFixed(2)}:1
                    </output>
                  </div>
                  <div className="text-right text-xs leading-5 text-slate-300">
                    Gear ratio {ratio.toFixed(2)}:1
                    <br />
                    {spur} ÷ {pinion} × {internal}
                  </div>
                </div>
                <div className="relative my-3 h-1.5 rounded-full bg-gradient-to-r from-blue-500 via-green-400 to-red-500">
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 h-3.5 -translate-y-1/2 rounded-sm border border-white/90 bg-white/20"
                    style={{ insetInline: targetInset + "%" }}
                  />
                  <span
                    className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-zinc-900"
                    style={{ left: scalePosition(fdr) + "%" }}
                  />
                </div>
                <div className="grid grid-cols-3 text-xs font-semibold">
                  <span className="text-blue-300">{scaleMax}+ · Too slow</span>
                  <span className="text-center text-green-300">{trackTarget} · Target</span>
                  <span className="text-right text-red-300">{scaleMin} · Fastest</span>
                </div>
              </>
            ) : (
              <div className="grid min-h-56 place-items-center text-center text-sm text-slate-300 sm:min-h-68">
                Enter valid gear sizes and an internal ratio to preview the gears.
              </div>
            )}
          </div>
          <div className="gear-inputs min-w-0 space-y-3">
            {slider("Pinion", pinion, setPinion)}
            {slider("Spur", spur, setSpur)}
          </div>
          <div className="gear-result">
            {valid ? (
              <div className="rounded-xl border border-white/15 bg-white/5 p-3 text-sm">
                <p className="font-bold">Track recommendation · {trackTarget}:1 FDR</p>
                <p className="mt-1 text-xs text-slate-300">
                  {inTrackRange(fdr) ? (
                    <span className="font-semibold text-teal-300">In range</span>
                  ) : fdr > trackTarget ? (
                    "Above range · Try a larger pinion"
                  ) : (
                    "Below range · Try a smaller pinion"
                  )}{" "}
                  · 8.5–9.5:1
                </p>
                {suggested && canImprove && (
                  <button
                    type="button"
                    className="gear-primary mt-3 w-full"
                    onClick={() => apply({ ...setup, pinion: suggested.p, spur: suggested.s })}
                  >
                    Try in-stock {suggested.p}T pinion + {suggested.s}T spur · {suggested.fdr.toFixed(2)}:1
                  </button>
                )}
              </div>
            ) : (
              <p role="alert">
                Enter whole teeth within the ranges shown and a positive internal ratio up to 100.
              </p>
            )}
          </div>
        </div>
        <p className="gear-note">
          At the same motor RPM, a larger pinion increases wheel speed. A larger spur increases torque at the
          wheels. The scale is illustrative.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={!valid} onClick={copy}>
            Copy setup link
          </button>
          {cars.length ? (
            <>
              {onEditCars ? (
                <button type="button" onClick={onEditCars}>
                  Garage
                </button>
              ) : (
                <Link href="/cars" className="text-sm font-semibold underline">
                  Garage
                </Link>
              )}
              <button type="button" className="gear-primary ml-auto" disabled={!valid || saving} onClick={save}>
                {saving ? "Saving…" : "Save to car profile"}
              </button>
            </>
          ) : carError ? (
            <p role="alert">Couldn’t load car profiles.</p>
          ) : onAddCar ? (
            <button onClick={onAddCar}>Create a car profile</button>
          ) : (
            <Link className="text-sm font-semibold underline" href="/cars/new">
              Create a car profile
            </Link>
          )}
        </div>
        {link && <input aria-label="Setup link" readOnly value={link} onFocus={(e) => e.target.select()} />}
        {message && (
          <p role="status" className="text-sm">
            {message}
          </p>
        )}
      </section>
      {stock !== undefined && (
        <GearShop
          stock={stock}
          pinion={setup.pinion}
          spur={setup.spur}
          choose={(kind, n) => {
            changed();
            (kind === "pinion" ? setPinion : setSpur)(String(n));
          }}
          pair={(p, s) => {
            changed();
            setPinion(String(p));
            setSpur(String(s));
          }}
        />
      )}
    </div>
  );
}
