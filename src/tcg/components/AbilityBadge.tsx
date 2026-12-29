"use client";

import { useState } from "react";
import type { MemberCard } from "@/lib/card-roll";
import { ABILITIES, carAbility, abilityTier, abilitySuit, tierEffect } from "../car-abilities";
import { buzz } from "../ui/feedback";

export function isPinned(card: MemberCard) {
  try {
    return JSON.parse(localStorage.getItem("tcg:pins:" + card.userId) ?? "[]").includes(card.id);
  } catch {
    return false;
  }
}

function Pin({ card }: { card: MemberCard }) {
  const [pinned, setPinned] = useState(() => isPinned(card));
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={pinned}
      className="min-h-11 px-2 font-bold text-amber-300"
      onClick={() => {
        try {
          const key = "tcg:pins:" + card.userId;
          const pins = new Set<string>(JSON.parse(localStorage.getItem(key) ?? "[]"));
          if (pinned) pins.delete(card.id);
          else pins.add(card.id);
          localStorage.setItem(key, JSON.stringify([...pins]));
          setPinned(!pinned);
          setFailed(false);
          buzz();
        } catch {
          setFailed(true);
        }
      }}
    >
      {failed ? "Storage unavailable" : pinned ? "★ Pinned · Unpin" : "☆ Pin against quick sell"}
    </button>
  );
}

export function AbilityBadge({ card, compact, own }: { card: MemberCard; compact?: boolean; own?: boolean }) {
  const ability = carAbility(card);
  if (!ability) return null;
  const starts = card.career?.starts ?? 0;
  const level = [1, 5, 15, 30, 60, 100].filter((n) => starts >= n).length;
  if (compact)
    return (
      <span
        title={ability.description}
        className="block truncate rounded-lg border border-cyan-400/20 bg-cyan-400/10 px-2 py-1 text-center text-[11px] font-black text-cyan-800 dark:text-cyan-200"
      >
        T{abilityTier(card)} · {abilitySuit(ability.id)} · {ability.name}
        {level > 0 && " · M" + level}
      </span>
    );
  return (
    <div className="my-2 rounded-xl border border-cyan-300/25 bg-gradient-to-br from-cyan-950 via-zinc-950 to-slate-900 p-3 text-left text-xs text-zinc-200">
      <div className="flex items-center justify-between gap-2">
        <strong className="text-sm text-cyan-200">T{abilityTier(card)} · {ability.name}</strong>
        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">{abilitySuit(ability.id)}</span>
      </div>
      <p className="mt-1">Knockout · {tierEffect(ability.id, abilityTier(card))} when played</p>
      <p>Quick Clash · {ability.description}{abilityTier(card)>1 && " +"+(abilityTier(card)-1)+" extra when triggered."}</p>
      <p className="mt-1 text-amber-300">+2 chemistry with {ability.crew} Crew</p>
      {(own || starts > 0) && (
        <div className="mt-2 flex flex-wrap items-center justify-between border-t border-white/10 pt-2">
          <span>
            Mastery {level} · {starts} races · {card.career?.wins ?? 0} wins
          </span>
          {own && card.career?.lastRaceAt && (
            <span>Last race · {new Date(card.career.lastRaceAt).toISOString().slice(0, 10)}</span>
          )}
          {own && <Pin key={card.id} card={card} />}
        </div>
      )}
    </div>
  );
}

export function AbilityFilter({ search, pick }: { search: string; pick: (q: string) => void }) {
  return (
    <details className="my-1 text-xs">
      <summary className="cursor-pointer py-2 font-bold text-cyan-700 dark:text-cyan-300">✦ Find a car ability</summary>
      <p className="mb-2">All cars start at T1. Apply a pack ability card to change one copy. Match the Crew category for an extra 2 points.</p>
      <div className="grid max-h-52 grid-cols-2 gap-1 overflow-auto sm:grid-cols-4">
        {ABILITIES.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-pressed={search === a.name}
            onClick={() => pick(search === a.name ? "" : a.name)}
            className="rounded-lg border border-zinc-500/30 p-2 text-left aria-pressed:bg-cyan-500/20"
          >
            <strong className="block">{a.name}</strong>
            {a.description}
            <span className="block text-[11px] opacity-80">{a.crew}</span>
          </button>
        ))}
      </div>
    </details>
  );
}
