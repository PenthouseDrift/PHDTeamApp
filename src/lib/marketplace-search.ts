import { categoryTerms } from "./marketplace-categories";
import type { MarketplaceListing } from "@/types";

export function searchEntry(listing: MarketplaceListing) {
  const { listingId, title, category, status, price, hasVariations } = listing;
  const categories = categoryTerms(category, title);
  return {
    categories,
    item: { listingId, title, category, status, price, hasVariations, image: listing.images[0] },
    text: [title, ...categories, listing.description, listing.location, ...listing.variants.map((v) => v.name)]
      .join(" ").toLowerCase(),
  };
}

export type SearchEntry = ReturnType<typeof searchEntry>;

export function listingMatcher(query: string) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return ({ text }: SearchEntry) => words.every((word) => text.includes(word));
}

export function previewMatches(entries: SearchEntry[], term: string) {
  const matches = listingMatcher(term);
  const items: SearchEntry["item"][] = [];
  let total = 0;
  for (const entry of entries) {
    if (!matches(entry)) continue;
    if (items.length < 4) items.push(entry.item);
    total++;
  }
  return { items, total };
}
