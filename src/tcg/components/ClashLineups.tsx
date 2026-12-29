"use client";

import { useState } from "react";
import type { MemberCard } from "@/lib/card-roll";
import { useToast } from "@/tcg/ui/Toast";

type Trio = [string, string, string];
type Preset = { name: string; cars: Trio; crew: Trio };

function isTrio(ids: unknown): ids is Trio {
  return (
    Array.isArray(ids) &&
    ids.length === 3 &&
    new Set(ids).size === 3 &&
    ids.every((id) => typeof id === "string" && id.length > 0)
  );
}

function readPresets(key: string): Preset[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(saved))
      return saved.filter((p) => typeof p?.name === "string" && isTrio(p.cars) && isTrio(p.crew));
  } catch {
    /* Private browsing or an incompatible earlier format. */
  }
  return [];
}

export function ClashLineups({
  owner,
  cars,
  crew,
  availableCars,
  availableCrew,
  apply,
}: {
  owner: string;
  cars: Trio;
  crew: Trio;
  availableCars: MemberCard[];
  availableCrew: MemberCard[];
  apply: (cars: Trio, crew: Trio) => void;
}) {
  const key = "tcg:lineups:v1:" + owner;
  const [saved, setSaved] = useState<Preset[]>(() => readPresets(key));
  const [name, setName] = useState("");
  const toast = useToast();
  const clean = name.trim();
  const same = (p: Preset) => p.name.toLowerCase() === clean.toLowerCase();
  function store(next: Preset[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setSaved(next);
      setName("");
    } catch {
      toast("Allow storage to save lineups on this device.", "error");
    }
  }
  return (
    <details className="rounded-2xl border border-zinc-800 bg-zinc-950/80 px-4 text-sm text-white">
      <summary className="cursor-pointer py-3 font-bold">Saved lineups · {saved.length}</summary>
      <p className="pb-2 text-xs text-zinc-400">Save these three cars and crew on this device.</p>
      <form
        className="mb-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!clean) return;
          if (!isTrio(cars) || !isTrio(crew)) return toast("Select three distinct cars and three crew.", "error");
          store([{ name: clean, cars, crew }, ...saved.filter((p) => !same(p))]);
        }}
      >
        <input
          className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-base"
          aria-label="Lineup name"
          maxLength={28}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Night shift"
        />
        <button
          disabled={!clean}
          className="min-h-11 rounded-xl bg-amber-400 px-4 font-bold text-black disabled:opacity-40"
        >
          {saved.some(same) ? "Update" : "Save"}
        </button>
      </form>
      {saved.map((p) => {
        const roster = p.cars.map((id) => availableCars.find((card) => card.id === id));
        const ready = roster.every(Boolean) && p.crew.every((id) => availableCrew.some((card) => card.id === id));
        return (
          <div key={p.name} className="flex items-center gap-2 border-t border-zinc-800 py-1">
            <button
              type="button"
              disabled={!ready}
              className="min-h-11 min-w-0 flex-1 text-left disabled:opacity-60"
              onClick={() => {
                apply(p.cars, p.crew);
                toast("Loaded " + p.name, "success");
              }}
            >
              <span className="block truncate font-bold">
                {ready ? "Load · " : ""}
                {p.name}
              </span>
              <span className="block truncate text-xs text-zinc-400">
                {ready ? roster.map((c) => c?.name).join(" · ") : "Missing or ineligible cards"}
              </span>
            </button>
            <button
              type="button"
              className="min-h-11 px-2 text-xs text-rose-300"
              aria-label={"Remove " + p.name}
              onClick={() => store(saved.filter((item) => item !== p))}
            >
              Remove
            </button>
          </div>
        );
      })}
    </details>
  );
}
