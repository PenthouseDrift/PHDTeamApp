/**
 * The site owner. Some areas (the DriftClash admin tools and private game tests) are for the owner only, not for other
 * admins. Pure, so client components can use it to hide links; the server always re-checks with `isOwnerSession`.
 */
export const OWNER_EMAIL = "ashleysmth791@gmail.com";
export function isOwnerEmail(email?: string | null): boolean {
  return (email ?? "").trim().toLowerCase() === OWNER_EMAIL;
}
