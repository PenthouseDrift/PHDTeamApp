"use client";

/**
 * The Drift Run garage for one car: a 3D view of its build on top, then two tabs.
 *  - Customise: every cosmetic slot (body kit, aero, wheels and stance, paint and style, effects). Options open up as the car
 *    levels up (to level 15). Fitting is free and shows on the car straight away.
 *  - Performance: the four parts bought with D-Credits.
 */

import { useMemo, useState, type ReactNode } from "react";
import { FullArtCard } from "@/components/cards/FullArtCard";
import type { MemberCard } from "@/lib/card-roll";
import { buzz } from "@/tcg/ui/feedback";
import {
  COSMETIC_SLOTS,
  MAX_CAR_LEVEL,
  STOCK_BUILD,
  isHexColour,
  isUnlocked,
  levelProgress,
  type CarBuild,
  type CosmeticSlot,
  type SlotId,
} from "@/tcg/drift/cosmetics";
import { MAX_PART_LEVEL, PARTS, nextPartCost, partEffect, type DriftStats, type PartId, type PartLevels } from "@/tcg/drift/upgrades";
import type { DriftLook } from "@/tcg/drift/scene";
import { PRESET_KITS, RANDOM_KIT_PREFIX, isRandomKit } from "@/tcg/drift/livery-kit";
import { DriftCarViewer } from "./DriftCarViewer";
import { stageBtnSecondary } from "./GameStage";

const GROUPS: Array<CosmeticSlot["group"]> = ["Body kit", "Aero", "Wheels & stance", "Paint & style", "Interior", "Effects"];

