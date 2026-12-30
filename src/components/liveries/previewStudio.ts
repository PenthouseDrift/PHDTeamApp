import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { MeshoptDecoder as fallback } from "@/tcg/drift-pro/decoder.js";

export type Wrap = {
  paint: string;
  finish: string;
  textures: Record<string, string>;
};
export type Studio = {
  update: (wrap: Wrap) => void;
  view: (index: number) => void;
};
type Model = keyof typeof fit;
const planes = [
  "left",
  "right",
  "hood",
  "roof",
  "rear",
  "boot",
  "front",
] as const;
// Normalized bounds of each paintable panel on the Drift Pro meshes:
// [bonnet start, nose, roof back, roof front, belt line]. The nose is +Z.
// All views are projected in body space, independent of camera.
// ae86, s15 and e30 were tuned by eye; the rest are measured from the meshes.
const fit = {
  sx180: [0.62, 0.96, 0.3, 0.54, 0.6],
  ae86: [0.68, 0.96, 0.24, 0.55, 0.687],
  r32: [0.62, 0.96, 0.29, 0.56, 0.65],
  fc: [0.685, 0.96, 0.29, 0.52, 0.68],
  s15: [0.68, 0.96, 0.27, 0.56, 0.685],
  m4: [0.69, 0.96, 0.26, 0.57, 0.72],
  mustang: [0.645, 0.955, 0.3, 0.56, 0.7],
  e30: [0.66, 0.97, 0.26, 0.6, 0.67],
  roush: [0.64, 0.96, 0.3, 0.56, 0.72],
};
export const shells = Object.keys(fit) as Model[];

