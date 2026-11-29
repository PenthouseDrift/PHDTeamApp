import { cardKind, type MemberCard, type StoredMemberCard } from "@/lib/card-roll";
import { memberCardKey, parseStoredCard } from "@/lib/member-card-store";
import { redis } from "@/lib/redis";

/** How many Ace cards a member can showcase on their Home page and Leaderboard profile. */
export const MAX_ACE_CARDS = 3;

const CARD_ID_RE = /^[a-z0-9-]{4,80}$/i;

export const aceCardsKey = (userId: string) => `member:${userId}:ace_cards`;

function parseIds(raw: unknown): string[] {
  if (!raw) return [];
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== "string" || !CARD_ID_RE.test(item) || seen.has(item)) continue;
      seen.add(item);
      out.push(item);
      if (out.length >= MAX_ACE_CARDS) break;
    }
    return out;
  } catch {
    return [];
  }
}

function toPublicCard(stored: StoredMemberCard): MemberCard {
  const { referenceUrl, ...card } = stored;
  void referenceUrl;
  return card;
}

/** Read a member's chosen Ace card IDs (up to 3). One tiny Redis read. */
export async function getAceCardIds(userId: string): Promise<string[]> {
  if (!userId) return [];
  const raw = await redis.get(aceCardsKey(userId));
  return parseIds(raw);
}

/**
 * Save a member's chosen Ace card IDs (0 to 3). Verifies each ID belongs to the member,
 * is not archived, and is a car card so stale or invalid IDs are never stored.
 */
export async function saveAceCardIds(userId: string, cardIds: string[]): Promise<string[]> {
  const clean = parseIds(cardIds);
  if (clean.length === 0) {
    await redis.del(aceCardsKey(userId));
    return [];
  }

  const rows = await redis.mget(...clean.map(memberCardKey));
  const valid: string[] = [];
  for (let i = 0; i < clean.length; i++) {
    const card = parseStoredCard(rows[i]);
    if (!card || card.archived || card.userId !== userId || cardKind(card) !== "car") continue;
    valid.push(card.id);
  }

  if (valid.length === 0) {
    await redis.del(aceCardsKey(userId));
  } else {
    await redis.set(aceCardsKey(userId), JSON.stringify(valid));
  }
  return valid;
}

/**
 * Load a member's showcased Ace cards for other members (e.g. on the Hall of Fame).
 * Only costs 1 GET + 1 MGET (at most 3 cards), and filters out any card no longer owned.
 */
export async function getMemberAceCards(userId: string): Promise<MemberCard[]> {
  const ids = await getAceCardIds(userId);
  if (ids.length === 0) return [];
  const rows = await redis.mget(...ids.map(memberCardKey));
  const cards: MemberCard[] = [];
  for (const raw of rows) {
    const card = parseStoredCard(raw);
    if (!card || card.archived || card.userId !== userId || cardKind(card) !== "car") continue;
    cards.push(toPublicCard(card));
  }
  return cards;
}
