# Drift Rush
## Arcade card game requirements · Proposal 01

**Three cars. Three corners. Cash out or risk the chain.**

A standalone, portrait-first score duel for the Penthouse Drift web app. Play a car from your collection, tuck a crew card underneath it, then send the pair through a clipping zone. Chase the rival's score over one three-corner run. Target 60–90 seconds including the finish. Start with a private AI prototype.

This is a design proposal. No code, rollout, currency awards or odds changes are authorised by this document. All new numbers below are starting values for playtesting.

## The moment to build first

You have 34 points on the board. Your second car just earned 40 more. The rival is already on 89 and has one run left. The last corner is a wallride. Your remaining car is a Silver with Last Word and you saved a matching Judge Favor crew card.

Two large buttons rise from the card.

- **Bank 40** → 74 safe. The last corner starts a fresh chain.
- **Link for +12** → leave 40 exposed. Nail the wallride to bank 52 plus your final play. Miss and the 40 disappears.

Hold either button to preview the final score range, or read the same information inline. No time limit on this choice. The moment you commit to Link, the two physical cards slide together and a gold tyre trail connects them. The next car launches straight out of that trail. This decision, and being able to see what you risk, is the heart of the game.

## What carries over

Existing Knockout fields three cars and uses combat, targeting, shields, charge and a draw pile. Keep it available under its existing access rules. Drift Rush is a new entry with a separate ruleset. Keep the real card faces, art variants, crew definitions, four normalised stats, individual card identity, installed abilities, rarity badges, pack inventory and Workshop. No HP, damage, repairs, energy costs, wear or new mandatory card family in this mode.

The current deck definition has 3 cars, 4 crew, 8 manoeuvres, 3 disruptions and 2 signatures. Knockout's assembly currently includes cars, manoeuvres and supports. Import only the three car and four crew slots into a separate Rush loadout. Never edit a player's Knockout deck on import.

## A run, from Play to rematch

1. **Play → Drift Rush.** Show today's track, the rival's style, best run, Play and Change deck. Offer a playable loaner deck immediately. Keep the existing private Knockout entitlement separate. Initially expose Rush only to the same approved tester through an independent server-side flag.
2. **Build a team.** Three unique owned car instances and four unique crew instances. Two copies of a chassis are legal if individually owned. Show stat effects, talent, tier, matching crew and track fit before selection. Display 3/3 and 4/4 counters. Fill gaps with clearly marked, non-tradable loaners. Respect existing eligibility rules. No duplicate instance or permanently consumed crew.
3. **Read the route.** Reveal all three corners and the track's active modifiers. The rival's car, announced line and projected points for this corner are visible before the player commits. Show remaining rival cars face up. The AI commits first and cannot react to a player's choice.
4. **Draw.** All three cars sit face up in a shallow fan. Deal two of the four shuffled crew face up. At the start of corners two and three, highlight the draw pile and draw one crew by tap. Auto-draw is an option. Draw is unavailable at every other time. The unplayed crew stays in hand.
5. **Play.** Drag or tap a car into the current corner. Slide one crew card underneath. Crew is required and free. Select one line. Until Launch, changing any choice is free. Highlight compatible effects and explain any inactive text. A full preview shows the points, danger, combo at stake and rival interaction.
6. **Drive.** One short input resolves the corner. The car card tilts, its artwork breaks out into a stylised silhouette and both cars drift side by side. The card frame stays visible. Show the result on the card itself before it moves to the run history. No separate result modal.
7. **Bank or Link.** After a successful first or second corner choose where the score goes. After a miss, resolve the loss and move on automatically. On the third corner bank automatically. Both cars and played crew are exhausted for this run, even on a miss. The fourth crew remains unused.
8. **Finish.** Higher banked total wins. Equal totals go to more Perfects, then fewer misses, then a draw. Show the three played pairs, best chain, rival result and one actionable replay tip. Offer instant rematch with the same seeded conditions, a fresh rival or Change deck. Never require a pack purchase.

## Three different corners, one readable rule

Use existing corner types and convert each into one of three input patterns. Give each player a single attempt per corner. The first two tutorial inputs can be retried without penalty. Normal runs use no hidden success roll.

| Corner | Arcade action | What the player watches |
|---|---|---|
| Entry / hairpin | Tap to initiate | A moving nose marker meets a clipping gate |
| Sweeper / wallride | Hold and release | The rear bumper approaches the wall |
| Chase / infield | Swipe in the shown direction | The drift crosses the transition marker |

