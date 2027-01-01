import { ReportHeader } from "@/components/admin/ReportHeader";
import { ShellIcon } from "@/components/new-shell/shell-icons";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getDailyRevenue } from "@/actions/admin/activity";
import { formatGBP } from "@/lib/activity-pricing";
import { getClubChartData, getClubLedger } from "@/actions/admin/club-accounts";
import { todayInLondon } from "@/lib/club-accounts";
import ClubAccountsClient from "./ClubAccountsClient";

export const dynamic = "force-dynamic";

export default async function AdminRevenuePage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    redirect("/admin");
  }

  // Today only (UTC). This fetches just the current day's entries, so the page
  // loads fast. The full month lives on a separate page linked below.
  const [today, ledger, clubChart] = await Promise.all([getDailyRevenue(), getClubLedger(), getClubChartData()]);

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      <div className="mx-auto max-w-4xl space-y-5">
        <ReportHeader href="/admin/activity/revenue">{today?.label ?? "Today"} · Online sales and cash taken at the track.</ReportHeader>

        {/* Today's summary cards */}
        {today && today.breakdown.total === 0 && today.attendance.onTrack === 0 && today.attendance.rentals === 0 ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-5 py-6 text-center">
            <p className="text-4xl mb-3"><ShellIcon name="reports" className="mx-auto size-6" /></p>
            <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              Nothing recorded yet today
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Online purchases and in-person cash check-ins will appear here as they happen.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SummaryCard
              label="Online"
              value={formatGBP(today?.breakdown.online ?? 0)}
              accent="text-indigo-600 dark:text-indigo-400"
            />
            <SummaryCard
              label="Cash"
              value={formatGBP(today?.breakdown.door ?? 0)}
              accent="text-amber-600 dark:text-amber-400"
            />
            <SummaryCard
              label="Total"
              value={formatGBP(today?.breakdown.total ?? 0)}
              accent="text-emerald-600 dark:text-emerald-400"
              emphasize
            />
          </div>
        )}

        {/* Attendance + entry count */}
        {today && (today.attendance.onTrack > 0 || today.attendance.rentals > 0 || today.count > 0) && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {today.attendance.onTrack > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-bold px-3 py-1.5">
                👥 {today.attendance.onTrack} on track
              </span>
            )}
            {today.attendance.rentals > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800 font-bold px-3 py-1.5">
                🏎️ {today.attendance.rentals} rentals
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 font-bold px-3 py-1.5">
              {today.count} revenue {today.count === 1 ? "entry" : "entries"}
            </span>
          </div>
        )}

        {/* Where the club's money is: SumUp bank, cash and the kitty */}
        <ClubAccountsClient ledger={ledger} chart={clubChart} today={todayInLondon()} />

        <p className="text-[11px] text-zinc-400 dark:text-zinc-500 leading-relaxed">
          Today&apos;s figures are derived from the activity log for the current day (UTC).
          Online figures come from in-app card purchases; cash figures come from in-person
          cash/card check-ins (day passes, rentals and cash memberships), priced against the
          current pricing config and any per-member discounts. Wallet redemptions are not
          counted again here because they were already recorded when the pass was purchased.
        </p>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  accent,
  emphasize = false,
}: {
  label: string;
  value: string;
  accent: string;
  emphasize?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border bg-white dark:bg-zinc-900 px-5 py-6 ${
        emphasize
          ? "border-emerald-500/30 bg-emerald-500/[0.03]"
          : "border-zinc-200 dark:border-zinc-800"
      }`}
    >
      <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
        {label}
      </p>
      <p className={`mt-2 font-black tracking-tight ${emphasize ? "text-3xl" : "text-2xl"} ${accent}`}>
        {value}
      </p>
    </div>
  );
}
