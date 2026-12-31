import { redis } from "@/lib/redis";
import { getCheckoutStatus } from "@/lib/sumup";
import { processSuccessfulPaymentReference } from "@/lib/membership-activation";
import { clearBuyerCheckout } from "@/lib/wallet-payment";

interface Metadata {
  memberId: string;
  itemType: string;
  checkoutReference: string;
  guestName?: string;
}

// An embedded payment has usually been credited by the time we navigate.
// Reuse the server receipt so a second SumUp request can't hide a paid pass.
export async function getBuyerCheckout(userId: string, id: string) {
  const raw = await redis.get<Metadata | string>(`checkout:${id}`);
  const meta: Metadata | null = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!meta || meta.memberId !== userId) return null;
  if (meta.itemType === "daypass" || meta.itemType === "rental") {
    const receipt = await redis.get(`payment:processed:${id}`);
    if (receipt === "wallet" || receipt === "checked-in") {
      return { id, status: "PAID", checkout_reference: meta.checkoutReference };
    }
  }
  const checkout = await getCheckoutStatus(id);
  return checkout?.id === id && checkout.checkout_reference === meta.checkoutReference ? checkout : null;
}

// A buyer may reopen Passes directly after closing the hosted payment page.
// Recover a missed notification before showing their balance or another buy button.
export async function recoverWalletPurchase(userId: string) {
  const id = await redis.get<string>(`pending_wallet_checkout:${userId}`);
  if (!id) return;
  const checkout = await getBuyerCheckout(userId, id);
  if (!checkout) return;
  const status = checkout.status.toUpperCase();
  if (status === "FAILED" || status === "EXPIRED") {
    await clearBuyerCheckout(userId, id, "daypass");
    return;
  }
  if (status !== "PAID" && status !== "SUCCESSFUL") return;
  const result = await processSuccessfulPaymentReference(checkout.checkout_reference, id);
  // Keep guest details available for the guest confirmation page.
  if (!result.guestName) await clearBuyerCheckout(userId, id, result.itemType);
}
