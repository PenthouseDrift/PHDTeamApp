import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getDashboardVersion } from "@/lib/dashboard-pref";
import { Directory } from "@/components/navigation/Directory";
import { staffDirectory } from "@/lib/directory";
import { isOwnerEmail } from "@/lib/owner";

export const dynamic = "force-dynamic";

export default async function AdminMorePage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/signin");
  const { role, id } = session.user;
  if (role !== "admin" && role !== "moderator") redirect("/dashboard");
  const classic = (await getDashboardVersion(id)) === "classic";
  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-white">
        {role === "admin" ? "Admin" : "Moderator"} tools
      </h1>
      <Directory tools sections={staffDirectory(role, classic, isOwnerEmail(session.user.email))} />
    </div>
  );
}
