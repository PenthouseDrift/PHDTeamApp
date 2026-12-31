import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";
const { kitPdf, tileGrid } = createJiti(import.meta.url)("../src/components/liveries/print.ts");

test("A4 cut areas preserve the specified model dimensions and 6 mm overlaps", () => {
  for (const [width, height, columns, rows] of [
    [270, 164, 1, 1],
    [271, 165, 2, 2],
    [450, 110, 2, 1],
    [534, 322, 2, 2],
    [535, 323, 3, 3],
  ]) {
    const grid = tileGrid({ width, height });
    assert.equal(grid.cols, columns);
    assert.equal(grid.rows, rows);
    assert.ok(grid.tileW <= 270 && grid.tileH <= 164);
    assert.equal((grid.tileW - 6) * columns + 6, width);
    assert.equal((grid.tileH - 6) * rows + 6, height);
  }
  for (const width of [0, -1, NaN, Infinity]) assert.throws(() => tileGrid({ width, height: 100 }));
});

test("PDF uses actual-size landscape A4 and one transparent image across all tiles", async () => {
  const originalImage = globalThis.Image,
    originalDocument = globalThis.document;
  try {
    globalThis.Image = class {
      naturalWidth = 2;
      naturalHeight = 2;
      async decode() {}
    };
    globalThis.document = {
      createElement: () => ({
        getContext: () => ({
          drawImage() {},
          getImageData: () => ({
            data: Uint8Array.from([255, 60, 0, 255, 0, 0, 0, 0, 0, 45, 125, 255, 255, 185, 0, 220]),
          }),
        }),
      }),
    };
    const blob = await kitPdf("Tidal Ink (Test)", [
      { label: "Driver side", width: 450, height: 110, url: "data:image/png;base64," },
    ]);
    const pdf = Buffer.from(await blob.arrayBuffer()).toString("latin1");
    assert.equal(blob.type, "application/pdf");
    assert.equal(pdf.match(/\/Type \/Page\b/g).length, 2);
    assert.equal(pdf.match(/\/SMask/g).length, 1);
    assert.ok(pdf.includes("/PrintScaling /None"));
    assert.ok(pdf.includes("/MediaBox [0 0 841.88976 595.27559]"));
    assert.equal(pdf.match(/1275.59055 0 0 311.81102/g).length, 2);
    assert.ok(pdf.includes("CHECK 50 mm"));
    const xref = Number(pdf.match(/startxref\n(\d+)/)[1]);
    assert.ok(pdf.slice(xref).startsWith("xref"));
    for (const [i, [, position]] of [...pdf.matchAll(/(\d{10}) 00000 n /g)].entries())
      assert.ok(pdf.slice(Number(position)).startsWith(i + 1 + " 0 obj"));

    const pages = ["Strips", "Grips", "Frames"].map((label) => ({
      label, width: 194, height: 268, portrait: true, url: "data:image/png;base64,"
    }));
    const portrait = Buffer.from(await (await kitPdf("NB4", pages)).arrayBuffer()).toString("latin1");
    assert.equal(portrait.match(/\/MediaBox \[0 0 595.27559 841.88976\]/g).length, 3);
    assert.equal(portrait.match(/Provisional size/g).length, 3);
    assert.equal(portrait.match(/CHECK 50 mm/g).length, 3);
    assert.ok(portrait.includes("/PrintScaling /None"));
    assert.ok(!portrait.includes("Overlap sheets"));
  } finally {
    globalThis.Image = originalImage;
    globalThis.document = originalDocument;
  }
});
