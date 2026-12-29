"use client";
import {AbilityPull} from "./AbilityPull";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { FullArtCard } from "@/components/cards/FullArtCard";
import { PackOpening, splitStorePackCards } from "@/components/member-cards/PackOpening";
import type { MemberCard } from "@/lib/card-roll";
import { DAILY_GIFT, DAILY_GIFT_OPTIONS } from "@/tcg/daily-gift";
import { claimDailyGiftAction, type ClaimDailyGiftData } from "@/tcg/daily-gift-actions";
import { sheetPrimary } from "@/tcg/ui/BottomSheet";
import { buzz } from "@/tcg/ui/feedback";
import { GiftBoxCarousel } from "./GiftBoxCarousel";
import { Burst, GameStage, stageBtnPrimary, type StageCue } from "./GameStage";

/** How many boxes are in the carousel. They only look different: the prize is picked by the server when a box is opened. */
const BOX_COUNT = 5;
/** How long the chosen box bursts open before the prize is shown. */
const POP_MS = 600;

/**
 * The daily free gift. On the game's Home page it is a strip with an Open button. Tapping it opens a full screen with a row of gift
 * boxes in a carousel: the member looks along the row (swipe, arrows or keys), picks the box they like and opens it. Once a day
 * (UTC). What is inside is chosen at random by the server (a Mini Pack, repair consumables or P-Credits), so which box is picked
 * doesn't change it. Whether today's gift is already open comes with the page, so the strip makes no request until a box is opened.
 */
