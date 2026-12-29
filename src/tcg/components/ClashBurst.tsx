"use client";

import { useEffect } from "react";
import { buzz } from "../ui/feedback";

let audio: AudioContext | undefined;

// Short mechanical clicks and filtered noise, unlocked by the sound toggle.
export function enableClashAudio(enabled: boolean) {
  try {
    if (!enabled) {
      void audio?.close();
      audio = undefined;
      return false;
    }
    audio ??= new AudioContext();
    void audio.resume().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export function clashHit(kind: "pick" | "impact" | "crew" | "finish") {
  if (!audio || audio.state !== "running") return;
  const ctx = audio;
  const time = ctx.currentTime;
  const duration = { pick: 0.055, impact: 0.22, crew: 0.13, finish: 0.34 }[kind];
  const source = ctx.createBufferSource();
  source.buffer = ctx.createBuffer(1, Math.ceil(duration * ctx.sampleRate), ctx.sampleRate);
  const data = source.buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(kind === "impact" ? 840 : 2700, time);
  filter.frequency.exponentialRampToValueAtTime(kind === "finish" ? 5100 : 110, time + duration);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.12, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start();
}

export function ClashBurst({
  kind,
  label,
  sound,
}: {
  kind: "impact" | "crew" | "finish";
  label: string;
  sound: boolean;
}) {
  useEffect(() => {
    if (sound) clashHit(kind);
    buzz(kind === "finish" ? 32 : 14);
  }, [kind, sound]);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/3 z-40 grid place-items-center">
      <style>{`
      @keyframes dc-ring { from {transform:scale(.25);opacity:1} to {transform:scale(1.5);opacity:0} }
      @keyframes dc-spark {from {transform:rotate(var(--angle)) translateX(10px);opacity:1}to{transform:rotate(var(--angle)) translateX(var(--distance));opacity:0}}
      @keyframes dc-text {from{transform:translateY(20px) scale(.9);opacity:0}20%,65%{transform:none;opacity:1}to{transform:translateY(-20px);opacity:0}}
    `}</style>
      <div className={kind === "impact" ? "text-orange-400" : kind === "crew" ? "text-cyan-300" : "text-amber-300"}>
        <div className="absolute left-1/2 top-1/2 -ml-20 -mt-20 h-40 w-40 rounded-full border-2 border-current opacity-0 motion-safe:animate-[dc-ring_550ms_ease-out]" />
        {Array.from({ length: 16 }, (_, i) => (
          <i
            key={i}
            className="absolute left-1/2 top-1/2 h-0.5 w-4 rounded-full bg-current opacity-0 motion-safe:animate-[dc-spark_470ms_ease-out]"
            style={{ "--angle": i * 22.5 + "deg", "--distance": (i % 2 ? 114 : 150) + "px" } as React.CSSProperties}
          />
        ))}
        <div className="rounded-md border border-current bg-black/95 px-3 py-2 text-center text-xs font-black uppercase italic tracking-wider opacity-0 motion-safe:animate-[dc-text_1.1s_ease-out]">
          {label}
        </div>
      </div>
    </div>
  );
}
