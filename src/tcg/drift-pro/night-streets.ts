import { skyline } from "./tokyo-sky";
import { station } from "./tokyo-station";
import { Group } from "three";
import type { Tracker } from "./car-model";
import { tokyoBlocks, district } from "./city";
import { streetscape } from "./tokyo-materials";
import { roadNetwork } from "./tokyo-roads";

export function nightStreets(tracker: Tracker) {
  const group = new Group();
  const sky = skyline(tracker);
  group.add(sky);
  const kit = streetscape(group, tracker);
  const { box, light, tower, round, glow, spill, shops, ads, signs } = kit;
  const steel = 0x515569,
    stone = 0x848496,
    black = 0x191e2c;
  const colors = [0xff5a23, 0x4d93ff, 0xff286c, 0xf8af45];
  const pi = Math.PI;
  let seed = 749;
  const rnd = (max: number) =>
    Math.floor(((seed = (seed * 16807) % 2147483647) * max) / 2147483647);
  for (const b of tokyoBlocks) {
    const { x, z, w, d, kind } = b;
    if (kind === "station") continue;
    if (kind === "wall") {
      box(x, 1, z, w, 2, d, steel);
      light(x, 1.88, z, w + 0.05, 0.1, d + 0.05, 0xff7440);
      continue;
    }
    const area = district(x, z, true).name;
    const ginza = area === "Ginza",
      bay = area === "Odaiba",
      core = area === "Shibuya";
    // The pavement edge follows the simulation footprint. Shop doors sit
    // behind it and all the poles and rails remain on that pavement.
    box(x, 0.07, z, w, 0.2, d, stone);
    box(x, 4.72, z, w - 5, 9.2, d - 5, black);
    const n = w > d ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const bw = (w - 7) / n - 1,
        bd = d - 9 - rnd(9),
        cx = x + (w - 7) * ((i + 0.5) / n - 0.5);
      const h = bay
        ? 10 + rnd(19)
        : ginza
          ? 23 + rnd(33)
          : 14 + rnd(core ? 54 : 75);
      const tint = [0xf2faff, 0xadbad4, 0xffcf98, 0x899bc6][rnd(4)];
      const curved = i === 0 && ((core && z > 0) || rnd(6) === 0);
      if (curved) {
        const diameter = Math.min(bw, bd);
        round(cx, 9 + h / 2, z, diameter, h, diameter, tint);
        for (let k = 0; k < 4; k++)
          round(
            cx,
            9 + (k * h) / 4,
            z,
            diameter + 0.3,
            0.56,
            diameter + 0.3,
            0xe4edff,
          );
        round(cx, 10 + h, z, diameter * 0.7, 3, diameter * 0.7, 0x8090a5);
      } else {
        tower(cx, 9 + h / 2, z, bw, h, bd, tint);
        const crown = 3 + rnd(16);
        tower(cx, 9 + h + crown / 2, z, bw * 0.68, crown, bd * 0.69, 0x99aacc);
        if (rnd(3) === 0)
          for (const side of [-1, 1])
            light(
              cx + side * (bw / 2 - 0.14),
              9 + h / 2,
              z,
              0.35,
              h,
              bd + 0.18,
              0x48718f,
            );
      }
      if (rnd(3) === 0) {
        box(cx, h + 20, z, 0.28, 25, 0.28, steel);
        light(cx, 32.6 + h, z, 0.55, 0.6, 0.55, 0xff3025);
      }
    }
    for (let face = 0; face < 4; face++) {
      const a = (face * pi) / 2,
        nx = Math.sin(a),
        nz = Math.cos(a);
      const length = (face % 2 ? d : w) - 5,
        depth = (face % 2 ? w : d) / 2;
      const count = Math.round(length / (bay ? 16 : 11)),
        width = length / count;
      const px = (u: number, out: number) =>
        x + nz * u + nx * (depth - 2.5 + out);
      const pz = (u: number, out: number) =>
        z - nx * u + nz * (depth - 2.5 + out);
      const part = (
        u: number,
        y: number,
        out: number,
        sx: number,
        sy: number,
        sz: number,
        tint: number,
        lit = false,
      ) => (lit ? light : box)(px(u, out), y, pz(u, out), sx, sy, sz, tint, a);
      part(0, 0.174, 1.3, length, 0.012, 0.23, 0xe3ae48);
      part(0, 0.135, 2.42, length, 0.09, 0.16, 0x99999f);
      let prev = -1;
      for (let j = 0; j < count; j++) {
        const u = (j + 0.5) * width - length / 2;
        let k = ginza && j % 2 === 0 ? 3 : rnd(4);
        if (k === prev) k = (k + 1) % 4;
        prev = k;
        const h = 8.9 + rnd(4) * 0.65,
          tint = colors[k];
        part(u, h / 2 + 0.15, -0.42, width - 0.05, h, 0.9, black);
        shops[k](
          px(u, 0.05),
          0.17 + h / 2,
          pz(u, 0.05),
          width - 0.06,
          h,
          a,
          ginza ? 0xf0e3cc : 0xd4cee5,
        );
        part(u, h + 0.17, -0.6, width, 0.26, 1.7, steel);
        part(u - width / 2, 4.55, 0.15, 0.19, 8.8, 0.28, steel);
        // Canopies, light strips and trim protrude into the arcade.
        const eave = [0.45, 0.445, 0.505, 0.34][k] * h + 0.15;
        part(
          u,
          eave,
          0.52,
          width - 0.34,
          0.19,
          1.05,
          k === 0 ? 0xa02119 : black,
        );
        part(
          u,
          eave - 0.1,
          1.03,
          width - 0.34,
          0.056,
          0.06,
          k === 3 ? 0xffcc81 : tint,
          true,
        );
        spill(px(u, 4), -0.016, pz(u, 4), width * 1.5, 21, 1, tint, a, -pi / 2);
        if (j % 2 === 0 || core) {
          const pos = u + width * 0.37,
            sign = rnd(signs.length),
            sh = 4.6 + rnd(5),
            y = 5 + sh * 0.5;
          part(pos, y, 1.18, 0.27, sh + 0.22, 1.86, black);
          for (const side of [-1, 1]) {
            const yaw = a + (side * pi) / 2;
            signs[sign](
              px(pos + side * 0.15, 1.18),
              y,
              pz(pos + side * 0.15, 1.18),
              1.76,
              sh,
              yaw,
            );
            glow(
              px(pos + side * 0.18, 1.18),
              y,
              pz(pos + side * 0.18, 1.18),
              5,
              sh * 1.55,
              1,
              tint,
              yaw,
            );
          }
        }
        if (j % 3 === 1) {
          // Vending machine with backlit cans, coin slot and collection hatch.
          part(u, 1.08, 0.61, 1.27, 1.83, 0.82, rnd(2) ? 0xe03324 : 0xeeeeee);
          part(u, 1.52, 1.03, 1.14, 0.8, 0.03, 0xb5d4ed, true);
          for (let r = 0; r < 3; r++)
            for (let col = 0; col < 7; col++)
              part(
                u + (col - 3) * 0.15,
                1.3 + r * 0.24,
                1.055,
                0.093,
                0.16,
                0.03,
                colors[(col + r) % 4],
                true,
              );
          part(u, 0.46, 1.04, 0.81, 0.2, 0.05, black);
          part(u + 0.39, 0.91, 1.04, 0.22, 0.21, 0.05, black);
        }
        if (j % 2 === 1) {
          part(u, 0.65, 2.26, width * 0.72, 0.08, 0.08, stone);
          for (const dir of [-1, 1])
            part(u + dir * width * 0.36, 0.47, 2.26, 0.09, 0.77, 0.09, stone);
        }
        // Narrow upper floors behind the retail row break up the skyline.
        const stories = 1 + rnd(ginza ? 3 : 6);
        if (!bay && rnd(4) !== 0) {
          tower(
            px(u, -3),
            h + stories * 1.7,
            pz(u, -3),
            width - 0.31,
            stories * 3.4,
            5.6,
            [0xe2dcba, 0x98a8ba, 0xb1ccff][rnd(3)],
            a,
          );
        }
      }
      if (!bay && (core || rnd(3) === 0)) {
        const wAd = Math.min(length * 0.84, core ? 28 : 19),
          hAd = wAd * 0.56;
        const u = (rnd(3) - 1) * 0.3 * (length - wAd),
          y = 11.6 + hAd / 2;
        part(u, y, -0.38, wAd + 0.6, hAd + 0.65, 1.2, black);
        ads[rnd(4)](px(u, 0.24), y, pz(u, 0.24), wAd, hAd, a);
        part(u, y - hAd * 0.5 - 0.4, 0.15, wAd + 0.8, 0.21, 1.4, steel);
        for (const side of [-1, 1])
          part(u + side * wAd * 0.38, 10.42, -0.3, 0.41, 3, 0.6, steel);
      }
    }
  }
  roadNetwork(kit);
  const train = station(group, tracker, kit);
  return {
    group,
    update(x: number, z: number, time: number) {
      sky.position.set(x, 133, z);
      kit.update(x, z);
      train.move(time);
    },
    dispose() {
      train.dispose();
      kit.dispose();
    },
  };
}
