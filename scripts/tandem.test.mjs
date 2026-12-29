import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const load = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } });
const { buildPool, repairDeck, sizes, recovery, power } = load("../src/tcg/tandem/deck.ts");
const { start, deploy, legal, scout, play, advance, resolveSide } = load("../src/tcg/tandem/engine.ts");
const { mulberry32 } = load("../src/tcg/battle-sim.ts");
const pool = buildPool([]),
  deck = repairDeck(pool);
test("loaners cover an empty collection and saved decks repair invalid slots", () => {
  assert.equal(new Set(pool.cars.map((c) => c.talent.id)).size, 3);
  const fixed = repairDeck(pool, { Cars: ["gone", deck.Cars[2], deck.Cars[2]], Crew: null });
  assert.equal(fixed.Cars[0], deck.Cars[2]);
  for (const [key, n] of Object.entries(sizes)) assert.equal(new Set(fixed[key]).size, n);
  assert.equal(Object.values(fixed).flat().length, 20);
});
test("scouting binds support and reveals a precommitted decision", () => {
  const rng = mulberry32(14);
  const m = deploy(start(pool, deck, rng), deck.Cars[0], rng);
  const spy = m.you.supports.find((s) => s.effect === "scout");
  assert.ok(spy);
  assert.equal(
    legal(
      m.you,
      recovery,
      m.you.supports.find((s) => s.kind === "Signatures"),
    ),
    false,
  );
  const seen = scout(m, spy);
  assert.equal(play(seen, recovery), seen);
  const after = play(seen, recovery, spy);
  assert.equal(after.turns[0].rival.move, m.plan.move);
  assert.ok(!after.you.supports.includes(spy));
  assert.equal(after.you.boost, 5);
  assert.equal(after.you.grip, 5);
});
test("lead escapes, chase mirrors, sudden death is neutral", () => {
  const rng = mulberry32(14);
  const m = deploy(start(pool, deck, rng), deck.Cars[0], rng);
  const same = { move: recovery },
    diff = { move: m.you.hand.find((x) => x.line !== recovery.line) };
  const role = (i, lead, other) => resolveSide(m.you, m.rival, i, lead, same, other).role;
  assert.equal(role(0, true, diff), 2);
  assert.equal(role(0, true, same), 0);
  assert.equal(role(3, false, same), 3);
  assert.equal(role(6, false, same), 0);
});
test("200 seeded matches finish with valid resources and fresh cars, including forced ties", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const rng = mulberry32(seed);
    let m = start(pool, deck, rng);
    for (let i = 0; i < 7 && m.phase !== "finished"; i++) {
      if (m.phase === "deploy") {
        if (i) assert.equal(deploy(m, deck.Cars[0], rng), m);
        m = deploy(m, deck.Cars[m.you.used.length], rng);
      }
      assert.ok(m.plan.tell.includes(m.plan.move.line));
      const possible = [...m.you.hand, recovery].filter((x) => legal(m.you, x));
      const move = possible[Math.floor(rng() * possible.length)];
      const support = m.you.supports.find((s) => s.effect !== "scout" && legal(m.you, move, s));
      m = play(m, move, support);
      assert.equal(m.phase, "result");
      for (const side of ["you", "rival"]) {
        const d = m[side];
        assert.equal(
          d.score,
          m.turns.reduce((sum, t) => sum + t[side].total, 0),
        );
        assert.ok(d.boost >= 0 && d.boost <= 5 && d.grip >= 0 && d.grip <= 5 && d.momentum >= 0 && d.momentum <= 3);
      }
      if (i === 5 && seed % 2 === 0)
        m = {
          ...m,
          rival: { ...m.rival, score: m.you.score },
          turns: m.turns.map((t, j) =>
            j === 5 ? { ...t, rival: { ...t.rival, total: t.rival.total + m.you.score - m.rival.score } } : t,
          ),
        };
      m = advance(m, rng);
    }
    assert.ok(m.winner);
    if (seed % 2 === 0) assert.equal(m.turns.length, 7);
  }
});

