import { auth } from "@/lib/auth";
import { redirectIfNewDashboard } from "@/lib/dashboard-pref";
import { MemberDirectory } from "@/components/navigation/MemberDirectory";

export const dynamic = "force-dynamic";

export default async function MorePage() {
  const session = await auth();
  if (!session?.user) return null;
  await redirectIfNewDashboard(session.user.id, "/dashboard2/menu");
  return <MemberDirectory classic />;
}
