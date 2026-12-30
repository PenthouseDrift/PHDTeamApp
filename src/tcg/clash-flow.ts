import type { DebuffCardDefinition } from "@/lib/crew-cards";
import { type ClashSectorSpec, computeSectorStatScore } from "./clash-corners";
import { toClashDebuff, attackBonus, DEFAULT_IMPACT_ACCURACY } from "./debuff-impact";
import { FINALE_MODES, type FinaleMode } from "./finale";
import type { EvaluatedCornerResult } from "./progression";

/**
 * Draw a game for each corner from the whole pool. Any game can come up on any corner (so the last corner is as much
 * of a surprise as the first), but never the same game twice in a row.
 */
export function shuffleFinales(rng = Math.random, corners = 3): FinaleMode[] {
  const out: FinaleMode[] = [];
  for (let i = 0; i < corners; i++) {
    const options = FINALE_MODES.filter((m) => m !== out[i - 1]);
    out.push(options[Math.min(options.length - 1, Math.floor(rng() * options.length))]);
  }
  return out;
}

/** Estimate the hit on a reference car. No access to hidden rival stats. */
export function visibleDebuffIndex(hand: readonly DebuffCardDefinition[], sector: ClashSectorSpec): number {
  let best = 0;
  let lowest = Infinity;
  hand.forEach((card, index) => {
    const cut = toClashDebuff(card).clash!;
    const stats = { drift: 16, accel: 16, grip: 16, steer: 16 };
    stats[cut.primary] = Math.max(0, stats[cut.primary] - cut.baseCut);
    stats[cut.secondary] = Math.max(0, stats[cut.secondary] - attackBonus(card.tier, DEFAULT_IMPACT_ACCURACY));
    const { score } = computeSectorStatScore(sector.id, stats);
    if (score < lowest) {
      lowest = score;
      best = index;
    }
  });
  return best;
}

/** Prefer an actual lead change over a large but incidental score component. */
export function cornerHighlight(result: EvaluatedCornerResult): string {
  const margin = result.playerScore - result.rivalScore;
  const before =
    (result.playerScoreBeforeFinale ?? result.playerScore) - (result.rivalScoreBeforeFinale ?? result.rivalScore);
  if (Math.sign(before) !== Math.sign(margin)) {
    if (!margin) return "The finale brought both cars level.";
    const side = margin > 0 ? "You" : "Rival";
    return before === 0
      ? side + " broke the tie in the finale."
      : side + " came back from " + Math.abs(before) + " down to win by " + Math.abs(margin) + ".";
  }
  const p = result.playerScoreParts;
  const r = result.rivalScoreParts;
  if (!p || !r) return "";
  const edges: [string, number][] = [
    ["Crew points", p.crewPts - r.crewPts],
    ["Chemistry", (p.chemistryPts ?? 0) - (r.chemistryPts ?? 0)],
    ["Car ability", (p.abilityPts ?? 0) - (r.abilityPts ?? 0)],
    ["Boost", (p.boostPts ?? 0) - (r.boostPts ?? 0)],
    ["Driving style", (p.stylePts ?? 0) - (r.stylePts ?? 0)],
    ["Track points", p.trackPts - r.trackPts],
    ["Finale", p.finalePts - r.finalePts],
    ["Corner stats", p.statScore - r.statScore],
    ["Tier bonus", p.tierBonus - r.tierBonus],
  ];
  const [name, edge] = edges.sort((a, b) => (b[1] - a[1]) * Math.sign(margin))[0];
  if (!margin || edge * margin <= 0) return "";
  return name + " · +" + Math.abs(edge) + " advantage for " + (margin > 0 ? "you" : "your rival");
}
