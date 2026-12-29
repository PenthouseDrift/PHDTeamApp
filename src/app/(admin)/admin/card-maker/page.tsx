import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { listSavedCards } from "@/actions/admin/cards";
import { listFeaturedCards, listFullArtCards } from "@/actions/admin/full-art-cards";
import { CardMakerTabs, type CardMakerTabKind } from "@/components/cards/CardMakerTabs";
import { getClashGameCardsConfig } from "@/tcg/storage";

export const dynamic = "force-dynamic";
// The AI art server action runs under this route, and image generation can take a while.
export const maxDuration = 60;

interface CardMakerPageProps {
  searchParams: Promise<{ tab?: string }>;
}

export default async function CardMakerPage({ searchParams }: CardMakerPageProps) {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") redirect("/admin");

  const [params, originalSaved, fullArtSaved, featured, clashCardsConfig] = await Promise.all([
    searchParams,
    listSavedCards(),
    listFullArtCards(300),
    listFeaturedCards(),
    getClashGameCardsConfig(),
  ]);

  if (params.tab === "packs") redirect("/admin/driftclash/packs");
  const initialTab: CardMakerTabKind =
    params.tab === "clash-cards"
      ? "clash-cards"
      : params.tab === "challenges"
      ? "challenges"
      : params.tab === "original"
      ? "original"
      : "full-art";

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
        <h1 className="text-2xl font-black text-zinc-900 dark:text-zinc-100">
          Card studio
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Choose a car, design a card and add the saved print to a pack.
        </p>
      </div>
      <CardMakerTabs
        initialTab={initialTab}
        openLibrary={params.tab === "library"}
        initialFullArtSaved={fullArtSaved}
        initialOriginalSaved={originalSaved}
        initialFeatured={featured}
        initialClashCardsConfig={clashCardsConfig}
      />
    </div>
  );
}
