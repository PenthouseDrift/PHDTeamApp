import type { MarketplaceListing } from "@/types";

export type GearPart = {
  kind: "pinion" | "spur";
  teeth: number;
  listingId: string;
  variantId?: string;
  label: string;
  unitPrice: number;
  image?: string;
  maxQuantity: number;
  pitchConfirmed: boolean;
};

export function gearKind(title: string) {
  const pinion = /\bpinions?\b/i.test(title);
  const spur = /\bspurs?\b/i.test(title);
  if (
    pinion === spur ||
    /\b(?:puller|remover|holder|cover|tool|screw|adapter|shaft|case|bag|idler|set|spacer)s?\b/i.test(title)
  )
    return null;
  return pinion ? "pinion" : "spur";
}

export function gearStock(listings: MarketplaceListing[]): GearPart[] {
  const parts: GearPart[] = [];
  for (const l of listings) {
    const kind = gearKind(l.title);
    if (!kind || l.isDraft || !l.atTrack || !(l.soldByAsboRc || l.soldByPhd) || l.status !== "available") continue;
    for (const variant of l.hasVariations ? l.variants : [undefined]) {
      const part = variant ?? l;
      const label = variant ? l.title + " — " + variant.name : l.title;
      const pitch = label.match(/\b(\d+)\s*(?:dp|p|pitch)\b/i);
      if ((pitch && Number(pitch[1]) !== 48) || /\b(?:mod(?:ule)?|m)\s*\d/i.test(label)) continue;
      // Numeric sizes are common on the track's variations. Never use a SKU or pitch as a tooth count.
      const name = String(variant?.name ?? "").trim();
      const sizes = [...(name || l.title).matchAll(/\b(\d{2,3})\s*(?:t|teeth|tooth)\b/gi)];
      const teeth = /^\d{2,3}$/.test(name) ? Number(name) : sizes.length === 1 ? Number(sizes[0][1]) : 0;
      if (kind === "pinion" ? teeth < 10 || teeth > 60 : teeth < 30 || teeth > 130) continue;
      const maxQuantity = part.quantity - part.soldCount - Math.max(0, part.reservedCount ?? 0);
      if (!(maxQuantity > 0 && part.price > 0)) continue;
      parts.push({
        kind,
        teeth,
        listingId: l.listingId,
        variantId: variant?.id,
        label,
        image: l.images[0],
        unitPrice: part.price,
        maxQuantity,
        pitchConfirmed: !!pitch,
      });
    }
  }
  return parts.sort((a, b) => a.teeth - b.teeth || a.unitPrice - b.unitPrice);
}

/** Minimise ratio difference, then prefer fewer changes to the current gears. */
export function closestPair(parts: GearPart[], pinion: number, spur: number, targetRatio?: number) {
  if (!(pinion > 0 && spur > 0)) return null;
  const sizes = (kind: GearPart["kind"]) => new Set(parts.filter((p) => p.kind === kind).map((p) => p.teeth));
  const pinions = sizes("pinion"),
    spurs = sizes("spur");
  if (targetRatio === undefined && pinions.has(pinion) && spurs.has(spur)) return null;
  let best: { p: number; s: number; error: number; change: number } | null = null;
  for (const p of pinions)
    for (const s of spurs) {
      const error = Math.abs(s / p - (targetRatio ?? spur / pinion));
      const change = Math.abs(p - pinion) + Math.abs(s - spur);
      if (!best || error < best.error || (error === best.error && change < best.change))
        best = { p, s, error, change };
    }
  return best;
}

export const trackTarget = 9;

export function inTrackRange(fdr: number) {
  return Math.abs(fdr - trackTarget) <= 0.5;
}

/** Only offer combinations close to the track target for this particular transmission. */
export function trackPair(parts: GearPart[], pinion: number, spur: number, internal: number) {
  if (!(internal > 0 && Number.isFinite(internal))) return null;
  const pair = closestPair(parts, pinion, spur, trackTarget / internal);
  if (!pair) return null;
  const fdr = pair.s / pair.p * internal;
  return inTrackRange(fdr) ? { ...pair, fdr } : null;
}
