"use server";

import { redis } from "@/lib/redis";
import { isSessionUser, NOT_SIGNED_IN } from "@/lib/session-user";
import { deleteImage } from "@/lib/blob";
import { carProfileSchema } from "@/lib/validators";
import { revalidatePath } from "next/cache";
import { saveSpecSheet } from "@/actions/spec-sheets";
import { emptyParts, type PartValues } from "@/lib/rc-parts-data";
import { canonicalizeAndRecordChassis, canonicalizeChassis, canonicalizeParts } from "@/lib/rc-canonical";
import type { CarProfile, ActionResult } from "@/types";

const MAX_CARS_PER_MEMBER = 20;

function parseImages(images: unknown): string[] {
  if (Array.isArray(images)) return images;
  if (typeof images === "string") {
    try {
      const parsed = JSON.parse(images);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // Single URL string
      return [images];
    }
  }
  return [];
}

function parseParts(raw: unknown): PartValues | undefined {
  if (!raw) return undefined;
  if (typeof raw === "object") return raw as PartValues;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return { ...emptyParts(), ...parsed };
    } catch {}
  }
  return undefined;
}

/**
 * The chassis and parts with each name in the spelling that already exists when it is the same name ("ReveD RDX" for
 * "Reve D RDX"), so a respelling is never saved as a second option. If the lists can't be read the data is used as typed.
 */
async function withCanonicalNames<T extends { chassis?: string; parts?: Partial<PartValues> }>(data: T): Promise<T> {
  try {
    const next = { ...data };
    if (typeof next.chassis === "string" && next.chassis.trim()) next.chassis = await canonicalizeChassis(next.chassis);
    if (next.parts) next.parts = await canonicalizeParts(next.parts);
    return next;
  } catch (error) {
    console.error("[cars] could not match names to the shared lists:", error);
    return data;
  }
}

export async function createCar(
  userId: string,
  input: { name: string; chassis?: string; images: string[]; parts?: Partial<PartValues>; specSheetName?: string }
): Promise<ActionResult<CarProfile>> {
  try {
    if (!(await isSessionUser(userId))) return { success: false, error: NOT_SIGNED_IN };
    const data = await withCanonicalNames(input);
    const parsed = carProfileSchema.safeParse(data);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return {
        success: false,
        error: firstIssue?.message ?? "Invalid car data",
        field: firstIssue?.path[0]?.toString(),
      };
    }

    // Enforce 20 car limit
    const currentCount = await redis.scard(`member:${userId}:cars`);
    if (currentCount >= MAX_CARS_PER_MEMBER) {
      return {
        success: false,
        error: `Maximum of ${MAX_CARS_PER_MEMBER} cars allowed per member`,
      };
    }

    const carId = crypto.randomUUID();
    const car: CarProfile = {
      carId,
      userId,
      name: parsed.data.name,
      chassis: parsed.data.chassis || undefined,
      images: parsed.data.images,
      createdAt: Date.now(),
      parts: data.parts ? { ...emptyParts(), ...data.parts } : undefined,
    };

    await redis.hset(`car:${carId}`, {
      carId: car.carId,
      userId: car.userId,
      name: car.name,
      ...(car.chassis ? { chassis: car.chassis } : {}),
      images: JSON.stringify(car.images),
      ...(car.parts ? { parts: JSON.stringify(car.parts) } : {}),
      createdAt: car.createdAt,
    });

    await redis.sadd(`member:${userId}:cars`, carId);

    // A chassis nobody has used yet is kept for everyone's future choices.
    if (car.chassis) await canonicalizeAndRecordChassis(car.chassis).catch(() => {});

    // Automatically save this car setup as a selectable spec sheet
    await saveSpecSheet(
      {
        name: data.specSheetName?.trim() || car.name,
        carId: car.carId,
        carName: car.name,
        chassis: car.chassis || car.name,
        photoUrl: car.images[0] || "",
        parts: data.parts,
        recordChassis: false,
      },
      userId
    ).catch(() => {});

    revalidatePath("/cars");
    revalidatePath("/cards/new");
    return { success: true, data: car };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create car",
    };
  }
}

