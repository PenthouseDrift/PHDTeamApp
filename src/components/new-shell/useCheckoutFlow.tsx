"use client";

import { useState } from "react";
import { createWalletCheckout } from "@/actions/wallet";
import { createMembershipCheckout } from "@/actions/membership";
import { EmbeddedCheckout } from "@/components/marketplace/EmbeddedCheckout";

/**
 * One checkout flow for the whole new experience (Home's buy options and the
 * Passes page share it). Handles hosted-redirect vs the embedded SumUp widget
 * (NEXT_PUBLIC_SUMUP_EMBEDDED), and always returns the member to Home, which
 * verifies the payment and shows the check-in or wallet status.
 */

const EMBEDDED = process.env.NEXT_PUBLIC_SUMUP_EMBEDDED !== "false";

export type Product = "membership" | "daypass" | "rental";

interface EmbeddedState {
  checkoutId: string;
  amount: number;
  currency: string;
  email?: string;
  /** SumUp's own page for this checkout, which Apple Pay and Google Pay open. */
  url?: string;
  label: string;
  passDestination?: string;
}

function labelFor(product: Product, qty: number): string {
  if (product === "membership") return "Membership";
  const one = product === "daypass" ? "Day pass" : "Rental hour";
  const many = product === "daypass" ? "day passes" : "rental hours";
  return qty === 1 ? one : `${qty} ${many}`;
}

export function useCheckoutFlow(userId: string, destination = "/dashboard2") {
  const [busy, setBusy] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [embedded, setEmbedded] = useState<EmbeddedState | null>(null);

  async function start(product: Product, quantity = 1, checkInNow = false, guestName?: string) {
    setError(null);
    setBusy(product);
    try {
      // Home also handles hosted checkout returns.
      const returnUrl = new URL(destination, window.location.origin).href;
      const res =
        product === "membership"
          ? await createMembershipCheckout(userId, returnUrl)
          : await createWalletCheckout(userId, product, quantity, returnUrl, guestName, checkInNow);

      if (!res.success) {
        setError(res.error || "We couldn't start the payment. Please try again.");
        return;
      }
      if (EMBEDDED) {
        setEmbedded({
          checkoutId: res.data.checkoutId,
          amount: res.data.amount,
          currency: res.data.currency,
          email: res.data.email,
          url: res.data.url,
          passDestination: "returnId" in res.data ? `${destination}?passReturn=${res.data.returnId}` : undefined,
          label: labelFor(product, quantity) + (checkInNow ? " & check in" : ""),
        });
      } else {
        window.location.href = res.data.url;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment checkout error");
    } finally {
      setBusy(null);
    }
  }

  /** Render this once in the component using the hook (null unless embedded). */
  const overlay = embedded ? (
    <EmbeddedCheckout
      checkoutId={embedded.checkoutId}
      amount={embedded.amount}
      currency={embedded.currency}
      email={embedded.email}
      hostedUrl={embedded.url}
      onCancel={() => setEmbedded(null)}
      label={embedded.label}
      successTitle="Payment received"
      successBody={(_ref, auto) =>
        auto
          ? "You're all set, and you've been checked in automatically. Enjoy your session."
          : "Your purchase is ready. Go to Home to check your status or check in when the track opens."
      }
      autoReturn={Boolean(embedded.passDestination)}
      doneHref={embedded.passDestination ?? destination}
      doneLabel="Go to Home"
      autoDoneLabel="Continue"
    />
  ) : null;

  return { start, busy, error, overlay };
}
