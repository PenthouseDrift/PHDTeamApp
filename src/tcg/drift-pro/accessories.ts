import { frontLip } from "./front-lip";
import { kits } from "./body-kits";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Tracker } from "./car-model";
import type { CarBuild } from "./cosmetics";

// In car space +Z is the nose. Measure the shell without mirrors, wheels or aerials.
export function measureShell(panels: T.Mesh[]) {
  let nose = 0,
    tail = 0,
    roof = 0,
    width = 0;
  for (const panel of panels) {
    const p = panel.geometry.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i)),
        y = p.getY(i),
        z = p.getZ(i);
      if (y > 0.1 && y < 0.72) {
        nose = Math.max(nose, z);
        tail = Math.min(tail, z);
        width = Math.max(width, x);
      }
      if (x < 0.55 && Math.abs(z) < 0.78 && x > 0.07) roof = Math.max(roof, y);
    }
  }
  return { nose, tail, roof, width };
}
export function accessories(
  body: T.Group,
  b: CarBuild,
  key: string,
  shell: ReturnType<typeof measureShell>,
  centres: T.Vector3[],
  paint: T.Material,
  { geo, mat }: Tracker,
) {
  const { roof } = shell;
  const front = centres[0].z - 0.42,
    rear = centres[2].z + 0.42;
  const material = (color: string, metalness = 0.32) =>
    mat(new T.MeshStandardMaterial({ color, metalness, roughness: 0.3 }));
  const carbon = material("#191d25"),
    satin = material("#39414b", 0.6);
  const batches = new Map<T.Material, T.Mesh[]>();
  function add(
    g: T.BufferGeometry,
    m: T.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x, y, z);
    if (!batches.has(m)) batches.set(m, []);
    batches.get(m)!.push(mesh);
    return mesh;
  }
  function block(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    a: number,
    h: number,
    d: number,
    r = 0.014,
  ) {
    return add(new RoundedBoxGeometry(a, h, d, 1, r), m, x, y, z);
  }
  const sides = [-1, 1];
  const kit = kits[key];
  const [backWidth, midWidth, frontWidth, sillY] = kit.sill;
  const [rearMount, backY, frontMount, frontY] = kit.roof;
  const roofMid = (rearMount + frontMount) / 2;
  // Sweep each cross-section through its own bumper or rocker contour.
  function sweep(
    m: T.Material,
    wide: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    sideways: boolean,
    bend: (t: number) => number,
  ) {
    const g = new T.BoxGeometry(
      wide,
      h,
      d,
      sideways ? 1 : 28,
      1,
      sideways ? 18 : 1,
    );
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (sideways) p.setX(i, p.getX(i) + bend(p.getZ(i) / d + 0.5));
      else p.setZ(i, p.getZ(i) + bend((Math.abs(p.getX(i)) * 2) / wide));
    }
    g.computeVertexNormals();
    return add(g, m, x, y, z);
  }
  if (b.skirts !== "none") {
    const wide = b.skirts === "barge",
      aero = b.skirts !== "carbon";
    const length = front - rear,
      mid = (front + rear) / 2;
    for (const side of sides) {
      const curve = (t: number) =>
        side *
        ((1 - t) * backWidth +
          t * frontWidth +
          4 * t * (1 - t) * (midWidth - (frontWidth + backWidth) / 2));
      sweep(
        carbon,
        wide ? 0.205 : 0.145,
        0.037,
        length,
        side * (wide ? -0.022 : -0.036),
        sillY - 0.014,
        mid,
        true,
        curve,
      );
      sweep(
        aero ? paint : carbon,
        0.082,
        0.086,
        length,
        side * -0.027,
        sillY + 0.026,
        mid,
        true,
        curve,
      );
      if (aero) {
        block(
          carbon,
          side * (curve(0.08) * side + (wide ? 0.069 : 0.029)),
          sillY + 0.037,
          rear + 0.128,
          0.022,
          0.115,
          0.252,
        ).rotation.x = 0.28;
        if (wide)
          block(
            satin,
            side * (frontWidth + 0.055),
            sillY + 0.017,
            front - 0.113,
            0.024,
            0.096,
            0.213,
          ).rotation.x = -0.25;
      }
    }
  }
  if (b.frontBumper !== "stock") {
    add(
      frontLip(key, b.frontBumper),
      b.frontBumper === "street" ? paint : carbon,
      0,
      0,
      0,
    );
  }
  if (b.rearBumper !== "stock") {
    const direction = -1;
    const [center, shoulder, corner, width, bottom] = kit.rear;
    const shape = (t: number) =>
      direction *
      (center +
        (shoulder - center) * t * t +
        (corner - center - (shoulder - center)) * t ** 5);
    const race = b.rearBumper === "race";
    const depth = 0.072,
      lip = Math.max(0.09, bottom - 0.085);
    sweep(
      carbon,
      2 * width,
      0.049,
      0.23 + depth,
      0,
      lip,
      (direction * (depth - 0.23)) / 2,
      false,
      shape,
    );
    sweep(
      carbon,
      2 * width - 0.025,
      bottom + 0.063 - lip,
      0.164,
      0,
      (lip + bottom + 0.063) / 2,
      direction * -0.059,
      false,
      shape,
    );
    for (const side of sides) {
      const edge = side * (width - 0.015);
      block(
        carbon,
        edge,
        lip + 0.049,
        shape(1) - direction * 0.07,
        0.033,
        0.105,
        0.245,
      ).rotation.x = direction * 0.19;
    }
    for (const k of [-2, -1, 0, 1, 2]) {
      const x = k * width * 0.205;
      if (Math.abs(Math.abs(x) - kit.tip[0]) < 0.125) continue;
      block(
        satin,
        x,
        lip - 0.012,
        shape(Math.abs(x) / width) + 0.059,
        0.022,
        0.088,
        0.372,
      ).rotation.x = 0.17;
    }
    if (race)
      block(
        mat(new T.MeshBasicMaterial({ color: "#ff321b" })),
        0,
        lip + 0.082,
        -center - 0.03,
        0.168,
        0.055,
        0.04,
      );
  }
  if (b.wing !== "none") {
    const [deckZ, deckY, span] = kit.deck;
    const duck = b.wing === "ducktail",
      swan = b.wing === "swan",
      dual = b.wing === "double";
    const rise = duck
      ? 0.058
      : dual
        ? 0.465
        : b.wing === "chassis"
          ? 0.524
          : swan
            ? 0.362
            : 0.302;
    const top = deckY + rise,
      z = deckZ - (duck ? 0.065 : 0.113);
    const half = span * (duck ? 0.91 : 1.032);
    const blade = sweep(
      carbon,
      half * 2,
      duck ? 0.069 : 0.036,
      duck ? 0.17 : 0.238,
      0,
      top,
      z,
      false,
      (t) => 0.096 * t * t,
    );
    blade.rotation.x = duck ? 0.32 : 0.118;
    if (duck) {
      // A low spoiler needs a continuous plinth, particularly on sloping hatchbacks.
      sweep(
        paint,
        half * 1.92,
        0.097,
        0.135,
        0,
        deckY - 0.004,
        z + 0.02,
        false,
        (t) => 0.096 * t * t,
      );
    }
    for (const side of sides) {
      if (duck) continue;
      const x = side * Math.min(0.48, span * 0.56);
      const base = b.wing === "chassis" ? kit.rear[4] : deckY - 0.055;
      const mount = b.wing === "chassis" ? -kit.rear[0] - 0.04 : deckZ;
      const end = z + (swan ? 0.111 : 0);
      const dy = top - base,
        dz = end - mount;
      block(satin, x, base + 0.018, mount, 0.107, 0.064, 0.193);
      block(
        carbon,
        x,
        (top + base) / 2,
        (mount + end) / 2,
        0.031,
        Math.hypot(dy, dz) + 0.034,
        0.079,
      ).rotation.x = Math.atan2(dz, dy);
      if (swan) block(carbon, x, top + 0.03, z + 0.043, 0.032, 0.047, 0.206);
      block(
        carbon,
        side * half,
        top - (dual ? 0.053 : 0),
        z + 0.079,
        0.024,
        dual ? 0.215 : 0.119,
        0.316,
      ).rotation.x = 0.16;
    }
    if (dual)
      sweep(
        carbon,
        half * 2,
        0.028,
        0.185,
        0,
        top - 0.122,
        z + 0.034,
        false,
        (t) => 0.096 * t * t,
      ).rotation.x = 0.14;
  }
  if (b.exhaust !== "single" || b.tips !== "titanium") {
    const metal = material(
      b.tips === "black"
        ? "#292932"
        : b.tips === "chrome"
          ? "#e1e6eb"
          : "#8272ee",
      0.82,
    );
    const hole = material("#060607", 0);
    for (const side of ["single", "canister"].includes(b.exhaust)
      ? [1]
      : sides) {
      const lateral = b.exhaust === "side";
      for (const off of b.exhaust === "quad" ? [-0.053, 0.053] : [0]) {
        const radius = b.exhaust === "quad" ? 0.045 : 0.059;
        const x = lateral
            ? side * (backWidth + (b.skirts === "barge" ? 0.128 : 0.083))
            : side * kit.tip[0] + off,
          y = lateral ? sillY + 0.03 : kit.tip[1],
          z = lateral
            ? rear + 0.32
            : -kit.rear[0] - (b.rearBumper === "stock" ? 0.043 : 0.095);
        const axis = new T.Vector3(lateral ? side : 0, 0, lateral ? 0 : -1);
        const pipe = add(
          new T.CylinderGeometry(radius, radius, 0.49, 32),
          satin,
          x,
          y,
          z,
        );
        pipe.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis);
        pipe.position.addScaledVector(axis, -0.245);
        const collar = add(
          new T.CylinderGeometry(radius * 1.07, radius * 1.07, 0.078, 32),
          metal,
          x,
          y,
          z,
        );
        collar.quaternion.copy(pipe.quaternion);
        collar.position.addScaledVector(axis, -0.037);
        const cap = add(new T.CircleGeometry(radius * 0.82, 24), hole, x, y, z);
        cap.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), axis);
        cap.position.addScaledVector(axis, 0.003);
      }
    }
  }
  if (b.roof === "scoop") {
    block(
      paint,
      0,
      roof + 0.015,
      roofMid,
      0.49,
      0.142,
      0.64,
      0.063,
    ).rotation.x = -0.107;
    block(carbon, 0, roof + 0.063, roofMid + 0.316, 0.375, 0.052, 0.022);
  } else if (b.roof === "box" || b.roof === "touring" || b.roof === "rack") {
    for (const [z, y] of [
      [rearMount, backY],
      [frontMount, frontY],
    ]) {
      const base = y - 0.031,
        top = roof + 0.052;
      for (const side of sides) {
        block(
          carbon,
          side * 0.45,
          (base + top) / 2,
          z,
          0.094,
          top - base,
          0.114,
        );
        block(satin, side * 0.45, base + 0.024, z, 0.118, 0.038, 0.162);
      }
      block(
        satin,
        0,
        roof + 0.073,
        z,
        Math.min(1.21, midWidth * 1.35),
        0.055,
        0.088,
      );
    }
    if (b.roof !== "rack") {
      const large = b.roof === "touring";
      const length = frontMount - rearMount + (large ? 1.05 : 0.685),
        width = large ? 0.93 : 0.76;
      block(carbon, 0, roof + 0.155, roofMid, width, 0.134, length, 0.067);
      const lid = block(
        large ? paint : satin,
        0,
        roof + 0.25,
        roofMid,
        width + 0.02,
        0.245,
        length + 0.02,
        0.122,
      );
      const pos = lid.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        const t = Math.max(0, (pos.getZ(i) / length) * 2);
        pos.setY(i, (pos.getY(i) + 0.08) * (1 - 0.68 * t * t) - 0.08);
        pos.setX(i, pos.getX(i) * (1 - 0.15 * t * t));
      }
      lid.geometry.computeVertexNormals();
      block(
        carbon,
        0,
        roof + 0.194,
        roofMid,
        width + 0.025,
        0.026,
        length + 0.026,
      );
    }
  }

  // Bake static attachments into car space, one draw call per finish.
  for (const [finish, meshes] of batches) {
    const pieces = meshes.map((mesh) => {
      mesh.updateMatrix();
      const g = mesh.geometry;
      return (g.index ? g.toNonIndexed() : g).applyMatrix4(mesh.matrix);
    });
    const merged = mergeGeometries(pieces);
    const bundle = new T.Mesh(geo(merged), finish);
    bundle.name = "Body kit";
    body.add(bundle);
  }
}