export async function updateCar(
  carId: string,
  userId: string,
  input: { name: string; chassis?: string; images: string[]; parts?: Partial<PartValues>; specSheetName?: string }
): Promise<ActionResult<CarProfile>> {
  try {
    if (!(await isSessionUser(userId))) return { success: false, error: NOT_SIGNED_IN };
    const data = await withCanonicalNames(input);
    // Verify ownership
    const isMember = await redis.sismember(`member:${userId}:cars`, carId);
    if (!isMember) {
      return { success: false, error: "Car not found or access denied" };
    }

    const parsed = carProfileSchema.safeParse(data);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return {
        success: false,
        error: firstIssue?.message ?? "Invalid car data",
        field: firstIssue?.path[0]?.toString(),
      };
    }

    // Preserve original createdAt
    const existing = await redis.hget(`car:${carId}`, "createdAt");

    const updatedCar: CarProfile = {
      carId,
      userId,
      name: parsed.data.name,
      chassis: parsed.data.chassis || undefined,
      images: parsed.data.images,
      createdAt: existing ? Number(existing) : Date.now(),
      parts: data.parts ? { ...emptyParts(), ...data.parts } : undefined,
    };

    await redis.hset(`car:${carId}`, {
      carId: updatedCar.carId,
      userId: updatedCar.userId,
      name: updatedCar.name,
      ...(updatedCar.chassis ? { chassis: updatedCar.chassis } : { chassis: "" }),
      images: JSON.stringify(updatedCar.images),
      ...(updatedCar.parts ? { parts: JSON.stringify(updatedCar.parts) } : {}),
      createdAt: updatedCar.createdAt,
    });

    if (updatedCar.chassis) await canonicalizeAndRecordChassis(updatedCar.chassis).catch(() => {});

    if (data.parts || data.specSheetName) {
      await saveSpecSheet(
        {
          name: data.specSheetName?.trim() || updatedCar.name,
          carId: updatedCar.carId,
          carName: updatedCar.name,
          chassis: updatedCar.chassis || updatedCar.name,
          photoUrl: updatedCar.images[0] || "",
          parts: data.parts,
          recordChassis: false,
        },
        userId
      ).catch(() => {});
    }

    revalidatePath("/cars");
    revalidatePath("/cards/new");
    return { success: true, data: updatedCar };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update car",
    };
  }
}

export async function deleteCar(
  carId: string,
  userId: string
): Promise<ActionResult<null>> {
  try {
    if (!(await isSessionUser(userId))) return { success: false, error: NOT_SIGNED_IN };
    // Verify ownership
    const isMember = await redis.sismember(`member:${userId}:cars`, carId);
    if (!isMember) {
      return { success: false, error: "Car not found or access denied" };
    }

    // Get all calibration IDs for this car
    const calibrationIds = await redis.smembers(
      `car:${carId}:calibrations`
    );

    // Delete each calibration hash
    for (const calibrationId of calibrationIds) {
      await redis.del(`calibration:${calibrationId}`);
    }

    // Delete the calibrations set
    if (calibrationIds.length > 0) {
      await redis.del(`car:${carId}:calibrations`);
    }

    // Get car images and delete from Vercel Blob
    const carData = await redis.hgetall(`car:${carId}`);
    if (carData && carData.images) {
      const images: string[] = parseImages(carData.images);
      for (const imageUrl of images) {
        try {
          await deleteImage(imageUrl);
        } catch {
          // Continue even if image deletion fails
        }
      }
    }

    // Delete car hash
    await redis.del(`car:${carId}`);

    // Remove from member's car set
    await redis.srem(`member:${userId}:cars`, carId);

    revalidatePath("/cars");
    return { success: true, data: null };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to delete car",
    };
  }
}

