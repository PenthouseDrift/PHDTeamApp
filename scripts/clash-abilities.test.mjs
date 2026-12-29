import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const load = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } });
const { ABILITIES, carAbility, abilityScore, driveSettings } = load("../src/tcg/car-abilities.ts");
const { evaluateCornerMatchup } = load("../src/tcg/progression.ts");
const { saleSelection } = load("../src/tcg/sale-selection.ts");
const { CREW_CARD_SET, UK_TRACK_CARD_SET, DEBUFF_CARD_SET, crewDefinitionToCardData } =
  load("../src/lib/crew-cards.ts");
const { shuffleFinales } = load("../src/tcg/clash-flow.ts");
const { mulberry32, DEFAULT_SIM, winRate } = load("../src/tcg/battle-sim.ts");
const random = mulberry32(1818);
const copies = Array.from({ length: 500 }, () => ({
  id: String(random()),
  setCardId: "nissan-180sx",
  name: "180SX",
  tier: "gold",
  stats: { drift: 18, grip: 16, accel: 15, steer: 17 },
}));
test("Rolls follow the copy after a transfer, independent of name, condition and art", () => {
  assert.equal(new Set(copies.map((c) => carAbility(c).id)).size, 8);
  for (const c of copies)
    assert.equal(carAbility(c), carAbility({ ...c, userId: "buyer", imageUrl: "new", battlesRemaining: 1 }));
  for (const cardType of ["crew", "maintenance", "debuff", "track"])
    assert.equal(carAbility({ ...copies[0], cardType }), null);
  assert.equal(carAbility({ ...copies[0], crewCardId: "crew" }), null);
});
test("Every ability activates and chemistry applies only with matching crew", () => {
  const expected = [5, 5, 5, 5, 5, 4, 4, 2];
  ABILITIES.forEach((a, i) => {
    const car = copies.find((c) => carAbility(c) === a);
    const result = abilityScore(car, i % 3, true, i === 4 ? -1 : 1, 0.5, a.crew);
    assert.equal(result.abilityPts, expected[i]);
    assert.equal(result.chemistryPts, 2);
    const off = abilityScore(car, (i + 1) % 3, false, 0, 0, "");
    assert.equal(off.abilityPts, i === 7 ? 2 : 0);
    assert.equal(off.chemistryPts, 0);
  });
});
test("End-to-end corner totals, symmetry and wear", () => {
  const car = copies.find((c) => carAbility(c).id === "launch");
  const def = CREW_CARD_SET.find((c) => c.category === carAbility(car).crew);
  const crew = { ...crewDefinitionToCardData(def), id: "crew" };
  const args = {
    cornerIdx: 0,
    playerCard: car,
    rivalCard: car,
    playerCrewCard: crew,
    rivalCrewCard: crew,
    playerDebuffCard: DEBUFF_CARD_SET[0],
    rivalDebuffCard: DEBUFF_CARD_SET[0],
    trackCard: UK_TRACK_CARD_SET[0],
  };
  const base = evaluateCornerMatchup(args);
  assert.equal(base.playerScore, base.rivalScore);
  assert.equal(base.playerScoreParts.abilityPts, 5);
  assert.equal(base.playerScoreParts.chemistryPts, 2);
  for (const [style, wear] of Object.entries({ balanced: 1, conservative: 1, aggressive: 2, maximum: 3 })) {
    const result = evaluateCornerMatchup({ ...args, playerStyle: style });
    const p = result.playerScoreParts;
    assert.equal(
      result.playerScore,
      p.statScore +
        p.crewPts +
        p.chemistryPts +
        p.abilityPts +
        p.stylePts +
        p.trackPts +
        p.debuffPts +
        p.tierBonus +
        p.floorAdjust,
    );
    assert.equal(driveSettings(style).wear, wear);
    if (style === "maximum") assert.equal(result.playerScore - base.playerScore, 6);
  }
});
test("Automatic spare selection keeps each variant and protects pins and career cards", () => {
  const pins = new Set([copies[0].id]);
  const owned = copies.map((c, i) => (i === 1 ? { ...c, career: { starts: 10 } } : c));
  const { spares } = saleSelection(owned, owned, pins);
  assert.ok(spares.size > 400);
  assert.equal(spares.has(owned[0].id), false);
  assert.equal(spares.has(owned[1].id), false);
  assert.equal(new Set(owned.filter((c) => !spares.has(c.id)).map((c) => carAbility(c).id)).size, 8);
});
test("One finale per type, reproducible AI results", () => {
  for (let i = 0; i < 100; i++) assert.equal(new Set(shuffleFinales(random)).size, 3);
  assert.equal(winRate(DEFAULT_SIM, 100, 10), winRate(DEFAULT_SIM, 100, 10));
});
test("Finish unlocks require a matching second copy or career milestone", () => {
  const { canFinish } = load("../src/tcg/card-finish.ts");
  const car = { ...copies[0], userId: "driver" };
  assert.equal(canFinish(car, "foil", car), false);
  assert.equal(canFinish(car, "foil", { ...copies[1], userId: "other" }), false);
  assert.equal(canFinish(car, "foil", { ...copies[1], userId: "driver" }), true);
  assert.equal(canFinish({ ...car, career: { starts: 5 } }, "foil"), true);
  assert.equal(canFinish({ ...car, career: { starts: 14 } }, "fire"), false);
  assert.equal(canFinish({ ...car, career: { starts: 15 } }, "fire"), true);
});
test("Season points promote at boundaries, with a zero floor", () => {
  const { divisionFor, seasonResult } = load("../src/tcg/clash-season.ts");
  assert.equal(divisionFor(seasonResult(20, true, 2)).title, "Club");
  assert.equal(divisionFor(seasonResult(287, true, 3)).title, "Champion");
  assert.equal(seasonResult(2, false, 1), 0);
});
test("Collection, driving-style warning and Play use real components", async () => {
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const jsx = createJiti(import.meta.url, {
    jsx: true,
    alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  });
  const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));
  const { AbilityTag } = jsx("../src/components/cards/AbilityTag.tsx");
  const { AbilityBadge, AbilityFilter } = jsx("../src/tcg/components/AbilityBadge.tsx");
  const { PlayHub } = jsx("../src/tcg/components/PlayHub.tsx");
  const { DrivingStylePicker } = jsx("../src/tcg/components/DrivingStylePicker.tsx");
  globalThis.React = React;
  try {
    assert.ok(render(AbilityBadge, { card: copies[0] }).includes(carAbility(copies[0]).name));
    assert.equal(render(AbilityBadge, { card: { ...copies[0], cardType: "maintenance" } }), "");
    const owned = { ...copies[0], userId: "owner", tier: "silver" };
    assert.match(render(AbilityTag, { card: owned }), /Tier 1/);
    for (const [id, suit] of [
      ["launch", "Hit"],
      ["guard", "Guard"],
      ["switch", "Boost"],
    ]) {
      const card = { ...owned, installedAbility: { id, tier: 4 } };
      const tag = render(AbilityTag, { card });
      assert.ok(tag.includes(carAbility(card).name + " · " + suit + " · Tier 4"));
      assert.match(tag, /<svg/);
      assert.equal(tag.replace(/<[^>]+>/g, "").trim(), "");
    }
    for (const cardType of ["crew", "maintenance", "debuff", "track"])
      assert.equal(render(AbilityTag, { card: { ...owned, cardType } }), "");
    assert.equal(render(AbilityTag, { card: copies[0] }), "");
    const catalog = render(AbilityFilter, { search: "", pick: () => {} });
    for (const a of ABILITIES) assert.ok(catalog.includes(a.name));
    assert.match(render(DrivingStylePicker, { value: "maximum", remaining: 2, onChange: () => {} }), /Repair needed/);
    const play = render(PlayHub, {
      wins: 1,
      losses: 2,
      weeklyMake: "Nissan",
      season: { month: "2026-12", points: 80, peak: 80 },
    });
    assert.match(play, /Nissan Week/);
    assert.match(play, /Test Session/);
    assert.match(play, /Pro · 80 RP/);
  } finally {
    delete globalThis.React;
  }
});
const { abilityTier, validAbility, canInstall, abilitySuit, rollAbilityCard, abilityKey } =
  load("../src/tcg/car-abilities.ts");
