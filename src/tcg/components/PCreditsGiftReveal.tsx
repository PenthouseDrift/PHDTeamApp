"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Sparks } from "@/tcg/components/ReceivedCardsReveal";
import { buzz } from "@/tcg/ui/feedback";

type Phase = "box" | "opening" | "reveal";

const noSubscription = () => () => {};
const subscribeMotion = (notify: () => void) => {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};

const GOLD_GLOW = "#ffd75e";

/**
 * Celebratory P-Credits gift reveal using the same gift-box animation as Battle Pass gifts:
 * the box drops in and wobbles, tapping pops the lid with sparks, and the golden P-Credits card floats up.
 * The P-Credits are already credited on the server before this opens, so closing early never loses them.
 */
export function PCreditsGiftReveal({
  amount,
  eyebrow = "Daily win reward",
  heading = "You won a free gift!",
  subtitle,
  onClose,
}: {
  amount: number;
  eyebrow?: string;
  heading?: string;
  subtitle?: string;
  onClose: () => void;
}) {
  const mounted = useSyncExternalStore(noSubscription, () => true, () => false);
  const reducedMotion = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false
  );
  const [phase, setPhase] = useState<Phase>("box");
  const started = useRef(false);
  const primary = useRef<HTMLButtonElement>(null);

  function open() {
    if (started.current || phase !== "box") return;
    started.current = true;
    setPhase("opening");
    buzz(25);
    window.setTimeout(() => {
      setPhase("reveal");
      buzz(35);
    }, reducedMotion ? 0 : 800);
  }

  useEffect(() => {
    primary.current?.focus();
  }, [phase]);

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
      if (e.key === "Escape" && phase !== "opening") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mounted, phase, onClose]);

  if (!mounted) return null;

  const btn =
    "gx-tap inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-black uppercase tracking-wide transition-colors";
  const boxOpen = phase !== "box";
  const formatted = amount.toLocaleString("en-GB");

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${eyebrow}: ${formatted} P-Credits`}
      className="rc-backdrop gx-safe-t gx-safe-b fixed inset-0 z-[10050] flex flex-col items-center justify-center overflow-hidden px-4 text-white"
      style={{ "--rc-glow": GOLD_GLOW, "--rc-glow-size": 1.15 } as CSSProperties}
    >
      <div aria-hidden className="rc-rays" />
      <p className="sr-only" aria-live="polite">
        {phase === "reveal" ? `You got +${formatted} P-Credits.` : ""}
      </p>

      {phase === "box" && (
        <button
          type="button"
          onClick={onClose}
          className="gx-tap absolute right-3 top-3 z-20 rounded-full border border-zinc-600 bg-zinc-900/80 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-800"
          style={{ marginTop: "env(safe-area-inset-top)" }}
        >
          Skip
        </button>
      )}

      {(phase === "box" || phase === "opening") && (
        <div className="relative z-10 flex flex-col items-center gap-8">
          <div className="rc-text text-center" style={{ animationDelay: "0.35s" }}>
            <p className="text-xs font-black uppercase tracking-[0.3em]" style={{ color: GOLD_GLOW }}>
              {eyebrow}
            </p>
            <h2 className="mt-1 text-2xl font-black sm:text-3xl">{heading}</h2>
            {subtitle && <p className="mt-1.5 text-sm text-zinc-300">{subtitle}</p>}
          </div>

          <button
            ref={primary}
            type="button"
            onClick={open}
            disabled={phase === "opening"}
            aria-label="Open the gift"
            className="relative rounded-3xl p-4 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400/70"
          >
            <div className="rc-gift" data-open={boxOpen} data-wobble={!boxOpen}>
              <div className="rc-box">
                <div className="rc-body" />
                <div className="rc-lid">
                  <div className="rc-bow" />
                </div>
              </div>
              {boxOpen && <Sparks count={20} reach={180} />}
            </div>
          </button>

          <p className="rc-text text-sm font-bold" style={{ animationDelay: "0.95s", color: GOLD_GLOW }}>
            {phase === "box" ? "Tap the gift to open it" : "Opening…"}
          </p>
        </div>
      )}

      {phase === "reveal" && (
        <div className="relative z-10 flex w-full flex-col items-center gap-5">
          <div className="rc-card-stage block w-[min(60vw,15rem)]">
            <span aria-hidden className="rc-card-glow" />
            <span className="rc-card rc-float block">
              <span
                className="flex aspect-[63/88] w-full flex-col items-center justify-center gap-3 rounded-3xl border-4 text-center shadow-2xl"
                style={{
                  borderColor: GOLD_GLOW,
                  background: "linear-gradient(160deg, #3b2a05, #7a5a10 55%, #c9971b)",
                }}
              >
                <span aria-hidden className="text-6xl drop-shadow-lg">
                  🪙
                </span>
                <span className="text-5xl font-black tabular-nums drop-shadow">+{formatted}</span>
              </span>
            </span>
            <Sparks count={20} reach={180} />
          </div>

          <div className="rc-text text-center" style={{ animationDelay: "0.55s" }}>
            <p className="text-xs font-black uppercase tracking-[0.25em]" style={{ color: GOLD_GLOW }}>
              {eyebrow}
            </p>
            <p className="mt-0.5 text-xl font-black">+{formatted} P-Credits</p>
            <p className="mt-1 text-sm text-zinc-300">Added to your balance.</p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button ref={primary} type="button" onClick={onClose} className={`${btn} bg-amber-500 text-black hover:bg-amber-400`}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
