/**
 * Matching RC part and chassis names that are the same thing spelt differently ("Reve D RDX", "ReveD RDX", "reved rdx").
 * Pure (no server imports), so the pickers in the browser and the server that saves cars and spec sheets use the same rules and
 * the same name always comes out the same way.
 *
 * Two rules keep this safe:
 *  - A name only counts as "the same" when it matches once case, spaces, dashes and other punctuation are ignored. That is
 *    exact, so it is safe to apply automatically.
 *  - A name that is merely close (a typo) is only ever suggested, never applied, and only when its numbers are identical:
 *    "Fledge 10.5T" and "Fledge 13.5T" are different motors, however close they look.
 */

/** Collapse spaces and trim. */
export const cleanSpaces = (v: unknown, max = 200): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** A name with case, accents, spaces and punctuation removed, for comparing: "Reve D-RDX" and "reved rdx" are both "revedrdx". */
export function normKey(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

/** The number of single letter changes between two strings, or `max + 1` as soon as it is certain to be more than `max`. */
export function editDistance(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      rowMin = Math.min(rowMin, row[j]);
    }
    if (rowMin > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}

const digitsOf = (s: string) => (s.match(/\d+(?:\.\d+)?/g) ?? []).join("|").toLowerCase();

/** The candidate that is the same name as `input` once case, spaces and punctuation are ignored, or null. */
export function exactMatch(input: string, candidates: readonly string[]): string | null {
  const key = normKey(input);
  if (!key) return null;
  return candidates.find((c) => normKey(c) === key) ?? null;
}

/**
 * The candidate closest to `input` when it is probably a typo of it (a letter or two out, same numbers), or null. Never
 * returns an exact match. Short names must be one letter out, longer ones up to two.
 */
export function nearMatch(input: string, candidates: readonly string[]): string | null {
  const key = normKey(input);
  if (key.length < 4) return null;
  const allowed = key.length >= 9 ? 2 : 1;
  let best: { name: string; distance: number } | null = null;
  for (const name of candidates) {
    const other = normKey(name);
    if (!other || other === key || digitsOf(name) !== digitsOf(input)) continue;
    const distance = editDistance(key, other, allowed);
    if (distance <= allowed && (!best || distance < best.distance)) best = { name, distance };
  }
  return best ? best.name : null;
}

// ── Parts ("Brand Model") ───────────────────────────────────────────────────

/** Alternative spellings that always mean one brand. */
function aliasPart(value: string): string {
  return value.replace(/^accuvance\s+/i, "Acuvance ");
}

/** Every "Brand Model" in a catalog (brand -> models). */
export function partNames(catalog: Record<string, string[]>): string[] {
  return Object.entries(catalog).flatMap(([brand, models]) => models.map((m) => `${brand} ${m}`));
}

/** Which brand the start of `value` is, and the rest of it (the model). Tries one, two then three words. */
function splitBrand(catalog: Record<string, string[]>, value: string): { brand: string; rest: string } | null {
  const words = value.split(" ");
  for (let k = 1; k <= Math.min(3, words.length); k++) {
    const lead = words.slice(0, k).join(" ");
    const brand = Object.keys(catalog).find((b) => normKey(b) === normKey(lead));
    if (brand) return { brand, rest: words.slice(k).join(" ") };
  }
  return null;
}

/**
 * A typed part as it should be saved: the spelling of the brand and model that already exist when it is the same name, and
 * otherwise the name as typed with its spaces tidied. `known` is true when the brand and model both already exist.
 */
export function canonicalPart(catalog: Record<string, string[]>, raw: string): { value: string; known: boolean } {
  const value = aliasPart(cleanSpaces(raw, 80));
  if (!value) return { value: "", known: false };

  const whole = exactMatch(value, partNames(catalog));
  if (whole) return { value: whole, known: true };

  const split = splitBrand(catalog, value);
  if (split) {
    const model = split.rest ? (catalog[split.brand] ?? []).find((m) => normKey(m) === normKey(split.rest)) : undefined;
    if (model) return { value: `${split.brand} ${model}`, known: true };
    // A known brand with a new model: the brand takes its existing spelling, the model stays as typed.
    return { value: split.rest ? `${split.brand} ${split.rest}` : split.brand, known: false };
  }
  return { value, known: false };
}

/** A likely typo of an existing part (a letter or two out), as the full "Brand Model", or null. Only ever a suggestion. */
export function suggestPart(catalog: Record<string, string[]>, raw: string): string | null {
  const value = aliasPart(cleanSpaces(raw, 80));
  if (!value || canonicalPart(catalog, value).known) return null;

  const whole = nearMatch(value, partNames(catalog));
  if (whole) return whole;

  // A new model on a brand that is nearly an existing one: "Acuvanse Fledge" -> "Acuvance Fledge".
  const words = value.split(" ");
  if (words.length > 1) {
    const brand = nearMatch(words[0], Object.keys(catalog));
    if (brand) return `${brand} ${words.slice(1).join(" ")}`;
  }
  return null;
}

/** Whether a canonical part value belongs in the shared community list: it is a brand and model that are not in the catalog yet. */
export function splitForCommunity(catalog: Record<string, string[]>, canonical: string): { brand: string; model: string } | null {
  if (!canonical) return null;
  const split = splitBrand(catalog, canonical);
  if (split) return split.rest ? { brand: split.brand, model: split.rest } : null;
  const space = canonical.indexOf(" ");
  if (space > 1) return { brand: canonical.slice(0, space).trim(), model: canonical.slice(space + 1).trim() };
  return { brand: canonical, model: "Custom" };
}

// ── Chassis ("Brand Model", or any name) ────────────────────────────────────

/** A chassis name as it should be saved: the spelling that already exists when it is the same name, else tidied as typed. */
export function canonicalChassis(existing: readonly string[], brands: readonly string[], raw: string): { value: string; known: boolean } {
  const value = cleanSpaces(raw, 100);
  if (!value) return { value: "", known: false };

  const whole = exactMatch(value, existing);
  if (whole) return { value: whole, known: true };

  // A known brand with a new model: the brand takes its existing spelling.
  const words = value.split(" ");
  for (let k = 1; k <= Math.min(3, words.length - 1); k++) {
    const lead = words.slice(0, k).join(" ");
    const brand = brands.find((b) => normKey(b) === normKey(lead));
    if (brand) return { value: `${brand} ${words.slice(k).join(" ")}`, known: false };
  }
  return { value, known: false };
}

/** A likely typo of an existing chassis name, or null. Only ever a suggestion. */
export function suggestChassis(existing: readonly string[], raw: string): string | null {
  const value = cleanSpaces(raw, 100);
  if (!value || exactMatch(value, existing)) return null;
  return nearMatch(value, existing);
}
