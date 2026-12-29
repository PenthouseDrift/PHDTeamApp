import {
  CanvasTexture,
  Color,
  DodecahedronGeometry,
  DoubleSide,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Float32BufferAttribute,
  SRGBColorSpace,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Tracker } from "./car-model";
import type { Track } from "./track";

// Crossed cards give even distant trees an irregular, layered silhouette.
// Generate the canopy once at load, with deterministic detail.
function cedar() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#604435";
  g.fillRect(122, 20, 12, 492);
  let seed = 7;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  for (let row = 94; row > 0; row--) {
    const y = 4 + row * 4.42;
    for (const side of [-1, 1]) {
      const span = side * (5 + row * 1.16) * (0.48 + random() * 0.52);
      const tip = y + Math.abs(span) * (0.16 + random() * 0.19);
      g.strokeStyle = ["#4c6560", "#263e39", "#34564a", "#5a7261", "#819074"][
        Math.floor(random() * 5)
      ];
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(128, y);
      g.lineTo(128 + span, tip);
      for (let i = 0; i < 24; i++) {
        const t = random(),
          x = 128 + t * span,
          z = y + (tip - y) * t;
        g.moveTo(x, z);
        g.lineTo(
          x + side * (1 - t) * 12,
          z + (random() - 0.28) * (8 + (1 - t) * 35),
        );
      }
      g.stroke();
    }
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}
export function ridge(track: Track, { geo, mat, tex }: Tracker) {
  const terrain = geo(new PlaneGeometry(920, 920, 184, 184));
  terrain.rotateX(-Math.PI / 2);
  terrain.translate(120, 0, 110);
  const positions = terrain.getAttribute("position");
  const trees = [],
    rocks = [];
  const colors = [];
  const obj = new Object3D();
  const points = track.samples.filter((_, i) => i % 6 === 0);
  const tint = new Color();
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      z = positions.getZ(i);
    let distance = Infinity;
    for (const p of points)
      distance = Math.min(distance, (p.x - x) ** 2 + (p.z - z) ** 2);
    const gap = Math.sqrt(distance) - 15;
    const y =
      Math.max(0, gap) *
        (0.57 +
          0.18 * Math.sin(x * 0.055) +
          0.13 * Math.cos(z * 0.09) +
          0.08 * Math.sin(0.13 * (x + z))) -
      0.15;
    positions.setY(i, y);
    const variation = Math.sin(i * 73.27) * 0.5 + 0.5;
    tint
      .setHex(y > 65 ? 0x939699 : y > 24 ? 0x6d7167 : 0x626640)
      .multiplyScalar(0.67 + 0.33 * variation);
    colors.push(tint.r, tint.g, tint.b);
    if (gap > 0 && gap < 93 && variation > 0.49) {
      const h = 10 + Math.sin(i * 4.3) * 4 + variation * 4;
      obj.position.set(
        x + Math.sin(i) * 2,
        y + h * 0.5 - 1.5,
        z + Math.cos(i) * 2,
      );
      obj.rotation.set(0, i * 0.791, 0);
      obj.scale.set(h * 0.52, h, h * 0.52);
      obj.updateMatrix();
      trees.push(obj.matrix.clone());
    } else if (gap > 0 && gap < 23 && variation < 0.17) {
      obj.position.set(x, y, z);
      obj.rotation.set(i * 0.35, i * 0.71, 0);
      obj.scale.set(2.4 + variation * 9, 2 + variation * 8, 3.2);
      obj.updateMatrix();
      rocks.push(obj.matrix.clone());
    }
  }
  terrain.setAttribute("color", new Float32BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  const hills = new Mesh(
    terrain,
    mat(new MeshStandardMaterial({ vertexColors: true })),
  );
  const front = geo(new PlaneGeometry(1, 1)),
    side = geo(front.clone().rotateY(Math.PI / 2));
  const forest = new InstancedMesh(
    geo(mergeGeometries([front, side])),
    mat(
      new MeshBasicMaterial({
        map: tex(cedar()),
        side: DoubleSide,
        alphaTest: 0.36,
      }),
    ),
    trees.length,
  );
  trees.forEach((matrix, i) => {
    forest.setMatrixAt(i, matrix);
    forest.setColorAt(
      i,
      tint.setHex([0xc0c5b7, 0x84b1aa, 0xa9b2bc, 0xf3d8ae][i % 4]),
    );
  });
  const outcrops = new InstancedMesh(
    geo(new DodecahedronGeometry(1)),
    mat(new MeshStandardMaterial({ flatShading: true })),
    rocks.length,
  );
  rocks.forEach((m, i) => {
    outcrops.setMatrixAt(i, m);
    outcrops.setColorAt(i, tint.setHex(i % 2 ? 0x615c52 : 0x595856));
  });
  const signs = track.samples.filter((s, i) => s.k !== 0 && i % 12 === 0);
  const image = document.createElement("canvas");
  image.width = 128;
  image.height = 128;
  const g = image.getContext("2d")!;
  g.fillStyle = "#171914";
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "#ffbf27";
  g.lineWidth = 30;
  g.beginPath();
  g.moveTo(38, 0);
  g.lineTo(92, 64);
  g.lineTo(38, 128);
  g.stroke();
  const map = tex(new CanvasTexture(image));
  map.colorSpace = SRGBColorSpace;
  const markers = new InstancedMesh(
    geo(new PlaneGeometry(1.3, 1.3)),
    mat(new MeshBasicMaterial({ map, side: DoubleSide })),
    signs.length,
  );
  obj.scale.set(1, 1, 1);
  signs.forEach((p, i) => {
    const sign = Math.sign(p.k);
    const offset = -sign * (track.halfWidth + 0.2);
    obj.position.set(p.x + p.nx * offset, 1.46, p.z + p.nz * offset);
    obj.rotation.set(
      0,
      Math.atan2(p.tx, p.tz) + Math.PI - sign * 0.84,
      sign < 0 ? Math.PI : 0,
    );
    obj.updateMatrix();
    markers.setMatrixAt(i, obj.matrix);
  });
  hills.receiveShadow = outcrops.receiveShadow = true;
  hills.add(forest, outcrops, markers);
  return {
    hills,
    dispose: () => {
      forest.dispose();
      outcrops.dispose();
      markers.dispose();
    },
  };
}
