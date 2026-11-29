"use client";

import { useCallback, useEffect, useState } from "react";
import { FullArtCard } from "@/components/cards/FullArtCard";
import { rarityLabel } from "@/lib/card-roll";
import type { FullArtCardData } from "@/lib/full-art-card";
import { getAlbumAction } from "@/tcg/actions";
import type { AlbumCard, AlbumData, AlbumPack } from "@/tcg/album-types";
import { CardLightbox } from "@/tcg/components/PackContentsView";
import { CardGridSkeleton, Shimmer } from "@/tcg/ui/Shimmer";

const panel = "rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-5";
const gridCls = "grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5";

/** A thin bar showing how much of something is collected. */
function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
    >
      <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * One sticker. A card the member has is shown in full colour; one they have not is the same picture in dark grey, so they
 * can see what is still to find. Tapping either opens it larger.
 */
function Sticker({ item, onZoom }: { item: AlbumCard; onZoom: (item: AlbumCard) => void }) {
  const { card, collected } = item;
  return (
    <li className="space-y-1.5">
      <button
        type="button"
        onClick={() => onZoom(item)}
        aria-label={`${card.name}, ${rarityLabel(card.tier)}, ${collected ? "collected" : "not collected yet"}. View larger`}
        className="relative block w-full cursor-zoom-in rounded-xl text-left transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      >
        <div className={collected ? "" : "pointer-events-none grayscale brightness-[0.45] contrast-75"}>
          <FullArtCard card={card} showDurability={false} className="drop-shadow-lg" />
        </div>
        {collected ? (
          <span
            aria-hidden="true"
            className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-xs font-black text-white shadow"
          >
            ✓
          </span>
        ) : (
          <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-3xl text-zinc-300/80">
            🔒
          </span>
        )}
      </button>
      <p className={`truncate px-1 text-xs font-bold ${collected ? "text-zinc-900 dark:text-zinc-100" : "text-zinc-500 dark:text-zinc-400"}`}>
        {card.name}
      </p>
    </li>
  );
}

function PackPage({ pack, onZoom }: { pack: AlbumPack; onZoom: (item: AlbumCard) => void }) {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-base font-black text-zinc-900 dark:text-zinc-100">{pack.name}</h3>
          <span className="text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {pack.collected} / {pack.total}
          </span>
        </div>
        <Progress done={pack.collected} total={pack.total} label={`${pack.name} collected`} />
        {pack.collected === pack.total && (
          <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">Complete! You have every card from this pack.</p>
        )}
      </div>

      {pack.tiers.map((t) => {
        const done = t.cards.filter((c) => c.collected).length;
        return (
          <section key={t.tier} aria-label={rarityLabel(t.tier)} className="space-y-3">
            <div className="flex items-baseline justify-between gap-3 border-b border-zinc-200 pb-1.5 dark:border-zinc-800">
              <h4 className="text-sm font-black uppercase tracking-wide text-zinc-900 dark:text-zinc-100">{rarityLabel(t.tier)}</h4>
              <span className="text-xs font-bold tabular-nums text-zinc-500 dark:text-zinc-400">
                {done} / {t.cards.length}
              </span>
            </div>
            <ul className={gridCls}>
              {t.cards.map((item) => (
                <Sticker key={item.card.id ?? item.card.name} item={item} onZoom={onZoom} />
              ))}
            </ul>
          </section>
        );
      })}

      {pack.bonus.length > 0 && (
        <section aria-label="Rare bonus cards" className="space-y-3">
          <div className="flex items-baseline justify-between gap-3 border-b border-fuchsia-300/50 pb-1.5 dark:border-fuchsia-500/30">
            <h4 className="text-sm font-black uppercase tracking-wide text-fuchsia-600 dark:text-fuchsia-300">★ Rare bonus cards</h4>
            <span className="text-xs font-bold tabular-nums text-zinc-500 dark:text-zinc-400">
              {pack.bonus.filter((c) => c.collected).length} / {pack.bonus.length}
            </span>
          </div>
          <ul className={gridCls}>
            {pack.bonus.map((item) => (
              <Sticker key={item.card.id ?? item.card.name} item={item} onZoom={onZoom} />
            ))}
          </ul>
        </section>
      )}

      {pack.hasDrawnCards && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Some cards in this pack are drawn from a car when you open it. Those are one of a kind, so they are not part of the album.
        </p>
      )}
    </div>
  );
}

