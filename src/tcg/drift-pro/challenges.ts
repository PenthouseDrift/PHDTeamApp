import { carMotion, STEP } from "./physics";
import type { DriftSim } from "./sim";
import type { Track } from "./track";

const awards = [150, 300, 500];
const ticks = (seconds: number) => Math.round(seconds / STEP);

/** Optional, sequential challenges. Only the engine applies the bonus when the player finishes. */
export class ChallengeRun {
  private readonly track: Track;
  private readonly hairpins: { start: number; end: number }[] = [];
  private readonly visits = new Set<number>();
  private stage = 0;
  private earned = 0;
  private held = 0;
  private penalties = 0;
  private site = -1;
  private firstSide = 0;
  private side = 0;
  private gap = 0;
  private bendStart = 0;
  private metres = 0;

  constructor(track: Track) {
    this.track = track;
    if (track.mountain) {
      let s = 0;
      for (const segment of track.segments) {
        const start = s;
        if (segment.kind === "straight") s += segment.length;
        else {
          s += (segment.radius * segment.angle * Math.PI) / 180;
          if (segment.angle >= 170) this.hairpins.push({ start, end: s });
        }
      }
    }
  }
  get completed() {
    return this.stage;
  }
  get bonus() {
    return this.earned;
  }
  get total() {
    return awards.length;
  }
  get hud() {
    if (!this.track.freeRoam) return "";
    if (this.stage === this.total) return "3/3 complete · +" + this.bonus;
    const time = (Math.floor(this.held * STEP * 10) / 10).toFixed(1);
    if (this.stage === 0) return "Hold drift · " + time + "/1s";
    if (this.stage === 1) {
      if (this.track.mountain)
        return "Drift hairpins · " + this.visits.size + "/2";
      if (this.track.tokyo)
        return "Drift junctions · " + this.visits.size + "/2";
      return this.firstSide
        ? "Switch drift side · 1/2"
        : "Link L + R drifts · 0/2";
    }
    if (this.track.mountain)
      return "Drift one bend · " + Math.floor(this.metres) + "/20m";
    if (this.track.tokyo) return "Drift ≥60 km/h · " + time + "/1s";
    return "Hold ≥25° · " + time + "/1.5s";
  }

  // Teleport and crashes break continuous feats. Already visited locations stay credited.
  resetChain() {
    this.held = 0;
    this.site = -1;
    this.firstSide = 0;
    this.side = 0;
    this.gap = 0;
    this.metres = 0;
  }
  private complete() {
    this.earned += awards[this.stage++];
    this.resetChain();
    this.visits.clear();
  }

  private link(direction: number) {
    if (direction !== this.side) {
      this.side = direction;
      this.held = 0;
    }
    if (!direction) {
      if (++this.gap > ticks(1.2)) this.resetChain();
      return;
    }
    this.gap = 0;
    if (++this.held < ticks(0.45)) return;
    if (this.firstSide && direction !== this.firstSide) this.complete();
    else this.firstSide = direction;
  }
  private visit(site: number) {
    if (this.site !== site) {
      this.site = site;
      this.held = 0;
    }
    if (site < 0 || this.visits.has(site)) return;
    if (++this.held >= ticks(0.4)) {
      this.visits.add(site);
      if (this.visits.size === 2) this.complete();
    }
  }

  update(sim: DriftSim) {
    if (!this.track.freeRoam || sim.over || this.completed === this.total)
      return;
    if (sim.totals.penalties !== this.penalties) {
      this.penalties = sim.totals.penalties;
      this.resetChain();
      return;
    }
    // Restrict credit to controlled slides rather than the tail end of a spin.
    const sliding = sim.drifting && sim.angle <= 70;
    if (this.stage === 0) {
      this.held = sliding ? this.held + 1 : 0;
      if (this.held >= ticks(1)) this.complete();
      return;
    }
    if (this.stage === 1) {
      if (this.track.mountain) {
        const s = sim.fix.s;
        this.visit(
          sliding
            ? this.hairpins.findIndex((b) => s >= b.start && s < b.end)
            : -1,
        );
      } else if (this.track.tokyo) {
        const { x, z } = sim.car;
        // Tokyo boulevards intersect at 140 m intervals. Include the zebra crossings.
        const i = Math.round(x / 140),
          j = Math.round(z / 140);
        const inside =
          Math.abs(x - i * 140) <= 15 && Math.abs(z - j * 140) <= 15;
        this.visit(sliding && inside ? (i + 5) * 11 + j + 5 : -1);
      } else this.link(sliding ? Math.sign(carMotion(sim.car).lateral) : 0);
      return;
    }
    if (this.track.mountain) {
      const { s, i } = sim.fix;
      if (!sliding || this.track.samples[i].k === 0) {
        this.resetChain();
        return;
      }
      if (this.held++ === 0) this.bendStart = s;
      // Net distance prevents counting oscillations within a corner.
      this.metres = Math.abs(s - this.bendStart);
      if (this.metres >= 20) this.complete();
      return;
    }
    const qualifies = this.track.tokyo
      ? carMotion(sim.car).speed * 3.6 >= 60
      : sim.angle >= 25;
    this.held = sliding && qualifies ? this.held + 1 : 0;
    if (this.held >= ticks(this.track.tokyo ? 1 : 1.5)) this.complete();
  }
}
