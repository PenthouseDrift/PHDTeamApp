import type { MarketplaceListing } from "@/types";

// Build the card payload after the shared listing cache, per viewer. Contact
// details, sale history and consignment costs never need to reach this grid.
export function listingCardData(l: MarketplaceListing, viewerId: string, isAdmin: boolean) {
  return {
    listingId: l.listingId,
    userId: l.userId,
    title: l.title,
    price: l.price,
    cover: l.images[0],
    photoCount: l.images.length,
    location: l.location,
    atTrack: l.atTrack,
    status: l.status,
    quantity: l.quantity,
    soldCount: l.soldCount,
    reservedCount: l.reservedCount,
    soldByPhd: l.soldByPhd,
    soldByAsboRc: l.soldByAsboRc,
    facilitatedByPhd: l.facilitatedByPhd,
    ownerPayoutPrice: l.facilitatedByPhd && (isAdmin || l.userId === viewerId) ? l.ownerPayoutPrice : undefined,
    isDraft: l.isDraft,
    updatedAt: l.updatedAt,
    variationLabel: l.variationLabel,
    hasVariations: l.hasVariations,
    variants: l.variants.map(({ id, name, price, quantity, soldCount, reservedCount }) =>
      ({ id, name, price, quantity, soldCount, reservedCount })),
  };
}
