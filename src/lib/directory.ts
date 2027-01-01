import type { ShellIconName } from "@/components/new-shell/shell-icons";

export interface Destination {
  href: string;
  label: string;
  detail: string;
  icon: ShellIconName;
  badge?: string;
}

export interface Section {
  label: string;
  items: Destination[];
}

function item(href: string, label: string, detail: string, icon: ShellIconName, badge?: string): Destination {
  return { href, label, detail, icon, badge };
}

const game: Section = {
  label: "DriftClash",
  items: [
    item("/cards?tab=play", "Play", "Choose a game or enter a challenge", "game"),
    item("/cards?tab=collection", "My cards", "Manage cars, crew and upgrades", "cards"),
    item("/cards?tab=store", "Card packs", "Choose a pack and open it", "basket"),
    item("/cards?tab=marketplace", "Card market", "Buy, sell and trade cards", "market"),
    item("/cards?tab=leaderboard", "Rankings", "See the leaderboard", "reports"),
    item("/cards?tab=battle-pass", "Battle Pass", "View XP rewards", "passes"),
  ],
};

const trackDesk: Section = {
  label: "Track desk",
  items: [
    item("/admin/check-in", "Check in", "Find a member or add a walk-in", "checkin"),
    item("/admin/members", "Members", "Manage accounts and memberships", "members"),
    item("/admin/events", "Events", "Manage track days and sessions", "events"),
    item("/admin/notes", "Staff notes", "Read or leave a handover", "orders"),
  ],
};

const reports = item("/admin/activity", "Reports", "Revenue, activity and history", "reports");
export const reportGroups: Section[] = [
  {
    label: "Activity & attendance",
    items: [
      item("/admin/activity/log", "Activity log", "Find purchases, check-ins and unpaid visits", "orders"),
      item("/admin/history", "Check-in history", "Look up who attended on a particular day", "events"),
    ],
  },
  {
    label: "Revenue & accounts",
    items: [
      item("/admin/activity/revenue", "Today’s revenue", "Daily takings, club balances and transfers", "cash"),
      item("/admin/activity/revenue/monthly", "Monthly revenue", "Compare cash and online sales by day", "reports"),
      item("/admin/activity/revenue/concessions", "Drinks & snacks", "Review unit costs, profit and margins", "basket"),
      item("/admin/activity/drift-clash", "DriftClash sales", "Track P-Credit sales by month and bundle", "game"),
    ],
  },
  {
    label: "Stock & payouts",
    items: [
      item("/admin/asbo-rc", "ASBO-RC", "Consignment stock, sales and settlements", "market"),
      item("/admin/facilitated-sales", "Owner payouts", "Settle marketplace sales with each owner", "members"),
    ],
  },
];

const profile = item("/profile", "Profile & settings", "Personal details, theme and dashboard", "profile");
const registrations = item(
  "/admin/driftclash/registrations",
  "Registrations",
  "Clubs, drivers and submitted cars",
  "garage",
);
const maker = item("/admin/card-maker", "Card maker", "Create a car card from a photo", "cards");
const packs = item("/admin/driftclash/packs", "Card packs", "Pack maker, art styles and odds", "basket");
const members = item("/admin/member-cards", "Member cards", "Review cards opened by drivers", "members");
const challenges = item("/admin/challenges", "Challenges", "Configure cups and rewards", "showcase");
export const cardTools = [registrations, maker, packs, members];
const studio: Section = {
  label: "DriftClash",
  items: [
    item("/admin/driftclash", "Game management", "All DriftClash tools and rewards", "game"),
    ...driftClashDirectory(0).flatMap(group => group.items),
  ],
};

/** `owner` = the site owner, the only one who sees the DriftClash admin tools. */
export function staffDirectory(role: string | undefined, classic = false, owner = false): Section[] {
  if (role !== "admin" && role !== "moderator") return [];
  const admin = role === "admin";
  const groups: Section[] = [trackDesk];
  if (admin && owner) groups.push(studio);
  groups.push({
    label: "Shop",
    items: [
      item("/marketplace", "Marketplace", "Browse listings and mark sales", "market"),
      ...(admin
        ? [item("/admin/click-collect", "Click & Collect", "Orders awaiting collection", "basket")]
        : []),
    ],
  });
  if (admin) groups.push({ label: "Reports", items: [reports, ...reportGroups.flatMap(group => group.items)] });
  if (admin)
    groups.push({
      label: "Publishing",
      items: [
        item("/admin/notifications", "Global alerts", "Send a notice to members", "bell"),
        item("/admin/facebook", "Facebook", "Publish a post", "share"),
        item("/admin/gallery", "Website gallery", "Manage public photos", "showcase"),
      ],
    });
  groups.push({
    label: "Account",
    items: [item(classic ? "/dashboard" : "/dashboard2", "Member app", "Return to the member view", "home"), profile],
  });
  return groups;
}

