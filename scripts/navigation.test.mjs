import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createJiti } from "jiti";
const load = createJiti(import.meta.url);
const { memberDirectory, staffDirectory, driftClashDirectory, filterDirectory } = load("../src/lib/directory.ts");
const { adminTabsFor, adminBackFor } = load("../src/lib/admin-nav.ts");
const { storedRole, shouldRefreshRole } = load("../src/lib/session-role.ts");
const links = (groups) => groups.flatMap((g) => g.items.map((i) => i.href));

test("Only staff see the portal, only admins see reports and publishing, only the owner sees DriftClash tools", () => {
  for (const classic of [true, false]) {
    for (const role of ["member", "asbo-rc", "other", undefined]) {
      const hrefs = links(memberDirectory(role, classic));
      assert.equal(
        hrefs.some((h) => h.startsWith("/admin")),
        false,
      );
      assert.equal(hrefs.includes("/asbo-rc"), role === "asbo-rc");
      assert.deepEqual(staffDirectory(role, classic), []);
      assert.deepEqual(adminTabsFor(role), []);
    }
    const modLinks = links([...memberDirectory("moderator", classic), ...staffDirectory("moderator", classic)]);
    assert.deepEqual([...new Set(modLinks.filter((h) => h.startsWith("/admin")))].sort(), [
      "/admin",
      "/admin/check-in",
      "/admin/events",
      "/admin/members",
      "/admin/notes",
    ]);
    const adminLinks = links([...memberDirectory("admin", classic), ...staffDirectory("admin", classic)]);
    for (const path of ["/admin/activity", "/admin/facebook"]) assert.ok(adminLinks.includes(path));
    // Other admins never see the DriftClash admin tools.
    assert.ok(!adminLinks.some((h) => h.startsWith("/admin/driftclash") || h === "/admin/card-maker" || h === "/admin/challenges"));
    assert.ok(!adminLinks.includes("/membership/purchase"));
    const ownerLinks = links([...memberDirectory("admin", classic, false, true), ...staffDirectory("admin", classic, true)]);
    for (const path of ["/admin/card-maker", "/admin/driftclash/packs", "/admin/driftclash", "/admin/challenges"])
      assert.ok(ownerLinks.includes(path), path);
    // The owner flag means nothing without the admin role.
    assert.ok(!links(memberDirectory("moderator", classic, false, true)).includes("/admin/card-maker"));
    assert.ok(!links(staffDirectory("moderator", classic, true)).includes("/admin/driftclash"));
  }
});

test("Directory destinations exist and member packs open the intended game tab", () => {
  for (const groups of [
    memberDirectory("admin", false, false, true),
    memberDirectory("asbo-rc", true),
    staffDirectory("admin", false, true),
    driftClashDirectory(3),
  ]) {
    const hrefs = links(groups);
    assert.equal(new Set(hrefs).size, hrefs.length);
    for (const href of hrefs) {
      const path = href.split("?")[0];
      const root = path.startsWith("/admin") ? "(admin)" : "(protected)";
      assert.ok(existsSync(new URL("../src/app/" + root + path + "/page.tsx", import.meta.url)), href);
    }
  }
  assert.deepEqual(links(filterDirectory(memberDirectory("member"), "card packs", "DriftClash")), ["/cards?tab=store"]);
  assert.deepEqual(links(filterDirectory(staffDirectory("moderator"), "pack maker", "")), []);
  assert.deepEqual(links(filterDirectory(staffDirectory("admin"), "pack maker", "")), []);
  assert.deepEqual(links(filterDirectory(staffDirectory("admin", false, true), "pack maker", "")), ["/admin/driftclash/packs"]);
  assert.equal(adminBackFor("/admin/driftclash/registrations/one"), "/admin/driftclash/registrations");
});

test("Role updates use the server value, recheck privileged sessions, and fall back to member", () => {
  for (const role of ["admin", "moderator", "asbo-rc", "member"]) {
    assert.equal(shouldRefreshRole(role, true, "update"), true);
    assert.equal(shouldRefreshRole(role, true), role !== "member");
    assert.equal(storedRole(role), role);
  }
  for (const unknown of [null, "", "ADMIN", "fake", undefined]) assert.equal(storedRole(unknown), "member");
  assert.equal(shouldRefreshRole("member", false), true);
});

test("Battle Pass visibility matches the game for members and previewing admins", () => {
  for (const classic of [true,false]) {
    const pass = "/cards?tab=battle-pass";
    for (const role of ["member", "moderator", "asbo-rc"]) {
      assert.ok(!links(memberDirectory(role, classic, false)).includes(pass));
      assert.ok(links(memberDirectory(role, classic, true)).includes(pass));
    }
    assert.ok(links(memberDirectory("admin", classic, false)).includes(pass));
  }
});

test("Marketplace previews match terms across fields and exclude private listing details", () => {
  const { listingMatcher, searchEntry } = load("../src/lib/marketplace-search.ts");
  const entry = searchEntry({
    listingId: "wheel", title: "Topline wheels", price: 9.99, category: "Wheels & tyres",
    description: "Offset 7mm", location: "Leigh", status: "available", images: ["front", "back"],
    hasVariations: true, variants: [{ name: "Chrome", consignmentPrice: 4 }],
    contactValue: "private", ownerPayoutPrice: 5,
  });
  assert.ok(listingMatcher(" CHROME   7mm Topline leigh tyres ")(entry));
  assert.ok(!listingMatcher("Topline red")(entry));
  assert.ok(!listingMatcher("private")(entry));
  assert.deepEqual(entry.item, {
    listingId: "wheel", title: "Topline wheels", price: 9.99, category: "Wheels & tyres",
    status: "available", hasVariations: true, image: "front",
  });
});

test("Admin tools includes all reports and keeps game editors owner-only", () => {
  const { reportGroups } = load("../src/lib/directory.ts");
  const admin = staffDirectory("admin");
  const owner = staffDirectory("admin", false, true);
  assert.equal(links(reportGroups).length, 8);
  for (const href of links(reportGroups)) {
    assert.ok(links(admin).includes(href), href);
    assert.ok(!links(staffDirectory("moderator")).includes(href), href);
  }
  assert.deepEqual(links(filterDirectory(admin, "monthly", "Reports")), ["/admin/activity/revenue/monthly"]);
  for (const href of links(driftClashDirectory(0))) {
    assert.ok(links(owner).includes(href), href);
    assert.ok(!links(admin).includes(href), href);
  }
});

test("Activity search combines filters and excludes waived and test visits from unpaid", () => {
  const { filterActivity } = load("../src/lib/activity-filter.ts");
  const rows = [
    { id: "A", type: "checkin", memberName: "Jo Smith", unpaid: true },
    { id: "B", type: "checkin", memberId: "PD-23", unpaid: true, waived: true },
    { id: "C", type: "checkin", isDev: true, unpaid: true },
    { id: "D", type: "purchase", description: "Day pass" },
  ];
  const ids = (filter, query = "") => filterActivity(rows, query, filter).map(row => row.id);
  assert.deepEqual(ids("All"), ["A", "B", "C", "D"]);
  assert.deepEqual(ids("Unpaid"), ["A"]);
  assert.deepEqual(ids("Waived", "pd-23"), ["B"]);
  assert.deepEqual(ids("Test"), ["C"]);
  assert.deepEqual(ids("Purchases", "PASS"), ["D"]);
  assert.deepEqual(ids("Check-ins", " smith "), ["A"]);
  assert.deepEqual(ids("Check-ins", "pass"), []);
});
