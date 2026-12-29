"use server";

import { auth } from "@/lib/auth";
import { isBlobUrl } from "@/lib/card-art-generate";
import {
  garageSource,
  registrationSources,
  specSource,
  type CarSource,
  type SourceKind,
} from "@/lib/card-source";
import type { ActionResult } from "@/types";
import { getMemberCars } from "@/actions/cars";
import { listMemberRawPhotosAction } from "./driftclash-packs";
import { listRegistrationCardSourcesAction } from "./driftclash-registrations";

export async function listCardSources(
  kind: SourceKind,
): Promise<ActionResult<{ cars: CarSource[]; truncated: boolean }>> {
  const session = await auth();
  if (session?.user?.role !== "admin" || !session.user.id)
    return { success: false, error: "Only admins can use the card maker." };
  let rows: CarSource[];
  let truncated = false;
  switch (kind) {
    case "garage": {
      const res = await getMemberCars(session.user.id);
      if (!res.success) return res;
      rows = res.data.map((car) => garageSource(car, session.user.name ?? ""));
      break;
    }
    case "registrations": {
      const res = await listRegistrationCardSourcesAction();
      if (!res.success) return res;
      rows = registrationSources(res.data);
      break;
    }
    case "specs": {
      const res = await listMemberRawPhotosAction();
      if (!res.success) return res;
      rows = res.data.photos.map(specSource);
      truncated = res.data.truncated;
      break;
    }
    default:
      return { success: false, error: "Choose a photo source." };
  }
  const cars = rows
    .map((c) => ({ ...c, photos: [...new Set(c.photos.filter(isBlobUrl))] }))
    .filter((c) => c.photos.length);
  return { success: true, data: { cars, truncated } };
}
