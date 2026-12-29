import {
  BackSide,
  CanvasTexture,
  CylinderGeometry,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
} from "three";
import type { Tracker } from "./car-model";

// A distant ring beyond the playable map follows camera translation, so no
// extra city blocks need to be rendered to fill the ends of long boulevards.
export function skyline({ tex, geo, mat }: Tracker) {
  const image = document.createElement("canvas");
  image.width = 4096;
  image.height = 768;
  const c = image.getContext("2d")!;
  const sky = c.createLinearGradient(0, 0, 0, 695);
  sky.addColorStop(0, "#11162a");
  sky.addColorStop(0.53, "#282d4a");
  sky.addColorStop(0.86, "#72546e");
  sky.addColorStop(1, "#2b2b42");
  c.fillStyle = sky;
  c.fillRect(0, 0, 4096, 768);
  let state = 143;
  const rand = (m: number) =>
    Math.floor(((state = (state * 16807) % 2147483647) * m) / 2147483647);
  for (let n = 0; n < 2; n++) {
    for (let x = 0; x < 4096;) {
      const w = 14 + rand(44),
        y = 680 - rand(n ? 95 : 156);
      c.fillStyle = n ? "#252941" : "#393850";
      c.fillRect(x, y, w, 768 - y);
      c.fillRect(x + w * 0.2, y - 5, w * 0.58, 6);
      if (rand(3) === 1) {
        c.fillRect(x + w / 2, y - 25, 2, 26);
        c.fillStyle = "#ee5955";
        c.fillRect(x + w / 2, y - 26, 2, 2);
      }
      for (let k = 3; k < w - 2; k += 5)
        for (let j = y + 4; j < 705; j += 6)
          if (rand(4) === 0) {
            c.fillStyle = rand(3) === 0 ? "#987968" : "#75849e";
            c.fillRect(x + k, j, 3, 2);
          }
      x += w + rand(6);
    }
  }
  // Warm lattice mast visible down the main avenue.
  c.save();
  c.translate(2031, 709);
  c.scale(0.64, 0.72);
  c.globalAlpha = 0.78;
  const glow = c.createRadialGradient(0, -163, 1, 0, -163, 90);
  glow.addColorStop(0, "#ff713360");
  glow.addColorStop(1, "#ff442000");
  c.fillStyle = glow;
  c.fillRect(-90, -270, 180, 180);
  for (let i = 0; i < 24; i++) {
    const w = 3 + 31 * (1 - i / 24) ** 2;
    c.strokeStyle = i % 6 === 0 ? "#ffe3a9" : "#fa8238";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-w, -i * 9);
    c.lineTo(w, -(i + 1) * 9);
    c.lineTo(w, -i * 9);
    c.lineTo(-w, -(i + 1) * 9);
    c.closePath();
    c.stroke();
  }
  c.fillStyle = "#ffac56";
  c.fillRect(-1, -277, 2, 63);
  for (const y of [-214, -142]) {
    c.fillRect(-13, y, 26, 9);
    c.fillStyle = "#fff5c0";
    c.fillRect(-12, y + 1, 24, 4);
  }
  c.fillStyle = "#ff3725";
  c.fillRect(-2, -279, 4, 4);
  c.restore();
  // Silhouettes in front of the foot of the mast.
  for (let x = 1970; x < 2090; x += 12) {
    const top = 665 - rand(28);
    c.fillStyle = "#23273e";
    c.fillRect(x, top, 13, 756 - top);
    for (let y = top + 5; y < 697; y += 6) {
      c.fillStyle = rand(2) ? "#746576" : "#555570";
      c.fillRect(x + 3, y, 4, 2);
    }
  }
  const map = tex(new CanvasTexture(image));
  map.colorSpace = SRGBColorSpace;
  const ring = new Mesh(
    geo(new CylinderGeometry(280, 280, 330, 96, 1, true, Math.PI)),
    mat(
      new MeshBasicMaterial({
        map,
        side: BackSide,
        toneMapped: false,
        fog: false,
        depthWrite: false,
      }),
    ),
  );
  ring.renderOrder = -2;
  ring.layers.enable(2);
  return ring;
}
