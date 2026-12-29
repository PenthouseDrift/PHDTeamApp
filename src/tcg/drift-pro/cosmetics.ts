import { PRESET_KITS, isRandomKit } from "./livery-kit";

/**
 * Drift Run cosmetics: the body kit, aero, wheels, stance and finish of the 3D car. Cosmetics only change how the car looks,
 * never how it drives (that's the four performance parts), so nobody can buy an advantage with looks.
 *
 * Free from the start: every car body style, every paint colour (plus any custom colour), every livery (including the
 * PHD team, ASBO RC and team kits, and random kits), and the roll cage's style and colour.
 *
 * How the rest unlock: each car card has its own car level (1 to 15), earned by racing that card in Drift Run. Every car starts
 * on its stock parts, and the aftermarket ones open up as it levels, the wildest at the top. The progress belongs to that card
 * for its owner: a card that is sold, traded or gifted starts again from level 1 for the new owner.
 *
 * (`rare` options would be unlocked for good by pack cards; none are rare for now, so everything is earned by levelling.)
 */

export type SlotId =
  | "body"
  | "frontBumper"
  | "hood"
  | "mirrors"
  | "roof"
  | "wing"
  | "skirts"
  | "rearBumper"
  | "exhaust"
  | "tips"
  | "flares"
  | "wheels"
  | "rimColour"
  | "tyres"
  | "rideHeight"
  | "camber"
  | "paint"
  | "finish"
  | "livery"
  | "tint"
  | "cage"
  | "cageStyle"
  | "underglow"
  | "smoke";

export type CarBuild = Record<SlotId, string>;

export interface CosmeticOption {
  id: string;
  name: string;
  /** Car level that unlocks it (1 = from the start). */
  level: number;
  /** Unlocked for good, on every car, by a rare unlock card instead of by level. */
  rare?: boolean;
  /** A colour to show on the option's button. */
  swatch?: string;
}

export interface CosmeticSlot {
  id: SlotId;
  name: string;
  group: "Body kit" | "Aero" | "Wheels & stance" | "Paint & style" | "Interior" | "Effects";
  options: CosmeticOption[];
}

const o = (id: string, name: string, level: number, extra: Partial<CosmeticOption> = {}): CosmeticOption => ({ id, name, level, ...extra });

/** Colours used by several slots. "tier" means the card's own tier colour. */
const COLOURS: [string, string, string, number][] = [
  // id, name, hex, level
  ["white", "White", "#f4f5f7", 1],
  ["black", "Black", "#111216", 1],
  ["red", "Red", "#d61f2c", 1],
  ["blue", "Blue", "#1f5bd6", 1],
  ["yellow", "Yellow", "#f2c318", 2],
  ["green", "Green", "#18a957", 2],
  ["orange", "Orange", "#f2711c", 2],
  ["purple", "Purple", "#7b3fe4", 3],
  ["pink", "Pink", "#ef4da0", 3],
  ["teal", "Teal", "#14b8a6", 4],
  ["silver", "Silver", "#b8bec8", 4],
  ["gunmetal", "Gunmetal", "#3c4048", 5],
  ["lime", "Lime", "#9be22d", 6],
  ["cyan", "Cyan", "#22d3ee", 6],
  ["bronze", "Bronze", "#b0793f", 7],
  ["gold", "Gold", "#d9a91a", 8],
];
export const COLOUR_HEX: Record<string, string> = Object.fromEntries(COLOURS.map(([id, , hex]) => [id, hex]));

/** `shift` moves every colour's unlock level up; `free` opens them all from the start. */
const colourOptions = (shift = 0, tierName = "Card colour", free = false): CosmeticOption[] => [
  o("tier", tierName, 1),
  ...COLOURS.map(([id, name, hex, level]) => o(id, name, free ? 1 : Math.min(10, level + shift), { swatch: hex })),
];

/** A custom paint colour is stored as its hex code, e.g. "#ff7a1a". */
export const isHexColour = (v: string) => /^#[0-9a-f]{6}$/i.test(v);

