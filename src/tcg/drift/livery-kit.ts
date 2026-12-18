/**
 * Livery kits: a whole sticker kit described as data, drawn onto the Drift Run car by car-model.ts. A kit is the body colour, a
 * second colour and accents, the shape of the main graphic, the hood and roof colours, the race number, and the sponsor or
 * team words on the shell.
 *
 * There are named kits (ASBO RC and a set of team kits) and random kits, made from a number: the same number always makes the
 * same kit, so a random kit can be saved as just "rand:<number>". All of them are free.
 */

export const KIT_PATTERNS = ["solid", "split", "stripes", "swoosh", "blocks", "fade", "camo", "checker", "graphic"] as const;
export type KitPattern = (typeof KIT_PATTERNS)[number];
export const KIT_FINISHES = ["gloss", "matte", "metallic", "pearl", "chrome"] as const;

export interface LiveryKit {
  /** The shell's main colour. */
  base: string;
  /** The second biggest colour area, if there is one. */
  secondary: string | null;
  /** Up to three smaller accent colours (stripes, outlines, stickers). */
  accents: string[];
  /** The shape of the main graphic on the sides. */
  pattern: KitPattern;
  /** Hood and roof colours, when they differ from the body. */
  hood: string | null;
  roof: string | null;
  /** The race number on the shell, if it has one. */
  number: string | null;
  /** Sponsor, team or brand words on the shell (short, at most four). */
  texts: string[];
  /** The colour the words are printed in. */
  textColour: string;
  /** A windscreen or rear-window banner, if there is one. */
  banner: string | null;
  finish: (typeof KIT_FINISHES)[number] | null;
  /** A named kit, or one made at random. */
  source: "preset" | "random";
}

const HEX = /^#[0-9a-f]{6}$/i;

/** A colour from anywhere (the AI, storage) as a "#rrggbb" string, or null. */
function hex(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let s = v.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return HEX.test(s) ? s : null;
}

