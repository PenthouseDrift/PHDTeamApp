/**
 * Drift Run's 3D car, built in code from the card and its build (no model files to download). It is styled on a JDM drift
 * car, and every cosmetic slot in cosmetics.ts changes it: bumpers, hood, skirts, fenders, spoiler, mirrors, roof, exhausts,
 * wheels, tyres, ride height, camber, paint and finish, livery, tint and cage colour.
 *
 * Always there: a boxy coupe body with wheel arches, see-through glass with an interior behind it (roll cage, bucket seats,
 * a helmeted driver, steering wheel, dash), twin round tail lights each side, a number plate and a rear-window banner.
 *
 * To stay quick on phones, every static part that shares a material is merged into one mesh when the car is built, so the
 * whole car is a few dozen draw calls however much is fitted.
 *
 * Car space: x is the car's right, y up, z forward, in metres. The body is 4.4 m long and 1.9 m wide, to match the physics.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Texture,
  TextureLoader,
  TorusGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { STOCK_BUILD, cageHex, paintHex, rimHex, type CarBuild } from "./cosmetics";
import { kitFor, type LiveryKit } from "./livery-kit";

export interface CarLook {
  /** Tier colours: paint, the livery stripe/glow, a light accent and a dark accent. */
  body: string;
  glow: string;
  light?: string;
  dark?: string;
  imageUrl?: string | null;
  driver?: string;
  team?: string;
  name?: string;
  /** Anything stable (the card id) to pick a race number from. */
  seed?: string;
  /** The car's cosmetics. Stock when left out. */
  build?: CarBuild;
}

export interface CarModel {
  root: Group;
  /** Leans and dives; the wheels are outside it so they stay on the ground. */
  body: Group;
  /** Front wheel pivots (turned for steering) and all four wheels (spun). */
  steerPivots: Group[];
  wheels: Group[];
  /** Lights up the brake lights and glows. */
  setBrake(on: boolean): void;
  /** A flame from the exhausts, for a moment (lifting off at high revs). */
  backfire(): void;
  /** Call every frame for the short-lived effects. */
  tick(dt: number): void;
}

export interface Tracker {
  geo: <T extends BufferGeometry>(g: T) => T;
  mat: <T extends Material>(m: T) => T;
  tex: <T extends Texture>(t: T) => T;
}

type V3 = [number, number, number];

export const WHEEL_RADIUS = 0.36;
const FRONT_AXLE = 1.3;
const REAR_AXLE = 1.35;
const HALF_WIDTH = 0.95;
const BELT = 0.88;
const BODY_BEVEL = 0.07;
/** The body's outer faces, with the bevel. */
const REAR_FACE = -2.21 - BODY_BEVEL;
const FRONT_FACE = 2.23 + BODY_BEVEL;
const SIDE = HALF_WIDTH;
/** Where the hood meets the windscreen (z), for the hood line. */
const COWL_Z = 0.78;

const RIDE_DROP = [0, 0.04, 0.08, 0.115];
const CAMBER = [0.02, 0.06, 0.1, 0.15];

/**
 * The car body styles: each is its glasshouse (side profile of the windows and roof), where the roof panel and pillars go,
 * the line of the rear window (for its banner), and where a spoiler sits (a boot lid, or the end of the roof on a hatch or a
 * wagon). The lower body is shared, so every style fits the same physics box.
 */
interface BodyShape {
  cabin: (sh: Shape) => void;
  /** Roof panel from z0 (front) to z1 (back), at height y. */
  roof: { z0: number; z1: number; y: number };
  /** Rear window: its top and bottom (z, y). */
  rearWindow: { top: [number, number]; bottom: [number, number] };
  /** Pillars between the front and back: the z of each upright. */
  uprights: number[];
  /** Where the spoiler sits: the boot lid, or the roof's back edge. */
  deck: { y: number; z: number };
  /** Extra door shut lines (a four-door has one more). */
  doorLines: number[];
}
const BODY_SHAPES: Record<string, BodyShape> = {
  coupe: {
    cabin: (sh) => {
      sh.moveTo(0.78, BELT - 0.04);
      sh.quadraticCurveTo(0.2, 1.16, -0.1, 1.3);
      sh.lineTo(-0.85, 1.31);
      sh.quadraticCurveTo(-1.35, 1.2, -1.72, BELT + 0.02);
      sh.lineTo(-1.72, BELT - 0.04);
    },
    roof: { z0: -0.07, z1: -0.87, y: 1.33 },
    rearWindow: { top: [-0.86, 1.31], bottom: [-1.68, 0.93] },
    uprights: [-0.45],
    deck: { y: 1.0, z: -1.98 },
    doorLines: [],
  },
  fastback: {
    cabin: (sh) => {
      sh.moveTo(0.78, BELT - 0.04);
      sh.quadraticCurveTo(0.2, 1.16, -0.1, 1.3);
      sh.lineTo(-0.55, 1.31);
      sh.quadraticCurveTo(-1.3, 1.14, -2.02, BELT + 0.06);
      sh.lineTo(-2.02, BELT - 0.04);
    },
    roof: { z0: -0.07, z1: -0.6, y: 1.33 },
    rearWindow: { top: [-0.58, 1.31], bottom: [-1.98, 0.95] },
    uprights: [-0.4],
    deck: { y: 1.0, z: -2.04 },
    doorLines: [],
  },
  hatch: {
    cabin: (sh) => {
      sh.moveTo(0.78, BELT - 0.04);
      sh.quadraticCurveTo(0.2, 1.16, -0.1, 1.3);
      sh.lineTo(-1.58, 1.31);
      sh.quadraticCurveTo(-1.98, 1.28, -2.12, 1.0);
      sh.lineTo(-2.12, BELT - 0.04);
    },
    roof: { z0: -0.07, z1: -1.6, y: 1.33 },
    rearWindow: { top: [-1.62, 1.3], bottom: [-2.1, 1.02] },
    uprights: [-0.45, -1.2],
    deck: { y: 1.33, z: -1.62 },
    doorLines: [],
  },
  sedan: {
    cabin: (sh) => {
      sh.moveTo(0.82, BELT - 0.04);
      sh.quadraticCurveTo(0.25, 1.17, -0.05, 1.32);
      sh.lineTo(-1.05, 1.33);
      sh.quadraticCurveTo(-1.45, 1.22, -1.78, BELT + 0.02);
      sh.lineTo(-1.78, BELT - 0.04);
    },
    roof: { z0: -0.02, z1: -1.07, y: 1.35 },
    rearWindow: { top: [-1.06, 1.33], bottom: [-1.74, 0.93] },
    uprights: [-0.14, -0.86],
    deck: { y: 1.0, z: -2.0 },
    doorLines: [-0.12],
  },
  wagon: {
    cabin: (sh) => {
      sh.moveTo(0.78, BELT - 0.04);
      sh.quadraticCurveTo(0.2, 1.16, -0.1, 1.3);
      sh.lineTo(-1.95, 1.31);
      sh.quadraticCurveTo(-2.12, 1.3, -2.16, 1.16);
      sh.lineTo(-2.16, BELT - 0.04);
    },
    roof: { z0: -0.07, z1: -1.97, y: 1.33 },
    rearWindow: { top: [-1.99, 1.29], bottom: [-2.15, 1.02] },
    uprights: [-0.14, -1.15],
    deck: { y: 1.33, z: -1.95 },
    doorLines: [-0.12],
  },
};

/**
 * The noses, tails and lights that make the car models different. The lower body always fits the same box (so every car drives
 * the same and every bumper, splitter, skirt and decal lines up), but its nose, hood line, tail and lights change.
 */
interface Nose {
  /** Draws from the bottom of the front bumper (2.1, 0.22) up to the hood's front edge. */
  draw: (sh: Shape) => void;
  /** The hood's front edge (z, y), before the bevel. */
  edge: [number, number];
  /** Headlights: height, how far forward, and their tilt back (radians). */
  headY: number;
  headZ: number;
  headTilt: number;
  /** The grille's height, the front face there, and the top of the bumper. */
  grilleY: number;
  faceZ: number;
  bumperTop: number;
}
const NOSES: Record<string, Nose> = {
  square: {
    draw: (sh) => {
      sh.lineTo(2.22, 0.3);
      sh.lineTo(2.23, 0.56);
      sh.quadraticCurveTo(2.21, 0.7, 2.0, 0.73);
    },
    edge: [2.0, 0.73],
    headY: 0.64,
    headZ: 2.27,
    headTilt: 0,
    grilleY: 0.5,
    faceZ: 2.3,
    bumperTop: 0.57,
  },
  round: {
    draw: (sh) => {
      sh.lineTo(2.2, 0.3);
      sh.quadraticCurveTo(2.27, 0.42, 2.22, 0.55);
      sh.quadraticCurveTo(2.12, 0.66, 1.95, 0.69);
    },
    edge: [1.95, 0.69],
    headY: 0.6,
    headZ: 2.19,
    headTilt: -0.55,
    grilleY: 0.43,
    faceZ: 2.31,
    bumperTop: 0.5,
  },
  wedge: {
    draw: (sh) => {
      sh.lineTo(2.22, 0.28);
      sh.quadraticCurveTo(2.28, 0.36, 2.22, 0.46);
      sh.quadraticCurveTo(2.1, 0.58, 1.9, 0.62);
    },
    edge: [1.9, 0.62],
    headY: 0.53,
    headZ: 2.12,
    headTilt: -0.9,
    grilleY: 0.36,
    faceZ: 2.32,
    bumperTop: 0.44,
  },
  tall: {
    draw: (sh) => {
      sh.lineTo(2.22, 0.3);
      sh.lineTo(2.24, 0.64);
      sh.quadraticCurveTo(2.23, 0.76, 2.05, 0.79);
    },
    edge: [2.05, 0.79],
    headY: 0.68,
    headZ: 2.27,
    headTilt: 0,
    grilleY: 0.52,
    faceZ: 2.31,
    bumperTop: 0.6,
  },
};

