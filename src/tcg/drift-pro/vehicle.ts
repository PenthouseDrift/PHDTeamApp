import { alignAxles, withoutSpoiler } from "./fitment";
import { accessories, measureShell } from "./accessories";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { MeshoptDecoder as portableDecoder } from "./decoder.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { paintHex, rimHex, STOCK_BUILD } from "./cosmetics";
import type { CarLook, CarModel, Tracker } from "./car-model";

const root = "/cards/drift-pro/v1/";
async function binary(name: string) {
  const response = await fetch(root + name, { cache: "force-cache" });
  if (!response.ok)
    throw Error(name + " could not load (" + response.status + ")");
  return response.arrayBuffer();
}
async function load() {
  const loader = new T.TextureLoader();
  const jpg = (id: string) => loader.loadAsync(root + id + ".jpg");
  const [diff, normal, rough, grass, skyBytes] = await Promise.all([
    jpg("diff"),
    jpg("nor_gl"),
    jpg("rough"),
    jpg("grass"),
    binary("hills.hdr"),
  ]);
  const hdr = new HDRLoader().parse(skyBytes);
  const sky = new T.DataTexture(
    hdr.data,
    hdr.width,
    hdr.height,
    T.RGBAFormat,
    T.HalfFloatType,
  );
  sky.mapping = T.EquirectangularReflectionMapping;
  sky.colorSpace = T.LinearSRGBColorSpace;
  sky.flipY = true;
  sky.magFilter = sky.minFilter = T.LinearFilter;
  sky.needsUpdate = true;
  diff.colorSpace = T.SRGBColorSpace;
  grass.colorSpace = T.SRGBColorSpace;
  return { sky, grass, diff, normal, rough };
}
// source scale, centre X, ground Y, centre Z, forward, half track, hub height, front/rear axle Z
const fit: Record<string, number[]> = {
  m4: [
    4.62 / 19.78,
    -0.675,
    0,
    -0.66,
    1,
    (0.815 * 19.78) / 4.62,
    1.535,
    5.66,
    -6.11,
  ],
  sx180: [0.89, 0, -0.65, -0.07, -1, 0.94, -0.3, -1.509, 1.346],
  ae86: [0.0103, 0, 4.885, 18, 1, 71.25, 36.03, 141.76, -97.15],
  roush: [1.065, 0, -0.007, 0, 1, 0.72, 0.314, 1.292, -1.172],
  mustang: [0.00965, 0, -7.5, 8, 1, 86, 25.7, 158.3, -127],
  e30: [0.89, 0, 0.02, 0, 1, 0.779, 0.375, 1.708, -1.393],
  r32: [0.437, -0.012, -0.024, 0.13, 1, 1.69, 0.7, 3.095, -2.903],
  fc: [1, 0, 1.145, 0, 1, 0.77, 1.469, 1.211, -1.236],
  s15: [0.00635, 173, 1.5, 133, 1, 125, 56.6, 354, -49],
};
let shared: ReturnType<typeof load> | undefined;
async function assemble(key: string) {
  const [environment, source] = await Promise.all([
    (shared ??= load().catch((error) => {
      shared = undefined;
      throw error;
    })),
    binary(key + ".glb"),
  ]);
  // Some Android WebViews disable WebAssembly. Decode the same meshes in JS there.
  const decoder = MeshoptDecoder.supported
    ? await MeshoptDecoder.ready.then(
        () => MeshoptDecoder,
        () => portableDecoder,
      )
    : portableDecoder;
  const model = await new GLTFLoader()
    .setMeshoptDecoder(decoder as typeof MeshoptDecoder)
    .parseAsync(source, "");
  model.scene.updateMatrixWorld(true);
  const panels: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = [];
  const axles = Array.from({ length: 4 }, () => new T.Group());
  const [scale, x, y, z, dir, track, hub, front, rear] = fit[key];
  const normalization = new T.Matrix4()
    .makeScale(scale * dir, scale, scale * dir)
    .multiply(new T.Matrix4().makeTranslation(-x, -y, -z));
  const centres = axles.map(
    (_, i) =>
      new T.Vector3(
        (i % 2 ? -1 : 1) * track * scale,
        (hub - y) * scale,
        ((i < 2 ? front : rear) - z) * scale * dir,
      ),
  );
  model.scene.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const g: T.BufferGeometry = node.geometry.clone();
    const material: T.MeshStandardMaterial = node.material;
    const matrix = normalization.clone().multiply(node.matrixWorld);
    // Quantized glTF positions must be expanded before applying the model transform.
    const pos = g.getAttribute("position");
    const coords = new Float32Array(pos.count * 3);
    const point = new T.Vector3();
    for (let i = 0; i < pos.count; i++)
      point
        .fromBufferAttribute(pos, i)
        .applyMatrix4(matrix)
        .toArray(coords, i * 3);
    g.setAttribute("position", new T.BufferAttribute(coords, 3));
    const normal = g.getAttribute("normal");
    if (normal) {
      const nmat = new T.Matrix3().getNormalMatrix(matrix),
        values = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++)
        point
          .fromBufferAttribute(normal, i)
          .applyMatrix3(nmat)
          .normalize()
          .toArray(values, i * 3);
      g.setAttribute("normal", new T.BufferAttribute(values, 3));
    }
    g.deleteAttribute("tangent");
    g.computeBoundingSphere();
    g.computeBoundingBox();
    if (!/m8rim|Caliper/.test(material.name)) {
      panels.push(new T.Mesh(g, material));
      return;
    }
    const indices: number[][] = [[], [], [], []];
    for (let i = 0; i < (g.index?.count ?? pos.count); i += 3) {
      const a = g.index?.getX(i) ?? i;
      indices[
        (coords[a * 3 + 2] > 0 ? 0 : 2) + (coords[a * 3] > 0 ? 0 : 1)
      ].push(a, g.index?.getX(i + 1) ?? i + 1, g.index?.getX(i + 2) ?? i + 2);
    }
    indices.forEach((index, i) => {
      if (!index.length) return;
      const part = new T.BufferGeometry();
      for (const [key, attr] of Object.entries(g.attributes))
        part.setAttribute(key, attr);
      part.setIndex(index);
      const mesh = new T.Mesh(part, material);
      mesh.position.copy(centres[i]).negate();
      axles[i].add(mesh);
    });
  });
  return {
    ...environment,
    panels,
    alignment: alignAxles(key, axles, centres),
    axles,
    centres,
    key,
    shell: measureShell(panels),
  };
}
export type Resources = Awaited<ReturnType<typeof assemble>>;
const cache = new Map<string, Promise<Resources>>();
export function prepare(key: string) {
  if (!cache.has(key)) {
    if (cache.size >= 2) cache.delete(cache.keys().next().value!);
    cache.set(
      key,
      assemble(key).catch((e) => {
        cache.delete(key);
        throw e;
      }),
    );
  }
  return cache.get(key)!;
}
export function coupe(
  assets: Resources,
  look: CarLook,
  { mat, geo, tex }: Tracker,
): CarModel {
  const b = { ...STOCK_BUILD, ...look.build };
  const root = new T.Group(),
    body = new T.Group(),
    wheels: T.Group[] = [],
    steerPivots: T.Group[] = [];
  const lamps: T.MeshStandardMaterial[] = [];
  root.add(body);
  const lowNose = ["sx180", "s15"].includes(assets.key);
  body.position.y = lowNose
    ? 0.032 - Number(b.rideHeight) * 0.016
    : 0.032 - Number(b.rideHeight) * 0.023;
  const paint = mat(
    new T.MeshPhysicalMaterial({
      color: paintHex(b, look),
      metalness:
        b.finish === "chrome" ? 1 : b.finish === "metallic" ? 0.85 : 0.52,
      roughness:
        b.finish === "matte" ? 0.65 : b.finish === "chrome" ? 0.08 : 0.23,
      clearcoat: b.finish === "matte" ? 0.05 : 1,
      clearcoatRoughness: 0.09,
      iridescence: b.finish === "pearl" ? 0.75 : 0,
    }),
  );
  if (look.worn) {
    paint.roughness += (1 - paint.roughness) * 0.27;
    paint.clearcoat *= 0.32;
    paint.metalness *= 0.65;
    paint.color.lerp(new T.Color("#807568"), 0.22);
  }
  if (["stock", "twotone", "checker"].includes(b.livery)) {
    const mask =
      b.livery === "stock"
        ? "abs(vShell.x)>.035 && abs(vShell.x)<.21 && vShell.y>.42"
        : b.livery === "twotone"
          ? "vShell.y<.49"
          : "vShell.y>.32 && vShell.y<.68 && mod(floor(vShell.z*9.)+floor(vShell.y*9.),2.)<1.";
    const ink =
      paint.color.getHSL({ h: 0, s: 0, l: 0 }).l < 0.25
        ? "vec3(.94)"
        : "vec3(.012)";
    paint.customProgramCacheKey = () => b.livery + ink;
    paint.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec3 vShell;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvShell=position;",
        );
      shader.fragmentShader =
        "varying vec3 vShell;\n" +
        shader.fragmentShader.replace(
          "#include <color_fragment>",
          "#include <color_fragment>\nif(" +
            mask +
            ") diffuseColor.rgb=" +
            ink +
            ";",
        );
    };
  }
  accessories(body, b, assets.key, assets.shell, assets.centres, paint, {
    geo,
    mat,
    tex,
  });
  for (const panel of assets.panels) {
    const mesh = panel.clone();
    const m = mat(panel.material.clone()),
      n = m.name;
    mesh.material = m;
    if (b.wing !== "none")
      mesh.geometry = withoutSpoiler(assets.key, n, panel.geometry);
    // Exclude separable factory hardware only when a replacement is mounted.
    if (b.exhaust !== "single" || b.tips !== "titanium") {
      if (
        /exhaust/i.test(n) ||
        (assets.key === "s15" && /^(burnt|exh[12]|weld)$/.test(n)) ||
        (assets.key === "r32" &&
          n === "metal" &&
          panel.geometry.boundingBox!.max.z < -1.2)
      )
        continue;
    }
    if (
      b.wing !== "none" &&
      assets.key === "s15" &&
      /^(POSTS1?|material|splogo1|DECK2|material_8|wheel_bl|material_10)$/.test(
        n,
      ) &&
      panel.geometry.boundingBox!.max.z < -1.2
    )
      continue;

    if (assets.key === "r32") {
      if (["plastic", "interior", "misc", "nothing."].includes(n)) {
        m.color.set("#242529");
        m.roughness = 0.62;
      }
      if (n === "chrome" || n === "metal") {
        m.metalness = 0.86;
        m.roughness = 0.26;
        m.color.set("#8d9097");
      }
      if (n === "orange_glass") m.color.set("#e08023");
    }
    if (n.includes("body15") || n.includes("zx1")) mesh.material = paint;
    if (n.includes("livery")) mesh.material = paint;
    if (n === "glass_light" || n === "GlassHeadlight") {
      m.color.set("#b4c4cc");
      m.transparent = true;
      m.opacity = 0.32;
      m.roughness = 0.1;
      m.depthWrite = false;
    }
    if (n.includes("windows")) {
      m.transparent = true;
      m.color.set("#18212a");
      m.opacity = b.tint === "limo" ? 0.99 : b.tint === "dark" ? 0.87 : 0.62;
      m.roughness = 0.09;
      m.metalness = 0.42;
      m.depthWrite = false;
    }
    if (n.includes("redlight")) {
      m.emissive.set("#ff0901");
      m.emissiveIntensity = 1.2;
      lamps.push(m);
    }
    if (n.includes("led11")) {
      m.emissive.set("#ddecff");
      m.emissiveIntensity = 2.5;
      m.emissiveMap = m.map;
    }
    if (n.includes("headlight")) {
      m.opacity = 0.2;
      m.depthWrite = false;
      m.roughness = 0.06;
    }
    if (n.includes("GLASS_V2") || n.includes("HeadlightLens")) {
      m.transparent = true;
      m.opacity = 0.24;
      m.depthWrite = false;
    }
    if (n.includes("m8rim")) continue;
    if (n.includes("dark_red_glass")) {
      m.color.set("#901318");
      m.roughness = 0.16;
    }
    if (n === "GLASS" || n === "Material.011") {
      m.roughness = 0.25;
    }
    body.add(mesh);
  }
  assets.axles.forEach((axle, i) => {
    const pivot = new T.Group(),
      camber = new T.Group(),
      wheel = new T.Group();
    pivot.position.copy(assets.centres[i]);
    const alignment = assets.alignment[i];
    wheel.userData.radius = alignment.radius;
    pivot.position.y = alignment.heights[Number(b.camber)];
    // Keep the top shoulder clear of the arch at low ride heights.
    const tuck =
      Math.max(0, Number(b.rideHeight) - 1) * 0.009 +
      Math.max(0, alignment.halfWidth - 0.14) * 0.35;
    pivot.position.x -= Math.sign(pivot.position.x) * tuck;
    root.add(pivot);
    if (i < 2) steerPivots.push(pivot);
    camber.rotation.z = (i % 2 ? -1 : 1) * Number(b.camber) * 0.039;
    pivot.add(camber);
    camber.add(wheel);
    wheels.push(wheel);
    for (const source of axle.children) {
      const m = source.clone() as T.Mesh<
        T.BufferGeometry,
        T.MeshStandardMaterial
      >;
      const name = m.material.name;
      if (assets.key === "r32") {
        const rubber = name.includes("rubber");
        m.material = mat(
          new T.MeshStandardMaterial({
            name,
            color: rubber ? "#16171a" : "#969da6",
            metalness: rubber ? 0 : 0.8,
            roughness: rubber ? 0.85 : 0.28,
          }),
        );
      }
      if (name.includes("m8rim1") && b.rimColour !== "tier")
        m.material = mat(
          new T.MeshStandardMaterial({
            color: rimHex(b, look),
            roughness: 0.26,
            metalness: 0.76,
          }),
        );
      // The ROUSH shares one textured material across the tyre and rim.
      if (
        assets.key === "roush" &&
        name.includes("m8rim") &&
        b.rimColour !== "tier"
      ) {
        const finish = mat(m.material.clone());
        finish.onBeforeCompile = (shader) => {
          shader.uniforms.hub = { value: assets.centres[i] };
          shader.uniforms.rim = { value: new T.Color(rimHex(b, look)) };
          shader.vertexShader =
            "uniform vec3 hub; varying vec2 offsetYZ;\n" +
            shader.vertexShader.replace(
              "#include <begin_vertex>",
              "#include <begin_vertex>\noffsetYZ=position.yz-hub.yz;",
            );
          shader.fragmentShader =
            "uniform vec3 rim; varying vec2 offsetYZ;\n" +
            shader.fragmentShader.replace(
              "#include <color_fragment>",
              "#include <color_fragment>\nif(length(offsetYZ)<.264) diffuseColor.rgb=rim;",
            );
        };
        finish.customProgramCacheKey = () => "roush-rim-" + i;
        m.material = finish;
      }
      if (/calip|calliper|caliber|brake_disc1|rotor_face2_1/i.test(name))
        camber.add(m);
      else wheel.add(m);
    }
  });
  return {
    root,
    body,
    wheels,
    steerPivots,
    setBrake: (on) =>
      lamps.forEach((m) => (m.emissiveIntensity = on ? 5 : 1.2)),
    backfire() {},
    tick() {},
  };
}
