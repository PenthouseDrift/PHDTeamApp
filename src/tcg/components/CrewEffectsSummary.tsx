"use client";

import type { CrewCardDefinition, CrewCardModifiers } from "@/lib/crew-cards";

const CORNER_LABEL: Record<string, string> = {
  entry: "Entry",
  chase: "Chase",
  wallride: "Wallride",
  hairpin: "Hairpin",
  sweeper: "Sweeper",
  infield: "Infield",
};

interface ConditionalBonus {
  condition: string;
  pill: string;
}

function directPills(m: CrewCardModifiers): string[] {
  const pills: string[] = [];
  if (m.flatBonus) pills.push(`+${m.flatBonus} pts`);
  if (m.driftBonus) pills.push(`+${m.driftBonus} DRIFT`);
  if (m.accelBonus) pills.push(`+${m.accelBonus} ACCEL`);
  if (m.gripBonus) pills.push(`+${m.gripBonus} GRIP`);
  if (m.steerBonus) pills.push(`+${m.steerBonus} STEER`);
  if (m.boostWeakestStat) pills.push(`+${m.boostWeakestStat} lowest stat`);
  if (m.minStatFloor) pills.push(`Min stat ${m.minStatFloor}`);
  if (m.debuffShield) {
    pills.push(m.debuffShield >= 1 ? "100% Debuff Shield" : `${Math.round(m.debuffShield * 100)}% Debuff Shield`);
  }
  return pills;
}

function conditionalBonuses(m: CrewCardModifiers): ConditionalBonus[] {
  const rows: ConditionalBonus[] = [];
  if (m.giantSlayerBonus) {
    rows.push({ condition: "vs higher-stat rival", pill: `+${m.giantSlayerBonus} pts` });
  }
  if (m.underdogBonus) {
    rows.push({ condition: "Bronze & Silver cars", pill: `+${m.underdogBonus} pts` });
  }
  if (m.bronzeExtraBonus) {
    rows.push({ condition: "Bronze cars", pill: `+${m.bronzeExtraBonus} pts` });
  }
  if (m.cornerSpecialist && m.cornerSpecialist.corners.length > 0 && m.cornerSpecialist.bonusPoints) {
    const corners = m.cornerSpecialist.corners.map((c) => CORNER_LABEL[c] ?? c).join(" / ");
    rows.push({ condition: `On ${corners}`, pill: `+${m.cornerSpecialist.bonusPoints} pts` });
  }
  return rows;
}

/** Pulls out a short flavour sentence before the mechanical rules (e.g. `"Dialed in to chase down high-tier builds!"`). */
function extractCrewFlavor(effect?: string): string | null {
  if (!effect) return null;
  const match = effect.match(/^(.+?[!?.])\s+(?:Grants|Adds|Shields|Boosts|Raises|Cuts|Reduces|Gives|\+)/i);
  return match ? match[1].trim() : null;
}

/**
 * Compact, scannable stat-chip summary for a Crew Advantage card.
 * Replaces truncated all-caps ability text with structured pills and clear conditional rows.
 */
export function CrewEffectsSummary({
  def,
  fallbackText,
}: {
  def: CrewCardDefinition;
  fallbackText?: string;
}) {
  const m = def.modifiers ?? {};
  const pills = directPills(m);
  const conditionals = conditionalBonuses(m);
  const flavor = extractCrewFlavor(def.effect || fallbackText);
  const hasStructured = pills.length > 0 || conditionals.length > 0;

  return (
    <div className="space-y-2 rounded-xl border border-cyan-500/25 bg-cyan-950/25 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-cyan-400">
          <span aria-hidden>⚡</span> {def.category || "Crew Advantage"}
        </span>
        {pills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {pills.map((pill) => (
              <span
                key={pill}
                className="rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-xs font-black tabular-nums text-cyan-100"
              >
                {pill}
              </span>
            ))}
          </div>
        )}
      </div>

      {conditionals.length > 0 && (
        <div className="space-y-1 border-t border-cyan-500/15 pt-1.5">
          {conditionals.map((row) => (
            <div key={`${row.condition}-${row.pill}`} className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-cyan-100/80">
                Bonus: <span className="font-black text-white">{row.condition}</span>
              </span>
              <span className="shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-xs font-black tabular-nums text-emerald-200">
                {row.pill}
              </span>
            </div>
          ))}
        </div>
      )}

      {!hasStructured && (def.effect || fallbackText) && (
        <p className="text-xs font-semibold leading-snug text-cyan-100/90">{def.effect || fallbackText}</p>
      )}

      {hasStructured && flavor && (
        <p className="text-[11px] italic text-cyan-200/60">{flavor}</p>
      )}
    </div>
  );
}
