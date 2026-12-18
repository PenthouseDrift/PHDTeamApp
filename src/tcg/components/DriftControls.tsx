"use client";

import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { CarInput } from "@/tcg/drift/physics";

/**
 * Drift Run's touch controls: a steering stick on the left, and brake and throttle pedals on the right. Each control follows
 * its own finger, so you can steer and press a pedal at the same time. They write straight into `inputRef` (read by the game
 * loop every step), so a finger moving never re-renders anything.
 *
 * The throttle is a pedal: where your finger sits on it sets how hard you press, from about half at the bottom to full at the
 * top, and you can slide to feather it. A keyboard works too: arrows or WASD, Shift for part throttle, Space for the brake.
 * The pedals and stick also work with a mouse.
 */

const STICK_RADIUS = 52;
const DEADZONE = 0.05;
const THROTTLE_MIN = 0.5;

/** A softer stick near the middle, for small corrections. */
const curve = (x: number) => {
  const a = Math.abs(x);
  if (a < DEADZONE) return 0;
  const t = (a - DEADZONE) / (1 - DEADZONE);
  return Math.sign(x) * Math.pow(t, 1.35);
};

export function DriftControls({ inputRef, disabled }: { inputRef: RefObject<CarInput>; disabled?: boolean }) {
  const knob = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const brakeEl = useRef<HTMLButtonElement>(null);
  const stickId = useRef<number | null>(null);
  const stickOrigin = useRef(0);
  const keys = useRef({ left: false, right: false, up: false, down: false, shift: false });
  const throttleId = useRef<number | null>(null);
  const brakeId = useRef<number | null>(null);

  const showStick = (x: number) => {
    if (knob.current) knob.current.style.transform = `translate3d(${x * STICK_RADIUS}px,0,0)`;
  };
  const showThrottle = (t: number) => {
    if (fill.current) fill.current.style.transform = `scaleY(${t})`;
  };
  const showBrake = (on: boolean) => {
    brakeEl.current?.toggleAttribute("data-on", on);
  };

  // Keyboard, for desktops. Keys are on or off, so the steering eases toward full lock (and back to the middle faster)
  // instead of snapping, and Shift with the gas gives part throttle for feathering a drift.
  useEffect(() => {
    let raf = 0;
    let last = 0;
    let kbSteer = 0;
    const steerTick = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const k = keys.current;
      const target = (k.right ? 1 : 0) - (k.left ? 1 : 0);
      const reversing = target !== 0 && kbSteer !== 0 && Math.sign(target) !== Math.sign(kbSteer);
      const rate = target === 0 ? 7 : reversing ? 9 : 3.5;
      kbSteer += Math.max(-rate * dt, Math.min(rate * dt, target - kbSteer));
      if (stickId.current === null) {
        inputRef.current.steer = kbSteer;
        showStick(kbSteer);
      }
      if (target !== 0 || kbSteer !== 0) {
        raf = requestAnimationFrame(steerTick);
      } else {
        raf = 0;
        last = 0;
      }
    };
    const apply = () => {
      const k = keys.current;
      if (!raf) raf = requestAnimationFrame(steerTick);
      if (throttleId.current === null) {
        inputRef.current.throttle = k.up ? (k.shift ? 0.7 : 1) : 0;
        showThrottle(inputRef.current.throttle);
      }
      if (brakeId.current === null) {
        inputRef.current.brake = k.down ? 1 : 0;
        showBrake(k.down);
      }
    };
    const set = (e: KeyboardEvent, down: boolean) => {
      const k = keys.current;
      k.shift = e.shiftKey;
      switch (e.key) {
        case "ArrowLeft":
        case "a":
        case "A":
          k.left = down;
          break;
        case "ArrowRight":
        case "d":
        case "D":
          k.right = down;
          break;
        case "ArrowUp":
        case "w":
        case "W":
          k.up = down;
          break;
        case "ArrowDown":
        case "s":
        case "S":
        case " ":
          k.down = down;
          break;
        case "Shift":
          break;
        default:
          return;
      }
      // Stops the page scrolling, and Space "clicking" whatever button has focus.
      e.preventDefault();
      apply();
    };
    const onDown = (e: KeyboardEvent) => set(e, true);
    const onUp = (e: KeyboardEvent) => set(e, false);
    // Letting go of everything if the window loses focus, so a key isn't stuck down.
    const onBlur = () => {
      keys.current = { left: false, right: false, up: false, down: false, shift: false };
      apply();
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Steering stick: it follows the finger sideways from where it first touched.
  const stickDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    stickOrigin.current = rect.left + rect.width / 2;
    stickMove(e);
  };
  const stickMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (stickId.current !== e.pointerId) return;
    const x = Math.max(-1, Math.min(1, (e.clientX - stickOrigin.current) / STICK_RADIUS));
    inputRef.current.steer = curve(x);
    showStick(x);
  };
  const stickUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (stickId.current !== e.pointerId) return;
    stickId.current = null;
    inputRef.current.steer = 0;
    showStick(0);
  };

  // Throttle pedal: higher up the pedal is more throttle.
  const throttleAt = (e: ReactPointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const up = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return THROTTLE_MIN + (1 - THROTTLE_MIN) * Math.min(1, up * 1.25);
  };
  const throttleDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    throttleId.current = e.pointerId;
    inputRef.current.throttle = throttleAt(e);
    showThrottle(inputRef.current.throttle);
  };
  const throttleMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (throttleId.current !== e.pointerId) return;
    inputRef.current.throttle = throttleAt(e);
    showThrottle(inputRef.current.throttle);
  };
  const throttleUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (throttleId.current !== e.pointerId) return;
    throttleId.current = null;
    inputRef.current.throttle = 0;
    showThrottle(0);
  };

  const brakeDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    brakeId.current = e.pointerId;
    inputRef.current.brake = 1;
    showBrake(true);
  };
  const brakeUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (brakeId.current !== e.pointerId) return;
    brakeId.current = null;
    inputRef.current.brake = 0;
    showBrake(false);
  };

  const noMenu = (e: { preventDefault: () => void }) => e.preventDefault();

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] select-none [-webkit-touch-callout:none]"
      onContextMenu={noMenu}
    >
      {/* Steering stick */}
      <div
        role="slider"
        aria-label="Steering. Drag left or right."
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={0}
        tabIndex={-1}
        onPointerDown={stickDown}
        onPointerMove={stickMove}
        onPointerUp={stickUp}
        onPointerCancel={stickUp}
        className="pointer-events-auto relative flex h-36 w-44 touch-none items-center justify-center"
      >
        <span aria-hidden className="absolute h-24 w-40 -skew-x-12 rounded-lg border border-white/15 bg-black/45 shadow-[0_4px_24px_rgba(0,0,0,0.45)]" />
        <span aria-hidden className="absolute h-1 w-28 rounded-full bg-gradient-to-r from-orange-500/0 via-white/25 to-orange-500/0" />
        <span aria-hidden className="absolute left-4 text-xl font-black italic text-orange-300/70">‹</span>
        <span aria-hidden className="absolute right-4 text-xl font-black italic text-orange-300/70">›</span>
        <span
          ref={knob}
          aria-hidden
          className="relative h-16 w-16 rounded-full border-2 border-orange-300/80 bg-gradient-to-b from-zinc-200/60 to-zinc-500/40 shadow-[0_0_22px_rgba(255,140,30,0.35)] will-change-transform"
        />
      </div>

      {/* Pedals */}
      <div className="pointer-events-auto flex items-end gap-3">
        <button
          ref={brakeEl}
          type="button"
          aria-label="Brake. With the stick turned it works as a handbrake to start a drift. Hold when stopped to reverse."
          onPointerDown={brakeDown}
          onPointerUp={brakeUp}
          onPointerCancel={brakeUp}
          onContextMenu={noMenu}
          className="flex h-24 w-20 -skew-x-12 touch-none flex-col items-center justify-center rounded-lg border border-[#ff4d5e]/70 bg-black/50 text-xs font-black uppercase italic tracking-wider text-rose-100 shadow-[0_4px_24px_rgba(0,0,0,0.45)] transition-colors data-[on]:border-[#ff4d5e] data-[on]:bg-[#ff4d5e]/80 data-[on]:text-white"
        >
          <span className="skew-x-12 text-center leading-tight">
            <span aria-hidden className="block text-xl not-italic">
              ⏹
            </span>
            Brake
          </span>
        </button>
        <button
          type="button"
          aria-label="Throttle. Higher up the pedal is more throttle."
          onPointerDown={throttleDown}
          onPointerMove={throttleMove}
          onPointerUp={throttleUp}
          onPointerCancel={throttleUp}
          onContextMenu={noMenu}
          className="relative flex h-40 w-24 -skew-x-12 touch-none flex-col items-center justify-end overflow-hidden rounded-lg border border-orange-300/80 bg-black/50 pb-3 text-xs font-black uppercase italic tracking-wider text-orange-50 shadow-[0_4px_24px_rgba(0,0,0,0.45)]"
        >
          <span
            ref={fill}
            aria-hidden
            className="absolute inset-0 origin-bottom bg-gradient-to-t from-orange-600/90 via-orange-400/70 to-amber-300/50 will-change-transform"
            style={{ transform: "scaleY(0)" }}
          />
          <span className="relative skew-x-12 text-center leading-tight">
            <span aria-hidden className="block text-xl not-italic">
              ▲
            </span>
            Gas
          </span>
        </button>
      </div>
    </div>
  );
}