test("apex timing rewards a single hit without affecting the rival or spending a second card", () => {
  const rng = mulberry32(19);
  const m = deploy(start(pool, deck, rng), deck.Cars[0], rng);
  const move = m.you.hand[0];
  const baseline = play(m, move);
  for (const [distance, points] of [
    [0, 4],
    [-0.07, 4],
    [0.12, 2],
    [-0.16, 2],
    [0.21, 0],
    [1, 0],
  ]) {
    const after = play(m, move, undefined, distance);
    assert.equal(after.turns[0].you.timing, points);
    assert.equal(after.you.score, baseline.you.score + points);
    assert.equal(after.rival.score, baseline.rival.score);
    assert.deepEqual(after.you.hand, baseline.you.hand);
    assert.equal(play(after, move, undefined, 0), after);
  }
});

const { completion, reaction, settings } = load("../src/tcg/tandem/trials.ts");
test("each race keeps six unique challenges, difficulty and committed rival bonuses across turns", () => {
  const orders = new Set();
  for (let seed = 0; seed < 60; seed++) {
    const rng = mulberry32(seed);
    let m = start(pool, deck, rng, seed % 3);
    const order = m.trials;
    orders.add(order.join());
    assert.equal(new Set(order.slice(0, 6)).size, 6);
    for (let i = 0; i < 6; i++) {
      if (m.phase === "deploy") m = deploy(m, deck.Cars[m.you.used.length], rng);
      assert.equal(m.level, seed % 3);
      assert.deepEqual(m.trials, order);
      if (m.level === 2) assert.ok(m.rivalSkill >= 2);
      if (m.level === 0) assert.equal(m.rivalSkill, 0);
      const result = play(m, recovery, undefined, { skill: 4 });
      assert.equal(result.turns[i].rival.timing, m.rivalSkill);
      assert.equal(result.turns[i].you.timing, 4);
      assert.deepEqual(result.trials, order);
      m = advance(result, rng);
    }
  }
  assert.ok(orders.size > 30);
});
test("skill thresholds tighten on elite and false starts never score", () => {
  assert.equal(reaction(-2, 0), 0);
  assert.equal(reaction(360, 0), 4);
  assert.equal(reaction(360, 2), 2);
  assert.equal(completion(6, 6, 0.5, 0), 4);
  assert.equal(completion(6, 6, 0.5, 1), 2);
  assert.equal(completion(6, 6, 0.5, 2), 0);
  for (const trial of ["apex", "brake", "shift", "clip", "turbo", "launch"]) {
    const easy = settings(trial, 0, 0.45),
      hard = settings(trial, 2, 0.45);
    assert.ok(easy.duration > hard.duration);
    assert.ok(easy.width > hard.width);
    if (trial === "clip") assert.deepEqual(hard.sequence.sort(), [1, 2, 3, 4, 5, 6]);
  }
});

const { compare, deal, duel, explain, score, effects } = load("../src/tcg/tandem/duel.ts");
test("the stat preview, rival effects and result agree, including a flipped loss", () => {
  const round = { stat: "grip", name: "RX-7", value: 19, tactic: "Stock" };
  const car = pool.cars[1];
  const race = { cars: pool.cars, history: [], rounds: [round, round, round] };
  assert.equal(compare(car, round, 0).outcome, "Loss");
  const prediction = compare(car, round, 0, "Smoke");
  assert.deepEqual([prediction.you, prediction.rival, prediction.outcome], [18, 16, "Win"]);
  assert.match(explain(prediction), /19 to 16/);
  const played = duel(race, car, "Smoke");
  assert.deepEqual(played.history[0], prediction);
  assert.equal(duel(played, car, "Turbo"), played);
  assert.equal(duel(played, pool.cars[0], "Smoke"), played);
  assert.equal(race.history.length, 0);
  const next = compare(pool.cars[2], { ...round, stat: "drift", value: 21, tactic: "Smoke" }, 1, "Tyres");
  assert.deepEqual([next.you, next.rival, next.buff, next.rivalDebuff], [23, 21, 4, 2]);
  assert.match(explain(next), /19 to 23/);
});
test("draws, first to two and rematch resets", () => {
  const tie = { outcome: "Draw" },
    win = { outcome: "Win" },
    loss = { outcome: "Loss" };
  assert.equal(score([win, tie]).done, false);
  assert.equal(score([win, win]).done, true);
  assert.equal(score([win, tie, loss]).winner, "Draw");
  assert.equal(score([loss, tie, tie]).winner, "Defeat");
  assert.equal(score([win, tie, tie]).winner, "Victory");
  const first = deal(pool.cars);
  assert.equal(first.history.length, 0);
  const ended = { ...first, history: [win, win] };
  assert.equal(duel(ended, pool.cars[0]), ended);
});
test("100 deals offer three distinct stats, with a route to victory using single-use cards", () => {
  for (let seed = 0; seed < 100; seed++) {
    const race = deal(pool.cars, mulberry32(seed));
    assert.equal(new Set(race.rounds.map((r) => r.stat)).size, 3);
    function canWin(m) {
      const result = score(m.history);
      if (result.done) return result.winner === "Victory";
      return m.cars.some((c) =>
        effects.some((e) => {
          const next = duel(m, c, e);
          return next !== m && canWin(next);
        }),
      );
    }
    assert.ok(canWin(race));
  }
});

