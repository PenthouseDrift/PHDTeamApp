"use client";

import { useEffect, useRef, useState } from "react";
import ui from "./studio.module.css";
import { credits } from "@/tcg/drift-pro/credits";
import { models, type Model } from "./art";
import type { Studio, Wrap } from "./previewStudio";

// Index into Drift Pro credits. The M4 is credited separately in Run.tsx.
const creditIndex: Partial<Record<Model, number>> = {
  sx180: 0,
  ae86: 1,
  r32: 2,
  fc: 3,
  s15: 4,
  mustang: 5,
  e30: 6,
  roush: 7,
};
const m4Credit = [
  "BMW M4 Competition M Package",
  "𝙎𝙍𝙏 𝙋𝙚𝙧𝙛𝙤𝙧𝙢𝙖𝙣𝙘𝙚™",
  "https://sketchfab.com/3d-models/bmw-m4-competition-m-package-5c0a2dafb1ad408d9fc9eeef9aee531b",
];

// [label, camera index in previewStudio view()]
const views = [
  ["Orbit", 0],
  ["Left", 1],
  ["Right", 2],
  ["Front", 7],
  ["Hood", 3],
  ["Roof", 4],
  ["Boot", 6],
  ["Rear", 5],
] as const;

export function CarPreview({
  model,
  paint,
  finish,
  textures,
}: Wrap & { model: string }) {
  const shell: Model = model in models ? (model as Model) : "ae86";
  return (
    <Preview
      key={shell}
      shell={shell}
      paint={paint}
      finish={finish}
      textures={textures}
    />
  );
}

function Preview({ shell, paint, finish, textures }: Wrap & { shell: Model }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const studio = useRef<Studio | null>(null);
  const latest = useRef({ paint, finish, textures });
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, retry] = useState(0);
  const index = creditIndex[shell];
  const [name, author, url] = index === undefined ? m4Credit : credits[index];
  useEffect(() => {
    latest.current = { paint, finish, textures };
    studio.current?.update(latest.current);
  }, [paint, finish, textures]);

  useEffect(() => {
    const target = canvas.current!;
    const abort = new AbortController();
    const fail = () => {
      if (!abort.signal.aborted) setState("error");
    };
    target.addEventListener("webglcontextlost", fail);
    import("./previewStudio")
      .then(async ({ mount }) => {
        if (abort.signal.aborted) return;
        const scene = await mount(target, shell, abort.signal);
        if (abort.signal.aborted) return;
        studio.current = scene;
        scene.update(latest.current);
        setState("ready");
      })
      .catch(fail);
    return () => {
      target.removeEventListener("webglcontextlost", fail);
      abort.abort();
      studio.current = null;
    };
  }, [shell, attempt]);

  return (
    <div className="overflow-hidden rounded-2xl bg-zinc-950 text-white">
      <div
        className="relative"
        style={{
          background:
            "radial-gradient(ellipse at 50% 20%, #485365 0, #202631 54%, #0d1016 100%)",
        }}
      >
        <canvas
          key={attempt}
          ref={canvas}
          aria-label={`Interactive preview of ${name}. Drag to rotate or use the camera buttons.`}
          style={{
            display: "block",
            width: "100%",
            height: "var(--view-height)",
            touchAction: "none",
            cursor: "grab",
          }}
        />
        <details className={ui.info}>
          <summary aria-label="Preview controls and model credits">ⓘ</summary>
          <p className="px-3 pb-3 text-center text-[11px] text-zinc-400">
            Drag to rotate · Pinch to zoom ·{" "}
            <a
              className="underline"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              Model by {author}
            </a>{" "}
            ·{" "}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              CC BY 4.0
            </a>{" "}
            · Adapted for wraps
          </p>
        </details>
        {state !== "ready" && (
          <div
            role="status"
            className="absolute inset-0 grid place-content-center gap-3 px-4 text-center text-sm"
          >
            {state === "loading"
              ? "Loading 3D preview…"
              : "3D preview unavailable on this device or connection."}
            {state === "error" && (
              <button
                type="button"
                className="rounded-lg bg-white py-2 font-bold text-black"
                onClick={() => {
                  setState("loading");
                  retry((n) => n + 1);
                }}
              >
                Retry preview
              </button>
            )}
          </div>
        )}
      </div>
      <div role="group" aria-label="Camera views" className={ui.cameras}>
        {views.map(([label, i]) => (
          <button
            key={label}
            type="button"
            disabled={state !== "ready"}
            className="min-h-10 rounded-lg bg-white/10 text-xs font-semibold hover:bg-white/20 disabled:opacity-50"
            onClick={() => studio.current?.view(i)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
