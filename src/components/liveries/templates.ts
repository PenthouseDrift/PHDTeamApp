import { isKitPanel, type KitPanel, type Panel } from "./art";
export const kits = {
  body: {
    title: "Body livery",
    description: "Seven panels · live 3D car",
    icon: "M3 26L6 18L16 16L24 8H41L52 17L59 20V29H53A7 7 0 1 0 39 29H23A7 7 0 1 0 9 29H3Z M21 16L26 11H32V16Z M35 11H40L46 16H35Z",
  },
  chassis: {
    title: "Chassis sticker",
    description: "Undertray · guards · battery",
    icon: "M2 14L12 13L19 6H43L52 12L62 13V25L52 26L43 32H19L12 25L2 24Z M17 15V23H47V15Z",
  },
  controller: {
    title: "Controller stickers",
    description: "Radio · grip · wheel · base",
    icon: "M8 4H46L53 10V20H34L30 32H37V36H11V32H16L20 19H8Z M35 13A6 6 0 1 0 47 13A6 6 0 1 0 35 13 M12 8H28V14H12Z",
  },
};
export type Kit = keyof typeof kits;
type Piece = [string, number, number, string];
const rounded = "M6 0H94Q100 0 100 8V92Q100 100 94 100H6Q0 100 0 92V8Q0 0 6 0Z";
export const patterns: Record<Exclude<Kit, "body">, Record<KitPanel, Piece>> = {
  chassis: {
    left: [
      "Undertray",
      340,
      90,
      "M0 25L15 20L25 0H76L88 20L100 25V75L88 80L76 100H25L15 80L0 75Z",
    ],
    right: ["Left guard", 170, 18, "M0 100L6 0H100L94 100Z"],
    hood: ["Right guard", 170, 18, "M0 0L6 100H100L94 0Z"],
    roof: ["Battery strap", 100, 24, rounded],
    rear: ["Name plate", 65, 22, rounded],
  },
  controller: {
    left: ["Radio side", 84, 38, "M0 10L8 0H83L100 23V78L80 100H12L0 78Z"],
    right: ["Grip", 32, 85, "M8 0H100L85 25L72 91L63 100H0L17 28Z"],
    hood: [
      "Wheel ring",
      48,
      48,
      "M0 50A50 50 0 1 0 100 50A50 50 0 1 0 0 50Z M15 50A35 35 0 1 0 85 50A35 35 0 1 0 15 50Z",
    ],
    roof: ["Display bezel", 82, 47, rounded + " M8 12H92V88H8Z"],
    rear: ["Base", 91, 26, "M0 42L13 0H89L100 24V100H0Z"],
  },
};
export function piece(kind: Kit | undefined, p: Panel) {
  return kind && kind !== "body" && isKitPanel(p) ? patterns[kind][p] : null;
}