const ko = load("../src/tcg/tandem/circuit.ts");
const lineup = ko.assemble(pool, deck);
test("Knockout uses the saved cars, crew and all 20 deck slots", () => {
  assert.equal(lineup.length, 20);
  assert.deepEqual(lineup.map((c) => c.id).sort(), Object.values(deck).flat().sort());
  assert.deepEqual(
    lineup.filter((c) => c.car).map((c) => c.car),
    pool.cars,
  );
  const [car] = pool.cars;
  const crew = lineup.find((c) => c.crew === car.talent.crew);
  assert.equal(ko.values(crew, car).damage, crew.damage + 2);
  const move = lineup.find((c) => c.move);
  assert.ok(ko.values(move, car).damage > move.damage);
});
test("alternating plays discard one card each and keep four in place", () => {
  const rng = mulberry32(99);
  const f = ko.fight(lineup, 0, 0, rng);
  assert.equal(f.you.hp, power(f.you.driver));
  assert.equal(f.rival.hp, power(f.rival.driver));
  const card = f.you.hand[3],
    intent = f.intent;
  const played = ko.playTrick(f, card.id);
  assert.equal(played.you.table, card);
  assert.equal(played.you.hand.length, 4);
  assert.equal(ko.playTrick(played, f.you.hand[1].id), played);
  const reply = ko.counter(played);
  assert.equal(reply.rival.table, intent);
  assert.equal(reply.you.discard[0], card);
  assert.equal(reply.you.hand.length, 4);
  assert.equal(ko.drawCard(reply), reply);
  assert.equal(ko.counter(reply), reply);
  const waiting = ko.nextTurn(reply, rng);
  assert.equal(waiting.phase, "draw");
  assert.equal(waiting.you.pile, f.you.pile);
  assert.equal(ko.playTrick(waiting, waiting.you.hand[0].id), waiting);
  const next = ko.drawCard(waiting, rng);
  assert.equal(ko.drawCard(next), next);
  assert.equal(next.you.drawn, f.you.pile[0].id);
  for (const key of ["you", "rival"]) {
    const playedCard = key === "you" ? card : intent;
    assert.deepEqual(
      next[key].hand,
      f[key].hand.map((c) => (c === playedCard ? f[key].pile[0] : c)),
    );
    assert.deepEqual(next[key].discard, [playedCard]);
  }
  assert.equal(next.log.length, 2);
  assert.equal(next.turn, 2);
});
test("both sides conserve cards through reshuffles, draw exactly one and stop at KO", () => {
  for (let seed = 0; seed < 150; seed++) {
    const rng = mulberry32(seed);
    let f = ko.fight(lineup, seed % 3, seed % 6, rng);
    if (seed === 0) f = { ...f, you: { ...f.you, shield: 500 }, rival: { ...f.rival, shield: 500 } };
    const counts = [f.you, f.rival].map((d) => d.hand.length + d.pile.length);
    for (let step = 0; step < 500; step++) {
      for (const [i, d] of [f.you, f.rival].entries()) {
        const all = [...d.pile, ...d.discard, ...d.hand, ...(d.table ? [d.table] : [])];
        assert.equal(all.length, counts[i]);
        assert.equal(new Set(all.map((c) => c.id)).size, all.length);
      }
      if (["won", "lost"].includes(f.phase)) break;
      if (f.phase === "play") {
        assert.equal(f.you.hand.length, 5);
        assert.equal(f.rival.hand.length, 5);
        assert.ok(f.rival.hand.includes(f.intent));
        f = ko.playTrick(f, f.you.hand[Math.floor(rng() * 5)].id);
      } else f = f.phase === "counter" ? ko.counter(f) : f.phase === "draw" ? ko.drawCard(f, rng) : ko.nextTurn(f, rng);
    }
    if (!seed) assert.ok(f.turn > 20);
    assert.ok(["won", "lost"].includes(f.phase));
    assert.equal(ko.counter(f), f);
    assert.equal(ko.playTrick(f, f.you.hand[0].id), f);
    assert.equal(f.log.length, 2 * f.turn - Number(f.phase === "won"));
  }
});
test("triples apply once per three plays for either side, boost stacks and guard absorbs hits", () => {
  const rng = mulberry32(19);
  let f = ko.fight(lineup, 0, 0, rng);
  const cards = ["neon", "nitro", "shell"].map((id) => ko.prizes.find((c) => c.id === id));
  f = { ...f, you: { ...f.you, hand: cards, pile: lineup }, rival: { ...f.rival, hand: cards, pile: lineup } };
  for (const c of cards) {
    f = ko.playTrick({ ...f, intent: c, intentFrom: f.rival.driver.id, intentTo: f.you.driver.id }, c.id);
    f = ko.drawCard(ko.nextTurn(ko.counter(f), rng), rng);
  }
  for (const d of [f.you, f.rival]) {
    assert.equal(d.combos, 1);
    assert.equal(d.charge, 0);
    assert.deepEqual(d.chain, []);
  }
  assert.equal(f.rival.hp, power(f.rival.driver) - 29);
  assert.equal(f.you.hp, power(f.you.driver) - 16);
});
test("prize packs offer distinct new cards and the latest pick joins the opening hand", () => {
  const rng = mulberry32(111);
  const cards = [...lineup, ko.prizes[0]];
  const choices = ko.offer([ko.prizes[0].id, ko.prizes[1].id], cards, rng);
  assert.equal(new Set(choices).size, 3);
  assert.ok(!choices.includes(ko.prizes[0]) && !choices.includes(ko.prizes[1]));
  assert.ok(ko.fight([...cards, choices[0]], 2, 1, rng).you.hand.includes(choices[0]));
});

