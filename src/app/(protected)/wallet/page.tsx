import { PaymentPending } from "@/components/PaymentPending";
import { clearBuyerCheckout } from "@/lib/wallet-payment";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getWallet, addDayPasses, addRentalHours } from "@/actions/wallet";
import { getMembership } from "@/actions/membership";
import { getBuyerCheckout } from "@/lib/buyer-checkout";
import { logActivity } from "@/lib/activity";
import { processSuccessfulPaymentReference } from "@/lib/membership-activation";
import { redis } from "@/lib/redis";
import { parseDiscounts, priceFor } from "@/lib/pricing";
import { getDashboardVersion } from "@/lib/dashboard-pref";
import { WalletClient } from "./WalletClient";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{ passReturn?: string; checkout_id?: string }>;
}

export default async function WalletPage({ searchParams }: PageProps) {
  const session = await auth();

  if (!session?.user) {
    redirect("/auth/signin");
  }

  const userId = session.user.id;
  const params = await searchParams;

  // New-experience members use the Passes tab. A payment return still carries its
  // checkout_id through to Home, which verifies it and prompts check-in.
  if ((await getDashboardVersion(userId)) === "new") {
    if (params.passReturn) redirect(`/dashboard2?passReturn=${encodeURIComponent(params.passReturn)}`);
    redirect(
      params.checkout_id
        ? `/dashboard2?checkout_id=${encodeURIComponent(params.checkout_id)}`
        : "/dashboard2/passes"
    );
  }

  // Instant fallback verification when customer returns from SumUp checkout
  const returnedId = params.passReturn
    ? await redis.get<string>(`pass-return:${userId}:${params.passReturn}`)
    : null;
  let targetCheckoutId = returnedId || params.checkout_id;
  if (!targetCheckoutId) {
    targetCheckoutId = (await redis.get(`pending_wallet_checkout:${userId}`)) as string | undefined;
  }

  if (targetCheckoutId) {
    const checkout = await getBuyerCheckout(userId, targetCheckoutId);
    if (returnedId && (!checkout || checkout.status.toUpperCase() === "PENDING")) {
      return <PaymentPending home="/wallet" />;
    }
    // Uppercase the status before comparing: SumUp may return it in lower/mixed
    // case, and a case-sensitive check would silently skip crediting the wallet
    // (matches the handling in track-checkin).
    const statusUpper = (checkout?.status || "").toUpperCase();
    if (checkout && (statusUpper === "PAID" || statusUpper === "SUCCESSFUL")) {
      await processSuccessfulPaymentReference(checkout.checkout_reference, checkout.id);
      if (returnedId) await redis.del(`pass-return:${userId}:${params.passReturn}`);
      await clearBuyerCheckout(userId, checkout.id, "daypass");
    }
  }

  const [walletRes, membershipRes] = await Promise.all([
    getWallet(userId),
    getMembership(userId),
  ]);

  const wallet = walletRes.success
    ? walletRes.data
    : { userId, dayPasses: 0, rentalHours: 0, updatedAt: 0 };

  const membership = membershipRes.success ? membershipRes.data : null;

  async function handleTestAddBalance(itemType: "daypass" | "rental", quantity: number) {
    "use server";

    const session = await auth();
    if (!session?.user) redirect("/auth/signin");

    if (itemType === "daypass") {
      await addDayPasses(session.user.id, quantity);
    } else {
      await addRentalHours(session.user.id, quantity);
    }

    const memberData = await redis.hgetall(`member:${session.user.id}`);
    const nickname = (memberData?.nickname as string) || "";
    const displayName = nickname.trim() || session.user.name || "Member";

    await logActivity({
      type: "purchase",
      memberId: session.user.id,
      memberName: displayName,
      description: `[DEV MODE] Simulated ${quantity}x ${itemType === "daypass" ? "Day Pass" : "Rental Hours"}`,
      amount: 0,
      currency: "GBP",
      isDev: true,
    });
  }

  const memberData = await redis.hgetall(`member:${userId}`);
  const nickname = (memberData?.nickname as string) || "";
  const displayName = nickname.trim() || session.user.name || "Member";

  const discounts = parseDiscounts(memberData);
  const pricing = {
    membership: priceFor("membership", discounts.membership),
    daypass: priceFor("daypass", discounts.daypass),
    rental: priceFor("rental", discounts.rental),
  };

  return (
    <WalletClient
      userId={userId}
      userName={displayName}
      userRole={session.user.role}
      wallet={wallet}
      membership={membership}
      pricing={pricing}
      onTestAddBalance={process.env.NODE_ENV === "development" ? handleTestAddBalance : undefined}
    />
  );
}
