import { carMotion, type CarState } from "./physics";
type Voice = {
  idle: string;
  drive: string;
  redline: number;
  pitch: number;
  brightness: number;
};
export const motors: Record<string, Voice> = {
  ae86: {
    idle: "four-idle",
    drive: "four",
    redline: 8100,
    pitch: 1,
    brightness: 1.1,
  },
  sx180: {
    idle: "four-idle",
    drive: "four",
    redline: 7200,
    pitch: 0.91,
    brightness: 0.78,
  },
  s15: {
    idle: "four-idle",
    drive: "four",
    redline: 7600,
    pitch: 0.96,
    brightness: 0.91,
  },
  fc: {
    idle: "four-idle",
    drive: "four",
    redline: 8500,
    pitch: 1.14,
    brightness: 1.23,
  },
  e30: {
    idle: "four-idle",
    drive: "bmw",
    redline: 7400,
    pitch: 0.92,
    brightness: 0.96,
  },
  m4: {
    idle: "six-idle",
    drive: "bmw",
    redline: 7300,
    pitch: 1,
    brightness: 0.84,
  },
  r32: {
    idle: "six-idle",
    drive: "six",
    redline: 8100,
    pitch: 1.03,
    brightness: 1.05,
  },
  mustang: {
    idle: "eight-idle",
    drive: "eight",
    redline: 5700,
    pitch: 0.89,
    brightness: 0.72,
  },
  roush: {
    idle: "eight-idle",
    drive: "eight",
    redline: 7500,
    pitch: 1.06,
    brightness: 1,
  },
};
const clamp = (n: number) => Math.min(1, Math.max(0, n));
export class Motor {
  private ctx?: AudioContext;
  private update?: (car: CarState, dt: number, rolling: boolean) => void;
  private gain?: GainNode;
  private request?: AbortController;
  start(body: string, exhaust: string, onError?: () => void) {
    this.close();
    if (!window.AudioContext) return false;
    try {
      const ctx = (this.ctx = new AudioContext());
      const request = (this.request = new AbortController());
      const voice = motors[body] ?? motors.ae86;
      const out = (this.gain = ctx.createGain());
      out.gain.value = 0;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 6;
      out.connect(limiter).connect(ctx.destination);
      const layer = async (name: string) => {
        const res = await fetch("/cards/drift-pro/v1/audio/" + name + ".wav", {
          signal: request.signal,
        });
        if (!res.ok) throw Error("Missing vehicle sound " + name);
        const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
        request.signal.throwIfAborted();
        const source = ctx.createBufferSource(),
          filter = ctx.createBiquadFilter(),
          volume = ctx.createGain();
        source.buffer = buffer;
        source.loop = true;
        filter.type = "lowpass";
        filter.Q.value = 0.4;
        volume.gain.value = 0;
        source.connect(filter).connect(volume).connect(out);
        source.start();
        return (rate: number, gain: number, cutoff: number) => {
          source.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.045);
          volume.gain.setTargetAtTime(gain, ctx.currentTime, 0.055);
          filter.frequency.setTargetAtTime(cutoff, ctx.currentTime, 0.06);
        };
      };
      const open = exhaust !== "single";
      void Promise.all([
        layer(voice.idle),
        layer(voice.drive),
        layer("scrub"),
        layer("slide"),
        ctx.resume(),
      ])
        .then(([idle, engine, scrub, slide]) => {
          if (ctx !== this.ctx) return;
          this.update = (car, _dt, rolling) => {
            const motion = carMotion(car),
              load = car.throttle;
            const shift = car.shiftTime;
            const slip = clamp(
              (Math.abs(motion.lateral - car.w * 1.4) - 0.65) / 6,
            );
            const spin = car.wheelspin;
            const redline = car.redline || voice.redline;
            const base = 850 / redline;
            const rev = clamp(car.rpm / redline);
            const mix = clamp((rev - 0.16) / 0.31);
            const cut =
              (open ? 1.25 : 1) *
              voice.brightness *
              (1200 + rev * 2400 + load * 5100);
            const level = (open ? 0.89 : 0.76) * (1 - shift * 3.5);
            idle(
              voice.pitch * (0.95 + 2.3 * Math.max(0, rev - base)),
              level * (1 - mix) * (0.48 + 0.3 * load),
              cut * 0.68,
            );
            engine(
              voice.pitch * (0.32 + rev * 0.86),
              level * mix * (0.32 + 0.53 * load + 0.15 * rev),
              cut,
            );
            // Lateral scrub comes in before full squeal. Wheel lock decays with road speed.
            const skid =
              clamp(motion.speed / 10) *
              Math.max(slip, car.handPressure, spin * 0.64);
            scrub(0.84 + skid * 0.17, 0.29 * skid, 3500 + skid * 1700);
            slide(
              0.81 + Math.min(0.23, motion.speed * 0.007) + slip * 0.08,
              0.3 * skid ** 2,
              5900,
            );
            out.gain.setTargetAtTime(
              rolling ? 0.88 : 0.63,
              ctx.currentTime,
              0.025,
            );
          };
        })
        .catch((err) => {
          if (this.ctx === ctx) {
            console.warn("Vehicle audio unavailable", err);
            this.close();
            onError?.();
          }
        });
      return true;
    } catch {
      this.close();
      return false;
    }
  }
  frame(c: CarState, dt: number, driving: boolean) {
    this.update?.(c, dt, driving);
  }
  silence() {
    if (this.ctx && this.gain)
      this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.018);
  }
  close() {
    this.request?.abort();
    this.update = undefined;
    this.gain = undefined;
    void this.ctx?.close().catch(() => {});
    this.ctx = undefined;
  }
}
