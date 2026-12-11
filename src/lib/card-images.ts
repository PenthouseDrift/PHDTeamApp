/**
 * Sending a member's cards to the browser without repeating pictures.
 *
 * Repair kits and Crew cards carry their picture inline, as a data address a few KB long, and a member holds dozens of them that
 * share a handful of pictures (one per kit kind and rarity). Sent as they are, those repeats were most of a big collection's
 * bytes, and every byte has to be encoded on the server and parsed in the browser. Here each distinct picture is sent once and the
 * cards carry a short token instead; the browser puts the pictures back (`expandDataImages`) before anything reads them, so
 * the rest of the game sees ordinary cards. Pure, so the server and the browser share it.
 */

/** Only long data addresses are worth a token. Normal picture links are left alone. */
const MIN_LENGTH = 400;
const TOKEN_PREFIX = "~img:";

type WithImage = { imageUrl?: string };

export function dedupeDataImages<T extends WithImage>(cards: readonly T[]): { cards: T[]; images: Record<string, string> } {
  const tokenByImage = new Map<string, string>();
  const images: Record<string, string> = {};
  const out = cards.map((card) => {
    const url = card.imageUrl;
    if (typeof url !== "string" || url.length < MIN_LENGTH || !url.startsWith("data:")) return card;
    let token = tokenByImage.get(url);
    if (!token) {
      token = `${TOKEN_PREFIX}${tokenByImage.size}`;
      tokenByImage.set(url, token);
      images[token] = url;
    }
    return { ...card, imageUrl: token };
  });
  return { cards: out, images };
}

export function expandDataImages<T extends WithImage>(cards: readonly T[], images: Readonly<Record<string, string>> | undefined): T[] {
  if (!images || Object.keys(images).length === 0) return cards as T[];
  return cards.map((card) => {
    const url = card.imageUrl;
    if (typeof url !== "string" || !url.startsWith(TOKEN_PREFIX)) return card;
    const full = images[url];
    return full ? { ...card, imageUrl: full } : card;
  });
}
