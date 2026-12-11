import { auth } from "@/lib/auth";

/**
 * Whether `userId` is the signed-in member. Server actions can be called from any browser with any arguments, so an action
 * that takes a `userId` must check it is the caller's own before reading or changing that member's data.
 */
export async function isSessionUser(userId: unknown): Promise<boolean> {
  if (typeof userId !== "string" || !userId) return false;
  const session = await auth();
  return !!session?.user?.id && session.user.id === userId;
}

export const NOT_SIGNED_IN = "Please sign in to continue.";