/** Plain printable words only (they go onto stickers), cut to `max` characters. */
function word(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v
    .replace(/[^\p{L}\p{N} &+.\-'!#]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
  return s.length > 0 ? s : null;
}

/** Check a kit. Anything unusable gives null. */
export function cleanKit(raw: unknown, source?: LiveryKit["source"]): LiveryKit | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const base = hex(r.base);
  if (!base) return null;
  const accents = (Array.isArray(r.accents) ? r.accents : []).map(hex).filter((x): x is string => !!x).slice(0, 3);
  const pattern = KIT_PATTERNS.includes(r.pattern as KitPattern) ? (r.pattern as KitPattern) : "swoosh";
  const finish = KIT_FINISHES.includes(r.finish as LiveryKit["finish"] & string) ? (r.finish as LiveryKit["finish"]) : null;
  const texts = (Array.isArray(r.texts) ? r.texts : [])
    .map((t) => word(t, 14))
    .filter((x): x is string => !!x)
    .slice(0, 4);
  const num = typeof r.number === "number" ? String(r.number) : r.number;
  const number = typeof num === "string" && /^\d{1,3}$/.test(num.trim()) ? num.trim() : null;
  return {
    base,
    secondary: hex(r.secondary),
    accents,
    pattern,
    hood: hex(r.hood),
    roof: hex(r.roof),
    number,
    texts,
    textColour: hex(r.textColour) ?? "#ffffff",
    banner: word(r.banner, 22),
    finish,
    source: source ?? (r.source === "random" ? "random" : "preset"),
  };
}

// ---- Named kits.

const kit = (k: Omit<LiveryKit, "source">): LiveryKit => ({ ...k, source: "preset" });

export const PRESET_KITS: Record<string, { name: string; kit: LiveryKit }> = {
  asbo: {
    name: "ASBO RC",
    kit: kit({
      base: "#0f766e",
      secondary: "#111111",
      accents: ["#5eead4", "#ffffff"],
      pattern: "blocks",
      hood: "#111111",
      roof: null,
      number: null,
      texts: ["ASBO RC", "CONSIGNMENT", "PHD"],
      textColour: "#ffffff",
      banner: "ASBO RC",
      finish: "gloss",
    }),
  },
  midnight: {
    name: "Midnight Club",
    kit: kit({ base: "#0b1020", secondary: "#2563eb", accents: ["#93c5fd", "#ffffff"], pattern: "swoosh", hood: null, roof: null, number: "13", texts: ["MIDNIGHT", "WANGAN", "LATE RUN"], textColour: "#93c5fd", banner: "MIDNIGHT", finish: "metallic" }),
  },
  sakura: {
    name: "Sakura",
    kit: kit({ base: "#f8fafc", secondary: "#ec4899", accents: ["#111111", "#f9a8d4"], pattern: "graphic", hood: null, roof: "#ec4899", number: null, texts: ["SAKURA", "DRIFT"], textColour: "#ec4899", banner: "SAKURA", finish: "gloss" }),
  },
  venom: {
    name: "Venom",
    kit: kit({ base: "#111111", secondary: "#84cc16", accents: ["#ffffff", "#365314"], pattern: "graphic", hood: null, roof: null, number: "66", texts: ["VENOM", "ENERGY", "FUEL"], textColour: "#84cc16", banner: "VENOM", finish: "matte" }),
  },
  heritage: {
    name: "Heritage",
    kit: kit({ base: "#7dd3fc", secondary: "#f97316", accents: ["#ffffff", "#0c4a6e"], pattern: "stripes", hood: null, roof: null, number: "9", texts: ["HERITAGE", "CLASSIC"], textColour: "#0c4a6e", banner: null, finish: "gloss" }),
  },
  touge: {
    name: "Touge",
    kit: kit({ base: "#ffffff", secondary: "#dc2626", accents: ["#111111"], pattern: "split", hood: "#111111", roof: null, number: "86", texts: ["TOUGE", "DOWNHILL"], textColour: "#dc2626", banner: "TOUGE", finish: "gloss" }),
  },
  recon: {
    name: "Recon camo",
    kit: kit({ base: "#4d5b3a", secondary: "#2f3a25", accents: ["#8a8f5f", "#1c1f16"], pattern: "camo", hood: null, roof: null, number: null, texts: ["RECON"], textColour: "#e5e7eb", banner: null, finish: "matte" }),
  },
  sunset: {
    name: "Sunset",
    kit: kit({ base: "#7c3aed", secondary: "#f97316", accents: ["#facc15", "#ffffff"], pattern: "fade", hood: null, roof: null, number: null, texts: ["SUNSET", "RUN"], textColour: "#ffffff", banner: "SUNSET RUN", finish: "pearl" }),
  },
  finish: {
    name: "Finish line",
    kit: kit({ base: "#e5e7eb", secondary: "#111111", accents: ["#ef4444"], pattern: "checker", hood: null, roof: "#111111", number: "1", texts: ["FINISH", "LINE"], textColour: "#111111", banner: null, finish: "gloss" }),
  },
};

// ---- Random kits.

const RANDOM_COLOURS = ["#111111", "#f4f5f7", "#d61f2c", "#1f5bd6", "#f2c318", "#18a957", "#f2711c", "#7b3fe4", "#ef4da0", "#14b8a6", "#b8bec8", "#3c4048", "#9be22d", "#22d3ee", "#e2b245"];
const RANDOM_WORDS = ["PHD", "DRIFT", "SLIDE", "TOUGE", "APEX", "SMOKE", "GRIP", "BOOST", "REVS", "KANJO", "ZENKI", "KOUKI", "SIDEWAYS", "LOCK", "CLUTCH", "ANGLE"];

/** A random-looking kit from a number. The same number always gives the same kit. */
export function randomKit(n: number): LiveryKit {
  let a = (n * 2654435761) >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T,>(list: readonly T[]) => list[Math.floor(rnd() * list.length)];
  const base = pick(RANDOM_COLOURS);
  const others = RANDOM_COLOURS.filter((c) => c !== base);
  const secondary = pick(others);
  const accents = [pick(others.filter((c) => c !== secondary)), pick(others)];
  const patterns = KIT_PATTERNS.filter((p) => p !== "solid");
  const words = [...RANDOM_WORDS].sort(() => rnd() - 0.5).slice(0, 1 + Math.floor(rnd() * 3));
  return {
    base,
    secondary,
    accents,
    pattern: pick(patterns),
    hood: rnd() < 0.3 ? pick(["#111111", secondary]) : null,
    roof: rnd() < 0.3 ? secondary : null,
    number: rnd() < 0.6 ? String(1 + Math.floor(rnd() * 99)) : null,
    texts: words,
    textColour: rnd() < 0.5 ? accents[0] : secondary,
    banner: rnd() < 0.5 ? words[0] : null,
    finish: pick(["gloss", "gloss", "metallic", "matte"] as const),
    source: "random",
  };
}

/** A random kit is stored as "rand:<number>". */
export const RANDOM_KIT_PREFIX = "rand:";
export const isRandomKit = (v: string) => /^rand:\d{1,10}$/.test(v);

/** The kit for a livery choice, if it is a kit (named or random). */
export function kitFor(livery: string): LiveryKit | null {
  if (PRESET_KITS[livery]) return PRESET_KITS[livery].kit;
  if (isRandomKit(livery)) return randomKit(Number(livery.slice(RANDOM_KIT_PREFIX.length)));
  return null;
}