export async function getMemberCars(
  userId: string
): Promise<ActionResult<CarProfile[]>> {
  try {
    if (!(await isSessionUser(userId))) return { success: false, error: NOT_SIGNED_IN };
    const carIds = await redis.smembers(`member:${userId}:cars`);

    if (carIds.length === 0) {
      return { success: true, data: [] };
    }

    const carPromises = carIds.map(async (carId) => {
      const carData = await redis.hgetall(`car:${carId}`);
      if (carData && Object.keys(carData).length > 0) {
        return {
          carId: carData.carId as string,
          userId: carData.userId as string,
          name: carData.name as string,
          chassis: (carData.chassis as string) || undefined,
          images: parseImages(carData.images),
          createdAt: Number(carData.createdAt),
          parts: parseParts(carData.parts),
        };
      }
      return null;
    });

    const results = await Promise.all(carPromises);
    const cars = (results.filter((c) => c !== null) as CarProfile[]);

    // Sort by newest first
    cars.sort((a, b) => b.createdAt - a.createdAt);

    return { success: true, data: cars };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load cars",
    };
  }
}

export async function getCar(
  carId: string,
  userId: string
): Promise<ActionResult<CarProfile>> {
  try {
    if (!(await isSessionUser(userId))) return { success: false, error: NOT_SIGNED_IN };
    // Verify ownership
    const isMember = await redis.sismember(`member:${userId}:cars`, carId);
    if (!isMember) {
      return { success: false, error: "Car not found or access denied" };
    }

    const carData = await redis.hgetall(`car:${carId}`);
    if (!carData || Object.keys(carData).length === 0) {
      return { success: false, error: "Car not found" };
    }

    const car: CarProfile = {
      carId: carData.carId as string,
      userId: carData.userId as string,
      name: carData.name as string,
      chassis: (carData.chassis as string) || undefined,
      images: parseImages(carData.images),
      createdAt: Number(carData.createdAt),
      parts: parseParts(carData.parts),
    };

    return { success: true, data: car };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load car",
    };
  }
}

export async function updateCarParts(
  carId: string,
  userId: string,
  parts: Partial<PartValues>,
  chassis?: string
): Promise<ActionResult<CarProfile>> {
  try {
    if (!(await isSessionUser(userId))) return { success: false, error: NOT_SIGNED_IN };
    const isMember = await redis.sismember(`member:${userId}:cars`, carId);
    if (!isMember) {
      return { success: false, error: "Car not found or access denied" };
    }

    const carData = await redis.hgetall(`car:${carId}`);
    if (!carData || Object.keys(carData).length === 0) {
      return { success: false, error: "Car not found" };
    }

    // Names are matched to the spelling that already exists. Saving new ones to the shared lists is left to the caller.
    parts = await canonicalizeParts(parts).catch(() => parts);
    if (chassis && chassis.trim()) chassis = await canonicalizeChassis(chassis).catch(() => chassis);

    const existingParts = parseParts(carData.parts) || emptyParts();
    const mergedParts: PartValues = {
      motor: parts.motor?.trim() || existingParts.motor || "",
      esc: parts.esc?.trim() || existingParts.esc || "",
      gyro: parts.gyro?.trim() || existingParts.gyro || "",
      servo: parts.servo?.trim() || existingParts.servo || "",
      controller: parts.controller?.trim() || existingParts.controller || "",
    };

    const updates: Record<string, string> = {
      parts: JSON.stringify(mergedParts),
    };
    if (chassis && chassis.trim()) {
      updates.chassis = chassis.trim();
    }

    await redis.hset(`car:${carId}`, updates);

    revalidatePath("/cars");
    revalidatePath("/cards/new");

    const updatedCar: CarProfile = {
      carId,
      userId,
      name: carData.name as string,
      chassis: chassis?.trim() || (carData.chassis as string) || undefined,
      images: parseImages(carData.images),
      createdAt: Number(carData.createdAt),
      parts: mergedParts,
    };

    return { success: true, data: updatedCar };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update car parts",
    };
  }
}

export async function getCarCalibrationCount(
  carId: string
): Promise<number> {
  try {
    return await redis.scard(`car:${carId}:calibrations`);
  } catch {
    return 0;
  }
}
