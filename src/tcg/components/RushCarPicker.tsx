"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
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
 * Pick the car for a Pit Lane Rush run by tapping its card. The cards show a page at a time (six), in the order given (best
 * first, including cars that need a repair), so the screen stays light however many cards a member has. Every run uses one repair unit of the
 * car, so each card shows how many it has left, and a broken car opens its repair instead of being picked.
 */
export function RushCarPicker({
  options,
  selectedId,
  onSelect,
  onRepair,
  wearPerRun,
  badge,
  describe,
  favourites,
  onToggleFavourite,
  previewBroken = false,
}: {
  options: RushCarOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** Open the repair for a broken car. */
  onRepair: (card: MemberCard) => void;
  /** Repair units a run uses. */
  wearPerRun: number;
  /** What each car's label says (another game can show its own number). Defaults to how much wider the gate is. */
  badge?: (option: RushCarOption) => string;
  /** The line under the cards about the selected car. Defaults to the gate width and the wear. */
  describe?: (option: RushCarOption) => ReactNode;
  /** Starred cars (the game lists them first), and starring or unstarring one. No stars are shown without these. */
  favourites?: ReadonlySet<string>;
  onToggleFavourite?: (cardId: string) => void;
  /** Tapping a car that needs a repair selects it (so the game can preview it) instead of opening the repair. */
  previewBroken?: boolean;
}) {
  const label = badge ?? ((o: RushCarOption) => `+${percent(o.bonus)} gate`);
  const pages = Math.max(1, Math.ceil(options.length / PAGE_SIZE));
  const selectedIndex = options.findIndex((o) => o.card.id === selectedId);
  // Always opens on the first page, where the best cars are.
  const [page, setPage] = useState(0);
  const shown = options.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  return (
    <section aria-label="Choose your car" className="w-full space-y-2.5 text-left">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <h4 className="text-[11px] font-black uppercase tracking-[0.2em] text-zinc-300">Choose your car</h4>
          {onToggleFavourite && (
            <p className="text-[10px] text-zinc-500">
              {favourites && favourites.size > 0 ? `★ ${favourites.size} favourite${favourites.size === 1 ? "" : "s"} first` : "Tap ☆ to put a car first"}
            </p>
          )}
        </div>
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
          const isSelected = o.card.id === selectedId && (!o.broken || previewBroken);
          const lastRun = !o.broken && o.left !== null && o.left <= wearPerRun;
          return (
            <li key={o.card.id} className="mg-deal relative min-w-0" style={{ "--i": i } as CSSProperties}>
              <button
                type="button"
                onClick={() => (o.broken && !previewBroken ? onRepair(o.card) : onSelect(o.card.id))}
                aria-pressed={o.broken && !previewBroken ? undefined : isSelected}
                aria-label={
                  o.broken
                    ? previewBroken
                      ? `${o.card.name}, needs a repair${isSelected ? ", selected" : ""}`
                      : `${o.card.name} has broken down. Open the repair`
                    : `${o.card.name}, ${label(o)}, ${o.left ?? "unknown"} repair units left${lastRun ? ", its last run" : ""}${isSelected ? ", selected" : ""}`
                }
                className={`gx-tap relative block w-full rounded-xl border-2 p-0.5 transition duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 [touch-action:manipulation] ${
                  o.broken
                    ? isSelected
                      ? "-translate-y-1 border-rose-400 shadow-[0_0_22px_rgba(244,63,94,0.6)]"
                      : "border-rose-500/60 hover:border-rose-400"
                    : isSelected
                      ? "-translate-y-1 border-amber-400 shadow-[0_0_22px_rgba(245,158,11,0.65)]"
                      : "border-white/15 opacity-80 hover:-translate-y-0.5 hover:border-white/50 hover:opacity-100"
                }`}
              >
                {/* A broken car stays easy to recognise: only slightly dimmed, with a small badge in the corner instead of a
                    banner across the picture. */}
                <span className="relative block">
                  <span className={`block ${o.broken ? "opacity-85 saturate-50" : ""}`}>
                    <FullArtCard card={o.card} showDurability={false} />
                  </span>
                  {o.broken && (
                    <span
                      aria-hidden
                      className="absolute bottom-1 right-1 flex h-7 w-7 items-center justify-center rounded-full border border-rose-300/70 bg-rose-600 text-sm shadow-[0_0_10px_rgba(244,63,94,0.7)]"
                    >
                      🔧
                    </span>
                  )}
                </span>
                <span
                  className={`mt-0.5 block rounded-lg py-0.5 text-center text-[11px] font-black leading-tight ${
                    o.broken ? "bg-rose-500/20 text-rose-300" : isSelected ? "bg-amber-500 text-black" : "bg-white/10 text-zinc-300"
                  }`}
                >
                  {o.broken ? "🔧 Needs repair" : label(o)}
                </span>
                {o.broken && !previewBroken && (
                  <span className="mt-0.5 block rounded-lg bg-black/40 py-0.5 text-center text-[10px] font-bold leading-tight text-rose-200">Tap to repair</span>
                )}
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
              {/* The favourite star sits beside the card's button, not inside it (a button can't hold another button). */}
              {onToggleFavourite && (
                <button
                  type="button"
                  onClick={() => onToggleFavourite(o.card.id)}
                  aria-pressed={!!favourites?.has(o.card.id)}
                  aria-label={favourites?.has(o.card.id) ? `Remove ${o.card.name} from favourites` : `Add ${o.card.name} to favourites`}
                  className={`gx-tap absolute -left-1.5 -top-1.5 z-10 flex h-8 w-8 items-center justify-center rounded-full border text-base leading-none shadow-lg transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 [touch-action:manipulation] ${
                    favourites?.has(o.card.id) ? "border-amber-300 bg-amber-400 text-black" : "border-white/25 bg-black/70 text-zinc-300 hover:text-amber-300"
                  }`}
                >
                  <span aria-hidden>{favourites?.has(o.card.id) ? "★" : "☆"}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {selected && !selected.broken && (
        <p className="px-1 text-center text-[11px] text-zinc-400">
          {describe ? (
            describe(selected)
          ) : (
            <>
              <strong className="text-zinc-200">{selected.card.name}</strong> makes the green gate {percent(selected.bonus)} wider.
              Each run uses {wearPerRun} of its repair units.
            </>
          )}
        </p>
      )}
    </section>
  );
}
