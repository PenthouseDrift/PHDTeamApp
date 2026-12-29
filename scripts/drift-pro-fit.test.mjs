// node --test scripts/drift-pro-fit.test.mjs (Node 24)
// Real GLBs and scene transforms, with no browser or GPU required.
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";
import * as T from "three";
registerHooks({
  resolve(s, ctx, next) {
    return next(
      (s.startsWith("./") || s.startsWith("../")) && !/\.[jt]s$/.test(s)
        ? s + ".ts"
        : s,
      ctx,
    );
  },
});
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
T.TextureLoader.prototype.loadAsync = async () => new T.Texture();
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) =>
  typeof url === "string" && url.startsWith("/cards/drift-pro/")
    ? new Response(await readFile(new URL("../public" + url, import.meta.url)))
    : nativeFetch(url, opts);
const { prepare, coupe } = await import("../src/tcg/drift-pro/vehicle.ts");
const { contours } = await import("../src/tcg/drift-pro/front-lip.ts");
const { kits } = await import("../src/tcg/drift-pro/body-kits.ts");
const { lot } = await import("../src/tcg/drift-pro/fleet.ts");
const { rollWheels } = await import("../src/tcg/drift-pro/fitment.ts");
const { starter } = await import("../src/tcg/drift-pro/garage.ts");
const id = (x) => x;
for (const { body: key, color } of lot) {
  test(key + " • wheel rotation, alignment and contact", async () => {
    const a = await prepare(key);
    for (const level of [0, 1, 2, 3]) {
      const c = coupe(
        a,
        {
          body: color,
          build: {
            ...starter().build,
            camber: String(level),
            rideHeight: String(level),
          },
        },
        { geo: id, mat: id, tex: id },
      );
      for (const [i, w] of c.wheels.entries()) {
        const tilt = w.parent,
          pivot = tilt.parent;
        const camber = level * 0.039 * (i % 2 ? -1 : 1);
        assert.equal(tilt.rotation.z, camber);
        assert.equal(
          pivot.position.z,
          c.wheels[i ^ 1].parent.parent.position.z,
        );
        const tyre = w.children.find((m) =>
          /tire|tyre|tread|rubber|m8rim001|Material\.006|Wheel[12]A/i.test(
            m.material.name,
          ),
        );
        assert.ok(tyre);
        const rim =
          w.children.find((m) => m.material.name.includes("m8rim1")) ?? tyre;
        const points = (m) => {
          m.updateMatrix();
          const g = m.geometry,
            p = g.attributes.position;
          return Array.from(new Set(g.index.array), (j) =>
            new T.Vector3().fromBufferAttribute(p, j).applyMatrix4(m.matrix),
          );
        };
        const rimPts = points(rim);
        const tyres = w.children
          .filter((m) =>
            /tire|tyre|tread|rubber|m8rim001|Material\.006|Wheel[12]A/i.test(
              m.material.name,
            ),
          )
          .flatMap(points);
        const pt = new T.Vector3();
        let wobble = 0,
          gap = 0;
        for (let j = 0; j < 16; j++) {
          pivot.rotation.y = i < 2 ? 0.61 * Math.sin((j * Math.PI) / 8) : 0;
          w.rotation.x = (j * Math.PI) / 8;
          w.updateWorldMatrix(true, false);
          const axis = new T.Vector3(1, 0, 0).transformDirection(w.matrixWorld);
          const expected = new T.Vector3(
            Math.cos(camber),
            Math.sin(camber),
            0,
          ).applyQuaternion(pivot.quaternion);
          assert.ok(axis.distanceTo(expected) < 1e-6);
          let lo = Infinity,
            hi = -Infinity;
          for (const p of rimPts) {
            const y = pt.copy(p).applyMatrix4(w.matrix).y;
            lo = Math.min(y, lo);
            hi = Math.max(y, hi);
          }
          wobble = Math.max(wobble, Math.abs(hi + lo) / 2);
          let ground = Infinity;
          for (const p of tyres)
            ground = Math.min(ground, pt.copy(p).applyMatrix4(w.matrixWorld).y);
          gap = Math.max(gap, Math.abs(ground));
        }
        assert.ok(wobble < 0.002, key + " hub runout " + wobble);
        assert.ok(gap < 0.004, key + " tyre gap " + gap);
      }
      const rear = c.wheels[2].rotation.x;
      rollWheels(c.wheels, 15, 3, 1, 0.43, 0.6, true, 0.016);
      assert.equal(rear, c.wheels[2].rotation.x);
      assert.ok(
        c.steerPivots[0].rotation.y > 0.43 &&
          c.steerPivots[1].rotation.y < 0.43,
      );
      rollWheels(c.wheels, 15, 3, -1, -0.43, 0.6, false, 0.016);
      assert.ok(
        c.steerPivots[0].rotation.y > -0.43 &&
          c.steerPivots[1].rotation.y < -0.43,
      );
      assert.equal(c.wheels[2].parent.parent.rotation.y, 0);
      assert.notEqual(c.wheels[0].rotation.x, c.wheels[1].rotation.x);
    }
  });
  test(key + " • accessory contact and clearance", async () => {
    const a = await prepare(key),
      kit = kits[key];
    const create = (options) =>
      coupe(
        a,
        { body: color, build: { ...starter().build, ...options } },
        { geo: id, mat: id, tex: id },
      );
    const stock = create({});
    const box = (options) => {
      const body = create(options).body;
      const geometry = body.children.filter((m) => m.name === "Body kit");
      const bounds = new T.Box3();
      for (const part of geometry) bounds.expandByObject(part, true);
      assert.ok(!bounds.isEmpty() && Number.isFinite(bounds.min.y));
      return bounds;
    };
    for (const wing of ["gt", "double", "swan", "ducktail", "chassis"]) {
      const b = box({ wing });
      assert.ok(b.min.y < kit.deck[1] && b.max.y > kit.deck[1], wing);
      assert.ok(b.max.z < -1.5 && b.min.z > kit.deck[0] - 0.65, wing);
    }
    for (const exhaust of ["canister", "twin", "quad", "side"]) {
      const b = box({ exhaust });
      assert.ok(b.min.y > 0 && b.max.y < 0.45);
      if (exhaust === "side")
        assert.ok(b.min.z > a.centres[2].z + a.alignment[2].radius);
      else assert.ok(b.min.z < -kit.rear[0] && b.max.z > -kit.rear[0]);
    }
    for (const roof of ["box", "touring", "scoop", "rack"]) {
      const b = box({ roof });
      assert.ok(b.min.y < a.shell.roof && b.max.y > a.shell.roof);
    }
    const skirt = box({ skirts: "barge" });
    assert.ok(
      skirt.min.z > a.centres[2].z + a.alignment[2].radius &&
        skirt.max.z < a.centres[0].z - a.alignment[0].radius,
    );
    assert.ok(skirt.max.x > kit.sill[1] && skirt.max.x < kit.sill[1] + 0.13);
    const lip = contours[key];
    const nose = Math.max(...lip.map((p) => p[1])) / 1000;
    const bottom = Math.max(...lip.map((p) => p[2])) / 1000;
    const wheelEdge =
      a.centres[0].z +
      Math.hypot(a.alignment[0].radius, a.alignment[0].halfWidth);
    for (const frontBumper of ["street", "aero", "track"]) {
      const f = box({ frontBumper });
      assert.ok(f.max.z > nose && f.max.z < nose + 0.081, key + " projection");
      assert.ok(f.max.y < bottom + 0.036, key + " grille clearance");
      assert.ok(f.min.z > wheelEdge, key + " steering clearance");
      assert.ok(Math.abs(f.min.x + f.max.x) < 0.0001, key + " symmetry");
      const lowered = create({ frontBumper, rideHeight: "3" });
      assert.ok(
        f.min.y + lowered.body.position.y > 0,
        key + " ground clearance",
      );
    }
    const r = box({ rearBumper: "race" });
    assert.ok(r.min.z < -kit.rear[0] && r.min.z > -kit.rear[0] - 0.14);
    const roof = box({ roof: "touring" });
    assert.ok(roof.min.y < a.shell.roof && roof.max.y > a.shell.roof + 0.3);
    assert.ok(new T.Box3().setFromObject(stock.body, true).intersectsBox(roof));
  });
}
