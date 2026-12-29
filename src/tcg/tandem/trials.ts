export const instructions = {
  apex: "Tap in the gold",
  shift: "Copy the arrows",
  clip: "Tap gates in order",
  launch: "Wait for green, then tap",
  brake: "Hold, release in gold",
  turbo: "Tap fast to fill turbo",
};
export type Trial = keyof typeof instructions;
export const levels = ["Street", "Pro", "Elite"];
export function schedule(rng: () => number) {
  const list = Object.keys(instructions) as Trial[];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return [...list, list[0]];
}
export function settings(trial: Trial, level: number, seed: number) {
  const count = trial === "turbo" ? [8, 11, 14][level] : [4, 5, 6][level];
  const sequence = Array.from({ length: count }, (_, i) =>
    trial === "shift" ? Math.floor(seed * 2 ** (i + 1)) % 2 : i + 1,
  );
  if (trial === "clip") {
    let value = Math.floor(seed * 1e7);
    for (let i = count - 1; i > 0; i--) {
      const j = value % (i + 1);
      value = Math.floor(value / (i + 1));
      [sequence[i], sequence[j]] = [sequence[j], sequence[i]];
    }
  }
  const wait = 900 + seed * 1400;
  const duration =
    { clip: 3900, shift: 3400, turbo: 2400, apex: 2050, brake: 1750, launch: 1000 }[trial] * [1, 0.87, 0.74][level];
  return { sequence, count, wait, duration, aim: 0.43 + seed * 0.33, width: [0.17, 0.13, 0.096][level] };
}
export function reaction(ms: number, level: number) {
  if (ms < 0) return 0;
  return ms <= [400, 310, 245][level] ? 4 : ms <= [820, 610, 450][level] ? 2 : 0;
}
export function completion(hits: number, total: number, fraction: number, errors: number) {
  if (hits === total && fraction <= 0.82 && errors === 0) return 4;
  return hits >= Math.ceil(total * 0.75) && errors <= 1 ? 2 : 0;
}
