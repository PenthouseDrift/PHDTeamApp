import { ReportHeader } from "@/components/admin/ReportHeader";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getMonthlyRevenue } from "@/actions/admin/activity";
import RevenueTableClient from "../RevenueTableClient";

export const dynamic = "force-dynamic";

export default async function AdminMonthlyRevenuePage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    redirect("/admin");
  }

  const report = await getMonthlyRevenue();

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      <div className="mx-auto max-w-6xl space-y-5">
        <ReportHeader href="/admin/activity/revenue/monthly">Open a month to see daily takings and attendance.</ReportHeader>

        {/* Monthly breakdown — click a month to see per-day takings */}
        <RevenueTableClient months={report.months} />

        <p className="text-[11px] text-zinc-400 dark:text-zinc-500 leading-relaxed">
          Revenue is derived from the activity log. Online figures come from
          in-app card purchases; cash figures come from in-person cash/card check-ins
          (day passes, rentals and cash memberships), priced against the current pricing
          config and any per-member discounts. Wallet redemptions are not counted again
          here because they were already recorded when the pass was purchased. The activity
          log retains the most recent ~5000 entries, so very old months may age out.
        </p>
      </div>
    </div>
  );
}
