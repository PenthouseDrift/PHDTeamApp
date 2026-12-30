"use client";
import { useEffect, useRef, useState } from "react";
import type { CarSize, Alignment, ChassisState } from "@/lib/alignment";
import type { Options, View } from "./chassis-scene";

const cameras = ["Orbit", "Front", "Rear", "Side", "Top"] as const;

/** The 3D chassis. three.js loads only when this mounts. */
export function Chassis3D({
  a,
  state,
  options,
  initialView,
  size,
}: {
  a: Alignment;
  state: ChassisState;
  options: Options;
  initialView: number;
  size: CarSize;
}) {
  const [camera, selectCamera] = useState(initialView);
  const firstCamera = useRef(initialView);
  const overlay = useRef<HTMLCanvasElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<View | null>(null);
  const latest = useRef({ a, state, options });
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    latest.current = { a, state, options };
    scene.current?.update(a, state, options);
  }, [a, state, options]);

  useEffect(() => {
    const target = canvas.current!;
    const abort = new AbortController();
    const fail = () => {
      if (!abort.signal.aborted) setStatus("error");
    };
    target.addEventListener("webglcontextlost", fail);
    import("./chassis-scene")
      .then(async ({ mount }) => {
        if (abort.signal.aborted) return;
        const view = await mount(target, abort.signal, overlay.current!, size);
        if (abort.signal.aborted) return;
        scene.current = view;
        view.camera(firstCamera.current);
        const { a, state, options } = latest.current;
        view.update(a, state, options);
        setStatus("ready");
      })
      .catch(fail);
    return () => {
      target.removeEventListener("webglcontextlost", fail);
      abort.abort();
      scene.current = null;
    };
  }, [attempt, size]);

  return (
    <div className="overflow-hidden rounded-xl bg-gradient-to-b from-zinc-100 to-zinc-200 dark:from-zinc-800 dark:to-zinc-950">
      <div className="relative">
        <canvas
          key={attempt}
          ref={canvas}
          aria-label="3D chassis showing every alignment setting. Drag a wheel or shock to tune it. Drag empty space to orbit, pinch or scroll to zoom."
          className="block h-[min(31dvh,340px)] lg:h-[min(48dvh,420px)] w-full cursor-grab touch-none"
        />
        <canvas
          ref={overlay}
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            pointerEvents: "none",
          }}
        />
        {status !== "ready" && (
          <div
            role="status"
            className="absolute inset-0 grid place-content-center gap-3 px-4 text-center text-sm text-zinc-600 dark:text-zinc-300"
          >
            {status === "loading"
              ? "Loading 3D chassis…"
              : "3D preview unavailable on this device."}
            {status === "error" && (
              <button
                type="button"
                className="rounded-lg bg-amber-500 px-3 py-2 font-bold text-black"
                onClick={() => {
                  setStatus("loading");
                  setAttempt((n) => n + 1);
                }}
              >
                Retry
              </button>
            )}
          </div>
        )}
      </div>
      <div
        role="group"
        aria-label="Camera views"
        className="grid grid-cols-5 gap-1 p-1"
      >
        {cameras.map((label, i) => (
          <button
            key={label}
            type="button"
            disabled={status !== "ready"}
            aria-pressed={camera === i}
            onClick={() => {
              firstCamera.current = i;
              selectCamera(i);
              scene.current?.camera(i);
            }}
            className="aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-amber-500 gx-tap min-h-10 rounded-lg bg-white/70 text-xs font-bold text-zinc-700 hover:bg-white disabled:opacity-50 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/20"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
