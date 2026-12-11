"use client";

import type { CarProfile } from "@/types";

/** What the Home page's garage strip can open: the garage, the add car form, or one car. */
export type GarageTarget = { view?: "add"; carId?: string };

/**
 * The member's own RC cars as one slim strip at the top of the game's Home page: a Garage button, then a swipeable row of
 * small car chips, then an add button. Not their cards: these are the real cars from their garage, which the game can later
 * build cards from. Tapping a car or the Garage button goes to the garage (see `onOpenGarage`).
 */
export function GarageSummary({ cars, onOpenGarage }: { cars: CarProfile[]; onOpenGarage: (target?: GarageTarget) => void }) {
  return (
    <section
      aria-label="My Garage"
      className="gx-fade-up flex items-center gap-2 rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <button
        type="button"
        onClick={() => onOpenGarage()}
        aria-label={`My Garage, ${cars.length} car${cars.length === 1 ? "" : "s"}. Open your garage`}
        className="gx-tap flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-amber-500/15 px-2.5 text-xs font-black uppercase tracking-wide text-amber-700 transition-colors hover:bg-amber-500/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-amber-300"
      >
        <span aria-hidden>🏎️</span>
        <span>Garage</span>
        <span className="rounded-full bg-amber-500 px-1.5 text-[11px] font-black tabular-nums text-black">{cars.length}</span>
      </button>

      {cars.length === 0 ? (
        <p className="min-w-0 flex-1 truncate text-xs text-zinc-500 dark:text-zinc-400">Add your RC car for AI tuning help</p>
      ) : (
        <ul className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto overscroll-x-contain">
          {cars.map((car) => (
            <li key={car.carId} className="shrink-0">
              <button
                type="button"
                onClick={() => onOpenGarage({ carId: car.carId })}
                aria-label={`${car.name}${car.chassis ? `, ${car.chassis}` : ""}: open your garage`}
                className="gx-tap flex min-h-11 max-w-[11rem] items-center gap-1.5 rounded-xl border border-zinc-200 py-1 pl-1 pr-2.5 text-left transition-colors hover:border-amber-500/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-zinc-700"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-800">
                  {car.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={car.images[0]} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span aria-hidden className="text-sm">
                      🏎️
                    </span>
                  )}
                </span>
                <span className="truncate text-xs font-bold text-zinc-900 dark:text-zinc-100">{car.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => onOpenGarage({ view: "add" })}
        aria-label="Add a car"
        className="gx-tap flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-lg font-black text-black transition-colors hover:bg-amber-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
      >
        <span aria-hidden>+</span>
      </button>
    </section>
  );
}