const { inventoryEntries } = load("../src/tcg/ability-inventory.ts");
const ko = load("../src/tcg/tandem/circuit.ts");
const { buildPool } = load("../src/tcg/tandem/deck.ts");
test("every car rarity starts at T1 and ability pulls only contain T2–T5", () => {
  for (const tier of ["bronze", "silver", "gold", "legend", "mythic"]) {
    const c = { ...copies[0], tier };
    assert.equal(abilityTier(c), 1);
    assert.equal(carAbility(c), carAbility(copies[0]));
  }
  const counts = {};
  for (let i = 0; i < 100; i++) {
    const drop = rollAbilityCard(() => i / 100);
    assert.ok(validAbility(drop));
    counts[drop.tier] = (counts[drop.tier] ?? 0) + 1;
  }
  assert.deepEqual(counts, { 2: 70, 3: 23, 4: 6, 5: 1 });
  assert.equal(validAbility({ tier: 1, id: "guard" }), false);
  assert.equal(validAbility({ tier: 5, id: "unknown" }), false);
  assert.equal(validAbility({ tier: 6, id: "home" }), false);
});
test("ability replacements follow one copy, change its suit, protect against automatic sale and prevent downgrades", () => {
  const original = copies[0];
  const drop = { id: "guard", tier: 4 };
  assert.ok(canInstall(original, drop));
  const c = { ...original, installedAbility: drop };
  assert.equal(abilityKey(drop), "guard.4");
  assert.equal(carAbility({ ...c, userId: "buyer" }).id, "guard");
  assert.equal(abilityTier(c), 4);
  assert.equal(abilityTier(original), 1);
  assert.equal(canInstall(c, { id: "switch", tier: 3 }), false);
  assert.equal(canInstall(c, drop), false);
  assert.ok(canInstall(c, { id: "launch", tier: 4 }));
  assert.ok(canInstall(c, { id: "guard", tier: 5 }));
  assert.ok(!canInstall({ ...original, cardType: "crew" }, drop));
  assert.ok(saleSelection([c], [c], new Set()).protectedIds.has(c.id));
  assert.deepEqual(inventoryEntries({ "launch.5": 1, "guard.4": "2", "launch.1": 100, "home.3": 0 }), [
    { id: "launch", tier: 5, count: 1 },
    { ...drop, count: 2 },
  ]);
});
test("all eight abilities scale their actual Knockout effect and triggered Quick Clash points", () => {
  for (const ability of ABILITIES) {
    const base = copies.find((c) => carAbility(c) === ability);
    const play = (c) => ko.deckTrick(buildPool([c]).cars[0]);
    const before = play(base);
    const score = (c) =>
      abilityScore(
        c,
        ability.id === "switch" ? 1 : ability.id === "closer" ? 2 : 0,
        true,
        ability.id === "rain" ? -1 : 1,
        1,
        ability.crew,
      );
    for (const tier of [2, 3, 4, 5]) {
      const changed = { ...base, installedAbility: { id: ability.id, tier } };
      const after = play(changed);
      assert.equal(after.suit, abilitySuit(ability.id));
      const field = { Hit: "damage", Guard: "block", Boost: "charge" }[after.suit];
      assert.equal(after[field] - before[field], 2 * (tier - 1));
      assert.equal(score(changed).abilityPts, score(base).abilityPts + tier - 1);
      assert.equal(score(changed).chemistryPts, 2);
      assert.deepEqual(after.car.stats, before.car.stats);
    }
  }
});