interface Tail {
  /** Draws from the end of the beltline (-1.62, belt) down to the bottom of the rear bumper (-2.14, 0.25). */
  draw: (sh: Shape) => void;
  /** The boot lid's height (before the bevel), and the height of the tail lights. */
  deckY: number;
  lightY: number;
}
const TAILS: Record<string, Tail> = {
  square: {
    draw: (sh) => {
      sh.lineTo(-2.1, 0.93);
      sh.quadraticCurveTo(-2.2, 0.925, -2.21, 0.8);
      sh.lineTo(-2.2, 0.36);
    },
    deckY: 0.93,
    lightY: 0.72,
  },
  round: {
    draw: (sh) => {
      sh.lineTo(-1.95, 0.92);
      sh.quadraticCurveTo(-2.2, 0.9, -2.22, 0.7);
      sh.lineTo(-2.2, 0.36);
    },
    deckY: 0.92,
    lightY: 0.62,
  },
  tall: {
    draw: (sh) => {
      sh.lineTo(-2.05, 0.97);
      sh.quadraticCurveTo(-2.2, 0.97, -2.21, 0.84);
      sh.lineTo(-2.2, 0.36);
    },
    deckY: 0.97,
    lightY: 0.75,
  },
};

type HeadStyle = "slim" | "round" | "square" | "popup" | "bar";
type TailStyle = "round4" | "round2" | "bar" | "square" | "tri";

/** The car models: a body style (glasshouse), a nose, a tail, and their lights and grille. */
export interface CarModelDef {
  cabin: keyof typeof BODY_SHAPES;
  nose: keyof typeof NOSES;
  tail: keyof typeof TAILS;
  heads: HeadStyle;
  tails: TailStyle;
  /** Grille width (a muscle car's is wide). */
  grille: number;
}
export const CAR_MODELS: Record<string, CarModelDef> = {
  coupe: { cabin: "coupe", nose: "square", tail: "square", heads: "slim", tails: "round4", grille: 1.0 },
  s15: { cabin: "coupe", nose: "round", tail: "round", heads: "slim", tails: "bar", grille: 0.8 },
  fastback: { cabin: "fastback", nose: "wedge", tail: "round", heads: "slim", tails: "round2", grille: 0.7 },
  ae86: { cabin: "hatch", nose: "tall", tail: "square", heads: "popup", tails: "square", grille: 1.2 },
  hatch: { cabin: "hatch", nose: "round", tail: "square", heads: "bar", tails: "bar", grille: 0.9 },
  sedan: { cabin: "sedan", nose: "tall", tail: "tall", heads: "square", tails: "square", grille: 1.1 },
  muscle: { cabin: "fastback", nose: "tall", tail: "tall", heads: "round", tails: "tri", grille: 1.5 },
  wagon: { cabin: "wagon", nose: "square", tail: "square", heads: "round", tails: "square", grille: 0.9 },
};

/** Turn a side profile (drawn in z, y) into a body part `width` wide, centred on x = 0. */
function extrudeSide(shape: Shape, width: number, bevel: number, curveSegments: number): ExtrudeGeometry {
  const g = new ExtrudeGeometry(shape, {
    depth: Math.max(0.01, width - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments,
  });
  // Shape x → car z, extrusion → car x.
  g.rotateY(-Math.PI / 2);
  g.translate(width / 2 - bevel, 0, 0);
  g.computeVertexNormals();
  return g;
}

const Y_UP = new Vector3(0, 1, 0);

/** A tube from `a` to `b` (roll cage bars, stands, pipes). */
function tube(parent: Object3D, material: Material, a: V3, b: V3, radius: number, radial = 6, open = false): Mesh {
  const va = new Vector3(...a);
  const vb = new Vector3(...b);
  const m = new Mesh(new CylinderGeometry(radius, radius, va.distanceTo(vb), radial, 1, open), material);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(Y_UP, vb.sub(va).normalize());
  parent.add(m);
  return m;
}

/** A flat bar from `a` to `b`, `w` wide and `t` thick (pillars, trims). */
function bar(parent: Object3D, material: Material, a: V3, b: V3, w: number, t: number): void {
  const va = new Vector3(...a);
  const vb = new Vector3(...b);
  const m = new Mesh(new BoxGeometry(w, va.distanceTo(vb), t), material);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(Y_UP, vb.sub(va).normalize());
  parent.add(m);
}

function box(parent: Object3D, material: Material, size: V3, at: V3, rot: V3 = [0, 0, 0]): Mesh {
  const m = new Mesh(new BoxGeometry(...size), material);
  m.position.set(...at);
  m.rotation.set(...rot);
  parent.add(m);
  return m;
}


/**
 * Merge every mesh under `group` that shares a material into one mesh (sprites and anything marked `keep` are left alone).
 * Turns dozens of little parts into a handful of draw calls. The new geometries go to `geo` to be disposed of later.
 */
function mergeByMaterial(group: Group, geo: Tracker["geo"]): void {
  group.updateMatrixWorld(true);
  const inverse = new Matrix4().copy(group.matrixWorld).invert();
  const byMaterial = new Map<Material, BufferGeometry[]>();
  const meshes: Mesh[] = [];
  const originals = new Set<BufferGeometry>();
  group.traverse((o) => {
    if (!(o instanceof Mesh) || o.userData.keep || Array.isArray(o.material)) return;
    meshes.push(o);
  });
  const rel = new Matrix4();
  for (const m of meshes) {
    rel.multiplyMatrices(inverse, m.matrixWorld);
    let g = m.geometry.clone().applyMatrix4(rel);
    g = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
    if (!g.getAttribute("uv")) {
      g.dispose();
      geo(m.geometry);
      continue;
    }
    // A mirrored part comes out inside out: put its triangles back the right way round.
    if (rel.determinant() < 0) {
      for (const name of ["position", "normal", "uv"]) {
        const attr = g.getAttribute(name);
        const size = attr.itemSize;
        const arr = attr.array as Float32Array;
        for (let i = 0; i < attr.count; i += 3) {
          for (let k = 0; k < size; k++) {
            const a = (i + 1) * size + k;
            const b = (i + 2) * size + k;
            const t = arr[a];
            arr[a] = arr[b];
            arr[b] = t;
          }
        }
      }
    }
    const list = byMaterial.get(m.material as Material) ?? [];
    list.push(g);
    byMaterial.set(m.material as Material, list);
    originals.add(m.geometry);
    m.removeFromParent();
  }
  for (const [material, list] of byMaterial) {
    const merged = mergeGeometries(list, false);
    list.forEach((g) => g.dispose());
    if (merged) group.add(new Mesh(geo(merged), material));
  }
  originals.forEach((g) => g.dispose());
}

function hashNumber(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return 2 + (Math.abs(h) % 97);
}

const FONT = "system-ui, -apple-system, Segoe UI, sans-serif";

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * The PHD logo, loaded once and shared. `onDark` picks the version with white lettering (public/phd-logo-light.png); the
 * other (public/phd-logo.png) has black lettering for light paint. Both have the gold P.
 */
const logoImages = new Map<string, Promise<HTMLImageElement>>();
function logoImage(onDark: boolean): Promise<HTMLImageElement> {
  const src = onDark ? "/phd-logo-light.png" : "/phd-logo.png";
  let p = logoImages.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
    logoImages.set(src, p);
  }
  return p;
}

/** Light paint gets the dark logo. */
function isLight(hex: string): boolean {
  const c = new Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.55;
}

