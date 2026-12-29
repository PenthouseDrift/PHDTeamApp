import Link from "next/link";
import { redirect } from "next/navigation";
import { loadSetCards } from "@/lib/pack-config-store";
import { ID_PATTERN } from "@/lib/pack-styles";
import { auth } from "@/lib/auth";
import { listAdminCustomPrompts } from "@/actions/admin/custom-prompts";
import { listFeaturedCards, listFullArtCards } from "@/actions/admin/full-art-cards";
import { getStandardPackConfig } from "@/actions/admin/driftclash-packs";
import { listPackStyles } from "@/actions/admin/pack-styles";
import { listComingSoonItems } from "@/actions/admin/coming-soon";
import { DriftClashPacksAdmin } from "@/components/admin/driftclash/DriftClashPacksAdmin";
import { getTcgStoreConfig, listCustomPacks } from "@/tcg/storage";

export const dynamic = "force-dynamic";
// Drawing a style preview with AI runs under this route and can take a while.
export const maxDuration = 60;

export default async function DriftClashPacksPage({ searchParams }: { searchParams: Promise<{ cardId?: string | string[] }> }) {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") redirect("/admin");

  const { cardId } = await searchParams;
  const incomingId = typeof cardId === "string" && ID_PATTERN.test(cardId) ? cardId : undefined;
  const [standardConfig, styles, packs, savedPrompts, fullArtCards, legacyPullable, storeConfig, comingSoon] = await Promise.all([
    getStandardPackConfig(),
    listPackStyles(),
    listCustomPacks({ onlyLive: false }),
    listAdminCustomPrompts(),
    listFullArtCards(300),
    listFeaturedCards(),
    getTcgStoreConfig(),
    listComingSoonItems(),
  ]);

  // Direct links can reference a card older than the most recent 300.
  if (incomingId && !fullArtCards.some(c => c.id === incomingId)) {
    const olderCard = (await loadSetCards([incomingId])).get(incomingId);
    if (olderCard) fullArtCards.push(olderCard);
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="space-y-1">
        <Link
          data-page-back
          href="/admin/driftclash"
          className="inline-flex items-center gap-1 text-xs font-bold text-zinc-500 hover:text-amber-500"
        >
          ← Back to DriftClash
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black text-zinc-900 dark:text-zinc-100">Pack maker</h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">Choose a pack, set its odds and add cards to each rarity.</p>
          </div>
          <div className="flex gap-2 text-sm font-bold">
            <Link className="rounded-xl border border-zinc-300 px-4 py-3 dark:border-zinc-700" href="/admin/card-maker?tab=library">Card library</Link>
            <Link className="rounded-xl bg-amber-400 px-4 py-3 text-zinc-950" href="/admin/card-maker">Create card</Link>
          </div>
        </div>
      </div>
      <DriftClashPacksAdmin
        key={incomingId ?? "packs"}
        incomingId={incomingId}
        initialStandardConfig={standardConfig}
        initialStyles={styles}
        initialPacks={packs}
        initialComingSoon={comingSoon}
        savedPrompts={savedPrompts}
        fullArtCards={fullArtCards}
        legacyPullable={legacyPullable}
        standardPackPrice={storeConfig.standardPackPrice}
        standardPackSalePrice={storeConfig.standardPackSalePrice ?? null}
        standardPackInShop={storeConfig.standardPackEnabled !== false}
        pCreditBundles={storeConfig.pCreditBundles}
      />
    </div>
  );
}
