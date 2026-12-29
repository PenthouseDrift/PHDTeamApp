import type { MemberCard } from "@/lib/card-roll";

// The print determines the scene. The same car can appear in several sets.
const palettes = {
  kitsune:["#0ddcc1","#ffebad","#023540"],oni:["#fd2029","#ffe39c","#460422"],sakura:["#ff8fb5","#ffeae7","#684ca5"],
  rain: ["#25ecff","#f1ffff","#511063"],
  tide: ["#3abae1","#ffeabb","#012940"],
  solar: ["#ff7362","#ffe7a6","#530e73"],
  gold: ["#ffb314", "#fff4ac", "#552904"],
  manga: ["#f4b829", "#fffbd7", "#61420e"],
  split: ["#7ac541", "#e3ffac", "#173c21"],
  aurora: ["#ae72ff", "#a1fff6", "#301067"],
  shrine: ["#ff553b", "#ffedca", "#690c14"],
  eclipse: ["#ff491a", "#ffe799", "#700d06"],
  blossom: ["#ff85cf", "#fff1f7", "#681c47"],
};
export type ArtScene = keyof typeof palettes;
type Print = Partial<
  Pick<
    MemberCard,
    | "customMotion"
    | "tier"
    | "imageUrl"
    | "packStyleName"
    | "styleIds"
    | "customBorderColor"
    | "customFrameEffect"
    | "customFlameColor"
    | "raceFinish"
  >
>;

// These fixed prints have no stored style name. Match the artwork asset,
// never the car name or the random ID of the player's copy. Redraws get
// a new asset ID and fall through to the style and frame rules below.

const prints: Record<string, ArtScene> = {
  "245b764c-67dc-404e-a641-7a5cce2fe30c": "manga",
  "ac03ce8e-36b6-4ff8-b59f-7698a0cb2e51": "shrine",
  "4f7dbdb8-d8bb-4729-9c6d-d9b797e0dd9c": "shrine",
  "ae602b89-3108-4d0b-9181-c0b5ecbb7030": "shrine",
  "9532b0c2-60e9-4c84-bf45-d48c86b67b61": "shrine",
  "0088593e-c59e-4e44-9186-7fc96bbde455": "shrine",
  "1e7f7ed3-45b8-482c-85b0-19f400a6a5d9": "shrine",
  "79160b33-e798-4309-b6b6-fed4e5407aff": "shrine",
  "b337da06-0d0e-433a-95a0-10899c288881": "shrine",
  "6e298aa0-4f90-4e1a-84de-40269348b710": "shrine",
  "d6d3b086-096a-4949-9cbd-d74121492b38": "shrine",
  "06347312-c4e2-492c-8c72-2cb3fbfbaca8": "shrine",
  "bd336162-4fd1-406d-a32b-30f70dea4da1": "shrine",
  "bbe2a6e1-73b8-406a-b55e-e3bf515a6bc7": "shrine",
};

function sceneFor(card: Print): ArtScene {
  const reveal = card.customMotion?.reveal;
  if (reveal && Object.hasOwn(palettes, reveal)) return reveal;
  if (card.tier === "gold") return "gold";
  const asset = card.imageUrl
    ?.match(/\/ai-([\da-f-]{36})-/i)?.[1]
    ?.toLowerCase();
  if (asset && prints[asset]) return prints[asset];
  const style = [
    card.packStyleName,
    ...(Array.isArray(card.styleIds) ? card.styleIds : []),
  ]
    .join(" ")
    .toLowerCase();
  if (/cherry|sakura|bloss[eo]m/.test(style)) return "blossom";
  if (/green split|split panel/.test(style)) return "split";
  if (/samur|shrine|torii/.test(style)) return "shrine";
  if (/basic mythic|eclipse|lava|molten|volcan|inferno/.test(style))
    return "eclipse";
  if (/basic legend|aurora|cosmic|holo-foil|night|futuristic/.test(style))
    return "aurora";
  if (/drift track|manga|anime|graphic|line-art|cartoon|graffiti/.test(style))
    return "manga";
  const border = card.customBorderColor?.toLowerCase();
  const fire = card.customFlameColor?.toLowerCase();
  if (border === "#1ac23b") return "split";
  if (fire === "#ffade5") return "blossom";
  if (fire === "#000000" || fire === "#83cad9") return "manga";
  if (
    card.customFrameEffect === "prismatic" ||
    card.raceFinish?.frame === "foil"
  )
    return "aurora";
  if (card.customFrameEffect === "flames" || card.raceFinish?.frame === "fire")
    return "eclipse";
  return card.tier === "mythic" ? "eclipse" : "aurora";
}

export function revealArt(card: Print) {
  const scene = sceneFor(card);
  const [base, hot, shade] = palettes[scene];
  const tint = card.customFlameColor;
  const ink =
    scene === "eclipse" &&
    tint &&
    /^#[\da-f]{6}$/i.test(tint) &&
    tint !== "#000000"
      ? tint
      : base;
  return { scene, ink, hot, shade };
}
