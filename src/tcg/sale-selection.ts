import { carAbility } from "./car-abilities";
import { cardKind, RARITY_RANK, type MemberCard } from "@/lib/card-roll";
import { collectibleIdOf } from "@/lib/collectible-id";
import { isCarBroken } from "@/lib/mechanical-faults";

/** A different print, stat roll or rarity is worth keeping even when it fills the same album slot. */
function printId(c: MemberCard) {
  const id = collectibleIdOf(c);
  if (!id || cardKind(c) !== "car") return null;
  const { drift, accel, grip, steer } = c.stats;
  return JSON.stringify([id, carAbility(c)?.id, c.tier, c.imageUrl, drift, accel, grip, steer]);
}

/** Reserve a usable copy of each print. Unknown and one-off cars are never auto-selected. */
export function saleSelection(cards: MemberCard[], collection: MemberCard[], pins: Set<string>) {
  const eligible = new Set(cards.map((c) => c.id));
  const reserved = new Set<string>();
  const spares = new Set<string>();
  const protectedIds = new Set<string>();
  const candidates: MemberCard[] = [];
  const owned = new Map(collection.filter((c) => !c.archived).map((c) => [c.id, c]));
  for (const c of cards) owned.set(c.id, c);
  for (const c of owned.values()) {
    const print = printId(c);
    const protect =
      pins.has(c.id) ||
      Boolean(c.installedAbility || c.career?.starts || c.raceFinish) ||
      Boolean(c.listedPrice) ||
      RARITY_RANK[c.tier] >= RARITY_RANK.legend;
    if (protect) protectedIds.add(c.id);
    if (!print) continue;
    if (eligible.has(c.id) && !protect) candidates.push(c);
    else if (!isCarBroken(c) && !c.listedPrice) reserved.add(print);
  }
  candidates.sort(
    (a, b) => Number(isCarBroken(a)) - Number(isCarBroken(b)) || (b.battlesRemaining ?? 0) - (a.battlesRemaining ?? 0),
  );
  for (const c of candidates) {
    const print = printId(c)!;
    if (reserved.has(print)) spares.add(c.id);
    else reserved.add(print);
  }
  return { spares, protectedIds };
}
