import { auth } from "@/lib/auth";
import { isOwnerEmail } from "@/lib/owner";
/** True only for the owner's own admin account. Server actions and pages for owner-only tools call this. */
export async function isOwnerSession(): Promise<boolean> {
  const session = await auth();
  return session?.user?.role === "admin" && isOwnerEmail(session.user.email);
}
