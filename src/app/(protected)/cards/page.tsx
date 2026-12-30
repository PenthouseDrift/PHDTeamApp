import { DriftRush } from "@/tcg/tandem/DriftRush";
import { SmokeShow } from "@/tcg/tandem/SmokeShow";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isDriftClashHost } from "@/lib/app-host";
import { getCardCredits } from "@/lib/card-credits";
import { listMyCards } from "@/actions/member-cards";
import { getMemberCars } from "@/actions/cars";
import { redis } from "@/lib/redis";
import { getComingSoonCards } from "@/lib/coming-soon-store";
import { getCheckoutStatus } from "@/lib/sumup";
import { processSuccessfulPaymentReference } from "@/lib/membership-activation";
import { getPlayerClashStats, hasClashEarlyAccess } from "@/tcg/clash";
import {
  getFeaturedShowcaseCards,
  getPCredits,
  getTcgStoreConfig,
  listActiveMarketListings,
  listLiveCustomPacks,
  withoutOdds,
} from "@/tcg/storage";
import { PrivateKnockout } from "@/tcg/tandem/PrivateKnockout";
import { TcgApp } from "@/tcg/components/TcgApp";
import { standardPackAllowsCardCredits } from "@/lib/pack-config-store";
import { listTandemClashChallengesAction } from "@/tcg/challenges-actions";
import { getUnseenReceived } from "@/tcg/trade-store";
import { loadBattlePassView } from "@/tcg/battle-pass/store";
import { loadXpGiftView } from "@/tcg/xp-gift-store";
import { getAceCardIds } from "@/lib/ace-cards-store";
import { syncSnapshotFromCards } from "@/tcg/leaderboard";
import { dedupeDataImages } from "@/lib/card-images";
import { dailyGiftTakenToday } from "@/tcg/daily-gift-store";
import { loadRushTopToday } from "@/tcg/minigames/rush-board";
import type { TcgTab } from "@/tcg/types";

export const dynamic = "force-dynamic";
// A newly opened card can be re-rolled from the large view, which draws new art and can take a while.
export const maxDuration = 60;

interface CardsPageProps {
  searchParams: Promise<{ tab?: string; checkout_id?: string }>;
}

const VALID_TABS: TcgTab[] = [
  "home",
  "shop",
  "play",
  "drift-pro",
  "tandem",
  "clash",
  "campaign",
  "collection",
  "album",
  "garage",
  "store",
  "marketplace",
  "p-credits",
  "battle-pass",
  "leaderboard",
];