Every pattern has one judgement instant. For a swipe, judge when it crosses 24 CSS pixels in the indicated direction. Use a 1.2-second sweep with a visible countdown and equal travel speed. Inside the gold zone is Perfect, inside the wider zone is Clean, outside is Miss. Resolve one input only. Time from the animation clock, never rendered frame count. Ignore scroll and double taps inside the active play surface. Pause on backgrounding and restart the countdown on return.

**Accessible play.** Offer tap-only equivalents, reduced motion and an untimed strategy option. In the untimed option let the player choose Clean on either line with a visible score cap, no Perfect, and a separate personal best. Keep all practice and progression available. Timed input is only active after Launch.

### Two lines

- **Clip** is the consistent route. Base timing tolerance ±190 ms. No line bonus.
- **Wall** is the high-scoring route. Base tolerance ±105 ms. +8 on success.
- **Contested line.** If both cars choose the same line, both lose 4 points from a successful play. A Guard or shield crew can protect against that penalty. Hitting another car never cancels its turn. Preview the exact swing on both totals. The opponent’s line is fixed before selection.

Start with these two lines only. Each corner may use its own names and art, but the rewards and risk remain consistent.

## Make every stat visible

Use the existing normalised card stats. Apply existing track and crew modifiers once, then clamp effective stats to 1–50. Base printed stats and rarity stay unchanged. These are proposed Rush rules, separate from Knockout combat.

| Stat | Effect | What moves on screen |
|---|---|---|
| Drift | Add the full effective value to a successful play | Style points printed over the card |
| Accel | Add half the effective value, rounded down | Launch score fills immediately |
| Grip | Add 3 ms per point to the Clean half-window | Outer clipping zone widens |
| Steer | Perfect half-window is 25 ms + 2 ms per point, capped at the Clean half-window | Gold centre widens |

Show the actual windows in an optional detail panel. The main preview uses the real size of the zones. A rarity badge alone never adds points. The normaliser currently gives Mythics 25 in every stat. Test collection balance with that rule explicitly.

### Scoring and the chain

- Successful play = Drift + floor(Accel / 2) + line bonus + 6 for Perfect + eligible crew points + triggered talent points + incoming Boost − remaining penalties. Minimum zero. A Miss scores zero for that corner.
- A Clean or Perfect adds its score to the exposed pot. Each successful connection to a previously linked corner adds 12 to that pot. A three-corner chain therefore earns 24 extra before other effects.
- Bank moves the entire pot to the safe total and resets the chain. Link defers banking. A Miss loses the exposed pot and resets the chain. Banked points never decrease. No carry between runs.
- For example, Drift 20, Accel 16, Grip 17 and Steer 15 give 28 base, a Wall tolerance of ±156 ms and a Perfect zone of ±55 ms. A Perfect Wall with +4 crew, no contest and no talent earns 46. Linking into a Clean 30 earns 46 + 12 + 30 = **88**. Banking the first instead gives 76 if both land, or keeps 46 if the second misses.
- Never multiply the whole pot. Every bonus appears once in a running receipt. Show “Miss · lost 46 linked · 34 safe” rather than a generic defeat banner.

## Crew are played cards

Use the printed crew modifiers, including bespoke admin definitions. The six categories are synergy labels, not replacements for printed effects. Use existing scoring helpers for the meaning and order of stat floors, weakest-stat boosts, per-stat boosts, rarity restrictions, lower-total bonuses and corner tags. Compare normalised unmodified totals for underdog conditions. Resolve ties for weakest stat in Drift, Accel, Grip, Steer order if the existing helper leaves them unspecified.

| Crew category | Why save it? |
|---|---|
| Pit Crew Tuning | Improve weak stats or strengthen a difficult timing window |
| Telemetry & ESC | Pair with Launch Control or use printed electronics bonuses |
| Corner Specialist | Save for its printed corner tags |
| Underdog Boost | Enable a lower-rarity or lower-total car to challenge a stronger rival |
| Debuff Shield | Cancel some or all negative track modifiers and contested-line losses |
| Judge Favor | Turn a clean finish into a scoring swing |

Apply fractional shields once to eligible penalties, round the remaining loss to the nearest integer, then apply Guard. Positive effects remain intact. Existing crew that only protect against debuffs can protect a contested line. Display “No penalty to block” on an uncontested neutral corner. Unknown modifiers must be flagged during content validation, never silently converted into flat points.

