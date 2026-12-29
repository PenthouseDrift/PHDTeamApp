export const backgrounds = {
  kitsune: "Spirit glow",
  oni: "Storm charge",
  sakura: "Twilight haze",
  rain: "Neon reflections",
  tide: "Rolling sea",
  solar: "Sunset beams",
};
export const foregrounds = {
  kitsune: "Golden charms",
  oni: "Scarlet speed lines",
  sakura: "Cherry petals",
  rain: "Driving rain",
  tide: "Foam & gold flecks",
  solar: "Passing lights",
};
export const reveals = {
  kitsune: "Foxfire Pass",
  oni: "Oni Thunder",
  sakura: "Sakura Express",
  rain: "Rain Circuit",
  tide: "Tidal Ink",
  solar: "Solar Grid",
  manga: "Manga burst",
  split: "Split panels",
  aurora: "Aurora",
  shrine: "Shrine",
  eclipse: "Eclipse",
  blossom: "Cherry blossom",
  gold: "Gold rush",
};

export type MotionTheme = keyof typeof backgrounds;
export type CardMotion = {
  background?: MotionTheme;
  foreground?: MotionTheme;
  reveal?: keyof typeof reveals;
};

export function cleanMotion(input: unknown): CardMotion | undefined {
  if (!input || typeof input !== "object") return;
  const { background, foreground, reveal } = input as CardMotion;
  const motion: CardMotion = {};
  if (typeof background === "string" && Object.hasOwn(backgrounds, background))
    motion.background = background;
  if (typeof foreground === "string" && Object.hasOwn(foregrounds, foreground))
    motion.foreground = foreground;
  if (typeof reveal === "string" && Object.hasOwn(reveals, reveal))
    motion.reveal = reveal;
  return Object.keys(motion).length ? motion : undefined;
}

export function isStyleSample(url: string) {
  return Object.keys(backgrounds).some(
    (id) => url === "/card-styles/" + id + ".webp",
  );
}
