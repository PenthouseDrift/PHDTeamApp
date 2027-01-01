// Existing group names are persisted in Redis and shared in links. A listing
// stores one group or one specific product type, never a second category field.
export const departments = [
  { name: "Cars & chassis", types: ["Ready-to-run cars", "Chassis kits", "Rollers & builds", "Conversion kits"] },
  {
    name: "Body shells",
    types: [
      "Clear shells",
      "Painted shells",
      "Body mounts",
      "Scale details & body kits",
      "Decals & liveries",
      "Paint & body tools",
    ],
  },
  {
    name: "Wheels & tyres",
    types: ["Wheels & rims", "Drift tyres", "Tyre foam & inserts", "Wheel hubs & hardware"],
  },
  {
    name: "Electronics & Lighting",
    types: [
      "Motors",
      "ESCs",
      "Servos",
      "Gyros",
      "Radios & receivers",
      "Lights & LEDs",
      "Fans & cooling",
      "Cables & connectors",
      "Programming tools",
    ],
  },
  { name: "Batteries & charging", types: ["Batteries", "Chargers & dischargers", "Battery straps & bags"] },
  {
    name: "Chassis Parts",
    types: [
      "Shocks & springs",
      "Suspension & steering",
      "Drivetrain & diffs",
      "Gears & pinions",
      "Bearings",
      "Screws & fasteners",
      "Chassis upgrades",
    ],
  },
  {
    name: "Tools & maintenance",
    types: ["Hand tools", "Setup tools", "Oils & grease", "Glues & tapes", "Pit mats & stands"],
  },
  {
    name: "Accessories",
    types: ["Bags & storage", "Track accessories", "Clothing & merchandise", "Bundles & spares"],
  },
] as const;

type Department = (typeof departments)[number];
type ProductType = Department["types"][number];
export type MarketplaceCategory = Department["name"] | ProductType;
export const MARKETPLACE_CATEGORIES: readonly MarketplaceCategory[] = departments.flatMap(({ name, types }) => [
  name,
  ...types,
]);

const parents = new Map<string, Department>();
for (const dept of departments) {
  parents.set(dept.name, dept);
  for (const type of dept.types) parents.set(type, dept);
}
export function departmentFor(value: string) {
  return parents.get(value);
}

// Match specific accessories before their host components. These hints only
// affect discovery. Never overwrite a seller's explicit product type.
const hints: [RegExp, ProductType][] = [
  [/\b(?:t[iy]re foam|foam inserts?|t[iy]re inserts?)\b/i, "Tyre foam & inserts"],
  [/\b(?:wheel (?:hubs?|nuts?|hex(?:es)?)|hex hubs?)\b/i, "Wheel hubs & hardware"],
  [/\b(?:body mounts?|body posts?|body magnets?)\b/i, "Body mounts"],
  [
    /\b(?:servo horns?|bell ?cranks?|tie rods?|steering arms?|knuckles?|camber links?)\b/i,
    "Suspension & steering",
  ],
  [/\b(?:program(?:ming)? (?:cards?|boxes|box|chips?|tools?))\b/i, "Programming tools"],
  [/\b(?:tapes?|glue|adhesive)\b/i, "Glues & tapes"],
  [/\b(?:shock oil|diff oil|grease|lubricant)\b/i, "Oils & grease"],
  [/\b(?:battery (?:straps?|bags?)|lipo bags?)\b/i, "Battery straps & bags"],
  [/\b(?:wires?|cables?|connectors?|jr extension|bullet plugs?)\b/i, "Cables & connectors"],
  [/\b(?:fans?|heat ?sinks?)\b/i, "Fans & cooling"],
  [/\b(?:pit mats?|car stands?)\b/i, "Pit mats & stands"],
  [/\b(?:body ?shell|body)\b.*\bclear\b|\bclear\b.*\b(?:body|shell)\b/i, "Clear shells"],
  [/\b(?:body ?shell|body|shell)\b.*\bpainted\b|\bpainted\b.*\b(?:body|shell)\b/i, "Painted shells"],
  [/\b(?:stickers?|decals?|livery set)\b/i, "Decals & liveries"],
  [/\b(?:wings?|mirrors?|brake calipers?|body kits?|bumpers?|spoilers?)\b/i, "Scale details & body kits"],
  [/\b(?:rtr|ready[ -]to[ -]run)\b/i, "Ready-to-run cars"],
  [/\bconversion kit\b/i, "Conversion kits"],
  [/\bchassis kit\b/i, "Chassis kits"],
  [/\b(?:wheels?|rims?)\b/i, "Wheels & rims"],
  [/\bt[iy]res?\b/i, "Drift tyres"],
  [/\b(?:pinions?|spurs?|gears?)\b/i, "Gears & pinions"],
  [/\b(?:drive cups?|drive ?shafts?|diffs?|differentials?|c-lsd|cvds?)\b/i, "Drivetrain & diffs"],
  [/\b(?:shocks?|springs?|dampers?)\b/i, "Shocks & springs"],
  [/\bbearings?\b/i, "Bearings"],
  [/\b(?:screws?|nuts?|bolts?|washers?)\b/i, "Screws & fasteners"],
  [/\b(?:dis)?chargers?\b/i, "Chargers & dischargers"],
  [/\b(?:lipos?|batter(?:ies|y))\b/i, "Batteries"],
  [/\b(?:escs?|speed controllers?)\b/i, "ESCs"],
  [/\b(?:motors?|fledge)\b/i, "Motors"],
  [/\bservos?\b/i, "Servos"],
  [/\b(?:gyros?|revox)\b/i, "Gyros"],
  [/\b(?:receivers?|transmitters?|remotes?)\b/i, "Radios & receivers"],
  [/\b(?:leds?|light kits?|light buckets?)\b/i, "Lights & LEDs"],
];

export function productTypeFor(category: MarketplaceCategory | "", title: string) {
  const group = departmentFor(category);
  if (group && category !== group.name) return category;
  return hints.find(([pattern]) => pattern.test(title))?.[1] ?? "";
}

// Follow the same type and department used by the browse filters. Older
// listings can have a broad category, or no saved category at all.
export function listingCategoryPath(category: MarketplaceCategory | "", title: string): string[] {
  const type = productTypeFor(category, title);
  const department = departmentFor(type || category);
  if (!department) return [];
  return type ? [department.name, type] : [department.name];
}

export function categoryTerms(category: MarketplaceCategory | "", title: string): string[] {
  const type = productTypeFor(category, title);
  return [...new Set([category, type, departmentFor(type)?.name].filter((s): s is MarketplaceCategory => !!s))];
}

const aliases: Partial<Record<ProductType, string>> = {
  "Ready-to-run cars": "rtr ready to run",
  "Radios & receivers": "transmitters remotes radios",
  "Drift tyres": "tires",
  "Tyre foam & inserts": "tire foam",
  "Cables & connectors": "wires wiring plugs",
  "Batteries": "lipo battery",
  "ESCs": "speed controllers",
  "Chassis upgrades": "hop ups hop-ups",
  "Decals & liveries": "stickers livery",
  "Drivetrain & diffs": "differentials drive shafts",
};

export function matchesType(name:string, type:ProductType, filter:string) {
  return [name,type,aliases[type] ?? ""].some(text=>text.toLowerCase().includes(filter));
}
