"use client";

import { Suspense, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { deleteCar } from "@/actions/cars";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { TabSkeleton } from "@/tcg/ui/Shimmer";
import type { CarProfile } from "@/types";

// The forms and tools are loaded only when they are opened, so the rest of the game does not get heavier.
const CarEditor = dynamic(() => import("@/components/cars/CarEditor").then((m) => m.CarEditor), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading the car form" />,
});
const GearCalculator = dynamic(() => import("@/components/cars/GearCalculator").then((m) => m.GearCalculator), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading the gear calculator" />,
});
const AlignmentGuide = dynamic(() => import("@/components/cars/AlignmentGuide").then((m) => m.AlignmentGuide), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading the alignment guide" />,
});
const TuningAdvisorClient = dynamic(() => import("@/app/(protected)/tuning-advisor/TuningAdvisorClient"), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading the AI Tuning Advisor" />,
});

export type GarageView =
  | { kind: "list" }
  | { kind: "add" }
  | { kind: "edit"; carId: string }
  | { kind: "tune"; carId?: string }
  | { kind: "calc"; carId?: string }
  | { kind: "align" };

const panel = "rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-5";
const primaryBtn =
  "gx-tap inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-sm font-black text-black transition-colors hover:bg-amber-400 disabled:opacity-50";
const secondaryBtn =
  "gx-tap inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-300 px-3.5 text-sm font-bold text-zinc-800 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800";
const smallBtn =
  "gx-tap inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border border-zinc-300 px-2 text-xs font-bold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800";

/**
 * The member's garage inside the game: the RC cars they own themselves (not cards), with the same tools as the garage in the
 * main app. Add or change a car, get setup advice from the AI Tuning Advisor, work out gear and final drive ratios, and learn what
 * each alignment setting does in the alignment guide. Nothing here
 * changes the page address, so the player stays in the game. `cars` is the list the page loaded; changes are passed up through
 * `onCarsChange` so the rest of the game (the Home page's garage section) stays in step.
 */
