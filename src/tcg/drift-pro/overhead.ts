import { blocks, tokyoBlocks } from "./city";
import type { DriftLook, DriftView } from "./scene";
import type { Track } from "./track";
import { paintHex, STOCK_BUILD } from "./cosmetics";

// Emergency renderer for WebViews without WebGL 2. Keep the same simulation and HUD.
export function overhead(
  canvas: HTMLCanvasElement,
  track: Track,
  look: DriftLook,
): DriftView {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  const g = ctx,
    build = { ...STOCK_BUILD, ...look.build },
    paint = paintHex(build, look);
  const lane = new Path2D();
  track.samples.forEach((p, i) =>
    i ? lane.lineTo(p.x, -p.z) : lane.moveTo(p.x, -p.z),
  );
  lane.closePath();
  const gates = [0, ...track.checkpoints].map(
    (s) => track.samples.find((p) => p.s >= s) ?? track.samples[0],
  );
  let active = -1,
    light = 0;
  function resize() {
    const d = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, canvas.clientWidth * d);
    canvas.height = Math.max(1, canvas.clientHeight * d);
  }
  resize();
  return {
    resize,
    dispose() {},
    flashGate(i) {
      active = i;
      light = 0.65;
    },
    frame(sim, dt, input, orbit, close) {
      const { width: w, height: h } = canvas,
        c = sim.car,
        garage = orbit !== undefined;
      const scale = garage
        ? Math.min(h, w) / 6.6
        : Math.min(w / 35, h / 49) * (close ? 1.45 : 1);
      g.fillStyle = garage ? "#232c34" : "#233933";
      g.fillRect(0, 0, w, h);
      g.save();
      g.translate(w * 0.5, h * (garage ? 0.55 : 0.61));
      g.scale(scale, scale);
      if (!garage) {
        g.save();
        if (track.freeRoam && !track.mountain) {
          g.rotate(-c.h);
          g.translate(-c.x, c.z);
          g.fillStyle = "#424b55";
          g.fillRect(-720, -720, 1440, 1440);
          for (const b of track.tokyo ? tokyoBlocks : blocks) {
            g.fillStyle = b.kind === "park" ? "#457b50" : "#91a4b1";
            g.fillRect(b.x - b.w / 2, -b.z - b.d / 2, b.w, b.d);
          }
          g.restore();
        } else {
          const p = track.samples[sim.fix.i];
          g.rotate(-Math.atan2(p.tx, p.tz));
          g.translate(-c.x, c.z);
          const stroke = (
            color: string,
            width: number,
            dash: number[] = [],
          ) => {
            g.strokeStyle = color;
            g.lineWidth = width;
            g.setLineDash(dash);
            g.stroke(lane);
          };
          const width = 2 * track.halfWidth;
          stroke("#161b23", width + 1.2);
          stroke("#fff4dd", width);
          stroke("#ec623e", width, [2, 2]);
          stroke("#444b53", width - 0.8);
          stroke("#e9d9ba88", 0.11, [2, 4]);
          light -= dt;
          gates.forEach((gate, i) => {
            g.save();
            g.translate(gate.x, -gate.z);
            g.rotate(Math.atan2(gate.tx, gate.tz));
            g.fillStyle = i === active && light > 0 ? "#ffca60" : "#86f6e5";
            g.fillRect(-width / 2, -0.16, width, 0.32);
            g.restore();
          });
          g.restore();
          g.rotate(c.h - Math.atan2(p.tx, p.tz));
        }
      } else {
        g.rotate(orbit);
        g.fillStyle = "#151b21";
        g.fillRect(-1.12, -2.43, 2.24, 4.86);
      }
      const rect = (
        color: string,
        x: number,
        y: number,
        a: number,
        b: number,
      ) => {
        g.fillStyle = color;
        g.fillRect(x, y, a, b);
      };
      rect("#11151a", -1, -1.9, 2, 3.8);
      rect(paint, -0.93, -2.24, 1.86, 4.48);
      rect("#192534", -0.82, -1.25, 1.64, 2.65);
      rect(paint, -0.68, -0.53, 1.36, 1.28);
      if (build.roof === "box" || build.roof === "touring")
        rect("#363940", -0.46, -0.81, 0.92, 1.8);
      for (const side of [-1, 1]) {
        rect("#fff5ce", side * 0.6 - 0.25, -2.24, 0.5, 0.18);
        rect(
          input.brake ? "#ff553b" : "#aa202a",
          side * 0.6 - 0.25,
          2.02,
          0.5,
          0.17,
        );
        if (build.skirts !== "none")
          rect("#171923", side * 0.96 - 0.05, -1, 0.1, 2);
      }
      if (build.wing !== "none") rect("#0b0f14", -1.08, 1.92, 2.16, 0.22);
      g.restore();
    },
  };
}
