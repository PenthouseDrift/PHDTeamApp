import { ReportHeader } from "@/components/admin/ReportHeader";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getConcessions } from "@/actions/admin/concessions";
import ConcessionsClient from "./ConcessionsClient";

export const dynamic = "force-dynamic";

export default async function ConcessionsPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    redirect("/admin");
  }

  const overview = await getConcessions();

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      <div className="mx-auto max-w-5xl space-y-5">
        <ReportHeader href="/admin/activity/revenue/concessions">Compare case costs, selling prices and profit per unit.</ReportHeader>

        <ConcessionsClient initial={overview} />

        <p className="text-[11px] text-zinc-400 dark:text-zinc-500 leading-relaxed">
          Stock is priced by the case: enter the case cost and how many units are in a case, and
          cost per unit is worked out for you (e.g. £22.39 ÷ 24 = £0.93). Margin is profit as a
          percentage of the sell price; case profit is the profit if a whole case sells through.
        </p>
      </div>
    </div>
  );
}
