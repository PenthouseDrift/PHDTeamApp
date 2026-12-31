import {
  dimensions,
  nb4FrameMm,
  frames,
  bounds,
  sections,
  sectionPath,
  groups,
  stencil,
  sheet,
} from "./noble";
import { piece, type Kit } from "./templates";
// The same shells as the Drift Pro garage (public/cards/drift-pro/v1).
export const models = {
  sx180: "Nissan 180SX",
  ae86: "Toyota AE86",
  r32: "Nissan Skyline R32",
  fc: "Mazda RX-7 FC",
  s15: "Nissan Silvia S15",
  m4: "BMW M4 Competition",
  mustang: "1967 Ford Mustang",
  e30: "BMW E30",
  roush: "2019 Ford Mustang",
};
export const panels = [
  "left",
  "right",
  "front",
  "hood",
  "roof",
  "boot",
  "rear",
] as const;
export type Panel = (typeof panels)[number];
// Sticker kits (chassis, controller, NB4) have no front bumper or boot;
// only body liveries do.
export type KitPanel = Exclude<Panel, "front" | "boot">;
export const isKitPanel = (p: Panel): p is KitPanel =>
  p !== "front" && p !== "boot";
export const kitPanels = panels.filter(isKitPanel);
export type Model = keyof typeof models;
export const finishes = ["gloss", "metallic", "matte", "pearl", "carbon"];
export function sizes(model: Model) {
  // Estimated 1:10 shell panels in mm: side length and height, hood width
  // and depth, roof width, boot width and depth. Measure before printing.
  const [side, h, hood, depth, roof, boot, deck] = {
    sx180: [455, 82, 172, 155, 120, 170, 110],
    ae86: [430, 90, 165, 112, 130, 155, 105],
    r32: [455, 85, 178, 155, 128, 175, 120],
    fc: [430, 82, 172, 125, 118, 168, 115],
    s15: [450, 85, 175, 125, 125, 175, 120],
    m4: [480, 95, 190, 145, 135, 185, 115],
    mustang: [465, 92, 180, 145, 130, 178, 125],
    e30: [435, 95, 170, 118, 142, 160, 115],
    roush: [480, 92, 188, 150, 132, 185, 120],
  }[model];
  return {
    left: [side, h],
    right: [side, h],
    front: [190, 70],
    hood: [hood, depth],
    roof: [roof, 120],
    boot: [boot, deck],
    rear: [190, 70],
  };
}
export type Layer = {
  id: string;
  kind: string;
  asset?: string;
  text: string;
  color: string;
  finish: string;
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  flipX: boolean;
  flipY: boolean;
  crop: number[];
  opacity: number;
};
export type Design = {
  kind?: Kit;
  controller?: "nb4";
  threeSections?: boolean;
  calibrated?: boolean;
  masks?: Partial<Record<Panel, string>>;
  printBase?: boolean;
  model: Model;
  paint: string;
  finish: string;
  dimensions: ReturnType<typeof sizes>;
  layers: Record<Panel, Layer[]>;
  assets: Record<string, string>;
};
export const blank = (): Design => ({
  model: "s15",
  paint: "#394c73",
  finish: "metallic",
  dimensions: sizes("s15"),
  layers: {
    left: [],
    right: [],
    front: [],
    hood: [],
    roof: [],
    boot: [],
    rear: [],
  },
  assets: {},
});
// Designs saved before the front bumper and boot panels existed lack them.
export function normalize(d: Design): Design {
  const fallback = sizes(d.model ?? "s15");
  const fixedNB4 = d.controller === "nb4" && d.threeSections;
  return {
    ...d,
    ...(fixedNB4 ? { calibrated: false } : {}),
    layers: {
      ...d.layers,
      front: d.layers.front ?? [],
      boot: d.layers.boot ?? [],
    },
    dimensions: {
      ...d.dimensions,
      // Layer positions and sizes are percentages, so artwork follows the template.
      ...(fixedNB4 ? dimensions(nb4FrameMm, true) : {}),
      front: d.dimensions.front ?? fallback.front,
      boot: d.dimensions.boot ?? fallback.boot,
    },
  };
}
export const uid = () => crypto.randomUUID();
export function layer(kind: string): Layer {
  return {
    id: uid(),
    kind,
    text: "DRIFT",
    color: "#f9bd38",
    finish: "matte",
    x: 50,
    y: 50,
    w: 32,
    h: 40,
    r: 0,
    flipX: false,
    flipY: false,
    crop: [0, 0, 0, 0],
    opacity: 100,
  };
}
export function upload(file: File) {
  return new Promise<{ url: string; ratio: number }>((resolve, reject) => {
    const img = new Image(),
      src = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const c = document.createElement("canvas"),
          ratio = img.width / img.height,
          s = Math.min(1, 3000 / Math.max(img.width, img.height));
        c.width = Math.max(1, Math.round(img.width * s));
        c.height = Math.max(1, Math.round(img.height * s));
        c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
        resolve({
          url: c.toDataURL(
            file.type === "image/jpeg" ? "image/jpeg" : "image/png",
            0.96,
          ),
          ratio,
        });
      } catch (e) {
        reject(e);
      } finally {
        URL.revokeObjectURL(src);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(src);
      reject(Error("Cannot read " + file.name));
    };
    img.src = src;
  });
}
export function fill(
  ctx: CanvasRenderingContext2D,
  color: string,
  finish: string,
  w: number,
  h: number,
  scale: number,
) {
  if (finish === "carbon") {
    const tile = document.createElement("canvas");
    tile.width = tile.height = Math.max(4, Math.round(scale * 3));
    const t = tile.getContext("2d")!,
      s = tile.width / 2;
    // Tint the weave using the same linear-light range as the 3D material.
    const tint = (light: number) =>
      "rgb(" +
      [1, 3, 5]
        .map((i) => {
          const x = parseInt(color.slice(i, i + 2), 16) / 255;
          const y =
            (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4) * light;
          return Math.round(
            255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055),
          );
        })
        .join(",") +
      ")";
    t.fillStyle = tint(0.16);
    t.fillRect(0, 0, 2 * s, 2 * s);
    t.fillStyle = tint(0.54);
    t.fillRect(0, 0, s, s);
    t.fillRect(s, s, s, s);
    const pat = ctx.createPattern(tile, "repeat")!;
    pat.setTransform(new DOMMatrix().rotate(35));
    return pat;
  }
  if (finish === "matte") return color;
  const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  g.addColorStop(0, color);
  g.addColorStop(0.35, finish === "pearl" ? "#c3eafa" : color);
  g.addColorStop(
    0.47,
    finish === "metallic"
      ? "#e3e6ef"
      : finish === "pearl"
        ? "#ffd2eb"
        : "#ffffff",
  );
  g.addColorStop(0.54, color);
  g.addColorStop(1, color);
  return g;
}
export async function renderPanel(
  d: Design,
  p: Panel,
  ppm: number,
  base = false,
) {
  const [width, height] = d.dimensions[p],
    c = document.createElement("canvas");
  c.width = Math.round(width * ppm);
  c.height = Math.round(height * ppm);
  const ctx = c.getContext("2d")!;
  if (base) {
    ctx.save();
    ctx.translate(c.width / 2, c.height / 2);
    ctx.fillStyle = fill(ctx, d.paint, d.finish, c.width, c.height, ppm);
    ctx.fillRect(-c.width / 2, -c.height / 2, c.width, c.height);
    ctx.restore();
  }
  const cache = new Map<string, HTMLImageElement>();
  for (const l of d.layers[p]) {
    const w = (c.width * l.w) / 100,
      h = (c.height * l.h) / 100;
    ctx.save();
    ctx.translate((c.width * l.x) / 100, (c.height * l.y) / 100);
    ctx.rotate((l.r * Math.PI) / 180);
    ctx.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);
    ctx.globalAlpha = l.opacity / 100;
    ctx.fillStyle = fill(ctx, l.color, l.finish, w, h, ppm);
    if (l.asset) {
      let img = cache.get(l.asset);
      if (!img) {
        img = new Image();
        img.src = d.assets[l.asset];
        await img.decode();
        cache.set(l.asset, img);
      }
      ctx.imageSmoothingQuality = "high";
      const [a, b, e, f] = l.crop.map((v) => v / 100);
      ctx.drawImage(
        img,
        img.width * a,
        img.height * b,
        img.width * (1 - a - e),
        img.height * (1 - b - f),
        -w / 2,
        -h / 2,
        w,
        h,
      );
    } else if (l.kind === "text") {
      ctx.font = "italic 900 100px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.scale(w / Math.max(1, ctx.measureText(l.text).width), h / 94);
      ctx.fillText(l.text, 0, 0);
    } else {
      ctx.beginPath();
      if (l.kind === "circle")
        ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, 2 * Math.PI);
      else if (l.kind === "stripe") {
        ctx.moveTo(-w / 2, h / 2);
        ctx.lineTo(-w * 0.28, -h / 2);
        ctx.lineTo(w / 2, -h / 2);
        ctx.lineTo(w * 0.28, h / 2);
      } else if (l.kind === "triangle") {
        ctx.moveTo(-w / 2, h / 2);
        ctx.lineTo(0, -h / 2);
        ctx.lineTo(w / 2, h / 2);
      } else ctx.rect(-w / 2, -h / 2, w, h);
      ctx.fill();
    }
    ctx.restore();
  }
  const shape = piece(d.kind, p);
  if (shape && isKitPanel(p)) {
    ctx.globalCompositeOperation = "destination-in";
    const mask = d.masks?.[p];
    if (d.controller === "nb4") {
      const [, x, y, w, h] = (d.threeSections ? frames : groups)[p];
      ctx.scale(c.width / w, c.height / h);
      ctx.translate(-x, -y);
      ctx.fillStyle = "#fff";
      ctx.fill(d.threeSections ? sectionPath(p) : stencil(p), "evenodd");
    } else if (mask) {
      const img = new Image();
      img.src = mask;
      await img.decode();
      ctx.drawImage(img, 0, 0, c.width, c.height);
    } else {
      ctx.scale(c.width / 100, c.height / 100);
      ctx.fillStyle = "#fff";
      ctx.fill(new Path2D(shape[3]), "evenodd");
    }
  }
  return c.toDataURL("image/png");
}
export function compact(d: Design) {
  const used = new Set(panels.flatMap((p) => d.layers[p].map((l) => l.asset)));
  return {
    ...d,
    assets: Object.fromEntries(
      Object.entries(d.assets).filter(([id]) => used.has(id)),
    ),
  };
}

