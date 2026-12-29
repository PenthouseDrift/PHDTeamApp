import { ABILITIES, abilityDrops, abilitySuit, tierEffect, type AbilityCard } from "../car-abilities";
const inks = { 2: "#d6e4f2", 3: "#ffd262", 4: "#d1a0ff", 5: "#ff809e" };
export function AbilityPull({ card, compact = false }: { card: AbilityCard; compact?: boolean }) {
  const ability = ABILITIES.find((a) => a.id === card.id)!;
  const suit = abilitySuit(card.id);
  const ink = inks[card.tier];
  return (
    <div
      className="relative flex items-center gap-3 overflow-hidden rounded-xl border p-3 text-left text-xs text-white"
      style={{ borderColor: ink, background: "linear-gradient(110deg," + ink + "36,#101525 65%),#080c18" }}
    >
      <div
        className="grid h-16 w-12 shrink-0 place-items-center rounded-lg border bg-black/30 font-black"
        style={{ color: ink }}
      >
        <svg viewBox="0 0 40 38" width="32" height="32" aria-hidden fill="currentColor">
          <path
            fillRule="evenodd"
            d={
              suit === "Hit"
                ? "M2 32L15 6H24L11 32ZM16 32L29 6H38L25 32Z"
                : suit === "Guard"
                  ? "M20 2L36 8V19Q33 30 20 36Q7 30 4 19V8ZM20 8L10 12V19Q13 26 20 30Q27 26 30 19V12Z"
                  : "M23 1L5 23H17L13 37L36 13H23Z"
            }
          />
        </svg>
        <span className="text-sm">T{card.tier}</span>
      </div>
      <div>
        <span className="text-[10px] font-black uppercase tracking-wider" style={{ color: ink }}>
          {abilityDrops.find((d) => d.tier === card.tier)?.rarity} ability · {suit}
        </span>
        <strong className="block text-base">{ability.name}</strong>
        <span>
          {tierEffect(card.id, card.tier)} · {ability.crew}
        </span>
        {!compact && <p className="mt-1 text-zinc-300">Saved in Collection → Ability cards</p>}
      </div>
    </div>
  );
}
export function AbilityOdds() {
  return (
    <details className="rounded-xl border border-cyan-400/30 bg-slate-950 p-3 text-xs text-slate-200">
      <summary className="cursor-pointer font-bold text-cyan-200">+1 ability card per pack · T2–T5 odds</summary>
      <p className="my-2">
        Every car starts at T1. Consume one ability card in your collection to replace a car’s ability at the printed
        tier. Car rarity and stats stay the same.
      </p>
      <div className="grid grid-cols-2 gap-1">
        {abilityDrops.map((d) => (
          <b key={d.tier} style={{ color: inks[d.tier] }}>
            {d.rarity} T{d.tier} · {d.chance}%
          </b>
        ))}
      </div>
      <p className="mt-2">Each of the eight abilities is equally likely within a tier.</p>
    </details>
  );
}
