import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const load = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, fsCache: false, alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } });
const { wishlistTotals } = load("../src/lib/asbo-rc-wishlist.ts");
const { AsboRcReportsSummary } = load("../src/components/asbo-rc/AsboRcReportsSummary.tsx");
const report = {
  inStockTotals: { itemCount: 2, unitCount: 4 }, overall: { itemCount: 2 },
  draftTotals: { itemCount: 0 }, outstandingToAsboRc: 50, paidToAsboRc: 20,
};
const render = requests => renderToStaticMarkup(createElement(AsboRcReportsSummary, {
  report, requests, detailHref: "/asbo-rc",
}));

test("ASBO summary counts requests separately from quantities and links to each report view", () => {
  const totals = wishlistTotals([{ quantity: 3 }, { quantity: null }, { quantity: 2 }]);
  assert.deepEqual(totals, { count: 3, totalWanted: 5, generalCount: 1 });
  const html = render(totals);
  assert.match(html, /Requested items<\/p><p[^>]*>3<\/p>/);
  assert.match(html, /5 units · 1 general/);
  for (const href of ["/asbo-rc", "/asbo-rc#wishlist", "/asbo-rc?tab=trends#report-tabs"]) {
    assert.ok(html.includes('href="' + href + '"'));
  }
});

test("ASBO summary distinguishes an empty list from a failed read", () => {
  assert.match(render(wishlistTotals([])), /No requests/);
  assert.match(render(null), /Count unavailable/);
  assert.match(render(wishlistTotals([{ quantity: 1 }])), /1 unit</);
});
