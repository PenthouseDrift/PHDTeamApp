/** The card schema stores a free-form title. Prefer explicit makes to inferred model names. */
const makes = [
  "Nissan",
  "Toyota",
  "Mazda",
  "Honda",
  "Subaru",
  "Mitsubishi",
  "Lexus",
  "BMW",
  "Ford",
  "Chevrolet",
  "Porsche",
  "Audi",
  "Volkswagen",
  "Hyundai",
  "Kia",
  "Infiniti",
  "Acura",
  "Dodge",
  "Volvo",
  "Suzuki",
  "Daihatsu",
  "Jaguar",
  "Peugeot",
  "Renault",
  "Ferrari",
  "Lamborghini",
  "McLaren",
  "Lotus",
  "Bentley",
  "Mercedes-Benz",
  "Alfa Romeo",
  "Aston Martin",
  "Fiat",
  "Datsun",
  "Holden",
  "Vauxhall",
  "Opel",
];
const aliases: [string, RegExp][] = [
  ["Nissan", /\b(?:silvia|skyline|(?:180|200|240)\s?sx|s1[345]|r3[2345]|[3][57]0z|fairlady|laurel|cefiro)\b/i],
  [
    "Toyota",
    /\b(?:chaser|supra|ae[- ]?86|trueno|levin|corolla|altezza|gt[- ]?86|gr[- ]?86|jzx\d{2,3}|soarer|mark ii)\b/i,
  ],
  ["Mazda", /\b(?:rx[- ]?[78]|mx[- ]?5|miata|eunos|fd3s)\b/i],
  ["BMW", /\b(?:e30|e36|e46|m[2345])\b/i],
  ["Honda", /\b(?:s2000|civic|integra|nsx)\b/i],
  ["Lexus", /\b(?:is[- ]?[23]00|sc[- ]?[34]00)\b/i],
  ["Mitsubishi", /\b(?:lancer|eclipse)\b/i],
  ["Subaru", /\b(?:brz|impreza|wrx)\b/i],
  ["Ford", /\b(?:mustang|sierra cosworth)\b/i],
  ["Chevrolet", /\b(?:chevy|corvette|camaro)\b/i],
  ["Mercedes-Benz", /\bmercedes\b/i],
  ["Volkswagen", /\bvw\b/i],
];
const namedMake = new RegExp("\\b(" + makes.join("|") + ")\\b", "i");
export function manufacturer(card: { name: string }): string | null {
  const name = card.name.trim().replace(/\s+/g, " ");
  const match = namedMake.exec(name)?.[1]?.toLowerCase();
  if (match) return makes.find((make) => make.toLowerCase() === match) ?? null;
  return aliases.find(([, pattern]) => pattern.test(name))?.[0] ?? null;
}
