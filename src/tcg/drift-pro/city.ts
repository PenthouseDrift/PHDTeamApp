import { CAR_HALF_LENGTH, CAR_HALF_WIDTH, type CarState } from "./physics";
export const limit = 720;
export const districts = [
  { name: "Pulse Plaza", x: 0, z: -70 },
  { name: "Glass Mile", x: 280, z: 280 },
  { name: "Freight Yard", x: -420, z: 280 },
  { name: "Pine Loop", x: -420, z: -420 },
  { name: "Foundry", x: 420, z: -420 },
];
export const tokyoStops = districts.map((d, i) => ({
  ...d,
  x: d.x - 3,
  z: i === 0 ? -85 : d.z,
  name: ["Shibuya", "Shinjuku", "Ikebukuro", "Odaiba", "Ginza"][i],
}));
export function district(x: number, z: number, tokyo = false) {
  const stops = tokyo ? tokyoStops : districts;
  if (Math.max(Math.abs(x), Math.abs(z)) < 140) return stops[0];
  return stops[z >= 0 ? (x >= 0 ? 1 : 2) : x < 0 ? 3 : 4];
}
// Centreline shared by the painted practice route and the navigation display.
export const figureEight = Array.from({ length: 201 }, (_, i) => {
  const a = (i * Math.PI) / 100;
  return { x: 38 * Math.sin(2 * a), z: 104 * Math.sin(a) };
});
export type Block = {
  x: number;
  z: number;
  w: number;
  d: number;
  height: number;
  kind: string;
};
export const blocks: Block[] = [];
function place(
  x: number,
  z: number,
  w: number,
  d: number,
  height: number,
  kind: string,
) {
  blocks.push({ x, z, w, d, height, kind });
}
for (let i = -5; i < 5; i++)
  for (let j = -5; j < 5; j++) {
    const x = i * 140 + 70,
      z = j * 140 + 70;
    const n = (i + 5) * 11 + j + 5;
    switch (district(x, z).name) {
      case "Pulse Plaza":
        place(x, z, 17, 17, 1, "island");
        break;
      case "Pine Loop":
        place(
          x + 22 * Math.sin(n),
          z + 20 * Math.cos(n),
          24 + (n % 17),
          24 + (n % 17),
          1,
          "park",
        );
        break;
      case "Freight Yard":
        for (const k of [-36, 0, 36])
          place(
            x + (i % 2 ? k : 0),
            z + (i % 2 ? 0 : k),
            i % 2 ? 6 : 84,
            i % 2 ? 84 : 6,
            4 + 3 * (n % 3),
            "cargo",
          );
        break;
      case "Glass Mile":
        for (const u of [-29, 29])
          for (const v of [-29, 29])
            place(
              x + u,
              z + v,
              47,
              47,
              20 + Math.abs((n * 31 + u * 3 + v) % 88),
              "tower",
            );
        break;
      default:
        place(x, z, i % 2 ? 98 : 65, i % 2 ? 65 : 98, 9 + (n % 9), "shed");
    }
  }
for (const side of [-1, 1]) {
  place(side * (limit + 1), 0, 2, 1444, 2, "wall");
  place(0, side * (limit + 1), 1444, 2, 2, "wall");
}
export const tokyoBlocks = blocks.filter((b) => b.kind === "wall");
for (let i = -5; i < 5; i++)
  for (let j = -5; j < 5; j++) {
    const x = i * 140 + 70,
      z = j * 140 + 70;
    const n = (i + 5) * 10 + j + 5;
    if (n % 7 === 3) continue;
    for (const side of [-1, 1]) {
      const horizontal = n % 3 === 0;
      tokyoBlocks.push({
        x: x + (horizontal ? 0 : side * 31),
        z: z + (horizontal ? side * 31 : 0),
        w: horizontal ? 108 : 46,
        d: horizontal ? 46 : 108,
        height: 14 + ((n * 37 + side * 11 + 12) % 63),
        kind: "tower",
      });
    }
  }
// Stepped collision envelope for the round station plaza on the vacant
// north-west corner of the central crossing.
for (let i = -5; i <= 5; i++) {
  const z = 44 + i * 5;
  tokyoBlocks.push({
    kind: "station",
    x: -44,
    z,
    w: 2 * Math.sqrt(27 ** 2 - (5 * i) ** 2),
    d: 5,
    height: 42,
  });
}
function indexBlocks(source: Block[]) {
  const cells = new Map<number, Block[]>();

  for (const b of source) {
    for (let x = b.x - b.w / 2 - 16; x < b.x + b.w / 2 + 86; x += 70)
      for (let z = b.z - b.d / 2 - 16; z < b.z + b.d / 2 + 86; z += 70) {
        const k = key(x, z);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k)!.push(b);
      }
  }
  return cells;
}
function key(x: number, z: number) {
  return Math.floor(x / 70) * 100 + Math.floor(z / 70);
}
const day = indexBlocks(blocks),
  night = indexBlocks(tokyoBlocks);
export function clearCamera(
  x: number,
  z: number,
  tx: number,
  tz: number,
  tokyo = false,
) {
  const nearby = (tokyo ? night : day).get(key(x, z));
  if (nearby)
    for (let i = 1; i <= 20; i++) {
      const px = x + ((tx - x) * i) / 20,
        pz = z + ((tz - z) * i) / 20;
      if (
        nearby.some(
          (b) =>
            Math.abs(px - b.x) < b.w / 2 + 0.45 &&
            Math.abs(pz - b.z) < b.d / 2 + 0.45,
        )
      )
        return (i - 1) / 20;
    }
  return 1;
}
// Resolve three overlapping discs along the body against the visible footprints.
export function collideCity(c: CarState, tokyo = false) {
  const nearby = (tokyo ? night : day).get(key(c.x, c.z));
  if (!nearby) return 0;
  let impact = 0;
  const r = CAR_HALF_WIDTH,
    l = CAR_HALF_LENGTH - r;
  const fx = Math.sin(c.h),
    fz = Math.cos(c.h);
  for (const b of nearby)
    for (let s = -1; s <= 1; s++) {
      const x = c.x + s * l * fx - b.x,
        z = c.z + s * l * fz - b.z;
      const dx = x - Math.max(-b.w / 2, Math.min(b.w / 2, x)),
        dz = z - Math.max(-b.d / 2, Math.min(b.d / 2, z));
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist >= r || !dist) continue;
      const nx = dx / dist,
        nz = dz / dist;
      c.x += nx * (r - dist);
      c.z += nz * (r - dist);
      const hit = -(nx * c.vx + nz * c.vz);
      if (hit > 0) {
        impact = Math.max(impact, hit);
        c.vx += 1.16 * hit * nx;
        c.vz += 1.16 * hit * nz;
        c.w *= 0.78;
      }
    }
  return impact;
}
