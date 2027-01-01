import { useState } from "react";
import Link from "next/link";
import { useBasket } from "@/components/marketplace/BasketProvider";
import { closestPair, type GearPart } from "@/lib/gear-stock";
import { formatGBP } from "@/lib/activity-pricing";

const key = (p: GearPart) => p.listingId + ":" + (p.variantId ?? "");

export function GearShop({
  stock,
  pinion,
  spur,
  choose,
  pair,
}: {
  pair: (p: number, s: number) => void;
  stock: GearPart[] | null;
  pinion: number;
  spur: number;
  choose: (part: "pinion" | "spur", teeth: number) => void;
}) {
  const { add, has, count } = useBasket();
  const [brands, setBrands] = useState({ pinion: "", spur: "" });
  const alternative = closestPair(stock ?? [], pinion, spur);
  const matches = (stock ?? []).filter((p) => p.teeth === (p.kind === "pinion" ? pinion : spur));
  const parts = (["pinion", "spur"] as const).map((kind) => {
    const options = matches.filter((p) => p.kind === kind);
    return { kind, options, part: options.find((p) => key(p) === brands[kind]) ?? options[0] };
  });
  const chosen = parts.map((p) => p.part).filter(Boolean);
  const missing = chosen.filter((p) => !has(p.listingId, p.variantId));
  const total = missing.reduce((sum, p) => sum + Math.round(p.unitPrice * 100), 0) / 100;
  return (
    <section className="gear-card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>In the track shop</h2>
        <Link
          className="text-sm font-semibold underline underline-offset-4"
          href="/marketplace/basket"
          prefetch={false}
        >
          Basket ({count})
        </Link>
      </div>
      {stock === null ? (
        <p role="status">Stock couldn’t be loaded. Reload to try again.</p>
      ) : (
        <div className="gear-columns">
          {parts.map(({ kind, options, part }) => {
            const teeth = kind === "pinion" ? pinion : spur;
            const sizes = [...new Set(stock.filter((p) => p.kind === kind).map((p) => p.teeth))];
            return (
              <div key={kind} className="min-w-0 space-y-2">
                <h3 className="font-bold">
                  {teeth}T {kind}
                </h3>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={`In-stock ${kind} sizes`}>
                  {sizes.map((n) => (
                    <button
                      type="button"
                      key={n}
                      aria-label={`Use ${n}T ${kind}`}
                      aria-pressed={n === teeth}
                      className="min-h-10 min-w-11 rounded-lg border border-zinc-300 px-2 text-sm font-semibold aria-pressed:border-amber-400 aria-pressed:bg-amber-400 aria-pressed:text-black dark:border-zinc-700"
                      onClick={() => {
                        choose(kind, n);
                      }}
                    >
                      {n}T
                    </button>
                  ))}
                </div>
                {options.length > 1 && (
                  <select
                    aria-label={`Choose ${kind}`}
                    value={key(part)}
                    onChange={(e) => {
                      setBrands({ ...brands, [kind]: e.target.value });
                    }}
                  >
                    {options.map((p) => (
                      <option key={key(p)} value={key(p)}>
                        {p.label} · {formatGBP(p.unitPrice)}
                      </option>
                    ))}
                  </select>
                )}
                {part ? (
                  <div className="flex items-center gap-3 text-sm">
                    {part.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={part.image}
                        alt=""
                        loading="lazy"
                        className="size-12 shrink-0 rounded-lg bg-white object-contain"
                      />
                    )}
                    <div>
                      <Link
                        prefetch={false}
                        href={`/marketplace/${part.listingId}${part.variantId ? "?variant=" + encodeURIComponent(part.variantId) : ""}`}
                        className="font-semibold hover:underline"
                      >
                        {part.label} ↗
                      </Link>
                      <p className="text-xs">
                        <strong>{formatGBP(part.unitPrice)}</strong> ·{" "}
                        {has(part.listingId, part.variantId) ? "In basket" : part.maxQuantity + " available"}
                        {!part.pitchConfirmed && " · Check pitch"}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="gear-note">
                    {teeth}T {kind} unavailable.
                    {sizes.length ? " Tap an available size above to recalculate." : ""}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
      {alternative && (
        <button type="button" className="w-full" onClick={() => pair(alternative.p, alternative.s)}>
          Closest in-stock ratio · Try {alternative.p}T pinion + {alternative.s}T spur
        </button>
      )}
      {chosen.length > 0 && (
        <>
          <p className="gear-note">
            Check both pitches, motor bore, spur mount and clearance before ordering. The diagram assumes 48P.
          </p>
          {missing.length ? (
            <button
              type="button"
              className="gear-primary w-full"
              onClick={() => {
                for (const p of missing)
                  add({
                    listingId: p.listingId,
                    variantId: p.variantId,
                    unitPrice: p.unitPrice,
                    label: p.label,
                    maxQuantity: p.maxQuantity,
                    image: p.image,
                  });
              }}
            >
              Add {missing.length === 2 ? "both" : missing[0].teeth + "T " + missing[0].kind} to basket ·{" "}
              {formatGBP(total)}
            </button>
          ) : (
            <Link href="/marketplace/basket" className="gear-primary block text-center" aria-live="polite">
              In basket · View basket →
            </Link>
          )}
        </>
      )}
    </section>
  );
}
