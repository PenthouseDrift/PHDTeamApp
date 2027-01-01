import { ReportHeader } from "@/components/admin/ReportHeader";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getDriftClashReport } from "@/actions/admin/drift-clash-report";
import DriftClashReportClient from "./DriftClashReportClient";

export const dynamic = "force-dynamic";

export default async function AdminDriftClashReportPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    redirect("/admin");
  }

  const report = await getDriftClashReport();

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      <div className="mx-auto max-w-6xl space-y-5">
        <ReportHeader href="/admin/activity/drift-clash">P-Credit purchases by bundle and month.</ReportHeader>

        <DriftClashReportClient report={report} />

        <p className="text-[11px] text-zinc-400 dark:text-zinc-500 leading-relaxed">
          Money is P-Credit bundle sales, taken from the activity log (&quot;TCG Store&quot; purchases) at the amount actually paid. These
          sales are also counted in the Revenue report&apos;s Online column. P-Credits sold use today&apos;s bundle sizes, so a bundle whose size was
          changed later is counted at the new size. Months and days are UTC, matching Revenue. Spending P-Credits on packs, marketplace
          sales, quick sells, Clash rewards and challenges are not recorded with dates and amounts, so they are not in this report.
        </p>
      </div>
    </div>
  );
}
