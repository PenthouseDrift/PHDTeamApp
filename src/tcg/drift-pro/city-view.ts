import { nightStreets } from "./night-streets";
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  SRGBColorSpace,
} from "three";
import type { Tracker } from "./car-model";
import { blocks, figureEight } from "./city";

export function createCity({ geo, mat, tex }: Tracker, tokyo = false) {
  if (tokyo) return nightStreets({ geo, mat, tex });
  const group = new Group();

  const cube = geo(new BoxGeometry());
  const transform = new Object3D();
  type Part = [number, number, number, number, number, number, number, number?];
  const solid: Part[] = [],
    glass: Part[] = [],
    paint: Part[] = [];
  const amber = 0xffab31,
    white = 0xe4e5d6,
    blue = 0x30e4ed,
    steel = 0x303a48;
  for (const [i, b] of blocks.entries()) {
    const { x, z, w, d, height: h, kind } = b;
    const accent = i % 2 ? amber : blue;
    const base = (y: number, height: number, color: number, pad = 0) =>
      solid.push([x, y, z, w + pad, height, d + pad, color]);
    if (kind === "tower") {
      base(2, 4, steel);
      glass.push([
        x,
        h / 2 + 2,
        z,
        w - 0.4,
        h - 4,
        d - 0.4,
        i % 2 ? 0xb4d6eb : 0xe1efff,
      ]);
      base(4, 0.44, accent);
      base(h, 0.6, steel);
      solid.push([x, h + 2, z, 17, 4, 22, steel]);
      for (const s of [-1, 1])
        for (const t of [-1, 1])
          solid.push([
            x + s * (w / 2 - 0.5),
            h / 2,
            z + t * (d / 2 - 0.5),
            1.2,
            h,
            1.2,
            0x566372,
          ]);
    } else if (kind === "park" || kind === "island") {
      base(0.4, 0.8, kind === "park" ? 0x657c47 : steel);
      base(0.84, 0.14, kind === "park" ? 0x425c34 : accent);
      if (kind === "park") {
        for (let k = 0; k < 9; k++) {
          const a = x + ((k % 3) - 1) * 7,
            c = z + (Math.floor(k / 3) - 1) * 7;
          solid.push(
            [a, 3, c, 1, 6, 1, 0x5b4135],
            [
              a,
              7 + (k % 3),
              c,
              6,
              7 + (k % 4),
              6,
              k % 2 ? 0x324c35 : 0x506c42,
              0.4 * k,
            ],
          );
        }
      } else {
        for (const t of [-1, 1])
          solid.push(
            [x + t * 2, 7, z, 2, 14, 2, steel],
            [x + t * 2, 14, z, 2, 1, 2, accent],
          );
        for (let k = 0; k < 48; k++) {
          const a = (k * Math.PI) / 24;
          paint.push([
            x + Math.sin(a) * 24,
            0.006,
            z + Math.cos(a) * 24,
            2.5,
            0.012,
            0.25,
            accent,
            a,
          ]);
        }
      }
    } else if (kind === "cargo") {
      for (let k = 0; k < h; k += 3.5)
        for (let j = -3; j <= 3; j++) {
          const cx = x + (w > d ? j * 12 : 0),
            cz = z + (d > w ? j * 12 : 0);
          solid.push([
            cx,
            k + 1.7,
            cz,
            w > d ? 11.9 : 6,
            3.4,
            d > w ? 11.9 : 6,
            [0xb34832, 0x287176, 0x2e496a, 0xe5a23a][(j + 3 + i + k * 2) % 4],
          ]);
          for (const t of [-1, 1])
            solid.push([
              cx + t * (w > d ? 5.7 : 2.8),
              k + 1.7,
              cz,
              0.22,
              3.4,
              d > w ? 12 : 6.08,
              steel,
            ]);
        }
    } else if (kind === "shed") {
      base(h / 2, h, 0x72787c);
      base(h, 0.6, steel);
      base(h - 1, 0.6, amber);
      for (const s of [-1, 1])
        for (const t of [-1, 0, 1]) {
          solid.push(
            [x + t * 18, 3.6, z + (s * d) / 2, 12, 7.2, 0.2, steel],
            [x + (s * w) / 2, 3.6, z + t * 18, 0.2, 7.2, 12, steel],
          );
          solid.push(
            [x + t * 18, 7.4, z + (s * d) / 2, 11, 0.26, 0.4, white],
            [x + (s * w) / 2, 7.4, z + t * 18, 0.4, 0.26, 11, white],
          );
        }
    } else {
      base(1, 2, steel);
      base(2, 0.25, amber);
    }
  }
  // Broken centre lines stop before junctions. Leave the central skid pad completely open.
  for (let i = -5; i <= 5; i++)
    for (let j = -5; j < 5; j++) {
      const x = i * 140,
        z = j * 140 + 70;
      if (!i && Math.abs(z) < 140) continue;
      for (let k = -48; k <= 48; k += 12) {
        paint.push(
          [x, 0, z + k, 0.19, 0.012, 6, amber],
          [z + k, 0, x, 6, 0.012, 0.19, amber],
        );
      }
      for (const t of [-1, 1]) {
        paint.push(
          [x + t * 12, 0, z, 0.14, 0.012, 100, white],
          [z, 0, x + t * 12, 100, 0.012, 0.14, white],
        );
      }
    }
  for (let i = 1; i < figureEight.length; i++) {
    const a = figureEight[i - 1],
      b = figureEight[i];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    for (const side of [-1, 1]) {
      const x = (a.x + b.x) / 2 + (side * 8 * dz) / length;
      const z = (a.z + b.z) / 2 - (side * 8 * dx) / length;
      if (Math.abs(z) > 12)
        paint.push([
          x,
          0.006,
          z,
          0.65,
          0.016,
          length + 0.15,
          i % 6 < 3 ? white : z > 0 ? blue : amber,
          angle,
        ]);
    }
    if (i % 2)
      paint.push([
        (a.x + b.x) / 2,
        0.004,
        (a.z + b.z) / 2,
        0.26,
        0.014,
        length * 0.8,
        white,
        angle,
      ]);
  }
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#243444";
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 16; j++) {
      ctx.fillStyle =
        (i * 17 + j * 3) % 19 === 0
          ? "#ffdfa2"
          : ["#718fa2", "#587489", "#47617b"][(i * j + i + j) % 3];
      ctx.fillRect(i * 32 + 1, j * 32 + 2, 30, 24);
      ctx.fillStyle = "#131b3077";
      ctx.fillRect(i * 32 + 15, j * 32, 2, 28);
      ctx.fillRect(i * 32, j * 32 + 17, 32, 2);
    }
  const windows = tex(new CanvasTexture(canvas));
  windows.colorSpace = SRGBColorSpace;
  const meshes: InstancedMesh[] = [];
  for (const parts of [solid, glass, paint]) {
    if (!parts.length) continue;
    const mesh = new InstancedMesh(
      cube,
      mat(
        new MeshStandardMaterial(
          parts === glass
            ? {
                map: windows,
                emissiveMap: windows,
                emissive: 0,
                metalness: 0.32,
                roughness: 0.32,
              }
            : {},
        ),
      ),
      parts.length,
    );
    parts.forEach(([x, y, z, w, h, d, tint, a = 0], i) => {
      transform.position.set(x, y, z);
      transform.scale.set(w, h, d);
      transform.rotation.y = a;
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      mesh.setColorAt(i, new Color(tint));
    });
    mesh.receiveShadow = true;
    mesh.castShadow = parts !== paint;
    group.add(mesh);
    meshes.push(mesh);
  }
  return {
    group,
    update: undefined,
    dispose: () => {
      meshes.forEach((m) => m.dispose());
    },
  };
}