test("Guard deals unblocked damage and adds defense even when fully absorbed", () => {
  const rng = mulberry32(412);
  const initial = ko.fight(lineup, 0, 0, rng);
  const card = ko.prizes.find((c) => c.id === "shell");
  for (const [shield, hp, damage, blocked] of [
    [0, 44, 5, 0],
    [2, 44, 3, 2],
    [7, 44, 0, 5],
    [1, 2, 2, 1],
  ]) {
    const f = { ...initial, you: { ...initial.you, hand: [card], shield: 3 }, rival: { ...initial.rival, shield, hp } };
    const shown = ko.combatCaption(ko.preview(f.you, card), f.rival);
    const after = ko.playTrick(f, card.id);
    assert.ok(shown.startsWith(damage + " dmg"));
    assert.ok(shown.includes("+13 shield"));
    assert.equal(after.rival.hp, hp - damage);
    assert.equal(after.rival.shield, shield - blocked);
    assert.equal(after.you.shield, 16);
    assert.equal(after.popup, damage ? "−" + damage + " HP" : "BLOCKED");
    assert.ok(after.log[0].includes(damage + " damage"));
    if (blocked) assert.ok(shown.includes(blocked + " blocked"));
  }
});
test("all Guard cards preview the actual damage with driver bonuses, boosts and triples", () => {
  const f = ko.fight(lineup, 0, 0, mulberry32(18));
  for (const card of [...lineup, ...ko.prizes].filter((c) => c.suit === "Guard")) {
    for (const chain of [[], ["Boost", "Hit"]]) {
      const you = { ...f.you, hand: [card], charge: 5, chain };
      const rival = { ...f.rival, shield: 4 };
      const preview = ko.preview(you, card);
      const after = ko.playTrick({ ...f, you, rival }, card.id);
      const damage = Math.max(0, preview.damage - 4);
      assert.equal(after.rival.hp, rival.hp - damage);
      assert.equal(after.you.shield, card.block);
      if (preview.damage) assert.ok(ko.combatCaption(preview, rival).startsWith(damage + " dmg"));
      else assert.ok(!ko.combatCaption(preview, rival).includes("dmg"));
    }
  }
});
test("chosen starter pairs with crew and a car switch recalculates drift damage", () => {
  const starter = pool.cars[1],
    rng = mulberry32(1);
  const f = ko.fight(lineup, 0, 0, rng, starter.id);
  assert.equal(f.you.driver.id, starter.id);
  const crew = f.you.hand.find((c) => c.crew === starter.talent.crew);
  const move = f.you.hand.find((c) => c.move);
  const other = f.you.hand.find((c) => c.car && c.id !== starter.id);
  assert.ok(crew.crewCard.source.imageUrl);
  const after = ko.drawCard(ko.nextTurn(ko.counter(ko.playTrick(f, crew.id)), rng), rng);
  assert.equal(after.you.activeCrew.id, crew.id);
  assert.equal(after.you.discard[0].id, crew.id);
  assert.equal(
    ko.preview(after.you, move).damage,
    ko.preview({ ...after.you, activeCrew: undefined }, move).damage + 3,
  );
  const swapped = ko.targetCar(after, "you", other.id);
  assert.equal(swapped.you.activeCrew, undefined);
  assert.equal(ko.preview(swapped.you, move).crewBonus, 0);
  const original = ko.targetCar(swapped, "you", starter.id);
  assert.equal(original.you.activeCrew.id, crew.id);
  const replacement = lineup.find((c) => c.crewCard && c.crew !== crew.crew);
  const replaced = ko.playTrick({ ...after, you: { ...after.you, hand: [replacement] } }, replacement.id);
  assert.equal(replaced.you.activeCrew.id, replacement.id);
  assert.equal(ko.preview(replaced.you, move).crewBonus, 1);
});
test("owned car and crew artwork reach the battle deck", () => {
  const car = {
    id: "member-car",
    name: "S15",
    imageUrl: "/cars/s15.jpg",
    cardType: "car",
    tier: "gold",
    stats: { drift: 21 },
  };
  const crew = { ...lineup.find((c) => c.crewCard).crewCard.source, id: "mine", imageUrl: "/cards/crew.png" };
  const owned = buildPool([car, crew]);
  const cards = ko.assemble(owned, repairDeck(owned));
  assert.ok(cards.some((c) => c.car?.source === car));
  assert.ok(cards.some((c) => c.crewCard?.source === crew));
});
test("Boost survives a reply and draw, hits shield before HP and is spent once", () => {
  const rng = mulberry32(9);
  const f = ko.fight(lineup, 0, 0, rng);
  const [nitro, shell, twin] = ko.prizes;
  const battle = {
    ...f,
    you: { ...f.you, hand: [twin, nitro] },
    rival: { ...f.rival, hand: [shell] },
    intent: shell,
    intentFrom: f.rival.driver.id,
    intentTo: f.you.driver.id,
  };
  const first = ko.playTrick(battle, twin.id);
  const reply = ko.counter(first);
  assert.equal(reply.rival.shield, 13);
  assert.equal(reply.rival.shieldChange, 13);
  const turn = ko.drawCard(ko.nextTurn(reply, rng), rng);
  assert.equal(turn.you.charge, 12);
  const shown = ko.combatCaption(ko.preview(turn.you, nitro), turn.rival);
  assert.match(shown, /14 dmg · 15 \+ 12 boost = 27 hit · 13 blocked/);
  const hit = ko.playTrick(turn, nitro.id);
  assert.equal(hit.you.charge, 0);
  assert.equal(hit.rival.hp, turn.rival.hp - 14);
  assert.equal(hit.rival.shieldChange, -13);
  assert.equal(hit.rival.shield, 0);
  assert.match(hit.log[0], /shield broken/);
  assert.equal(ko.preview(hit.you, nitro).damage, 15);
});
test("a shield-only play saves Boost unless it lands a triple hit", () => {
  const f = ko.fight(lineup, 0, 0, mulberry32(15));
  const phoenix = ko.prizes.find((c) => c.id === "phoenix");
  const you = { ...f.you, charge: 6, hand: [phoenix] };
  assert.equal(ko.playTrick({ ...f, you }, phoenix.id).you.charge, 6);
  const hit = ko.playTrick({ ...f, you: { ...you, chain: ["Hit", "Boost"] } }, phoenix.id);
  assert.equal(hit.you.charge, 0);
  assert.equal(hit.rival.hp, power(f.rival.driver) - 14);
  assert.equal(hit.you.shield, 6);
});
test("car assists leave HP alone, targeting keeps independent health and healing is capped", () => {
  const f = ko.fight(lineup, 0, 0, mulberry32(2), pool.cars[0].id);
  assert.equal(f.you.hp, 66);
  const ae86 = lineup.find((c) => c.car?.name === "AE86");
  const you = { ...f.you, hp: 40, hand: [ae86] };
  const changed = ko.playTrick({ ...f, you }, ae86.id);
  assert.equal(changed.you.hp, 40);
  assert.equal(ko.preview(you, ae86).nextHp, 40);
  assert.equal(changed.you.driver.id, you.driver.id);
  const other = ko.focus(changed.you, ae86.id);
  assert.equal(other.hp, 67);
  assert.equal(ko.focus(other, you.driver.id).hp, 40);
  const heal = ko.prizes.find((c) => c.id === "phoenix");
  const injured = { ...other, hp: 65, hand: [heal] };
  assert.equal(ko.preview(injured, heal).heal, 2);
  assert.equal(ko.playTrick({ ...f, you: injured }, heal.id).you.hp, 67);
});
test("each move uses only its named car stat and its preview matches the hit", () => {
  const f = ko.fight(lineup, 0, 0, mulberry32(1));
  const stats = new Set();
  for (const c of lineup.filter((c) => c.move)) {
    const key = c.move.stat;
    stats.add(key);
    const driver = { ...f.you.driver, stats: { drift: 9, grip: 9, accel: 9, steer: 9, [key]: 21 } };
    const you = { ...f.you, driver, hp: 48, hand: [c] };
    const shown = ko.preview(you, c);
    assert.equal(shown.statBonus, 7);
    assert.equal(shown.damage, c.damage + 7);
    assert.equal(f.rival.hp - ko.playTrick({ ...f, you }, c.id).rival.hp, shown.damage);
  }
  assert.equal(stats.size, 4);
});
test("custom mythic car uses the four printed stats in Knockout", () => {
  const owned = buildPool([
    {
      id: "special",
      tier: "mythic",
      cardType: "car",
      name: "Custom",
      stats: { drift: "25", accel: "19", grip: "21", steer: "20" },
    },
  ]);
  const f = ko.fight(ko.assemble(owned, repairDeck(owned)), 0, 0, mulberry32(3), "special");
  assert.equal(f.you.hp, 85);
});
test("deck comparisons use battle damage and identify the equipped crew match", () => {
  const wall = lineup.find((c) => c.id === "wall");
  const advice = ko.deckAdvice(wall, lineup);
  for (const { car } of lineup.filter((c) => c.car)) {
    assert.ok(advice.includes(car.name + " " + ko.values(wall, car).damage));
  }
  const first = lineup.find((c) => c.car);
  const crew = lineup.find((c) => c.crew === first.car.talent.crew);
  assert.ok(ko.deckAdvice(first, lineup).includes(crew.name));
  assert.ok(ko.deckAdvice(crew, lineup).includes(first.name));
  assert.ok(
    ko
      .deckAdvice(
        first,
        lineup.filter((c) => c !== crew),
      )
      .includes("No " + first.car.talent.crew),
  );
});

