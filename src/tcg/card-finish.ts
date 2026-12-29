import type { MemberCard } from "@/lib/card-roll";
import { collectibleIdOf } from "@/lib/collectible-id";
import { carAbility } from "./car-abilities";

export type Finish = NonNullable<MemberCard["raceFinish"]>;
export function samePrint(a: MemberCard, b: MemberCard) {
  const print = collectibleIdOf(a);
  return Boolean(
    a.id !== b.id && print && print === collectibleIdOf(b) && !b.archived && a.userId === b.userId && carAbility(b),
  );
}
export function canFinish(card: MemberCard, frame: Finish["frame"], copy?: MemberCard | null) {
  if (!carAbility(card)) return false;
  if (frame === "factory") return true;
  const starts = card.career?.starts ?? 0;
  if (frame === "fire") return starts >= 15;
  return frame === "foil" && (starts >= 5 || Boolean(copy && samePrint(card, copy)));
}
