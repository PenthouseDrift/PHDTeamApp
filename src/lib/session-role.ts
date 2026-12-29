export type SessionRole = "admin" | "moderator" | "member" | "asbo-rc";

// A profile update can request a refresh, but cannot choose its own role.
export function shouldRefreshRole(current: unknown, checked: unknown, trigger?: string) {
  return current !== "member" || checked !== true || trigger === "update";
}

export function storedRole(value: unknown): SessionRole {
  return value === "admin" || value === "moderator" || value === "asbo-rc" ? value : "member";
}
