"use client";
import { manufacturer } from "../manufacturer";
import { ABILITIES, carAbility } from "../car-abilities";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FullArtCard } from "@/components/cards/FullArtCard";
import { RARITY_RANK, rarityLabel, type MemberCard } from "@/lib/card-roll";
import { otherCollectionCards } from "@/lib/collectible-id";
import type { FullArtCardData } from "@/lib/full-art-card";
import { carCardsFingerprint, loadAlbumData, peekAlbumData } from "@/tcg/album-cache";
import type { AlbumCard, AlbumData, AlbumPack } from "@/tcg/album-types";
import { CardLightbox } from "@/tcg/components/PackContentsView";
import { CardGridSkeleton, Shimmer } from "@/tcg/ui/Shimmer";

const panel = "rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-5";
const gridCls = "grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5";

/** A thin bar showing how much of something is collected. */
function Progress({ done, total, label, complete }: { done: number; total: number; label: string; complete?: boolean }) {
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
      <div className={`h-full rounded-full transition-all ${complete ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${pct}%` }} />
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
          Some cards in this pack are drawn from a car when you open it. Those are one of a kind, so they appear under Other once you have them.
        </p>
      )}
    </div>
  );
}

/** The id of the album's "Other" collection: the member's one of a kind cards that belong to no pack. */
const OTHER_PACK_ID = "other";

/** Builds the "Other" collection from the member's cards. Every card in it is owned, so it is always fully collected. */
function buildOtherPack(cards: MemberCard[]): AlbumPack | null {
  if (cards.length === 0) return null;
  const byTier = new Map<AlbumPack["tiers"][number]["tier"], AlbumCard[]>();
  for (const c of cards) {
    const list = byTier.get(c.tier) ?? [];
    list.push({ card: c as unknown as FullArtCardData, collected: true });
    byTier.set(c.tier, list);
  }
  const tiers = [...byTier.entries()]
    .sort((a, b) => RARITY_RANK[b[0]] - RARITY_RANK[a[0]])
    .map(([tier, list]) => ({ tier, cards: list }));
  return { packId: OTHER_PACK_ID, name: "Other", tiers, bonus: [], total: cards.length, collected: cards.length, hasDrawnCards: false };
}

