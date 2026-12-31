import { isMembershipActive as hasActiveMembership } from "@/lib/membership-utils";
import { PaymentPending } from "@/components/PaymentPending";
import { clearBuyerCheckout } from "@/lib/wallet-payment";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { redis } from "@/lib/redis";
import { isUserCheckedInToday, getSelfCheckInStatus } from "@/actions/admin/checkins";
import { performSelfCheckIn, performGuestSelfCheckIn } from "@/actions/self-checkin";
import { getBuyerCheckout } from "@/lib/buyer-checkout";
import { processSuccessfulPaymentReference } from "@/lib/membership-activation";
import { SelfCheckInClient } from "@/components/SelfCheckInClient";
import { getDashboardVersion } from "@/lib/dashboard-pref";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{ passReturn?: string; checkout_id?: string; checkout_reference?: string; autoCheckin?: string; guestName?: string; guestPassType?: string }>;
}

export default async function TrackCheckInPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/track-checkin");
  }

  const userId = session.user.id;
  const params = await searchParams;

  // /track-checkin is the printed QR-poster URL, so it must keep working. New-
  // experience members land on Home, where check-in lives. A payment return
  // keeps its checkout_id so Home can verify it.
  if ((await getDashboardVersion(userId)) === "new") {
    if (params.passReturn) redirect(`/dashboard2?passReturn=${encodeURIComponent(params.passReturn)}`);
    redirect(
      params.checkout_id
        ? `/dashboard2?checkout_id=${encodeURIComponent(params.checkout_id)}`
        : "/dashboard2"
    );
  }

  // 1. Case-insensitive Payment Verification on return from SumUp checkout
  const returnedId = params.passReturn
    ? await redis.get<string>(`pass-return:${userId}:${params.passReturn}`)
    : null;
  let targetCheckoutId = returnedId || params.checkout_id;
  if (!targetCheckoutId) {
    targetCheckoutId =
      ((await redis.get(`pending_wallet_checkout:${userId}`)) as string) ||
      ((await redis.get(`pending_checkout:${userId}`)) as string);
  }

  let autoCheckinMessage: string | null = null;

  if (targetCheckoutId) {
    const checkout = await getBuyerCheckout(userId, targetCheckoutId);
    if (returnedId && (!checkout || checkout.status.toUpperCase() === "PENDING")) {
      return <PaymentPending home="/track-checkin" />;
    }
    const statusUpper = (checkout?.status || "").toUpperCase();

    if (checkout && (statusUpper === "PAID" || statusUpper === "SUCCESSFUL")) {
      const payRes = await processSuccessfulPaymentReference(
        checkout.checkout_reference,
        checkout.id
      );

      await clearBuyerCheckout(userId, checkout.id, payRes.itemType);
      if (returnedId) await redis.del(`pass-return:${userId}:${params.passReturn}`);

      const targetGuestName = payRes.guestName;

      if (targetGuestName?.trim()) {
        const guestMethod: "day_pass" | "rental" =
          payRes.itemType === "rental" ? "rental" : "day_pass";

        const guestCheckinRes = await performGuestSelfCheckIn(
          userId,
          targetGuestName.trim(),
          guestMethod,
          true
        );
        if (guestCheckinRes.success) {
          autoCheckinMessage = `Payment Received via SumUp! ${guestCheckinRes.data.message}`;
        } else {
          autoCheckinMessage = `Payment Received via SumUp! Pass added to wallet. (${guestCheckinRes.error})`;
        }
      } else if (payRes.itemType === "membership" && params.autoCheckin === "membership") {
        const result = await performSelfCheckIn(userId, "membership", true);
        autoCheckinMessage = result.success ? result.data.message : `Membership activated. ${result.error}`;
      } else if (payRes.itemType === "daypass" || payRes.itemType === "rental") {
        autoCheckinMessage = payRes.autoCheckedIn
          ? "Payment received. You’re checked in!"
          : "Payment received. Your purchase is in your wallet.";
      }
    }
  }

  const [memberData, membershipData, walletData, alreadyCheckedIn, selfCheckinActive] = await Promise.all([
    redis.hgetall(`member:${userId}`),
    redis.hgetall(`membership:${userId}`),
    redis.hgetall(`wallet:${userId}`),
    isUserCheckedInToday(userId),
    getSelfCheckInStatus(),
  ]);

  const userName =
    (memberData?.nickname as string)?.trim() ||
    (memberData?.name as string) ||
    session.user.name ||
    "Racer";

  const isMembershipActive =
    membershipData && hasActiveMembership({ expiresAt: Number(membershipData.expiresAt) });
  const membershipExpiresAt = membershipData
    ? Number(membershipData.expiresAt)
    : null;

  const dayPasses = Math.max(0, Number(walletData?.dayPasses) || 0);
  const rentalHours = Math.max(0, Number(walletData?.rentalHours) || 0);

  return (
    <div className="p-4 sm:p-6 max-w-xl mx-auto space-y-6">
      {autoCheckinMessage && (
        <div className="rounded-xl p-4 text-sm font-bold bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 text-emerald-800 dark:text-emerald-200 shadow-sm flex items-center gap-2">
          <span className="text-xl">✅</span>
          <span>{autoCheckinMessage}</span>
        </div>
      )}
      
      {!selfCheckinActive && !alreadyCheckedIn ? (
        <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 text-center flex flex-col items-center justify-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 mb-2">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-zinc-100">
            Check-In Closed
          </h2>
          <p className="text-sm text-zinc-500 max-w-sm">
            Self check-in is currently closed. If there is a track event today, please see an admin at the track entrance to scan your QR code.
          </p>
        </div>
      ) : (
        <SelfCheckInClient
          userId={userId}
          userName={userName}
          isMembershipActive={Boolean(isMembershipActive)}
          membershipExpiresAt={membershipExpiresAt}
          dayPasses={dayPasses}
          rentalHours={rentalHours}
          alreadyCheckedIn={alreadyCheckedIn}
        />
      )}
    </div>
  );
}