export async function nobleSheet(d: Design, base: boolean, proof = false) {
  if (d.controller === "nb4" && d.threeSections) d = normalize(d);
  const group = d.threeSections ? frames : groups;
  const [x, y, w, h] = d.threeSections ? bounds : sheet,
    factor = d.dimensions.hood[0] / group.hood[3];
  const width = w * factor,
    height = h * factor,
    ppm = Math.min(300 / 25.4, 6000 / width);
  const c = document.createElement("canvas");
  c.width = Math.round(width * ppm);
  c.height = Math.round(height * ppm);
  const ctx = c.getContext("2d")!;
  for (const key of d.threeSections ? sections : kitPanels) {
    const [, px, py, pw, ph] = group[key];
    if (proof) {
      ctx.save();
      ctx.scale(c.width / w, c.height / h);
      ctx.translate(-x, -y);
      ctx.lineWidth = 0.2 / factor;
      ctx.stroke(d.threeSections ? sectionPath(key) : stencil(key));
      ctx.restore();
      continue;
    }
    const img = new Image();
    img.src = await renderPanel(d, key, ppm, base);
    await img.decode();
    ctx.drawImage(
      img,
      ((px - x) * c.width) / w,
      ((py - y) * c.height) / h,
      (pw * c.width) / w,
      (ph * c.height) / h,
    );
  }
  return {
    label:
      d.threeSections && !d.calibrated
        ? proof
          ? "NB4 test provisional"
          : "NB4 (provisional)"
        : proof
          ? "NB4 paper test"
          : "Flysky Noble NB4",
    width,
    height,
    url: c.toDataURL("image/png"),
  };
}