function wrapMaterial(model: Model, bounds: T.Box3) {
  const [bonnet, nose, roofBack, roofFront, belt] = fit[model];
  const maps = planes.map(() => new T.Texture());
  const weave = { value: 0 };
  const material = new T.MeshPhysicalMaterial({ side: T.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      wrapMin: { value: bounds.min },
      wrapSize: { value: bounds.getSize(new T.Vector3()) },
      wrapPanels: { value: maps },
      weave,
      wrapTop: { value: new T.Vector4(bonnet, nose, roofBack, roofFront) },
      wrapBelt: { value: belt },
    });
    shader.vertexShader =
      `
      uniform vec3 wrapMin,wrapSize;
      varying vec3 panelPos;
      varying vec3 panelNormal;
    ` +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `
      panelPos=((modelMatrix*vec4(transformed,1.)).xyz-wrapMin)/wrapSize;
      panelNormal=transformDirectionByInverseViewMatrix(transformedNormal,viewMatrix);
      #include <project_vertex>
    `,
      );
    shader.fragmentShader =
      `
      varying vec3 panelPos;
      varying vec3 panelNormal;
      uniform sampler2D wrapPanels[7];
      uniform float weave, wrapBelt;
      uniform vec4 wrapTop;
      float inPanel(vec2 uv){return step(0.,min(uv.x,uv.y))*step(max(uv.x,uv.y),1.);}
    ` +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
      vec3 wp=panelPos, wn=normalize(panelNormal);
      vec2 uvPanel=vec2(1.-wp.z,wp.y/wrapBelt);
      vec4 decal=vec4(0.);
      if (wn.y>.48 && wp.y>.75) {
        uvPanel=vec2(.5-(wp.x-.5)/.72,(wp.z-wrapTop.z)/(wrapTop.w-wrapTop.z));
        decal=texture2D(wrapPanels[3],uvPanel);
      } else if(wn.y>.46 && wp.z>wrapTop.x && wp.y>.25) {
        uvPanel=vec2(.5-(wp.x-.5)/.78,(wp.z-wrapTop.x)/(wrapTop.y-wrapTop.x));
        decal=texture2D(wrapPanels[2],uvPanel);
      } else if(wp.z<.15 && wn.z<-.5){
        uvPanel=vec2(.5-(wp.x-.5)/.94,wp.y/wrapBelt);
        decal=texture2D(wrapPanels[4],uvPanel);
      } else if(wp.z>.85 && wn.z>.5){
        // Front bumper and nose, viewed from the front.
        uvPanel=vec2(.5+(wp.x-.5)/.94,wp.y/wrapBelt);
        decal=texture2D(wrapPanels[6],uvPanel);
      } else if(abs(wp.x-.5)>.31 && abs(wn.x)>.27) {
        decal=wp.x>.5?texture2D(wrapPanels[0],uvPanel):texture2D(wrapPanels[1],uvPanel);
      } else if(wn.y>.46 && wp.z<wrapTop.z && wp.y>.55) {
        // Boot lid and rear deck: tail edge to the start of the roof, nose up.
        uvPanel=vec2(.5-(wp.x-.5)/.9,wp.z/wrapTop.z);
        decal=texture2D(wrapPanels[5],uvPanel);
      }
      vec2 fibre=vec2(wp.z*220.,(wp.x+wp.y)*80.);
      float grain=sin(fibre.x+fibre.y)*sin(fibre.x-fibre.y);
      diffuseColor.rgb*=mix(1.,.35+.19*grain,weave);
      diffuseColor.rgb=mix(diffuseColor.rgb,decal.rgb,decal.a*inPanel(uvPanel));
    `,
      );
  };
  function setFinish(paint: string, finish: string) {
    material.color.set(paint);
    material.metalness =
      finish === "metallic" ? 0.83 : finish === "matte" ? 0.05 : 0.34;
    material.roughness =
      finish === "matte" ? 0.86 : finish === "metallic" ? 0.32 : 0.24;
    material.clearcoat = finish === "matte" ? 0 : 0.75;
    material.clearcoatRoughness = 0.17;
    material.iridescence = finish === "pearl" ? 0.72 : 0;
    weave.value = finish === "carbon" ? 1 : 0;
  }
  return { material, maps, setFinish };
}

function release(root: T.Object3D) {
  const textures = new Set<T.Texture>();
  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    mesh.geometry.dispose();
    for (const material of [mesh.material].flat()) {
      for (const item of Object.values(material))
        if (item instanceof T.Texture) textures.add(item);
      material.dispose();
    }
  });
  textures.forEach((t) => {
    t.dispose();
    if (typeof ImageBitmap !== "undefined" && t.image instanceof ImageBitmap) t.image.close();
  });
}

export async function mount(
  canvas: HTMLCanvasElement,
  model: Model,
  signal: AbortSignal,
): Promise<Studio> {
  const decoder = MeshoptDecoder.supported
    ? await MeshoptDecoder.ready.then(
        () => MeshoptDecoder,
        () => fallback,
      )
    : fallback;
  const response = await fetch("/cards/drift-pro/v1/" + model + ".glb", {
    signal,
  });
  if (!response.ok) throw Error("Model unavailable");
  const { scene: car } = await new GLTFLoader()
    .setMeshoptDecoder(decoder as typeof MeshoptDecoder)
    .parseAsync(await response.arrayBuffer(), "");
  if (signal.aborted) {
    release(car);
    signal.throwIfAborted();
  }
  // The 180SX source faces backwards; the game flips it the same way.
  if (model === "sx180") car.rotation.y = Math.PI;
  const scene = new T.Scene();
  scene.add(car);
  const body: T.Mesh[] = [];
  car.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const m: T.MeshStandardMaterial = node.material;
    // Same paint materials as the game (vehicle.ts), plus AE86 trim.
    if (
      /body15|zx1|livery|^02_Secondary$/.test(m.name) ||
      (model === "s15" && m.name === "material_29")
    )
      body.push(node);
    if (m.name.startsWith("windows"))
      Object.assign(m, {
        color: new T.Color("#182234"),
        roughness: 0.13,
        metalness: 0.43,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      });
    if (/^(glass_light|HeadlightLens)$/.test(m.name))
      Object.assign(m, { transparent: true, opacity: 0.25, depthWrite: false });
  });
  const size = new T.Box3().setFromObject(car, true);
  const scale = 4.5 / (size.max.z - size.min.z);
  car.scale.setScalar(scale);
  car.position.copy(size.getCenter(new T.Vector3())).multiplyScalar(-scale);
  car.position.y = -size.min.y * scale;
  car.updateMatrixWorld(true);
  const bounds = new T.Box3();
  body.forEach((mesh) => bounds.expandByObject(mesh, true));
  const { material, maps, setFinish } = wrapMaterial(model, bounds);
  const original = body.map((mesh) => mesh.material);
  body.forEach((mesh) => (mesh.material = material));
  let renderer: T.WebGLRenderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch (e) {
    release(car);
    throw e;
  }
  const camera = new T.PerspectiveCamera(32, 1, 0.05, 90);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 2.1;
  controls.maxDistance = 24;
  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  const lamp = new T.DirectionalLight(0xfff6e8, 2);
  lamp.position.set(4, 7, 4);
  scene.add(lamp, new T.HemisphereLight(0xe5efff, 0x838391, 1.1));
  const shadow = document.createElement("canvas");
  shadow.width = shadow.height = 128;
  const ctx = shadow.getContext("2d")!;
  const fade = ctx.createRadialGradient(64, 64, 12, 64, 64, 64);
  fade.addColorStop(0, "#000e");
  fade.addColorStop(0.65, "#000a");
  fade.addColorStop(1, "#0000");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  const ground = new T.Mesh(
    new T.PlaneGeometry(3.6, 6.8),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(shadow),
      transparent: true,
      depthWrite: false,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  let frame = 0,
    angle = 0;
  function draw() {
    if (!frame && !signal.aborted)
      frame = requestAnimationFrame(() => {
        frame = 0;
        renderer.render(scene, camera);
      });
  }
  function view(i: number) {
    angle = i;
    const directions = [
      [1, 0.39, 0.76],
      [1, 0.13, 0],
      [-1, 0.13, 0],
      [0, 1, -0.04],
      [0, 1, -0.001],
      [0, 0.2, -1],
      [0, 1, -0.55],
      [0, 0.2, 1],
    ];
    controls.target.set(0, 0.65, i === 3 ? 1.25 : i === 6 ? -1.4 : 0);
    const distance = Math.max(
      i === 4 ? 8.9 : i === 0 ? 5.7 : 4.25,
      (i >= 3 ? 4.2 : i === 0 ? 9.6 : 8.75) / camera.aspect,
    );
    camera.position
      .fromArray(directions[i])
      .normalize()
      .multiplyScalar(distance)
      .add(controls.target);
    controls.update();
    draw();
  }
  function resize() {
    if (!canvas.clientHeight || !canvas.clientWidth) return;
    renderer.setPixelRatio(Math.min(1.7, window.devicePixelRatio));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
    view(angle);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  controls.addEventListener("change", draw);
  resize();
  const urls = maps.map(() => "");
  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      body.forEach((mesh, i) => (mesh.material = original[i]));
      maps.forEach((map) => map.dispose());
      material.dispose();
      env.dispose();
      release(scene);
      renderer.dispose();
    },
    { once: true },
  );
  function update({ paint, finish, textures }: Wrap) {
    setFinish(paint, finish);
    planes.forEach((key, i) => {
      const url = textures[key] || "";
      if (url === urls[i]) return;
      urls[i] = url;
      const map = maps[i];
      if (!url) {
        map.dispose();
        maps[i] = new T.Texture();
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (signal.aborted || urls[i] !== url) return;
        map.dispose();
        const next = new T.Texture(img);
        next.colorSpace = T.SRGBColorSpace;
        next.needsUpdate = true;
        maps[i] = next;
        draw();
      };
      img.src = url;
    });
    draw();
  }
  return { update, view };
}
