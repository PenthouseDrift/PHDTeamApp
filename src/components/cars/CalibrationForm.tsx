"use client";

import { useState } from "react";

interface CustomParamInput {
  name: string;
  value: string;
}

interface CalibrationFormData {
  name: string;
  [key: string]: unknown;
  customParams: CustomParamInput[];
}

interface CalibrationFormProps {
  onSubmit: (data: CalibrationFormData) => Promise<void>;
  initialData?: Partial<CalibrationFormData> & { internalRatio?: number };
}

interface FieldDef {
  key: string;
  label: string;
  type: "number" | "text" | "range";
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  placeholder?: string;
  maxLength?: number;
}

const sections: { title: string; fields: FieldDef[] }[] = [
  {
    title: "Steering & Alignment",
    fields: [
      { key: "frontCamber", label: "Front Camber", type: "number", min: -20, max: 20, step: 0.5, unit: "°" },
      { key: "rearCamber", label: "Rear Camber", type: "number", min: -20, max: 20, step: 0.5, unit: "°" },
      { key: "frontToe", label: "Front Toe", type: "number", min: -20, max: 20, step: 0.5, unit: "°" },
      { key: "rearToe", label: "Rear Toe", type: "number", min: -20, max: 20, step: 0.5, unit: "°" },
      { key: "frontCaster", label: "Front Caster", type: "number", min: 0, max: 30, step: 1, unit: "°" },
      { key: "ackermann", label: "Ackermann", type: "number", min: -100, max: 100, step: 5, unit: "%" },
      { key: "steeringAngle", label: "Steering Angle / Throw", type: "number", min: 0, max: 90, step: 1, unit: "°" },
    ],
  },
  {
    title: "Suspension & Shocks",
    fields: [
      { key: "frontRideHeight", label: "Front Ride Height", type: "number", min: 0, max: 50, step: 0.5, unit: "mm" },
      { key: "rearRideHeight", label: "Rear Ride Height", type: "number", min: 0, max: 50, step: 0.5, unit: "mm" },
      { key: "frontSpringRate", label: "Front Spring", type: "text", placeholder: "e.g. Silver / Soft" },
      { key: "rearSpringRate", label: "Rear Spring", type: "text", placeholder: "e.g. Gold / Medium" },
      { key: "frontOilWeight", label: "Front Oil Weight / Thickness", type: "text", placeholder: "e.g. 350cSt / 30wt" },
      { key: "rearOilWeight", label: "Rear Oil Weight / Thickness", type: "text", placeholder: "e.g. 300cSt / 25wt" },
      { key: "frontOilBrand", label: "Front Oil Brand / Type", type: "text", placeholder: "e.g. Yokomo Silicone" },
      { key: "rearOilBrand", label: "Rear Oil Brand / Type", type: "text", placeholder: "e.g. Yokomo Silicone" },
      { key: "frontPistonHoles", label: "Front Piston Holes", type: "number", min: 0, max: 20, step: 1 },
      { key: "rearPistonHoles", label: "Rear Piston Holes", type: "number", min: 0, max: 20, step: 1 },
      { key: "frontPistonHoleSize", label: "Front Piston Hole Size", type: "text", placeholder: "e.g. 1.2mm" },
      { key: "rearPistonHoleSize", label: "Rear Piston Hole Size", type: "text", placeholder: "e.g. 1.2mm" },
      { key: "frontShockLength", label: "Front Shock Length", type: "number", min: 0, max: 200, step: 0.5, unit: "mm" },
      { key: "rearShockLength", label: "Rear Shock Length", type: "number", min: 0, max: 200, step: 0.5, unit: "mm" },
      { key: "frontShockBrand", label: "Front Shock Brand", type: "text", placeholder: "e.g. Overdose / TRF" },
      { key: "rearShockBrand", label: "Rear Shock Brand", type: "text", placeholder: "e.g. Overdose / TRF" },
      { key: "frontORings", label: "Front O-Rings Used", type: "text", placeholder: "e.g. Muchmore Red" },
      { key: "rearORings", label: "Rear O-Rings Used", type: "text", placeholder: "e.g. Muchmore Red" },
      { key: "frontDroop", label: "Front Droop", type: "number", min: 0, max: 50, step: 0.5, unit: "mm" },
      { key: "rearDroop", label: "Rear Droop", type: "number", min: 0, max: 50, step: 0.5, unit: "mm" },
    ],
  },
  {
    title: "Drivetrain & Electronics",
    fields: [
      { key: "motorTurns", label: "Motor Turns", type: "number", min: 1, max: 30, step: 0.5, unit: "T" },
      { key: "motorTiming", label: "Motor Timing", type: "number", min: 0, max: 60, step: 1, unit: "°" },
      { key: "motorPlacement", label: "Motor Placement", type: "text", placeholder: "e.g. High Mount, Rear Low, Mid" },
      { key: "spurGear", label: "Spur Gear", type: "number", min: 0, max: 200, step: 1, unit: "T" },
      { key: "pinionGear", label: "Pinion Gear", type: "number", min: 0, max: 100, step: 1, unit: "T" },
      { key: "finalDriveRatio", label: "Final Drive Ratio (FDR)", type: "number", min: 0, max: 50, step: 0.01 },
      { key: "gyroGain", label: "Gyro Gain", type: "range", min: 0, max: 100, step: 1 },
      { key: "throttleExpo", label: "Throttle Expo", type: "range", min: -100, max: 100, step: 1 },
      { key: "steeringExpo", label: "Steering Expo", type: "range", min: -100, max: 100, step: 1 },
      { key: "boost", label: "Boost", type: "range", min: 0, max: 100, step: 1 },
      { key: "turbo", label: "Turbo", type: "range", min: 0, max: 100, step: 1 },
    ],
  },
  {
    title: "Geometry & Weight",
    fields: [
      { key: "frontTrackWidth", label: "Front Track Width", type: "number", min: 0, max: 250, step: 1, unit: "mm" },
      { key: "rearTrackWidth", label: "Rear Track Width", type: "number", min: 0, max: 250, step: 1, unit: "mm" },
      { key: "wheelbase", label: "Wheelbase", type: "number", min: 0, max: 300, step: 1, unit: "mm" },
      { key: "totalWeight", label: "Total Weight", type: "number", min: 0, max: 5000, step: 10, unit: "g" },
      { key: "batteryPosition", label: "Battery Position", type: "text", placeholder: "e.g. Front / Mid / Rear" },
    ],
  },
  {
    title: "Tyres",
    fields: [
      { key: "frontTyres", label: "Front Tyres", type: "text", placeholder: "e.g. DS Racing Drift Element" },
      { key: "rearTyres", label: "Rear Tyres", type: "text", placeholder: "e.g. DS Racing Drift Element" },
    ],
  },
];