export const COSMETIC_SLOTS: CosmeticSlot[] = [
  {
    // The car itself is free: every card can be any of them. (Generic names, styled after drift classics.)
    id: "body",
    name: "Car",
    group: "Body kit",
    options: [
      o("coupe", "R-Coupe", 1),
      o("s15", "S-Chassis", 1),
      o("fastback", "Rotary FD", 1),
      o("ae86", "Hachi-Roku", 1),
      o("hatch", "Hot Hatch", 1),
      o("sedan", "Kaido Saloon", 1),
      o("muscle", "V8 Muscle", 1),
      o("wagon", "Euro Wagon", 1),
    ],
  },
  {
    id: "frontBumper",
    name: "Front bumper",
    group: "Body kit",
    options: [o("stock", "Stock", 1), o("street", "Street lip", 2), o("aero", "Aero splitter", 4), o("track", "Track splitter", 8), o("missile", "Missile (no bumper)", 11)],
  },
  {
    id: "hood",
    name: "Hood",
    group: "Body kit",
    options: [o("stock", "Stock", 1), o("vented", "Vented", 2), o("carbon", "Carbon", 3), o("bulge", "Cowl bulge", 6), o("louvred", "Louvred", 9)],
  },
  {
    id: "skirts",
    name: "Side skirts",
    group: "Body kit",
    options: [o("none", "Stock sills", 1), o("carbon", "Carbon skirts", 2), o("aero", "Aero winglets", 4), o("barge", "Barge boards", 8)],
  },
  {
    id: "rearBumper",
    name: "Rear bumper",
    group: "Body kit",
    options: [o("stock", "Stock", 1), o("diffuser", "Finned diffuser", 2), o("race", "Race (rain light)", 7), o("missile", "Missile (no bumper)", 11)],
  },
  {
    id: "flares",
    name: "Fenders",
    group: "Body kit",
    options: [o("none", "Stock", 1), o("small", "Flared", 2), o("wide", "Widebody", 5), o("overfender", "Bolt-on overfenders", 9)],
  },
  {
    id: "wing",
    name: "Spoiler",
    group: "Aero",
    options: [
      o("none", "Factory", 1),
      o("ducktail", "Ducktail", 2),
      o("swan", "Swan-neck wing", 3),
      o("gt", "GT wing", 5),
      o("chassis", "Chassis-mount wing", 9),
      o("double", "Twin-element wing", 12),
    ],
  },
  {
    id: "mirrors",
    name: "Mirrors",
    group: "Aero",
    options: [o("stock", "Stock", 1), o("aero", "Aero", 2), o("carbon", "Carbon aero", 3), o("none", "Shaved", 6)],
  },
  {
    id: "roof",
    name: "Roof",
    group: "Aero",
    options: [o("none", "Clean", 1), o("scoop", "Roof scoop", 4), o("vortex", "Vortex fins", 6), o("rack", "Crossbars", 2), o("box", "Sport roof box", 4), o("touring", "Touring roof box", 7), o("light", "Light bar", 11)],
  },
  {
    id: "exhaust",
    name: "Exhaust",
    group: "Aero",
    options: [o("single", "Factory exhaust", 1), o("canister", "Single canister", 2), o("twin", "Twin", 2), o("quad", "Quad", 5), o("side", "Side exit", 7), o("hood", "Hood exit", 13)],
  },
  {
    id: "tips",
    name: "Exhaust tips",
    group: "Aero",
    options: [o("titanium", "Burnt titanium", 1, { swatch: "#8f86c9" }), o("black", "Black", 2, { swatch: "#1a1b1f" }), o("chrome", "Chrome", 3, { swatch: "#d9dde3" })],
  },
  {
    id: "wheels",
    name: "Wheels",
    group: "Wheels & stance",
    options: [
      o("dish6", "Deep dish 6", 1),
      o("steel", "Steelies", 1),
      o("five", "5-spoke", 2),
      o("mesh", "Mesh", 4),
      o("forged", "Forged 6", 7),
      o("turbofan", "Turbofan", 13),
    ],
  },
  { id: "rimColour", name: "Rim colour", group: "Wheels & stance", options: colourOptions(0, "Card light colour") },
  {
    id: "tyres",
    name: "Tyres",
    group: "Wheels & stance",
    options: [o("normal", "Street", 1), o("stretch", "Stretched", 5), o("letter", "White letter", 7)],
  },
  {
    id: "rideHeight",
    name: "Ride height",
    group: "Wheels & stance",
    options: [o("0", "Stock", 1), o("1", "Lowered", 1), o("2", "Slammed", 3), o("3", "On the floor", 7)],
  },
  {
    id: "camber",
    name: "Camber",
    group: "Wheels & stance",
    options: [o("0", "Street", 1), o("1", "Drift", 1), o("2", "Aggressive", 3), o("3", "Oni-kyan", 7)],
  },
  { id: "paint", name: "Paint", group: "Paint & style", options: colourOptions(0, "Card colour", true) },
  {
    id: "finish",
    name: "Finish",
    group: "Paint & style",
    options: [o("gloss", "Gloss", 1), o("metallic", "Metallic", 3), o("matte", "Matte", 6), o("pearl", "Pearl", 8), o("chrome", "Chrome", 15)],
  },
  {
    id: "livery",
    name: "Livery",
    group: "Paint & style",
    options: [
      o("phd", "PHD team", 1),
      ...Object.entries(PRESET_KITS).map(([id, k]) => o(id, k.name, 1, { swatch: k.kit.base })),
      o("stock", "Number + stripe", 1),
      o("none", "Clean", 1),
      o("number", "Number only", 1),
      o("stripes", "Racing stripes", 1),
      o("twotone", "Two-tone", 1),
      o("checker", "Checkered", 1),
      o("flames", "Flames", 1),
      o("splatter", "Paint splash", 1),
      o("sponsor", "Sponsor stickers", 1),
      o("works", "PHD Works", 14),
    ],
  },
  {
    id: "tint",
    name: "Window tint",
    group: "Paint & style",
    options: [o("light", "Light", 1), o("dark", "Dark", 2), o("limo", "Limo", 9)],
  },
  {
    id: "cageStyle",
    name: "Roll cage",
    group: "Interior",
    options: [o("full", "Full cage", 1), o("half", "Half cage", 1), o("none", "No cage", 1), o("pro", "Pro cage (extra bracing)", 1)],
  },
  { id: "cage", name: "Cage colour", group: "Interior", options: colourOptions(0, "Card glow colour", true) },
  {
    id: "underglow",
    name: "Underglow",
    group: "Effects",
    options: [o("off", "Off", 1), o("tier", "Card glow colour", 3), ...COLOURS.map(([id, name, hex, level]) => o(id, name, Math.min(10, level + 5), { swatch: hex }))],
  },
  {
    id: "smoke",
    name: "Tyre smoke",
    group: "Effects",
    options: [
      o("white", "White", 1, { swatch: "#e5e7eb" }),
      o("grey", "Grey", 2, { swatch: "#6b7280" }),
      o("black", "Black", 2, { swatch: "#18181b" }),
      o("tier", "Card glow colour", 4),
      ...COLOURS.filter(([id]) => !["white", "black", "silver", "gunmetal"].includes(id)).map(([id, name, hex, level]) => o(id, name, Math.min(10, level + 6), { swatch: hex })),
      o("neon", "Neon pink", 12, { swatch: "#ff2bd6" }),
    ],
  },
];

