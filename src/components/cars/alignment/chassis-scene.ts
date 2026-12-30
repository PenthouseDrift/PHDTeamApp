import { manipulator, type EditOptions } from "./manipulator";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  shockMount,
  type CarSize,
  type Alignment,
  type ChassisState,
} from "@/lib/alignment";

// A schematic 1/10 RWD drift chassis built from primitives. Units are mm,
// scaled down for the scene. +Z is the nose, +X the car's left, +Y up.
const S = 0.01;
const R = 32, // tyre radius
  W = 26, // tyre width
  ride = 6; // plate underside above the ground at rest

type Corner = "fl" | "fr" | "rl" | "rr";
const cornerList: { key: Corner; side: 1 | -1; front: boolean }[] = [
  { key: "fl", side: 1, front: true },
  { key: "fr", side: -1, front: true },
  { key: "rl", side: 1, front: false },
  { key: "rr", side: -1, front: false },
];

export type View = {
  update: (a: Alignment, s: ChassisState, o: Options) => void;
  camera: (i: number) => void;
};
export type Options = EditOptions & {
  /** Draws toe four times and movement three times larger. */
  exaggerate: boolean;
  /** Wheel spin in revolutions per second; 0 stops the render loop. */
  spin: number;
};

const mat = (
  color: string,
  o: Partial<T.MeshStandardMaterialParameters> = {},
) =>
  new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.2, ...o });

const up = new T.Vector3(0, 1, 0);
/** Places a unit cylinder (height 1 along Y) between two points. */
function link(mesh: T.Mesh, a: T.Vector3, b: T.Vector3) {
  const d = b.clone().sub(a);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.scale.set(1, Math.max(1e-4, d.length()), 1);
  mesh.quaternion.setFromUnitVectors(up, d.normalize());
}

