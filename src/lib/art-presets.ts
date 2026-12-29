import { reveals, type MotionTheme } from "./card-motion";
import type { AnimatedBorder } from "./full-art-card";
import type { PackStyle } from "./pack-styles";

const borders: Record<MotionTheme, AnimatedBorder> = {
  rain: "electric",
  tide: "surf",
  solar: "corona",
  kitsune: "spirit",
  oni: "horns",
  sakura: "petals",
};
const anime =
  "Use fully hand-drawn 2D Japanese anime cel art, variable-weight ink lines, two-tone hard shadows and graphic reflections on the bodywork against a detailed painted background. No photorealism or 3D rendering. ";
function makePreset(
  id: MotionTheme,
  accent: string,
  shade: string,
  description: string,
  scene: string,
): PackStyle {
  return {
    id: "studio-" + id,
    name: reveals[id],
    description,
    promptMode: "full",
    prompt: `Create a portrait 3:4 full-bleed collectible illustration of the exact drift car in the reference photo. Preserve its body, paint, wheels, livery, aero and stance. Show a single car in a front three-quarter view drifting left, entire silhouette visible across the middle of the image, centered at 51% height. ${scene} Keep the bottom quarter quiet for card text. No typography, extra logos, borders, stats, watermarks or inset panels.`,
    frame: {
      effect: borders[id],
      shine: false,
      colours: {
        customBorderColor: accent,
        customStatLabelColor: accent,
        customBottomBarBgColor: shade,
        customBottomBarBorderColor: accent,
        customStatValueColor: "#ffffff",
      },
      motion: { background: id, foreground: id, reveal: id },
    },
    sampleImageUrl: "/card-styles/" + id + ".webp",
    createdAt: 0,
    updatedAt: 0,
  };
}

export const animePresets = [
  makePreset(
    "kitsune",
    "#52f7d9",
    "#042138",
    "A spirit fox lights the forest with turquoise fire and floating gold charms.",
    anime +
      "Foxfire Pass. A huge elegant luminous spirit fox in three-quarter profile above the car, ivory fur, red markings, multiple curving tails of vivid turquoise ghost fire, floating gold paper charms and Japanese cedar trees in a deep ink blue forest at night. Turquoise firelight catches the edges of the car. Strong graphic teal, vermilion, ivory and midnight palette.",
  ),
  makePreset(
    "oni",
    "#ffca55",
    "#350412",
    "A crimson oni rises above a mountain pass with gold lightning and ink strokes.",
    anime +
      "Oni Thunder. A giant fierce crimson Japanese oni mask with golden horns emerging from roiling violet-black storm clouds above a mountain switchback, branching yellow lightning and a dramatic explosion of vermilion brush strokes and black speed lines. Yellow and red rim lights cut across the car, with thick stylized tire smoke. Crimson, gold, black palette.",
  ),
  makePreset(
    "sakura",
    "#ffb7d6",
    "#311435",
    "A coastal railway at sunset with cherry blossom drifting across the road.",
    anime +
      "Sakura Express. A pastel coastal Japanese railway crossing in late spring at sunset, an elegant local commuter train streaks across the middle distance behind the car. Overhanging flowering cherry branches framing the sky with floating pink petals, warm peach clouds, lavender mountains and a sparkling blue bay. Delicate pink rim light catches the car, romantic blue, lilac, coral-pink palette.",
  ),
];
export const artPresets = [
  makePreset(
    "rain",
    "#57f1ff",
    "#08152c",
    "Neon street photography with shifting cyan reflections and rain.",
    "Midnight rain in a neon Japanese shopping street, cyan LED signs and vivid magenta light trails, water droplets, chrome reflections on mirror-wet asphalt, lit clouds of spray. Cinematic rich photoreal automotive photography.",
  ),
  makePreset(
    "tide",
    "#f2c478",
    "#092445",
    "Japanese woodblock with rolling waves and flecks of gold.",
    "woodblock print, an enormous curling indigo and turquoise ocean wave with ivory claw-shaped foam spray, tiny remote mountain, textured ivory paper, flat vermilion sun disk, sharp dark carved contours, hand printed grain and flecks of gold leaf. Exquisite sophisticated Japanese woodcut.",
  ),
  makePreset(
    "solar",
    "#ff9972",
    "#280f39",
    "Airbrushed sunset with violet beams and passing light trails.",
    "retrofuturist 1980s airbrushed synthwave poster. Massive horizontally striped peach sun over dusky violet mountains and a neon persimmon perspective grid highway, vivid orange rim light, palm tree silhouettes, luminous violet sky. Beautiful clean graphic shapes.",
  ),
  ...animePresets,
];

// Stable IDs are stored in pack configs. Built-ins are available even when
// the editable Redis library is empty.
export const presetById: ReadonlyMap<string, PackStyle> = new Map(
  artPresets.map((style) => [style.id, style]),
);

export function packStyleChoices(saved: PackStyle[]) {
  return [...artPresets, ...saved.filter((style) => !presetById.has(style.id))];
}
