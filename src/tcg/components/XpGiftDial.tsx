"use client";

import { useState, useTransition } from "react";
import { buzz } from "@/tcg/ui/feedback";
import { claimXpGiftsAction } from "@/tcg/xp-gift-actions";
import { xpGiftState, type XpGiftView } from "@/tcg/xp-gifts";

export interface XpGiftMessage {
  text: string;
  error?: boolean;
}

/** Collecting the free XP gifts that are waiting: the action, whether it is running, and what to tell the driver afterwards. */
export function useXpGiftClaim(onClaimed: (view: XpGiftView, pCredits: number) => void) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<XpGiftMessage | null>(null);

  function collect() {
    setMessage(null);
    startTransition(async () => {
      const res = await claimXpGiftsAction();
      if (res.success) {
        buzz();
        setMessage({ text: `+${res.data.amount.toLocaleString("en-GB")} P-Credits added` });
        onClaimed(res.data.view, res.data.pCredits);
      } else {
        setMessage({ text: res.error, error: true });
      }
    });
  }

  return { pending, message, collect };
}

const SIZE = 64;
const STROKE = 6;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * The free XP gift as a radial dial, for the Battle Pass strip: a ring that fills as the driver earns XP towards the next gift,
 * with a gift in the middle. When gifts are waiting the ring is full and the whole dial becomes a Collect button. `xp` is the
 * driver's live Drift XP, so the ring moves as they play. Nothing shows while the gifts are off.
 */
export function XpGiftDial({
  view,
  xp,
  onClaimed,
}: {
  view: XpGiftView | null;
  xp: number;
  onClaimed: (view: XpGiftView, pCredits: number) => void;
}) {
  const { pending, message, collect } = useXpGiftClaim(onClaimed);

  if (!view) return null;
  const state = xpGiftState(view, xp, view.paidTo);
  if (!state.on) return null;

  const ready = state.owed > 0;
  const pct = Math.round(state.progress * 100);
  const offset = CIRCUMFERENCE * (1 - (ready ? 1 : state.progress));
  const giftText = `${view.pCredits.toLocaleString("en-GB")} P-Credits`;

  const dial = (
    <span className="relative block" style={{ width: SIZE, height: SIZE }}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden className="-rotate-90">
        <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={STROKE} className="stroke-zinc-800" />
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={offset}
          className={`transition-[stroke-dashoffset] duration-700 ${ready ? "stroke-emerald-400" : "stroke-emerald-500"}`}
        />
      </svg>
      <span aria-hidden className={`absolute inset-0 flex items-center justify-center text-2xl ${ready ? "animate-pulse motion-reduce:animate-none" : ""}`}>
        🎁
      </span>
      {state.owed > 1 && (
        <span
          aria-hidden
          className="absolute -right-2 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-xs font-black text-black shadow ring-2 ring-zinc-900"
        >
          ×{state.owed}
        </span>
      )}
    </span>
  );

  // What shows under the dial: how far off the next gift is, or Collect, or the result of collecting.
  const caption = message
    ? message.error
      ? "Try again"
      : message.text.replace(" P-Credits added", " P")
    : ready
      ? pending
        ? "…"
        : "Collect"
      : `${state.toNext.toLocaleString("en-GB")} XP`;
  const captionTone = message?.error ? "text-rose-400" : ready || message ? "text-emerald-400" : "text-zinc-400";

  return (
    <div className="flex shrink-0 flex-col items-center gap-0.5">
      {ready ? (
        <button
          type="button"
          onClick={collect}
          disabled={pending}
          aria-label={`${state.owed > 1 ? `${state.owed} free gifts` : "Free gift"} ready: ${state.amount.toLocaleString("en-GB")} P-Credits. Collect`}
          className="gx-tap rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-60"
        >
          {dial}
        </button>
      ) : (
        <div
          role="progressbar"
          aria-label={`Free gift of ${giftText}: ${state.toNext.toLocaleString("en-GB")} XP to go. A gift every ${view.everyXp.toLocaleString("en-GB")} XP`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          {dial}
        </div>
      )}
      <span className={`text-[11px] font-black uppercase tracking-wide tabular-nums ${captionTone}`} aria-hidden>
        {caption}
      </span>
      {/* Gifts stack: every 500 XP (or whatever the setting is) earns one, and Collect pays all of them at once. Say how much. */}
      {ready && !message && !pending && (
        <span className="text-[11px] font-black tabular-nums text-emerald-300" aria-hidden>
          +{state.amount.toLocaleString("en-GB")} P
        </span>
      )}
      {/* The result of collecting, for screen readers (an error carries the full reason). */}
      <span role={message?.error ? "alert" : "status"} className="sr-only">
        {message ? message.text : ""}
      </span>
    </div>
  );
}