/** A small seeded random stream, so a car's splash pattern is the same every time. */
function seeded(n: number): () => number {
  let a = (n * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The door livery, 512 × 128 (the door between the arches). Every style keeps the race number in a white roundel at the
 * left, so it can also be cut out for the bonnet. The PHD logo is drawn in once it has loaded.
 */
function liveryTexture(look: CarLook, number: number, style: string): CanvasTexture {
  const glow = look.glow;
  const light = look.light ?? "#ffffff";
  const dark = look.dark ?? "#111111";
  let texture: CanvasTexture | null = null;
  const draw = (g: CanvasRenderingContext2D, logo?: HTMLImageElement) => {
    g.clearRect(0, 0, 512, 128);
    const works = style === "works";
    const slant = (y0: number, y1: number, fill: string | CanvasGradient, lean = 16) => {
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(0, y0 + lean);
      g.lineTo(512, y0);
      g.lineTo(512, y1);
      g.lineTo(0, y1 + lean);
      g.closePath();
      g.fill();
    };
    const fade = (a: string, b: string) => {
      const f = g.createLinearGradient(0, 0, 512, 0);
      f.addColorStop(0, "rgba(0,0,0,0)");
      f.addColorStop(0.08, a);
      f.addColorStop(0.92, b);
      f.addColorStop(1, "rgba(0,0,0,0)");
      return f;
    };
    switch (style) {
      case "stock":
        slant(80, 100, fade(glow, light));
        break;
      case "works":
        slant(80, 100, fade("#111", "#111"));
        for (let x = 0; x < 512; x += 16) for (let y = 104; y < 128; y += 8) {
          g.fillStyle = (x / 16 + (y - 104) / 8) % 2 === 0 ? "#ffffff" : "#111111";
          g.fillRect(x, y, 16, 8);
        }
        break;
      case "phd": {
        // A dark slanted band with gold edges and the PHD logo on it.
        slant(14, 104, "rgba(12,12,16,0.94)", 10);
        slant(8, 14, "#e2b245", 10);
        slant(104, 110, "#e2b245", 10);
        if (logo) {
          const h = 62;
          const w = (logo.width / logo.height) * h;
          g.drawImage(logo, 148 + (330 - w) / 2, 30, w, h);
        }
        break;
      }
      case "twotone":
        g.fillStyle = dark;
        g.beginPath();
        g.moveTo(0, 60);
        g.lineTo(512, 44);
        g.lineTo(512, 128);
        g.lineTo(0, 128);
        g.closePath();
        g.fill();
        g.strokeStyle = glow;
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(0, 57);
        g.lineTo(512, 41);
        g.stroke();
        break;
      case "checker": {
        for (let x = 0; x < 512; x += 16) for (let y = 0; y < 128; y += 16) {
          if ((x / 16 + y / 16) % 2 !== 0) continue;
          g.fillStyle = `rgba(17,17,17,${Math.min(0.95, Math.max(0, (x - 120) / 360))})`;
          g.fillRect(x, y, 16, 16);
        }
        break;
      }
      case "flames": {
        // Flames licking up from the sill, so they read the same on both sides of the car.
        const grd = g.createLinearGradient(0, 128, 0, 10);
        grd.addColorStop(0, "#ff3b0a");
        grd.addColorStop(0.55, "#ff9a1f");
        grd.addColorStop(1, "#ffe066");
        g.fillStyle = grd;
        const rnd = seeded(number);
        g.beginPath();
        g.moveTo(0, 128);
        for (let x = 0; x <= 512; x += 32) {
          const h = 30 + rnd() * 80;
          g.quadraticCurveTo(x + 8, 128 - h * 0.4, x + 14, 128 - h);
          g.quadraticCurveTo(x + 20, 128 - h * 0.5, x + 32, 112);
        }
        g.lineTo(512, 128);
        g.closePath();
        g.fill();
        break;
      }
      case "splatter": {
        const rnd = seeded(number + 7);
        const colours = [glow, light, "#ffffff", dark];
        for (let i = 0; i < 26; i++) {
          g.fillStyle = colours[i % colours.length];
          g.globalAlpha = 0.85;
          const x = rnd() * 512;
          const y = rnd() * 128;
          const r = 4 + rnd() * 18;
          g.beginPath();
          g.arc(x, y, r, 0, Math.PI * 2);
          g.fill();
          // A drip.
          if (rnd() < 0.5) g.fillRect(x - r * 0.25, y, r * 0.5, 10 + rnd() * 30);
        }
        g.globalAlpha = 1;
        break;
      }
      case "sponsor": {
        const stickers: Array<[string, string, string, number, number, number]> = [
          // text, background, text colour, x, y, width
          ["PHD", "#111111", "#e2b245", 140, 14, 70],
          ["DRIFT RUN", "#ffffff", "#111111", 220, 14, 120],
          ["D-CREDITS", glow, "#111111", 350, 14, 120],
          ["P-TILE", "#e11d48", "#ffffff", 140, 60, 90],
          ["PENTHOUSE", "#111111", "#ffffff", 240, 60, 130],
          ["GRIP+", "#facc15", "#111111", 380, 60, 90],
        ];
        for (const [text, bg, fg, x, y, w] of stickers) {
          g.fillStyle = bg;
          g.fillRect(x, y, w, 36);
          g.fillStyle = fg;
          g.font = `italic 900 22px ${FONT}`;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(text, x + w / 2, y + 19, w - 8);
        }
        break;
      }
      default:
        // "number", "stripes" and card liveries: just the number on the door.
        break;
    }

    // The race number in a white roundel.
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(78, 54, 42, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#0b0b0f";
    g.font = `900 50px ${FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(number), 78, 57);
    if (!(style === "stock" || works || style === "twotone" || style === "checker" || style === "flames" || style === "splatter")) return;

    g.textAlign = "left";
    g.fillStyle = "#ffffff";
    g.strokeStyle = "rgba(0,0,0,0.6)";
    g.lineWidth = 5;
    const fit = (text: string, size: number, weight: number, max: number) => {
      let px = size;
      g.font = `${weight} ${px}px ${FONT}`;
      while (g.measureText(text).width > max && px > 12) {
        px -= 2;
        g.font = `${weight} ${px}px ${FONT}`;
      }
    };
    const driver = works ? "PHD WORKS" : (look.driver || look.name || "PHD Drift").toUpperCase().slice(0, 24);
    fit(driver, works ? 46 : 36, 900, 360);
    g.strokeText(driver, 138, 42);
    g.fillText(driver, 138, 42);
    const team = works ? `${(look.driver || "Team").toUpperCase().slice(0, 20)} · FACTORY TEAM` : ((look.team ? `${look.team} · ` : "") + "Penthouse Drift").toUpperCase().slice(0, 44);
    fit(team, 20, 800, 360);
    g.strokeText(team, 138, 76);
    g.fillText(team, 138, 76);
  };
  texture = canvas(512, 128, (g) => draw(g));
  if (style === "phd") {
    const t = texture;
    void logoImage(true)
      .then((img) => {
        const g = (t.image as HTMLCanvasElement).getContext("2d");
        if (!g) return;
        draw(g, img);
        t.needsUpdate = true;
      })
      .catch(() => {});
  }
  return texture;
}

/** A colour that reads on top of `bg`: black on light colours, white on dark ones. */
const inkFor = (bg: string) => (isLight(bg) ? "#111111" : "#ffffff");

/**
 * The door graphic for a sticker kit (512 × 128, the door between the arches): its pattern in the kit's
 * colours, its sponsor words, and its race number. The body itself is painted in the kit's main colour.
 */
function kitTexture(kit: LiveryKit, seed: number): CanvasTexture {
  return canvas(512, 128, (g) => {
    g.clearRect(0, 0, 512, 128);
    const second = kit.secondary ?? kit.accents[0] ?? inkFor(kit.base);
    const accent = kit.accents[0] ?? kit.accents[1] ?? (kit.secondary ? inkFor(kit.secondary) : inkFor(kit.base));
    const accent2 = kit.accents[1] ?? accent;
    const poly = (pts: Array<[number, number]>, fill: string) => {
      g.fillStyle = fill;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fill();
    };
    const rnd = seeded(seed);
    switch (kit.pattern) {
      case "split":
        poly([[0, 70], [512, 52], [512, 128], [0, 128]], second);
        poly([[0, 64], [512, 46], [512, 52], [0, 70]], accent);
        break;
      case "stripes":
        poly([[0, 74], [512, 66], [512, 90], [0, 98]], second);
        poly([[0, 104], [512, 96], [512, 102], [0, 110]], accent);
        poly([[0, 62], [512, 54], [512, 58], [0, 66]], accent2);
        break;
      case "swoosh": {
        g.fillStyle = second;
        g.beginPath();
        g.moveTo(0, 128);
        g.bezierCurveTo(140, 120, 300, 90, 512, 18);
        g.lineTo(512, 58);
        g.bezierCurveTo(320, 110, 160, 128, 40, 128);
        g.closePath();
        g.fill();
        g.strokeStyle = accent;
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(0, 116);
        g.bezierCurveTo(150, 106, 300, 76, 512, 4);
        g.stroke();
        break;
      }
      case "blocks":
        poly([[0, 128], [0, 70], [150, 50], [220, 128]], second);
        poly([[240, 128], [300, 36], [400, 24], [360, 128]], accent);
        poly([[380, 128], [430, 60], [512, 52], [512, 128]], accent2);
        break;
      case "fade": {
        const grd = g.createLinearGradient(0, 0, 512, 0);
        grd.addColorStop(0, "rgba(0,0,0,0)");
        grd.addColorStop(1, second);
        g.fillStyle = grd;
        g.fillRect(0, 0, 512, 128);
        break;
      }
      case "camo":
        for (let i = 0; i < 34; i++) {
          g.fillStyle = [second, accent, accent2][i % 3];
          g.beginPath();
          g.ellipse(rnd() * 512, rnd() * 128, 10 + rnd() * 26, 6 + rnd() * 14, rnd() * Math.PI, 0, Math.PI * 2);
          g.fill();
        }
        break;
      case "checker":
        for (let x = 0; x < 512; x += 16) for (let y = 64; y < 128; y += 16) {
          if ((x / 16 + y / 16) % 2 === 0) {
            g.fillStyle = second;
            g.fillRect(x, y, 16, 16);
          }
        }
        break;
      case "graphic":
        // Busy printed artwork: slanted slashes and shards sweeping along the lower door.
        for (let i = 0; i < 14; i++) {
          const x = rnd() * 560 - 40;
          const w = 14 + rnd() * 46;
          const top = 40 + rnd() * 50;
          poly(
            [
              [x, 128],
              [x + 40, top],
              [x + 40 + w, top - 6],
              [x + w * 0.6, 128],
            ],
            [second, accent, accent2][i % 3]
          );
        }
        poly([[0, 118], [512, 96], [512, 102], [0, 124]], accent);
        break;
      default:
        break;
    }

    // The words on the shell. The first is the big graphic across the door (like a team name on a real kit); the rest are
    // small sponsor words along the sill.
    const left = kit.number ? 132 : 20;
    const outline = kit.accents.find((a) => a.toLowerCase() !== kit.textColour.toLowerCase()) ?? (isLight(kit.textColour) ? "#111111" : "#ffffff");
    kit.texts.forEach((t, i) => {
      g.textAlign = i === 0 ? "center" : "left";
      g.textBaseline = "middle";
      if (i === 0) {
        let size = 76;
        g.font = `italic 900 ${size}px ${FONT}`;
        while (g.measureText(t).width > 512 - left - 20 && size > 30) {
          size -= 4;
          g.font = `italic 900 ${size}px ${FONT}`;
        }
        const cx = left + (512 - left) / 2;
        g.lineJoin = "round";
        g.lineWidth = 9;
        g.strokeStyle = outline;
        g.strokeText(t, cx, 58);
        g.fillStyle = kit.textColour;
        g.fillText(t, cx, 58);
        return;
      }
      g.font = `italic 900 16px ${FONT}`;
      const x = left + (i - 1) * 120;
      if (x + g.measureText(t).width > 508) return;
      g.lineWidth = 3;
      g.strokeStyle = "rgba(0,0,0,0.6)";
      g.strokeText(t, x, 112);
      g.fillStyle = "#ffffff";
      g.fillText(t, x, 112);
    });

    if (kit.number) {
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.arc(78, 54, 42, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#0b0b0f";
      g.font = `900 ${kit.number.length > 2 ? 40 : 50}px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(kit.number, 78, 57);
    }
  });
}

function glowTexture(inner: string): CanvasTexture {
  return canvas(64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, inner);
    grd.addColorStop(0.35, inner.replace(/[\d.]+\)$/, "0.45)"));
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  });
}

