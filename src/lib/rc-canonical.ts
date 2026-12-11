import { redis } from "@/lib/redis";
import { PART_CATEGORIES, PART_KEYS, type PartCategory, type PartKey, type PartValues } from "@/lib/rc-parts-data";
import { chassisPresets, brands as chassisBrands } from "@/lib/chassis-data";
import { canonicalChassis, canonicalPart, cleanSpaces, normKey, splitForCommunity } from "@/lib/canonical-match";

/**
 * Server side of the shared RC part and chassis lists. Anything a member types that the built-in lists don't have is kept in
 * Redis so every member can pick it later, and every name is matched against what already exists first, so the same thing
 * spelt differently ("Reve D RDX", "ReveD RDX") is saved once, in the spelling that was there first.
 *
 *   rcparts:community:<motor|esc|gyro|servo|controller>   set of "Brand:::Model"
 *   rcchassis:community                                    set of chassis names
 *
 * Plain functions (no "use server"): the actions in custom-parts.ts expose only what the browser needs.
 */

export const communityPartsKey = (categoryKey: PartKey) => `rcparts:community:${categoryKey}`;
export const COMMUNITY_CHASSIS_KEY = "rcchassis:community";

/** The built-in chassis names, "Brand Model", as the picker saves them. */
const presetChassisNames = chassisPresets.map((c) => `${c.brand} ${c.model}`);

/** The built-in categories with the community's brands and models added. Names that are the same are merged into one. */
export async function loadMergedPartCategories(): Promise<PartCategory[]> {
  const categories: PartCategory[] = PART_CATEGORIES.map((c) => ({
    key: c.key,
    label: c.label,
    catalog: Object.fromEntries(Object.entries(c.catalog).map(([brand, models]) => [brand, [...models]])),
  }));

  const picks = await Promise.all(
    categories.map(async (cat) => ({
      cat,
      members: (await redis.smembers(communityPartsKey(cat.key)).catch(() => [] as string[])) as unknown[],
    }))
  );

  for (const { cat, members } of picks) {
    for (const item of members) {
      if (typeof item !== "string" || !item.includes(":::")) continue;
      const [rawBrand, rawModel] = item.split(":::");
      const brand = cleanSpaces(rawBrand, 32);
      const model = cleanSpaces(rawModel, 40);
      if (!brand || !model) continue;

      // The same brand spelt differently goes under the one that is already there.
      const brandKey = Object.keys(cat.catalog).find((b) => normKey(b) === normKey(brand)) ?? brand;
      const models = (cat.catalog[brandKey] ??= []);
      if (!models.some((m) => normKey(m) === normKey(model))) models.push(model);
    }
    for (const brand of Object.keys(cat.catalog)) {
      cat.catalog[brand].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    }
  }
  return categories;
}

/** The parts with every brand and model in the spelling that already exists, when it is the same name. Nothing is saved. */
export async function canonicalizeParts(parts: Partial<PartValues>): Promise<Partial<PartValues>> {
  const categories = await loadMergedPartCategories();
  const out: Partial<PartValues> = { ...parts };
  for (const cat of categories) {
    const raw = parts[cat.key];
    if (typeof raw === "string" && raw.trim()) out[cat.key] = canonicalPart(cat.catalog, raw).value;
  }
  return out;
}

/** Add the brand and model of each part that is not in the lists yet (after matching, so a respelling is not added). */
export async function recordCommunityPartValues(parts?: Partial<PartValues>): Promise<void> {
  if (!parts) return;
  const categories = await loadMergedPartCategories();
  for (const key of PART_KEYS) {
    const raw = parts[key];
    if (typeof raw !== "string" || !raw.trim()) continue;
    const cat = categories.find((c) => c.key === key);
    if (!cat) continue;

    const canon = canonicalPart(cat.catalog, raw);
    if (canon.known) continue;
    const split = splitForCommunity(cat.catalog, canon.value);
    if (!split) continue;
    const brand = cleanSpaces(split.brand, 32);
    const model = cleanSpaces(split.model, 40);
    if (!brand || !model || brand === "__other__" || model === "__other__") continue;
    await redis.sadd(communityPartsKey(key), `${brand}:::${model}`);
  }
}

// ── Chassis ─────────────────────────────────────────────────────────────────

/** Chassis names members have added that the built-in list doesn't have. */
export async function loadCommunityChassis(): Promise<string[]> {
  const members = ((await redis.smembers(COMMUNITY_CHASSIS_KEY).catch(() => [])) ?? []) as unknown[];
  const out: string[] = [];
  for (const m of members) {
    const name = typeof m === "string" ? cleanSpaces(m, 100) : "";
    if (name && !out.some((o) => normKey(o) === normKey(name)) && !presetChassisNames.some((p) => normKey(p) === normKey(name))) out.push(name);
  }
  return out.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/** The chassis name in the spelling that already exists, when it is the same name. Nothing is saved. */
export async function canonicalizeChassis(raw: string): Promise<string> {
  const community = await loadCommunityChassis();
  return canonicalChassis([...presetChassisNames, ...community], chassisBrands, raw).value;
}

/** Same as `canonicalizeChassis`, and a chassis that is new is added to the shared list. Returns the name to save. */
export async function canonicalizeAndRecordChassis(raw: string): Promise<string> {
  const community = await loadCommunityChassis();
  const canon = canonicalChassis([...presetChassisNames, ...community], chassisBrands, raw);
  if (canon.value && !canon.known) await redis.sadd(COMMUNITY_CHASSIS_KEY, canon.value).catch(() => {});
  return canon.value;
}
