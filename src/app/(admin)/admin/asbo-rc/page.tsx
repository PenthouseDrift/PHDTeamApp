import { ReportHeader } from "@/components/admin/ReportHeader";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getAsboRcReport } from "@/actions/asbo-rc";
import { getWishlist } from "@/actions/asbo-rc-wishlist";
import { AsboRcReportClient } from "@/components/asbo-rc/AsboRcReportClient";
import { AsboRcWishlist } from "@/components/asbo-rc/AsboRcWishlist";

export const dynamic = "force-dynamic";

export default async function AdminAsboRcPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    redirect("/admin");
  }

  const [report, wishlist] = await Promise.all([getAsboRcReport(), getWishlist()]);

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <ReportHeader href="/admin/asbo-rc">Penthouse Drift keeps 7% of each sale. Pay ASBO-RC the remaining 93%, then mark the items as paid.</ReportHeader>

        {/* What customers have asked for, above the report. */}
        <AsboRcWishlist items={wishlist} />

        {report ? (
          <AsboRcReportClient report={report} />
        ) : (
          <div className="rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
            Unable to load the ASBO-RC report.
          </div>
        )}
      </div>
    </div>
  );
}
