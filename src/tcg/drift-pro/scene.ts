import { rainSurface } from "./rain-surface";
import { ridge } from "./ridge";
import { createCity } from "./city-view";
import { clearCamera } from "./city";
import { rollWheels } from "./fitment";
/**
 * Drift Run's 3D view (three.js): the arena, the track and its walls, the zones and markers, the car, tyre smoke, skid marks and
 * the chase camera. It only draws: the run itself lives in DriftSim, so the view can be as light or as rich as a phone allows.
 *
 * Kept playable on phones: no real-time shadows (a soft blob under the car instead) and no post-processing (glows are cheap
 * additive sprites), reflections from one small pre-baked environment, repeated scenery drawn as instances, one draw call each
 * for the smoke and the skid marks, and the resolution steps down by itself if frames start taking too long.
 */
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SpotLight,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Texture,
} from "three";

import { coupe, type Resources } from "./vehicle";
import { type CarLook } from "./car-model";
import { STOCK_BUILD, smokeHex, underglowHex } from "./cosmetics";
import {
  CAR_HALF_LENGTH,
  CAR_HALF_WIDTH,
  carMotion,
  type CarInput,
} from "./physics";
import type { DriftSim } from "./sim";
import type { Track } from "./track";

/** How the car looks: the card's tier colours, picture, driver and team. */
export type DriftLook = CarLook;

export interface DriftView {
  /** Move everything to where the run is now and draw a frame. `dt` is the real time since the last frame. */
  frame(
    sim: DriftSim,
    dt: number,
    input: CarInput,
    orbit?: number,
    close?: boolean,
  ): void;
  resize(): void;
  /** Light up a checkpoint gate: 0 is the start line, then the checkpoints in order. */
  flashGate(index: number): void;
  dispose(): void;
}

const SMOKE_COUNT = 180;
const SMOKE_LIFE = 1.5;
const SKID_QUADS = 1600;
const SKID_WIDTH = 0.26;

/** Average frame time that makes the resolution step down, and the one that lets it step back up. */
const SLOW_FRAME = 1 / 42;
const FAST_FRAME = 1 / 56;

