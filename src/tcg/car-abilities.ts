import type { MemberCard } from "@/lib/card-roll";
import { isCrewCard, type CrewCardCategory } from "@/lib/crew-cards";

export type DrivingStyle = "conservative" | "balanced" | "aggressive" | "maximum";
export const DRIVING_STYLES = {
  conservative: { label: "Protect", hint: "−3 pts · +25% shield", wear: 1, pts: -3 },
  balanced: { label: "Balanced", hint: "Standard wear", wear: 1, pts: 0 },
  aggressive: { label: "Push", hint: "+3 pts · 2 wear", wear: 2, pts: 3 },
  maximum: { label: "All in", hint: "+6 pts · 3 wear", wear: 3, pts: 6 },
} as const;
export function driveSettings(style?: DrivingStyle) {
  return style && Object.hasOwn(DRIVING_STYLES, style) ? DRIVING_STYLES[style] : DRIVING_STYLES.balanced;
}

// Frozen v1 pool. The individual card's random UUID is the roll, never its set,
// owner, art or chassis. Do not reorder or resize this pool for existing cards.
export const ABILITIES = [
  { id: "launch", name: "Launch Control", description: "+5 points on the first corner.", crew: "Telemetry & ESC" },
  { id: "switch", name: "Quick Switch", description: "+5 points on the second corner.", crew: "Corner Specialist" },
  { id: "closer", name: "Last Word", description: "+5 points on the third corner.", crew: "Judge Favor" },
  {
    id: "hunter",
    name: "Giant Hunter",
    description: "+5 points against a higher base stat total.",
    crew: "Underdog Boost",
  },
  {
    id: "rain",
    name: "Storm Chaser",
    description: "+5 points when the track costs you points overall.",
    crew: "Pit Crew Tuning",
  },
  { id: "guard", name: "Countersteer", description: "+4 points with an active debuff shield.", crew: "Debuff Shield" },
  {
    id: "home",
    name: "Home Turf",
    description: "+4 points when the track gives you a net points bonus.",
    crew: "Corner Specialist",
  },
  { id: "steady", name: "Steady Hands", description: "+2 points on any corner.", crew: "Pit Crew Tuning" },
] as const satisfies readonly { id: string; name: string; description: string; crew: CrewCardCategory }[];

export type AbilityId = (typeof ABILITIES)[number]["id"];
export type AbilityCard = { id: AbilityId; tier: 2 | 3 | 4 | 5 };
export const abilityDrops = [
  { tier: 2, rarity: "Silver", chance: 70 },
  { tier: 3, rarity: "Gold", chance: 23 },
  { tier: 4, rarity: "Legend", chance: 6 },
  { tier: 5, rarity: "Mythic", chance: 1 },
] as const;
export function rollAbilityCard(rng: () => number): AbilityCard {
  const id = ABILITIES[Math.floor(rng() * ABILITIES.length)].id;
  let roll = Math.floor(rng() * 100);
  for (const { tier, chance } of abilityDrops) {
    if (roll < chance) return { id, tier };
    roll -= chance;
  }
  throw new RangeError("Invalid ability roll");
}
export function validAbility(value: unknown): value is AbilityCard {
  const c = value as Partial<AbilityCard> | null;
  return !!c && ABILITIES.some((a) => a.id === c.id) && abilityDrops.some((d) => d.tier === c.tier);
}
export function abilityKey(c: AbilityCard) {
  return c.id + "." + c.tier;
}
export function abilitySuit(id: AbilityId) {
  return id === "switch" || id === "home"
    ? "Boost"
    : id === "guard" || id === "rain" || id === "steady"
      ? "Guard"
      : "Hit";
}
export function tierEffect(id: AbilityId, tier: number) {
  const suit = abilitySuit(id);
  return tier === 1
    ? "Base " + suit
    : "+" + (tier - 1) * 2 + " " + (suit === "Boost" ? "next hit" : suit === "Guard" ? "shield" : "damage");
}
type Car = Pick<MemberCard, "cardType" | "crewCardId" | "installedAbility"> & { id?: string; name?: string };
export function carAbility(card?: Car | null) {
  if (!card?.id || isCrewCard(card) || (card.cardType && card.cardType !== "car")) return null;
  if (validAbility(card.installedAbility)) return ABILITIES.find((a) => a.id === card.installedAbility?.id)!;
  let seed = 2166136261;
  for (let i = 0; i < card.id.length; i++) seed = Math.imul(seed ^ card.id.charCodeAt(i), 16777619);
  return ABILITIES[seed >>> 29];
}

export function abilityTier(car?: Car | null) {
  return validAbility(car?.installedAbility) ? car.installedAbility.tier : 1;
}
export function canInstall(car: Car, drop: AbilityCard) {
  const current = carAbility(car);
  return (
    !!current &&
    validAbility(drop) &&
    (drop.tier > abilityTier(car) || (drop.tier === abilityTier(car) && current.id !== drop.id))
  );
}
export function abilitySearch(card: Car) {
  const a = carAbility(card);
  return a ? [a.name, a.description, a.crew, abilitySuit(a.id), "T" + abilityTier(card)].join(" ") : "";
}

export function abilityScore(card: Car, corner: number, behind: boolean, track: number, shield: number, crew: string) {
  const ability = carAbility(card);
  const points = {
    launch: corner === 0 ? 5 : 0,
    switch: corner === 1 ? 5 : 0,
    closer: corner === 2 ? 5 : 0,
    hunter: behind ? 5 : 0,
    rain: track < 0 ? 5 : 0,
    guard: shield > 0 ? 4 : 0,
    home: track > 0 ? 4 : 0,
    steady: 2,
  };
  const base = ability ? points[ability.id] : 0;
  return { ability, abilityPts: base ? base + abilityTier(card) - 1 : 0, chemistryPts: ability?.crew === crew ? 2 : 0 };
}