When the crew category matches the talent, add **+2 chemistry** on success, even when its talent condition is inactive. Show a connector between the two cards and a visible +2. A player may still pair any crew with any car. Crew cards go to the run discard after use and return to the collection after play.

## Ability cards and rarity

**A car's printed rarity and its ability tier are independent.** Every newly acquired car, including Legend and Mythic, starts with a stable Tier 1 ability derived from that individual card’s ID. Existing installed abilities remain intact. There is no Tier 1 ability card in packs. Ability cards are permanent Workshop upgrades, never extra cards shuffled into the hand.

### Preserve the existing pool and drop weights

| Tier | Ability rarity | Share of ability rolls | Proposed Rush bonus above base | Reveal |
|---|---|---:|---:|---|
| 1 | Bronze / stock | Never packed | 0 | Stock icon on the car |
| 2 | Silver | 70% | +1 | Silver edge sweep |
| 3 | Gold | 23% | +2 | Gold sparks and stamped icon |
| 4 | Legend | 6% | +3 | Art-matched animated border and crew flash |
| 5 | Mythic | 1% | +4 | Full-art trail, sound accent and animated emblem |

These are conditional weights for the ability slot, not car rarity odds. Keep the existing eight equally likely identities. For example, a particular Mythic ability has a 1 in 800 chance per eligible roll. Keep current pack eligibility and bonus slots. Existing pack-opening paths already add an ability roll, including the daily mini-pack. Do not replace a car or crew slot. Show eligible rolls and probabilities before opening. A reveal must be skippable, remain on the same card and respect reduced motion.

### Reuse all eight abilities

The names, identities, suits and matching crew already exist. The effects below are proposed specifically for Rush. B is the tier bonus above. The ability fires at most once when its car is played. Hit adds points to this successful play. Guard removes eligible penalties and converts unused protection into style. Boost stores points for the immediately following corner. No hidden damage or HP.

| Ability | Suit | Trigger and Rush effect | Crew match |
|---|---|---|---|
| Launch Control | Hit · sword | +5 + B on corner one | Telemetry & ESC |
| Giant Hunter | Hit · sword | +5 + B against a higher base total | Underdog Boost |
| Last Word | Hit · sword | +5 + B on corner three | Judge Favor |
| Quick Switch | Boost · bolt | On corner two, prime +5 + B for corner three | Corner Specialist |
| Home Turf | Boost · bolt | If the track’s net modifier is positive, prime +4 + B for the next corner | Corner Specialist |
| Storm Chaser | Guard · shield | On a net-negative track, gain 5 + B protection | Pit Crew Tuning |
| Countersteer | Guard · shield | On a contested line or with shield crew, gain 4 + B protection | Debuff Shield |
| Steady Hands | Guard · shield | Always gain 2 + B protection | Pit Crew Tuning |

Evaluate net track direction before crew mitigation using the existing track scoring convention. For Guard, first cancel remaining contested-line losses up to its protection. Every unused point becomes one style point on success. Show “Blocked 4 · +2 style” for six protection against four loss. Crew mitigates track stats before the timing zones are drawn. Guard never alters an input window after launch.

Boost requires the source car to land. It survives Banking and is automatically spent on the next play, including a miss. Show a bolt with the exact value on the next car and the score receipt. Home Turf on the last corner converts to half its primed value, rounded down, on success. Quick Switch is inactive outside corner two. Always show the actual preview before committing.

### Workshop and collection

- Example pull **Quick Switch · Gold · T3**. The preview says “Corner 2 → +7 next corner” and lists matching crew, eligible owned cars and their current abilities.
- Keep existing permanent installation rules. A higher tier can replace the current ability, including skipping tiers. A different identity at the same tier is legal. Same identity at the same tier and all downgrades are blocked. Only an owned, kept, unlisted eligible car can be modified.
- Confirm with the actual car artwork and **before → after**, including the affected modes, lost ability, tier and inventory count. Replacing an ability consumes one copy, grants no automatic refund and never changes car rarity. Cancel consumes nothing. Re-check ownership and unchanged state on commit.
- Stack duplicate drops by identity and tier. Allow filtering by suit, trigger, tier, compatible car and crew. Do not introduce a second inventory, automatic conversion or a new currency. A Workshop change applies on the next run.
- Existing Knockout effects remain unchanged. Show a mode switch in card details so its damage, shield and next-hit wording never appears as Rush scoring.

## Rival, replay and rewards

The rival follows the same hand, order, eligibility, modifiers, chain rules and attempt count. Show committed car, crew, line and Clean projection. Resolve its seeded input after player lock. No hidden rubber-banding. The first rival banks often, the second contests lines and uses Guard, the third links aggressively. Adjust decision quality and timing distribution separately. Reveal why a rival won.