export function DriftGarage({
  card,
  carName,
  look,
  build,
  xp,
  rare,
  stats,
  parts,
  dCredits,
  dPill,
  onFit,
  onUpgrade,
  onBack,
  onRace,
  canRace,
}: {
  card: MemberCard | null;
  carName: string;
  /** The car's look without the build (tier colours, picture, driver). */
  look: DriftLook;
  build: CarBuild;
  xp: number;
  rare: readonly string[];
  stats: DriftStats;
  parts: PartLevels;
  dCredits: number;
  dPill: ReactNode;
  onFit: (slot: SlotId, option: string) => void;
  onUpgrade: (id: PartId) => void;
  onBack: () => void;
  onRace: () => void;
  canRace: boolean;
}) {
  const [tab, setTab] = useState<"style" | "performance">("style");
  const [group, setGroup] = useState<CosmeticSlot["group"]>("Body kit");
  const progress = levelProgress(xp);
  const level = progress.level;
  const viewLook = useMemo(() => ({ ...look, build }), [look, build]);
  const lockedCount = COSMETIC_SLOTS.reduce((n, s) => n + s.options.filter((o) => !isUnlocked(o, level, rare, s.id)).length, 0);

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-3 py-3">
      {/* The car stays pinned at the top while the options scroll underneath it, so every change can be seen. */}
      <div className="sticky top-0 z-20 -mx-3 -mt-3 bg-gradient-to-b from-black via-zinc-950 to-zinc-950/95 pt-1 shadow-[0_10px_18px_-8px_rgba(0,0,0,0.9)] sm:mx-0">
        <DriftCarViewer look={viewLook} className="h-52 w-full sm:h-72 sm:rounded-2xl sm:border sm:border-white/10" />
        <p className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300">
          Drag to spin
        </p>
        {card && (
          <div className="absolute left-3 top-2 w-14 sm:left-3">
            <FullArtCard card={card} showDurability={false} />
          </div>
        )}
      </div>

      {/* Name, car level and D-Credits */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300">Drift garage</p>
          <h3 className="truncate text-xl font-black italic text-white">{carName}</h3>
          <div className="mt-1 flex items-center gap-2">
            <span className="inline-flex -skew-x-12 items-center rounded bg-gradient-to-b from-orange-400 to-orange-600 px-1.5 py-0.5 text-[11px] font-black text-black">
              <span className="skew-x-12">LV {level}</span>
            </span>
            {progress.span !== null ? (
              <span className="flex items-center gap-1.5 text-[10px] font-bold text-zinc-400">
                <span className="block h-1.5 w-24 overflow-hidden rounded-full bg-white/10" aria-hidden>
                  <span className="block h-full origin-left rounded-full bg-gradient-to-r from-orange-500 to-amber-300" style={{ transform: `scaleX(${progress.into / progress.span})` }} />
                </span>
                {progress.into.toLocaleString()} / {progress.span.toLocaleString()} XP
              </span>
            ) : (
              <span className="text-[10px] font-bold text-amber-200">Max level</span>
            )}
          </div>
        </div>
        <div className="shrink-0">{dPill}</div>
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Garage" className="grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1">
        {(
          [
            ["style", "🎨 Customise"],
            ["performance", "⚙️ Performance"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-10 rounded-lg text-sm font-black uppercase italic tracking-wide transition ${tab === id ? "bg-amber-500 text-black" : "text-zinc-300 hover:bg-white/10"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "style" ? (
        <div className="space-y-3">
          <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">
            {GROUPS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroup(g)}
                aria-pressed={group === g}
                className={`shrink-0 -skew-x-12 rounded-md border px-3 py-1.5 text-xs font-black uppercase transition ${
                  group === g ? "border-orange-400 bg-orange-500/20 text-orange-200" : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                }`}
              >
                <span className="inline-block skew-x-12">{g}</span>
              </button>
            ))}
          </div>

          {COSMETIC_SLOTS.filter((s) => s.group === group).map((slot) => (
            <section key={slot.id} aria-label={slot.name} className="space-y-1.5">
              <h4 className="text-[11px] font-black uppercase tracking-[0.2em] text-zinc-300">{slot.name}</h4>
              <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:thin]">
                {slot.id === "paint" && (
                  // Any colour at all, free: the browser's colour picker.
                  <label
                    className={`relative flex min-h-14 w-28 shrink-0 cursor-pointer flex-col items-start justify-between rounded-xl border p-2 text-left transition ${
                      isHexColour(build.paint) ? "border-amber-400 bg-amber-500/15 shadow-[0_0_14px_rgba(245,158,11,0.35)]" : "border-white/10 bg-white/5 hover:border-white/30"
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-1">
                      <span
                        aria-hidden
                        className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-white/30"
                        style={{ background: isHexColour(build.paint) ? build.paint : "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}
                      />
                      {isHexColour(build.paint) && <span className="text-[10px] font-black text-amber-300">✓</span>}
                    </span>
                    <span className="text-xs font-bold leading-tight text-white">Custom colour</span>
                    <input
                      type="color"
                      aria-label="Pick any paint colour"
                      value={isHexColour(build.paint) ? build.paint : "#ff7a1a"}
                      onChange={(e) => onFit("paint", e.target.value.toLowerCase())}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                )}
                {slot.id === "livery" && (
                  // A brand new kit every tap: colours, graphic, number and words all rolled at random.
                  <button
                    type="button"
                    aria-pressed={isRandomKit(build.livery)}
                    aria-label={isRandomKit(build.livery) ? "Random kit fitted. Tap for another" : "Random kit"}
                    onClick={() => {
                      buzz(8);
                      onFit("livery", `${RANDOM_KIT_PREFIX}${Math.floor(Math.random() * 1_000_000_000)}`);
                      if (build.paint !== "tier") onFit("paint", "tier");
                    }}
                    className={`relative flex min-h-14 w-28 shrink-0 flex-col items-start justify-between rounded-xl border p-2 text-left transition [touch-action:manipulation] ${
                      isRandomKit(build.livery) ? "border-amber-400 bg-amber-500/15 shadow-[0_0_14px_rgba(245,158,11,0.35)]" : "border-white/10 bg-white/5 hover:border-white/30"
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-1">
                      <span aria-hidden className="text-sm">
                        🎲
                      </span>
                      {isRandomKit(build.livery) && <span className="text-[10px] font-black text-amber-300">✓</span>}
                    </span>
                    <span className="text-xs font-bold leading-tight text-white">{isRandomKit(build.livery) ? "Roll again" : "Random kit"}</span>
                  </button>
                )}
                {slot.options.map((opt) => {
                  const unlocked = isUnlocked(opt, level, rare, slot.id);
                  const on = build[slot.id] === opt.id;
                  const swatch = opt.id === "tier" ? (slot.id === "paint" ? look.body : slot.id === "rimColour" ? (look.light ?? "#cfd4db") : look.glow) : opt.swatch;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!unlocked}
                      aria-pressed={on}
                      aria-label={`${opt.name}${unlocked ? "" : opt.rare ? ", locked: needs a rare unlock card" : `, locked until car level ${opt.level}`}${on ? ", fitted" : ""}`}
                      onClick={() => {
                        if (!unlocked || on) return;
                        buzz(8);
                        onFit(slot.id, opt.id);
                        // A sticker kit brings its own body colour.
                        if (slot.id === "livery" && PRESET_KITS[opt.id] && build.paint !== "tier") onFit("paint", "tier");
                      }}
                      className={`relative flex min-h-14 w-28 shrink-0 flex-col items-start justify-between rounded-xl border p-2 text-left transition [touch-action:manipulation] ${
                        on
                          ? "border-amber-400 bg-amber-500/15 shadow-[0_0_14px_rgba(245,158,11,0.35)]"
                          : unlocked
                            ? "border-white/10 bg-white/5 hover:border-white/30"
                            : "border-white/5 bg-black/30 opacity-60"
                      }`}
                    >
                      <span className="flex w-full items-center justify-between gap-1">
                        {swatch ? (
                          <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-white/30" style={{ background: swatch }} />
                        ) : (
                          <span aria-hidden />
                        )}
                        {on && <span className="text-[10px] font-black text-amber-300">✓</span>}
                        {!unlocked && (
                          <span className={`text-[9px] font-black uppercase ${opt.rare ? "text-fuchsia-300" : "text-zinc-400"}`}>{opt.rare ? "💎 Rare" : `🔒 Lv ${opt.level}`}</span>
                        )}
                      </span>
                      <span className="text-xs font-bold leading-tight text-white">{opt.name}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}

          {group === "Paint & style" && (
            <p className="text-[11px] text-zinc-400">
              🎨 Sticker kits (like ASBO RC) and random kits bring their own body colour. Pick a paint after to change it.
            </p>
          )}
          <p className="text-[11px] text-zinc-400">
            {level < MAX_CAR_LEVEL
              ? `Race this car to level it up: every run's score is car XP. ${lockedCount} options still locked.`
              : "Every level option is open on this car."}{" "}
            Cosmetics don&apos;t change how the car drives.
          </p>
          <button
            type="button"
            onClick={() => {
              for (const slot of COSMETIC_SLOTS) if (build[slot.id] !== STOCK_BUILD[slot.id]) onFit(slot.id, STOCK_BUILD[slot.id]);
            }}
            className="text-xs font-bold text-zinc-400 underline-offset-2 hover:text-white hover:underline"
          >
            Back to stock look
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-zinc-400">
            Card stats: Drift {stats.drift} · Accel {stats.accel} · Grip {stats.grip} · Steer {stats.steer}
          </p>
          <ul className="grid gap-2">
            {PARTS.map((p) => {
              const partLevel = parts[p.id];
              const cost = nextPartCost(partLevel);
              const afford = cost !== null && dCredits >= cost;
              return (
                <li key={p.id} className="rounded-2xl border border-white/10 bg-white/5 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-black text-white">
                        <span aria-hidden>{p.icon} </span>
                        {p.name}
                        <span className="ml-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500">helps {p.stat}</span>
                      </p>
                      <p className="text-xs text-zinc-400">{p.blurb}</p>
                      <p className="mt-1 text-xs font-bold text-amber-200">{partEffect(p.id, stats, parts)}</p>
                    </div>
                    <span className="flex shrink-0 gap-1 pt-1" aria-label={`Level ${partLevel} of ${MAX_PART_LEVEL}`} role="img">
                      {Array.from({ length: MAX_PART_LEVEL }).map((_, i) => (
                        <span key={i} className={`h-3 w-2 rounded-sm ${i < partLevel ? "bg-amber-400" : "bg-white/15"}`} />
                      ))}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpgrade(p.id)}
                    disabled={!afford}
                    className="gx-tap mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-amber-500 px-3 text-sm font-black text-black transition hover:bg-amber-400 disabled:bg-white/10 disabled:text-zinc-500 [touch-action:manipulation]"
                  >
                    {cost === null ? "Maxed out" : afford ? `Upgrade to level ${partLevel + 1} · Ⓓ ${cost}` : `Needs Ⓓ ${cost}`}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-auto grid grid-cols-2 gap-2 pt-2">
        <button type="button" onClick={onBack} className={stageBtnSecondary}>
          Back
        </button>
        <button type="button" onClick={onRace} disabled={!canRace} className={stageBtnSecondary}>
          Race it
        </button>
      </div>
    </div>
  );
}
