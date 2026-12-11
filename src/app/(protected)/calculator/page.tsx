"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";
import { GearCalculator } from "@/components/cars/GearCalculator";

export default function CalculatorPage() {
  const { data: session } = useSession();

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <Link data-page-back
          href="/tuning"
          className="inline-flex items-center gap-1 text-sm font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <span>←</span> Tuning
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
            Gear Ratio Calculator
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Calculate and save gear ratios for your car profiles.
          </p>
        </div>

        {session?.user?.id ? (
          <GearCalculator userId={session.user.id} />
        ) : (
          <p className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">Loading...</p>
        )}
      </div>
    </div>
  );
}