// Calculate with the gear change so the displayed and submitted values stay in sync.
function withGearRatio(values: Record<string, string | number>, ratio: number | null) {
  const spur = Number(values.spurGear);
  const pinion = Number(values.pinionGear);
  if (!ratio || !(spur > 0 && pinion > 0)) return values;
  return { ...values, finalDriveRatio: Number(((spur / pinion) * ratio).toFixed(3)) };
}

export default function CalibrationForm({ onSubmit, initialData }: CalibrationFormProps) {
  const internalRatio = initialData?.internalRatio ?? null;

  const [name, setName] = useState(initialData?.name ?? "");
  const [values, setValues] = useState<Record<string, string | number>>(() => {
    const initial: Record<string, string | number> = {};
    for (const section of sections) {
      for (const field of section.fields) {
        const val = initialData?.[field.key];
        if (field.type === "text") {
          initial[field.key] = (val as string) ?? "";
        } else {
          initial[field.key] = (val as number) ?? (field.key === "throttleEPA" || field.key === "steeringEPA" ? 100 : 0);
        }
      }
    }
    return withGearRatio(initial, internalRatio);
  });

  const [customParams, setCustomParams] = useState<CustomParamInput[]>(
    (initialData?.customParams as CustomParamInput[]) ?? []
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateValue(key: string, val: string | number) {
    setValues(prev => {
      if (prev[key] === val) return prev;
      const next = { ...prev, [key]: val };
      return key === "spurGear" || key === "pinionGear" ? withGearRatio(next, internalRatio) : next;
    });
  }

  function addCustomParam() {
    if (customParams.length >= 10) return;
    setCustomParams([...customParams, { name: "", value: "" }]);
  }

  function removeCustomParam(index: number) {
    setCustomParams(customParams.filter((_, i) => i !== index));
  }

  function updateCustomParam(index: number, field: "name" | "value", val: string) {
    const updated = [...customParams];
    updated[index] = { ...updated[index], [field]: val };
    setCustomParams(updated);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Setup name is required");
      return;
    }

    setSubmitting(true);
    try {
      const data: CalibrationFormData = {
        name: name.trim(),
        ...values,
        customParams: customParams.filter((p) => p.name.trim() && p.value.trim()),
      };
      await onSubmit(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Name */}
      <div>
        <label htmlFor="cal-name" className="block text-sm font-medium text-zinc-600 dark:text-zinc-300">
          Setup Name
        </label>
        <input
          id="cal-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Track Day Grip Setup"
          maxLength={50}
          className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-zinc-50 px-4 py-2.5 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 placeholder-zinc-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
        />
      </div>

      {/* Parameter Sections */}
      {sections.map((section) => (
        <fieldset key={section.title} className="min-w-0 space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <legend className="text-base font-bold tracking-tight text-zinc-900 dark:text-white">
              {section.title}
            </legend>
            {section.title === "Drivetrain & Electronics" && internalRatio && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                ⚙️ {internalRatio}:1 ratio · FDR auto-calculates
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {section.fields.map((field) => (
              <div key={field.key}>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                  {field.label}
                  {field.unit && <span className="text-zinc-600 dark:text-zinc-400 ml-1">({field.unit})</span>}
                </label>
                {field.type === "range" ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      aria-label={field.label}
                      min={field.min}
                      max={field.max}
                      step={1}
                      value={Number(values[field.key]) || 0}
                      onChange={(e) => updateValue(field.key, Number(e.target.value))}
                      className="min-w-0 flex-1 accent-amber-500"
                    />
                    <input
                      type="text"
                      aria-label={field.label}
                      inputMode="numeric"
                      value={values[field.key]}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "") {
                          updateValue(field.key, 0);
                        } else {
                          const num = parseInt(val, 10);
                          if (!isNaN(num)) updateValue(field.key, num);
                        }
                      }}
                      className="w-14 text-center rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                ) : field.type === "text" ? (
                  <input
                    type="text"
                    aria-label={field.label}
                    value={values[field.key] as string}
                    onChange={(e) => updateValue(field.key, e.target.value)}
                    placeholder={field.placeholder}
                    maxLength={field.maxLength ?? 50}
                    className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 placeholder-zinc-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      aria-label={field.label}
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      value={Number(values[field.key]) || 0}
                      onChange={(e) => updateValue(field.key, Number(e.target.value))}
                      className="min-w-0 flex-1 accent-amber-500"
                    />
                    <input
                      type="text"
                      aria-label={field.label}
                      inputMode="decimal"
                      value={values[field.key]}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "" || val === "-" || val === "-." || val === ".") {
                          updateValue(field.key, val as unknown as number);
                        } else {
                          const num = parseFloat(val);
                          if (!isNaN(num)) updateValue(field.key, num);
                        }
                      }}
                      className="w-16 text-center rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </fieldset>
      ))}

      {/* Custom Parameters */}
      <fieldset className="min-w-0 space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 sm:p-5">
        <div className="flex items-center justify-between">
          <legend className="text-base font-bold tracking-tight text-zinc-900 dark:text-white">
            Custom Parameters
          </legend>
          <button
            type="button"
            onClick={addCustomParam}
            disabled={customParams.length >= 10}
            className="text-xs font-medium text-zinc-600 bg-zinc-100 px-3 py-1.5 rounded-lg hover:bg-zinc-200 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            + Add
          </button>
        </div>
        {customParams.length === 0 && (
          <p className="text-xs text-zinc-500">No custom parameters. Add up to 10.</p>
        )}
        {customParams.map((param, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              type="text"
              aria-label={`Parameter ${index + 1} name`}
              value={param.name}
              onChange={(e) => updateCustomParam(index, "name", e.target.value)}
              placeholder="Name"
              maxLength={30}
              className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 placeholder-zinc-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
            <input
              type="text"
              aria-label={`Parameter ${index + 1} value`}
              value={param.value}
              onChange={(e) => updateCustomParam(index, "value", e.target.value)}
              placeholder="Value"
              maxLength={30}
              className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 placeholder-zinc-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
            <button
              type="button"
              aria-label={`Remove parameter ${index + 1}`}
              onClick={() => removeCustomParam(index)}
              className="p-2 text-zinc-500 hover:text-red-400"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        ))}
      </fieldset>

      {/* Error */}
      {error && (
        <div className="rounded-lg bg-red-900/30 border border-red-800 p-3">
          <p className="text-sm text-red-400">{error}</p>
        </div>
      )}

      {/* Submit */}
      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-medium text-black transition-colors hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {submitting ? "Saving..." : "Save Calibration"}
      </button>
    </form>
  );
}