/** One pack in the album: its own total and bar, which opens to show every card in it. */
function PackAccordion({
  pack,
  open,
  onToggle,
  onZoom,
}: {
  pack: AlbumPack;
  open: boolean;
  onToggle: () => void;
  onZoom: (item: AlbumCard) => void;
}) {
  const isOther = pack.packId === OTHER_PACK_ID;
  const complete = !isOther && pack.total > 0 && pack.collected === pack.total;
  const pct = pack.total > 0 ? Math.round((pack.collected / pack.total) * 100) : 0;
  const bodyId = `album-pack-${pack.packId}`;
  return (
    <section id={`album-pack-section-${pack.packId}`} aria-label={`${pack.name} collection`} className="scroll-mt-20 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h3>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          className="gx-tap flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500 dark:hover:bg-zinc-800/60 sm:p-5"
        >
          <span className="min-w-0 flex-1 space-y-2">
            <span className="flex items-baseline justify-between gap-3">
              <span className="truncate text-base font-black text-zinc-900 dark:text-zinc-100">{pack.name}</span>
              {isOther ? (
                <span className="shrink-0 text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {pack.total} card{pack.total === 1 ? "" : "s"}
                </span>
              ) : (
                <span
                  className={`shrink-0 text-sm font-bold tabular-nums ${complete ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}
                >
                  {complete ? "✓ Complete" : `${pack.collected} / ${pack.total}`}
                  <span className="ml-1.5 text-xs text-zinc-400">{pct}%</span>
                </span>
              )}
            </span>
            {isOther ? (
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">One of a kind and custom cards that aren&apos;t part of a pack</span>
            ) : (
              <Progress done={pack.collected} total={pack.total} label={`${pack.name} collected`} complete={complete} />
            )}
          </span>
          <span aria-hidden className={`shrink-0 text-zinc-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`}>
            ▾
          </span>
        </button>
      </h3>
      {open && (
        <div id={bodyId} className="border-t border-zinc-200 p-4 dark:border-zinc-800 sm:p-5">
          <PackPage pack={pack} onZoom={onZoom} />
        </div>
      )}
    </section>
  );
}

/**
 * The sticker book. Every pack is a row with its own total that opens to list the fixed cards it can give: the ones the member has are in colour and
 * the rest are greyed out. A card counts while the member owns it, so selling or trading it away greys it out again. Loads each time the tab is opened,
 * so a card from a pack that was just opened is already filled in.
 */
export function AlbumTab({ initialPackId = null, cards = [] }: { initialPackId?: string | null; cards?: MemberCard[] }) {
  const key = useMemo(() => carCardsFingerprint(cards), [cards]);
  const [fetched, setFetched] = useState<{ key: string; attempt: number; data: AlbumData | null; error: string | null } | null>(null);
  // Packs that are opened out. The pack tapped on Home starts open; otherwise they all start closed.
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set(initialPackId ? [initialPackId] : []));
  const togglePack = useCallback((id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const [zoomed, setZoomed] = useState<AlbumCard | null>(null);

  // Goes up to load the album again (the "Try again" button).
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  // The album is marked from the cards the page already holds; only the pages themselves come from the server (once).
  const cached = useMemo(() => (attempt === 0 ? peekAlbumData(cards) : null), [attempt, cards, fetched]);
  const cardsRef = useRef(cards);
  useEffect(() => {
    cardsRef.current = cards;
  });
  useEffect(() => {
    if (attempt === 0 && peekAlbumData(cardsRef.current)) return;
    let cancelled = false;
    loadAlbumData(cardsRef.current, { force: attempt > 0 }).then((res) => {
      if (!cancelled) setFetched({ key, attempt, data: res.data, error: res.error });
    });
    return () => {
      cancelled = true;
    };
  }, [key, attempt]);
  const state = cached ?? (fetched && fetched.key === key && fetched.attempt === attempt ? { data: fetched.data, error: fetched.error } : null);

  const loaded = state?.data ?? null;
  // Adds the "Other" collection (cards that belong to no pack) after the packs, and counts its cards in the totals.
  const data = useMemo<AlbumData | null>(() => {
    if (!loaded) return null;
    const albumIds = new Set<string>();
    for (const p of loaded.packs) {
      for (const t of p.tiers) for (const c of t.cards) if (c.card.id) albumIds.add(c.card.id);
      for (const c of p.bonus) if (c.card.id) albumIds.add(c.card.id);
    }
    const other = buildOtherPack(otherCollectionCards(cards, albumIds));
    if (!other) return loaded;
    return { packs: [...loaded.packs, other], total: loaded.total + other.total, collected: loaded.collected + other.collected };
  }, [loaded, cards]);

  // Once loaded, bring the pack tapped on Home into view.
  useEffect(() => {
    if (!data || !initialPackId) return;
    document.getElementById(`album-pack-section-${initialPackId}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [data, initialPackId]);
  const makes = useMemo(() => {
    const found = new Map<string, Set<string>>();
    for (const card of cards) {
      const make = manufacturer(card);
      const ability = carAbility(card);
      if (!card.archived && make && ability) {
        if (!found.has(make)) found.set(make, new Set());
        found.get(make)!.add(ability.name);
      }
    }
    return [...found].sort((a,b) => b[1].size - a[1].size);
  }, [cards]);
  const closeZoom = useCallback(() => setZoomed(null), []);

  return (
    <div className="space-y-4">
      {makes.length > 0 && <details className={panel}>
        <summary className="cursor-pointer font-bold">Manufacturer mastery · {makes.filter(([, rolls]) => rolls.size === ABILITIES.length).length} complete</summary>
        <p className="my-2 text-sm">Collect all eight abilities for each make.</p>
        {makes.map(([make,rolls]) => <details className="border-t border-zinc-500/25 py-2" key={make}>
          <summary className="cursor-pointer text-sm font-bold">{make} · {rolls.size}/{ABILITIES.length} {rolls.size === ABILITIES.length && "🏆"}</summary>
          <div className="mt-2 grid grid-cols-2 gap-1 text-xs">{ABILITIES.map(a => <span key={a.id} className={rolls.has(a.name) ? "font-bold text-emerald-600 dark:text-emerald-300" : "opacity-60"}>{rolls.has(a.name) ? "✓ " : "○ "}{a.name}</span>)}</div>
        </details>)}
      </details>}
      <section className={panel} aria-label="My Collection progress">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100">My Collection</h2>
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
        <section className={`${panel} space-y-4`} aria-label="Loading your collection">
          <Shimmer className="h-4 w-1/2" />
          <CardGridSkeleton count={5} className={gridCls} label="Loading your collection" />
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

      {data && data.packs.length > 0 && (
        <div className="space-y-3">
          {data.packs.map((p) => (
            <PackAccordion key={p.packId} pack={p} open={openIds.has(p.packId)} onToggle={() => togglePack(p.packId)} onZoom={setZoomed} />
          ))}
        </div>
      )}

      {zoomed && <CardLightbox card={zoomed.card as FullArtCardData} locked={!zoomed.collected} onClose={closeZoom} />}
    </div>
  );
}
