import { customCover } from "@/tcg/pack-display";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getMemberCars } from "@/actions/cars";
import { getMemberHash } from "@/lib/dashboard-pref";
import { getCardCredits } from "@/lib/card-credits";
import { listMyCards } from "@/actions/member-cards";
import { getMemberSpecSheets } from "@/actions/spec-sheets";
import { getCommunityChassis, getMergedPartCategories } from "@/actions/custom-parts";
import { CardPackWizard } from "@/components/member-cards/CardPackWizard";
import { redis } from "@/lib/redis";
import { MEMBER_CARD_ID_PATTERN } from "@/lib/member-card-store";
import { getPCredits, getTcgStoreConfig, hydrateCustomPacks, isStandardPackInShop, parseCustomPack, tcgCustomPackKey } from "@/tcg/storage";
import { getEffectivePrice } from "@/tcg/config";
import { standardPackAllowsCardCredits } from "@/lib/pack-config-store";

export const dynamic = "force-dynamic";
// Drawing the card with AI runs under this route and can take a while.
export const maxDuration = 60;

export default async function NewCardPage({ searchParams }: { searchParams: Promise<{ pack?: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/auth/signin");
  const userId = session.user.id;

  // /cards/new?pack=<id> opens a store pack that needs a car, instead of a Standard Pack.
  const { pack: packParam } = await searchParams;
  let customPack:
    | { id: string; name: string; cover: ReturnType<typeof customCover>; price: number; pCredits: number; allowCardCredits: boolean; cardCredits: number }
    | undefined;
  if (packParam) {
    const raw = MEMBER_CARD_ID_PATTERN.test(packParam) ? parseCustomPack(await redis.get(tcgCustomPackKey(packParam))) : null;
    const [pack] = raw && raw.status === "live" && raw.purchasable !== false ? await hydrateCustomPacks([raw]) : [];
    if (!pack?.config || !pack.needsGeneration) redirect("/cards");
    customPack = {
      id: pack.id,
      name: pack.name,
      cover: customCover(pack),
      price: getEffectivePrice(pack.price, pack.salePrice),
      pCredits: await getPCredits(userId),
      allowCardCredits: pack.allowCardCredits === true,
      cardCredits: await getCardCredits(userId),
    };
  }

  // The Standard Pack has been removed from the shop: there is no wizard for it, so go to the Pack Store.
  if (!customPack && !(await isStandardPackInShop())) redirect("/cards?tab=store");

    // A Standard Pack: its price and the member's P-Credits, so the member can buy another one when their pack credits run out.
  // With pack credit opening switched off for the Standard Pack, it is paid for in P-Credits when it is opened.
  const standardPack = customPack
    ? undefined
    : await Promise.all([getTcgStoreConfig(), getPCredits(userId), standardPackAllowsCardCredits()]).then(
        ([store, pCredits, allowCardCredits]) => ({
          price: getEffectivePrice(store.standardPackPrice, store.standardPackSalePrice),
          pCredits,
          allowCardCredits,
        })
      );
  const standardPaidInPCredits = standardPack?.allowCardCredits === false;

  const [hash, carsResult, credits, myCards, initialSpecSheets, partCategories, communityChassis] = await Promise.all([
    getMemberHash(userId),
    getMemberCars(userId),
    getCardCredits(userId),
    listMyCards(),
    getMemberSpecSheets(userId),
    getMergedPartCategories(),
    getCommunityChassis(),
  ]);
  const nickname = typeof hash?.nickname === "string" ? hash.nickname.trim() : "";
  const accountName = session.user.name?.trim() ?? "";
  const defaultName = nickname || accountName;
  // Other names to tap: nickname, full account name, first name.
  const nameOptions = [...new Set([nickname, accountName, accountName.split(/\s+/)[0] ?? ""].filter((n) => n && n.length <= 30))];
  // Teams from this member's earlier cards, newest first.
  const recentTeams = [...new Set(myCards.map((c) => c.team).filter(Boolean))].slice(0, 4);
  const cars = (carsResult.success ? carsResult.data : []).map((c) => ({
    carId: c.carId,
    name: c.name,
    chassis: c.chassis ?? "",
    images: c.images,
    parts: c.parts,
  }));

  return (
    <div className="min-h-full bg-zinc-50 px-4 py-6 dark:bg-zinc-950 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-1">
          <Link data-page-back href="/cards" className="inline-flex items-center gap-1 text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">
            ← My cards
          </Link>
          <h1 className="text-2xl font-black text-zinc-900 dark:text-zinc-100">
            {customPack ? `Open ${customPack.name}` : "Open a card pack"}
          </h1>
          {customPack ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              This pack costs {customPack.price.toLocaleString()} P-Credits. You have {customPack.pCredits.toLocaleString()}.
              Choose your car, or let the pack use community cars.
            </p>
          ) : standardPack && standardPaidInPCredits ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              The Standard Pack costs {standardPack.price.toLocaleString()} P-Credits. You have {standardPack.pCredits.toLocaleString()}.
            </p>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              You have {credits} pack credit{credits === 1 ? "" : "s"}. Earn 1 each time you check in at the track, or 2 with a membership.
            </p>
          )}
        </div>
        <CardPackWizard
          userId={userId}
          defaultName={defaultName}
          nameOptions={nameOptions}
          recentTeams={recentTeams}
          cars={cars}
          // A store pack is paid for with P-Credits when it is opened, so it never needs a pack credit.
          initialCredits={customPack ? 1 : credits}
          customPack={customPack}
          standardPack={standardPack}
          initialSpecSheets={initialSpecSheets}
          partCategories={partCategories}
          communityChassis={communityChassis}
        />
      </div>
    </div>
  );
}