export const SLOT_BY_ID: Record<SlotId, CosmeticSlot> = Object.fromEntries(COSMETIC_SLOTS.map((s) => [s.id, s])) as Record<SlotId, CosmeticSlot>;

/** What a car has before anything is changed. */
export const STOCK_BUILD: CarBuild = {
  body: "coupe",
  // Every car starts on its stock parts; the aftermarket ones open up as it levels.
  frontBumper: "stock",
  hood: "stock",
  mirrors: "stock",
  roof: "none",
  wing: "none",
  skirts: "none",
  rearBumper: "stock",
  exhaust: "single",
  tips: "titanium",
  flares: "none",
  wheels: "dish6",
  rimColour: "tier",
  tyres: "normal",
  rideHeight: "1",
  camber: "1",
  paint: "tier",
  finish: "gloss",
  livery: "phd",
  tint: "light",
  cage: "tier",
  cageStyle: "full",
  underglow: "off",
  smoke: "white",
};

// ---- Car levels, from the score of every Drift Run raced in that card.

/** Car XP needed to reach each level (index 0 is level 1). */
// A run scores roughly 4,000 to 12,000, so level 5 takes a handful of runs, level 10 about twenty and level 15 sixty or more.
export const CAR_LEVEL_XP = [
  0, 4_000, 10_000, 18_000, 30_000, 45_000, 65_000, 90_000, 120_000, 160_000, 210_000, 270_000, 340_000, 420_000, 520_000,
] as const;
export const MAX_CAR_LEVEL = CAR_LEVEL_XP.length;

