import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isDriftClashHost } from "@/lib/app-host";
import { getGearStock } from "@/actions/marketplace";
import { getMemberCarsForSelect } from "@/actions/calculator";
import { validSetup } from "@/lib/calculator";
import Link from "next/link";
import { GearCalculator } from "@/components/cars/GearCalculator";

export default async function CalculatorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = (await auth())?.user?.id;
  if (!userId) redirect("/auth/signin");
  const h = await headers();
  const gameOnly = isDriftClashHost(h.get("x-forwarded-host") ?? h.get("host"));
  const [cars, stock, q] = await Promise.all([
    getMemberCarsForSelect(userId),
    gameOnly ? undefined : getGearStock(),
    searchParams,
  ]);
  const shared = {
    spur: Number(q.spur),
    pinion: Number(q.pinion),
    internal: Number(q.internal),
    chassis: q.chassis ?? "",
  };
  const setup = validSetup(shared) ? shared : undefined;

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-4">
        <Link
          data-page-back
          href="/tuning"
          className="inline-flex items-center gap-1 text-sm font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <span>←</span> Tuning
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Final drive ratio calculator</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Compare gearing and save a setup to your car.
          </p>
        </div>

        <GearCalculator
          key={JSON.stringify(setup)}
          userId={userId}
          cars={cars.success ? cars.data : []}
          carError={!cars.success}
          stock={stock}
          shared={setup}
        />
      </div>
    </div>
  );
}