export default async function CardsPage({ searchParams }: CardsPageProps) {
  const session = await auth();
  if (!session?.user) redirect("/auth/signin");

  const userId = session.user.id;
  const params = await searchParams;
  const allowRush = session.user.email?.trim().toLowerCase() === "ashleysmth791@gmail.com";
  if (params.tab === "drift-rush") {
    if (!allowRush) redirect("/cards?tab=play");
    return <DriftRush key={userId} userId={userId} cards={await listMyCards()} />;
  }
  if (params.tab === "smoke-show") {
    if (!allowRush) redirect("/cards?tab=play");
    return <SmokeShow key={userId} userId={userId} cards={await listMyCards()} />;
  }
  // On the game-only Drift Clash host the page has no track app around it, so the game trims duplicated chrome.
  const requestHeaders = await headers();
  const gameOnly = isDriftClashHost(requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"));
  // The game's Garage tab is only in the game-only app. In the main app the garage is its own page.
  if (params.tab === "garage" && !gameOnly) redirect("/cars");

  // Verify any returning or pending SumUp P-Credits checkout immediately
  let checkoutConfirmed = false;
  let targetCheckoutId = params.checkout_id;
  if (!targetCheckoutId) {
    targetCheckoutId = (await redis.get(`pending_pcredits_checkout:${userId}`)) as
      | string
      | undefined;
  }

  if (targetCheckoutId) {
    try {
      const checkout = await getCheckoutStatus(targetCheckoutId);
      const statusUpper = (checkout?.status || "").toUpperCase();
      if (checkout && (statusUpper === "PAID" || statusUpper === "SUCCESSFUL")) {
        await processSuccessfulPaymentReference(
          checkout.checkout_reference || "",
          checkout.id || targetCheckoutId,
          Number(checkout.amount) || 0,
          checkout.currency || "GBP"
        );
        await redis.del(`pending_pcredits_checkout:${userId}`);
        checkoutConfirmed = true;
      }
    } catch (e) {
      console.error("[driftClash] P-Credits checkout return verification failed:", e);
    }
  }

  const [
    cards,
    packCredits,
    pCredits,
    storeConfig,
    customPacks,
    listings,
    clashStats,
    hasEarlyAccess,
    challengeData,
    rareCards,
    comingSoon,
    standardAllowsCardCredits,
    unseenReceived,
    battlePass,
    xpGift,
    aceCardIds,
    garage,
    dailyGiftTaken,
    rushTop,
  ] = await Promise.all([
    listMyCards(),
    getCardCredits(userId),
    getPCredits(userId),
    getTcgStoreConfig(),
    listLiveCustomPacks(),
    listActiveMarketListings(),
    getPlayerClashStats(userId),
    hasClashEarlyAccess(userId, session.user.role),
    listTandemClashChallengesAction(),
    getFeaturedShowcaseCards(12),
    getComingSoonCards(),
    standardPackAllowsCardCredits(),
    getUnseenReceived(userId),
    loadBattlePassView(userId),
    loadXpGiftView(userId),
    getAceCardIds(userId),
    // The member's own RC cars, for the garage section on Home (and the Garage tab in the game-only app).
    getMemberCars(userId),
    // Home shows the daily gift and the best Pit Lane Rush run today. They ride along with the rest of the page's reads (one
    // batched request) instead of costing a request each from the browser.
    dailyGiftTakenToday(userId).catch(() => false),
    loadRushTopToday().catch(() => null),
  ]);
  const isAdmin = session.user.role === "admin";

  // Keep this member's line on the Hall of Fame right, for free: their cards are already in hand, so one small read compares them
  // with what the board holds, and a write happens only if something changed. This is what repairs the board for anyone who
  // plays, whatever changed their cards.
  try {
    await syncSnapshotFromCards(userId, cards);
  } catch (error) {
    console.error("[cards] could not update the Hall of Fame summary:", error);
  }

  // Repair kits and Crew cards carry a picture of a few KB each, and most are copies of the same few. Send each picture once.
  const { cards: slimCards, images: cardImages } = dedupeDataImages(cards);
  // The Pack Store and Home only need a pack's first card (for its picture) up front; the full list is read when a pack is opened.
  const slimPacks = customPacks.map(withoutOdds).map((p) => ({ ...p, setList: p.setList.slice(0, 1) }));

  // ?tab=clash opens Tandem Clash itself. The Play page (?tab=play) lists it with the other game modes.
  const requestedTab = params.tab as TcgTab | undefined;
  const initialTab: TcgTab =
    requestedTab && VALID_TABS.includes(requestedTab)
      ? requestedTab
      : checkoutConfirmed
        ? "p-credits"
        : "home";

  return (
    <div className="min-h-full bg-zinc-100 px-2.5 py-2.5 dark:bg-zinc-950 sm:px-6 sm:py-5 lg:px-8">
      <div className="mx-auto max-w-6xl 2xl:max-w-7xl">
        <TcgApp
          userId={userId}
          allowRush={allowRush}
          knockoutSlot={session.user.email?.trim().toLowerCase() === "ashleysmth791@gmail.com" ? <PrivateKnockout /> : null}
          isAdmin={session.user.role === "admin"}
          initialTab={initialTab}
          initialCards={slimCards}
          initialCardImages={cardImages}
          initialPackCredits={packCredits}
          initialPCredits={pCredits}
          initialStandardPackPrice={storeConfig.standardPackPrice}
          initialStandardPackSalePrice={storeConfig.standardPackSalePrice ?? null}
          initialStandardAllowsCardCredits={standardAllowsCardCredits}
          initialStandardPackEnabled={storeConfig.standardPackEnabled !== false}
          initialPCreditBundles={storeConfig.pCreditBundles}
          initialCustomPacks={slimPacks}
          initialListings={listings}
          initialClashStats={clashStats}
          initialDailyGiftTaken={dailyGiftTaken}
          initialRushTop={rushTop}
          hasEarlyAccess={hasEarlyAccess}
          initialChallenges={challengeData.success ? challengeData.data.challenges : []}
          initialCompletedChallengeIds={challengeData.success ? challengeData.data.completedIds : []}
          initialRareCards={rareCards}
          initialComingSoon={comingSoon}
          checkoutConfirmed={checkoutConfirmed}
          gameOnly={gameOnly}
          initialReceived={unseenReceived}
          battlePassOpen={battlePass.enabled || isAdmin}
          initialBattlePass={battlePass}
          initialXpGift={xpGift}
          initialAceCardIds={aceCardIds}
          initialGarageCars={garage.success ? garage.data : []}
        />
      </div>
    </div>
  );
}