- **Practice:** all loaners available, immediate repeat, no entry fee, personal best by track.
- **Daily route:** one shared track seed and rival team, unlimited retries, one cosmetic stamp per account per daily reset. A three-Perfect chain earns a replayable finish animation. Keep rewards cosmetic in the prototype.
- **Garage mastery:** record first clean run with each chassis and best combo with each crew pairing. Show a collection goal after a run, such as “Win with a Bronze finisher.” Avoid streak penalties and forced purchases.
- **Later only:** asynchronous friend ghosts, ranked play with equalised ability tiers and a separate leaderboard, extra track conditions and economic rewards after balance validation. No real-time multiplayer requirement for the first build.

## Interaction and presentation

Keep the three real car cards readable throughout. The top third shows the rival, a three-corner route and both safe totals. The central play area holds the paired cards and the timing gate. The bottom thumb zone holds the fan, draw pile, discard count and one context action. Expose card inspection by tap and hold, with a separate accessible details button. No drag-only decisions.

Use the existing sword, shield and bolt next to the rank. Show tier separately. A drawn crew card travels from deck to hand. Crew snaps visibly onto its car. A contested line sends matching tyre trails across the centre. A Perfect stamps the car, briefly freezes the action and builds the crowd sound. Banking turns exposed points into solid digits. A broken chain visibly separates only the exposed cards. Keep major effects attached to the actual card. Never cover the timing gate, hide the player's numbers or replay the same reveal in a popup.

Target smooth 60 fps on a mid-range Android browser. Use cheap transforms and preloaded effects. Provide mute, reduced motion, colour-independent labels, 44 px touch targets and a no-haptics option. Test 360 px portrait width, larger phones and keyboard play. No compulsory tutorial wall. Teach the first run through prompts such as “Pick a car”, “Add crew”, “Release in gold” and “Bank or risk 40”.

## Delivery and verification

**Prototype first.** One three-corner track, a loaner team, real collection import, all eight ability adapters, the six crew categories, one AI, score receipt, rematch and private feature gate. Use test rewards only. Preserve current app permissions and routes. Snapshot the deck, active effects, track, random seed and rules version at start. Validate one commit and one resolution per side per corner. Resume interrupted runs from the last committed phase. Authoritative rewards must be idempotent before any economy rollout.

**Acceptance checks**

1. An account with no cards can finish a run. A full account can choose three real cars and four crew without changing Knockout.
2. At every decision, the board identifies the next action, opponent intent, protected points, exposed points and potential reward. All three cars appear exactly once. Three crew are played and one remains.
3. Preview and resolution agree for identical input grades, including partial shields, a same-line contest, an inactive talent, a last-corner Boost, a linked miss and a zero-point outcome. The worked 88-point chain reproduces exactly.
4. Every stat changes its visible output. A qualifying crew changes the preview before launch. Every ability has tests for its active and inactive states where applicable, all five tiers and synergy. No Guard or Boost fires twice.
5. Every new car starts at T1. Test the four probability intervals and eight IDs without granting real packs. Installation consumes exactly one copy even on duplicate requests. Stale, listed, foreign and ineligible targets fail without loss.
6. Refreshing or backgrounding cannot duplicate points, reroll the rival or award a second stamp. An unauthorised account cannot enter the private prototype.
7. Playtest with at least five first-time players. Aim for four to finish unaided, explain a lost chain and correctly pick a matching crew. Record voluntary rematches, average duration, misses by device, Bank versus Link choices, and win rate by ability tier. Rebalance if one line or one opening dominates. These are targets, not measured outcomes.

**After testing, ask whether the timing input enhances the card decisions.** Test the same hands with and without timing. If players mainly watch the marker and ignore crew, make the crew choice more influential before adding new cards or extra mechanics.

## Repository references

- src/tcg/tandem/KnockoutGame.tsx, circuit.ts, deck.ts and PrivateKnockout.tsx — existing UI, combat, deck and access boundary.
- src/tcg/car-abilities.ts, ability-actions.ts and ability-inventory.ts — stable identity, suits, rarity weights, tier eligibility and permanent installation.
- src/tcg/actions.ts, src/actions/member-cards.ts and src/tcg/daily-gift-store.ts — existing ability award paths.
- src/lib/crew-cards.ts and src/tcg/progression.ts — crew definitions, track effects and stat normalisation.
