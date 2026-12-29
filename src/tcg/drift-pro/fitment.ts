import * as T from "three";

// Measurements from the imported models, in metres in normalised car space.
// Axle slopes remove authored camber and steering before applying the player's alignment.
const axes: Record<string, number[]> = {
  sx180: [0.163, 0.043],
  s15: [0.103, 0.047],
  mustang: [0.044, 0],
  roush: [0.026, 0.026],
};
export function alignAxles(
  key: string,
  axles: T.Group[],
  centres: T.Vector3[],
) {
  const result = axles.map((axle, i) => {
    const side = i % 2 ? -1 : 1,
      front = i < 2;
    const slope = axes[key]?.[front ? 0 : 1] ?? 0;
    const axis = new T.Vector3(
      1,
      side * slope,
      key === "e30" && front ? 0.232 : 0,
    ).normalize();
    const straight = new T.Quaternion().setFromUnitVectors(
      axis,
      new T.Vector3(1, 0, 0),
    );
    const rubber = new T.Box3(),
      rim = new T.Box3(),
      v = new T.Vector3();
    const tread: T.Vector3[] = [];
    for (const child of axle.children) {
      const m = child as T.Mesh<T.BufferGeometry, T.Material>;
      const n = m.material.name;
      const tyre =
        /tire|tyre|tread|rubber|m8rim001|Material\.006|Wheel[12]A/i.test(n);
      if (!tyre && !n.includes("m8rim1")) continue;
      const p = m.geometry.attributes.position;
      // Each original buffer can contain four wheels. Only the local indices belong to this hub.
      for (const j of new Set(m.geometry.index!.array)) {
        v.fromBufferAttribute(p, j).applyQuaternion(straight);
        if (tyre) {
          rubber.expandByPoint(v);
          tread.push(v.clone());
        } else rim.expandByPoint(v);
      }
    }
    if (!tread.length) throw Error("Missing tyre geometry for " + key);
    const origin = rubber.getCenter(new T.Vector3());
    if (!rim.isEmpty()) {
      rim.getCenter(v);
      origin.y = v.y;
      origin.z = v.z;
    }
    const hub = origin.clone().applyQuaternion(straight.clone().invert());
    centres[i].copy(hub);
    for (const child of axle.children) {
      child.quaternion.copy(straight);
      child.position.copy(origin).negate();
    }
    // These source tyres have an uneven contact patch. Replace only the
    // rubber with a concentric grooved casing so that flat patch cannot orbit.
    if (key === "e30" || key === "mustang" || key === "s15") {
      // Circularise the oval rim in axle space without touching the other wheels.
      if (key === "mustang") {
        const extent = rim.getSize(new T.Vector3());
        const inverse = straight.clone().invert();
        for (const child of axle.children) {
          const mesh = child as T.Mesh<T.BufferGeometry, T.Material>;
          if (!mesh.material.name.includes("m8rim1")) continue;
          const p = mesh.geometry.attributes.position;
          for (const j of new Set(mesh.geometry.index!.array)) {
            v.fromBufferAttribute(p, j).applyQuaternion(straight).sub(origin);
            v.y *= extent.z / extent.y;
            v.add(origin).applyQuaternion(inverse);
            p.setXYZ(j, v.x, v.y, v.z);
          }
        }
      }
      const e30 = key === "e30",
        r = key === "s15" ? 0.336 : e30 ? 0.33 : front ? 0.32 : 0.329,
        h =
          key === "s15"
            ? front
              ? 0.181
              : 0.197
            : e30
              ? 0.128
              : front
                ? 0.131
                : 0.165;
      const profile = [new T.Vector2(r - 0.085, -h * 0.93)];
      for (const side of [-1, 1]) {
        const edge = [
          [r - 0.06, h],
          [r - 0.032, h],
          [r - 0.013, h * 0.92],
          [r - 0.002, h * 0.81],
          [r, h * 0.68],
        ];
        for (const t of [0.49, 0.17])
          edge.push(
            [r, h * t + 0.005],
            [r - 0.006, h * t + 0.003],
            [r - 0.006, h * t - 0.003],
            [r, h * t - 0.005],
          );
        if (side > 0) edge.reverse();
        for (const [rad, x] of edge) profile.push(new T.Vector2(rad, side * x));
      }
      profile.push(new T.Vector2(r - 0.085, h * 0.93));
      const g = new T.LatheGeometry(profile, 80).rotateZ(-Math.PI / 2);
      const material = new T.MeshStandardMaterial({
        color: "#18191d",
        roughness: 0.82,
      });
      material.side = T.DoubleSide;
      material.name = "replacementTyre";
      for (const child of [...axle.children]) {
        const mesh = child as T.Mesh<T.BufferGeometry, T.Material>;
        if (
          /_rubber|_Tread|_SideWall|generic_tyre|generic_tread/.test(
            mesh.material.name,
          )
        )
          axle.remove(mesh);
        if (
          !e30 &&
          front &&
          /BrakeDisc|Chrome|BrakeCaliber/.test(mesh.material.name)
        ) {
          mesh.position.y += 0.009;
          mesh.position.z -= 0.013;
        }
      }
      axle.add(new T.Mesh(g, material));
      return {
        radius: r,
        halfWidth: h,
        heights: [0, 1, 2, 3].map((n) =>
          Math.max(
            ...profile.map(
              (p) => p.x * Math.cos(n * 0.039) + p.y * Math.sin(n * 0.039),
            ),
          ),
        ),
        hub,
      };
    }
    const span = rubber.getSize(v);
    const radius = (span.y + span.z) / 4;
    // Ground clearance is the support of the tilted tread, independent of spin.
    const heights = [0, 1, 2, 3].map((level) => {
      const tilt = side * level * 0.039;
      let height = 0;
      for (const p of tread) {
        const r = Math.hypot(p.y - origin.y, p.z - origin.z);
        height = Math.max(
          height,
          r * Math.cos(tilt) - (p.x - origin.x) * Math.sin(tilt),
        );
      }
      return height;
    });
    return { radius, heights, halfWidth: span.x / 2, hub };
  });
  for (const i of [0, 2]) {
    const a = centres[i],
      b = centres[i + 1];
    const track = (a.x - b.x) / 2,
      z = (a.z + b.z) / 2;
    a.set(track, a.y, z);
    b.set(-track, b.y, z);
  }
  return result;
}

