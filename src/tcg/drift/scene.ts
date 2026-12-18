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
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Texture,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildCarModel, type CarLook } from "./car-model";
import { STOCK_BUILD, smokeHex, underglowHex } from "./cosmetics";
import { CAR_HALF_LENGTH, CAR_HALF_WIDTH, carMotion, type CarInput } from "./physics";
import type { DriftSim } from "./sim";
import type { Track } from "./track";

/** How the car looks: the card's tier colours, picture, driver and team. */
export type DriftLook = CarLook;

export interface DriftView {
  /** Move everything to where the run is now and draw a frame. `dt` is the real time since the last frame. */
  frame(sim: DriftSim, dt: number, input: CarInput): void;
  resize(): void;
  /** Light up a checkpoint gate: 0 is the start line, then the checkpoints in order. */
  flashGate(index: number): void;
  dispose(): void;
}

const WALL_HEIGHT = 1.1;
const WALL_TOP = 0.35;
const SMOKE_COUNT = 180;
const SMOKE_LIFE = 1.5;
const SKID_QUADS = 1600;
const SKID_WIDTH = 0.26;
const REAR_AXLE = 1.35;
const TRACK_HALF_GAUGE = 0.8;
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

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): CanvasTexture {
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

export function createDriftView(canvas: HTMLCanvasElement, track: Track, look: DriftLook): DriftView {
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  // Phones (touch screens) get the lighter car paint and a lower resolution ceiling. Either way the resolution adapts below.
  const phone = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
  const quality = phone ? "low" : "high";
  const maxRatio = Math.min(dpr, phone ? 1.5 : 2);
  const minRatio = Math.min(1, maxRatio) * 0.7;
  let ratio = maxRatio;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", alpha: false });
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
  scene.fog = new Fog(0x0a0b12, 80, 260);
  scene.add(new HemisphereLight(0xcfe0ff, 0x1a1a22, 1.1));
  const sun = new DirectionalLight(0xfff4e6, 1.6);
  sun.position.set(-40, 80, 30);
  scene.add(sun);
  const rim = new DirectionalLight(0x8fb8ff, 0.7);
  rim.position.set(50, 30, -60);
  scene.add(rim);

  // Reflections: a small studio environment baked once, so the paint, glass and rims have something to reflect.
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envMap = tex(pmrem.fromScene(room, 0.04).texture);
  room.dispose();
  pmrem.dispose();
  scene.environment = envMap;
  scene.environmentIntensity = 0.75;

  // The sky over the arena: dark blue at the top fading into the haze at the horizon.
  scene.background = tex(
    (() => {
      const c = document.createElement("canvas");
      c.width = 4;
      c.height = 256;
      const g = c.getContext("2d");
      if (g) {
        const grd = g.createLinearGradient(0, 0, 0, 256);
        grd.addColorStop(0, "#151a33");
        grd.addColorStop(0.55, "#0f1222");
        grd.addColorStop(1, "#0a0b12");
        g.fillStyle = grd;
        g.fillRect(0, 0, 4, 256);
      }
      const t = new CanvasTexture(c);
      t.colorSpace = SRGBColorSpace;
      return t;
    })()
  );

  // The run is worked out with heading 0 along +z and a right turn swinging toward +x. three.js looks the other way round:
  // from behind a car facing +z, +x is on the screen's left. So everything drawn sits in a world mirrored left to right, which
  // puts a right turn (and the stick pushed right) on the right of the screen. The camera is mirrored to match below.
  const world = new Group();
  world.scale.x = -1;
  scene.add(world);

  const camera = new PerspectiveCamera(60, 1, 0.1, 400);

  // ---- The arena floor: big grey tiles, like an indoor RC track.
  const floorTex = tex(
    canvasTexture(256, (g, s) => {
      g.fillStyle = "#1c1f26";
      g.fillRect(0, 0, s, s);
      g.strokeStyle = "#2a2e38";
      g.lineWidth = 6;
      g.strokeRect(0, 0, s, s);
      g.fillStyle = "rgba(255,255,255,0.025)";
      for (let i = 0; i < 300; i++) g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    })
  );
  floorTex.repeat.set(90, 90);
  const floor = new Mesh(geo(new PlaneGeometry(720, 720)), mat(new MeshLambertMaterial({ map: floorTex })));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(60, -0.01, 0);
  world.add(floor);

  const { samples, halfWidth: hw } = track;
  const n = samples.length;

  /** A flat strip along the track between two sideways offsets, over a stretch of the lap (wrapping round the start). */
  const strip = (offA: number, offB: number, y: number, s0 = 0, s1 = track.length, vScale = 6): BufferGeometry => {
    const idx: number[] = [];
    if (s1 - s0 >= track.length - 0.5) {
      for (let i = 0; i <= n; i++) idx.push(i % n);
    } else {
      const wrap = (s: number) => ((s % track.length) + track.length) % track.length;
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
      pos.set([sm.x + sm.nx * offA, y, sm.z + sm.nz * offA, sm.x + sm.nx * offB, y, sm.z + sm.nz * offB], k * 6);
      const v = (k === idx.length - 1 && idx.length > n ? track.length : sm.s) / vScale;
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
  const asphalt = tex(
    canvasTexture(128, (g, s) => {
      g.fillStyle = "#33373f";
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 900; i++) {
        const v = 40 + Math.random() * 40;
        g.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
        g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    })
  );
  const trackMat = mat(new MeshLambertMaterial({ map: asphalt, side: DoubleSide }));
  world.add(new Mesh(strip(-hw, hw, 0.01), trackMat));
  const lineMat = mat(new MeshBasicMaterial({ color: 0xe9edf3, side: DoubleSide }));
  world.add(new Mesh(strip(hw - 0.55, hw - 0.3, 0.02), lineMat));
  world.add(new Mesh(strip(-hw + 0.3, -hw + 0.55, 0.02), lineMat));
  const checker = tex(
    canvasTexture(64, (g, s) => {
      const c = s / 8;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        g.fillStyle = (x + y) % 2 ? "#111" : "#f4f4f4";
        g.fillRect(x * c, y * c, c, c);
      }
    })
  );
  checker.repeat.set(3, 1);
  world.add(new Mesh(strip(-hw, hw, 0.025, track.length - 1.2, track.length + 1.2, 2.4), mat(new MeshBasicMaterial({ map: checker, side: DoubleSide }))));

  // ---- Angle zones: a tint across the track through each corner, brighter while the car is in it.
  const zoneMats = track.zones.map(() => mat(new MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.08, depthWrite: false, side: DoubleSide })));
  track.zones.forEach((z, i) => {
    world.add(new Mesh(strip(-hw, hw, 0.03, z.s0, z.s1), zoneMats[i]));
    world.add(new Mesh(strip(-hw, hw, 0.035, z.s0, z.s0 + 0.6), mat(new MeshBasicMaterial({ color: 0x67e8f9, side: DoubleSide }))));
  });

  // ---- Clipping points: a glowing strip along the wall where the tail should go, and a post on the wall.
  const clipMats = track.clips.map(() => mat(new MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.28, depthWrite: false, side: DoubleSide })));
  const postGeo = geo(new CylinderGeometry(0.14, 0.14, 2.8, 10));
  const postMat = mat(new MeshBasicMaterial({ color: 0xfbbf24 }));
  track.clips.forEach((c, i) => {
    const inner = c.side * (hw - 1.4);
    const outer = c.side * hw;
    world.add(new Mesh(strip(Math.min(inner, outer), Math.max(inner, outer), 0.04, c.s - 6, c.s + 6), clipMats[i]));
    const sm = samples[Math.round((c.s / track.length) * n) % n];
    const post = new Mesh(postGeo, postMat);
    post.position.set(sm.x + sm.nx * c.side * (hw + 0.18), 1.4, sm.z + sm.nz * c.side * (hw + 0.18));
    world.add(post);
  });

  // ---- Kerbs: red and white on the inside of every corner, where the apex is.
  const kerbTex = tex(
    canvasTexture(32, (g, sz) => {
      g.fillStyle = "#e11d48";
      g.fillRect(0, 0, sz, sz / 2);
      g.fillStyle = "#f4f4f5";
      g.fillRect(0, sz / 2, sz, sz / 2);
    })
  );
  const kerbMat = mat(new MeshLambertMaterial({ map: kerbTex, side: DoubleSide }));
  track.zones.forEach((z) => {
    const inner = z.turn * hw;
    const edge = z.turn * (hw - 1.1);
    world.add(new Mesh(strip(Math.min(inner, edge), Math.max(inner, edge), 0.024, z.s0 - 3, z.s1, 2), kerbMat));
  });

  // ---- The arena around the track: light towers, banner boards and stands, all drawn as instances.
  {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const sm of samples) {
      minX = Math.min(minX, sm.x);
      maxX = Math.max(maxX, sm.x);
      minZ = Math.min(minZ, sm.z);
      maxZ = Math.max(maxZ, sm.z);
    }
    const margin = hw + 20;
    minX -= margin;
    maxX += margin;
    minZ -= margin;
    maxZ += margin;
    // Points round the edge of the arena, every `step` metres, with the direction facing in.
    const around = (step: number) => {
      const pts: Array<{ x: number; z: number; face: number }> = [];
      for (let x = minX; x <= maxX; x += step) {
        pts.push({ x, z: minZ, face: 0 });
        pts.push({ x, z: maxZ, face: Math.PI });
      }
      for (let z = minZ + step; z < maxZ; z += step) {
        pts.push({ x: minX, z, face: Math.PI / 2 });
        pts.push({ x: maxX, z, face: -Math.PI / 2 });
      }
      return pts;
    };
    const m4 = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const one = new Vector3(1, 1, 1);
    const at = new Vector3();

    const towers = around(38);
    const poleGeo = geo(new CylinderGeometry(0.22, 0.32, 16, 8));
    const poles = new InstancedMesh(poleGeo, mat(new MeshStandardMaterial({ color: 0x3a3f4a, metalness: 0.6, roughness: 0.5 })), towers.length);
    const headGeo = geo(new BoxGeometry(2.6, 0.9, 0.5));
    const heads = new InstancedMesh(headGeo, mat(new MeshBasicMaterial({ color: 0xfff3d6, toneMapped: false })), towers.length);
    const halo = new Float32Array(towers.length * 3);
    towers.forEach((t, i) => {
      q.setFromAxisAngle(up, t.face);
      m4.compose(at.set(t.x, 8, t.z), q, one);
      poles.setMatrixAt(i, m4);
      m4.compose(at.set(t.x, 16.2, t.z), q, one);
      heads.setMatrixAt(i, m4);
      halo.set([t.x, 16.2, t.z], i * 3);
    });
    world.add(poles, heads);
    const haloGeo = geo(new BufferGeometry());
    haloGeo.setAttribute("position", new BufferAttribute(halo, 3));
    const halos = new Points(
      haloGeo,
      mat(new PointsMaterial({ map: tex(radial("rgba(255,236,200,0.9)")), size: 14, sizeAttenuation: true, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }))
    );
    world.add(halos);

    const banner = tex(
      (() => {
        const c = document.createElement("canvas");
        c.width = 512;
        c.height = 64;
        const g = c.getContext("2d");
        if (g) {
          const grd = g.createLinearGradient(0, 0, 512, 0);
          grd.addColorStop(0, "#111318");
          grd.addColorStop(0.5, "#1c2030");
          grd.addColorStop(1, "#111318");
          g.fillStyle = grd;
          g.fillRect(0, 0, 512, 64);
          g.fillStyle = look.glow;
          g.fillRect(0, 0, 512, 5);
          g.fillRect(0, 59, 512, 5);
          g.font = "900 34px system-ui, -apple-system, Segoe UI, sans-serif";
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillStyle = "#ffffff";
          g.fillText("PENTHOUSE DRIFT  ·  DRIFT RUN", 256, 34);
        }
        const t = new CanvasTexture(c);
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = 4;
        return t;
      })()
    );
    const boards = around(19).filter((_, i) => i % 2 === 1);
    const boardMesh = new InstancedMesh(geo(new PlaneGeometry(14, 1.75)), mat(new MeshBasicMaterial({ map: banner, side: DoubleSide })), boards.length);
    const mirrorX = new Vector3(-1, 1, 1); // the world is mirrored, so the writing is flipped back
    boards.forEach((b, i) => {
      q.setFromAxisAngle(up, b.face);
      m4.compose(at.set(b.x, 1.2, b.z), q, mirrorX);
      boardMesh.setMatrixAt(i, m4);
    });
    world.add(boardMesh);

    // Stands: three stepped rows behind the long sides.
    const standGeo = geo(new BoxGeometry(1, 1, 1));
    const standMat = mat(new MeshLambertMaterial({ color: 0x1b1e27 }));
    const rows: Matrix4[] = [];
    for (const [z, face] of [
      [minZ - 6, 0],
      [maxZ + 6, Math.PI],
    ] as const) {
      for (let r = 0; r < 3; r++) {
        const dz = (face === 0 ? -1 : 1) * r * 2.4;
        q.setFromAxisAngle(up, face);
        rows.push(new Matrix4().compose(new Vector3((minX + maxX) / 2, 1 + r * 1.4, z + dz), q, new Vector3(maxX - minX - 20, 2 + r * 2.8, 2.4)));
      }
    }
    const stands = new InstancedMesh(standGeo, standMat, rows.length);
    rows.forEach((m, i) => stands.setMatrixAt(i, m));
    world.add(stands);
  }

  // ---- Walls: a white inner face and a top, red and white stripes along the clipping stretches.
  const clipNear = (s: number, side: number) =>
    track.clips.some((c) => {
      if (c.side !== side) return false;
      let d = Math.abs(s - c.s);
      d = Math.min(d, track.length - d);
      return d <= 7;
    });
  for (const side of [1, -1] as const) {
    const pos = new Float32Array((n + 1) * 4 * 3);
    const col = new Float32Array((n + 1) * 4 * 3);
    const index: number[] = [];
    const white = new Color(0xe4e7ec);
    const red = new Color(0xe11d48);
    const base = new Color(0x8b93a1);
    for (let k = 0; k <= n; k++) {
      const sm = samples[k % n];
      const ox = sm.nx * side;
      const oz = sm.nz * side;
      const ix = sm.x + ox * hw;
      const iz = sm.z + oz * hw;
      const tx = sm.x + ox * (hw + WALL_TOP);
      const tz = sm.z + oz * (hw + WALL_TOP);
      pos.set([ix, 0, iz, ix, WALL_HEIGHT, iz, ix, WALL_HEIGHT, iz, tx, WALL_HEIGHT, tz], k * 12);
      const stripe = clipNear(sm.s, side) && Math.floor(sm.s / 1.5) % 2 === 0 ? red : white;
      col.set([base.r, base.g, base.b, stripe.r, stripe.g, stripe.b, stripe.r, stripe.g, stripe.b, stripe.r, stripe.g, stripe.b], k * 12);
      if (k > 0) {
        const a = (k - 1) * 4;
        const b = k * 4;
        // Inner face, then the top.
        index.push(a, a + 1, b, a + 1, b + 1, b);
        index.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("color", new BufferAttribute(col, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    world.add(new Mesh(geo(g), mat(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }))));
  }

  // ---- Checkpoint gates (the start line first), each with its own colour so it can flash when passed.
  const gateAt = [0, ...track.checkpoints];
  const gateGeoPost = geo(new BoxGeometry(0.35, 4.2, 0.35));
  const gateGeoBar = geo(new BoxGeometry(1, 0.45, 0.35));
  const gates = gateAt.map((s, i) => {
    const m = mat(new MeshBasicMaterial({ color: i === 0 ? 0xf4f4f5 : 0xf59e0b }));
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
    world.add(g);
    return { m, base: new Color(m.color), until: 0 };
  });

  // ---- The car (see car-model.ts), with a soft shadow, and underglow if the build has it.
  const build = { ...STOCK_BUILD, ...look.build };
  const model = buildCarModel(look, quality, { geo, mat, tex });
  const car = model.root;
  const glowHex = underglowHex(build, look);
  if (glowHex) {
    const underGlow = new Mesh(
      geo(new PlaneGeometry(CAR_HALF_WIDTH * 2.6, CAR_HALF_LENGTH * 2.3)),
      mat(new MeshBasicMaterial({ map: tex(radial("rgba(255,255,255,0.9)")), color: new Color(glowHex), transparent: true, opacity: 0.8, depthWrite: false, blending: AdditiveBlending }))
    );
    underGlow.rotation.x = -Math.PI / 2;
    underGlow.position.y = 0.045;
    car.add(underGlow);
  }
  const shadow = new Mesh(
    geo(new PlaneGeometry(CAR_HALF_WIDTH * 3, CAR_HALF_LENGTH * 2.6)),
    mat(new MeshBasicMaterial({ map: tex(radial("rgba(0,0,0,0.8)")), transparent: true, depthWrite: false }))
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.05;
  car.add(shadow);
  world.add(car);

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
      uniforms: { uScale: { value: 400 }, uColor: { value: new Color(smokeHex(build, look)) } },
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
    })
  );
  const smoke = new Points(smokeGeo, smokeMat);
  smoke.frustumCulled = false;
  world.add(smoke);
  let smokeNext = 0;
  let smokeCarry = 0;

  // ---- Skid marks: a ring of quads on the floor, the oldest overwritten first.
  const skidPos = new Float32Array(SKID_QUADS * 4 * 3).fill(-1000);
  const skidIndex = new Uint16Array(SKID_QUADS * 6);
  for (let q = 0; q < SKID_QUADS; q++) skidIndex.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 1, q * 4 + 3, q * 4 + 2], q * 6);
  const skidGeo = geo(new BufferGeometry());
  const skidAttr = new BufferAttribute(skidPos, 3);
  skidGeo.setAttribute("position", skidAttr);
  skidGeo.setIndex(new BufferAttribute(skidIndex, 1));
  const skidMat = mat(new MeshBasicMaterial({ color: 0x08090b, transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  const skids = new Mesh(skidGeo, skidMat);
  skids.frustumCulled = false;
  world.add(skids);
  let skidNext = 0;
  const skidLast: Array<{ x: number; z: number } | null> = [null, null];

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
    skidPos.set([last.x + px, y, last.z + pz, last.x - px, y, last.z - pz, x + px, y, z + pz, x - px, y, z - pz], skidNext * 12);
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
  let camDirX = 0;
  let camDirZ = 1;
  let rollNow = 0;
  let pitchNow = 0;
  let lastVx = 0;
  let lastVz = 0;
  let wheelSpin = 0;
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

  const frame = (sim: DriftSim, dtRaw: number, input: CarInput) => {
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
    car.position.set(c.x, 0, c.z);
    car.rotation.y = c.h;
    if (dt > 0) {
      const ax = (c.vx - lastVx) / dt;
      const az = (c.vz - lastVz) / dt;
      const aLat = ax * rx + az * rz;
      const aLong = ax * fx + az * fz;
      const k = 1 - Math.exp(-dt * 10);
      rollNow += (Math.max(-0.08, Math.min(0.08, aLat * 0.01)) - rollNow) * k;
      pitchNow += (Math.max(-0.05, Math.min(0.05, -aLong * 0.006)) - pitchNow) * k;
    }
    lastVx = c.vx;
    lastVz = c.vz;
    model.body.rotation.set(pitchNow, 0, rollNow);
    for (const p of model.steerPivots) p.rotation.y = c.steer;
    wheelSpin += (m.forward / 0.36) * dt + c.rearSlide * c.throttle * dt * 20;
    model.wheels.forEach((w, i) => (w.rotation.x = i < 2 ? (wheelSpin * 0.9) % (Math.PI * 2) : wheelSpin % (Math.PI * 2)));
    const braking = input.brake > 0.1;
    if (braking !== wasBraking) {
      model.setBrake(braking);
      wasBraking = braking;
    }
    // Lifting off the gas at speed pops the exhaust.
    if (lastThrottle > 0.75 && c.throttle < 0.3 && m.speed > 10) model.backfire();
    lastThrottle = c.throttle;
    model.tick(dt);

    // Smoke and skid marks from the rear tyres while they slide.
    const rear = [1, -1].map((side) => ({
      x: c.x - fx * REAR_AXLE + rx * TRACK_HALF_GAUGE * side,
      z: c.z - fz * REAR_AXLE + rz * TRACK_HALF_GAUGE * side,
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
      zoneMats.forEach((zm, i) => (zm.opacity = i === sim.zoneIndex ? 0.2 : 0.08));
      activeZone = sim.zoneIndex;
    }
    if (sim.clipIndex !== activeClip) {
      clipMats.forEach((cm, i) => (cm.opacity = i === sim.clipIndex ? 0.5 : 0.28));
      activeClip = sim.clipIndex;
    }
    if (sim.clipIndex >= 0) clipMats[sim.clipIndex].opacity = 0.4 + 0.2 * Math.sin(time * 14);
    for (const g of gates) {
      if (g.until > 0 && time > g.until) {
        g.m.color.copy(g.base);
        g.until = 0;
      }
    }

    // The camera sits behind the car, swung toward the direction it is travelling, so a drift shows the car side-on.
    let dirX = fx;
    let dirZ = fz;
    if (m.speed > 2) {
      const vx = c.vx / m.speed;
      const vz = c.vz / m.speed;
      dirX = fx * 0.35 + vx * 0.65;
      dirZ = fz * 0.35 + vz * 0.65;
      const l = Math.hypot(dirX, dirZ) || 1;
      dirX /= l;
      dirZ /= l;
    }
    const portrait = camera.aspect < 1;
    const dist = (portrait ? 10.5 : 8.6) + m.speed * 0.07;
    const height = (portrait ? 5 : 3.8) + m.speed * 0.03;
    const kd = camReady ? 1 - Math.exp(-dt * 4.5) : 1;
    camDirX += (dirX - camDirX) * kd;
    camDirZ += (dirZ - camDirZ) * kd;
    const dl = Math.hypot(camDirX, camDirZ) || 1;
    const tx = c.x - (camDirX / dl) * dist;
    const tz = c.z - (camDirZ / dl) * dist;
    const kp = camReady ? 1 - Math.exp(-dt * 7) : 1;
    camPos.x += (tx - camPos.x) * kp;
    camPos.y += (height - camPos.y) * kp;
    camPos.z += (tz - camPos.z) * kp;
    camLook.set(c.x + (camDirX / dl) * 4, 0.8, c.z + (camDirZ / dl) * 4);
    camReady = true;
    // camPos and camLook are in the run's coordinates; the drawn world is mirrored in x.
    camera.position.set(-camPos.x, camPos.y, camPos.z);
    camera.lookAt(-camLook.x, camLook.y, camLook.z);
    const fov = (portrait ? 72 : 58) + Math.min(12, m.speed * 0.3);
    if (Math.abs(camera.fov - fov) > 0.1) {
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 3));
      camera.updateProjectionMatrix();
    }
    // Smoke puffs are sized in world metres: this turns that into pixels for the current view.
    const bufferH = renderer.getDrawingBufferSize(bufferSize).y;
    smokeMat.uniforms.uScale.value = bufferH / (2 * Math.tan((camera.fov * Math.PI) / 360));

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
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
