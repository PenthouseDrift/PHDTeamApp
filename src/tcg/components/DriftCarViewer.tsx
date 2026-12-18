"use client";

/**
 * A 3D turntable of a car's Drift Run build: the car slowly turns on a lit stand, and dragging spins it. Changing the build
 * swaps the car straight away. It only draws while it is on screen, and lets go of the graphics chip when it closes.
 */

import { useEffect, useRef, useState } from "react";
import {
  ACESFilmicToneMapping,
  CanvasTexture,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildCarModel, type CarLook, type CarModel } from "@/tcg/drift/car-model";
import { prefersReducedMotion } from "./GameStage";

const SPIN = 0.35;

function radial(stops: Array<[number, string]>): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, colour] of stops) grd.addColorStop(at, colour);
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export function DriftCarViewer({ look, className = "" }: { look: CarLook; className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const api = useRef<{ setLook: (l: CarLook) => void } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // A fresh canvas each time (a canvas keeps its graphics context for life, and this one is shut down on close).
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 block h-full w-full touch-none";
    canvas.setAttribute("aria-hidden", "true");
    host.prepend(canvas);
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch (err) {
      console.error("[drift-run] could not start the car viewer:", err);
      canvas.remove();
      const t = setTimeout(() => setFailed(true), 0);
      return () => clearTimeout(t);
    }
    const phone = !!window.matchMedia?.("(pointer: coarse)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2));
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new Scene();
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    scene.environment = env;
    scene.environmentIntensity = 0.8;
    scene.add(new HemisphereLight(0xcfe0ff, 0x1a1a22, 1.1));
    const sun = new DirectionalLight(0xfff4e6, 1.6);
    sun.position.set(-30, 60, 25);
    scene.add(sun);
    const rim = new DirectionalLight(0x8fb8ff, 0.8);
    rim.position.set(40, 20, -50);
    scene.add(rim);

    // The drawn world is mirrored left to right, like the race, so decals read the same way (see scene.ts).
    const world = new Group();
    world.scale.x = -1;
    scene.add(world);
    const standTex = radial([
      [0, "rgba(255,170,60,0.32)"],
      [0.45, "rgba(255,140,40,0.12)"],
      [1, "rgba(0,0,0,0)"],
    ]);
    const shadowTex = radial([
      [0, "rgba(0,0,0,0.75)"],
      [1, "rgba(0,0,0,0)"],
    ]);
    const standGeo = new PlaneGeometry(9, 9);
    const standMat = new MeshBasicMaterial({ map: standTex, transparent: true, depthWrite: false });
    const stand = new Mesh(standGeo, standMat);
    stand.rotation.x = -Math.PI / 2;
    world.add(stand);
    const shadowGeo = new PlaneGeometry(3, 5.4);
    const shadowMat = new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
    const shadow = new Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.01;

    const camera = new PerspectiveCamera(34, 1, 0.1, 100);

    // The car, rebuilt whenever the build changes. Everything it made is tracked so the old one can be let go.
    const turntable = new Group();
    world.add(turntable);
    turntable.add(shadow);
    let car: CarModel | null = null;
    let owned: { g: BufferGeometry[]; m: Material[]; t: Texture[] } = { g: [], m: [], t: [] };
    const setLook = (l: CarLook) => {
      if (car) {
        turntable.remove(car.root);
        owned.g.forEach((x) => x.dispose());
        owned.m.forEach((x) => x.dispose());
        owned.t.forEach((x) => x.dispose());
      }
      const next = { g: [] as BufferGeometry[], m: [] as Material[], t: [] as Texture[] };
      car = buildCarModel(l, phone ? "low" : "high", {
        geo: (x) => (next.g.push(x), x),
        mat: (x) => (next.m.push(x), x),
        tex: (x) => (next.t.push(x), x),
      });
      owned = next;
      turntable.add(car.root);
      dirty = true;
    };

    let angle = 2.4;
    let dragging: { x: number; angle: number } | null = null;
    let idleUntil = 0;
    let dirty = true;
    let visible = true;
    let raf = 0;
    let last = performance.now();
    const reduced = prefersReducedMotion();

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Pull back on narrow views so the whole car fits.
      const dist = camera.aspect < 1.2 ? 9.6 : camera.aspect < 1.7 ? 8 : 7.2;
      camera.position.set(0, 2.1, dist);
      camera.lookAt(0, 0.5, 0);
      camera.updateProjectionMatrix();
      dirty = true;
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible || document.hidden) return;
      if (!dragging && now > idleUntil && !reduced) {
        angle += SPIN * dt;
        dirty = true;
      }
      if (!dirty) return;
      turntable.rotation.y = angle;
      renderer.render(scene, camera);
      dirty = false;
    };

    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      dragging = { x: e.clientX, angle };
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      angle = dragging.angle + ((e.clientX - dragging.x) / Math.max(1, host.clientWidth)) * Math.PI * 2;
      dirty = true;
    };
    const onUp = () => {
      dragging = null;
      idleUntil = performance.now() + 2500;
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      dirty = true;
    });
    io.observe(host);
    resize();
    // The car itself is added by the effect below, which runs straight after this one.
    api.current = { setLook };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      api.current = null;
      owned.g.forEach((x) => x.dispose());
      owned.m.forEach((x) => x.dispose());
      owned.t.forEach((x) => x.dispose());
      [standGeo, shadowGeo].forEach((x) => x.dispose());
      [standMat, shadowMat].forEach((x) => x.dispose());
      [standTex, shadowTex, env].forEach((x) => x.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, []);

  // Build the car, and rebuild it whenever the look (the build) changes.
  useEffect(() => {
    api.current?.setLook(look);
  }, [look]);

  return (
    <div ref={hostRef} className={`relative overflow-hidden ${className}`}>
      {failed && (
        <p role="alert" className="absolute inset-0 flex items-center justify-center p-4 text-center text-xs text-rose-200">
          Your browser couldn&apos;t start the 3D view.
        </p>
      )}
    </div>
  );
}
