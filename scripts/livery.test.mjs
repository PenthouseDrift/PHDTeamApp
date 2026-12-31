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

const { blank, normalize } = load("../src/components/liveries/art.ts");
const { dimensions, sections } = load("../src/components/liveries/noble.ts");
const { nb4Pages } = load("../src/components/liveries/nb4Print.ts");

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

test("NB4 proof and artwork PDFs use the same three full-size A4 sections", async () => {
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
    const ctx = new Proxy({}, { get: () => () => {} });
    globalThis.document = {
      createElement: () => ({
        getContext: () => ctx,
        toDataURL: () => "data:image/png;base64,",
      }),
    };
    for (const proof of [true, false]) {
      const pages = await nb4Pages(design, false, proof);
      assert.equal(pages.length, 3);
      for (const [i, page] of pages.entries()) {
        assert.equal(page.portrait, true);
        assert.equal(page.proof, proof);
        assert.deepEqual(
          [page.width, page.height],
          dimensions(88, true)[sections[i]],
        );
        assert.ok(page.width <= 196 && page.height <= 271);
      }
    }
  } finally {
    Object.assign(globalThis, previous);
  }
});

test("Apex PNG round trips select the original artwork without replacing unrelated uploads", async () => {
  const { printAssets } = load("../src/components/liveries/nb4Print.ts");
  const { default: sharp } = await import("sharp");
  const old = { document: globalThis.document, Image: globalThis.Image };
  try {
    globalThis.Image = class {
      async decode() {
        const image = sharp(
          typeof this.src === "string" ? "public" + this.src : this.src,
        );
        const { width, height } = await image.metadata();
        this.naturalWidth = width;
        this.naturalHeight = height;
        this.data = await image.ensureAlpha().raw().toBuffer();
      }
    };
    globalThis.document = {
      createElement: () => ({
        getContext: () => ({
          drawImage(img) {
            this.img = img;
          },
          getImageData() {
            return this.img;
          },
        }),
      }),
    };
    for (const name of ["White", "Yellow", "Carbon", "Gold"]) {
      const path = "/liveries/nb4/" + name + ".webp";
      const preview = sharp("public/liveries/nb4/preview/" + name + ".webp");
      const embedded = await preview.png().toBuffer();
      const design = blank();
      design.layers.left = [{ asset: "bg", text: name + ".webp" }];
      design.assets.bg = embedded;
      const upgraded = (await printAssets(design)).bg;
      if (name === "Gold") assert.equal(upgraded, path);
      else {
        assert.match(upgraded, /^data:image\/svg/);
        const vector = Buffer.from(decodeURIComponent(upgraded.split(",")[1]));
        const meta = await sharp(vector).metadata();
        assert.deepEqual([meta.width, meta.height], [3600, 4500]);
        assert.ok(!vector.toString().includes("<image"));
      }
      assert.equal(design.assets.bg, embedded);
      const master = await sharp("public" + path).metadata();
      assert.ok(master.width >= 1122);
      const other = await preview.negate().png().toBuffer();
      design.assets = { bg: other };
      assert.equal((await printAssets(design)).bg, other);
    }
  } finally {
    Object.assign(globalThis, old);
  }
});
