import type { streetscape } from "./tokyo-materials";
import { tokyoBlocks } from "./city";

export function roadNetwork({
  box,
  light,
  spill,
  glow,
  direction,
}: ReturnType<typeof streetscape>) {
  const steel = 0x626877,
    dark = 0x242738,
    white = 0xa8afba,
    amber = 0xff9932,
    pi = Math.PI;
  const stripe = (
    x: number,
    z: number,
    w: number,
    h: number,
    a = 0,
    col = white,
  ) => light(x, -0.009, z, w, 0.006, h, col, a);
  for (let i = -5; i <= 5; i++)
    for (let j = -5; j < 5; j++) {
      for (const a of [0, pi / 2]) {
        const dx = Math.cos(a),
          dz = Math.sin(a);
        const x = a ? j * 140 + 70 : i * 140,
          z = a ? i * 140 : j * 140 + 70;
        const mark = (
          u: number,
          v: number,
          w: number,
          d: number,
          t = 0,
          c = white,
        ) => stripe(x + u * dx + v * dz, z - u * dz + v * dx, w, d, a + t, c);
        mark(0, 0, 0.16, 106, 0, amber);
        for (const s of [-1, 1]) {
          mark(s * 12, 0, 0.15, 102);
          mark(s * 6, -50 * s, 11.6, 0.42);
          for (let k = -45; k <= 45; k += 9) mark(s * 6, k, 0.14, 4);
          for (const lane of [3, 9]) {
            const u = lane * s;
            mark(u, -36 * s, 0.29, 4.1);
            for (const t of [-1, 1])
              mark(u + t * 0.45, -37.18 * s, 0.28, 2.25, s * t * 0.45);
          }
        }
      }
    }
  for (let x = -560; x <= 560; x += 140)
    for (let z = -560; z <= 560; z += 140) {
      for (let k = -11; k <= 11; k++)
        for (const t of [-15, 15]) {
          stripe(x + k, z + t, 0.54, 4);
          stripe(x + t, z + k, 4, 0.54);
        }
      if (x === 0 && z === 0)
        for (const s of [-1, 1])
          for (let i = -15; i <= 15; i++)
            stripe(i * 0.76, s * i * 0.76, 4, 0.56, (s * pi) / 4);
    }
  // Attach street furniture to the block corners, never to an empty lot.
  for (const { x, z, w, d, kind } of tokyoBlocks) {
    if (kind !== "tower") continue;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const px = x + sx * (w / 2 - 0.46),
          pz = z + sz * (d / 2 - 0.46);
        if (
          Math.abs(px - Math.round(px / 140) * 140) > 18 ||
          Math.abs(pz - Math.round(pz / 140) * 140) > 18
        )
          continue;
        box(px, 4.1, pz, 0.21, 8.2, 0.21, steel);
        box(px, 0.59, pz, 0.4, 1.17, 0.4, dark);
        const cross = sx === sz;
        const a = cross ? 0 : pi / 2;
        const ux = cross ? sx : 0,
          uz = cross ? 0 : sz;
        const pole = (
          u: number,
          y: number,
          width: number,
          h: number,
          depth: number,
          tint: number,
          lit = false,
        ) =>
          (lit ? light : box)(
            px + ux * u,
            y,
            pz + uz * u,
            width,
            h,
            depth,
            tint,
            a,
          );
        pole(4.2, 5.9, 8.5, 0.13, 0.14, steel);
        pole(7.5, 5.52, 1.92, 0.7, 0.48, 0x161a20);
        pole(2, 8.05, 4, 0.15, 0.16, steel);
        pole(3.7, 7.94, 1.4, 0.24, 0.58, dark);
        pole(3.7, 7.8, 1.34, 0.08, 0.5, 0xfff5dc, true);
        const beam = cross ? 0x34ffd1 : 0xff302a;
        for (const t of [-1, 1]) {
          const yaw = a + (t > 0 ? 0 : pi);
          const tx = px + ux * 7.5 + Math.sin(yaw) * 0.26,
            tz = pz + uz * 7.5 + Math.cos(yaw) * 0.26;
          for (let m = -1; m <= 1; m++) {
            const on = m === (cross ? 1 : -1);
            const bx = tx + Math.cos(yaw) * m * 0.6,
              bz = tz - Math.sin(yaw) * m * 0.6;
            light(bx, 5.5, bz, 0.36, 0.34, 0.06, on ? beam : 0x3a3c49, yaw);
            if (on) glow(bx, 5.5, bz, 2.8, 2.8, 1, beam, yaw);
          }
          glow(px + ux * 3.7, 7.76, pz + uz * 3.7, 6, 4, 1, 0xffedcc, yaw);
        }
        spill(
          px + ux * 6,
          -0.013,
          pz + uz * 6,
          16,
          29,
          1,
          0xffdea5,
          a,
          -pi / 2,
        );
        if (cross && Math.abs(px) < 160 && Math.abs(pz) < 160) {
          pole(4.35, 7.12, 6.5, 2.16, 0.18, steel);
          direction(
            px + ux * 4.35,
            7.12,
            pz + sz * 0.11,
            6.42,
            2.11,
            sz === 1 ? 0 : pi,
          );
        }
      }
    // Utility poles and overhead lines follow the long side of each block.
    const a = w > d ? 0 : pi / 2,
      len = Math.max(w, d),
      dx = Math.cos(a),
      dz = Math.sin(a);
    const bx = x + dz * (w / 2 - 0.85),
      bz = z + dx * (d / 2 - 0.85);
    for (const t of [-1, 0, 1]) {
      const u = t * (len / 2 - 3);
      box(bx + dx * u, 5.5, bz - dz * u, 0.16, 11, 0.16, steel);
      box(bx + dx * u, 10.33, bz - dz * u, 0.19, 0.14, 1.66, steel, a);
      box(bx + dx * u, 8.44, bz - dz * u, 0.56, 1, 0.58, steel, a);
      for (const side of [-1, 1]) {
        const mid = (side * (len / 2 - 3)) / 2;
        for (const seg of [-1, 1]) {
          const v = mid + (seg * (len / 2 - 3)) / 4;
          box(
            bx + dx * v + dz * t * 0.6,
            9.95,
            bz - dz * v + dx * t * 0.6,
            (len / 2 - 3) / 2 + 0.1,
            0.053,
            0.053,
            dark,
            a,
            0,
            seg * 0.03,
          );
        }
      }
    }
  }
  // Elevated steel railway over the northern boulevard.
  for (let x = -700; x <= 700; x += 35) {
    box(x, 8.1, 140, 35, 1.25, 8, steel);
    for (const s of [-1, 1]) {
      box(x, 8.5, 140 + s * 4, 35, 1.54, 0.3, 0x31534d);
      light(x, 7.43, 140 + s * 3.4, 6, 0.11, 0.35, 0xffd691);
      spill(x, -0.016, 140 + s * 4, 16, 15, 1, 0xffad61, 0, -pi / 2);
    }
    if (x % 140 === 0) continue;
    for (const s of [-1, 1]) {
      box(x, 3.7, 140 + s * 16.85, 1.35, 7.6, 1.35, steel);
      box(x, 7.2, 140 + s * 8.65, 1.6, 0.8, 17, steel);
    }
  }
}
