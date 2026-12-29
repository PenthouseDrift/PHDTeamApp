import type { RegistrationCardSource } from "@/actions/admin/driftclash-registrations";
import type { MemberRawPhoto } from "@/actions/admin/driftclash-packs";
import type { CarProfile } from "@/types";
import { composeParts } from "./rc-parts-data";
import { emptyFullArtCard, type FullArtCardData } from "./full-art-card";

export type SourceKind = "specs" | "registrations" | "garage";
export type CarSource = Pick<
  FullArtCardData,
  "name" | "ability" | "effect" | "driver" | "team"
> & {
  photos: string[];
};

export function registrationSources(
  rows: RegistrationCardSource[],
): CarSource[] {
  return rows
    .filter((r) => r.consentGameData === true)
    .flatMap((r) =>
      r.cars.map((car) => ({
        name: [car.make, car.model].filter(Boolean).join(" ") || car.nickname,
        ability: car.chassis,
        effect:
          [car.motor, car.esc, car.gyro, car.servo]
            .filter(Boolean)
            .join(" · ") || car.notes,
        driver: r.nickname || r.driverName,
        team: r.club?.name ?? "",
        photos: [...car.photos, ...car.chassisPhotos],
      })),
    );
}

export function specSource(sheet: MemberRawPhoto): CarSource {
  return {
    name: sheet.label || sheet.chassis,
    ability: sheet.chassis,
    effect: sheet.parts,
    driver: sheet.driver || sheet.owner,
    team: sheet.team,
    photos: [sheet.photoUrl],
  };
}

export function garageSource(car: CarProfile, driver: string): CarSource {
  return {
    name: car.name,
    ability: car.chassis ?? "",
    effect: car.parts ? composeParts(car.parts) : "",
    driver,
    team: "",
    photos: car.images,
  };
}

export function sourceDraft(source: CarSource, url: string): FullArtCardData {
  return {
    ...emptyFullArtCard(),
    name: source.name.trim().slice(0, 40),
    driver: source.driver.trim().slice(0, 30),
    team: source.team.trim().slice(0, 30),
    ability: source.ability.trim().slice(0, 48),
    effect: source.effect.trim().slice(0, 160),
    imageUrl: url,
  };
}
