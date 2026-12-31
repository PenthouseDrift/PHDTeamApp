import { revalidatePath } from "next/cache";
import { redis } from "@/lib/redis";
import { processSuccessfulPaymentReference } from "@/lib/membership-activation";
import { getCheckoutStatus } from "@/lib/sumup";

const acknowledged = () => new Response(null, { status: 204 });
const retry = () => new Response(null, { status: 503 });

// A buyer can close SumUp without ever returning. Acknowledge a paid event
// only after writing the purchase. A transient error must trigger redelivery.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const id = body?.checkout_id || body?.id;
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return acknowledged();

  try {
    // An early notification can beat the checkout metadata write. Don't
    // reconstruct a wallet purchase from a truncated reference or lose guest intent.
    const raw = await redis.get<{ checkoutReference?: string } | string>(`checkout:${id}`);
    if (!raw) return retry();
    const meta = typeof raw === "string" ? JSON.parse(raw) : raw;
    const checkout = await getCheckoutStatus(id);
    if (!checkout || checkout.id !== id || checkout.checkout_reference !== meta.checkoutReference) return retry();

    const status = checkout.status.toUpperCase();
    if (status === "EXPIRED" || status === "FAILED") return acknowledged();
    if (status !== "PAID" && status !== "SUCCESSFUL") return retry();

    await processSuccessfulPaymentReference(checkout.checkout_reference, id, checkout.amount, checkout.currency);
  } catch (error) {
    console.error("SumUp payment processing failed", id, error);
    return retry();
  }

  for (const path of [
    "/dashboard", "/dashboard2", "/dashboard2/passes", "/track-checkin", "/wallet",
    "/cards", "/membership", "/orders", "/admin/members", "/admin/activity", "/admin/click-collect",
  ]) revalidatePath(path);
  return acknowledged();
}
