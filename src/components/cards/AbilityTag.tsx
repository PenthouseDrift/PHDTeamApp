import type { MemberCard } from "@/lib/card-roll";
import { abilitySuit, abilityTier, carAbility } from "@/tcg/car-abilities";

const badges = {
  Hit: { ink: "#ff91a4", path: "M23 1L22 7 12 17 15 20 13 22 9 18 5 22 5 23 2 23 1 22 1 19 2 19 6 15 2 11 4 9 7 12 17 2Z" },
  Guard: { ink: "#76ecff", path: "M12 1 22 5v7q-1 7-10 11Q3 19 2 12V5zm0 4-6 2v5q1 4 6 7 5-3 6-7V7z" },
  Boost: { ink: "#ffd064", path: "M15 0 2 14h8L8 24 22 9h-9z" },
};

type TagCard = Partial<Pick<MemberCard, "id" | "name" | "cardType" | "userId" | "crewCardId" | "installedAbility">>;

export function AbilityTag({ card }: { card: TagCard }) {
  // Set templates have no rolled ability until a member receives an individual copy.
  if (!card.userId && !card.installedAbility) return null;
  const ability = carAbility(card);
  if (!ability) return null;
  const suit = abilitySuit(ability.id);
  const level = abilityTier(card);
  const { ink, path } = badges[suit];
  const label = `${ability.name} · ${suit} · Tier ${level}`;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      style={{
        position: "absolute",
        top: 0,
        right: "calc(100% + 1.6cqw)",
        width: "8.2cqw",
        height: "8.2cqw",
        color: ink,
        filter: "drop-shadow(0 0.35cqw 0.5cqw #000c)",
      }}
    >
      <svg aria-hidden="true" viewBox="-1 -1 26 26" style={{ display: "block", width: "100%", height: "100%" }}>
        <path d={path} fill="currentColor" fillRule="evenodd" stroke="#080d17" strokeWidth="2" paintOrder="stroke" />
      </svg>
    </span>
  );
}
