import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
});
const { dealPlan } = load("../src/components/member-cards/reveal-plan.ts");
const { previewCards } = load("../src/tcg/preview-tier.ts");

test("Mixed pulls each get a turn, rarest last, without reordering the hand", () => {
  const cards = ["mythic", "gold", "legend", "gold", "silver"].map((tier) => ({
    tier,
  }));
  const { moments, end, styles } = dealPlan(cards, 0);
  assert.deepEqual(
    moments.map((m) => m.index),
    [1, 3, 2, 0],
  );
  for (const [i, m] of moments.entries()) {
    assert.ok(m.start + m.duration <= (moments[i + 1]?.start ?? end));
    const turn = parseFloat(styles[m.index]["--front-delay"]);
    assert.ok(turn > m.start && turn < m.start + m.duration);
  }
  assert.equal(cards[0].tier, "mythic");
});
test("Gold utility cards stay in the normal deal, cars get a close-up", () => {
  const cards = ["crew", "maintenance", "track", "debuff", "car"].map(
    (cardType) => ({ tier: "gold", cardType }),
  );
  assert.deepEqual(
    dealPlan(cards, 4).moments.map((m) => m.index),
    [4],
  );
  assert.equal(dealPlan([{ tier: "silver" }], 0).moments.length, 0);
});
test("The best card wins ties and both copies get the full reveal", () => {
  const { moments } = dealPlan([{ tier: "mythic" }, { tier: "mythic" }], 0);
  assert.deepEqual(
    moments.map((m) => m.index),
    [1, 0],
  );
  assert.equal(moments[1].duration, moments[0].duration);
});
test("Mythic dev preview rolls a perfect score and leaves original cards untouched", () => {
  const cards = [
    { tier: "gold", cardType: "crew" },
    { tier: "legend", customBorderColor: "red" },
  ];
  const result = previewCards(cards, "mythic", () => 0);
  assert.equal(result[0], cards[0]);
  assert.equal(result[1].tier, "mythic");
  assert.deepEqual(Object.values(result[1].stats), ["25", "25", "25", "25"]);
  assert.equal(result[1].customBorderColor, undefined);
  assert.equal(cards[1].tier, "legend");
  assert.equal(
    previewCards(cards, "normal", () => 0),
    cards,
  );
  assert.equal(
    previewCards([cards[0]], "mythic", () => 0),
    null,
  );
});
test("Preview targets the exact tier while preserving other rare pulls", () => {
  for (const tier of ["gold", "legend"]) {
    const cards = [{ tier: "silver" }, { tier: "mythic" }];
    const result = previewCards(cards, tier, () =>
      tier === "gold" ? 0.78 : 0.9,
    );
    assert.deepEqual(
      result.map((c) => c.tier),
      [tier, "mythic"],
    );
    assert.equal(
      previewCards(result, tier, () => 0),
      result,
    );
  }
});

test("Each rare slide reaches centre and turns once at impact", () => {
  const { moments, styles } = dealPlan(
    [{ tier: "gold" }, { tier: "legend" }, { tier: "mythic" }],
    2,
  );
  assert.deepEqual(
    moments.map((m) => m.duration),
    [3.6, 4.8, 6],
  );
  for (const m of moments) {
    assert.ok(m.impact - m.start >= 1.5);
    const fanTurn = parseFloat(styles[m.index]["--back-delay"]);
    assert.ok(fanTurn > m.start + m.duration * .22);
    assert.equal(parseFloat(styles[m.index]["--front-delay"]),m.impact);
    assert.ok(Math.abs(fanTurn+parseFloat(styles[m.index]["--back-dur"])-m.impact)<1e-6);
    assert.ok(parseFloat(styles[m.index]["--spread-delay"]) >= m.start + m.duration);
  }
});

test("Print style drives lighting independently for each car of the same tier", () => {
  const cards = [
    {customFlameColor:"#000000"},
    {customFlameColor:"#000000", customBorderColor:"#1AC23B"},
    {customFrameEffect:"prismatic"},
    {packStyleName:"JAP: cherry blossem"},
  ].map(c=>({...c, name:"S15",tier:"legend"}));
  const {moments,styles}=dealPlan(cards,3);
  assert.deepEqual(moments.map(m=>m.art.scene),["manga","split","aurora","blossom"]);
  for(const m of moments) assert.equal(styles[m.index]["--focus-color"],m.art.ink);
});

test("Unlabelled Mythic prints use their illustration even when the car name matches",()=>{
  const mythic = {tier:"mythic",name:"S15"};
  const gate = {...mythic,imageUrl:"/ai-ac03ce8e-36b6-4ff8-b59f-7698a0cb2e51-print.webp?version=2"};
  const {moments}=dealPlan([gate,mythic,{...gate,id:"duplicate"}],2);
  assert.deepEqual(moments.map(m=>m.art.scene),["shrine","eclipse","shrine"]);
});

