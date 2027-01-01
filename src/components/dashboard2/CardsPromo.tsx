import Link from "next/link";
import { standardPackAllowsCardCredits } from "@/lib/pack-config-store";
import { getTcgStoreConfig, listLiveCustomPacks } from "@/tcg/storage";

async function canSpendCredits() {
  const [store, standardAcceptsCredits] = await Promise.all([
    getTcgStoreConfig(),
    standardPackAllowsCardCredits(),
  ]);
  if (store.standardPackEnabled !== false && standardAcceptsCredits) return true;
  const packs = await listLiveCustomPacks();
  return packs.some((pack) => pack.purchasable !== false && pack.allowCardCredits);
}

export async function CardsPromo({ credits }: { credits: number }) {
  const canOpen = credits > 0 && await canSpendCredits().catch(() => false);
  const balance = credits.toLocaleString("en-GB");
  const primary = "bg-amber-400 text-black hover:bg-amber-300";
  const secondary = "border border-white/30 text-white hover:bg-white/10";
  const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-black @lg:px-4";

  return (
    <section
      aria-label="DriftClash"
      className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-3 overflow-hidden rounded-2xl border border-amber-400/30 bg-gradient-to-r from-zinc-950 via-zinc-900 to-amber-950 p-4 text-white @lg:gap-x-5 @lg:p-5"
    >
      <div>
        <h2 className="text-xl font-black italic uppercase tracking-tight @lg:text-2xl">
          Drift<span className="text-amber-400">Clash</span>
        </h2>
        <p className={`mt-2 flex items-center gap-2 font-bold ${credits > 0 ? "text-base text-amber-400 @lg:text-lg" : "text-sm text-zinc-300"}`}>
          <svg aria-hidden="true" className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
            <path d="M5 3h14v18H5zM5 6h14M5 18h14M12 8.5l3 3.5-3 3.5L9 12z" />
          </svg>
          {canOpen
            ? `${balance} ${credits === 1 ? "pack" : "packs"} ready to open`
            : credits > 0
              ? `${balance} pack ${credits === 1 ? "credit" : "credits"} saved`
              : "No packs available"}
        </p>
        <p className="mt-1 text-sm leading-snug text-zinc-200">
          {credits > 0 && !canOpen ? (
            "Your credits stay in your account until you use them on an eligible pack."
          ) : (
            <>Your first track check-in each day earns <strong className="text-white">1 free card pack</strong>. Members get <strong className="text-amber-400">2 free packs</strong>.</>
          )}
        </p>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/cards-promo-480.webp"
        srcSet="/cards-promo-240.webp 240w, /cards-promo-480.webp 480w"
        sizes="(min-width: 640px) 176px, 96px"
        width={480}
        height={382}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-auto w-24 @lg:row-span-2 @lg:w-44"
      />
      <div className="col-span-2 flex flex-wrap items-center gap-2 @lg:col-span-1">
        {canOpen && (
          <Link href="/cards?tab=store" className={`${button} ${primary}`}>
            Open a pack
          </Link>
        )}
        <Link href="/cards?tab=play" className={`${button} ${canOpen ? secondary : primary}`}>
          <span aria-hidden="true">▶</span> Play DriftClash
        </Link>
      </div>
    </section>
  );
}
