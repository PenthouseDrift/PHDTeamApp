"use client";

/**
 * The Store page: one place to buy things, with a big link to the Pack Store and one to the P-Credits shop.
 * Both open their own full pages; this only points the way and shows what the member has to spend.
 */
export function ShopHub({
  pCredits,
  packCredits,
  packsOnSale,
  onOpenPacks,
  onOpenPCredits,
}: {
  pCredits: number;
  packCredits: number;
  /** How many packs are in the Pack Store. */
  packsOnSale: number;
  onOpenPacks: () => void;
  onOpenPCredits: () => void;
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-5">
        <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Store</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Open packs to grow your collection, or top up your P-Credits.</p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={onOpenPacks}
          aria-label={`Pack Store: ${packsOnSale} pack${packsOnSale === 1 ? "" : "s"} on sale, ${packCredits} pack credit${packCredits === 1 ? "" : "s"} ready`}
          className="gx-tap group relative flex min-h-44 flex-col justify-between overflow-hidden rounded-3xl border border-amber-500/40 bg-gradient-to-br from-amber-400 via-orange-500 to-rose-600 p-5 text-left text-white shadow-lg shadow-orange-500/20 transition-transform hover:-translate-y-1 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
        >
          <span aria-hidden className="pointer-events-none absolute -right-6 -top-6 text-[7rem] leading-none opacity-20 transition-transform group-hover:rotate-6 group-hover:scale-110">
            🎁
          </span>
          <span className="relative space-y-1">
            <span className="block text-xs font-black uppercase tracking-widest text-white/80">Open packs</span>
            <span className="block text-2xl font-black">Pack Store</span>
            <span className="block text-sm font-semibold text-white/85">
              {packsOnSale} pack{packsOnSale === 1 ? "" : "s"} on sale. Find rare cards for your collection.
            </span>
          </span>
          <span className="relative mt-4 flex items-center justify-between gap-2">
            <span className="rounded-full bg-black/25 px-3 py-1 text-xs font-black">
              🎟️ {packCredits} pack credit{packCredits === 1 ? "" : "s"}
            </span>
            <span className="rounded-xl bg-white px-3 py-2 text-sm font-black text-orange-600 shadow">Browse packs →</span>
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenPCredits}
          aria-label={`P-Credits: you have ${pCredits.toLocaleString()}. Buy more`}
          className="gx-tap group relative flex min-h-44 flex-col justify-between overflow-hidden rounded-3xl border border-emerald-500/40 bg-gradient-to-br from-zinc-900 via-zinc-950 to-black p-5 text-left text-white shadow-lg shadow-emerald-500/10 transition-transform hover:-translate-y-1 focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-400"
        >
          <span aria-hidden className="pointer-events-none absolute -right-6 -top-6 text-[7rem] leading-none opacity-20 transition-transform group-hover:-rotate-6 group-hover:scale-110">
            🪙
          </span>
          <span className="relative space-y-1">
            <span className="block text-xs font-black uppercase tracking-widest text-emerald-300">Top up</span>
            <span className="block text-2xl font-black">P-Credits</span>
            <span className="block text-sm font-semibold text-zinc-300">Buy P-Credits to spend on packs, challenges and the marketplace.</span>
          </span>
          <span className="relative mt-4 flex items-center justify-between gap-2">
            <span className="rounded-full bg-amber-500/20 px-3 py-1 text-xs font-black tabular-nums text-amber-300">
              🪙 {pCredits.toLocaleString()} P
            </span>
            <span className="rounded-xl bg-emerald-400 px-3 py-2 text-sm font-black text-black shadow">Buy P-Credits →</span>
          </span>
        </button>
      </div>
    </div>
  );
}