test("Forced dev previews prefer a real print and leave utility cards alone",()=>{
  const cards=[{cardType:"crew",tier:"gold"},{tier:"bronze"}];
  const print={tier:"legend",packStyleName:"JAP: green split",imageUrl:"/car.png"};
  const result=previewCards(cards,"legend",()=>0,(tier,i)=>{
    assert.equal(i,1);
    assert.equal(tier,print.tier);
    return print;
  });
  assert.equal(result[0],cards[0]);
  assert.equal(result[1],print);
  assert.equal(cards[1].tier,"bronze");
  assert.equal(dealPlan(result,1).moments[0].art.scene,"split");
});

const { artPresets } = load("../src/lib/art-presets.ts");
const { cleanMotion, isStyleSample } = load("../src/lib/card-motion.ts");
const { sanitizeFullArtCard } = load("../src/lib/full-art-card.ts");
const { sanitizePackStyle, styleToPreviewCard, stylePrompt } = load("../src/lib/pack-styles.ts");

test("Studio presets keep their samples, prompts and animations across both save formats", () => {
  for (const preset of artPresets) {
    const saved = sanitizePackStyle(JSON.stringify(preset));
    assert.ok(isStyleSample(saved.sampleImageUrl));
    assert.equal(stylePrompt(saved,"mythic"),preset.prompt);
    for (const tier of ["gold","legend","mythic"]) {
      const print = sanitizeFullArtCard(JSON.parse(JSON.stringify(styleToPreviewCard(saved,tier))));
      assert.deepEqual(print.customMotion,preset.frame.motion);
      assert.equal(dealPlan([print],0).moments[0].art.scene,preset.frame.motion.reveal);
    }
  }
});

test("Motion layers can mix, turn off and reject unknown values", () => {
  const customMotion={background:"solar",foreground:"rain",reveal:"tide"};
  assert.deepEqual(cleanMotion(customMotion),customMotion);
  assert.equal(cleanMotion({background:"constructor",foreground:"unknown",reveal:"__proto__"}),undefined);
  assert.deepEqual(cleanMotion({background:"",foreground:"rain"}),{foreground:"rain"});
  assert.equal(dealPlan([{tier:"silver",customMotion}],0).moments.length,0);
  assert.equal(isStyleSample("/card-styles/../logo.png"),false);
});

test("Pack variants change motion without changing stats or replacing the car with sample art", () => {
  const { applyVariant } = load("../src/lib/pack-config.ts");
  const saved = sanitizePackStyle(artPresets[2]);
  const original = { ...styleToPreviewCard(artPresets[0], "legend"), imageUrl: "/member-car.webp" };
  const print = applyVariant(original, { styleId: saved.id }, new Map([[saved.id, saved]]));
  assert.equal(print.imageUrl, original.imageUrl);
  assert.deepEqual(print.stats, original.stats);
  assert.equal(print.customMotion.reveal, "solar");
  assert.equal(original.customMotion.reveal, "rain");
});

test("Pack maker offers built-ins first and saves their IDs like custom styles", () => {
  const { packStyleChoices, presetById } = load("../src/lib/art-presets.ts");
  const { emptyPackConfig, sanitizePackConfig } = load("../src/lib/pack-config.ts");
  const custom = { ...artPresets[0], id: "custom-print" };
  const styles = packStyleChoices([custom, artPresets[1]]);
  assert.deepEqual(styles.map(s => s.name).slice(0, 3), ["Rain Circuit", "Tidal Ink", "Solar Grid"]);
  assert.deepEqual(styles, [...artPresets, custom]);
  assert.deepEqual(packStyleChoices([]), artPresets);
  const config = emptyPackConfig("standard");
  config.rarities.mythic = artPresets.map(s => ({ kind: "style", refId: s.id, chancePct: 15 }));
  const saved = sanitizePackConfig(JSON.stringify(config));
  assert.deepEqual(saved.rarities.mythic.map(e => presetById.get(e.refId)), artPresets);
});

test("Animated borders survive card and style saves and can be changed independently", () => {
  const { cleanVariant, applyVariant } = load("../src/lib/pack-config.ts");
  assert.deepEqual(artPresets.map(p => p.frame.effect), ["electric", "surf", "corona", "spirit", "horns", "petals"]);
  for (const preset of artPresets) {
    const style = sanitizePackStyle(JSON.stringify(preset));
    const card = sanitizeFullArtCard(styleToPreviewCard(style, "mythic"));
    assert.equal(card.customFrameEffect, preset.frame.effect);
    for (const customFrameEffect of ["flames", "prismatic", "electric", "surf", "corona", "spirit", "horns", "petals", "none"]) {
      const variant = cleanVariant({ edits: { customFrameEffect } });
      const edited = applyVariant(card, variant);
      assert.equal(edited.customFrameEffect, customFrameEffect);
      assert.deepEqual(edited.customMotion, preset.frame.motion);
    }
  }
});
