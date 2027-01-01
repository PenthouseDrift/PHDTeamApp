import { ReportHeader } from "@/components/admin/ReportHeader";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getCheckInsByDate } from "@/actions/admin/checkins";
import { CheckInHistory } from "@/components/admin/CheckInHistory";
import { excludeAdminCheckIns } from "@/lib/checkin-stats";

export const dynamic = "force-dynamic";

export default async function CheckInHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const session = await auth();
  if (session?.user?.role !== "admin") redirect("/admin");
  const params = await searchParams;
  const selectedDate = params.date || new Date().toISOString().split("T")[0];
  const checkIns = await getCheckInsByDate(selectedDate);
  // Admins are auto checked in, so the headline total leaves them out (they stay in the list).
  const attendeeCount = (await excludeAdminCheckIns(checkIns)).length;

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-5">
      <ReportHeader href="/admin/history">Choose a date to see who was at the track.</ReportHeader>
      <CheckInHistory checkIns={checkIns} attendeeCount={attendeeCount} selectedDate={selectedDate} />
    </div>
  );
}