export function carLevel(xp: number): number {
  let level = 1;
  for (let i = 0; i < CAR_LEVEL_XP.length; i++) if (xp >= CAR_LEVEL_XP[i]) level = i + 1;
  return level;
}

/** Progress through the current level: XP into it and the XP the level spans (null at the top level). */
export function levelProgress(xp: number): { level: number; into: number; span: number | null } {
  const level = carLevel(xp);
  if (level >= MAX_CAR_LEVEL) return { level, into: 0, span: null };
  const from = CAR_LEVEL_XP[level - 1];
  return { level, into: xp - from, span: CAR_LEVEL_XP[level] - from };
}

/** Car XP a run earns (its score). */
export const carXpFor = (score: number) => Math.max(0, Math.round(score));

export function isUnlocked(option: CosmeticOption, level: number, rareUnlocks: ReadonlySet<string> | readonly string[], slot: SlotId): boolean {
  if (option.rare) {
    const key = rareKey(slot, option.id);
    return Array.isArray(rareUnlocks) ? rareUnlocks.includes(key) : (rareUnlocks as ReadonlySet<string>).has(key);
  }
  return level >= option.level;
}

/** The id a rare unlock card would grant. */
export const rareKey = (slot: SlotId, option: string) => `${slot}:${option}`;

/** Options that open up at exactly this level (for the "level up" message). */
export function unlocksAtLevel(level: number): { slot: CosmeticSlot; option: CosmeticOption }[] {
  const out: { slot: CosmeticSlot; option: CosmeticOption }[] = [];
  for (const slot of COSMETIC_SLOTS) for (const option of slot.options) if (!option.rare && option.level === level) out.push({ slot, option });
  return out;
}

/** A stored build, checked: anything unknown (or no longer allowed) falls back to stock. */
/** Whether a stored value is a real choice for a slot: one of its options, a custom paint colour, or a card livery. */
export function isValidValue(slot: SlotId, v: unknown): v is string {
  if (typeof v !== "string") return false;
  if (slot === "paint" && isHexColour(v)) return true;
  if (slot === "livery" && isRandomKit(v)) return true;
  return SLOT_BY_ID[slot].options.some((x) => x.id === v);
}

/** A stored build, checked: anything unknown (or no longer allowed) falls back to stock. Custom colours and random kits are free. */
export function cleanBuild(raw: unknown, level: number, rareUnlocks: readonly string[]): CarBuild {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...STOCK_BUILD };
  for (const slot of COSMETIC_SLOTS) {
    const id = src[slot.id];
    if (typeof id !== "string") continue;
    if (slot.id === "paint" && isHexColour(id)) {
      out.paint = id.toLowerCase();
      continue;
    }
    if (slot.id === "livery" && isRandomKit(id)) {
      out.livery = id;
      continue;
    }
    const option = slot.options.find((x) => x.id === id);
    if (option && isUnlocked(option, level, rareUnlocks, slot.id)) out[slot.id] = option.id;
  }
  return out;
}

// ---- Resolving a build's colours against the card's tier colours.

export interface TierColours {
  body: string;
  glow: string;
  light?: string;
}

export const paintHex = (b: CarBuild, t: TierColours) => (b.paint === "tier" ? t.body : isHexColour(b.paint) ? b.paint : (COLOUR_HEX[b.paint] ?? t.body));
export const rimHex = (b: CarBuild, t: TierColours) => (b.rimColour === "tier" ? (t.light ?? "#cfd4db") : (COLOUR_HEX[b.rimColour] ?? "#cfd4db"));
export const cageHex = (b: CarBuild, t: TierColours) => (b.cage === "tier" ? t.glow : (COLOUR_HEX[b.cage] ?? t.glow));
export const underglowHex = (b: CarBuild, t: TierColours): string | null =>
  b.underglow === "off" ? null : b.underglow === "tier" ? t.glow : (COLOUR_HEX[b.underglow] ?? null);
export function smokeHex(b: CarBuild, t: TierColours): string {
  if (b.smoke === "tier") return t.glow;
  const opt = SLOT_BY_ID.smoke.options.find((x) => x.id === b.smoke);
  return opt?.swatch ?? COLOUR_HEX[b.smoke] ?? "#e5e7eb";
}
