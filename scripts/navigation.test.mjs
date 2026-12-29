import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createJiti } from "jiti";
const load = createJiti(import.meta.url);
const { memberDirectory, staffDirectory, driftClashDirectory, filterDirectory } = load("../src/lib/directory.ts");
const { adminTabsFor, adminBackFor } = load("../src/lib/admin-nav.ts");
const { storedRole, shouldRefreshRole } = load("../src/lib/session-role.ts");
const links = (groups) => groups.flatMap((g) => g.items.map((i) => i.href));

test("Only staff see the portal, only admins see authoring, reports and publishing", () => {
  for (const classic of [true, false]) {
    for (const role of ["member", "asbo-rc", "other", undefined]) {
      const hrefs = links(memberDirectory(role, classic, true));
      assert.equal(
        hrefs.some((h) => h.startsWith("/admin")),
        false,
      );
      assert.equal(hrefs.includes("/asbo-rc"), role === "asbo-rc");
      assert.deepEqual(staffDirectory(role, classic), []);
      assert.deepEqual(adminTabsFor(role), []);
    }
    const modLinks = links([...memberDirectory("moderator", classic, true), ...staffDirectory("moderator", classic)]);
    assert.deepEqual([...new Set(modLinks.filter((h) => h.startsWith("/admin")))].sort(), [
      "/admin",
      "/admin/check-in",
      "/admin/events",
      "/admin/members",
      "/admin/notes",
    ]);
    const adminLinks = links([...memberDirectory("admin", classic, true), ...staffDirectory("admin", classic)]);
    for (const path of [
      "/admin/card-maker",
      "/admin/driftclash/packs",
      "/admin/activity",
      "/admin/facebook",
      "/admin/showcase-winners",
    ])
      assert.ok(adminLinks.includes(path));
    assert.ok(!adminLinks.includes("/membership/purchase"));
  }
});

test("Directory destinations exist and member packs open the intended game tab", () => {
  for (const groups of [
    memberDirectory("admin"),
    memberDirectory("asbo-rc", true),
    staffDirectory("admin"),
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
  assert.deepEqual(links(filterDirectory(staffDirectory("admin"), "pack maker", "")), ["/admin/driftclash/packs"]);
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
      assert.ok(!links(memberDirectory(role, classic, false, false)).includes(pass));
      assert.ok(links(memberDirectory(role, classic, false, true)).includes(pass));
    }
    assert.ok(links(memberDirectory("admin", classic, false, false)).includes(pass));
  }
});