export function memberDirectory(
  role: string | undefined,
  classic = false,
  passEnabled = false,
  owner = false,
): Section[] {
  const staff = role === "admin" || role === "moderator";
  const groups: Section[] = [
    {
      label: "Track",
      items: [
        item(classic ? "/dashboard" : "/dashboard2", "Home & check-in", "See today’s session", "home"),
        item(
          classic ? "/wallet" : "/dashboard2/passes",
          classic ? "Wallet & passes" : "Passes",
          staff ? "Check your access and balances" : "Membership, day passes and rentals",
          "passes",
        ),
        ...(classic && !staff
          ? [item("/membership/purchase", "28-day membership", "Purchase or renew track access", "passes")]
          : []),
        item("/dashboard2/events", "Track events", "Upcoming sessions and RSVP", "events"),
        item("/dashboard2/guest", "Guest check-in", "Bring a friend to the track", "guest"),
      ],
    },
    passEnabled || role === "admin" ? game : { ...game, items: game.items.filter(link => link.href !== "/cards?tab=battle-pass") },
    {
      label: "Garage",
      items: [
        item("/cars", "My cars", "View cars and saved setups", "garage"),
        ...(role === "admin" ? [item("/liveries", "Livery studio", "Design, save and reopen liveries", "garage")] : []),
        item("/tuning-advisor", "Tuning advisor", "Get setup suggestions", "tools"),
        item("/calculator", "Gear calculator", "Check gearing and ratios", "tools"),
        item("/alignment", "Alignment guide", "See what each setup change does", "tools"),
      ],
    },
    {
      label: "Marketplace",
      items: [
        item("/marketplace", "Browse", "Buy gear from the community", "market"),
        item("/marketplace/submit", "Sell an item", "Create a listing", "market"),
        item("/marketplace/request", "Request an item", "Ask us to get something in", "market"),
        item("/marketplace/mine", "My listings", "Manage your items", "orders"),
        item("/orders", "My orders", "Track Click & Collect purchases", "orders"),
        item("/marketplace/basket", "Basket", "Review and check out", "basket"),
      ],
    },
    {
      label: "Account",
      items: [profile, item("/notifications", "Notifications", "Read alerts and updates", "bell")],
    },
  ];
  if (staff)
    groups.unshift({
      label: "Staff",
      items: [
        item("/admin", role === "admin" ? "Admin panel" : "Moderator panel", "See track operations", "admin"),
        ...trackDesk.items.slice(0, 2),
        ...(role === "admin" ? [reports, ...(owner ? [maker, packs] : [])] : []),
      ],
    });
  if (role === "asbo-rc")
    groups.unshift({
      label: "Partner",
      items: [item("/asbo-rc", "ASBO-RC reports", "Consignment sales and settlement", "reports")],
    });
  return groups;
}

// Filtering only runs on the links already selected for this session.
export function filterDirectory(groups: Section[], query: string, category: string) {
  const words = query.toLowerCase().trim().split(/\s+/);
  return groups
    .filter((g) => !category || category === g.label)
    .map((g) => ({
      ...g,
      items: g.items.filter((d) => {
        const text = [g.label, d.label, d.detail].join(" ").toLowerCase();
        return words.every((w) => text.includes(w));
      }),
    }))
    .filter((g) => g.items.length);
}

export function driftClashDirectory(newRegistrations: number): Section[] {
  return [
    {
      label: "Cards & packs",
      items: [
        {
          ...registrations,
          badge: newRegistrations > 0 ? newRegistrations + " new" : undefined,
        },
        maker,
        packs,
        members,
      ],
    },
    {
      label: "Gameplay",
      items: [
        item("/admin/card-maker?tab=clash-cards", "Clash game cards", "Crew, debuffs and UK track cards", "cards"),
        challenges,
      ],
    },
    {
      label: "Rewards",
      items: [
        item("/admin/driftclash/battle-pass", "Battle Pass", "Manage XP milestones and rewards", "passes"),
        item("/admin/driftclash/xp-gifts", "Free XP gifts", "Set P-Credit gifts for Drift XP", "cash"),
      ],
    },
  ];
}
