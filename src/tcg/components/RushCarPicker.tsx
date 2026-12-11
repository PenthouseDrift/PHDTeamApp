"use client";

import { useState, type CSSProperties } from "react";
import { FullArtCard } from "@/components/cards/FullArtCard";
import type { MemberCard } from "@/lib/card-roll";

export interface RushCarOption {
  card: MemberCard;
  /** How much this car widens the green gate, as a fraction (0.04 is 4%). */
  bonus: number;
  /** Repair units left, and the most it had. Null when the card doesn't say. */
  left: number | null;
  max: number | null;
  /** Broken down: it needs a repair consumable before it can race. */
  broken: boolean;
}

const PAGE_SIZE = 6;
const percent = (fraction: number) => `${Math.round(fraction * 1000) / 10}%`;

/**
 * Pick the car for a Pit Lane Rush run by tapping its card. The cards show a page at a time (six), the cars that are ready and
 * widen the gate most first, so the screen stays light however many cards a member has. Every run uses one repair unit of the
 * car, so each card shows how many it has left, and a broken car opens its repair instead of being picked.
 */
export function RushCarPicker({
  options,
  selectedId,
  onSelect,
  onRepair,
  wearPerRun,
}: {
  options: RushCarOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** Open the repair for a broken car. */
  onRepair: (card: MemberCard) => void;
  /** Repair units a run uses. */
  wearPerRun: number;
}) {
  const pages = Math.max(1, Math.ceil(options.length / PAGE_SIZE));
  const selectedIndex = options.findIndex((o) => o.card.id === selectedId);
  const [page, setPage] = useState(() => Math.max(0, Math.floor(selectedIndex / PAGE_SIZE)));
  const shown = options.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  return (
    <section aria-label="Choose your car" className="w-full space-y-2.5 text-left">
      <div className="flex items-center justify-between gap-2 px-1">
        <h4 className="text-[11px] font-black uppercase tracking-[0.2em] text-zinc-300">Choose your car</h4>
        {pages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              aria-label="Previous cars"
              className="gx-tap inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/10 text-sm font-black text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-30"
            >
              <span aria-hidden>‹</span>
            </button>
            <span className="min-w-12 text-center text-[11px] font-bold tabular-nums text-zinc-400" aria-live="polite">
              {page + 1} / {pages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}
              disabled={page >= pages - 1}
              aria-label="Next cars"
              className="gx-tap inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/10 text-sm font-black text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-30"
            >
              <span aria-hidden>›</span>
            </button>
          </div>
        )}
      </div>

      <ul className="grid grid-cols-3 gap-2 sm:gap-3">
        {shown.map((o, i) => {
          const isSelected = o.card.id === selectedId && !o.broken;
          const lastRun = !o.broken && o.left !== null && o.left <= wearPerRun;
          return (
            <li key={o.card.id} className="mg-deal min-w-0" style={{ "--i": i } as CSSProperties}>
              <button
                type="button"
                onClick={() => (o.broken ? onRepair(o.card) : onSelect(o.card.id))}
                aria-pressed={o.broken ? undefined : isSelected}
                aria-label={
                  o.broken
                    ? `${o.card.name} has broken down. Open the repair`
                    : `${o.card.name}, gate ${percent(o.bonus)} wider, ${o.left ?? "unknown"} repair units left${lastRun ? ", its last run" : ""}${isSelected ? ", selected" : ""}`
                }
                className={`gx-tap relative block w-full rounded-xl border-2 p-0.5 transition duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 [touch-action:manipulation] ${
                  o.broken
                    ? "border-rose-500/60 hover:border-rose-400"
                    : isSelected
                      ? "-translate-y-1 border-amber-400 shadow-[0_0_22px_rgba(245,158,11,0.65)]"
                      : "border-white/15 opacity-80 hover:-translate-y-0.5 hover:border-white/50 hover:opacity-100"
                }`}
              >
                <span className={`block ${o.broken ? "opacity-40 grayscale" : ""}`}>
                  <FullArtCard card={o.card} showDurability={false} />
                </span>
                {o.broken ? (
                  <span className="absolute inset-x-0.5 top-1/3 flex flex-col items-center gap-0.5 rounded-lg bg-black/80 py-1.5 text-center">
                    <span aria-hidden className="text-lg">
                      🔧
                    </span>
                    <span className="text-[10px] font-black uppercase leading-tight tracking-wide text-rose-300">Needs repair</span>
                  </span>
                ) : null}
                <span
                  className={`mt-0.5 block rounded-lg py-0.5 text-center text-[11px] font-black leading-tight ${
                    o.broken ? "bg-rose-500/20 text-rose-300" : isSelected ? "bg-amber-500 text-black" : "bg-white/10 text-zinc-300"
                  }`}
                >
                  {o.broken ? "Tap to repair" : `+${percent(o.bonus)} gate`}
                </span>
                {!o.broken && (
                  <span
                    className={`mt-0.5 block rounded-lg py-0.5 text-center text-[10px] font-bold leading-tight ${lastRun ? "bg-amber-500/20 text-amber-300" : "bg-black/40 text-zinc-400"}`}
                  >
                    🔧 {o.left ?? "?"}
                    {o.max ? `/${o.max}` : ""} {lastRun ? "· last run" : "left"}
                  </span>
                )}
                {isSelected && (
                  <span
                    aria-hidden
                    className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-xs font-black text-black shadow-lg"
                  >
                    ✓
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {selected && !selected.broken && (
        <p className="px-1 text-center text-[11px] text-zinc-400">
          <strong className="text-zinc-200">{selected.card.name}</strong> makes the green gate {percent(selected.bonus)} wider.
          Each run uses {wearPerRun} of its repair units.
        </p>
      )}
    </section>
  );
}
