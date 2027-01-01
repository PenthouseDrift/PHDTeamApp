import { ReportHeader } from "@/components/admin/ReportHeader";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getRecentActivity } from "@/actions/admin/activity";
import ActivityTableClient from "./ActivityTableClient";

export const dynamic = "force-dynamic";

export default async function AdminActivityPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    redirect("/admin");
  }

  // Fetch the latest 2000 activities using the heavily cached action
  const recentActivity = await getRecentActivity();

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      <div className="mx-auto max-w-6xl space-y-5">
        
        <ReportHeader href="/admin/activity/log">Search recent purchases and check-ins, or filter by payment status.</ReportHeader>

        {/* Client Table with Search & Pagination */}
        <ActivityTableClient initialData={recentActivity} />

      </div>
    </div>
  );
}
