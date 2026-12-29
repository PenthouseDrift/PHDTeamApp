import { ChallengeRun } from "./challenges";
import { Motor } from "./motor";
import { district } from "./city";
import { overhead } from "./overhead";
import { STEP, carMotion, newCar, type CarInput } from "./physics";
import { DriftSim, COMBO_GAP } from "./sim";
import { createDriftView, type DriftLook } from "./scene";
import type { Track } from "./track";
import type { CarSetup } from "./upgrades";
import { reward } from "./garage";
import type { Resources } from "./vehicle";
export type Mode = "garage" | "ready" | "drive" | "pause" | "result";
export type Input = {
  keys: Set<string>;
  touch: Map<number, { name: string; value: number }>;
  close: boolean;
  angle: number;
  motor: Motor;
  reset: boolean;
  destination?: number;
  finish: boolean;
};
export function controls(): Input {
  return {
    keys: new Set(),
    touch: new Map(),
    angle: 0.87,
    close: false,
    motor: new Motor(),
    reset: false,
    finish: false,
  };
}
export function clear(input: Input) {
  input.keys.clear();
  input.touch.clear();
}
export function createEngine(
  assets: Resources | undefined,
  host: HTMLElement,
  track: Track,
  look: DriftLook,
  setup: CarSetup,
  input: Input,
  mode: () => Mode,
  finish: (r: ReturnType<typeof reward>) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "width:100%;height:100%;display:block";
  host.replaceChildren(canvas);
  const view = assets
    ? createDriftView(canvas, track, look, assets)
    : overhead(canvas, track, look);
  const sim = new DriftSim(track, setup);
  const challenges = track.freeRoam ? new ChallengeRun(track) : undefined;
  const resize = new ResizeObserver(() => view.resize());
  resize.observe(host);
  const ui = (name: string) =>
    host.parentElement!.querySelector<HTMLElement>('[data-hud="' + name + '"]');
  const objective = ui("objective"),
    rpm = ui("rpm"),
    gear = ui("gear"),
    revbar = ui("revbar"),
    bank = ui("bank"),
    goal = ui("goal");
  const speed = ui("speed"),
    clock = ui("clock"),
    score = ui("score"),
    combo = ui("combo"),
    feed = ui("feed"),
    area = ui("area"),
    map = ui("map"),
    dot = ui("dot");
  let last = performance.now(),
    acc = 0,
    frame = 0,
    until = 0,
    previous = "",
    lastHud = 0;
  function loop(now: number) {
    const state = mode();
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    frame = requestAnimationFrame(loop);
    if ((state === "pause" || state === "result") && previous === state) return;
    const key = (a: string, b: string) =>
      Number(input.keys.has(a) || input.keys.has(b));
    const touch = (name: string) =>
      Array.from(input.touch.values()).find((t) => t.name === name)?.value ?? 0;
    const command: CarInput = {
      steer:
        touch("steer") || key("KeyD", "ArrowRight") - key("KeyA", "ArrowLeft"),
      throttle: touch("gas") || key("KeyW", "ArrowUp"),
      brake: touch("brake") || key("KeyS", "ArrowDown"),
      handbrake: !!(touch("hand") || input.keys.has("Space")),
    };
    if (state === "drive") {
      if (input.reset) {
        challenges?.resetChain();
        if (track.freeRoam) {
          sim.travel(input.destination);
          input.destination = undefined;
        } else {
          const p = track.samples[sim.fix.i];
          sim.car = newCar(p.x, p.z, Math.atan2(p.tx, p.tz), setup);
          sim.chain = 0;
          sim.combo = 1;
        }
        input.reset = false;
      }
      const before = challenges?.bonus ?? 0;
      acc += dt;
      while (acc >= STEP && !sim.over) {
        sim.step(command);
        challenges?.update(sim);
        acc -= STEP;
      }
      for (const event of sim.drain()) {
        if (event.kind === "checkpoint")
          view.flashGate(event.n % (track.checkpoints.length + 1));
        const msg =
          event.kind === "wall"
            ? "Wall contact"
            : event.kind === "spin"
              ? "Spin"
              : event.kind === "bank"
                ? "Banked +" + event.points
                : event.kind === "checkpoint"
                  ? "Gate +" + event.added + "s"
                  : event.kind === "clip" || event.kind === "zone"
                    ? event.grade + "  +" + event.points
                    : "";
        if (msg && feed) {
          feed.innerText = msg;
          until = now + 1300;
        }
      }
      if (challenges && feed && challenges.bonus > before) {
        feed.textContent = "Challenge cleared  +" + (challenges.bonus - before);
        until = now + 2100;
      }
      if (sim.over || input.finish) {
        input.finish = false;
        sim.bank();
        finish(reward(sim, challenges));
        return;
      }
    }
    if (
      state === "garage" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      input.angle += dt * 0.075;
    if (state === "ready" || state === "drive")
      input.motor.frame(sim.car, dt, state === "drive");
    else input.motor.silence();
    view.frame(
      sim,
      dt,
      command,
      state === "garage" ? input.angle : undefined,
      input.close,
    );
    previous = state;
    if (now - lastHud > 50) {
      lastHud = now;
      const car = sim.car;
      if (gear) gear.textContent = car.gear < 0 ? "R" : String(car.gear);
      if (rpm) rpm.textContent = String(Math.round(car.rpm / 50) * 50);
      if (revbar) {
        revbar.style.transform =
          "scaleX(" + Math.min(1, car.rpm / car.redline) + ")";
        revbar.style.background =
          car.rpm > car.redline * 0.9 ? "#ff5936" : "#7fffd9";
      }
      if (challenges && objective && goal) {
        goal.textContent =
          challenges.completed === challenges.total
            ? "CLEARED"
            : "CHALLENGE " +
              (challenges.completed + 1) +
              " / " +
              challenges.total;
        objective.textContent = challenges.hud;
      }
      if (bank)
        bank.style.transform =
          "scaleX(" +
          (sim.chain > 0 ? Math.min(1, sim.bankIn / COMBO_GAP) : 0) +
          ")";
      if (speed)
        speed.innerText = String(Math.round(carMotion(sim.car).speed * 3.6));
      if (track.freeRoam) {
        const { x, z, h } = sim.car;
        if (area)
          area.innerText = track.mountain
            ? "Cedar Pass"
            : district(x, z, track.tokyo).name;
        if (clock)
          clock.innerText =
            Math.floor(sim.time / 60) +
            ":" +
            String(Math.floor(sim.time % 60)).padStart(2, "0");
        if (!track.mountain) {
          map?.setAttribute("viewBox", [x - 170, -z - 170, 340, 340].join(" "));
          dot?.setAttribute(
            "transform",
            "translate(" +
              x +
              " " +
              -z +
              ") rotate(" +
              (h * 180) / Math.PI +
              ")",
          );
        }
      } else if (clock) clock.innerText = sim.clock.toFixed(1) + "s";
      if (score)
        score.innerText = String(
          Math.floor(sim.totals.score) + (challenges?.bonus ?? 0),
        );
      if (combo)
        combo.innerText =
          (sim.drifting ? "DRIFT   " : "") +
          Math.min(180, Math.round(sim.angle)) +
          "°   /   ×" +
          sim.combo.toFixed(1) +
          "   +" +
          Math.floor(sim.chain);
      if (feed && now > until) feed.innerText = "";
      dot?.setAttribute("cx", String(sim.car.x));
      dot?.setAttribute("cy", String(-sim.car.z));
    }
  }
  frame = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    view.dispose();
    canvas.remove();
  };
}
