import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
});
const { registrationSources, specSource, garageSource, sourceDraft } = load(
  "../src/lib/card-source.ts",
);

test("Registration picker requires explicit game consent and keeps all original views", () => {
  const car = {
    make: "Nissan",
    model: "S15",
    chassis: "RDX",
    motor: "10.5T",
    esc: "",
    gyro: "G",
    servo: "S",
    photos: ["front", "side"],
    chassisPhotos: ["under"],
  };
  const entry = {
    cars: [car],
    nickname: "Nick",
    driverName: "Driver",
    club: { name: "Team" },
    email: "private",
  };
  const sources = registrationSources([
    entry,
    { ...entry, consentGameData: false },
    { ...entry, consentGameData: true },
  ]);
  assert.deepEqual(sources, [
    {
      name: "Nissan S15",
      driver: "Nick",
      team: "Team",
      ability: "RDX",
      effect: "10.5T · G · S",
      photos: ["front", "side", "under"],
    },
  ]);
  const draft = sourceDraft(sources[0], "side");
  assert.equal(draft.imageUrl, "side");
  assert.equal(draft.id, undefined);
  assert.equal(draft.photos, undefined);
  assert.equal(draft.driver, "Nick");
});

test("A member setup becomes a bounded draft without changing the original sheet", () => {
  const sheet = {
    photoUrl: "photo",
    label: "a".repeat(99),
    chassis: "RDX",
    parts: "x".repeat(201),
    driver: "Lee",
    owner: "Owner",
    team: "Red",
  };
  const source = specSource(sheet);
  const draft = sourceDraft(source, source.photos[0]);
  assert.equal(draft.name.length, 40);
  assert.equal(draft.effect.length, 160);
  assert.equal(draft.driver, "Lee");
  assert.equal(draft.imageUrl, "photo");
  assert.equal(sheet.label.length, 99);
});

test("Garage picker keeps multiple photos and leaves out account identifiers", () => {
  const row = garageSource(
    { carId: "a", userId: "b", images: ["one", "two"], name: "AE86" },
    "Alex",
  );
  assert.deepEqual(row, {
    name: "AE86",
    ability: "",
    driver: "Alex",
    team: "",
    photos: ["one", "two"],
    effect: "",
  });
});
