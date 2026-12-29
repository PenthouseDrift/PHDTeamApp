import * as T from "three";
import type { Tracker } from "./car-model";

// One instanced draw per material. Only upload the nearby cells when crossing
// an 80 m boundary, including a margin for the camera and long geometry.
export function streetscape(group: T.Group, { geo, tex, mat }: Tracker) {
  const dummy = new T.Object3D(),
    color = new T.Color();
  const meshes: T.InstancedMesh[] = [];
  const rebuild: ((x: number, z: number) => void)[] = [];
  const cube = geo(new T.BoxGeometry()),
    plane = geo(new T.PlaneGeometry());
  const unlit = (map?: T.Texture) =>
    mat(new T.MeshBasicMaterial({ map: map ?? null, toneMapped: false }));
  const basic = unlit();
  function batch(g: T.BufferGeometry, m: T.Material, range = 210) {
    const cells = new Map<number, number[]>();
    let mesh: T.InstancedMesh | undefined;
    rebuild.push((cx, cz) => {
      let count = 0;
      const radius = Math.ceil(range / 80);
      const visible: number[][] = [];
      for (let i = cx - radius; i <= cx + radius; i++)
        for (let j = cz - radius; j <= cz + radius; j++) {
          const arr = cells.get(i * 100 + j);
          if (arr) {
            visible.push(arr);
            count += arr.length / 19;
          }
        }
      if (!count) {
        if (mesh) mesh.count = 0;
        return;
      }
      if (!mesh || mesh.instanceMatrix.count < count) {
        if (mesh) {
          group.remove(mesh);
          mesh.dispose();
          meshes.splice(meshes.indexOf(mesh), 1);
        }
        mesh = new T.InstancedMesh(g, m, Math.ceil(count * 1.5));
        if (m instanceof T.MeshBasicMaterial && m.map && !m.transparent)
          mesh.layers.enable(2);
        mesh.frustumCulled = false;
        mesh.receiveShadow = false;
        mesh.instanceColor = new T.InstancedBufferAttribute(
          new Float32Array(mesh.instanceMatrix.count * 3),
          3,
        );
        meshes.push(mesh);
        group.add(mesh);
      }
      let k = 0;
      for (const arr of visible)
        for (let i = 0; i < arr.length; i += 19) {
          for (let j = 0; j < 16; j++)
            mesh.instanceMatrix.array[k * 16 + j] = arr[i + j];
          mesh.instanceColor!.setXYZ(k, arr[i + 16], arr[i + 17], arr[i + 18]);
          k++;
        }
      mesh.count = k;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
    });
    return (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      tint: number,
      yaw = 0,
      pitch = 0,
      roll = 0,
    ) => {
      const key = Math.floor(x / 80) * 100 + Math.floor(z / 80);
      let arr = cells.get(key);
      if (!arr) cells.set(key, (arr = []));
      dummy.position.set(x, y, z);
      dummy.rotation.set(pitch, yaw, roll, "YXZ");
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      color.setHex(tint);
      arr.push(...dummy.matrix.elements, color.r, color.g, color.b);
    };
  }
  function canvas(
    w: number,
    h: number,
    paint: (c: CanvasRenderingContext2D) => void,
  ) {
    const el = document.createElement("canvas");
    el.width = w;
    el.height = h;
    paint(el.getContext("2d")!);
    const t = tex(new T.CanvasTexture(el));
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  // World X is reversed, so reverse sign UVs to keep type readable.
  function panel(
    t: T.Texture,
    col = 0,
    row = 0,
    cols = 1,
    rows = 1,
    range = 215,
  ) {
    const g = geo(new T.PlaneGeometry());
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        (col + 0.993 - 0.986 * uv.getX(i)) / cols,
        1 - (row + 0.993 - 0.986 * uv.getY(i)) / rows,
      );
    const put = batch(g, unlit(t), range);
    return (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      yaw: number,
      tint = 0xffffff,
    ) => put(x, y, z, w, h, 1, tint, yaw);
  }
  function atlas(name: string) {
    const map = tex(
      new T.TextureLoader().load("/cards/drift-pro/v1/tokyo-" + name + ".jpg"),
    );
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    return [0, 1, 2, 3].map((i) => panel(map, i % 2, i >> 1, 2, 2));
  }
  const windows = canvas(512, 1024, (c) => {
    let seed = 1567;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    c.fillStyle = "#0b1020";
    c.fillRect(0, 0, 512, 1024);
    for (let j = 0; j < 16; j++) {
      const warm = random() < 0.35;
      c.fillStyle = "#293044";
      c.fillRect(0, j * 64, 512, 3);
      for (let k = 0; k < 16; k++) {
        const x = k * 32,
          y = j * 64 + 6,
          lit = random() > 0.62;
        const grad = c.createLinearGradient(0, y, 0, y + 48);
        grad.addColorStop(0, lit ? (warm ? "#ffe4ae" : "#d8f7ff") : "#323e54");
        grad.addColorStop(
          0.33,
          lit ? (warm ? "#997547" : "#5c7490") : "#192238",
        );
        grad.addColorStop(1, "#101520");
        c.fillStyle = grad;
        c.fillRect(x + 1, y, 30, 48);
        if (lit) {
          c.fillStyle = "#ffffeb";
          c.fillRect(x + 3, y + 5, 19, 2);
          c.fillStyle = "#171c25";
          c.fillRect(x + 7, y + 26, 9, 11);
        }
        c.fillStyle = "#212838";
        c.fillRect(x, y + 41, 31, 2);
      }
    }
  });
  const neon = canvas(1536, 512, (c) => {
    const titles = [
      "焼肉",
      "カラオケ",
      "居酒屋",
      "ラーメン",
      "ゲーム",
      "薬局",
      "ホテル",
      "寿司",
      "珈琲",
      "駐車場",
      "深夜営業",
      "古着",
    ];
    titles.forEach((title, i) => {
      const bg = [
        "#d02c24",
        "#0566a4",
        "#f9d492",
        "#ef3424",
        "#cf0c68",
        "#108380",
        "#1a274c",
        "#fcf0b2",
        "#63312d",
        "#224df4",
        "#e99930",
        "#56188f",
      ][i];
      c.fillStyle = bg;
      c.fillRect(128 * i, 0, 128, 512);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "900 90px sans-serif";
      c.strokeStyle = c.fillStyle = [2, 7, 10].includes(i)
        ? "#231421"
        : "#fffbe8";
      c.lineWidth = 4;
      c.strokeRect(128 * i + 7, 8, 114, 496);
      [...title].forEach((letter, k) =>
        c.fillText(
          letter,
          i * 128 + 64,
          26 + ((k + 0.5) * 460) / title.length,
          104,
        ),
      );
    });
  });
  const roadSign = canvas(768, 256, (c) => {
    c.fillStyle = "#0756aa";
    c.fillRect(0, 0, 768, 256);
    c.strokeStyle = "white";
    c.lineWidth = 8;
    c.strokeRect(6, 6, 756, 244);
    c.fillStyle = "white";
    c.font = "bold 58px sans-serif";
    c.fillText("渋谷駅", 42, 95);
    c.fillText("新宿", 530, 95);
    c.font = "bold 34px sans-serif";
    c.fillText("Shibuya Sta.", 35, 143);
    c.fillText("Shinjuku", 513, 143);
    c.font = "bold 90px sans-serif";
    c.fillText("←", 97, 224);
    c.fillText("↑", 553, 223);
    c.font = "bold 42px sans-serif";
    c.fillText("246", 323, 125);
  });
  function glow(reflection: boolean) {
    const map = canvas(256, 256, (c) => {
      const g = c.createRadialGradient(128, 128, 0, 128, 128, 127);
      g.addColorStop(0, "#fff");
      g.addColorStop(0.22, "#ffffff85");
      g.addColorStop(1, "#ffffff00");
      c.fillStyle = g;
      for (let j = 0; j < 256; j++) {
        c.globalAlpha = reflection ? 0.32 + 0.08 * Math.sin(j * 13.75) : 1;
        c.fillRect(0, j, 256, 1);
      }
    });
    return batch(
      plane,
      mat(
        new T.MeshBasicMaterial({
          map,
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          toneMapped: false,
          opacity: reflection ? 0.37 : 0.48,
        }),
      ),
      140,
    );
  }
  let prevX = Infinity,
    prevZ = Infinity;
  return {
    box: batch(cube, mat(new T.MeshStandardMaterial({ roughness: 0.72 })), 145),
    light: batch(cube, basic, 145),
    tower: batch(cube, unlit(windows), 300),
    round: batch(
      geo(new T.CylinderGeometry(0.5, 0.5, 1, 32)),
      unlit(windows),
      300,
    ),
    glow: glow(false),
    spill: glow(true),
    shops: atlas("shops"),
    ads: atlas("ads"),
    signs: Array.from({ length: 12 }, (_, i) => panel(neon, i, 0, 12, 1, 145)),
    direction: panel(roadSign),
    update(x: number, z: number) {
      const a = Math.floor(x / 80),
        b = Math.floor(z / 80);
      if (a === prevX && b === prevZ) return;
      prevX = a;
      prevZ = b;
      for (const build of rebuild) build(a, b);
    },
    dispose() {
      for (const m of meshes) m.dispose();
    },
  };
}