export function rollWheels(
  wheels: T.Group[],
  forward: number,
  lateral: number,
  yaw: number,
  steer: number,
  slip: number,
  locked: boolean,
  dt: number,
  tyreSpeeds?: readonly [number, number, number, number],
) {
  // Partial Ackermann keeps the inside front wheel turning tighter than the
  // outside one, with reduced toe difference at the steering lock of a drift car.
  const wheelbase =
    wheels[0].parent!.parent!.position.z - wheels[2].parent!.parent!.position.z;
  wheels.forEach((wheel, i) => {
    const { x, z } = wheel.parent!.parent!.position;
    const angle =
      i < 2
        ? Math.atan2(
            Math.sin(steer),
            Math.cos(steer) - (0.32 * x * Math.sin(steer)) / wheelbase,
          )
        : 0;
    wheel.parent!.parent!.rotation.y = angle;
    // GLB wheel ordering varies. Physics always supplies left then right per axle.
    if (tyreSpeeds) {
      const speed = tyreSpeeds[(i < 2 ? 0 : 2) + (x < 0 ? 0 : 1)];
      wheel.rotation.x =
        (wheel.rotation.x + (speed * dt) / wheel.userData.radius) %
        (2 * Math.PI);
      return;
    }
    const velocity =
      (forward - yaw * x) * Math.cos(angle) +
      (lateral + yaw * z) * Math.sin(angle);
    const omega =
      i < 2
        ? velocity / wheel.userData.radius
        : locked
          ? 0
          : velocity / wheel.userData.radius +
            Math.sign(forward || 1) * slip * 20;
    wheel.rotation.x = (wheel.rotation.x + omega * dt) % (2 * Math.PI);
  });
}

// On these imports the stock aero shares a material with the body. Filter only
// the wing triangles on a separate index so returning to stock is lossless.
const spoilerBounds: Record<string, [RegExp, number, number]> = {
  sx180: [/^(plastic|XHROME)/, 0.843, -1.95],
  r32: [/^body15/, 0.933, -1.84],
  e30: [/^body15/, 0.969, -1.866],
  s15: [/^(wheel_bl|material_8)$/, 0.95, -2.06],
};
const trimmed = new WeakMap<T.BufferGeometry, T.BufferGeometry>();
export function withoutSpoiler(key: string, name: string, g: T.BufferGeometry) {
  const bounds = spoilerBounds[key];
  if (!bounds || !bounds[0].test(name)) return g;
  const cached = trimmed.get(g);
  if (cached) return cached;
  const [, y, z] = bounds,
    p = g.attributes.position,
    idx = g.index;
  const keep: number[] = [];
  const above = (i: number) => p.getY(i) > y && p.getZ(i) < z;
  for (let i = 0; i < (idx?.count ?? p.count); i += 3) {
    const a = idx?.getX(i) ?? i,
      b = idx?.getX(i + 1) ?? i + 1,
      c = idx?.getX(i + 2) ?? i + 2;
    if (!above(a) && !above(b) && !above(c)) keep.push(a, b, c);
  }
  const out = new T.BufferGeometry();
  for (const [k, attr] of Object.entries(g.attributes))
    out.setAttribute(k, attr);
  out.setIndex(keep);
  trimmed.set(g, out);
  return out;
}
