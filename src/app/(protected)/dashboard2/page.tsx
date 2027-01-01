import { PaymentPending } from "@/components/PaymentPending";
import { clearBuyerCheckout } from "@/lib/wallet-payment";
import Link from "next/link";
import { CardsPromo } from "@/components/dashboard2/CardsPromo";
import { auth } from "@/lib/auth";
import { getMemberHash } from "@/lib/dashboard-pref";
import { redis } from "@/lib/redis";
import { getMembership } from "@/actions/membership";
import { getWallet } from "@/actions/wallet";
import { parseDiscounts, priceFor, formatGBP, MEMBERSHIP_DURATION_DAYS } from "@/lib/pricing";
import { getRemainingDays, getMembershipProgress } from "@/lib/membership-utils";
import { isUserCheckedInToday, getSelfCheckInStatus } from "@/actions/admin/checkins";
import { getBuyerCheckout } from "@/lib/buyer-checkout";
import { processSuccessfulPaymentReference } from "@/lib/membership-activation";
import { getUpcomingEvents, getBulkEventRSVPs } from "@/actions/events";
import { getWishlistTotals } from "@/actions/asbo-rc-wishlist";
import { getAsboRcReport } from "@/actions/asbo-rc";
import { AsboRcReportsSummary } from "@/components/asbo-rc/AsboRcReportsSummary";
import { CheckInPanel } from "@/components/new-shell/CheckInPanel";
import { MembershipCard } from "@/components/new-shell/MembershipCard";
import type { Product } from "@/components/new-shell/useCheckoutFlow";
import { SessionBanner, pickNextEvent } from "@/components/dashboard2/EventCards";
import { Directory } from "@/components/navigation/Directory";
import { memberDirectory } from "@/lib/directory";
import { isOwnerEmail } from "@/lib/owner";
import { loadBattlePassConfig } from "@/tcg/battle-pass/store";
import { ShellIcon } from "@/components/new-shell/shell-icons";
import { getCardCredits } from "@/lib/card-credits";

export const dynamic = "force-dynamic";

const shortDate = (ts: number) =>
  new Date(ts).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/London",
  });

interface HomePageProps {
  searchParams: Promise<{ passReturn?: string; checkout_id?: string }>;
}

/**
 * Home for the new experience. One job: get the member on track.
 *
 *  1. If they've just come back from paying, verify + credit the payment (the
 *     idempotent finalizer) and show the result of their chosen check-in or top-up.
 *  2. Show the check-in panel (one big action when they own an entry, clear buy
 *     options when they don't).
 *  3. Show the next session and shortcuts to the rest of the app.
 * Everything else (cars, market, passes, menu) is one tap away in the shell.
 */