export function GarageTab({
  userId,
  cars,
  onCarsChange,
  initialView = { kind: "list" },
}: {
  userId: string;
  cars: CarProfile[];
  onCarsChange: (cars: CarProfile[]) => void;
  initialView?: GarageView;
}) {
  const [view, setView] = useState<GarageView>(initialView);
  const [deleting, setDeleting] = useState<CarProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toList = () => setView({ kind: "list" });

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    setError(null);
    try {
      const res = await deleteCar(deleting.carId, userId);
      if (res.success) onCarsChange(cars.filter((c) => c.carId !== deleting.carId));
      else setError(res.error);
    } catch {
      setError("Could not delete that car. Please try again.");
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  const back = (
    <button
      type="button"
      onClick={toList}
      className="gx-tap inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-black uppercase tracking-wider text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
    >
      <span aria-hidden>←</span> Garage
    </button>
  );

  if (view.kind === "add" || view.kind === "edit") {
    return (
      <div className="space-y-3">
        {back}
        <div className={panel}>
          <CarEditor
            mode={view.kind === "add" ? "create" : "edit"}
            carId={view.kind === "edit" ? view.carId : undefined}
            userId={userId}
            onSaved={(saved) => {
              onCarsChange(view.kind === "add" ? [saved, ...cars] : cars.map((c) => (c.carId === saved.carId ? saved : c)));
              toList();
            }}
            onCancel={toList}
          />
        </div>
      </div>
    );
  }

  if (view.kind === "tune") {
    return (
      <div className="space-y-3">
        {back}
        <div className="space-y-1">
          <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100">AI Tuning Advisor</h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">AI-powered calibration recommendations, powered by Gemini AI.</p>
        </div>
        <Suspense fallback={<TabSkeleton label="Loading the AI Tuning Advisor" />}>
          <TuningAdvisorClient initialCarId={view.carId} />
        </Suspense>
      </div>
    );
  }

  if (view.kind === "calc") {
    return (
      <div className="space-y-3">
        {back}
        <div className="space-y-1">
          <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100">Gear Ratio Calculator</h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Calculate and save gear ratios for your cars.</p>
        </div>
        <GearCalculator
          cars={cars}
          userId={userId}
          initialCarId={view.carId}
          onAddCar={() => setView({ kind: "add" })}
          onEditCars={toList}
        />
      </div>
    );
  }

  if (view.kind === "align") {
    return (
      <div className="space-y-3">
        {back}
        <AlignmentGuide cars={cars} />
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <section className={`${panel} space-y-3`} aria-label="My Garage">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100">My Garage</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Your own RC drift cars. Keep their setups here, and get AI help tuning them.
            </p>
          </div>
          <button type="button" onClick={() => setView({ kind: "add" })} className={primaryBtn}>
            + Add a car
          </button>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button type="button" onClick={() => setView({ kind: "tune" })} className={`${secondaryBtn} justify-start !border-purple-500/40 !bg-purple-500/10 !text-purple-700 dark:!text-purple-300`}>
            <span aria-hidden>✨</span> AI Tuning Advisor
          </button>
          <button type="button" onClick={() => setView({ kind: "calc" })} className={`${secondaryBtn} justify-start`}>
            <span aria-hidden>⚙️</span> Gear ratio calculator
          </button>
          <button type="button" onClick={() => setView({ kind: "align" })} className={`${secondaryBtn} justify-start`}>
            <span aria-hidden>📐</span> Alignment help
          </button>
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm font-bold text-red-600 dark:text-red-300">
          {error}
        </p>
      )}

      {cars.length === 0 ? (
        <div className={`${panel} space-y-3 py-10 text-center`}>
          <p className="text-4xl" aria-hidden>
            🏎️
          </p>
          <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100">No cars in your garage yet</h3>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Add your first RC drift car to track its setup and use the AI tuning tools.</p>
          <div>
            <button type="button" onClick={() => setView({ kind: "add" })} className={primaryBtn}>
              Add your first car
            </button>
          </div>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cars.map((car) => (
            <li key={car.carId} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="relative aspect-video w-full overflow-hidden bg-zinc-100 dark:bg-zinc-800">
                {car.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={car.images[0]} alt={car.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-4xl text-zinc-400" aria-hidden>
                    🏎️
                  </div>
                )}
              </div>
              <div className="space-y-3 p-3.5">
                <div className="min-w-0">
                  <h3 className="truncate font-black text-zinc-900 dark:text-zinc-100">{car.name}</h3>
                  <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{car.chassis || "No chassis set"}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setView({ kind: "edit", carId: car.carId })} className={smallBtn}>
                    Edit
                  </button>
                  <button type="button" onClick={() => setView({ kind: "tune", carId: car.carId })} className={`${smallBtn} !border-purple-500/40 !text-purple-700 dark:!text-purple-300`}>
                    ✨ AI tune
                  </button>
                  <button type="button" onClick={() => setView({ kind: "calc", carId: car.carId })} className={smallBtn}>
                    Gears
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  {/* The full car page (saved setups and gear ratios). It opens in the same app, outside the game screen. */}
                  <Link href={`/cars/${car.carId}`} className="text-xs font-bold text-amber-600 hover:underline dark:text-amber-400">
                    Setups &amp; ratios →
                  </Link>
                  <button
                    type="button"
                    onClick={() => setDeleting(car)}
                    aria-label={`Delete ${car.name}`}
                    className="gx-tap min-h-10 rounded-lg px-2.5 text-xs font-bold text-red-500 hover:bg-red-500/10"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete Car"
        message={`Are you sure you want to delete "${deleting?.name ?? ""}"? This will also delete all calibration setups and images. This action cannot be undone.`}
        confirmLabel={busy ? "Deleting…" : "Delete"}
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
