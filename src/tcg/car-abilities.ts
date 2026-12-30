import type { MemberCard } from "@/lib/card-roll";
import { isCrewCard, type CrewCardCategory } from "@/lib/crew-cards";

export type DrivingStyle = "conservative" | "balanced" | "aggressive" | "maximum";
// The stance a car takes on its corner. Push and All in feed the car's own ability (more Hit points, more Guard
// protection or a bigger Boost charge), so they only pay off when that ability fires. Wear is what the server charges.
export const DRIVING_STYLES = {
  conservative: { label: "Protect", hint: "−3 pts · +25% shield", wear: 1, pts: -3, power: 0 },
  balanced: { label: "Balanced", hint: "Standard wear", wear: 1, pts: 0, power: 0 },
  aggressive: { label: "Push", hint: "+3 ability · 2 wear", wear: 2, pts: 0, power: 3 },
  maximum: { label: "All in", hint: "+6 ability · 3 wear", wear: 3, pts: 0, power: 6 },
} as const;
export function driveSettings(style?: DrivingStyle) {
  return style && Object.hasOwn(DRIVING_STYLES, style) ? DRIVING_STYLES[style] : DRIVING_STYLES.balanced;
}

const STANCE_NAMES = {
  Hit: { aggressive: "Attack", maximum: "All-out attack" },
  Guard: { aggressive: "Brace", maximum: "Fortress" },
  Boost: { aggressive: "Charge", maximum: "Overcharge" },
} as const;
/** A stance's name and what it does, worded for this car's ability. */
export function stanceFor(card: Car, style: DrivingStyle) {
  const ability = carAbility(card);
  const s = driveSettings(style);
  if (!ability || (style !== "aggressive" && style !== "maximum")) {
    const what = style === "conservative" ? "−3 pts · +25% debuff shield" : "No change";
    return { label: s.label, what, wear: s.wear };
  }
  const suit = abilitySuit(ability.id);
  const noun = suit === "Hit" ? "points" : suit === "Guard" ? "protection" : "Boost charge";
  return { label: STANCE_NAMES[suit][style], what: `+${s.power} ${ability.name} ${noun} when it fires`, wear: s.wear };
}
/**
 * Whether the car's ability can fire on this corner, which decides if Attack/Brace/Charge stances are worth anything.
 * "maybe" means it depends on something not known yet (the rival's stats, or a shield from the Crew card).
 */
export function abilityCanFire(card: Car, corner: number, track: number): { can: "yes" | "no" | "maybe"; why: string } {
  const ability = carAbility(card);
  if (!ability) return { can: "no", why: "No ability" };
  const at = (n: number) => (corner === n ? "yes" : "no");
  switch (ability.id) {
    case "launch":
      return { can: at(0), why: "Fires on the first corner" };
    case "switch":
      return { can: at(1), why: "Fires on the second corner" };
    case "closer":
      return { can: at(2), why: "Fires on the third corner" };
    case "home":
      return { can: track > 0 ? "yes" : "no", why: "Fires when this track gives you net points" };
    case "rain":
      return { can: track < 0 ? "yes" : "no", why: "Fires when this track costs you net points" };
    case "steady":
      return { can: "yes", why: "Fires on every corner" };
    case "hunter":
      return { can: "maybe", why: "Fires if the rival's car has a higher stat total" };
    case "guard":
      return { can: "maybe", why: "Fires with a debuff shield: Protect, or a shield Crew card" };
  }
}

// Frozen v1 pool. The individual card's random UUID is the roll, never its set,
// owner, art or chassis. Do not reorder or resize this pool for existing cards.
export const ABILITIES = [
  { id: "launch", name: "Launch Control", description: "+5 points on the first corner.", crew: "Telemetry & ESC" },
  {
    id: "switch",
    name: "Quick Switch",
    description: "Boost: on the second corner, charges +5 points for the third.",
    crew: "Corner Specialist",
  },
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
    description: "Guard: 5 protection when the track costs you points overall.",
    crew: "Pit Crew Tuning",
  },
  { id: "guard", name: "Countersteer", description: "Guard: 4 protection with an active debuff shield.", crew: "Debuff Shield" },
  {
    id: "home",
    name: "Home Turf",
    description: "Boost: charges +4 points for the next corner when the track gives you a net bonus.",
    crew: "Corner Specialist",
  },
  { id: "steady", name: "Steady Hands", description: "Guard: 2 protection on any corner.", crew: "Pit Crew Tuning" },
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

/** How each suit plays in Quick Clash (and every mode that uses its corner scoring). */
export const SUIT_RULES = {
  Hit: "Adds its points to this corner.",
  Guard: "Each point of protection cancels 2 points of debuff or track loss; unused protection scores 1 each.",
  Boost: "Charges its points into your next corner. On the last corner it scores half now.",
} as const;
/**
 * A car's ability on one corner. `loss` is the points the debuff and track take off this corner (0 or more), which a
 * Guard ability cancels first. A Boost ability scores nothing now and returns `boostOut` for the next corner instead.
 */
export function abilityScore(
  card: Car,
  corner: number,
  behind: boolean,
  track: number,
  shield: number,
  crew: string,
  loss = 0,
  /** Extra ability power from the car's stance (Push/All in), added only when the ability fires. */
  stancePower = 0
) {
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
  const power = base ? base + abilityTier(card) - 1 + stancePower : 0;
  const suit = ability ? abilitySuit(ability.id) : null;
  let abilityPts = power,
    blocked = 0,
    boostOut = 0;
  if (power && suit === "Guard") {
    blocked = Math.min(2 * power, Math.max(0, Math.round(loss)));
    abilityPts = blocked + power - Math.ceil(blocked / 2);
  } else if (power && suit === "Boost") {
    boostOut = corner < 2 ? power : 0;
    abilityPts = corner < 2 ? 0 : Math.floor(power / 2);
  }
  return { ability, suit, power, abilityPts, blocked, boostOut, chemistryPts: ability?.crew === crew ? 2 : 0 };
}
