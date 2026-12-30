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
