import * as T from "three";
import type { Tracker } from "./car-model";
import type { streetscape } from "./tokyo-materials";

export function station(
  group: T.Group,
  { geo, mat, tex }: Tracker,
  { round, light, box, shops, spill }: ReturnType<typeof streetscape>,
) {
  const pi = Math.PI,
    cx = -44,
    cz = 44;
  round(cx, 6, cz, 53, 12, 53, 0xd8e3f7);
  round(cx, 23, cz, 50, 23, 50, 0xffffff);
  round(cx, 42, cz, 43, 15, 43, 0xffe8dd);
  round(cx, 51, cz, 30, 4, 30, 0xaaaabb);
  const atlas = tex(
    new T.TextureLoader().load("/cards/drift-pro/v1/tokyo-ads.jpg"),
  );
  atlas.colorSpace = T.SRGBColorSpace;
  const curved = geo(
    new T.CylinderGeometry(25.3, 25.3, 21, 96, 1, true, pi / 2),
  );
  // Assign a different independent UV range to each quarter of the wrap.
  const panels = geo(curved.toNonIndexed());
  const coords = panels.attributes.uv;
  for (let start = 0; start < coords.count; start += 3) {
    const u =
      (coords.getX(start) + coords.getX(start + 1) + coords.getX(start + 2)) /
      3;
    const k = Math.floor(u * 4);
    for (let i = start; i < start + 3; i++)
      coords.setXY(
        i,
        ((k % 2) + 0.994 - (coords.getX(i) * 4 - k) * 0.988) / 2,
        (1 - (k >> 1) + 0.006 + 0.988 * coords.getY(i)) / 2,
      );
  }
  const screen = new T.Mesh(
    panels,
    mat(new T.MeshBasicMaterial({ map: atlas, toneMapped: false })),
  );
  screen.position.set(cx, 22.5, cz);
  screen.layers.enable(2);
  group.add(screen);
  for (let i = 0; i < 16; i++) {
    const a = (i * pi) / 8,
      dx = Math.sin(a),
      dz = Math.cos(a);
    shops[(i % 2) + 2](cx + dx * 26.58, 5.2, cz + dz * 26.58, 10.54, 10.12, a);
    for (const y of [10.5, 11.6, 33.4, 34.1]) {
      const r = y > 12 ? 25.6 : 26.7;
      light(
        cx + dx * r,
        y,
        cz + dz * r,
        r * 0.4,
        0.23,
        0.45,
        y > 12 ? 0xff4661 : 0x79ecff,
        a,
      );
    }
    box(cx + dx * 25.65, 11.05, cz + dz * 25.65, 10.54, 0.96, 2.4, 0x242635, a);
    spill(
      cx + dx * 30,
      -0.016,
      cz + dz * 30,
      15,
      18,
      1,
      i % 2 ? 0xf23b69 : 0x78cbff,
      a,
      -pi / 2,
    );
  }
  // A commuter train crosses above the road on the north viaduct.
  const strip = document.createElement("canvas");
  strip.width = 1024;
  strip.height = 192;
  const c = strip.getContext("2d")!;
  c.fillStyle = "#858c99";
  c.fillRect(0, 0, 1024, 192);
  c.fillStyle = "#c4c7c9";
  c.fillRect(0, 9, 1024, 143);
  c.fillStyle = "#92bd39";
  c.fillRect(0, 102, 1024, 18);
  c.fillStyle = "#252936";
  c.fillRect(0, 160, 1024, 32);
  for (let k = 0; k < 4; k++) {
    const x = 256 * k;
    c.fillStyle = "#464850";
    c.fillRect(x + 9, 21, 92, 133);
    c.fillStyle = "#aaaeb1";
    c.fillRect(x + 12, 23, 86, 128);
    c.fillStyle = "#313440";
    c.fillRect(x + 54, 21, 2, 133);
    c.fillRect(x + 111, 29, 137, 68);
    c.fillStyle = "#fff5cb";
    c.fillRect(x + 114, 32, 131, 61);
    c.fillRect(x + 18, 35, 29, 56);
    c.fillRect(x + 63, 35, 29, 56);
    c.fillStyle = "#574e47";
    c.fillRect(x + 176, 32, 5, 61);
    for (let n = 0; n < 4; n++) {
      c.beginPath();
      c.arc(x + 126 + n * 31, 84 - (n % 2) * 9, 9, 0, 2 * pi);
      c.fill();
      c.fillRect(x + 117 + n * 31, 85 - (n % 2) * 9, 18, 8 + (n % 2) * 9);
    }
  }
  const trainMap = tex(new T.CanvasTexture(strip));
  trainMap.colorSpace = T.SRGBColorSpace;
  const train = new T.InstancedMesh(
    geo(new T.BoxGeometry(18, 3.65, 3)),
    mat(new T.MeshBasicMaterial({ map: trainMap, toneMapped: false })),
    7,
  );
  for (let i = 0; i < 7; i++)
    train.setMatrixAt(i, new T.Matrix4().makeTranslation(i * 18.35, 0, 0));
  train.position.set(0, 10.6, 140);
  train.layers.enable(2);
  group.add(train);
  return {
    move(time: number) {
      train.position.x = ((time * 16 + 770) % 1550) - 900;
    },
    dispose() {
      train.dispose();
    },
  };
}
