import type { ActivityEntry } from "./activity";

export const activityFilters = ["All", "Purchases", "Check-ins", "Unpaid", "Waived", "Test"] as const;
export type ActivityFilter = (typeof activityFilters)[number];

export function filterActivity(entries: ActivityEntry[], query: string, filter: ActivityFilter) {
  const term = query.trim().toLowerCase();
  return entries.filter(entry => {
    if (filter === "Purchases" && entry.type !== "purchase") return false;
    if (filter === "Check-ins" && entry.type !== "checkin") return false;
    if (filter === "Unpaid" && (!entry.unpaid || entry.isDev || entry.waived)) return false;
    if (filter === "Waived" && !entry.waived) return false;
    if (filter === "Test" && !entry.isDev) return false;
    return !term || [entry.memberName, entry.memberId, entry.description, entry.id].some(value =>
      value?.toLowerCase().includes(term)
    );
  });
}
