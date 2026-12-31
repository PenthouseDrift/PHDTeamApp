const SUMUP_API = "https://api.sumup.com/v0.1";

interface CreateCheckoutParams {
  memberId: string;
  amount: number;
  currency: string;
  description: string;
  returnUrl: string;
}

export interface CheckoutResponse {
  id: string;
  checkout_reference: string;
  amount: number;
  currency: string;
  status: string;
  hosted_checkout_url?: string;
}

export async function createCheckout(
  params: CreateCheckoutParams
): Promise<CheckoutResponse> {
  const apiKey = process.env.SUMUP_API_KEY;
  const merchantCode = process.env.SUMUP_MERCHANT_CODE;

  if (!apiKey) {
    throw new Error("Missing SUMUP_API_KEY environment variable");
  }
  if (!merchantCode) {
    throw new Error("Missing SUMUP_MERCHANT_CODE environment variable");
  }

  // Preserve underscores and hyphens in cleanId for reference parsing
  const cleanId = params.memberId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48);
  const checkoutRef = `phd_${cleanId}_${Date.now()}`;

  // Sanitise the description: some payment methods (e.g. Google Pay) derive a
  // statement descriptor from it and reject characters like parentheses or
  // non-ASCII. Keep it to a safe, short set of characters. The user ID is NOT
  // included here — it lives in checkout_reference for reconciliation.
  const safeDescription = params.description
    .replace(/[^a-zA-Z0-9 .,'&#-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);

  // SumUp distinguishes two URLs:
  //   redirect_url — where the BROWSER is sent back after payment (UX only).
  //   return_url   — the SERVER-TO-SERVER webhook SumUp POSTs on status change.
  // There is no dashboard webhook registration for Checkouts: you subscribe by
  // passing return_url here. Without it SumUp has nowhere to send the webhook,
  // so payments are only recorded when the buyer returns — the cause of missed
  // "paid but not recorded" orders. Build it from the app's public URL.
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  const callback = process.env.SUMUP_WEBHOOK_URL || (appUrl && new URL("/api/webhooks/sumup", appUrl).href);
  // SumUp cannot reach localhost. Never send a production buyer to a payment
  // page with no usable server callback configured.
  const webhookUrl = callback && new URL(callback);
  const publicCallback = webhookUrl && webhookUrl.protocol === "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(webhookUrl.hostname);
  if (!publicCallback && process.env.NODE_ENV === "production") {
    throw new Error("Set a public HTTPS SumUp webhook URL before accepting payments.");
  }

  const payload: Record<string, unknown> = {
    checkout_reference: checkoutRef,
    amount: Number(params.amount.toFixed(2)),
    currency: params.currency.toUpperCase(),
    description: safeDescription,
    merchant_code: merchantCode,
    redirect_url: params.returnUrl,
    ...(publicCallback ? { return_url: webhookUrl.href } : {}),
    hosted_checkout: {
      enabled: true,
    },
  };

  const response = await fetch(`${SUMUP_API}/checkouts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error("SumUp createCheckout API Error:", response.status, errorText);
    throw new Error(`SumUp API Error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  return data;
}

export async function getCheckoutStatus(
  checkoutId: string
): Promise<CheckoutResponse | null> {
  try {
    const apiKey = process.env.SUMUP_API_KEY;
    if (!apiKey) return null;

    const response = await fetch(`${SUMUP_API}/checkouts/${checkoutId}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    return response.json();
  } catch (err) {
    console.error("getCheckoutStatus error:", err);
    return null;
  }
}
