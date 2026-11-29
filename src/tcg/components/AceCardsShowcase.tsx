"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { FullArtCard } from "@/components/cards/FullArtCard";
import { cardKind, getCardTotalPower, RARITY_RANK, rarityLabel, type MemberCard } from "@/lib/card-roll";
import type { FullArtCardData } from "@/lib/full-art-card";
import { saveMyAceCardsAction } from "@/tcg/actions";
import { CardLightbox } from "@/tcg/components/PackContentsView";
import { Sparks } from "@/tcg/components/ReceivedCardsReveal";
import { BottomSheet } from "@/tcg/ui/BottomSheet";
import { buzz } from "@/tcg/ui/feedback";
import { Shimmer } from "@/tcg/ui/Shimmer";

const MAX_ACES = 4;
const PROMPT_DISMISSED_KEY = "dc_ace_cards_prompt_dismissed";
const GOLD_GLOW = "#ffd75e";
const noSubscription = () => () => {};

/**
 * Animated popup shown once per session when a member has car cards but hasn't chosen their 3 Ace Cards yet.
 * Shows a floating fanned preview of their top 3 cars with golden rays and sparks, and jumps straight into the picker.
 */
function AceCardsPromptModal({
  previewCards,
  onPick,
  onDismiss,
}: {
  previewCards: MemberCard[];
  onPick: () => void;
  onDismiss: () => void;
}) {
  const mounted = useSyncExternalStore(noSubscription, () => true, () => false);
  const primaryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    primaryRef.current?.focus();
  }, [mounted]);

  useEffect(() => {
    if (!mounted) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mounted]);

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mounted, onDismiss]);

  if (!mounted) return null;

  // Arrange up to 4 preview cards in a neat fan with the strongest cars towards the middle
  const fan =
    previewCards.length === 4
      ? [previewCards[2], previewCards[0], previewCards[1], previewCards[3]]
      : previewCards.length === 3
        ? [previewCards[1], previewCards[0], previewCards[2]]
        : previewCards;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose your 4 Ace Cards"
      className="rc-backdrop gx-safe-t gx-safe-b fixed inset-0 z-[10040] flex flex-col items-center justify-center overflow-hidden px-4 text-white"
      style={{ "--rc-glow": GOLD_GLOW, "--rc-glow-size": 1.15 } as CSSProperties}
    >
      <div aria-hidden className="rc-rays" />

      <button
        type="button"
        onClick={onDismiss}
        className="gx-tap absolute right-3 top-3 z-20 rounded-full border border-zinc-600 bg-zinc-900/80 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-800"
        style={{ marginTop: "env(safe-area-inset-top)" }}
      >
        Not now
      </button>

      <div className="relative z-10 flex w-full max-w-md flex-col items-center gap-6 text-center">
        {/* Animated fanned preview of their top cars */}
        <div className="relative flex h-48 items-center justify-center sm:h-56">
          <span aria-hidden className="rc-card-glow" />
          <div className="rc-float relative flex items-end justify-center">
            {fan.map((card, i) => {
              const isCenter =
                fan.length === 4 ? i === 1 || i === 2 : fan.length === 3 ? i === 1 : fan.length === 1;
              const tilt =
                fan.length === 4
                  ? i === 0
                    ? "-rotate-12 -mr-6 translate-y-3 scale-90 opacity-90"
                    : i === 1
                      ? "-rotate-3 -mr-3 z-20 scale-105"
                      : i === 2
                        ? "rotate-3 -ml-3 z-20 scale-105"
                        : "rotate-12 -ml-6 translate-y-3 scale-90 opacity-90"
                  : fan.length === 3
                    ? i === 0
                      ? "-rotate-12 -mr-5 translate-y-2 scale-90 opacity-90"
                      : i === 2
                        ? "rotate-12 -ml-5 translate-y-2 scale-90 opacity-90"
                        : "z-20 scale-105"
                    : fan.length === 2
                      ? i === 0
                        ? "-rotate-6 -mr-2"
                        : "rotate-6 -ml-2"
                      : "z-20 scale-105";
              return (
                <div
                  key={card.id}
                  className={`rc-card relative w-24 transition-transform sm:w-28 ${tilt} ${isCenter ? "drop-shadow-[0_0_28px_rgba(255,215,94,0.45)]" : "drop-shadow-xl"}`}
                  style={{ animationDelay: `${i * 80}ms` }}
                >
                  <FullArtCard card={card} showDurability={false} />
                </div>
              );
            })}
          </div>
          <Sparks count={18} reach={175} />
        </div>

        <div className="rc-text space-y-1.5" style={{ animationDelay: "0.35s" }}>
          <p className="text-xs font-black uppercase tracking-[0.28em]" style={{ color: GOLD_GLOW }}>
            ⭐ New · Ace Cards Showcase
          </p>
          <h2 className="text-2xl font-black sm:text-3xl">Show off your top 4 cars!</h2>
          <p className="mx-auto max-w-sm text-sm text-zinc-300">
            Pick your 4 favourite car cards to feature at the top of My Deck and on your Hall of Fame leaderboard profile.
          </p>
        </div>

        <div className="rc-text flex w-full max-w-xs flex-col gap-2.5" style={{ animationDelay: "0.55s" }}>
          <button
            ref={primaryRef}
            type="button"
            onClick={onPick}
            className="gx-tap inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 text-sm font-black uppercase tracking-wide text-black shadow-lg shadow-amber-500/25 transition-colors hover:bg-amber-400"
          >
            <span aria-hidden>⭐</span> Pick my 4 Ace Cards
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="gx-tap inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900/80 px-4 text-xs font-bold text-zinc-300 hover:bg-zinc-800"
          >
            Maybe later
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Compact top-of-Home section where a member showcases their best 3 car cards.
 * Other members see these same 3 cards when selecting them on the Hall of Fame leaderboard.
 */
