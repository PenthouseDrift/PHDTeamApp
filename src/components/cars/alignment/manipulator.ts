import * as T from "three";
import {
  clamp,
  limits,
  type Alignment,
  type ChassisState,
} from "@/lib/alignment";

type Key = keyof Alignment;
export type Guides = { toe: boolean; camber: boolean; ackermann: boolean };
export type EditOptions = {
  focus: Key;
  guides: Guides;
  reference?: ChassisState;
  exaggerate: boolean;
  locked: boolean;
  edit: (key: Key, value?: number) => void;
};
type Part = {
  front: boolean;
  side: number;
  wheel: T.Group;
  upperJoint: T.Vector3;
  toeJoint: T.Vector3;
  pickup: T.Vector3;
  eye: T.Mesh;
  foot: T.Mesh;
  coil: T.Mesh;
  shockBody: T.Mesh;
  mount: T.Mesh;
  shaft: T.Mesh;
  tie: T.Mesh;
  upper: T.Mesh;
  lower: T.Mesh;
  kingpin: T.Mesh | null;
};
type Target = { part: Part; key: Key; point: T.Vector3; axis: T.Vector3 };
const vec = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
const rad = T.MathUtils.degToRad;

export function manipulator(
  canvas: HTMLCanvasElement,
  overlay: HTMLCanvasElement,
  camera: T.Camera,
  parts: Part[],
  pins: T.Mesh[],
  signal: AbortSignal,
) {
  const ctx = overlay.getContext("2d")!;
  const ray = new T.Raycaster();
  let options: EditOptions, values: Alignment, state: ChassisState;
  let targets: Target[] = [];
  let width = 0,
    height = 0;
  const project = (v: T.Vector3) => {
    const pt = v.clone().project(camera);
    return new T.Vector2(((1 + pt.x) * width) / 2, ((1 - pt.y) * height) / 2);
  };
  function target(part: Part, key: Key, point: T.Vector3, axis: T.Vector3) {
    return { part, key, point, axis };
  }
  function tyre(p: Part): Target {
    const { front, side, wheel } = p;
    const c =
      state.corners[front ? (side > 0 ? "fl" : "fr") : side > 0 ? "rl" : "rr"];
    const focus = options.focus;
    const camber = focus.includes("Camber");
    const gain = focus.endsWith("Gain");
    const steer = front && (focus === "ackermann" || focus === "steeringAngle");
    const key: Key = steer
      ? focus
      : camber
        ? front
          ? gain
            ? "frontCamberGain"
            : "frontCamber"
          : gain
            ? "rearCamberGain"
            : "rearCamber"
        : front
          ? gain
            ? "frontToeGain"
            : "frontToe"
          : gain
            ? "rearToeGain"
            : "rearToe";
    const turn =
      state.corners.fl.heading +
      state.corners.fl.toe +
      state.corners.fr.heading -
      state.corners.fr.toe;
    const sign = steer
      ? Math.sign(turn) || 1
      : (camber ? side : -side) * (gain && c.compression < 0 ? -1 : 1);
    return target(
      p,
      key,
      wheel.localToWorld(camber ? vec(0, 0.32, 0) : vec(0, 0, 0.32)),
      vec(sign, 0, 0).applyQuaternion(wheel.quaternion),
    );
  }
  function bottom(p: Part) {
    return target(
      p,
      p.front ? "frontShockLower" : "rearShockLower",
      p.foot.position,
      vec(p.side, 0, 0).applyQuaternion(p.eye.quaternion),
    );
  }
  function shock(p: Part) {
    return target(
      p,
      p.front ? "frontShockAngle" : "rearShockAngle",
      p.eye.position,
      vec(-p.side, 0, 0).applyQuaternion(p.eye.quaternion),
    );
  }
  function rearMount(p: Part, upper: boolean) {
    if (upper && options.focus === "rearUpperOffset")
      return target(p, "rearUpperOffset", p.upperJoint, vec(p.side, 0, 0));
    if (!upper && options.focus === "rearToePickup")
      return target(p, "rearToePickup", p.pickup, vec(0, 1, 0));
    return target(
      p,
      upper ? "rearUpperHeight" : "rearToeHeight",
      upper ? p.upperJoint : p.toeJoint,
      vec(0, 1, 0),
    );
  }
  function pin(p: Part) {
    if (p.front)
      return target(
        p,
        "frontCaster",
        p.kingpin!.localToWorld(vec(0, 0.28, 0)),
        vec(0, 0, -1),
      );
    const pivot = pins[p.side > 0 ? 0 : 1];
    return target(
      p,
      "antiSquat",
      pivot.localToWorld(vec(0, 0, 0.19)),
      vec(0, 1, 0),
    );
  }
  function direction(t: Target) {
    const axis = project(t.point.clone().addScaledVector(t.axis, 0.2)).sub(
      project(t.point),
    );
    return axis.length() < 3 ? new T.Vector2(1, 0) : axis.normalize();
  }
  function mark(t: Target, colour: string) {
    const pt = project(t.point),
      active = options.focus === t.key;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, active ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#101827";
    ctx.stroke();
    if (active) {
      const axis = direction(t);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(axis.angle());
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2.5;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 12, -4);
        ctx.lineTo(s * 17, 0);
        ctx.lineTo(s * 12, 4);
        ctx.stroke();
      }
      ctx.restore();
    }
    targets.push(t);
  }
  function paint() {
    if (!options) return;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    if (overlay.width !== canvas.width || overlay.height !== canvas.height) {
      overlay.width = canvas.width;
      overlay.height = canvas.height;
    }
    ctx.setTransform(
      overlay.width / width,
      0,
      0,
      overlay.height / height,
      0,
      0,
    );
    ctx.clearRect(0, 0, width, height);
    targets = [];
    const { guides, locked, focus } = options;
    for (const p of parts) {
      const { wheel, side, front } = p;
      const c =
        state.corners[
          front ? (side > 0 ? "fl" : "fr") : side > 0 ? "rl" : "rr"
        ];
      const hub = wheel.position;
      // Remove static and dynamic toe to isolate the actual steering linkage.
      const yaw = rad(c.heading + side * c.toe);
      const ahead = vec(Math.sin(yaw), 0, Math.cos(yaw));
      const forward = vec(0, 0, 1).applyQuaternion(wheel.quaternion);
      const centre = project(hub);
      const base =
        options.reference?.corners[
          front ? (side > 0 ? "fl" : "fr") : side > 0 ? "rl" : "rr"
        ];
      const renderedYaw = base
        ? rad(base.heading - side * base.toe * (options.exaggerate ? 3 : 0))
        : yaw;
      const toeRef = base
        ? vec(Math.sin(renderedYaw), 0, Math.cos(renderedYaw))
        : ahead;
      const camberRef = vec(0, 1, 0);
      if (base)
        camberRef.applyEuler(
          new T.Euler(0, renderedYaw, rad(-side * base.camber), "YZX"),
        );
      const guide = (heading: T.Vector3, colour?: string, arrow = false) => {
        const dotted = !colour;
        const delta = project(hub.clone().addScaledVector(heading, 0.32)).sub(
          centre,
        );
        if (delta.length() < 1) return;
        const span = arrow
          ? Math.min(78, Math.max(42, delta.length() * 3.5))
          : Math.min(55, Math.max(26, delta.length() * 2.35));
        const dir = delta.normalize();
        const edge = (pos: number, d: number, size: number) =>
          Math.abs(d) < 1e-6 ? Infinity : ((d > 0 ? size - 9 : 9) - pos) / d;
        const reach = (sign: number) =>
          Math.min(
            span,
            edge(centre.x, sign * dir.x, width),
            edge(centre.y, sign * dir.y, height),
          );
        const ahead = reach(1),
          behind = reach(-1);
        if (ahead <= 0 || behind <= 0) return;
        ctx.save();
        ctx.translate(centre.x, centre.y);
        ctx.rotate(dir.angle());
        ctx.lineCap = "round";
        ctx.setLineDash(dotted ? [0.2, 5] : []);
        ctx.strokeStyle = colour ?? "#fff";
        ctx.lineWidth = dotted ? 2.3 : arrow ? 3.5 : 2.7;
        ctx.shadowColor = "#101827";
        ctx.shadowBlur = 2;
        ctx.beginPath();
        ctx.moveTo(-behind, 0);
        ctx.lineTo(ahead, 0);
        ctx.stroke();
        if (arrow && !dotted && ahead > 12) {
          ctx.beginPath();
          ctx.moveTo(ahead - 7, -4);
          ctx.lineTo(ahead, 0);
          ctx.lineTo(ahead - 7, 4);
          ctx.stroke();
        }
        ctx.restore();
      };
      if (guides.ackermann && front) {
        const ref = rad(
          state.parallelSteer - side * c.toe * (options.exaggerate ? 4 : 1),
        );
        guide(forward, "#ffbd47", true);
        guide(vec(Math.sin(ref), 0, Math.cos(ref)), undefined, true);
      }
      if (guides.toe) {
        guide(forward, "#57eee0");
        guide(toeRef);
      }
      if (guides.camber) {
        guide(vec(0, 1, 0).applyQuaternion(wheel.quaternion), "#e6a3ff");
        guide(camberRef);
      }
    }
    if (!locked)
      for (const p of parts) {
        mark(tyre(p), "#60f0df");
        if (
          !p.front &&
          (focus.startsWith("rearUpper") ||
            focus === "rearToeHeight" ||
            focus === "rearToePickup")
        ) {
          mark(rearMount(p, true), "#e6a3ff");
          mark(rearMount(p, false), "#57eee0");
        } else if (focus === "frontCaster" || focus === "antiSquat")
          mark(pin(p), "#ffa54b");
        else {
          mark(shock(p), "#ffbd58");
          if (focus.includes("Shock")) mark(bottom(p), "#63baff");
        }
      }
  }
  function pick(e: PointerEvent) {
    if (!options || options.locked) return;
    const rect = canvas.getBoundingClientRect(),
      point = new T.Vector2(e.clientX - rect.left, e.clientY - rect.top);
    let best: Target | undefined,
      distance = e.pointerType === "touch" ? 19 : 11;
    for (const t of targets) {
      const d = project(t.point).distanceTo(point);
      if (d < distance) {
        distance = d;
        best = t;
      }
    }
    if (best) return best;
    ray.setFromCamera(
      new T.Vector2((point.x / width) * 2 - 1, 1 - (point.y / height) * 2),
      camera,
    );
    const objects = parts.flatMap((p) => [
      p.wheel,
      p.foot,
      p.eye,
      p.shockBody,
      p.shaft,
      p.coil,
      p.mount,
      p.upper,
      p.lower,
      p.tie,
      ...(p.front ? [p.kingpin!] : []),
      ...(!p.front ? [pins[p.side > 0 ? 0 : 1]] : []),
    ]);
    const hit = ray.intersectObjects(objects, true)[0]?.object;
    if (!hit) return;
    for (const p of parts) {
      if (hit === p.kingpin || (!p.front && hit === pins[p.side > 0 ? 0 : 1]))
        return pin(p);
      if (hit === p.foot || hit === p.shaft) return bottom(p);
      if ([p.eye, p.shockBody, p.coil, p.mount].some((m) => m === hit))
        return shock(p);
      if (!p.front && (hit === p.upper || hit === p.tie))
        return rearMount(p, hit === p.upper);
      if (hit === p.tie)
        return target(p, "ackermann", p.tie.position, vec(1, 0, 0));
      if (hit === p.lower && !p.front) return pin(p);
      if (hit === p.upper || hit === p.lower)
        return target(
          p,
          p.front ? "frontCamber" : "rearCamber",
          p.upper.position,
          vec(p.side, 0, 0),
        );
      for (let n: T.Object3D | null = hit; n; n = n.parent)
        if (n === p.wheel) return tyre(p);
    }
  }
  let drag:
    | {
        id: number;
        key: Key;
        start: number;
        origin: T.Vector2;
        axis: T.Vector2;
      }
    | undefined;
  const down = new Set<number>();
  const listener = { signal, capture: true };
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      down.add(e.pointerId);
      if (drag) {
        e.stopImmediatePropagation();
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (down.size > 1) return;
      const t = pick(e);
      if (!t) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      drag = {
        id: e.pointerId,
        key: t.key,
        start: values[t.key],
        origin: new T.Vector2(e.clientX, e.clientY),
        axis: direction(t),
      };
      options.edit(t.key);
      canvas.style.cursor = "grabbing";
    },
    listener,
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!drag) {
        if (!down.size) canvas.style.cursor = pick(e) ? "pointer" : "grab";
        return;
      }
      if (e.pointerId !== drag.id) return;
      e.stopImmediatePropagation();
      const delta = new T.Vector2(e.clientX, e.clientY)
        .sub(drag.origin)
        .dot(drag.axis);
      if (Math.abs(delta) < 2 && values[drag.key] === drag.start) return;
      const [lo, hi] = limits[drag.key];
      const value = clamp(drag.key, drag.start + (delta * (hi - lo)) / 240);
      options.edit(drag.key, value);
    },
    listener,
  );
  function release(e: PointerEvent) {
    down.delete(e.pointerId);
    if (drag?.id !== e.pointerId) return;
    drag = undefined;
    canvas.style.cursor = "grab";
  }
  for (const event of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    canvas.addEventListener(event, release, listener);
  return {
    paint,
    update(a: Alignment, s: ChassisState, o: EditOptions) {
      options = o;
      values = a;
      state = s;
    },
  };
}
