"use client";

import { useEffect, useState } from "react";
import { createCar, getCar, updateCar } from "@/actions/cars";
import { deleteSpecSheet, getMemberSpecSheets } from "@/actions/spec-sheets";
import { getCommunityChassis, getMergedPartCategories } from "@/actions/custom-parts";
import ImageUploader from "@/components/ui/ImageUploader";
import { ChassisSelector } from "@/components/cars/ChassisSelector";
import { PartSelector } from "@/components/member-cards/PartSelector";
import { PART_CATEGORIES, emptyParts, type PartCategory, type PartKey, type PartValues } from "@/lib/rc-parts-data";
import { specSheetSummary, type CarSpecSheet } from "@/lib/spec-sheets";
import type { CarProfile } from "@/types";

/**
 * The form for adding a car to the garage, or changing one. It is used by the garage's own pages (/cars/new and
 * /cars/[carId]/edit) and by the garage inside the DriftClash game, so both behave the same. It does no navigation of its
 * own: it calls `onSaved` with the saved car or `onCancel`, and the page around it decides where to go next.
 */
export function CarEditor({
  mode,
  userId,
  carId,
  onSaved,
  onCancel,
}: {
  mode: "create" | "edit";
  userId: string;
  /** The car being changed (edit mode). */
  carId?: string;
  onSaved: (car: CarProfile) => void;
  onCancel: () => void;
}) {
  const editing = mode === "edit";
  const [name, setName] = useState("");
  const [chassis, setChassis] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [parts, setParts] = useState<PartValues>(emptyParts);
  const [specSheets, setSpecSheets] = useState<CarSpecSheet[]>([]);
  const [activeSpecId, setActiveSpecId] = useState<string | null>(null);
  const [loading, setLoading] = useState(editing);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // The parts and chassis other members have added, so a new option is offered to everyone and typing it again picks the same one.
  const [partCategories, setPartCategories] = useState<PartCategory[]>(PART_CATEGORIES);
  const [communityChassis, setCommunityChassis] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const [sheets, categories, chassisList] = await Promise.all([
        getMemberSpecSheets(userId).catch(() => [] as CarSpecSheet[]),
        getMergedPartCategories().catch(() => PART_CATEGORIES),
        getCommunityChassis().catch(() => [] as string[]),
      ]);
      if (cancelled) return;
      setSpecSheets(sheets);
      setPartCategories(categories);
      setCommunityChassis(chassisList);
      if (!editing || !carId) return;

      const result = await getCar(carId, userId);
      if (cancelled) return;
      if (result.success) {
        setName(result.data.name);
        setChassis(result.data.chassis || "");
        setImages(result.data.images);
        const matchingSheet =
          sheets.find((s) => s.carId === carId) ??
          sheets.find((s) => s.carName.toLowerCase() === result.data.name.trim().toLowerCase());
        if (result.data.parts) {
          setParts({ ...emptyParts(), ...result.data.parts });
          if (matchingSheet) setActiveSpecId(matchingSheet.id);
        } else if (matchingSheet) {
          setParts({ ...emptyParts(), ...matchingSheet.parts });
          setActiveSpecId(matchingSheet.id);
        }
      } else {
        setError(result.error);
      }
      setLoading(false);
    }
    load().catch(() => {
      if (!cancelled) {
        setError("Could not load this car. Please try again.");
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId, carId, editing]);

  function applySpecSheet(sheet: CarSpecSheet) {
    if (editing) {
      if (sheet.carName || sheet.name) setName(sheet.carName || sheet.name);
      if (sheet.chassis) setChassis(sheet.chassis);
    } else {
      setName(sheet.carName || sheet.name || "");
      setChassis(sheet.chassis || "");
    }
    if (sheet.photoUrl && !images.includes(sheet.photoUrl)) {
      setImages((prev) => [sheet.photoUrl, ...prev].slice(0, 10));
    }
    setParts({ ...emptyParts(), ...sheet.parts });
    setActiveSpecId(sheet.id);
    setFieldError(null);
  }

  async function handleRemoveSpecSheet(id: string) {
    const res = await deleteSpecSheet(id);
    if (res.success) {
      setSpecSheets(res.data.sheets);
      if (activeSpecId === id) setActiveSpecId(null);
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldError(null);

    if (!name.trim()) {
      setFieldError("Car name is required");
      return;
    }
    if (name.trim().length > 50) {
      setFieldError("Car name must be 50 characters or less");
      return;
    }

    setSubmitting(true);
    try {
      const data = { name: name.trim(), chassis: chassis || undefined, images, parts };
      const result = editing && carId ? await updateCar(carId, userId, data) : await createCar(userId, data);
      if (result.success) {
        onSaved(result.data);
      } else {
        setError(result.error);
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <p className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">Loading...</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">{editing ? "Edit Car" : "Add New Car"}</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          {editing
            ? "Update your car\u2019s name, photos, and spec sheet."
            : "Add your RC car with photos and electronics. Your car setup is automatically saved as a reusable Spec Sheet."}
        </p>
      </div>

      {/* Saved Spec Sheets Quick-Select */}
      {specSheets.length > 0 && (
        <div className="space-y-2.5 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div>
            <h2 className="text-xs font-black uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              {editing ? "Saved Spec Sheets" : "Quick-Fill from a Saved Spec Sheet"}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Click any saved spec sheet to populate the fields below.</p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {specSheets.map((s) => {
              const selected = activeSpecId === s.id;
              return (
                <div
                  key={s.id}
                  className={`flex items-center gap-2.5 rounded-xl border-2 p-2 text-left transition-colors ${
                    selected
                      ? "border-amber-500 bg-amber-500/10"
                      : "border-zinc-200 bg-zinc-50/60 hover:border-amber-400 dark:border-zinc-800 dark:bg-zinc-800/40"
                  }`}
                >
                  <button type="button" onClick={() => applySpecSheet(s)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                    {s.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.photoUrl} alt="" className="h-10 w-12 shrink-0 rounded-lg bg-zinc-200 object-cover dark:bg-zinc-700" />
                    ) : (
                      <span className="flex h-10 w-12 shrink-0 items-center justify-center rounded-lg bg-zinc-200 text-[10px] font-bold text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300">
                        SPEC
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-zinc-900 dark:text-zinc-100">{s.name}</span>
                      <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">{specSheetSummary(s)}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveSpecSheet(s.id)}
                    aria-label={`Delete spec sheet ${s.name}`}
                    className="shrink-0 rounded-lg p-1.5 text-xs text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Car Name */}
        <div>
          <label htmlFor="car-name" className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Car Name
          </label>
          <input
            id="car-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFieldError(null);
            }}
            placeholder="e.g. Yokomo YD-2SX III"
            maxLength={50}
            className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-zinc-900 placeholder-zinc-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
          {fieldError && <p className="mt-1.5 text-sm text-red-500">{fieldError}</p>}
          <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">{name.length}/50 characters</p>
        </div>

        {/* Chassis Selection */}
        <div>
          <label className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Chassis Model <span className="font-normal text-zinc-400">(Optional)</span>
          </label>
          <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">Selecting your chassis will auto-fill internal gear ratios in the Calculator.</p>
          <ChassisSelector value={chassis} onChange={setChassis} communityChassis={communityChassis} />
        </div>

        {/* Spec Sheet Electronics & Parts */}
        <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div>
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Spec Sheet — Electronics &amp; Parts <span className="font-normal text-zinc-400">(Optional)</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Saved as a selectable spec sheet you can use anytime when creating cars or opening card packs.
            </p>
          </div>
          <div className="space-y-3">
            {partCategories.map((c) => (
              <PartSelector
                key={c.key}
                category={c}
                value={parts[c.key]}
                onChange={(v) => setParts((p) => ({ ...p, [c.key as PartKey]: v }))}
              />
            ))}
          </div>
        </div>

        {/* Images */}
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Photos (Optional)</label>
            <span className="text-xs text-zinc-400">{images.length}/10 photos</span>
          </div>
          <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
            Upload multiple photos. The photo marked <span className="font-semibold text-amber-600 dark:text-amber-400">Active</span> is displayed as
            your main car photo.
          </p>

          {images.length > 0 && (
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {images.map((url, i) => (
                <div
                  key={url + i}
                  className={`group relative aspect-square overflow-hidden rounded-xl border-2 bg-zinc-100 transition-all ${
                    i === 0
                      ? "border-amber-500 shadow-md ring-2 ring-amber-500/20"
                      : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-800"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" className="h-full w-full object-cover" />

                  {i === 0 ? (
                    <span className="absolute left-2 top-2 flex items-center gap-1 rounded-md bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-black shadow-sm">
                      <svg className="h-3 w-3" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                      </svg>
                      Active Image
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setImages([url, ...images.filter((_, idx) => idx !== i)])}
                      className="absolute left-2 top-2 rounded-md bg-black/75 px-2 py-1 text-[10px] font-semibold text-white shadow-sm transition-colors hover:bg-amber-500 hover:text-black"
                    >
                      Set as Active
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setImages(images.filter((_, idx) => idx !== i))}
                    className="absolute right-2 top-2 rounded-full bg-red-600 p-1.5 text-white shadow-md transition-colors hover:bg-red-700"
                    title="Remove photo"
                    aria-label="Remove photo"
                  >
                    <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          )}

          {images.length < 10 && (
            <ImageUploader maxFiles={10 - images.length} maxSizeMB={5} onUploadComplete={(urls) => setImages([...images, ...urls])} />
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-900/30">
            <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
          </div>
        )}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-medium text-black transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (editing ? "Saving..." : "Creating...") : editing ? "Save Changes" : "Create Car"}
          </button>
        </div>
      </form>
    </div>
  );
}
