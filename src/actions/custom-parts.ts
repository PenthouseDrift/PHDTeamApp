"use server";

import { redis } from "@/lib/redis";
import { PART_CATEGORIES, PART_KEYS, type PartCategory, type PartKey, type PartValues } from "@/lib/rc-parts-data";
import { cleanSpaces, normKey } from "@/lib/canonical-match";
import {
  communityPartsKey,
  loadCommunityChassis,
  loadMergedPartCategories,
  recordCommunityPartValues,
} from "@/lib/rc-canonical";
import type { ActionResult } from "@/types";

/**
 * Record a single custom brand and model into the shared community pool for that category.
 * A brand or model that is the same as an existing one (ignoring case, spaces and dashes) is not added again.
 */
export async function recordCommunityPart(
  categoryKey: PartKey,
  brandArg: string,
  modelArg: string
): Promise<ActionResult<void>> {
  try {
    if (!PART_KEYS.includes(categoryKey)) {
      return { success: false, error: "Invalid part category" };
    }

    const brand = cleanSpaces(brandArg, 32);
    const model = cleanSpaces(modelArg, 40);

    if (!brand || !model) {
      return { success: false, error: "Brand and model are required" };
    }

    // Ignore placeholder values
    if (brand.toLowerCase() === "__other__" || model.toLowerCase() === "__other__") {
      return { success: false, error: "Invalid brand or model" };
    }

    const categories = await loadMergedPartCategories();
    const cat = categories.find((c) => c.key === categoryKey);
    const existingBrand = cat && Object.keys(cat.catalog).find((b) => normKey(b) === normKey(brand));
    const existingModel = existingBrand && cat.catalog[existingBrand].find((m) => normKey(m) === normKey(model));
    if (!existingModel) {
      await redis.sadd(communityPartsKey(categoryKey), `${existingBrand ?? brand}:::${model}`);
    }
    return { success: true, data: undefined };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to record community part",
    };
  }
}

/**
 * Records any custom brands/models in the given parts to the shared community Redis sets so other members can select
 * them in future. Names that match an existing one (however they are spelt) are not added again.
 */
export async function recordCommunityParts(parts?: Partial<PartValues>): Promise<void> {
  try {
    await recordCommunityPartValues(parts);
  } catch (error) {
    console.error("[custom-parts] recordCommunityParts error:", error);
  }
}

/**
 * Returns PART_CATEGORIES merged with any community-contributed brands and models from Redis,
 * with brands and models sorted alphabetically.
 */
export async function getMergedPartCategories(): Promise<PartCategory[]> {
  try {
    return await loadMergedPartCategories();
  } catch (error) {
    console.error("[custom-parts] getMergedPartCategories failed, falling back to static catalog:", error);
    return PART_CATEGORIES;
  }
}

/** Chassis names members have added that the built-in chassis list doesn't have. */
export async function getCommunityChassis(): Promise<string[]> {
  try {
    return await loadCommunityChassis();
  } catch (error) {
    console.error("[custom-parts] getCommunityChassis failed:", error);
    return [];
  }
}
