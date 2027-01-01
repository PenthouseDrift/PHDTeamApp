import { Directory } from "@/components/navigation/Directory";
import { driftClashDirectory } from "@/lib/directory";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { countNewRegistrations } from "@/lib/driftclash-registrations";

export const dynamic = "force-dynamic";

export default async function DriftClashAdminPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") redirect("/admin");

  let newRegistrations = 0;
  try {
    newRegistrations = await countNewRegistrations();
  } catch (error) {
    console.error("[driftclash] registration count failed:", error);
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="space-y-1">
        <Link
          data-page-back
          href="/admin/more"
          className="inline-flex items-center gap-1 text-xs font-bold text-zinc-500 hover:text-amber-500"
        >
          ← Back to More
        </Link>
        <h1 className="text-2xl font-black text-zinc-900 dark:text-zinc-100">DriftClash</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Start with a driver’s car, create a card, then add it to a pack.</p>
      </div>
      <Directory tools sections={driftClashDirectory(newRegistrations)} />
    </div>
  );
}
