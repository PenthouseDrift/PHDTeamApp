import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";
const load = createJiti(import.meta.url);
const { memberDirectory } = load("../src/lib/directory.ts");
const { designChunks, chunkSize } = load("../src/lib/livery-transfer.ts");
test("Livery studio appears only in admin member navigation", () => {
  for (const role of ["admin", "moderator", "member", "asbo-rc", undefined]) {
    for (const classic of [true, false]) {
      assert.equal(
        memberDirectory(role, classic)
          .flatMap((x) => x.items)
          .some((i) => i.href === "/liveries"),
        role === "admin",
      );
    }
  }
});
test("Embedded photos and Unicode round trip at a multibyte boundary", () => {
  const raw = JSON.stringify({
    a: "a".repeat(chunkSize - 7) + "🔥",
    photo: "data:image/png;base64," + "x".repeat(chunkSize + 57),
  });
  const parts = designChunks(raw);
  assert.equal(parts.length, 3);
  assert.equal(parts.join(""), raw);
  assert.ok(parts.every((p) => Buffer.byteLength(p) <= chunkSize + 3));
  assert.throws(() => designChunks("null"));
  assert.throws(() => designChunks("invalid"));
});

const { blank, normalize, nobleSheet } = load(
  "../src/components/liveries/art.ts",
);
const { dimensions, bounds, sections } = load(
  "../src/components/liveries/noble.ts",
);
const { tileGrid } = load("../src/components/liveries/print.ts");

test("NB4 three-section sheets always open at the provisional 88 mm scale", () => {
  for (const [width, calibrated] of [
    [44.08, false],
    [63, true],
    [88, false],
  ]) {
    const design = {
      ...blank(),
      kind: "controller",
      controller: "nb4",
      threeSections: true,
      calibrated,
    };
    Object.assign(design.dimensions, dimensions(width, true));
    design.layers.hood.push({ x: 34, y: 52, w: 16, h: 12 });
    const prior = structuredClone(design);
    const opened = normalize(design);
    assert.equal(opened.calibrated, false);
    for (const key of sections)
      assert.deepEqual(opened.dimensions[key], dimensions(88, true)[key]);
    assert.deepEqual(opened.layers, prior.layers);
    assert.deepEqual(normalize(opened), opened);
    assert.deepEqual(design, prior);
  }
});

test("Legacy NB4 and custom kits keep their existing dimensions", () => {
  for (const controller of ["nb4", undefined]) {
    const design = { ...blank(), controller, calibrated: true };
    Object.assign(design.dimensions, dimensions(56));
    assert.deepEqual(normalize(design), design);
  }
});

test("NB4 proof and artwork PDFs use the same provisional four-page A4 size", async () => {
  const previous = {
    document: globalThis.document,
    Image: globalThis.Image,
    Path2D: globalThis.Path2D,
    DOMMatrix: globalThis.DOMMatrix,
  };
  try {
    // Only layout is under test. Stub the browser's raster and path APIs.
    globalThis.Image = class {
      async decode() {}
    };
    globalThis.Path2D = class {
      constructor() {
        return new Proxy({}, { get: () => () => {} });
      }
    };
    globalThis.DOMMatrix = class {
      rotate() {
        return this;
      }
      translate() {
        return this;
      }
      scale() {
        return this;
      }
    };
    const design = {
      ...blank(),
      kind: "controller",
      controller: "nb4",
      threeSections: true,
    };
    Object.assign(design.dimensions, dimensions(44.08, true));
    const width = (bounds[2] * 88) / 141,
      height = (bounds[3] * 88) / 141;
    const grid = tileGrid({ width, height });
    assert.deepEqual([grid.cols, grid.rows], [2, 2]);
    const ctx = new Proxy({}, { get: () => () => {} });
    globalThis.document = {
      createElement: () => ({ getContext: () => ctx, toDataURL: () => "" }),
    };
    for (const proof of [true, false]) {
      const row = await nobleSheet(design, false, proof);
      assert.ok(Math.abs(row.width - width) < 1e-8);
      assert.ok(Math.abs(row.height - height) < 1e-8);
      assert.match(row.label, /provisional/);
    }
  } finally {
    Object.assign(globalThis, previous);
  }
});
