"use client";

import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

/** The look of each box: a turn of the colour wheel on the gift emoji, so the boxes aren't all the same. */
const HUES = [0, 48, 130, 205, 285];

/**
 * A row of gift boxes in a carousel. The chosen box is in the middle, big and bright, with the others to each side, smaller and
 * dimmer. Swipe, use the arrows or the arrow keys, or tap a box to bring it to the middle; it loops round. The boxes only look
 * different: what is inside is decided by the server when a box is opened.
 */
export function GiftBoxCarousel({
  count,
  index,
  onChange,
  disabled = false,
  popping = false,
}: {
  count: number;
  index: number;
  onChange: (index: number) => void;
  /** Stop the member moving the carousel (while a box is being opened). */
  disabled?: boolean;
  /** The chosen box is bursting open. The others fade away. */
  popping?: boolean;
}) {
  const drag = useRef<{ x: number } | null>(null);
  // A swipe that started on a box also ends in a click on it; that click must not move the carousel a second time.
  const swiped = useRef(false);
  const half = Math.floor(count / 2);
  const wrap = (i: number) => (i + count) % count;
  const go = (step: number) => {
    if (!disabled) onChange(wrap(index + step));
  };

  const onPointerDown = (e: PointerEvent) => {
    if (disabled) return;
    drag.current = { x: e.clientX };
  };
  const onPointerUp = (e: PointerEvent) => {
    const start = drag.current;
    drag.current = null;
    if (!start || disabled) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) > 40) {
      swiped.current = true;
      setTimeout(() => (swiped.current = false), 80);
      go(dx < 0 ? 1 : -1);
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      go(1);
    }
  };

  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-roledescription="carousel"
        aria-label="Gift boxes. Use the left and right arrow keys to look at the others."
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
        className="relative mx-auto h-72 w-full max-w-md select-none overflow-hidden rounded-3xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 [touch-action:pan-y]"
      >
        {Array.from({ length: count }).map((_, i) => {
          // How far this box is from the middle, the short way round (so the row loops).
          const offset = ((i - index + count + half) % count) - half;
          const distance = Math.abs(offset);
          const centre = offset === 0;
          const hidden = popping && !centre;
          return (
            <div
              key={i}
              className="absolute left-1/2 top-1/2 transition-[transform,opacity,filter] duration-500 ease-[cubic-bezier(0.3,0.7,0.2,1)] motion-reduce:transition-none"
              style={{
                transform: `translate(-50%, -50%) translateX(${offset * 8.25}rem) scale(${1 - distance * 0.3})`,
                opacity: hidden ? 0 : distance >= 2 ? 0.35 : distance === 1 ? 0.7 : 1,
                filter: centre ? "none" : "brightness(0.65)",
                zIndex: 10 - distance,
              }}
            >
              <div className="mg-box-in" style={{ "--i": i } as CSSProperties}>
                <button
                  type="button"
                  tabIndex={-1}
                  disabled={disabled}
                  onClick={() => {
                    if (!centre && !swiped.current) go(offset);
                  }}
                  aria-label={`Gift box ${i + 1} of ${count}${centre ? ", chosen" : ". Choose this box"}`}
                  aria-current={centre ? "true" : undefined}
                  className="relative block cursor-pointer focus:outline-none"
                >
                  <span className={`block ${centre && !popping ? "mg-box-float" : ""} ${centre && popping ? "mg-box-pop" : ""}`} style={{ "--i": i } as CSSProperties}>
                    <span
                      aria-hidden
                      className="block text-[8.5rem] leading-none"
                      style={{
                        filter: `hue-rotate(${HUES[i % HUES.length]}deg) drop-shadow(0 0 ${centre ? 30 : 10}px rgba(52,211,153,${centre ? 0.7 : 0.25}))`,
                      }}
                    >
                      🎁
                    </span>
                  </span>
                  {centre && !popping && (
                    <>
                      <span aria-hidden className="mg-sparkle absolute -left-1 top-3 text-2xl" style={{ "--d": 0 } as CSSProperties}>
                        ✨
                      </span>
                      <span aria-hidden className="mg-sparkle absolute -right-2 top-10 text-xl" style={{ "--d": 600 } as CSSProperties}>
                        ✨
                      </span>
                      <span aria-hidden className="mg-sparkle absolute bottom-6 left-2 text-lg" style={{ "--d": 1200 } as CSSProperties}>
                        ✨
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={disabled}
          aria-label="Previous box"
          className="gx-tap inline-flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-xl font-black text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-40"
        >
          <span aria-hidden>‹</span>
        </button>
        <div className="flex items-center gap-1.5" role="img" aria-label={`Box ${index + 1} of ${count}`}>
          {Array.from({ length: count }).map((_, i) => (
            <span key={i} className={`h-2 rounded-full transition-all duration-300 ${i === index ? "w-6 bg-emerald-400" : "w-2 bg-white/25"}`} />
          ))}
        </div>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={disabled}
          aria-label="Next box"
          className="gx-tap inline-flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-xl font-black text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-40"
        >
          <span aria-hidden>›</span>
        </button>
      </div>
    </div>
  );
}