/** A 2×2 twill weave, tiled over the carbon parts. */
function carbonTexture(): CanvasTexture {
  const t = canvas(32, 32, (g) => {
    g.fillStyle = "#0e0f12";
    g.fillRect(0, 0, 32, 32);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const lit = (x + y) % 2 === 0;
        const grd = lit ? g.createLinearGradient(x * 8, 0, x * 8 + 8, 0) : g.createLinearGradient(0, y * 8, 0, y * 8 + 8);
        grd.addColorStop(0, "#15171c");
        grd.addColorStop(0.5, lit ? "#2a2e36" : "#22252c");
        grd.addColorStop(1, "#15171c");
        g.fillStyle = grd;
        g.fillRect(x * 8 + 0.5, y * 8 + 0.5, 7, 7);
      }
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(6, 6);
  return t;
}

/** The paint, set up for the chosen finish. Phones get the simpler (no clearcoat) version of each. */
function paintMaterial(hex: string, finish: string, hi: boolean): Material {
  const color = new Color(hex);
  const base = {
    gloss: { metalness: 0.35, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.14, envMapIntensity: 0.55 },
    metallic: { metalness: 0.75, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.1, envMapIntensity: 0.8 },
    matte: { metalness: 0.1, roughness: 0.78, clearcoat: 0, clearcoatRoughness: 0, envMapIntensity: 0.3 },
    pearl: { metalness: 0.45, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.8 },
    chrome: { metalness: 1, roughness: 0.07, clearcoat: 0.3, clearcoatRoughness: 0.05, envMapIntensity: 1.25 },
  }[finish as "gloss"] ?? { metalness: 0.35, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.14, envMapIntensity: 0.55 };
  if (!hi) return new MeshStandardMaterial({ color, metalness: base.metalness, roughness: base.roughness, envMapIntensity: base.envMapIntensity });
  return new MeshPhysicalMaterial({
    color,
    ...base,
    ...(finish === "pearl" ? { iridescence: 0.7, iridescenceIOR: 1.4 } : {}),
  });
}

export function buildCarModel(look: CarLook, quality: "high" | "low", { geo, mat, tex }: Tracker): CarModel {
  const build: CarBuild = { ...STOCK_BUILD, ...look.build };
  const tiers = { body: look.body, glow: look.glow, light: look.light };
  const root = new Group();
  const body = new Group();
  const hi = quality === "high";
  const curve = hi ? 14 : 8;
  const number = hashNumber(look.seed ?? look.name ?? "phd");
  const rideDrop = RIDE_DROP[Number(build.rideHeight)] ?? RIDE_DROP[1];
  const camber = CAMBER[Number(build.camber)] ?? CAMBER[1];
  const wide = build.flares === "wide" || build.flares === "overfender";
  const model = CAR_MODELS[build.body] ?? CAR_MODELS.coupe;
  const shape = BODY_SHAPES[model.cabin];
  const nose = NOSES[model.nose];
  const tailDef = TAILS[model.tail];
  // The hood runs from the nose's front edge back to the windscreen; its surface is the profile plus the bevel.
  const HOOD_SLOPE = (BELT - nose.edge[1]) / (nose.edge[0] - COWL_Z);
  const hoodY = (z: number) => nose.edge[1] + BODY_BEVEL + (nose.edge[0] - z) * HOOD_SLOPE;
  const BOOT_Y = tailDef.deckY + BODY_BEVEL;
  /** A flat panel lying on the hood at `z` (it follows the hood's slope). */
  const onHood = (parent: Object3D, material: Material, size: V3, x: number, z: number, lift = 0): Mesh =>
    box(parent, material, size, [x, hoodY(z) + size[1] / 2 + lift, z], [HOOD_SLOPE, 0, 0]);
  const halfGauge = wide ? 0.87 : build.flares === "none" ? 0.77 : 0.8;

  // ---- Materials.
  // A sticker kit (named or random) brings its body colour, unless another paint has been chosen.
  const kitLook = kitFor(build.livery);
  const bodyHex = kitLook && build.paint === "tier" ? kitLook.base : paintHex(build, tiers);
  const paint = mat(paintMaterial(bodyHex, kitLook && build.paint === "tier" && kitLook.finish ? kitLook.finish : build.finish, hi));
  const carbon = mat(new MeshStandardMaterial({ map: tex(carbonTexture()), color: 0xffffff, metalness: 0.4, roughness: 0.32, envMapIntensity: 0.9 }));
  const black = mat(new MeshStandardMaterial({ color: 0x0c0d10, metalness: 0.2, roughness: 0.6 }));
  const chrome = mat(new MeshStandardMaterial({ color: 0xd9dde3, metalness: 1, roughness: 0.18 }));
  const tipColour = build.tips === "black" ? 0x1a1b1f : build.tips === "chrome" ? 0xe4e7eb : 0x8f86c9;
  const tipMat = mat(new MeshStandardMaterial({ color: tipColour, metalness: build.tips === "black" ? 0.4 : 1, roughness: build.tips === "black" ? 0.5 : 0.22, side: DoubleSide }));
  const tintOpacity = build.tint === "limo" ? 0.86 : build.tint === "dark" ? 0.66 : 0.42;
  // See-through glass, so the cage and driver show.
  const glass = mat(
    new MeshStandardMaterial({ color: 0x1c2533, metalness: 0.3, roughness: 0.04, envMapIntensity: 1.6, transparent: true, opacity: tintOpacity, depthWrite: false })
  );
  const cage = mat(new MeshStandardMaterial({ color: new Color(cageHex(build, tiers)), metalness: 0.3, roughness: 0.4 }));
  const fabric = mat(new MeshStandardMaterial({ color: 0x1b1d22, metalness: 0, roughness: 0.9 }));
  const seatShell = mat(new MeshStandardMaterial({ color: new Color(look.dark ?? "#2a2a2f"), metalness: 0.2, roughness: 0.55 }));
  const helmet = mat(new MeshStandardMaterial({ color: 0xf4f4f5, metalness: 0.2, roughness: 0.25 }));
  const strap = mat(new MeshStandardMaterial({ color: 0xe11d48, metalness: 0, roughness: 0.7 }));
  const stripeMat = mat(new MeshStandardMaterial({ color: new Color(look.glow), metalness: 0.3, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 }));

  // ---- Lower body: a boxy coupe profile with wheel arches, extruded across the car.
  const lower = new Shape();
  const archR = WHEEL_RADIUS + 0.1;
  const archY = WHEEL_RADIUS;
  const sill = 0.2;
  lower.moveTo(-2.14, sill + 0.05);
  lower.lineTo(-REAR_AXLE - archR, sill);
  lower.lineTo(-REAR_AXLE - archR, archY);
  lower.absarc(-REAR_AXLE, archY, archR, Math.PI, 0, true);
  lower.lineTo(-REAR_AXLE + archR, sill);
  lower.lineTo(FRONT_AXLE - archR, sill);
  lower.lineTo(FRONT_AXLE - archR, archY);
  lower.absarc(FRONT_AXLE, archY, archR, Math.PI, 0, true);
  lower.lineTo(FRONT_AXLE + archR, sill);
  lower.lineTo(2.1, sill + 0.02);
  // The nose (bumper and hood edge) of this model, then its hood back to the windscreen.
  nose.draw(lower);
  lower.lineTo(COWL_Z, BELT);
  // Beltline, then this model's boot and tail.
  lower.lineTo(-1.62, BELT + 0.03);
  tailDef.draw(lower);
  lower.quadraticCurveTo(-2.2, 0.26, -2.14, sill + 0.05);
  body.add(new Mesh(extrudeSide(lower, HALF_WIDTH * 2, BODY_BEVEL, curve), paint));
  // An undertray, so nothing shows through from below.
  box(body, black, [1.8, 0.03, 4.3], [0, 0.22, 0]);

  // ---- Fenders: none, flared, widebody, or faceted bolt-on overfenders.
  if (build.flares !== "none") {
    const outer = archR + (build.flares === "small" ? 0.07 : 0.13);
    const depth = build.flares === "small" ? 0.07 : 0.13;
    const segs = build.flares === "overfender" ? 3 : curve;
    for (const z of [FRONT_AXLE, -REAR_AXLE]) {
      const flare = new Shape();
      flare.absarc(0, 0, outer, Math.PI, 0, true);
      flare.lineTo(archR - 0.02, 0);
      flare.absarc(0, 0, archR - 0.02, 0, Math.PI, false);
      flare.closePath();
      for (const side of [1, -1]) {
        const g = new ExtrudeGeometry(flare, { depth, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: segs });
        g.rotateY(-Math.PI / 2);
        const m = new Mesh(g, paint);
        // Extruded toward -x from where it is placed, so it sits just proud of the body side.
        m.position.set(side > 0 ? SIDE + depth + 0.02 : -SIDE + 0.02, archY, z);
        body.add(m);
        if (build.flares === "overfender") {
          // Bolt heads round the overfender.
          for (let i = 0; i <= 4; i++) {
            const a = Math.PI - (i / 4) * Math.PI;
            const bolt = new Mesh(new SphereGeometry(0.018, 6, 4), chrome);
            bolt.position.set(side * (SIDE + depth + 0.04), archY + Math.sin(a) * (outer - 0.04), z + Math.cos(a) * (outer - 0.04));
            body.add(bolt);
          }
        }
      }
    }
  }

  // ---- Glasshouse: see-through, narrower and drawn in at the top, with painted pillars and a roof.
  const cabin = new Shape();
  shape.cabin(cabin);
  cabin.closePath();
  const cabinGeo = extrudeSide(cabin, 1.56, 0.04, curve);
  const pos = cabinGeo.getAttribute("position");
  const taper = (y: number) => 1 - 0.2 * Math.max(0, Math.min(1, (y - BELT) / 0.42));
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) * taper(pos.getY(i)));
  cabinGeo.computeVertexNormals();
  const glassMesh = new Mesh(geo(cabinGeo), glass);
  glassMesh.userData.keep = true; // see-through: drawn on its own, after the rest
  glassMesh.renderOrder = 2;
  body.add(glassMesh);
  const halfAt = (y: number) => 0.78 * taper(y);
  const { roof, rearWindow: rw } = shape;
  const ROOF_Y = roof.y + 0.02;
  box(body, paint, [1.24, 0.035, roof.z0 - roof.z1], [0, roof.y, (roof.z0 + roof.z1) / 2]);
  for (const s of [1, -1]) {
    bar(body, paint, [s * halfAt(0.92), 0.92, shape === BODY_SHAPES.sedan ? 0.78 : 0.74], [s * halfAt(1.29), roof.y - 0.02, roof.z0 - 0.03], 0.07, 0.05);
    for (const z of shape.uprights) bar(body, paint, [s * halfAt(0.94), 0.94, z], [s * halfAt(1.3), roof.y - 0.02, z], 0.06, 0.1);
    bar(body, paint, [s * halfAt(rw.top[1]), rw.top[1], rw.top[0]], [s * halfAt(rw.bottom[1]), rw.bottom[1], rw.bottom[0]], 0.07, 0.16);
    bar(body, black, [s * 0.8, 0.95, 0.76], [s * 0.8, 0.965, rw.bottom[0] - 0.02], 0.03, 0.03);
  }

  // ---- Interior: dash, bucket seats, the driver (right-hand drive) and the roll cage.
  box(body, fabric, [1.5, 0.14, 0.32], [0, 0.84, 0.5]);
  box(body, fabric, [1.6, 0.04, 2.3], [0, 0.42, -0.45]);
  for (const s of [1, -1]) {
    const x = s * 0.36;
    box(body, seatShell, [0.46, 0.12, 0.5], [x, 0.5, -0.38]);
    box(body, seatShell, [0.48, 0.66, 0.1], [x, 0.86, -0.66], [-0.18, 0, 0]);
    for (const b of [1, -1]) box(body, seatShell, [0.06, 0.5, 0.18], [x + b * 0.22, 0.84, -0.6], [-0.18, 0, 0]);
  }
  const driverX = 0.36;
  const head = new Mesh(new SphereGeometry(0.13, hi ? 16 : 10, hi ? 12 : 8), helmet);
  head.position.set(driverX, 1.1, -0.45);
  body.add(head);
  box(body, black, [0.2, 0.07, 0.05], [driverX, 1.1, -0.33]);
  box(body, fabric, [0.42, 0.3, 0.24], [driverX, 0.86, -0.5]);
  const wheelRing = new Mesh(new TorusGeometry(0.15, 0.022, 6, hi ? 20 : 12), black);
  wheelRing.position.set(driverX, 0.9, 0.05);
  wheelRing.rotation.x = -0.4;
  body.add(wheelRing);
  tube(body, black, [driverX, 0.88, 0.07], [driverX, 0.8, 0.4], 0.02);

  // The roll cage: none (stripped), a half cage, a full cage, or a pro cage with extra bracing.
  const cageR = 0.024;
  const zMain = -0.78;
  const cs = build.cageStyle;
  if (cs !== "none") {
    for (const s of [1, -1]) {
      tube(body, cage, [s * 0.62, 0.45, zMain], [s * 0.6, 1.21, zMain], cageR);
      tube(body, cage, [s * 0.6, 1.21, zMain], [s * 0.62, 0.86, -1.62], cageR);
    }
    tube(body, cage, [0.6, 1.21, zMain], [-0.6, 1.21, zMain], cageR);
    tube(body, cage, [0.6, 1.21, zMain], [-0.62, 0.48, zMain], cageR);
    tube(body, cage, [-0.62, 0.96, zMain], [0.62, 0.96, zMain], cageR);
  }
  if (cs === "full" || cs === "pro") {
    for (const s of [1, -1]) {
      tube(body, cage, [s * 0.66, 0.6, 0.66], [s * 0.57, 1.23, -0.08], cageR);
      tube(body, cage, [s * 0.57, 1.23, -0.08], [s * 0.6, 1.21, zMain], cageR);
      tube(body, cage, [s * 0.69, 0.55, 0.55], [s * 0.69, 0.9, zMain + 0.06], cageR);
      tube(body, cage, [s * 0.69, 0.9, 0.55], [s * 0.69, 0.55, zMain + 0.06], cageR);
    }
    tube(body, cage, [0.57, 1.23, -0.08], [-0.57, 1.23, -0.08], cageR);
  }
  if (cs === "pro") {
    // A roof X, a dash bar, front legs through to the strut towers, and a rear X.
    tube(body, cage, [0.57, 1.23, -0.08], [-0.6, 1.21, zMain], cageR);
    tube(body, cage, [-0.57, 1.23, -0.08], [0.6, 1.21, zMain], cageR);
    tube(body, cage, [0.64, 0.74, 0.6], [-0.64, 0.74, 0.6], cageR);
    for (const s of [1, -1]) tube(body, cage, [s * 0.64, 0.74, 0.6], [s * 0.55, 0.86, 1.15], cageR);
    tube(body, cage, [0.6, 1.2, zMain - 0.02], [-0.62, 0.86, -1.6], cageR);
    tube(body, cage, [-0.6, 1.2, zMain - 0.02], [0.62, 0.86, -1.6], cageR);
  }

  // ---- The card's picture on the roof (tier colour until it loads, or if it can't).
  const roofArt = mat(new MeshBasicMaterial({ color: new Color(look.glow) }));
  const roofPic = new Mesh(geo(new PlaneGeometry(1.0, 0.66)), roofArt);
  roofPic.userData.keep = true;
  roofPic.rotation.x = -Math.PI / 2;
  roofPic.position.set(0, roof.y + 0.02, -0.47);
  roofPic.scale.x = -1; // the drawn world is mirrored; this keeps the picture the right way round
  body.add(roofPic);
  if (look.imageUrl) {
    const loader = new TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(
      look.imageUrl,
      (t) => {
        t.colorSpace = SRGBColorSpace;
        tex(t);
        roofArt.map = t;
        roofArt.color.set(0xffffff);
        roofArt.needsUpdate = true;
      },
      undefined,
      () => {}
    );
  }

  // ---- Livery: door decals, bonnet roundel, racing stripes, the rear-window banner and the plate.
  const decalMat = (map: Texture | null) =>
    mat(new MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false }));
  // The doors run between the wheel arches (further in when wide fenders reach over them).
  const flareReach = wide ? 0.16 : 0.03;
  const doorFront = FRONT_AXLE - archR - flareReach;
  const doorRear = -REAR_AXLE + archR + flareReach;
  const doorW = doorFront - doorRear;
  const doorH = doorW / 4;
  const kit = kitLook;
  if (kit) {
    // A sticker kit: the door graphic and words, hood and roof colours, and words on the bonnet.
    const kitMat = decalMat(tex(kitTexture(kit, number)));
    for (const s of [1, -1]) {
      const decal = new Mesh(new PlaneGeometry(doorW, doorH), kitMat);
      decal.position.set(s * (SIDE + 0.004), 0.56, (doorFront + doorRear) / 2);
      decal.rotation.y = (s * Math.PI) / 2;
      decal.scale.x = -1; // flipped back for the mirrored world
      body.add(decal);
    }
    if (kit.hood && build.hood === "stock") onHood(body, mat(paintMaterial(kit.hood, kit.finish ?? build.finish, hi)), [1.62, 0.008, 1.18], 0, 1.4, 0.002);
    if (kit.roof) box(body, mat(paintMaterial(kit.roof, kit.finish ?? build.finish, hi)), [1.22, 0.008, 0.78], [0, 1.35, -0.47]);
    if (kit.texts[0] && build.hood !== "bulge") {
      const hoodBg = kit.hood && build.hood === "stock" ? kit.hood : paintHex(build, tiers);
      const words = tex(
        canvas(512, 128, (g) => {
          g.clearRect(0, 0, 512, 128);
          g.font = `italic 900 70px ${FONT}`;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.lineWidth = 6;
          g.strokeStyle = isLight(kit.textColour) ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.4)";
          const ink = Math.abs(Number(isLight(kit.textColour)) - Number(isLight(hoodBg))) ? kit.textColour : inkFor(hoodBg);
          g.strokeText(kit.texts[0], 256, 66, 490);
          g.fillStyle = ink;
          g.fillText(kit.texts[0], 256, 66, 490);
        })
      );
      const plate = new Mesh(new PlaneGeometry(1.3, 0.325), decalMat(words));
      plate.rotation.set(-Math.PI / 2 + HOOD_SLOPE, 0, 0);
      plate.scale.x = -1;
      plate.position.set(0, hoodY(1.55) + 0.014, 1.55);
      body.add(plate);
    }
  }
  if (build.livery !== "none" && !kit) {
    const livery = tex(liveryTexture(look, number, build.livery));
    const liveryMat = decalMat(livery);
    for (const s of [1, -1]) {
      const decal = new Mesh(new PlaneGeometry(doorW, doorH), liveryMat);
      decal.position.set(s * (SIDE + 0.004), 0.56, (doorFront + doorRear) / 2);
      decal.rotation.y = (s * Math.PI) / 2;
      decal.scale.x = -1; // flipped back for the mirrored world
      body.add(decal);
    }
    const roundel = tex(livery.clone());
    roundel.repeat.set(96 / 512, 96 / 128);
    roundel.offset.set(30 / 512, 1 - 104 / 128);
    roundel.needsUpdate = true;
    if (build.livery === "phd" && build.hood !== "bulge") {
      // The PHD logo across the bonnet, dark or light to stand out on the paint.
      const logoMat = decalMat(null);
      logoMat.visible = false;
      void logoImage(!isLight(paintHex(build, tiers)))
        .then((img) => {
          const t = new Texture(img);
          t.colorSpace = SRGBColorSpace;
          t.anisotropy = 4;
          t.needsUpdate = true;
          tex(t);
          logoMat.map = t;
          logoMat.visible = true;
          logoMat.needsUpdate = true;
        })
        .catch(() => {});
      const logo = new Mesh(new PlaneGeometry(1.2, 1.2 * (455 / 1410)), logoMat);
      logo.rotation.set(-Math.PI / 2 + HOOD_SLOPE, 0, 0);
      logo.scale.x = -1;
      logo.position.set(0, hoodY(1.5) + 0.012, 1.5);
      body.add(logo);
    } else if (build.hood !== "bulge") {
      const bonnet = new Mesh(new PlaneGeometry(0.5, 0.5), decalMat(roundel));
      bonnet.rotation.set(-Math.PI / 2 + HOOD_SLOPE, 0, 0);
      bonnet.scale.x = -1; // flipped back for the mirrored world
      bonnet.position.set(build.livery === "stripes" ? 0.55 : 0, hoodY(1.45) + 0.012, 1.45);
      body.add(bonnet);
    }
  }
  if (build.livery === "stripes") {
    // Twin stripes over the hood, roof and boot.
    for (const x of [-0.2, 0.2]) {
      onHood(body, stripeMat, [0.24, 0.006, 1.2], x, 1.38, 0.004);
      box(body, stripeMat, [0.24, 0.006, roof.z0 - roof.z1], [x, roof.y + 0.02, (roof.z0 + roof.z1) / 2]);
      if (shape.deck.y < 1.2) box(body, stripeMat, [0.24, 0.006, 0.5], [x, BOOT_Y - 0.005, -1.88]);
    }
  }
  for (const s of [1, -1]) for (const z of [doorFront + 0.02, doorRear - 0.02, ...shape.doorLines]) box(body, black, [0.006, 0.44, 0.012], [s * (SIDE + 0.002), 0.6, z]);

  const banner = tex(
    canvas(512, 64, (g) => {
      g.fillStyle = "rgba(10,10,14,0.92)";
      g.fillRect(0, 0, 512, 64);
      g.fillStyle = look.glow;
      g.font = `italic 900 40px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(build.livery === "works" ? "PHD WORKS" : (kit?.banner ?? "PENTHOUSE DRIFT").toUpperCase(), 256, 34, 490);
    })
  );
  // Along the top of the rear window, following its slope: up the slope, the window's outward normal, and across.
  const bannerMesh = new Mesh(new PlaneGeometry(1.16, 0.15), decalMat(banner));
  const upSlope = new Vector3(0, rw.top[1] - rw.bottom[1], rw.top[0] - rw.bottom[0]).normalize();
  const outward = new Vector3(0, upSlope.z, -upSlope.y);
  const across = new Vector3().crossVectors(upSlope, outward);
  bannerMesh.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(across, upSlope, outward));
  // Near the top of the rear window.
  const bannerAt = 0.2;
  bannerMesh.position
    .set(0, rw.top[1] + (rw.bottom[1] - rw.top[1]) * bannerAt, rw.top[0] + (rw.bottom[0] - rw.top[0]) * bannerAt)
    .addScaledVector(outward, 0.035);
  bannerMesh.scale.x = -1; // flipped back for the mirrored world
  body.add(bannerMesh);

  const plate = tex(
    canvas(256, 64, (g) => {
      g.fillStyle = "#f5f5f0";
      g.fillRect(0, 0, 256, 64);
      g.strokeStyle = "#111";
      g.lineWidth = 4;
      g.strokeRect(3, 3, 250, 58);
      g.fillStyle = "#111";
      g.font = `900 38px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(`PHD ${String(number).padStart(2, "0")}`, 128, 35);
    })
  );
  const plateMesh = new Mesh(new PlaneGeometry(0.52, 0.13), decalMat(plate));
  plateMesh.position.set(0, 0.45, REAR_FACE - (build.rearBumper === "missile" ? 0.03 : 0.006));
  plateMesh.rotation.y = Math.PI;
  plateMesh.scale.x = -1;
  body.add(plateMesh);

  // ---- Front: headlights always; grille, intakes, splitter, canards, intercooler or a bare crash bar by bumper.
  const headMat = mat(new MeshBasicMaterial({ color: 0xf3f7ff, toneMapped: false }));
  const amber = mat(new MeshBasicMaterial({ color: 0xffa31a, toneMapped: false }));
  const headSpots: V3[] = [];
  for (const s of [1, -1]) {
    // Each side's lights sit in a group on the nose, tilted back to follow it.
    const lamp = new Group();
    lamp.position.set(s * 0.58, nose.headY, nose.headZ);
    lamp.rotation.x = nose.headTilt;
    body.add(lamp);
    const lens = (r: number, x: number, y = 0) => {
      const p = new Mesh(new CylinderGeometry(r, r, 0.02, 14).rotateX(Math.PI / 2), headMat);
      p.position.set(x, y, 0.032);
      lamp.add(p);
    };
    switch (model.heads) {
      case "round":
        box(lamp, black, [0.46, 0.2, 0.05], [0, 0, 0]);
        lens(0.075, -0.11);
        lens(0.075, 0.11);
        headSpots.push([s * 0.58, nose.headY, nose.headZ + 0.08]);
        break;
      case "square":
        box(lamp, black, [0.5, 0.14, 0.05], [0, 0, 0], [0, s * -0.08, 0]);
        box(lamp, headMat, [0.42, 0.09, 0.02], [0, 0, 0.032]);
        headSpots.push([s * 0.58, nose.headY, nose.headZ + 0.08]);
        break;
      case "popup":
        // Closed pop-ups on the hood, and small lights in the bumper.
        onHood(body, paint, [0.44, 0.03, 0.26], s * 0.56, nose.edge[0] - 0.2, 0.004);
        onHood(body, black, [0.46, 0.012, 0.012], s * 0.56, nose.edge[0] - 0.07, 0.006);
        box(body, headMat, [0.2, 0.06, 0.02], [s * 0.5, nose.grilleY, nose.faceZ]);
        box(body, amber, [0.1, 0.06, 0.02], [s * 0.76, nose.grilleY, nose.faceZ - 0.02]);
        headSpots.push([s * 0.5, nose.grilleY, nose.faceZ + 0.06]);
        break;
      case "bar":
        box(lamp, black, [0.56, 0.08, 0.05], [s * -0.04, 0, 0]);
        box(lamp, headMat, [0.5, 0.025, 0.02], [s * -0.04, 0.01, 0.032]);
        headSpots.push([s * 0.58, nose.headY, nose.headZ + 0.08]);
        break;
      default:
        // Slim housings with twin projectors.
        box(lamp, black, [0.5, 0.1, 0.05], [0, 0, 0], [0, s * -0.12, 0]);
        lens(0.04, -0.11 * s);
        lens(0.04, 0.1 * s);
        headSpots.push([s * 0.58, nose.headY, nose.headZ + 0.08]);
    }
  }
  if (model.heads === "bar") box(body, headMat, [0.6, 0.02, 0.02], [0, nose.headY + 0.01, nose.headZ + 0.04]);
  const fb = build.frontBumper;
  if (fb === "missile") {
    // The bumper is off: a black opening, the radiator and a bare crash bar.
    box(body, black, [1.94, nose.bumperTop - 0.21, 0.03], [0, (nose.bumperTop + 0.21) / 2, nose.faceZ + 0.01]);
    box(body, chrome, [1.2, 0.2, 0.05], [0, 0.4, nose.faceZ - 0.02]);
    tube(body, chrome, [-0.88, 0.32, FRONT_FACE + 0.05], [0.88, 0.32, FRONT_FACE + 0.05], 0.03, 10);
    for (const s of [1, -1]) tube(body, chrome, [s * 0.6, 0.32, FRONT_FACE + 0.05], [s * 0.6, 0.32, FRONT_FACE - 0.25], 0.025, 8);
  } else {
    const trackKit = fb === "track";
    const gy = trackKit ? nose.grilleY - 0.04 : nose.grilleY;
    box(body, black, trackKit ? [Math.max(1.3, model.grille), 0.2, 0.02] : [model.grille, model.grille > 1.3 ? 0.18 : 0.12, 0.02], [0, gy, nose.faceZ]);
    if (trackKit) {
      // A front-mount intercooler behind the big grille.
      box(body, chrome, [1.2, 0.16, 0.03], [0, gy, nose.faceZ - 0.005]);
      for (let i = 0; i < 6; i++) box(body, black, [1.18, 0.008, 0.01], [0, gy - 0.06 + i * 0.024, nose.faceZ + 0.012]);
    }
    for (const s of [1, -1]) box(body, black, trackKit ? [0.42, 0.16, 0.02] : [0.36, 0.12, 0.02], [s * 0.62, 0.32, nose.faceZ - 0.005]);
    if (fb !== "stock") {
      const big = fb === "aero" || trackKit;
      box(body, carbon, [big ? 2.08 : 1.96, 0.035, big ? 0.48 : 0.32], [0, 0.2, big ? 2.24 : 2.18]);
      box(body, strap, [0.05, 0.12, 0.015], [-0.52, 0.3, FRONT_FACE + 0.01]);
      if (big) {
        for (const s of [1, -1]) {
          box(body, carbon, [0.28, 0.02, 0.16], [s * 0.88, 0.38, FRONT_FACE - 0.07], [0, s * -0.4, s * 0.2]);
          box(body, carbon, [0.24, 0.02, 0.14], [s * 0.9, 0.5, FRONT_FACE - 0.1], [0, s * -0.4, s * 0.25]);
          box(body, carbon, [0.02, 0.1, 0.4], [s * 1.03, 0.24, 2.22]);
        }
      }
    } else {
      box(body, black, [1.9, 0.03, 0.12], [0, 0.21, 2.2]);
    }
  }

  // ---- Hood.
  if (build.hood === "vented") {
    for (const s of [1, -1]) onHood(body, black, [0.34, 0.012, 0.2], s * 0.36, 1.55);
  } else if (build.hood === "carbon") {
    onHood(body, carbon, [1.62, 0.01, 1.18], 0, 1.4, 0.002);
  } else if (build.hood === "bulge") {
    onHood(body, paint, [0.58, 0.07, 0.95], 0, 1.25);
    onHood(body, black, [0.5, 0.05, 0.02], 0, 1.73, 0.0);
  } else if (build.hood === "louvred") {
    onHood(body, carbon, [1.62, 0.01, 1.18], 0, 1.4, 0.002);
    for (const s of [1, -1]) for (let i = 0; i < 7; i++) onHood(body, black, [0.36, 0.02, 0.025], s * 0.38, 1.05 + i * 0.07, 0.008);
  }

  // ---- Mirrors.
  for (const s of [1, -1]) {
    if (build.mirrors === "stock") {
      box(body, paint, [0.18, 0.12, 0.1], [s * 0.99, 1.0, 0.62]);
    } else if (build.mirrors === "aero" || build.mirrors === "carbon") {
      tube(body, black, [s * 0.8, 0.97, 0.62], [s * 0.98, 1.03, 0.58], 0.018);
      box(body, build.mirrors === "carbon" ? carbon : paint, [0.2, 0.09, 0.08], [s * 1.02, 1.04, 0.56], [0, s * -0.15, 0]);
    }
  }

  // ---- Roof.
  if (build.roof === "scoop") {
    box(body, paint, [0.42, 0.1, 0.32], [0, ROOF_Y + 0.05, -0.1]);
    box(body, black, [0.34, 0.06, 0.02], [0, ROOF_Y + 0.05, 0.065]);
  } else if (build.roof === "vortex") {
    for (let i = 0; i < 7; i++) box(body, carbon, [0.008, 0.07, 0.14], [-0.48 + i * 0.16, roof.y + 0.04, roof.z1 + 0.08], [0, (i % 2 ? 1 : -1) * 0.18, 0]);
  } else if (build.roof === "rack") {
    for (const s of [1, -1]) {
      tube(body, black, [s * 0.5, ROOF_Y + 0.1, -0.05], [s * 0.5, ROOF_Y + 0.1, -0.88], 0.018);
      for (const z of [-0.08, -0.85]) tube(body, black, [s * 0.5, ROOF_Y + 0.1, z], [s * 0.55, ROOF_Y, z], 0.015);
    }
    for (const z of [-0.2, -0.75]) tube(body, black, [-0.5, ROOF_Y + 0.1, z], [0.5, ROOF_Y + 0.1, z], 0.015);
    // A spare drift tyre strapped on top.
    const spare = new Mesh(new TorusGeometry(0.28, 0.09, 8, hi ? 20 : 12), black);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(0, ROOF_Y + 0.2, -0.47);
    body.add(spare);
    box(body, strap, [0.7, 0.012, 0.05], [0, ROOF_Y + 0.29, -0.47]);
  } else if (build.roof === "light") {
    box(body, black, [1.12, 0.08, 0.1], [0, ROOF_Y + 0.1, -0.1]);
    for (const s of [1, -1]) tube(body, black, [s * 0.45, ROOF_Y + 0.06, -0.1], [s * 0.45, ROOF_Y, -0.14], 0.015);
    for (let i = 0; i < 4; i++) box(body, headMat, [0.2, 0.05, 0.01], [-0.39 + i * 0.26, ROOF_Y + 0.1, -0.044]);
  }

  // ---- Spoiler.
  const wingProfile = (chord: number, camberH: number) => {
    const sh = new Shape();
    sh.moveTo(chord / 2, 0);
    sh.quadraticCurveTo(0.02, camberH, -chord / 2, camberH * 0.6);
    sh.lineTo(-chord / 2, camberH * 0.25);
    sh.quadraticCurveTo(0.02, camberH * 0.3, chord / 2, 0);
    return sh;
  };
  const wingPlane = (chord: number, width: number, y: number, z: number, tilt = -0.08) => {
    const m = new Mesh(extrudeSide(wingProfile(chord, chord * 0.22), width, 0, curve), carbon);
    m.position.set(0, y, z);
    m.rotation.x = tilt;
    body.add(m);
  };
  const endplates = (y: number, z: number, h: number, l: number, x = 0.955) => {
    for (const s of [1, -1]) box(body, carbon, [0.02, h, l], [s * x, y, z]);
  };
  const w = build.wing;
  // Spoilers were drawn for a boot lid at 1.0; they follow this model's boot, or on a hatch or a wagon move up and forward to
  // the end of the roof.
  const deck = shape.deck.y > 1.2 ? shape.deck : { y: BOOT_Y, z: shape.deck.z };
  const dy = deck.y - 1.0;
  const dz = deck.z - -1.98;
  const roofWing = dy > 0.2;
  if (w === "ducktail") {
    box(body, carbon, [1.72, 0.05, 0.16], [0, deck.y - 0.01, -2.14 + dz + (roofWing ? 0.08 : 0)], [roofWing ? 0.15 : 0.35, 0, 0]);
  } else if (w === "swan") {
    wingPlane(0.4, 1.9, 1.3 + dy * 0.6, -1.98 + dz);
    endplates(1.32 + dy * 0.6, -1.99 + dz, 0.17, 0.4);
    for (const s of [1, -1]) {
      tube(body, carbon, [s * 0.4, deck.y - 0.06, -1.86 + dz], [s * 0.4, 1.26 + dy * 0.6, -1.92 + dz], 0.028);
      tube(body, carbon, [s * 0.4, 1.26 + dy * 0.6, -1.92 + dz], [s * 0.4, 1.36 + dy * 0.6, -2.02 + dz], 0.028);
    }
  } else if (w === "gt" || w === "double") {
    const up = roofWing ? dy - 0.12 : 0;
    wingPlane(0.44, 1.92, 1.24 + up, -2.0 + dz);
    if (w === "double") wingPlane(0.22, 1.92, 1.36 + up, -2.16 + dz, -0.35);
    endplates(1.27 + up, -2.04 + dz, w === "double" ? 0.32 : 0.22, w === "double" ? 0.62 : 0.5);
    for (const s of [1, -1]) box(body, carbon, [0.025, roofWing ? 0.16 : 0.28, 0.2], [s * 0.45, roofWing ? deck.y + 0.06 : BOOT_Y + 0.11, -1.98 + dz]);
  } else if (w === "chassis") {
    // Mounted to the chassis through the rear bumper, standing tall behind the boot.
    wingPlane(0.46, 1.96, 1.56, -2.24);
    endplates(1.6, -2.26, 0.3, 0.56, 0.98);
    for (const s of [1, -1]) {
      box(body, carbon, [0.03, 1.2, 0.12], [s * 0.42, 0.96, -2.34]);
      tube(body, black, [s * 0.42, 1.3, -2.3], [s * 0.42, 0.98, -1.95], 0.015);
    }
  }

  // ---- Side skirts.
  for (const s of [1, -1]) {
    if (build.skirts === "carbon" || build.skirts === "aero") box(body, carbon, [0.1, 0.1, 1.7], [s * (SIDE - 0.01), 0.22, -0.02]);
    if (build.skirts === "aero") {
      for (const z of [-0.55, 0.45]) box(body, carbon, [0.14, 0.02, 0.2], [s * (SIDE + 0.06), 0.25, z], [0, 0, s * 0.3]);
    }
    if (build.skirts === "barge") {
      box(body, carbon, [0.04, 0.2, 1.62], [s * (SIDE + 0.03), 0.24, -0.02]);
      box(body, carbon, [0.16, 0.02, 1.62], [s * (SIDE - 0.02), 0.15, -0.02]);
    }
  }

  // ---- Rear: this model's tail lights on a black panel, then the bumper.
  const ty = tailDef.lightY;
  const tailMat = mat(new MeshBasicMaterial({ color: 0x8a1020, toneMapped: false }));
  const ringMat = mat(new MeshStandardMaterial({ color: 0x2a2c31, metalness: 0.8, roughness: 0.3 }));
  const tailSpots: V3[] = [];
  const roundLamp = (x: number, r: number) => {
    const ring = new Mesh(new CylinderGeometry(r + 0.02, r + 0.02, 0.02, hi ? 20 : 12).rotateX(Math.PI / 2), ringMat);
    ring.position.set(x, ty, REAR_FACE - 0.012);
    body.add(ring);
    const l = new Mesh(new CylinderGeometry(r, r, 0.03, hi ? 20 : 12).rotateX(Math.PI / 2), tailMat);
    l.position.set(x, ty, REAR_FACE - 0.022);
    body.add(l);
    tailSpots.push([x, ty, REAR_FACE - 0.06]);
  };
  switch (model.tails) {
    case "round2":
      box(body, black, [1.78, 0.22, 0.02], [0, ty, REAR_FACE - 0.004]);
      for (const s of [1, -1]) roundLamp(s * 0.6, 0.12);
      break;
    case "bar":
      box(body, black, [1.8, 0.16, 0.02], [0, ty, REAR_FACE - 0.004]);
      box(body, tailMat, [1.7, 0.05, 0.02], [0, ty + 0.02, REAR_FACE - 0.014]);
      for (const s of [1, -1]) {
        box(body, tailMat, [0.42, 0.1, 0.02], [s * 0.66, ty, REAR_FACE - 0.016]);
        tailSpots.push([s * 0.66, ty, REAR_FACE - 0.06]);
      }
      break;
    case "square":
      for (const s of [1, -1]) {
        box(body, black, [0.5, 0.22, 0.02], [s * 0.64, ty, REAR_FACE - 0.004]);
        box(body, tailMat, [0.44, 0.1, 0.02], [s * 0.64, ty + 0.04, REAR_FACE - 0.014]);
        box(body, amber, [0.44, 0.05, 0.02], [s * 0.64, ty - 0.05, REAR_FACE - 0.014]);
        tailSpots.push([s * 0.64, ty + 0.04, REAR_FACE - 0.06]);
      }
      break;
    case "tri":
      // Three vertical bars each side.
      box(body, black, [1.8, 0.24, 0.02], [0, ty, REAR_FACE - 0.004]);
      for (const s of [1, -1]) {
        for (const dx of [0.42, 0.56, 0.7]) box(body, tailMat, [0.08, 0.18, 0.02], [s * dx, ty, REAR_FACE - 0.014]);
        tailSpots.push([s * 0.56, ty, REAR_FACE - 0.06]);
      }
      break;
    default:
      // Twin round lights each side.
      box(body, black, [1.78, 0.24, 0.02], [0, ty, REAR_FACE - 0.004]);
      for (const s of [1, -1]) for (const dx of [0.42, 0.7]) roundLamp(s * dx, 0.095);
  }
  const rb = build.rearBumper;
  if (rb === "missile") {
    box(body, black, [1.94, 0.34, 0.03], [0, 0.38, REAR_FACE - 0.01]);
    tube(body, chrome, [-0.85, 0.34, REAR_FACE - 0.05], [0.85, 0.34, REAR_FACE - 0.05], 0.03, 10);
  } else if (rb === "stock") {
    box(body, black, [1.5, 0.08, 0.05], [0, 0.25, REAR_FACE + 0.01]);
  } else {
    const race = rb === "race";
    box(body, carbon, [race ? 1.76 : 1.5, 0.12, race ? 0.42 : 0.3], [0, 0.25, race ? -2.16 : -2.12], [-0.35, 0, 0]);
    const fins = race ? 7 : 5;
    for (let i = 0; i < fins; i++) {
      const x = (i - (fins - 1) / 2) * (race ? 0.26 : 0.3);
      box(body, carbon, [0.025, race ? 0.2 : 0.14, race ? 0.42 : 0.3], [x, 0.27, race ? -2.17 : -2.14], [-0.35, 0, 0]);
    }
    if (race) {
      box(body, tailMat, [0.14, 0.06, 0.02], [0, 0.33, REAR_FACE - 0.012]);
      tailSpots.push([0, 0.33, REAR_FACE - 0.05]);
    }
  }
  if (rb !== "missile") box(body, strap, [0.05, 0.12, 0.015], [0.62, 0.32, REAR_FACE - 0.01]);

  // ---- Exhausts: where the pipes come out is also where the backfire flames go.
  const exits: Array<{ at: V3; dir: V3 }> = [];
  const pipe = (at: V3, dir: V3, r: number, len = 0.24) => {
    const a: V3 = [at[0] - dir[0] * len, at[1] - dir[1] * len, at[2] - dir[2] * len];
    tube(body, tipMat, a, at, r, 16, true);
    exits.push({ at, dir });
  };
  const back: V3 = [0, 0, -1];
  if (build.exhaust === "single") pipe([-0.55, 0.3, REAR_FACE - 0.08], back, 0.075);
  else if (build.exhaust === "twin") for (const s of [1, -1]) pipe([s * 0.55, 0.3, REAR_FACE - 0.08], back, 0.06);
  else if (build.exhaust === "quad") for (const s of [1, -1]) for (const dx of [0.42, 0.6]) pipe([s * dx, 0.3, REAR_FACE - 0.08], back, 0.045);
  else if (build.exhaust === "side") pipe([-(SIDE + 0.08), 0.26, -0.72], [-1, 0, 0], 0.06, 0.2);
  else if (build.exhaust === "hood") {
    for (const s of [1, -1]) {
      const z = 1.0;
      pipe([s * 0.3, hoodY(z) + 0.16, z + 0.05], [0, 0.9, 0.44], 0.045, 0.22);
    }
  }

  // Merge it all (bar the glass and the roof picture) into a few meshes.
  mergeByMaterial(body, geo);
  body.position.y = -rideDrop;
  root.add(body);

  // ---- Glows: headlights, tail lights (brighter under braking), exhaust flames.
  const headGlow = mat(new SpriteMaterial({ map: tex(glowTexture("rgba(235,244,255,1)")), blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
  const tailGlow = mat(new SpriteMaterial({ map: tex(glowTexture("rgba(255,40,60,1)")), blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.4 }));
  for (const at of headSpots) {
    const hg = new Sprite(headGlow);
    hg.scale.set(model.heads === "popup" ? 0.55 : 0.9, model.heads === "popup" ? 0.55 : 0.9, 1);
    hg.position.set(...at);
    body.add(hg);
  }
  for (const at of tailSpots) {
    const tg = new Sprite(tailGlow);
    tg.scale.set(0.42, 0.42, 1);
    tg.position.set(...at);
    body.add(tg);
  }
  const flameMat = mat(new SpriteMaterial({ map: tex(glowTexture("rgba(255,170,60,1)")), blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  const flames = exits.map(({ at, dir }) => {
    const f = new Sprite(flameMat);
    f.scale.set(0.6, 0.45, 1);
    f.position.set(at[0] + dir[0] * 0.2, at[1] + dir[1] * 0.2, at[2] + dir[2] * 0.2);
    body.add(f);
    return f;
  });

  // ---- Wheels.
  const r = WHEEL_RADIUS;
  const stretched = build.tyres === "stretch";
  const tw = stretched ? 0.11 : 0.13;
  const wall = stretched ? 0.085 : 0.13;
  const tyreProfile: Vector2[] = [];
  for (let i = 0; i <= 6; i++) {
    const a = -Math.PI / 2 + (i / 6) * Math.PI;
    tyreProfile.push(new Vector2(r - 0.05 + Math.cos(a) * 0.05, Math.sin(a) * tw));
  }
  tyreProfile.unshift(new Vector2(r - wall, -tw));
  tyreProfile.push(new Vector2(r - wall, tw));
  const tyreMat = mat(new MeshStandardMaterial({ color: 0x0e0f12, roughness: 0.9, metalness: 0, side: DoubleSide }));
  const letterMat = mat(new MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7, metalness: 0 }));
  const rimMat = mat(new MeshStandardMaterial({ color: new Color(rimHex(build, tiers)), metalness: 0.9, roughness: 0.22 }));
  const darkRim = mat(new MeshStandardMaterial({ color: 0x23262c, metalness: 0.6, roughness: 0.4 }));
  const discMat = mat(new MeshStandardMaterial({ color: 0x6b6f76, metalness: 0.8, roughness: 0.35 }));
  const caliperMat = mat(new MeshStandardMaterial({ color: new Color(look.glow), metalness: 0.3, roughness: 0.4 }));
  const seg = hi ? 28 : 18;
  const rimR = r - wall + 0.02;

  const wheelFace = (wheel: Group, side: number) => {
    const out = (x: number) => side * x;
    const spoke = (angle: number, width: number, depth: number, x: number, material: Material, length = rimR * 2 - 0.08, twist = 0) => {
      const s = new Mesh(new BoxGeometry(depth, length, width), material);
      s.rotation.set(angle, twist, 0);
      s.position.x = out(x);
      wheel.add(s);
    };
    const lip = (depth: number) => {
      const m = new Mesh(new CylinderGeometry(rimR, rimR, depth, seg, 1, true).rotateZ(Math.PI / 2), chrome);
      m.position.x = out(0.1);
      wheel.add(m);
    };
    const dish = (inner: number, depth: number, x: number, material = rimMat) => {
      const m = new Mesh(new CylinderGeometry(rimR - 0.02, inner, depth, seg, 1, true).rotateZ(Math.PI / 2), material);
      m.position.x = out(x);
      wheel.add(m);
    };
    const cap = (radius: number, x: number, material: Material = chrome) => {
      const m = new Mesh(new CylinderGeometry(radius, radius, 0.05, 12).rotateZ(Math.PI / 2), material);
      m.position.x = out(x);
      wheel.add(m);
    };
    switch (build.wheels) {
      case "steel": {
        const face = new Mesh(new CylinderGeometry(rimR - 0.01, rimR - 0.01, 0.03, seg).rotateZ(Math.PI / 2), rimMat);
        face.position.x = out(0.06);
        wheel.add(face);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const h = new Mesh(new CylinderGeometry(0.035, 0.035, 0.035, 8).rotateZ(Math.PI / 2), darkRim);
          h.position.set(out(0.062), Math.sin(a) * 0.13, Math.cos(a) * 0.13);
          wheel.add(h);
        }
        cap(0.06, 0.07);
        break;
      }
      case "five":
        lip(0.04);
        dish(rimR - 0.05, 0.05, 0.08);
        for (let i = 0; i < 5; i++) spoke((i / 5) * Math.PI * 2, 0.07, 0.04, 0.04, rimMat, rimR - 0.02);
        cap(0.06, 0.05);
        break;
      case "mesh":
        lip(0.06);
        dish(rimR - 0.12, 0.08, 0.07);
        for (let i = 0; i < 10; i++) {
          spoke((i / 10) * Math.PI, 0.016, 0.025, 0.04, rimMat, rimR * 2 - 0.06, 0.12);
          spoke((i / 10) * Math.PI + Math.PI / 20, 0.016, 0.025, 0.045, rimMat, rimR * 2 - 0.06, -0.12);
        }
        cap(0.065, 0.05, rimMat);
        break;
      case "forged":
        lip(0.05);
        dish(rimR - 0.09, 0.06, 0.07);
        for (let i = 0; i < 6; i++) {
          spoke((i / 6) * Math.PI * 2 + 0.07, 0.035, 0.05, 0.035, rimMat, rimR - 0.03);
          spoke((i / 6) * Math.PI * 2 - 0.07, 0.035, 0.05, 0.035, rimMat, rimR - 0.03);
        }
        {
          const ring = new Mesh(new TorusGeometry(0.09, 0.015, 6, 16).rotateY(Math.PI / 2), rimMat);
          ring.position.x = out(0.04);
          wheel.add(ring);
        }
        cap(0.05, 0.05);
        break;
      case "turbofan": {
        const face = new Mesh(new CylinderGeometry(rimR - 0.02, rimR - 0.02, 0.025, seg).rotateZ(Math.PI / 2), rimMat);
        face.position.x = out(0.07);
        wheel.add(face);
        for (let i = 0; i < 12; i++) spoke((i / 12) * Math.PI * 2, 0.045, 0.02, 0.085, darkRim, rimR - 0.06, 0.5);
        cap(0.07, 0.09);
        break;
      }
      default:
        // Deep dish six-spoke.
        lip(0.06);
        dish(r - 0.2, 0.08, 0.05);
        for (let i = 0; i < (hi ? 6 : 5); i++) spoke((i / (hi ? 6 : 5)) * Math.PI, 0.06, 0.03, 0.02, rimMat, 0.42);
        cap(0.05, 0.03);
    }
  };

  const wheels: Group[] = [];
  const steerPivots: Group[] = [];
  for (const [z, front] of [
    [FRONT_AXLE, true],
    [-REAR_AXLE, false],
  ] as const) {
    for (const side of [1, -1]) {
      const pivot = new Group();
      pivot.position.set(side * halfGauge, WHEEL_RADIUS, z);
      // Negative camber: the tops of the wheels lean in.
      const cambered = new Group();
      cambered.rotation.z = side * camber;
      pivot.add(cambered);
      const brake = new Group();
      const disc = new Mesh(new CylinderGeometry(0.2, 0.2, 0.025, 20).rotateZ(Math.PI / 2), discMat);
      disc.position.x = -side * 0.04;
      brake.add(disc);
      box(brake, caliperMat, [0.07, 0.14, 0.1], [-side * 0.02, 0.12, -0.1]);
      mergeByMaterial(brake, geo);
      cambered.add(brake);

      const wheel = new Group();
      wheel.add(new Mesh(new LatheGeometry(tyreProfile, seg).rotateZ(Math.PI / 2), tyreMat));
      if (build.tyres === "letter") {
        const band = new Mesh(new TorusGeometry(r - 0.07, 0.012, 4, seg).rotateY(Math.PI / 2), letterMat);
        band.position.x = side * (tw - 0.005);
        wheel.add(band);
      }
      wheelFace(wheel, side);
      mergeByMaterial(wheel, geo);
      cambered.add(wheel);
      root.add(pivot);
      wheels.push(wheel);
      if (front) steerPivots.push(pivot);
    }
  }

  let flameLeft = 0;
  return {
    root,
    body,
    steerPivots,
    wheels,
    setBrake(on: boolean) {
      tailMat.color.set(on ? 0xff2440 : 0x8a1020);
      tailGlow.opacity = on ? 1 : 0.4;
    },
    backfire() {
      flameLeft = 0.12;
    },
    tick(dt: number) {
      if (flameLeft > 0) {
        flameLeft = Math.max(0, flameLeft - dt);
        flameMat.opacity = Math.min(1, flameLeft / 0.06) * (0.7 + Math.random() * 0.3);
        for (const f of flames) f.scale.set(0.5 + Math.random() * 0.35, 0.36 + Math.random() * 0.2, 1);
      } else if (flameMat.opacity !== 0) {
        flameMat.opacity = 0;
      }
    },
  };
}

