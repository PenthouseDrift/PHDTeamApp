import { ReportHeader } from "@/components/admin/ReportHeader";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getFacilitatedPayoutReport } from "@/actions/phd-facilitated";
import { FacilitatedPayoutReportClient } from "@/components/marketplace/FacilitatedPayoutReportClient";

export const dynamic = "force-dynamic";

/**
 * Admin-only report of "Facilitated by PHD" sales — items members listed that
 * PHD sold on their behalf. Shows how much PHD owes each ORIGINAL OWNER so
 * payouts are clear and can be settled. Completely separate from the ASBO-RC
 * consignment report.
 */
export default async function AdminFacilitatedSalesPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    redirect("/admin");
  }

  const report = await getFacilitatedPayoutReport();

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <ReportHeader href="/admin/facilitated-sales">Pay each owner the amount shown for their sales. Mark the balance as settled after payment.</ReportHeader>

        {report ? (
          <FacilitatedPayoutReportClient report={report} />
        ) : (
          <div className="rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
            Unable to load the owner payouts report.
          </div>
        )}
      </div>
    </div>
  );
}