export function AceCardsShowcase({
  cards,
  aceCardIds,
  onChange,
  suppressPrompt = false,
}: {
  cards: MemberCard[];
  aceCardIds: string[];
  onChange: (nextIds: string[]) => void;
  /** True while another full-screen reveal (e.g. received card gift) is active so modals never stack. */
  suppressPrompt?: boolean;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState<MemberCard | null>(null);
  const [saving, startSave] = useTransition();
  const [promptDismissed, setPromptDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.sessionStorage.getItem(PROMPT_DISMISSED_KEY) === "1";
    } catch {
      return false;
    }
  });

  // Only active car cards can be showcased as Aces, sorted strongest first.
  const carCards = useMemo(() => {
    return cards
      .filter((c) => !c.archived && cardKind(c) === "car")
      .sort(
        (a, b) =>
          RARITY_RANK[b.tier] - RARITY_RANK[a.tier] ||
          getCardTotalPower(b) - getCardTotalPower(a) ||
          a.name.localeCompare(b.name)
      );
  }, [cards]);

  const byId = useMemo(() => new Map(carCards.map((c) => [c.id, c])), [carCards]);

  // Resolve chosen IDs against the cards the member still owns.
  const aces = useMemo(() => {
    const out: MemberCard[] = [];
    for (const id of aceCardIds) {
      const card = byId.get(id);
      if (card) out.push(card);
      if (out.length >= MAX_ACES) break;
    }
    return out;
  }, [aceCardIds, byId]);

  const dismissPrompt = useCallback(() => {
    setPromptDismissed(true);
    try {
      window.sessionStorage.setItem(PROMPT_DISMISSED_KEY, "1");
    } catch {
      /* ignore storage errors */
    }
  }, []);

  const openPicker = useCallback(() => {
    dismissPrompt();
    setDraft(aces.map((c) => c.id));
    setError(null);
    setPickerOpen(true);
  }, [aces, dismissPrompt]);

  const showPrompt = !suppressPrompt && !promptDismissed && !pickerOpen && aces.length === 0 && carCards.length > 0;

  function toggleCard(id: string) {
    buzz(6);
    setDraft((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_ACES) return [...prev.slice(1), id];
      return [...prev, id];
    });
  }

  function handleSave() {
    setError(null);
    startSave(async () => {
      const res = await saveMyAceCardsAction(draft);
      if (res.success) {
        buzz(15);
        onChange(res.data);
        setPickerOpen(false);
      } else {
        setError(res.error);
      }
    });
  }

  const slots = [0, 1, 2, 3];

  return (
    <section
      aria-label="Your Ace Cards"
      className="gx-fade-up rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-black uppercase tracking-wider text-zinc-900 dark:text-zinc-100">
            <span aria-hidden>⭐ </span>Your Ace Cards
          </h3>
          <p className="truncate text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            {aces.length > 0
              ? "Showcased on your Hall of Fame profile"
              : "Pick your top 4 cars to show on the leaderboard"}
          </p>
        </div>
        {carCards.length > 0 && (
          <button
            type="button"
            onClick={openPicker}
            className="gx-tap inline-flex min-h-9 shrink-0 items-center rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-black text-amber-600 transition-colors hover:bg-amber-500/20 dark:text-amber-400"
          >
            {aces.length > 0 ? "Edit" : "Choose 4"}
          </button>
        )}
      </div>

      <div className="mt-3 grid grid-cols-4 gap-2 sm:gap-2.5">
        {slots.map((idx) => {
          const card = aces[idx];
          if (card) {
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setZoomed(card)}
                aria-label={`${card.name}, ${rarityLabel(card.tier)}. View larger`}
                className="gx-tap group relative block w-full rounded-xl transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <FullArtCard card={card} showDurability={false} className="drop-shadow-md" />
              </button>
            );
          }
          return (
            <button
              key={`empty-${idx}`}
              type="button"
              onClick={carCards.length > 0 ? openPicker : undefined}
              disabled={carCards.length === 0}
              aria-label={`Choose Ace card slot ${idx + 1}`}
              className="gx-tap flex aspect-[63/88] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 text-zinc-400 transition-colors hover:border-amber-500/60 hover:text-amber-500 disabled:cursor-default disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-zinc-500"
            >
              <span aria-hidden className="text-lg font-black leading-none">
                +
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wide">Ace #{idx + 1}</span>
            </button>
          );
        })}
      </div>

      {pickerOpen && (
        <BottomSheet
          title="Choose your 4 Ace Cards"
          subtitle={`Selected ${draft.length} of ${MAX_ACES} · Shown when members tap you on the leaderboard`}
          size="lg"
          onClose={() => !saving && setPickerOpen(false)}
          footer={
            <div className="flex items-center justify-between gap-3">
              {draft.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setDraft([])}
                  disabled={saving}
                  className="gx-tap min-h-11 rounded-xl px-3 text-xs font-bold text-zinc-400 hover:text-zinc-200 disabled:opacity-50"
                >
                  Clear all
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  disabled={saving}
                  className="gx-tap min-h-11 rounded-xl border border-zinc-700 bg-zinc-800 px-4 text-xs font-black text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="gx-tap min-h-11 rounded-xl bg-amber-500 px-5 text-xs font-black uppercase tracking-wide text-black hover:bg-amber-400 disabled:opacity-50"
                >
                  {saving ? "Saving…" : "Save Aces"}
                </button>
              </div>
            </div>
          }
        >
          <div className="space-y-3">
            {error && (
              <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300">
                {error}
              </p>
            )}
            {carCards.length === 0 ? (
              <p className="py-8 text-center text-sm font-semibold text-zinc-400">
                Open a pack to collect car cards you can showcase here.
              </p>
            ) : (
              <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {carCards.map((card) => {
                  const slotIdx = draft.indexOf(card.id);
                  const selected = slotIdx !== -1;
                  return (
                    <li key={card.id} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => toggleCard(card.id)}
                        aria-pressed={selected}
                        aria-label={`${card.name}, ${rarityLabel(card.tier)}${selected ? `, selected as Ace #${slotIdx + 1}` : ""}`}
                        className={`gx-tap relative block w-full rounded-xl text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                          selected ? "ring-2 ring-amber-400 ring-offset-2 ring-offset-zinc-900" : "opacity-85 hover:opacity-100"
                        }`}
                      >
                        <FullArtCard card={card} showDurability={false} className="drop-shadow-md" />
                        {selected && (
                          <span className="absolute right-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-400 px-1.5 text-[11px] font-black text-black shadow">
                            #{slotIdx + 1}
                          </span>
                        )}
                      </button>
                      <p className="truncate px-0.5 text-[11px] font-bold text-zinc-200">{card.name}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </BottomSheet>
      )}

      {showPrompt && (
        <AceCardsPromptModal
          previewCards={carCards.slice(0, MAX_ACES)}
          onPick={openPicker}
          onDismiss={dismissPrompt}
        />
      )}

      {zoomed && <CardLightbox card={zoomed as unknown as FullArtCardData} onClose={() => setZoomed(null)} />}
    </section>
  );
}

/**
 * Compact read-only display of a member's 3 showcased Ace cards on the Hall of Fame leaderboard.
 */
export function MemberAceCardsStrip({
  driverName,
  cards,
  loading,
}: {
  driverName: string;
  cards: MemberCard[] | null;
  loading: boolean;
}) {
  const [zoomed, setZoomed] = useState<MemberCard | null>(null);

  if (loading) {
    return (
      <div className="space-y-2" role="status" aria-label={`Loading ${driverName}'s Ace cards`}>
        <p className="text-[11px] font-black uppercase tracking-wider text-amber-500">⭐ Ace Cards</p>
        <div className="grid grid-cols-4 gap-2 sm:max-w-md sm:gap-2.5">
          {[0, 1, 2, 3].map((i) => (
            <Shimmer key={i} className="aspect-[63/88] w-full rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (!cards || cards.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-[11px] font-black uppercase tracking-wider text-amber-500">⭐ {driverName}&apos;s Ace Cards</p>
      <div className="grid grid-cols-4 gap-2 sm:max-w-md sm:gap-2.5">
        {cards.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => setZoomed(card)}
            aria-label={`${card.name}, ${rarityLabel(card.tier)}. View larger`}
            className="gx-tap block w-full rounded-xl transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <FullArtCard card={card} showDurability={false} className="drop-shadow-md" />
          </button>
        ))}
      </div>
      {zoomed && <CardLightbox card={zoomed as unknown as FullArtCardData} onClose={() => setZoomed(null)} />}
    </div>
  );
}