/**
 * The sticker book. Every pack has a page that lists the fixed cards it can give: the ones the member has are in colour and
 * the rest are greyed out. A card stays collected even after it is sold or traded away. Loads each time the tab is opened,
 * so a card from a pack that was just opened is already filled in.
 */
export function AlbumTab({ initialPackId = null }: { initialPackId?: string | null }) {
  const [state, setState] = useState<{ data: AlbumData | null; error: string | null } | null>(null);
  // Opens on this pack's page when given one (from the collections summary on Home). An unknown id falls back to the first page.
  const [selectedId, setSelectedId] = useState<string | null>(initialPackId);
  const [zoomed, setZoomed] = useState<AlbumCard | null>(null);

  // Goes up to load the album again (the "Try again" button).
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setState(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getAlbumAction()
      .then((res) => {
        if (!cancelled) setState(res.success ? { data: res.data, error: null } : { data: null, error: res.error });
      })
      .catch(() => {
        if (!cancelled) setState({ data: null, error: "Could not load your album. Please try again." });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const data = state?.data ?? null;
  const pack = data ? (data.packs.find((p) => p.packId === selectedId) ?? data.packs[0] ?? null) : null;
  const closeZoom = useCallback(() => setZoomed(null), []);

  return (
    <div className="space-y-4">
      <section className={panel} aria-label="Album progress">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Album</h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">Collect every card from every pack. Cards you have not found yet are greyed out.</p>
          </div>
          {data && (
            <span className="shrink-0 text-right">
              <span className="block text-2xl font-black leading-none tabular-nums text-amber-600 dark:text-amber-400">
                {data.collected}
                <span className="text-base text-zinc-400"> / {data.total}</span>
              </span>
              <span className="block text-[11px] font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Collected</span>
            </span>
          )}
        </div>
        {data && data.total > 0 && (
          <div className="mt-3">
            <Progress done={data.collected} total={data.total} label="All cards collected" />
          </div>
        )}
      </section>

      {!state && (
        <section className={`${panel} space-y-4`} aria-label="Loading your album">
          <Shimmer className="h-4 w-1/2" />
          <CardGridSkeleton count={5} className={gridCls} label="Loading your album" />
        </section>
      )}

      <div role="status" aria-live="polite">
        {state?.error && (
          <div className={`${panel} space-y-3`}>
            <p className="text-sm font-bold text-red-500">{state.error}</p>
            <button
              type="button"
              onClick={retry}
              className="gx-tap inline-flex min-h-11 items-center rounded-xl border border-zinc-300 px-4 text-sm font-bold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              Try again
            </button>
          </div>
        )}
      </div>

      {data && data.packs.length === 0 && (
        <p className={`${panel} text-sm text-zinc-500 dark:text-zinc-400`}>
          No packs have collectable cards yet. Check back soon.
        </p>
      )}

      {data && pack && (
        <>
          {data.packs.length > 1 && (
            <div role="radiogroup" aria-label="Choose a pack" className="flex flex-wrap gap-2">
              {data.packs.map((p) => {
                const active = p.packId === pack.packId;
                return (
                  <button
                    key={p.packId}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setSelectedId(p.packId)}
                    className={`gx-tap inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 text-sm font-black transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400/70 ${
                      active
                        ? "border-amber-500 bg-amber-500 text-black"
                        : "border-zinc-300 bg-white text-zinc-800 hover:border-amber-500 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                    }`}
                  >
                    <span>{p.name}</span>
                    <span className={`text-xs font-bold tabular-nums ${active ? "text-black/70" : "text-zinc-500 dark:text-zinc-400"}`}>
                      {p.collected}/{p.total}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <section className={panel} aria-label={`${pack.name} album page`}>
            <PackPage pack={pack} onZoom={setZoomed} />
          </section>
        </>
      )}

      {zoomed && <CardLightbox card={zoomed.card as FullArtCardData} locked={!zoomed.collected} onClose={closeZoom} />}
    </div>
  );
}