export async function mount(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  overlay: HTMLCanvasElement,
  size: CarSize,
): Promise<View> {
  const frontZ = size.wheelbase / 2,
    rearZ = -frontZ;
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
  });
  renderer.shadowMap.enabled = true;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(35, 1, 0.05, 60);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 2;
  controls.maxDistance = 14;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.target.set(0, 0.25, 0);

  scene.add(new T.HemisphereLight(0xf2f5ff, 0x55575f, 1.6));
  const sun = new T.DirectionalLight(0xffffff, 2.2);
  sun.position.set(3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
  scene.add(sun);
  const ground = new T.Mesh(
    new T.PlaneGeometry(20, 20),
    new T.ShadowMaterial({ opacity: 0.25 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const grid = new T.GridHelper(8, 32, 0x8a8f9c, 0x8a8f9c);
  (grid.material as T.Material).opacity = 0.25;
  (grid.material as T.Material).transparent = true;
  scene.add(grid);

  const carbon = mat("#1d1f24", { roughness: 0.35, metalness: 0.4 }),
    alloy = mat("#5b6cff", { metalness: 0.7, roughness: 0.3 }),
    plastic = mat("#2b2d33", { roughness: 0.7 }),
    rubber = mat("#16171a", { roughness: 0.9 }),
    rim = mat("#c9ccd4", { metalness: 0.8, roughness: 0.25 }),
    gold = mat("#f2b632", { metalness: 0.7, roughness: 0.3 }),
    spring = mat("#ef4444", { roughness: 0.4 }),
    amber = mat("#f59e0b", { emissive: "#f59e0b", emissiveIntensity: 0.35 }),
    sky = mat("#0ea5e9", { emissive: "#0ea5e9", emissiveIntensity: 0.35 });
  const unit = new T.CylinderGeometry(1, 1, 1, 14);
  const rod = (r: number, m: T.Material) => {
    const mesh = new T.Mesh(unit, m);
    mesh.castShadow = true;
    mesh.userData.r = r;
    return mesh;
  };
  const setRadius = (m: T.Mesh) =>
    m.scale.set(m.userData.r * S, m.scale.y, m.userData.r * S);

  // Sprung part: plate, upper deck, posts, towers and the parts fixed to them.
  const body = new T.Group();
  scene.add(body);
  const box = (
    w: number,
    h: number,
    l: number,
    m: T.Material,
    x = 0,
    y = 0,
    z = 0,
  ) => {
    const mesh = new T.Mesh(new T.BoxGeometry(w * S, h * S, l * S), m);
    mesh.position.set(x * S, y * S, z * S);
    mesh.castShadow = true;
    body.add(mesh);
    return mesh;
  };
  box(92, 3, size.wheelbase + 90, carbon, 0, 1.5);
  box(44, 2.5, 200, carbon, 0, 34, -10);
  for (const z of [-110, -30, 50, 110])
    for (const x of [-26, 26]) box(5, 32, 5, alloy, x, 18, z);
  box(90, 8, 5, carbon, 0, 56, frontZ - 8); // front shock tower
  box(90, 8, 5, carbon, 0, 56, rearZ + 10); // rear shock tower
  for (const z of [frontZ - 8, rearZ + 10])
    for (const x of [-16, 16]) box(5, 52, 5, carbon, x, 30, z);
  // Servo, ESC, shorty pack and transverse rear motor
  box(42, 20, 26, plastic, 0, 14, frontZ - 43);
  box(17, 5, 8, amber, 7, 26, frontZ - 43);
  box(37, 20, 43, alloy, -23, 14, 17);
  for (let i = 0; i < 7; i++) box(2.5, 6, 41, rim, -39 + 5 * i, 27, 17);
  box(37, 19, 93, plastic, 23, 14, -11);
  for (const z of [-42, 21]) box(39, 2, 9, gold, 23, 24, z);
  const motorZ = rearZ + 39;
  for (const dir of [-1, 1]) {
    box(3, 8, size.wheelbase - 35, alloy, dir * 44, 7, 0);
    box(5, 32, 33, carbon, dir * 33, 18, motorZ);
    for (const z of [frontZ - 8, rearZ + 10])
      box(6, 4, 7, rim, dir * 16, 61, z);
  }
  for (const [x, radius, length, m] of [
    [0, 16, 57, plastic],
    [-27, 16.4, 4, gold],
    [27, 16.4, 4, gold],
    [37, 13, 6, alloy],
  ] as const) {
    const drum = new T.Mesh(
      new T.CylinderGeometry(radius * S, radius * S, length * S, 32),
      m,
    );
    drum.rotation.z = Math.PI / 2;
    drum.position.set(x * S, 20 * S, motorZ * S);
    body.add(drum);
  }
  for (const [i, m] of [gold, sky, spring].entries()) {
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(-0.32 + i * 0.06, 0.23, 0.02),
      new T.Vector3(-0.4 + i * 0.05, 0.39, -0.31),
      new T.Vector3(-0.36 + i * 0.05, 0.41, motorZ * S + 0.17),
      new T.Vector3(-0.22 + i * 0.06, 0.33, motorZ * S),
    ]);
    body.add(new T.Mesh(new T.TubeGeometry(curve, 24, 0.013, 6, false), m));
  }
  const nose = new T.Mesh(new T.ConeGeometry(8 * S, 18 * S, 3), amber);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 8 * S, (frontZ + 70) * S);
  body.add(nose);

  // Anti-squat pins at the rear arm pivots, tilted with the setting.
  const pins = [1, -1].map((side) => {
    const pin = new T.Mesh(
      new T.CylinderGeometry(3 * S, 3 * S, 46 * S, 10),
      amber,
    );
    pin.geometry.rotateX(Math.PI / 2);
    pin.position.set(side * 34 * S, 8 * S, rearZ * S);
    body.add(pin);
    return pin;
  });

  // Unsprung parts, positioned every update.
  const helix = new T.CatmullRomCurve3(
    Array.from({ length: 145 }, (_, i) => {
      const t = i / 144,
        angle = t * Math.PI * 16;
      return new T.Vector3(
        0.072 * Math.cos(angle),
        t - 0.5,
        0.072 * Math.sin(angle),
      );
    }),
  );
  const windings = new T.TubeGeometry(helix, 160, 0.011, 7, false);
  const parts = cornerList.map(({ side, front }) => {
    const wheel = new T.Group();
    const spinner = new T.Group();
    const tyreMesh = new T.Mesh(
      new T.CylinderGeometry(R * S, R * S, W * S, 40),
      rubber,
    );
    tyreMesh.geometry.rotateZ(Math.PI / 2);
    tyreMesh.castShadow = true;
    const rimMesh = new T.Mesh(
      new T.CylinderGeometry(22 * S, 22 * S, (W + 1) * S, 32),
      rim,
    );
    rimMesh.geometry.rotateZ(Math.PI / 2);
    // A stripe on the tread shows rotation, and a coloured mark shows the wheel's front.
    const stripe = new T.Mesh(
      new T.BoxGeometry((W + 1) * S, 3 * S, 6 * S),
      mat("#e4e4e7"),
    );
    stripe.position.y = R * S;
    spinner.add(tyreMesh, rimMesh, stripe);
    const boss = new T.Mesh(
      new T.CylinderGeometry(0.053, 0.053, 0.04, 12),
      front ? amber : sky,
    );
    boss.rotateZ(Math.PI / 2);
    boss.position.x = side * 0.15;
    spinner.add(boss);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const vent = new T.Mesh(new T.BoxGeometry(0.012, 0.12, 0.06), plastic);
      vent.position.set(side * 0.136, 0.125 * Math.cos(a), 0.125 * Math.sin(a));
      vent.rotation.x = a;
      spinner.add(vent);
    }
    const mark = new T.Mesh(
      new T.BoxGeometry(4 * S, 4 * S, 16 * S),
      front ? amber : sky,
    );
    mark.position.set(side * (W / 2 + 3) * S, 0, (R - 8) * S);
    wheel.add(spinner, mark);
    scene.add(wheel);
    const knuckle = new T.Mesh(new T.BoxGeometry(8 * S, 34 * S, 16 * S), alloy);
    knuckle.position.x = -side * (W / 2 + 6) * S;
    wheel.add(knuckle);
    const lower = rod(4, plastic),
      upper = rod(2.2, alloy),
      shockBody = rod(6, gold),
      shaft = rod(1.8, rim),
      coil = new T.Mesh(windings, spring),
      tie = rod(1.6, alloy);
    const mount = rod(3.5, alloy);
    const eye = new T.Mesh(
      new T.SphereGeometry(0.043, 12, 8),
      front ? amber : sky,
    );
    const foot = eye.clone();
    foot.material = sky;
    scene.add(foot, eye, mount);
    scene.add(lower, upper, shockBody, shaft, coil);
    scene.add(tie);
    const kingpin = front
      ? new T.Mesh(new T.CylinderGeometry(1.4 * S, 1.4 * S, 56 * S, 8), amber)
      : null;
    if (kingpin) scene.add(kingpin);
    return {
      wheel,
      spinner,
      lower,
      upper,
      shockBody,
      mount,
      foot,
      eye,
      shaft,
      coil,
      tie,
      kingpin,
      upperJoint: new T.Vector3(),
      toeJoint: new T.Vector3(),
      pickup: new T.Vector3(),
      side,
      front,
    };
  });

  const editor = manipulator(canvas, overlay, camera, parts, pins, signal);
  let frame = 0,
    spin = 0,
    last = performance.now(),
    angle = 0;
  function draw() {
    if (frame || signal.aborted) return;
    frame = requestAnimationFrame((now) => {
      frame = 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (spin) {
        angle += dt * spin * Math.PI * 2;
        for (const p of parts) p.spinner.rotation.x = angle;
        draw();
      }
      renderer.render(scene, camera);
      editor.paint();
    });
  }

  function update(a: Alignment, s: ChassisState, o: Options) {
    editor.update(a, s, o);
    const move = o.exaggerate ? 3 : 1,
      toeScale = o.exaggerate ? 4 : 1;
    if (!spin && o.spin) last = performance.now();
    spin = o.spin;
    // Chassis pose from the average compression, pitch and roll.
    body.position.set(0, (ride - s.heave * move) * S, 0);
    body.rotation.set(
      T.MathUtils.degToRad(s.pitch * move),
      0,
      T.MathUtils.degToRad(s.roll * move),
    );
    body.updateMatrixWorld(true);
    const toWorld = (x: number, y: number, z: number) =>
      new T.Vector3(x * S, y * S, z * S).applyMatrix4(body.matrixWorld);
    pins.forEach(
      (pin) =>
        (pin.rotation.x = -T.MathUtils.degToRad(
          a.antiSquat * (o.exaggerate ? 4 : 1),
        )),
    );

    for (const p of parts) {
      const key = (p.front ? "f" : "r") + (p.side > 0 ? "l" : "r");
      const c = s.corners[key as Corner];
      const z = p.front ? frontZ : rearZ,
        half = (p.front ? size.frontTrackWidth : size.rearTrackWidth) / 2;
      const tilt = T.MathUtils.degToRad(Math.abs(c.camber));
      const hub = new T.Vector3(
        p.side * half * S,
        (R * Math.cos(tilt) + (W / 2) * Math.sin(tilt)) * S,
        z * S,
      );
      // Toe is tiny; when exaggerating, scale only the toe part of the heading.
      const toePart = -p.side * c.toe;
      const heading = c.heading + (toeScale - 1) * toePart;
      p.wheel.position.copy(hub);
      // Camber about the wheel's own fore-aft axis, then heading about vertical.
      p.wheel.rotation.set(
        0,
        T.MathUtils.degToRad(heading),
        T.MathUtils.degToRad(-p.side * c.camber),
        "YZX",
      );
      p.wheel.updateMatrixWorld(true);
      const onWheel = (x: number, y: number, zz: number) =>
        new T.Vector3(x * S, y * S, zz * S).applyMatrix4(p.wheel.matrixWorld);
      // Arms run from the chassis pivots to the knuckle.
      const lowIn = toWorld(p.side * (p.front ? 30 : 34), 8, z),
        lowOut = hub
          .clone()
          .add(new T.Vector3(-p.side * (W / 2 + 6) * S, -12 * S, 0));
      link(p.lower, lowIn, lowOut);
      const upIn = p.front
          ? toWorld(p.side * 24, 40, z - 4)
          : toWorld(
              p.side * (24 + a.rearUpperOffset),
              40 + a.rearUpperHeight,
              z,
            ),
        upOut = onWheel(-p.side * (W / 2 + 6), 14, 0);
      link(p.upper, upIn, upOut);
      if (!p.front) {
        p.upperJoint.copy(upIn);
        p.toeJoint.copy(toWorld(p.side * 34, 28 + a.rearToeHeight, z - 18));
        p.pickup.copy(
          onWheel(-p.side * (W / 2 + 6), a.rearToePickup - 12, -18),
        );
        link(p.tie, p.toeJoint, p.pickup);
      }
      // Lower eye follows the suspension arm. Its upper eye stays on a
      // tower extension, referenced to the neutral arm rather than steering.
      // Steering turns the knuckle, not the lower shock mount.
      const geometry = shockMount(
        p.front,
        half * 2,
        p.front ? a.frontShockLower : a.rearShockLower,
        p.front ? a.frontShockAngle : a.rearShockAngle,
      );
      const shockLow = lowIn.clone().lerp(lowOut, geometry.fraction);
      p.foot.position.copy(shockLow);
      const shockTop = toWorld(p.side * geometry.top, 56, z);
      link(
        p.mount,
        toWorld(p.side * 43, 56, z + (p.front ? -8 : 10)),
        shockTop,
      );
      p.eye.position.copy(shockTop);
      p.eye.quaternion.copy(body.quaternion);
      const mid = shockTop.clone().lerp(shockLow, 0.5);
      link(p.shockBody, shockTop, mid);
      link(p.shaft, mid, shockLow);
      link(
        p.coil,
        shockTop.clone().lerp(shockLow, 0.12),
        shockLow.clone().lerp(shockTop, 0.1),
      );
      if (p.front) {
        link(
          p.tie,
          toWorld(p.side * 14, 14, z - 30),
          onWheel(-p.side * (W / 2 + 4), 2, -18),
        );
        p.kingpin!.position.copy(onWheel(-p.side * (W / 2 + 6), 0, 0));
        p.kingpin!.rotation.set(
          -T.MathUtils.degToRad(a.frontCaster),
          0,
          T.MathUtils.degToRad(-p.side * c.camber),
        );
      }
      for (const m of [p.lower, p.upper, p.shockBody, p.shaft, p.mount, p.tie])
        setRadius(m);
    }
    draw();
  }

  const views = [
    [3.2, 2.1, 3.6],
    [0, 0.5, 4.2],
    [0, 0.5, -4.2],
    [5, 0.65, 0],
    [0, 7.4, -0.15],
  ];
  let current = 0;
  function view(i: number) {
    current = i;
    const [x, y, z] = views[i];
    const fit = Math.max(1, [1.35, 1.36, 1.36, 1.38, 0.64][i] / camera.aspect);
    camera.position.set(x * fit, y * (i === 4 ? fit : 1), z * fit);
    controls.target.set(0, 0.25, 0);
    controls.update();
    draw();
  }
  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
    view(current);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  controls.addEventListener("change", draw);
  resize();

  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      const disposed = new Set<{ dispose: () => void }>();
      scene.traverse((o) => {
        if (o instanceof T.Mesh) {
          disposed.add(o.geometry);
          for (const m of [o.material].flat()) disposed.add(m);
        }
      });
      for (const m of [
        carbon,
        alloy,
        plastic,
        rubber,
        rim,
        gold,
        spring,
        amber,
        sky,
      ])
        disposed.add(m);
      disposed.forEach((d) => d.dispose());
      renderer.dispose();
    },
    { once: true },
  );
  return { update, camera: view };
}