/** A soft round blob, for shadows and glows. */
function radial(inner: string): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const grd = g.createRadialGradient(32, 32, 1, 32, 32, 32);
    grd.addColorStop(0, inner);
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function canvasTexture(
  size: number,
  draw: (g: CanvasRenderingContext2D, s: number) => void,
): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (g) draw(g, size);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export function createDriftView(
  canvas: HTMLCanvasElement,
  track: Track,
  look: DriftLook,
  assets: Resources,
): DriftView {
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  // Phones (touch screens) get the lighter car paint and a lower resolution ceiling. Either way the resolution adapts below.
  const phone =
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(pointer: coarse)").matches;

  const maxRatio = Math.min(dpr, phone ? 1.5 : 2);
  const minRatio = Math.min(1, maxRatio) * 0.7;
  let ratio = maxRatio;
  const context =
    canvas.getContext("webgl2", {
      alpha: false,
      antialias: !phone,
      powerPreference: phone ? "default" : "high-performance",
    }) ?? canvas.getContext("webgl2", { antialias: false });
  if (!context)
    throw new Error(
      "WebGL 2 unavailable. Update Android System WebView and Chrome, then reopen DriftClash.",
    );
  const renderer = new WebGLRenderer({
    canvas,
    context,
    alpha: false,
    antialias: !phone,
  });
  renderer.setPixelRatio(ratio);
  renderer.setClearColor(0x07080c, 1);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const textures: Texture[] = [];
  const geo = <T extends BufferGeometry>(g: T) => (geometries.push(g), g);
  const mat = <T extends Material>(m: T) => (materials.push(m), m);
  const tex = <T extends Texture>(t: T) => (textures.push(t), t);

  const scene = new Scene();
  scene.fog = new Fog(0xc1b8ad, 70, 330);
  scene.environment = assets.sky;
  scene.background = assets.sky;
  scene.backgroundIntensity = 0.87;
  scene.environmentIntensity = 0.92;
  renderer.toneMappingExposure = 1.03;
  scene.add(new HemisphereLight(0xfff7e7, 0x6e798f, 0.45));
  const sun = new DirectionalLight(0xffdfb0, 1.65);
  scene.add(sun, sun.target);
  renderer.shadowMap.enabled = true;
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
  Object.assign(sun.shadow.camera, {
    left: -9,
    right: 9,
    top: 9,
    bottom: -9,
    near: 0.2,
    far: 55,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.0001;
  // The run is worked out with heading 0 along +z and a right turn swinging toward +x. three.js looks the other way round:
  // from behind a car facing +z, +x is on the screen's left. So everything drawn sits in a world mirrored left to right, which
  // puts a right turn (and the stick pushed right) on the right of the screen. The camera is mirrored to match below.
  const world = new Group();
  world.scale.x = -1;
  scene.add(world);

  // A shared, unshadowed beam illuminates the road ahead at night.
  const headlights = track.tokyo
    ? new SpotLight(0xd8efff, 310, 42, 0.48, 0.72, 1.55)
    : null;
  const streetLight = track.tokyo
    ? new PointLight(0xff6340, 0, 16, 1.65)
    : null;
  if (streetLight) world.add(streetLight);
  if (headlights) world.add(headlights, headlights.target);
  const camera = new PerspectiveCamera(60, 1, 0.1, 400);

  function asphalt(x: number, y: number) {
    const maps = [assets.diff, assets.normal, assets.rough].map((source) => {
      const t = tex(source.clone());
      t.wrapS = t.wrapT = RepeatWrapping;
      t.repeat.set(x, y);
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      t.needsUpdate = true;
      return t;
    });
    return mat(
      new MeshStandardMaterial({
        map: maps[0],
        normalMap: maps[1],
        roughnessMap: maps[2],
        normalScale: new Vector2(0.32, 0.32),
        roughness: 0.84,
        side: DoubleSide,
      }),
    );
  }
  const floor = new Mesh(geo(new PlaneGeometry(800, 800)), asphalt(156, 156));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.022;
  floor.receiveShadow = true;
  world.add(floor);
  const city =
    track.freeRoam && !track.mountain
      ? createCity({ geo, mat, tex }, track.tokyo)
      : null;
  if (city) {
    world.add(city.group);
    floor.scale.set(2, 2, 1);
    for (const t of [
      floor.material.map,
      floor.material.normalMap,
      floor.material.roughnessMap,
    ])
      t?.repeat.set(312, 312);
  }
  const grass = tex(assets.grass.clone());
  grass.wrapS = grass.wrapT = RepeatWrapping;
  grass.repeat.set(41, 41);
  grass.anisotropy = 8;
  grass.needsUpdate = true;
  const grassField = mat(
    new MeshStandardMaterial({ map: grass, roughness: 1, color: 0xbcc499 }),
  );
  const paddock = floor.material;
  const rain = track.tokyo ? rainSurface(paddock, phone) : null;
  const course = new Group();
  world.add(course);
  const mountain = track.mountain ? ridge(track, { geo, mat, tex }) : null;
  if (mountain) course.add(mountain.hills);
  const daylight = scene.fog,
    nightFog = new Fog(0x252941, 44, 232),
    nightSky = new Color(0x11162a);
  const mist = new Fog(0xc4d1cb, 55, 300);
  const { samples, halfWidth: hw } = track;
  const n = samples.length;

  /** A flat strip along the track between two sideways offsets, over a stretch of the lap (wrapping round the start). */
  const strip = (
    offA: number,
    offB: number,
    y: number,
    s0 = 0,
    s1 = track.length,
    vScale = 6,
  ): BufferGeometry => {
    const idx: number[] = [];
    if (s1 - s0 >= track.length - 0.5) {
      for (let i = 0; i <= n; i++) idx.push(i % n);
    } else {
      const wrap = (s: number) =>
        ((s % track.length) + track.length) % track.length;
      const a = wrap(s0);
      const len = s1 - s0;
      for (let i = 0; i < n; i++) {
        const ds = wrap(samples[i].s - a);
        if (ds <= len) idx.push(i);
      }
      idx.sort((p, q) => wrap(samples[p].s - a) - wrap(samples[q].s - a));
    }
    const pos = new Float32Array(idx.length * 6);
    const uv = new Float32Array(idx.length * 4);
    const index: number[] = [];
    idx.forEach((si, k) => {
      const sm = samples[si];
      pos.set(
        [
          sm.x + sm.nx * offA,
          y,
          sm.z + sm.nz * offA,
          sm.x + sm.nx * offB,
          y,
          sm.z + sm.nz * offB,
        ],
        k * 6,
      );
      const v =
        (k === idx.length - 1 && idx.length > n ? track.length : sm.s) / vScale;
      uv.set([0, v, 1, v], k * 4);
      if (k > 0) {
        const a0 = (k - 1) * 2;
        index.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
      }
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return geo(g);
  };

  // ---- The track surface, its edge lines, and the start line.
  const road = new Mesh(strip(-hw, hw, 0.01), asphalt(3, 1));
  road.receiveShadow = true;
  course.add(road);
  const lineMat = mat(
    new MeshBasicMaterial({ color: 0xe9edf3, side: DoubleSide }),
  );
  course.add(new Mesh(strip(hw - 0.55, hw - 0.3, 0.02), lineMat));
  course.add(new Mesh(strip(-hw + 0.3, -hw + 0.55, 0.02), lineMat));
  const checker = tex(
    canvasTexture(64, (g, s) => {
      const c = s / 8;
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          g.fillStyle = (x + y) % 2 ? "#111" : "#f4f4f4";
          g.fillRect(x * c, y * c, c, c);
        }
    }),
  );
  checker.repeat.set(3, 1);
  if (mountain)
    course.add(
      new Mesh(
        strip(-0.09, 0.09, 0.024),
        mat(new MeshBasicMaterial({ color: 0xffaa39, side: DoubleSide })),
      ),
    );
  else
    course.add(
      new Mesh(
        strip(-hw, hw, 0.025, track.length - 1.2, track.length + 1.2, 2.4),
        mat(new MeshBasicMaterial({ map: checker, side: DoubleSide })),
      ),
    );

  // ---- Angle zones: a tint across the track through each corner, brighter while the car is in it.
  const zoneMats = track.zones.map(() =>
    mat(
      new MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
        side: DoubleSide,
      }),
    ),
  );
  track.zones.forEach((z, i) => {
    course.add(new Mesh(strip(-hw, hw, 0.03, z.s0, z.s1), zoneMats[i]));
    course.add(
      new Mesh(
        strip(-hw, hw, 0.035, z.s0, z.s0 + 0.6),
        mat(new MeshBasicMaterial({ color: 0x67e8f9, side: DoubleSide })),
      ),
    );
  });

  // ---- Clipping points: a glowing strip along the wall where the tail should go, and a post on the wall.
  const clipMats = track.clips.map(() =>
    mat(
      new MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        side: DoubleSide,
      }),
    ),
  );
  const postGeo = geo(new CylinderGeometry(0.14, 0.14, 2.8, 10));
  const postMat = mat(new MeshBasicMaterial({ color: 0xfbbf24 }));
  track.clips.forEach((c, i) => {
    const inner = c.side * (hw - 1.4);
    const outer = c.side * hw;
    course.add(
      new Mesh(
        strip(
          Math.min(inner, outer),
          Math.max(inner, outer),
          0.04,
          c.s - 6,
          c.s + 6,
        ),
        clipMats[i],
      ),
    );
    const sm = samples[Math.round((c.s / track.length) * n) % n];
    const post = new Mesh(postGeo, postMat);
    post.position.set(
      sm.x + sm.nx * c.side * (hw + 0.18),
      1.4,
      sm.z + sm.nz * c.side * (hw + 0.18),
    );
    course.add(post);
  });

  // ---- Kerbs: red and white on the inside of every corner, where the apex is.
  const kerbTex = tex(
    canvasTexture(32, (g, sz) => {
      g.fillStyle = "#e11d48";
      g.fillRect(0, 0, sz, sz / 2);
      g.fillStyle = "#f4f4f5";
      g.fillRect(0, sz / 2, sz, sz / 2);
    }),
  );
  const kerbMat = mat(
    new MeshLambertMaterial({ map: kerbTex, side: DoubleSide }),
  );
  track.zones.forEach((z) => {
    const inner = z.turn * hw;
    const edge = z.turn * (hw - 1.1);
    course.add(
      new Mesh(
        strip(
          Math.min(inner, edge),
          Math.max(inner, edge),
          0.024,
          z.s0 - 3,
          z.s1,
          2,
        ),
        kerbMat,
      ),
    );
  });

  // Corrugated steel barriers with weathered posts.
  const count = Math.floor(n / 6);
  const posts = new InstancedMesh(
    geo(new BoxGeometry(0.18, 0.92, 0.19)),
    mat(new MeshStandardMaterial({ color: 0x484b4d, roughness: 0.66 })),
    count * 2,
  );
  for (let k = 0; k < count; k++)
    for (let j = 0; j < 2; j++) {
      const p = samples[k * 6],
        d = (j === 0 ? -1 : 1) * (hw + 0.07);
      posts.setMatrixAt(
        k * 2 + j,
        new Matrix4().makeTranslation(p.x + p.nx * d, 0.42, p.z + p.nz * d),
      );
    }
  course.add(posts);
  const rail = mat(
    new MeshStandardMaterial({
      color: 0x858890,
      roughness: 0.44,
      metalness: 0.63,
      side: DoubleSide,
    }),
  );
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const pos: number[] = [],
        idx: number[] = [];
      for (let j = 0; j <= n; j++) {
        const sm = samples[j % n];
        for (const k of [i, i + 1]) {
          const d = side * (hw - 0.08 - (k % 2) * 0.055);
          pos.push(sm.x + sm.nx * d, 0.21 + k * 0.099, sm.z + sm.nz * d);
        }
        if (j) {
          const a = (j - 1) * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const geometry = geo(new BufferGeometry());
      geometry.setAttribute(
        "position",
        new BufferAttribute(new Float32Array(pos), 3),
      );
      geometry.setIndex(idx);
      geometry.computeVertexNormals();
      course.add(new Mesh(geometry, rail));
    }
  }
  // Stack worn rubber safety barriers in the runoff beyond each scoring bend.
  const stacks: Matrix4[] = [];
  track.zones.forEach((z) => {
    for (let s = z.s0; s < z.s1; s += 0.78) {
      const p = samples[Math.round((s / track.length) * n) % n],
        d = -z.turn * (hw + 0.85);
      for (let row = 0; row < 4; row++)
        stacks.push(
          new Matrix4().makeTranslation(
            p.x + p.nx * d,
            0.13 + row * 0.255,
            p.z + p.nz * d,
          ),
        );
    }
  });
  const tyres = new InstancedMesh(
    geo(new CylinderGeometry(0.38, 0.38, 0.24, 16)),
    mat(new MeshStandardMaterial({ roughness: 0.94 })),
    stacks.length,
  );
  stacks.forEach((m, i) => {
    tyres.setMatrixAt(i, m);
    tyres.setColorAt(
      i,
      new Color(Math.floor(i / 20) % 2 ? 0x22232a : 0xa14029),
    );
  });
  tyres.castShadow = true;
  course.add(tyres);
  const signTexture = tex(
    canvasTexture(512, (g, s) => {
      g.fillStyle = "#15161a";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#ffac22";
      g.fillRect(0, 0, s, 22);
      g.fillRect(0, s - 22, s, 22);
      g.scale(1, 4);
      g.font = "italic 900 52px Arial";
      g.textAlign = "center";
      g.fillStyle = "#fff";
      g.fillText("DRIFT CLASH", 256, 83, 455);
    }),
  );
  signTexture.repeat.x = -1;
  const signMat = mat(
    new MeshStandardMaterial({ map: signTexture, side: DoubleSide }),
  );
  // Service bays at the edge of the paddock. Local coordinates keep the bay centred on the selected car.
  const pit = new Group();
  world.add(pit);
  const steel = mat(
    new MeshStandardMaterial({
      color: "#222731",
      metalness: 0.6,
      roughness: 0.56,
    }),
  );
  const yellow = mat(new MeshStandardMaterial({ color: "#efa228" }));
  const shutter = tex(
    canvasTexture(512, (g, s) => {
      g.fillStyle = "#484d51";
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < s; i += 12) {
        g.fillStyle = "#14191c";
        g.fillRect(0, i, s, 3);
        g.fillStyle = "#737a81";
        g.fillRect(0, i + 3, s, 1);
      }
    }),
  );
  const closed = mat(
    new MeshStandardMaterial({
      map: shutter,
      metalness: 0.52,
      roughness: 0.61,
    }),
  );
  const light = mat(new MeshBasicMaterial({ color: "#fffbe8" }));
  const unit = geo(new BoxGeometry());
  function panel(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    m: Material,
  ) {
    const mesh = new Mesh(unit, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.receiveShadow = true;
    pit.add(mesh);
  }
  for (let j = -3; j <= 3; j++) {
    const x = j * 5.8;
    panel(x, 2.6, -11, 5.81, 5.2, 1, steel);
    panel(x, 1.95, -10.46, 5.1, 3.9, 0.12, closed);
    panel(x, 4.2, -9.9, 5.8, 0.12, 2.1, steel);
    panel(x, 4.1, -9, 4.9, 0.055, 0.1, light);
    panel(x + 2.78, 1.9, -10.23, 0.22, 3.8, 0.45, yellow);
    panel(x + 2.78, 0.006, -6, 0.09, 0.014, 7.9, yellow);
    if (j % 2 === 0) panel(x, 4.7, -10.39, 4.4, 0.8, 0.09, signMat);
  }
  for (const side of [-1, 1]) {
    panel(side * 1.95, 0.001, 0, 0.08, 0.012, 6.6, yellow);
    for (const z of [-3.25, 3.25])
      panel(side * 1.52, 0.001, z, 0.9, 0.012, 0.09, yellow);
  }
  for (const zone of track.zones) {
    const s = (zone.s0 + zone.s1) / 2,
      p = samples[Math.round((s / track.length) * n) % n];
    const d = -zone.turn * (hw + 1.38);
    const board = new Mesh(geo(new BoxGeometry(6, 1.45, 0.08)), signMat);
    board.position.set(p.x + p.nx * d, 1.67, p.z + p.nz * d);
    board.rotation.y = Math.atan2(p.nx, p.nz);
    board.castShadow = true;
    course.add(board);
  }
  // ---- Checkpoint gates (the start line first), each with its own colour so it can flash when passed.
  const gateAt = mountain ? [] : [0, ...track.checkpoints];
  const gateGeoPost = geo(new BoxGeometry(0.35, 4.2, 0.35));
  const gateGeoBar = geo(new BoxGeometry(1, 0.45, 0.35));
  const gates = gateAt.map((s, i) => {
    const m = mat(
      new MeshBasicMaterial({ color: i === 0 ? 0x232428 : 0x3b3c41 }),
    );
    const sm = samples[Math.round((s / track.length) * n) % n];
    const g = new Group();
    g.position.set(sm.x, 0, sm.z);
    g.rotation.y = Math.atan2(sm.tx, sm.tz);
    for (const side of [1, -1]) {
      const p = new Mesh(gateGeoPost, m);
      p.position.set(side * (hw + 0.4), 2.1, 0);
      g.add(p);
    }
    const bar = new Mesh(gateGeoBar, m);
    bar.scale.x = hw * 2 + 1.15;
    bar.position.y = 4.2;
    g.add(bar);
    const overhead = new Mesh(geo(new BoxGeometry(6, 1.35, 0.18)), signMat);
    overhead.position.y = 4.95;
    overhead.castShadow = true;
    g.add(overhead);
    course.add(g);
    return { m, base: new Color(m.color), until: 0, bar, overhead, sm };
  });

  // ---- The car (see car-model.ts), with a soft shadow, and underglow if the build has it.
  const build = { ...STOCK_BUILD, ...look.build };
  const model = coupe(assets, look, { geo, mat, tex });
  const car = model.root;
  const glowHex = underglowHex(build, look);
  if (glowHex) {
    const underGlow = new Mesh(
      geo(new PlaneGeometry(CAR_HALF_WIDTH * 2.6, CAR_HALF_LENGTH * 2.3)),
      mat(
        new MeshBasicMaterial({
          map: tex(radial("rgba(255,255,255,0.9)")),
          color: new Color(glowHex),
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
      ),
    );
    underGlow.rotation.x = -Math.PI / 2;
    underGlow.position.y = 0.045;
    car.add(underGlow);
  }
  const shadow = new Mesh(
    geo(new PlaneGeometry(CAR_HALF_WIDTH * 3, CAR_HALF_LENGTH * 2.6)),
    mat(
      new MeshBasicMaterial({
        map: tex(radial("rgba(0,0,0,0.8)")),
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.05;
  car.add(shadow);
  world.add(car);
  car.traverse((o) => {
    if (o instanceof Mesh && !o.material.transparent) o.castShadow = true;
  });
  const hubs = model.wheels.map((w) => w.parent!.parent!.position);
  for (const { x, z } of hubs) {
    const tyreShadow = new Mesh(
      geo(new PlaneGeometry(0.78, 1.03)),
      mat(
        new MeshBasicMaterial({
          map: tex(radial("rgba(0,0,0,.96)")),
          depthWrite: false,
          transparent: true,
        }),
      ),
    );
    tyreShadow.rotation.x = -Math.PI / 2;
    tyreShadow.position.set(x, 0.036, z);
    car.add(tyreShadow);
  }

  // ---- Tyre smoke: one Points object, each puff with its own size and fade.
  const smokePos = new Float32Array(SMOKE_COUNT * 3);
  const smokeSize = new Float32Array(SMOKE_COUNT);
  const smokeAlpha = new Float32Array(SMOKE_COUNT);
  const smokeVel = new Float32Array(SMOKE_COUNT * 3);
  const smokeAge = new Float32Array(SMOKE_COUNT).fill(SMOKE_LIFE);
  const smokeGeo = geo(new BufferGeometry());
  smokeGeo.setAttribute("position", new BufferAttribute(smokePos, 3));
  smokeGeo.setAttribute("size", new BufferAttribute(smokeSize, 1));
  smokeGeo.setAttribute("alpha", new BufferAttribute(smokeAlpha, 1));
  const smokeMat = mat(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uScale: { value: 400 },
        uColor: { value: new Color(smokeHex(build, look)) },
      },
      vertexShader: `
        attribute float size;
        attribute float alpha;
        uniform float uScale;
        varying float vAlpha;
        void main() {
          vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uScale / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = dot(c, c);
          if (d > 0.25) discard;
          gl_FragColor = vec4(uColor, vAlpha * (1.0 - d * 4.0));
        }`,
    }),
  );
  const smoke = new Points(smokeGeo, smokeMat);
  smoke.frustumCulled = false;
  world.add(smoke);
  let smokeNext = 0;
  let smokeCarry = 0;

  // ---- Skid marks: a ring of quads on the floor, the oldest overwritten first.
  const skidPos = new Float32Array(SKID_QUADS * 4 * 3).fill(-1000);
  const skidIndex = new Uint16Array(SKID_QUADS * 6);
  for (let q = 0; q < SKID_QUADS; q++)
    skidIndex.set(
      [q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 1, q * 4 + 3, q * 4 + 2],
      q * 6,
    );
  const skidGeo = geo(new BufferGeometry());
  const skidAttr = new BufferAttribute(skidPos, 3);
  skidGeo.setAttribute("position", skidAttr);
  skidGeo.setIndex(new BufferAttribute(skidIndex, 1));
  const skidMat = mat(
    new MeshBasicMaterial({
      color: 0x08090b,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const skids = new Mesh(skidGeo, skidMat);
  skids.frustumCulled = false;
  world.add(skids);
  let skidNext = 0;
  const skidLast: ({ x: number; z: number } | null)[] = [null, null];

  const addSkid = (wheel: number, x: number, z: number) => {
    const last = skidLast[wheel];
    if (!last) {
      skidLast[wheel] = { x, z };
      return;
    }
    const dx = x - last.x;
    const dz = z - last.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.35) return;
    const px = (dz / len) * SKID_WIDTH * 0.5;
    const pz = (-dx / len) * SKID_WIDTH * 0.5;
    const y = 0.028;
    skidPos.set(
      [
        last.x + px,
        y,
        last.z + pz,
        last.x - px,
        y,
        last.z - pz,
        x + px,
        y,
        z + pz,
        x - px,
        y,
        z - pz,
      ],
      skidNext * 12,
    );
    skidAttr.addUpdateRange(skidNext * 12, 12);
    skidAttr.needsUpdate = true;
    skidNext = (skidNext + 1) % SKID_QUADS;
    skidLast[wheel] = { x, z };
  };

  // ---- Camera follow.
  const camPos = new Vector3();
  const bufferSize = new Vector2();
  const camLook = new Vector3();
  let camReady = false;
  let chaseAngle = 0;
  let chaseRadius = 0;
  let clearance = 1;

  let wasBraking = false;
  let lastThrottle = 0;
  let time = 0;
  let activeZone = -2;
  let activeClip = -2;

  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();

  // Resolution that adapts to the device: after a warm-up, two-second windows of slow frames step it down, and a run of
  // fast windows lets it creep back up.
  let perfTime = 0;
  let perfFrames = 0;
  let warmup = 1.5;
  let fastWindows = 0;
  const adapt = (dtRaw: number) => {
    if (dtRaw <= 0 || dtRaw > 0.25) return;
    if (warmup > 0) {
      warmup -= dtRaw;
      return;
    }
    perfTime += dtRaw;
    perfFrames++;
    if (perfTime < 2) return;
    const avg = perfTime / perfFrames;
    perfTime = 0;
    perfFrames = 0;
    let next = ratio;
    if (avg > SLOW_FRAME && ratio > minRatio) {
      next = Math.max(minRatio, ratio - 0.25);
      fastWindows = 0;
    } else if (avg < FAST_FRAME && ratio < maxRatio) {
      if (++fastWindows >= 3) {
        next = Math.min(maxRatio, ratio + 0.125);
        fastWindows = 0;
      }
    } else {
      fastWindows = 0;
    }
    if (next !== ratio) {
      ratio = next;
      renderer.setPixelRatio(ratio);
      resize();
    }
  };

  const frame = (
    sim: DriftSim,
    dtRaw: number,
    input: CarInput,
    orbit?: number,
    close = false,
  ) => {
    adapt(dtRaw);
    const dt = Math.min(0.05, Math.max(0, dtRaw));
    time += dt;
    const c = sim.car;
    const m = carMotion(c);
    const fx = Math.sin(c.h);
    const fz = Math.cos(c.h);
    const rx = fz;
    const rz = -fx;

    // The car, leaning into the slide and diving under braking.
    car.position.set(c.x, orbit === undefined ? 0.01 : -0.022, c.z);
    car.rotation.y = c.h;
    // Show the same suspension response used by the tyre model.
    const travel = orbit === undefined ? 1 : 0;
    model.body.rotation.set(
      travel * Math.max(-0.02, Math.min(0.02, -c.ax * 0.002)),
      0,
      travel * Math.max(-0.035, Math.min(0.035, c.ay * 0.004)),
    );
    rollWheels(
      model.wheels,
      m.forward,
      m.lateral,
      c.w,
      c.steer,
      c.rearSlide * c.throttle,
      !!input.handbrake,
      dt,
      c.wheelSpeed,
    );
    const braking = !!input.handbrake || input.brake > 0.1;
    if (braking !== wasBraking) {
      model.setBrake(braking);
      wasBraking = braking;
    }
    // Lifting off the gas at speed pops the exhaust.
    if (lastThrottle > 0.75 && c.throttle < 0.3 && m.speed > 10)
      model.backfire();
    lastThrottle = c.throttle;
    model.tick(dt);

    // Smoke and skid marks from the rear tyres while they slide.
    const rear = hubs.slice(2).map(({ x, z }) => ({
      x: c.x + fx * z + rx * x,
      z: c.z + fz * z + rz * x,
    }));
    const sliding = c.rearSlide > 0.4 && m.speed > 3;
    rear.forEach((p, i) => {
      if (sliding) addSkid(i, p.x, p.z);
      else skidLast[i] = null;
    });
    smokeCarry += sliding ? dt * 70 * c.rearSlide : 0;
    while (smokeCarry >= 1) {
      smokeCarry -= 1;
      const p = rear[smokeNext % 2];
      const i = smokeNext;
      smokeNext = (smokeNext + 1) % SMOKE_COUNT;
      smokePos[i * 3] = p.x + (Math.random() - 0.5) * 0.4;
      smokePos[i * 3 + 1] = 0.35;
      smokePos[i * 3 + 2] = p.z + (Math.random() - 0.5) * 0.4;
      smokeVel[i * 3] = c.vx * 0.15 + (Math.random() - 0.5) * 1.2;
      smokeVel[i * 3 + 1] = 0.5 + Math.random() * 0.6;
      smokeVel[i * 3 + 2] = c.vz * 0.15 + (Math.random() - 0.5) * 1.2;
      smokeAge[i] = 0;
    }
    for (let i = 0; i < SMOKE_COUNT; i++) {
      const age = (smokeAge[i] = Math.min(SMOKE_LIFE, smokeAge[i] + dt));
      const life = age / SMOKE_LIFE;
      if (life >= 1) {
        smokeAlpha[i] = 0;
        continue;
      }
      smokePos[i * 3] += smokeVel[i * 3] * dt;
      smokePos[i * 3 + 1] += smokeVel[i * 3 + 1] * dt;
      smokePos[i * 3 + 2] += smokeVel[i * 3 + 2] * dt;
      smokeVel[i * 3] *= 0.96;
      smokeVel[i * 3 + 2] *= 0.96;
      smokeSize[i] = 1.2 + life * 4.2;
      smokeAlpha[i] = 0.42 * (1 - life) * Math.min(1, age * 8);
    }
    (smokeGeo.getAttribute("position") as BufferAttribute).needsUpdate = true;
    (smokeGeo.getAttribute("size") as BufferAttribute).needsUpdate = true;
    (smokeGeo.getAttribute("alpha") as BufferAttribute).needsUpdate = true;

    // Zones and clips light up while the car is in them; gates fade back after flashing.
    if (sim.zoneIndex !== activeZone) {
      zoneMats.forEach(
        (zm, i) => (zm.opacity = i === sim.zoneIndex ? 0.2 : 0.08),
      );
      activeZone = sim.zoneIndex;
    }
    if (sim.clipIndex !== activeClip) {
      clipMats.forEach(
        (cm, i) => (cm.opacity = i === sim.clipIndex ? 0.5 : 0.28),
      );
      activeClip = sim.clipIndex;
    }
    if (sim.clipIndex >= 0)
      clipMats[sim.clipIndex].opacity = 0.4 + 0.2 * Math.sin(time * 14);
    for (const g of gates) {
      if (g.until > 0 && time > g.until) {
        g.m.color.copy(g.base);
        g.until = 0;
      }
    }

    // Interpolate the shortest arc rather than blending opposite vectors
    // through zero in a spin. Anchor the chase distance to the car so rapid
    // direction changes cannot drag the camera through the cabin.
    const portrait = camera.aspect < 1;
    const speedMix = Math.min(1, m.speed / 35);
    const slideMix = Math.min(1, Math.max(0, (m.forward - 1) / 6));
    const lead = Math.min(0.18, Math.max(-0.18, c.w * 0.085)) * slideMix;
    const heading =
      c.h + slideMix * Math.max(-1.2, Math.min(1.2, m.slip)) * 0.68;
    const difference = heading - chaseAngle;
    const dist = (close ? 4.9 : portrait ? 8.3 : 6.6) + speedMix * 2.9;
    const height = (close ? 1.7 : portrait ? 3.9 : 2.85) + speedMix * 1.05;
    if (Math.hypot(camPos.x - c.x, camPos.z - c.z) > 30) camReady = false;
    const spring = camReady ? 1 - Math.exp(-dt * 7) : 1;
    chaseAngle +=
      Math.atan2(Math.sin(difference), Math.cos(difference)) * spring;
    chaseRadius += (dist - chaseRadius) * spring;
    camPos.set(
      c.x - Math.sin(chaseAngle) * chaseRadius,
      camPos.y + (height - camPos.y) * spring,
      c.z - Math.cos(chaseAngle) * chaseRadius,
    );
    const lookAhead = 3.5 + speedMix * 2;
    camLook.set(
      c.x + Math.sin(chaseAngle + lead) * lookAhead,
      0.8,
      c.z + Math.cos(chaseAngle + lead) * lookAhead,
    );
    if (!camReady) clearance = 1;
    camReady = true;
    // A portrait chase camera can pass through the gantry as the car exits a gate.
    // Keep the posts visible, but hide the overhead pieces between camera and car.
    for (const { sm, bar, overhead } of gates) {
      const carSide = (c.x - sm.x) * sm.tx + (c.z - sm.z) * sm.tz;
      const cameraSide = (camPos.x - sm.x) * sm.tx + (camPos.z - sm.z) * sm.tz;
      const offset = (camPos.x - sm.x) * sm.nx + (camPos.z - sm.z) * sm.nz;
      const blocked =
        Math.abs(offset) < hw + 3 &&
        (cameraSide * carSide <= 0 ||
          Math.abs(cameraSide) < 2 ||
          Math.abs(carSide) < 1);
      bar.visible = overhead.visible = !blocked;
    }
    // camPos and camLook are in the run's coordinates; the drawn world is mirrored in x.
    const available = city
      ? clearCamera(c.x, c.z, camPos.x, camPos.z, track.tokyo)
      : 1;
    clearance = Math.min(
      available,
      clearance + (1 - clearance) * (1 - Math.exp(-dt * 5)),
    );
    const reach = clearance;
    camera.position.set(
      -c.x - (camPos.x - c.x) * reach,
      camPos.y + 3 * (1 - reach),
      c.z + (camPos.z - c.z) * reach,
    );
    camera.lookAt(-camLook.x, camLook.y, camLook.z);
    const fov = (portrait ? 65 : 52) + Math.min(12, m.speed * 0.3);
    if (Math.abs(camera.fov - fov) > 0.1) {
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 3));
      camera.updateProjectionMatrix();
    }
    // Smoke puffs are sized in world metres: this turns that into pixels for the current view.
    if (orbit !== undefined) {
      const radius = Math.max(5.3, 6.9 / camera.aspect);
      camera.position.set(
        -c.x + Math.cos(orbit) * radius,
        1.32,
        c.z + Math.sin(orbit) * radius,
      );
      camera.lookAt(-c.x, 0.65, c.z);
      camera.fov = 43;
      camera.updateProjectionMatrix();
    }
    const bufferH = renderer.getDrawingBufferSize(bufferSize).y;
    smokeMat.uniforms.uScale.value =
      bufferH / (2 * Math.tan((camera.fov * Math.PI) / 360));

    const driving = orbit === undefined;
    const night = track.tokyo && driving;
    scene.fog = night ? nightFog : mountain && driving ? mist : daylight;
    scene.background = night ? nightSky : assets.sky;
    scene.environmentIntensity = night ? 0.29 : 0.92;
    sun.intensity = night ? 0.48 : 1.65;
    if (streetLight) {
      streetLight.visible = !!night;
      const t = Math.sin(c.x * 0.13 + c.z * 0.16);
      streetLight.intensity = 26 + 14 * Math.cos(c.z * 0.31 + c.x * 0.35);
      streetLight.color.setRGB(
        0.62 + 0.38 * t,
        0.42 - 0.12 * t,
        0.67 - 0.33 * t,
      );
      streetLight.position.set(c.x + 6 * t, 5, c.z + 2);
    }
    if (headlights) {
      headlights.visible = !!night;
      headlights.position.set(c.x + 2 * fx, 0.82, c.z + 2 * fz);
      headlights.target.position.set(c.x + 16 * fx, -0.4, c.z + 16 * fz);
      paddock.roughness = night ? 0.46 : 0.84;
      paddock.color.setHex(night ? 0x657190 : 0xffffff);
      sun.color.setHex(night ? 0x90baff : 0xffdfb0);
    }
    course.visible = driving && !city;
    if (city) city.group.visible = driving;
    if (night) city?.update?.(c.x, c.z, time);
    pit.visible = !driving;
    pit.position.set(c.x, 0, c.z);
    floor.material = course.visible ? grassField : paddock;
    smoke.visible = skids.visible = driving;
    sun.position.set(-c.x - 12, 16, c.z + 9);
    sun.target.position.set(-c.x, 0, c.z);
    rain?.draw(renderer, scene, camera, !!night);
    renderer.render(scene, camera);
  };

  return {
    frame,
    resize,
    flashGate(index: number) {
      const g = gates[index];
      if (!g) return;
      g.m.color.set(0x34d399);
      g.until = time + 1.2;
    },
    dispose() {
      mountain?.dispose();
      rain?.dispose();
      city?.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