test("3v3 Guard protects only the targeted ally and hits exactly one chosen rival", () => {
  const rng = mulberry32(22);
  const f = ko.fight(lineup, 0, 0, rng);
  const [nitro, shell] = ko.prizes;
  const ours = ko.team(f.you);
  const theirs = ko.team(f.rival);
  assert.deepEqual(
    ours.map((u) => u.driver.id),
    deck.Cars,
  );
  assert.deepEqual(
    theirs.map((u) => u.lane),
    [0, 1, 2],
  );
  const battle = {
    ...f,
    you: { ...f.you, hand: [shell] },
    rival: { ...f.rival, hand: [nitro] },
    intent: nitro,
    intentFrom: theirs[0].driver.id,
    intentTo: ours[1].driver.id,
  };
  const picked = ko.targetCar(ko.targetCar(battle, "you", ours[1].driver.id), "rival", theirs[2].driver.id);
  assert.equal(picked.intentFrom, theirs[0].driver.id);
  assert.equal(picked.intentTo, ours[1].driver.id);
  const played = ko.playTrick(picked, shell.id);
  assert.equal(ko.targetCar(played, "rival", theirs[1].driver.id), played);
  assert.deepEqual(
    ko.team(played.you).map((c) => c.shield),
    [0, 13, 0],
  );
  assert.deepEqual(
    ko.team(played.rival).map((c) => c.hp),
    theirs.map((c, i) => c.hp - (i === 2 ? 5 : 0)),
  );
  const reply = ko.counter(played);
  assert.deepEqual(
    ko.team(reply.you).map((c) => c.hp),
    ours.map((c, i) => c.hp - (i === 1 ? 2 : 0)),
  );
  assert.equal(reply.you.shield, 0);
  const waiting = ko.nextTurn(reply, rng);
  assert.equal(waiting.rival.driver.id, theirs[2].driver.id);
  assert.equal(waiting.you.driver.id, ours[1].driver.id);
  assert.equal(ko.targetCar(waiting, "you", ours[0].driver.id), waiting);
});