export default async function HomePage({ searchParams }: HomePageProps) {
  const session = await auth();
  if (!session?.user) return null;

  const userId = session.user.id;
  const isAsboRc = session.user.role === "asbo-rc";
  const params = await searchParams;

  // ── Return from payment: verify + credit, then ask them to check in ──────
  let justPaid: Product | null = null;
  let autoCheckedIn = false;
  let guestPaid: { name: string; type: "day_pass" | "rental" } | null = null;

  const returnedId = params.passReturn
    ? await redis.get<string>(`pass-return:${userId}:${params.passReturn}`)
    : null;
  let pendingId = returnedId || params.checkout_id;
  if (!pendingId) {
    // Both pointers in one command (this runs on every Home view).
    const [walletPending, checkoutPending] = await redis.mget<[string | null, string | null]>(
      `pending_wallet_checkout:${userId}`,
      `pending_checkout:${userId}`,
    );
    pendingId = walletPending || checkoutPending || undefined;
  }
  if (pendingId) {
    const checkout = await getBuyerCheckout(userId, pendingId);
    if (returnedId && (!checkout || checkout.status.toUpperCase() === "PENDING")) {
      return <PaymentPending home="/dashboard2" />;
    }
    const status = (checkout?.status || "").toUpperCase();
    if (checkout && (status === "PAID" || status === "SUCCESSFUL")) {
      const payRes = await processSuccessfulPaymentReference(checkout.checkout_reference, checkout.id);
      await clearBuyerCheckout(userId, checkout.id, payRes.itemType);
      if (returnedId) await redis.del(`pass-return:${userId}:${params.passReturn}`);

      const guestName = (payRes.guestName || "").trim().slice(0, 60);
      if (guestName && (payRes.itemType === "daypass" || payRes.itemType === "rental")) {
        guestPaid = { name: guestName, type: payRes.itemType === "rental" ? "rental" : "day_pass" };
      } else if (payRes.itemType === "membership" || payRes.itemType === "daypass" || payRes.itemType === "rental") {
        justPaid = payRes.itemType;
        autoCheckedIn = Boolean(payRes.autoCheckedIn);
      }
      // Marketplace payments share the pending_checkout key: they're finalised
      // above and have nothing to do with check-in, so no prompt for those.
    }
  }

  const [
    membershipRes,
    walletRes,
    memberData,
    alreadyCheckedIn,
    selfCheckInActive,
    upcomingEvents,
    asboRcReport,
    requests,
    battlePass,
  ] = await Promise.all([
    getMembership(userId),
    getWallet(userId),
    getMemberHash(userId),
    isUserCheckedInToday(userId),
    getSelfCheckInStatus(),
    // Cached for 60s inside getUpcomingEvents, so this adds no DB load per view.
    getUpcomingEvents(),
    isAsboRc ? getAsboRcReport() : Promise.resolve(null),
    isAsboRc ? getWishlistTotals() : Promise.resolve(null),
    loadBattlePassConfig(),
  ]);

  // Always trust the live Redis role (unless dev impersonation is active) so demoted moderators lose staff check-in immediately.
  const isImpersonating = Boolean((session.user as { realRole?: string }).realRole);
  const liveRole = isImpersonating ? session.user.role : (memberData?.role as string) || session.user.role;
  const isStaff = liveRole === "admin" || liveRole === "moderator";
  const isModerator = liveRole === "moderator";
  const featured = pickNextEvent(upcomingEvents);
  const [rsvps, cardCredits] = await Promise.all([
    getBulkEventRSVPs(featured ? [featured.eventId] : [], userId),
    getCardCredits(userId),
  ]);

  // getMembership already applies the dev "member with membership" tool.
  const membership = membershipRes.success ? membershipRes.data : null;
  const wallet = walletRes.success ? walletRes.data : { dayPasses: 0, rentalHours: 0 };
  const isActive = membership?.status === "active";
  const daysLeft = membership && isActive ? getRemainingDays(membership) : 0;

  const discounts = parseDiscounts(memberData);
  const prices = {
    daypass: formatGBP(priceFor("daypass", discounts.daypass).final),
    rental: formatGBP(priceFor("rental", discounts.rental).final),
    membership: formatGBP(priceFor("membership", discounts.membership).final),
  };

  const membershipState: "none" | "active" | "expired" = isActive ? "active" : membership ? "expired" : "none";
  const progress = membership && isActive ? getMembershipProgress(membership, MEMBERSHIP_DURATION_DAYS) : null;

  const nickname = ((memberData?.nickname as string) || "").trim();
  const firstName = nickname || session.user.name?.split(" ")[0] || "there";

  const statusLine = isStaff
    ? `${isModerator ? "Moderator" : "Admin"} · unlimited access`
    : isActive
      ? daysLeft === 0
        ? "Membership · last day today"
        : `Membership · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left`
      : "No active membership";

  // One component, two placements: inside the check-in card while the
  // membership is active, or as its own card to join / renew.
  const membershipCard = (embedded = false) => (
    <MembershipCard
      embedded={embedded}
      userId={userId}
      state={membershipState}
      daysLeft={daysLeft}
      percentLeft={progress?.percentLeft ?? 0}
      startedLabel={membership && isActive ? shortDate(membership.purchasedAt) : null}
      endsLabel={membership ? shortDate(membership.expiresAt) : null}
      membershipPrice={priceFor("membership", discounts.membership).final}
      daypassPrice={priceFor("daypass", discounts.daypass).final}
      membershipDays={MEMBERSHIP_DURATION_DAYS}
    />
  );
  const membershipActiveBlock = !isStaff && membershipState === "active" ? membershipCard(true) : undefined;

  const isOwner = liveRole === "admin" && isOwnerEmail(session.user.email);
  const sections = memberDirectory(liveRole, false, battlePass.enabled, isOwner);
  const pages = sections.flatMap((group) => group.items);
  const shortcuts = [
    "/dashboard2/guest",
    liveRole === "admin" ? "/liveries" : "/cars",
    "/cards?tab=store",
    "/marketplace",
  ];
  // The directory calls the marketplace link "Browse" (inside its Marketplace group); on the home page it needs its full name.
  const shortcutLabel: Record<string, string> = { "/marketplace": "Marketplace" };
  const sessionBanner = (
    <SessionBanner
      event={featured}
      rsvp={featured ? rsvps[featured.eventId] : undefined}
      checkInOpen={selfCheckInActive}
    />
  );
  const prioritiseCheckIn = selfCheckInActive || alreadyCheckedIn || Boolean(justPaid);

  // When staff check-in is closed, there is no check-in panel under the session.
  const compactStaffHome = isStaff && !prioritiseCheckIn;

  return (
    <div className="min-h-full bg-zinc-50 px-4 py-5 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl space-y-5 xl:max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-black tracking-tight sm:text-3xl">Hey {firstName}</h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{statusLine}</p>
          </div>
          {isStaff && (
            <Link
              href="/admin/check-in"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-400 px-3 text-sm font-bold text-black hover:bg-amber-300"
            >
              <ShellIcon name="checkin" className="size-5" />
              Check in a driver
            </Link>
          )}
        </header>

        <Directory sections={sections} searchOnly />

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] xl:gap-6">
          <div className="min-w-0 space-y-5">
            {/* A pass bought FOR A GUEST: ask the member to check the guest in now. */}
            {guestPaid && (
              <section className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 shadow-sm dark:border-emerald-500/40 dark:bg-emerald-950/30">
                <div className="flex items-start gap-3">
                  <span className="text-xl" aria-hidden>
                    ✅
                  </span>
                  <div>
                    <h2 className="text-base font-black text-emerald-900 dark:text-emerald-200">Payment received</h2>
                    <p className="text-sm font-medium text-emerald-800 dark:text-emerald-300">
                      Your {guestPaid.type === "rental" ? "rental hour" : "day pass"} for {guestPaid.name} is ready. Check
                      them in now.
                    </p>
                  </div>
                </div>
                <Link
                  href={`/dashboard2/guest?guestName=${encodeURIComponent(guestPaid.name)}&guestPassType=${guestPaid.type}`}
                  className="block rounded-xl bg-emerald-500 px-4 py-3 text-center text-sm font-black text-white transition-colors hover:bg-emerald-400"
                >
                  Check {guestPaid.name} in now
                </Link>
              </section>
            )}

            {!prioritiseCheckIn && sessionBanner}
            <CheckInPanel
              footer={membershipActiveBlock}
              userId={userId}
              userName={nickname || session.user.name || "Member"}
              isStaff={isStaff}
              selfCheckInActive={selfCheckInActive}
              alreadyCheckedIn={alreadyCheckedIn}
              isMembershipActive={Boolean(isActive)}
              membershipDaysLeft={daysLeft}
              dayPasses={wallet.dayPasses}
              rentalHours={wallet.rentalHours}
              prices={prices}
              justPaid={justPaid}
              autoCheckedIn={autoCheckedIn}
            />

            {prioritiseCheckIn && sessionBanner}

            {isAsboRc && asboRcReport && <AsboRcReportsSummary report={asboRcReport} requests={requests} detailHref="/asbo-rc" />}
          </div>
          <div className={compactStaffHome ? "contents" : "@container min-w-0 space-y-5"}>
            {alreadyCheckedIn && <CardsPromo credits={cardCredits} />}
            <nav aria-label="Shortcuts">
              <div className="flex items-center justify-between">
                <h2 className="font-bold">Shortcuts</h2>
                <Link
                  href="/dashboard2/menu"
                  className="py-3 text-sm font-semibold text-amber-700 hover:underline dark:text-amber-400"
                >
                  Full menu →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-2">
                {shortcuts.map((href) => {
                  const page = pages.find((item) => item.href === href);
                  if (!page) return null;
                  return (
                    <Link
                      key={href}
                      href={href}
                      prefetch={false}
                      className="club-panel group relative flex flex-col items-start gap-3 border border-zinc-200 bg-white p-4 text-sm font-bold transition-colors hover:border-amber-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-amber-400"
                    >
                      <span aria-hidden className="absolute right-4 top-3 text-base text-zinc-400 group-hover:text-amber-600">↗</span>
                      <ShellIcon name={page.icon} className="size-9 rounded-xl bg-amber-100 p-2 text-amber-900 dark:bg-amber-400/10 dark:text-amber-400" />
                      {shortcutLabel[href] ?? page.label}
                      {href === "/cards?tab=store" && cardCredits > 0 && (
                        <span className="text-xs font-medium">
                          {cardCredits} pack credit{cardCredits === 1 ? "" : "s"}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </nav>
            {!alreadyCheckedIn && (
              <div className={compactStaffHome ? "@container min-w-0 xl:col-start-1" : undefined}>
                <CardsPromo credits={cardCredits} />
              </div>
            )}

            {!isStaff && membershipState !== "active" && membershipCard()}
          </div>
        </div>
      </div>
    </div>
  );
}
