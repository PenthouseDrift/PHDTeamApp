import { redirect } from "next/navigation";
import { isOwnerSession } from "@/lib/owner-server";
/** The DriftClash admin tools are for the owner only. Everyone else is sent back to the admin home. */
export default async function OwnerOnlyLayout({ children }: { children: React.ReactNode }) {
  if (!(await isOwnerSession())) redirect("/admin");
  return children;
}