test("KO cancels the committed attack and spends its card without eliminating surviving allies", () => {
  const rng = mulberry32(11);
  const f = ko.fight(lineup, 0, 0, rng);
  const [nitro] = ko.prizes;
  const battle = {
    ...f,
    you: { ...f.you, hand: [nitro] },
    rival: { ...f.rival, hand: [nitro], hp: 2 },
    intent: nitro,
    intentFrom: f.rival.driver.id,
    intentTo: f.you.driver.id,
  };
  const played = ko.playTrick(battle, nitro.id);
  assert.equal(played.phase, "counter");
  const reply = ko.counter(played);
  assert.equal(reply.interrupted, true);
  assert.equal(reply.you.hp, f.you.hp);
  assert.equal(reply.rival.hp, 0);
  const next = ko.drawCard(ko.nextTurn(reply, rng), rng);
  assert.deepEqual(next.rival.discard, [nitro]);
  assert.notEqual(next.rival.driver.id, f.rival.driver.id);
  assert.notEqual(next.intentFrom, f.rival.driver.id);
  assert.equal(ko.targetCar(next, "rival", f.rival.driver.id), next);
  assert.equal(ko.targetCar(next, "you", "unknown"), next);
});

test("Knockout ends only with all three cars out, restoring a living ally between turns", () => {
  const rng = mulberry32(5);
  const f = ko.fight(lineup, 0, 0, rng);
  const [nitro] = ko.prizes;
  const weak = { ...f.you, hp: 1 };
  const last = (side) => ({ ...side, hp: 1, bench: side.bench.map((c) => ({ ...c, hp: 0 })) });
  const played = ko.playTrick({ ...f, you: { ...f.you, hand: [nitro] }, rival: last(f.rival) }, nitro.id);
  assert.equal(played.phase, "won");
  const attack = {
    ...f,
    phase: "counter",
    intent: nitro,
    intentFrom: f.rival.driver.id,
    intentTo: weak.driver.id,
    rival: { ...f.rival, hand: [nitro] },
  };
  assert.equal(ko.counter({ ...attack, you: last(weak) }).phase, "lost");
  const reply = ko.counter({ ...attack, you: weak });
  assert.equal(reply.phase, "reply");
  const next = ko.nextTurn(reply, rng);
  assert.ok(next.you.hp > 0);
  assert.notEqual(next.intentTo, weak.driver.id);
  assert.notEqual(next.you.driver.id, weak.driver.id);
});

test("Boost stays with the car that banked it until that car attacks", () => {
  const f = ko.fight(lineup, 0, 0, mulberry32(5));
  const [nitro] = ko.prizes;
  const charged = { ...f.you, charge: 9 };
  const other = ko.focus(charged, charged.bench[0].driver.id);
  assert.equal(ko.preview(other, nitro).boostUsed, 0);
  const same = ko.focus(other, charged.driver.id);
  assert.equal(ko.preview(same, nitro).boostUsed, 9);
  assert.equal(ko.playTrick({ ...f, you: { ...same, hand: [nitro] } }, nitro.id).you.charge, 0);
});