export function DailyGiftCard({
  initialTaken,
  onCardsAdded,
  onPCreditsChange,
}: {
  /** Whether the member has already opened today's gift. */
  initialTaken: boolean;
  /** Cards the gift added to the collection. */
  onCardsAdded: (cards: MemberCard[]) => void;
  onPCreditsChange: (pCredits: number) => void;
}) {
  const [taken, setTaken] = useState(initialTaken);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState(Math.floor(BOX_COUNT / 2));
  const [pending, setPending] = useState(false);
  const [popping, setPopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ClaimDailyGiftData | null>(null);
  const [cue, setCue] = useState<StageCue | null>(null);
  // The Mini Pack is opened with the pack reveal.
  const [revealing, setRevealing] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const openBox = async () => {
    if (pending || popping) return;
    setPending(true);
    setError(null);
    try {
      const res = await claimDailyGiftAction();
      if (!res.success) {
        setError(res.error);
        // Already opened somewhere else: the strip should say so.
        if (/already opened/i.test(res.error)) setTaken(true);
        return;
      }
      buzz(25);
      setTaken(true);
      if (res.data.cards.length > 0) onCardsAdded(res.data.cards);
      if (res.data.pCredits !== null) onPCreditsChange(res.data.pCredits);
      // The box bursts open, then the prize.
      setPopping(true);
      timer.current = setTimeout(() => {
        setPopping(false);
        setResult(res.data);
        setCue({ kind: "good", n: 1 });
        if (res.data.option === "mini_pack" && res.data.cards.length > 0) {
          setOpen(false);
          setRevealed(false);
          setRevealing(true);
        }
      }, POP_MS);
    } catch {
      setError("Couldn't open your gift. Please try again.");
    } finally {
      setPending(false);
    }
  };

  const close = () => {
    if (pending || popping) return;
    setOpen(false);
    setResult(null);
    setError(null);
    setCue(null);
  };

  const prize = result ? DAILY_GIFT_OPTIONS.find((o) => o.id === result.option) : null;

  return (
    <>
      {!taken ? (
        <section
          aria-label="Daily gift"
          className="gx-fade-up flex items-center gap-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-950/70 via-zinc-950 to-black p-2.5 text-white shadow-[0_0_24px_rgba(16,185,129,0.14)]"
        >
          <span aria-hidden className="mg-bounce flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-2xl">
            🎁
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-300">Daily gift</p>
            <p className="truncate text-sm text-zinc-200">A free surprise is waiting for you.</p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="gx-tap inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500 px-3.5 text-xs font-black uppercase tracking-wider text-black transition hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            Open <span aria-hidden className="ml-1">→</span>
          </button>
        </section>
      ) : (
        <p className="gx-fade-up rounded-2xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-center text-xs text-zinc-400" role="status">
          <span aria-hidden>🎁 </span>Daily gift opened. A new one is waiting tomorrow.
        </p>
      )}

      {open && (
        <GameStage
          icon="🎁"
          title="Daily Gift"
          tagline="Pick a box"
          accent="emerald"
          runsLeft={null}
          maxRuns={0}
          onClose={close}
          cue={cue}
          splash={false}
        >
          {result && prize ? (
            <div className="flex min-h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-5 py-4 text-center">
              <div className="relative">
                <Burst count={34} spread={170} />
                <p className="mg-bounce text-7xl" aria-hidden>
                  {prize.icon}
                </p>
                <p className="mt-3 text-[11px] font-black uppercase tracking-[0.3em] text-emerald-300">You got</p>
                <h3 className="mg-slam text-3xl font-black uppercase tracking-tight text-white">
                  {result.option === "pcredits" ? `${DAILY_GIFT.pCredits} P-Credits` : prize.title}
                </h3>
              </div>
              {result.pCredits !== null ? (
                <p className="text-sm text-zinc-300">Your balance is now {result.pCredits.toLocaleString()} P-Credits.</p>
              ) : (
                <>
                  <p className="text-sm text-zinc-300">Added to your collection:</p>
                  <ul className="mx-auto flex max-w-xs flex-wrap justify-center gap-3">
                    {result.cards.map((c, i) => (
                      <li key={c.id} className="mg-deal w-28" style={{ "--i": i } as CSSProperties}>
                        <FullArtCard card={c} showDurability={false} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <button type="button" onClick={close} className={stageBtnPrimary}>
                Nice!
              </button>
            </div>
          ) : (
            <div className="flex min-h-[calc(100dvh-7rem)] flex-col justify-center gap-5 py-4 text-center">
              <div className="mg-slide-in">
                <h3 className="bg-gradient-to-b from-white to-emerald-300 bg-clip-text text-3xl font-black uppercase tracking-tight text-transparent sm:text-4xl">
                  Pick a box
                </h3>
                <p className="mt-1 text-sm text-emerald-100/80">Look through them, then open the one you like.</p>
              </div>

              <GiftBoxCarousel count={BOX_COUNT} index={box} onChange={setBox} disabled={pending || popping} popping={popping} />

              {error && (
                <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </p>
              )}
              <button type="button" onClick={openBox} disabled={pending || popping} className={`${stageBtnPrimary} ${pending || popping ? "" : "mg-cta-pulse"}`}>
                {pending || popping ? "Opening…" : "Open this box"}
              </button>
            </div>
          )}
        </GameStage>
      )}

      {/* The Mini Pack opens with the same reveal as a store pack. */}
      {revealing &&
        result &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="gx-safe-t fixed inset-0 z-[9999] flex h-[100dvh] w-screen flex-col overflow-y-auto overscroll-contain bg-black/90 backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            aria-label="Opening your Mini Pack"
          >
            <div className="mx-auto my-auto w-full max-w-xl space-y-3 px-4 pb-4 pt-2">
              <div className="text-zinc-100">
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">Daily gift</p>
                <h3 className="text-lg font-black">Mini Pack</h3>
              </div>
              <PackOpening
                chooseWrapper={false}
                ready
                cover={{ name: "Mini Pack", variant: "custom" }}
                newCardIds={result.newCardIds}
                {...splitStorePackCards(result.cards)}
                onRevealed={() => setRevealed(true)}
              />
            </div>
            {revealed && (
              <div className="gx-safe-b sticky bottom-0 z-10 mt-auto border-t border-zinc-800 bg-zinc-950/95 px-4 pt-3 backdrop-blur">
                <div className="mx-auto w-full max-w-xl">
                  {result.abilityDrop && <AbilityPull card={result.abilityDrop}/>}
                  <button
                    type="button"
                    onClick={() => {
                      setRevealing(false);
                      setResult(null);
                      setCue(null);
                    }}
                    className={sheetPrimary + " w-full"}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
