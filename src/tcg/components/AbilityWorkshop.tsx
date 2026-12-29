"use client";
import { useState } from "react";
import type { MemberCard } from "@/lib/card-roll";
import { getNormalizedCardStats } from "../progression";
import { abilityTier, abilityKey, carAbility, canInstall } from "../car-abilities";
import { listAbilityCards, installAbility } from "../ability-actions";
import type { AbilityStack } from "../ability-inventory";
import { AbilityPull } from "./AbilityPull";
import { caption, deckTrick } from "../tandem/circuit";

function preview(card: MemberCard) {
  const talent = carAbility(card)!;
  const play = deckTrick({
    id: card.id,
    source: card,
    name: card.name,
    stats: getNormalizedCardStats(card),
    talent,
    image: card.imageUrl,
    loan: false,
  });
  return (
    <div className="rounded-lg bg-black/30 p-2">
      <b>
        T{abilityTier(card)} · {talent.name} · {play.suit}
      </b>
      <p>Knockout · {caption(play)}</p>
      <p>
        Quick Clash · {talent.description}{" "}
        {abilityTier(card) > 1 && "+" + (abilityTier(card) - 1) + " extra when triggered."}
      </p>
      <p className="text-amber-200">Crew · {talent.crew}</p>
    </div>
  );
}
export function AbilityWorkshop({ cards, update }: { cards: MemberCard[]; update: (card: MemberCard) => void }) {
  const [open, show] = useState(false);
  const [inventory, setInventory] = useState<AbilityStack[]>([]);
  const [key, pick] = useState("");
  const [target, choose] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, say] = useState("");
  const drop = inventory.find((d) => abilityKey(d) === key);
  const eligible = drop
    ? cards.filter((c) => c.kept && !c.archived && !c.listingId && !c.listedPrice && canInstall(c, drop))
    : [];
  const car = eligible.find((c) => c.id === target);
  const button = "min-h-11 rounded-xl border border-white/25 px-3 py-2 text-sm font-bold disabled:opacity-50";
  async function toggle() {
    if (open) {
      show(false);
      return;
    }
    show(true);
    pick("");
    choose("");
    say("");
    setInventory([]);
    setBusy(true);
    try {
      const res = await listAbilityCards();
      if (res.success) setInventory(res.data);
      else say(res.error);
    } catch {
      say("Could not load ability cards. Close and reopen to retry.");
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!car || !drop || busy) return;
    setBusy(true);
    say("");
    try {
      const res = await installAbility(
        car.id,
        { id: drop.id, tier: drop.tier },
        carAbility(car)!.id + "." + abilityTier(car),
      );
      if (!res.success) {
        say(res.error);
        return;
      }
      const next = { ...car, installedAbility: res.data.installed };
      update(next);
      setInventory((list) =>
        list.map((d) => (abilityKey(d) === key ? { ...d, count: res.data.remaining } : d)).filter((d) => d.count > 0),
      );
      say(car.name + " now has " + carAbility(next)!.name + " T" + drop.tier + ".");
      choose("");
      pick("");
    } catch {
      say("Could not verify the change. Refresh your collection before trying again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-2xl border border-violet-400/40 bg-gradient-to-br from-indigo-950 to-slate-950 p-3 text-xs text-slate-100">
      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-between gap-2 text-left"
        onClick={toggle}
        disabled={busy}
        aria-expanded={open}
      >
        <span>
          <strong className="block text-base">✦ Ability cards</strong>Change a car’s ability or upgrade its tier
        </span>
        <b className="text-violet-200">{open ? "Close" : "View →"}</b>
      </button>
      {open && (
        <>
          <p>
            Every car starts at T1. Apply a higher tier directly or swap to a different ability at the same tier. Each
            tier above T1 adds 2 damage, shield or next-hit power in Knockout and 1 point when triggered in Quick Clash.
          </p>
          <p role="status" className="font-bold text-cyan-200">
            {busy
              ? "Working…"
              : notice ||
                (!inventory.length
                  ? "Open a pack to collect your first ability card."
                  : drop
                    ? "Choose the exact car copy to change."
                    : "Select an ability card to use.")}
          </p>
          {!drop ? (
            <div className="grid max-h-96 gap-2 overflow-auto sm:grid-cols-2">
              {inventory.map((d) => (
                <button
                  type="button"
                  key={abilityKey(d)}
                  disabled={busy}
                  onClick={() => {
                    pick(abilityKey(d));
                    say("");
                  }}
                  className="rounded-xl bg-black/25 pb-2 text-left"
                >
                  <AbilityPull card={d} compact />
                  <b className="mt-1 block px-3">{d.count} owned · Choose car →</b>
                </button>
              ))}
            </div>
          ) : (
            <>
              <AbilityPull card={drop} compact />
              <button
                className={button}
                type="button"
                disabled={busy}
                onClick={() => {
                  choose("");
                  pick("");
                  say("");
                }}
              >
                ‹ All ability cards
              </button>
              {eligible.length ? (
                <label className="grid gap-1 font-bold">
                  Kept, unlisted cars
                  <select
                    className="min-h-12 w-full rounded-lg bg-slate-800 p-2 text-sm"
                    value={target}
                    disabled={busy}
                    onChange={(e) => {
                      choose(e.target.value);
                      say("");
                    }}
                  >
                    <option value="">Select car…</option>
                    {eligible.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.tier} · {carAbility(c)?.name} T{abilityTier(c)} · #{c.id.slice(-6)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p>No eligible cars. Keep an unlisted car with a lower tier or a different ability at this tier.</p>
              )}
              {car && (
                <div className="grid gap-2">
                  <strong className="text-sm">
                    {car.name} · #{car.id.slice(-6)} · Current
                  </strong>
                  {preview(car)}
                  <strong className="text-cyan-200">After applying</strong>
                  {preview({ ...car, installedAbility: { tier: drop.tier, id: drop.id } })}
                  <p>
                    Consumes one card and permanently replaces this copy’s ability. The old ability is lost. Its rarity
                    and stats stay unchanged.
                  </p>
                  <button type="button" disabled={busy} className={button + " bg-amber-400 text-black"} onClick={apply}>
                    Confirm permanent change · Use 1 card
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
