"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function PaymentPending({ home }: { home: string }) {
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (attempt >= 5) return;
    const timer = setTimeout(() => {
      router.refresh();
      setAttempt(attempt + 1);
    }, 2500);
    return () => clearTimeout(timer);
  }, [attempt, router]);
  return (
    <section className="space-y-3 rounded-2xl border border-amber-400/60 p-5" role="status">
      <h2 className="font-bold">{attempt < 5 ? "Checking your payment…" : "Payment not yet confirmed"}</h2>
      <p>Don’t pay again. If you’ve been charged, ask the track team to check your payment.</p>
      <button className="font-bold underline" onClick={() => window.location.reload()}>Check again</button>
      <a className="ml-4 underline" href={home}>I cancelled payment</a>
    </section>
  );
}
