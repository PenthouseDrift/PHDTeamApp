import Link from "next/link";
import { TrackLines } from "@/components/new-shell/TrackLines";
import { reportGroups } from "@/lib/directory";

export function ReportHeader({ href, children }: { href: string; children: React.ReactNode }) {
  const report = reportGroups.flatMap(group => group.items).find(item => item.href === href);
  const revenue = "/admin/activity/revenue";
  return (
    <header className="space-y-3">
      <div className="relative isolate overflow-hidden rounded-2xl bg-zinc-950 px-5 py-4 text-white sm:px-6 sm:py-5">
        <TrackLines />
        <Link href="/admin/activity" prefetch={false} className="inline-flex items-center gap-2 pb-2 text-xs font-bold uppercase tracking-widest text-amber-400 hover:underline">
          ← Reports
        </Link>
        <h1 className="text-2xl font-black tracking-tight">{report?.label}</h1>
        <p className="mt-1 max-w-xl text-sm leading-relaxed text-zinc-200">{children}</p>
      </div>
      {href.startsWith(revenue) && (
        <nav aria-label="Revenue reports" className="report-switch">
          {[[revenue, "Today"], [revenue + "/monthly", "Monthly"], [revenue + "/concessions", "Drinks & snacks"]].map(([path, label]) => (
            <Link key={path} href={path} prefetch={false} aria-current={path === href ? "page" : undefined}>{label}</Link>
          ))}
        </nav>
      )}
    </header>
  );
}
