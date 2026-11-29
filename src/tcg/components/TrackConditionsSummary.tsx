"use client";

import type { TrackCardDefinition, TrackCardRules } from "@/lib/crew-cards";

const STAT_LABEL: Record<string, string> = {
  drift: "DRIFT",
  accel: "ACCEL",
  grip: "GRIP",
  steer: "STEER",
};

/** Splits `"Title: Rest of description"` into `{ title, body }`. */
function splitLabel(raw: string, fallbackTitle: string): { title: string; body: string } {
  const idx = raw.indexOf(":");
  if (idx === -1) return { title: fallbackTitle, body: raw.trim() };
  return {
    title: raw.slice(0, idx).trim() || fallbackTitle,
    body: raw.slice(idx + 1).trim(),
  };
}

/**
 * Extracts a short flavour sentence when a hazard/buff label has one before the mechanical rule
 * (e.g. `"Someone paired their phone to the radio kit. Cars with base STEER >= 21 lose -4 pts"`).
 */
function extractFlavor(body: string): string | null {
  const match = body.match(/^(.+?\.)\s+(?:Cars|High-power|High-bite|Bronze|Legend|All)/i);
  return match ? match[1].trim() : null;
}

function formatBuffCondition(cond: TrackCardRules["buffCondition"]): string | null {
  if (!cond) return null;
  const stat = cond.stat ? STAT_LABEL[cond.stat] ?? cond.stat.toUpperCase() : "";
  switch (cond.type) {
    case "stat_max":
      return stat && cond.threshold != null ? `Base ${stat} ≤ ${cond.threshold}` : null;
    case "stat_min":
      return stat && cond.threshold != null ? `Base ${stat} ≥ ${cond.threshold}` : null;
    case "underdog_tier":
      return "Bronze & Silver cars";
    case "low_total":
      return cond.threshold != null ? `Total stats ≤ ${cond.threshold}` : null;
    case "balanced_stats":
      return "Balanced stats";
    case "always":
      return "All cars";
    default:
      return null;
  }
}

function formatDebuffCondition(cond: TrackCardRules["debuffCondition"]): string | null {
  if (!cond) return null;
  const stat = cond.stat ? STAT_LABEL[cond.stat] ?? cond.stat.toUpperCase() : "";
  switch (cond.type) {
    case "stat_min":
      return stat && cond.threshold != null ? `Base ${stat} ≥ ${cond.threshold}` : null;
    case "stat_max":
      return stat && cond.threshold != null ? `Base ${stat} ≤ ${cond.threshold}` : null;
    case "high_tier":
      return "Legend & Mythic cars";
    default:
      return null;
  }
}

function buffEffects(rules: TrackCardRules): string[] {
  const pills: string[] = [];
  if (rules.buffCondition?.bonusPoints) pills.push(`+${rules.buffCondition.bonusPoints} pts`);
  if (rules.driftBuff) pills.push(`+${rules.driftBuff} DRIFT`);
  if (rules.accelBuff) pills.push(`+${rules.accelBuff} ACCEL`);
  if (rules.gripBuff) pills.push(`+${rules.gripBuff} GRIP`);
  if (rules.steerBuff) pills.push(`+${rules.steerBuff} STEER`);
  return pills;
}

/**
 * Compact, scannable stat-chip cards for the active track's buff and hazard on the Track Reveal screen.
 * Separates the title, numeric effect pills, and trigger condition so players can read the match rules at a glance.
 */
export function TrackConditionsSummary({ track }: { track: TrackCardDefinition }) {
  const rules = track.rules ?? {};
  const buff = splitLabel(track.buffLabel, "Track Buff");
  const hazard = splitLabel(track.debuffLabel, "Track Hazard");

  const buffPills = buffEffects(rules);
  const buffCond = formatBuffCondition(rules.buffCondition);
  const buffFlavor = extractFlavor(buff.body);

  const hazardPenalty = rules.debuffCondition?.penaltyPoints;
  const hazardCond = formatDebuffCondition(rules.debuffCondition);
  const hazardFlavor = extractFlavor(hazard.body);

  return (
    <div className="grid grid-cols-1 gap-2 sm:gap-2.5">
      {/* Buff */}
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/35 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-400">
              <span aria-hidden>▲</span> Buff
            </span>
            <p className="truncate text-sm font-black leading-tight text-white">{buff.title}</p>
          </div>
          {buffPills.length > 0 && (
            <div className="flex shrink-0 flex-wrap items-center gap-1">
              {buffPills.map((pill) => (
                <span
                  key={pill}
                  className="rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-xs font-black tabular-nums text-emerald-200"
                >
                  {pill}
                </span>
              ))}
            </div>
          )}
        </div>
        {buffCond ? (
          <p className="mt-1.5 text-xs font-semibold text-emerald-200/80">
            Applies to: <span className="font-black text-emerald-100">{buffCond}</span>
          </p>
        ) : (
          buff.body && <p className="mt-1 text-xs font-semibold leading-snug text-emerald-200/80">{buff.body}</p>
        )}
        {buffFlavor && <p className="mt-0.5 text-[11px] italic text-emerald-300/60">{buffFlavor}</p>}
      </div>

      {/* Hazard */}
      <div className="rounded-2xl border border-rose-500/30 bg-rose-950/35 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-rose-400">
              <span aria-hidden>▼</span> Hazard
            </span>
            <p className="truncate text-sm font-black leading-tight text-white">{hazard.title}</p>
          </div>
          {hazardPenalty ? (
            <span className="shrink-0 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2 py-0.5 text-xs font-black tabular-nums text-rose-200">
              -{hazardPenalty} pts
            </span>
          ) : null}
        </div>
        {hazardCond ? (
          <p className="mt-1.5 text-xs font-semibold text-rose-200/80">
            Affects: <span className="font-black text-rose-100">{hazardCond}</span>
          </p>
        ) : (
          hazard.body && <p className="mt-1 text-xs font-semibold leading-snug text-rose-200/80">{hazard.body}</p>
        )}
        {hazardFlavor && <p className="mt-0.5 text-[11px] italic text-rose-300/60">{hazardFlavor}</p>}
      </div>
    </div>
  );
}
