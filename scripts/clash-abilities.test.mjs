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
  // Power when triggered: Hit scores it, Guard blocks losses with it, Boost charges it for the next corner.
  const power = [5, 5, 5, 5, 5, 4, 4, 2];
  ABILITIES.forEach((a, i) => {
    const car = copies.find((c) => carAbility(c) === a);
    const result = abilityScore(car, i % 3, true, i === 4 ? -1 : 1, 0.5, a.crew);
    assert.equal(result.power, power[i]);
    assert.equal(result.chemistryPts, 2);
    if (result.suit === "Boost") {
      assert.equal(result.abilityPts, 0);
      assert.equal(result.boostOut, power[i]);
    } else {
      assert.equal(result.abilityPts, power[i]);
      assert.equal(result.boostOut, 0);
    }
    const off = abilityScore(car, (i + 1) % 3, false, 0, 0, "");
    assert.equal(off.abilityPts, i === 7 ? 2 : 0, a.id);
    assert.equal(off.chemistryPts, 0);
  });
});
test("Guard blocks two points of loss per protection and scores the rest", () => {
  const car = copies.find((c) => carAbility(c).id === "guard");
  const t5 = { ...car, installedAbility: { id: "guard", tier: 5 } };
  // T5 Countersteer: 8 protection, never worth less than its 8 points.
  assert.deepEqual(
    [0, 3, 8, 16, 30].map((loss) => {
      const r = abilityScore(t5, 0, false, 0, 0.5, "", loss);
      return [r.blocked, r.abilityPts];
    }),
    [
      [0, 8],
      [3, 9],
      [8, 12],
      [16, 16],
      [16, 16],
    ],
  );
});
test("Boost charges the next corner and scores half on the last", () => {
  const home = copies.find((c) => carAbility(c).id === "home");
  assert.equal(abilityScore(home, 0, false, 2, 0, "").boostOut, 4);
  const last = abilityScore(home, 2, false, 2, 0, "");
  assert.equal(last.boostOut, 0);
  assert.equal(last.abilityPts, 2);
  const sw = copies.find((c) => carAbility(c).id === "switch");
  assert.equal(abilityScore(sw, 1, false, 0, 0, "").boostOut, 5);
  assert.equal(abilityScore(sw, 0, false, 0, 0, "").boostOut, 0);
});
test("A Boost reaches the next corner's score and shows in its parts", () => {
  const { boostInto } = load("../src/tcg/progression.ts");
  const sw = copies.find((c) => carAbility(c).id === "switch");
  const other = copies.find((c) => carAbility(c).id === "launch");
  const args = {
    playerCard: sw,
    rivalCard: sw,
    playerCrewCard: null,
    rivalCrewCard: null,
    playerDebuffCard: DEBUFF_CARD_SET[0],
    rivalDebuffCard: DEBUFF_CARD_SET[0],
    trackCard: UK_TRACK_CARD_SET[0],
  };
  const second = evaluateCornerMatchup({ ...args, cornerIdx: 1 });
  assert.equal(second.playerScoreParts.boostOut, 5);
  assert.equal(second.playerScoreParts.abilityPts, 0);
  const third = { ...args, cornerIdx: 2, playerCard: other, rivalCard: other };
  const plain = evaluateCornerMatchup(third);
  const charged = evaluateCornerMatchup({ ...third, playerBoostIn: boostInto(second).playerBoostIn });
  assert.equal(charged.playerScoreParts.boostPts, 5);
  assert.equal(charged.playerScore - plain.playerScore, 5);
  assert.equal(charged.rivalScore, plain.rivalScore);
  // The rival's abilities follow the same rules.
  const rival = evaluateCornerMatchup({ ...third, rivalBoostIn: boostInto(second).rivalBoostIn });
  assert.equal(second.rivalScoreParts.boostOut, 5);
  assert.equal(rival.rivalScoreParts.boostPts, 5);
  assert.equal(rival.rivalScore - plain.rivalScore, 5);
  assert.equal(rival.playerScore, plain.playerScore);
});
test("Stances feed the car's own ability and only pay off when it fires", () => {
  const { stanceFor, abilityCanFire } = load("../src/tcg/car-abilities.ts");
  const launch = copies.find((c) => carAbility(c).id === "launch");
  const args = {
    playerCard: launch,
    rivalCard: launch,
    playerCrewCard: null,
    rivalCrewCard: null,
    playerDebuffCard: DEBUFF_CARD_SET[0],
    rivalDebuffCard: DEBUFF_CARD_SET[0],
    trackCard: UK_TRACK_CARD_SET[0],
  };
  for (const [style, extra] of [["balanced", 0], ["aggressive", 3], ["maximum", 6]]) {
    const fires = evaluateCornerMatchup({ ...args, cornerIdx: 0, playerStyle: style });
    assert.equal(fires.playerScoreParts.abilityPts, 5 + extra, style);
    const idle = evaluateCornerMatchup({ ...args, cornerIdx: 1, playerStyle: style });
    assert.equal(idle.playerScoreParts.abilityPts, 0, style);
  }
  assert.equal(abilityCanFire(launch, 0, 0).can, "yes");
  assert.equal(abilityCanFire(launch, 1, 0).can, "no");
  assert.equal(stanceFor(launch, "aggressive").label, "Attack");
  const guard = copies.find((c) => carAbility(c).id === "guard");
  const sw = copies.find((c) => carAbility(c).id === "switch");
  assert.equal(stanceFor(guard, "maximum").label, "Fortress");
  assert.equal(stanceFor(sw, "aggressive").label, "Charge");
  assert.equal(abilityCanFire(guard, 0, 0).can, "maybe");
  // Protect's shield is what Countersteer needs to fire.
  const g = { ...args, playerCard: guard, rivalCard: guard, cornerIdx: 0 };
  assert.equal(evaluateCornerMatchup(g).playerScoreParts.abilityPts, 0);
  assert.ok(evaluateCornerMatchup({ ...g, playerStyle: "conservative" }).playerScoreParts.abilityPts >= 4);
  // A charged stance makes a bigger Boost.
  const charge = evaluateCornerMatchup({ ...args, playerCard: sw, rivalCard: sw, cornerIdx: 1, playerStyle: "maximum" });
  assert.equal(charge.playerScoreParts.boostOut, 11);
});
test("The rival AI arranges its cars with its Boost in mind", () => {
  const { arrangeRival } = load("../src/tcg/rival-ai.ts");
  const { CLASH_SECTORS } = load("../src/tcg/progression.ts");
  const sw = copies.find((c) => carAbility(c).id === "switch");
  const last = copies.find((c) => carAbility(c).id === "closer");
  const first = copies.find((c) => carAbility(c).id === "launch");
  const crew = CREW_CARD_SET.slice(0, 3).map((d, i) => ({ ...crewDefinitionToCardData(d), id: "crew" + i }));
  const ctx = {
    sectors: [CLASH_SECTORS[0], CLASH_SECTORS[1], CLASH_SECTORS[2]],
    track: UK_TRACK_CARD_SET[0],
    rivalDebuffs: [],
    crewDefs: CREW_CARD_SET,
  };
  const plan = arrangeRival({ cars: [last, sw, first], crew, ctx, playerCars: [first, first, first], skill: 1, rng: () => 0 });
  assert.deepEqual(plan.cars.map((c) => carAbility(c).id), ["launch", "switch", "closer"]);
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
        p.boostPts +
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
test("Finales are drawn from the whole pool, never twice in a row, with reproducible AI results", () => {
  const { FINALE_MODES } = load("../src/tcg/finale.ts");
  const seen = new Set();
  const lastCorner = new Set();
  for (let i = 0; i < 400; i++) {
    const draw = shuffleFinales(random);
    assert.equal(draw.length, 3);
    for (let k = 1; k < 3; k++) assert.notEqual(draw[k], draw[k - 1]);
    draw.forEach((m) => seen.add(m));
    lastCorner.add(draw[2]);
  }
  assert.equal(seen.size, FINALE_MODES.length);
  assert.equal(lastCorner.size, FINALE_MODES.length);
  assert.equal(winRate(DEFAULT_SIM, 100, 10), winRate(DEFAULT_SIM, 100, 10));
});
test("New finale games score by their rules and stay within the cap", () => {
  const F = load("../src/tcg/finale.ts");
  const strong = { drift: 40, accel: 50, grip: 50, steer: 50 };
  const weak = { drift: 5, accel: 0, grip: 0, steer: 0 };
  const call = (p, r) =>
    F.resolveFinale({
      playerStats: strong,
      rivalStats: weak,
      playerChoice: { mode: "line_call", line: p },
      rivalChoice: { mode: "line_call", line: r },
    });
  assert.deepEqual([call("inside", "switch").playerPoints, call("inside", "switch").rivalPoints], [14, 0]);
  assert.deepEqual([call("inside", "outside").playerPoints, call("inside", "outside").rivalPoints], [0, 8]);
  assert.deepEqual([call("switch", "switch").playerPoints, call("switch", "switch").rivalPoints], [4, 4]);
  const smoke = F.resolveFinale({
    playerStats: strong,
    rivalStats: weak,
    playerChoice: { mode: "smoke_push", pushes: 4, spun: false },
    rivalChoice: { mode: "smoke_push", pushes: 5, spun: true },
  });
  assert.deepEqual([smoke.playerPoints, smoke.rivalPoints], [12, 0]);
  assert.ok(F.smokeRisk(1, strong) < F.smokeRisk(1, weak));
  for (let n = 2; n <= F.SMOKE_MAX_PUSHES; n++) assert.ok(F.smokeRisk(n, weak) > F.smokeRisk(n - 1, weak));
  const rev = F.resolveFinale({
    playerStats: strong,
    rivalStats: weak,
    playerChoice: { mode: "rev_match", accuracy: 1 },
    rivalChoice: { mode: "rev_match", accuracy: 1 },
  });
  assert.deepEqual([rev.playerPoints, rev.rivalPoints], [12, 5]);
  assert.equal(F.revAccuracy(0.7, 0.7, 0.05), 1);
  assert.equal(F.revAccuracy(1, 0.9, 0.12), 0);
  assert.ok(F.revZoneHalf(strong) > F.revZoneHalf(weak));
  // The rival can play every game, and every result stays inside the finale cap.
  const rng = mulberry32(3);
  for (const mode of F.FINALE_MODES)
    for (let i = 0; i < 50; i++) {
      const weights = F.rollAllocationWeights(rng);
      const out = F.resolveFinale({
        playerStats: strong,
        rivalStats: weak,
        playerChoice: F.simulatedPlayerChoice(mode, strong, i % 2 === 0, weights, rng),
        rivalChoice: F.chooseRivalFinale({ mode, rivalStats: weak, playerStats: strong, skill: i / 50, weights, rng }),
      });
      assert.equal(out.mode, mode);
      assert.ok(Math.abs(out.playerPoints) <= F.FINALE_POINT_CAP && Math.abs(out.rivalPoints) <= F.FINALE_POINT_CAP);
    }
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
      assert.equal(score(changed).power, score(base).power + tier - 1);
      assert.equal(score(changed).chemistryPts, 2);
      assert.deepEqual(after.car.stats, before.car.stats);
    }
  }
});
test("Attack and defend games are drawn at random each corner and never repeat back to back", () => {
  const D = load("../src/tcg/debuff-impact.ts");
  const rng = mulberry32(21);
  const attacks = new Set();
  const defends = new Set();
  let prev = null;
  for (let i = 0; i < 300; i++) {
    const g = D.drawImpactGames(rng, prev);
    assert.ok(D.ATTACK_GAMES.includes(g.attack) && D.DEFEND_GAMES.includes(g.defend));
    if (prev) {
      assert.notEqual(g.attack, prev.attack);
      assert.notEqual(g.defend, prev.defend);
    }
    attacks.add(g.attack);
    defends.add(g.defend);
    prev = i % 3 === 2 ? null : g;
  }
  assert.equal(attacks.size, D.ATTACK_GAMES.length);
  assert.equal(defends.size, D.DEFEND_GAMES.length);
});
test("Every new attack and defend game turns play into a 0 to 1 accuracy", () => {
  const D = load("../src/tcg/debuff-impact.ts");
  assert.equal(D.pitBoardAccuracy(["←", "↑", "→"], ["←", "↑", "→"]), 1);
  assert.equal(D.pitBoardAccuracy(["←", "↑", "→", "↓"], ["←", "→", "→", "←"]), 0.5);
  assert.equal(D.hitShare(3, 5), 0.6);
  assert.equal(D.hitShare(9, 5), 1);
  assert.equal(D.slideScore(true, 150, 800), 1);
  assert.equal(D.slideScore(false, 150, 800), 0);
  assert.equal(D.slideScore(true, 900, 800), 0);
  assert.ok(D.slideScore(true, 500, 800) > 0 && D.slideScore(true, 500, 800) < 1);
  // Rarer debuffs make every game harder.
  assert.ok(D.targetWindowMs("legend") < D.targetWindowMs("bronze"));
  assert.ok(D.pitBoardLength("legend") > D.pitBoardLength("bronze"));
  assert.ok(D.dodgeFallSeconds("legend") < D.dodgeFallSeconds("bronze"));
  assert.ok(D.slideWindowMs("legend") < D.slideWindowMs("bronze"));
  // The accuracy feeds the same landing maths whichever game was drawn.
  const card = D.toClashDebuff(DEBUFF_CARD_SET[0]);
  assert.deepEqual(D.applyDebuffImpact(card, 0.6, 0.4), D.applyDebuffImpact(card, D.hitShare(3, 5), D.hitShare(2, 5)));
});
