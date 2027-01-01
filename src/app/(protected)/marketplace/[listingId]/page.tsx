import Link from "next/link";
import { listingCategoryPath } from "@/lib/marketplace-categories";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { getListingById, getListingAuthorName, canViewDraft } from "@/actions/marketplace";
import { ListingDetailActions } from "@/components/marketplace/ListingDetailActions";
import { ListingGallery } from "@/components/marketplace/ListingGallery";
import { listingSellerName } from "@/lib/marketplace-seller";
import { ListingVariantPricing } from "@/components/marketplace/ListingVariantPricing";
import { VariantSelection } from "@/components/marketplace/VariantSelection";
import { BuyAndCollect } from "@/components/marketplace/BuyAndCollect";
import { isListingReserved } from "@/lib/marketplace-reserved";
import { ShareButton } from "@/components/ShareButton";
import { MemberReservations, ReserveForMemberButton } from "@/components/marketplace/MemberReservations";
import { MyReservationNotice } from "@/components/marketplace/MyReservationNotice";
import { PublishDraftButton } from "@/components/marketplace/PublishDraftButton";
import { getReservationContext } from "@/actions/marketplace-reservations";

export const dynamic = "force-dynamic";

// Public base URL of the app, for building shareable listing links.
const APP_BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://app.penthousedrift.com").replace(/\/$/, "");

interface ListingDetailPageProps {
  params: Promise<{ listingId: string }>;
  searchParams: Promise<{ variant?: string }>;
}

function formatDate(ts: number): string {
  if (!ts) return "";
  return new Date(ts).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Resolve a tappable href + button label for a contact method. */
function contactAction(method: string, rawValue: unknown): { href: string | null; label: string } {
  // Coerce defensively: Redis may hand back a non-string (e.g. an all-digit
  // phone number comes through as a number).
  const value = String(rawValue ?? "");
  if (method === "email") return { href: `mailto:${value}`, label: "Email seller" };
  if (method === "phone") {
    return { href: `tel:${value.replace(/[^\d+]/g, "")}`, label: "Call / message seller" };
  }
  if (/^https?:\/\//i.test(value)) {
    const label =
      method === "facebook"
        ? "Message on Facebook"
        : method === "instagram"
        ? "Message on Instagram"
        : "Contact seller";
    return { href: value, label };
  }
  return { href: null, label: "Contact seller" };
}

/**
 * Large, thumb-friendly contact button for mobile. Falls back to showing the
 * raw value when it can't be turned into a tappable link.
 */
function ContactButton({ method, value }: { method: string; value: string }) {
  const { href, label } = contactAction(method, value);

  if (!href) {
    return (
      <p className="rounded-lg bg-zinc-100 px-4 py-3 text-sm font-medium text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200 break-words">
        {value}
      </p>
    );
  }

  return (
    <a
      href={href}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel={href.startsWith("http") ? "noopener noreferrer" : undefined}
      className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3.5 text-sm font-semibold text-black transition-colors hover:bg-amber-400 active:bg-amber-600"
    >
      {label}
    </a>
  );
}

export default async function ListingDetailPage({ params, searchParams }: ListingDetailPageProps) {
  const { listingId } = await params;
  const { variant } = await searchParams;

  const [session, listing] = await Promise.all([auth(), getListingById(listingId)]);

  if (!listing) {
    notFound();
  }

  // Draft listings are only viewable by admins (any draft) or the ASBO-RC owner
  // of that draft. Everyone else gets a 404 so drafts stay invisible by URL.
  if (!(await canViewDraft(listing))) {
    notFound();
  }

  const [memberName, reservationCtx] = await Promise.all([
    listing.soldByPhd || listing.soldByAsboRc ? "" : getListingAuthorName(listing.userId),
    // Viewer-specific: your own holds, plus every holder for admins only.
    getReservationContext(listingId),
  ]);
  // "Sold by PHD" items show Penthouse Drift, not the admin who created the listing.
  const authorName = listingSellerName(listing, memberName);
  const viewerId = session?.user?.id ?? "";
  const isStaff = session?.user?.role === "admin" || session?.user?.role === "moderator";
  const canManage = viewerId === listing.userId || isStaff;
  const isAdmin = session?.user?.role === "admin";
  // "Facilitated by PHD" owner payout is SENSITIVE: only the listing owner and
  // admins may see it. Everyone else sees only the sale price.
  const canSeePayout = viewerId === listing.userId || isAdmin;
  // Facilitated items are handled by PHD at the track, like Sold-by-PHD items,
  // so the seller-contact UI is suppressed for them too.
  const phdHandled = listing.soldByPhd || listing.soldByAsboRc || listing.facilitatedByPhd;
  // Effectively reserved = nothing buyable remains due to a hold (not sold).
  const reservedView = isListingReserved(listing);

  // Reservations. A member only ever gets their own; an admin also gets holders.
  const myReservations = reservationCtx.mine[listing.listingId] ?? [];
  const adminReservations = reservationCtx.all[listing.listingId] ?? [];
  const myHeld = myReservations.reduce((s, r) => s + r.quantity, 0);
  const myHeldFor = (variantId: string) =>
    myReservations.filter((r) => r.variantId === variantId).reduce((s, r) => s + r.quantity, 0);
  const memberHeldFor = (variantId?: string) =>
    adminReservations.filter((r) => (r.variantId ?? "") === (variantId ?? "")).reduce((s, r) => s + r.quantity, 0);
  // Admins can reserve any live listing for a member.
  const canReserve = isAdmin && listing.status !== "sold" && !listing.isDraft;

  // Drafts can't be bought or reserved until they're published.
  const showBuyBox = !listing.isDraft && listing.status === "available" && listing.atTrack && (!reservedView || myHeld > 0);

  // Admin-only "Reserve for member": sits directly under Add to basket inside
  // the Buy box, or on its own when the Buy box isn't shown.
  const reserveButton = (where: "inBox" | "standalone") => (
    <ReserveForMemberButton
      listingId={listing.listingId}
      hasVariations={listing.hasVariations}
      variationLabel={listing.variationLabel}
      free={Math.max(0, listing.quantity - listing.soldCount - Math.max(0, listing.reservedCount))}
      variants={listing.variants.map((v) => ({
        id: v.id,
        name: v.name,
        free: Math.max(0, v.quantity - v.soldCount - Math.max(0, v.reservedCount ?? 0)),
        anonHeld: 0,
      }))}
      className={
        where === "inBox"
          ? "flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-amber-600/60 bg-white/60 px-4 py-3 text-sm font-bold text-amber-800 transition-colors hover:bg-white disabled:opacity-40 dark:bg-zinc-950/40 dark:text-amber-300 dark:hover:bg-zinc-950/70"
          : "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 text-sm font-bold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-40 dark:border-amber-700/50 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
      }
    />
  );

  const buyOptions = listing.variants.map((v) => ({
    id: v.id,
    name: v.name,
    price: v.price,
    available: Math.max(0, v.quantity - v.soldCount - Math.max(0, v.reservedCount ?? 0)) + myHeldFor(v.id),
  }));
  const requested = typeof variant === "string" ? variant : undefined;
  const initialId = requested ?? buyOptions.find(v => v.available > 0 && v.price > 0)?.id ?? buyOptions[0]?.id ?? "";

  return (
    <VariantSelection initialId={initialId} key={JSON.stringify([listingId, requested])}>
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 pb-6 pt-2 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-3">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-x-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-300 sm:text-sm">
            <li>
              <Link prefetch={false} href="/marketplace" className="inline-flex min-h-9 items-center hover:underline">
                Marketplace
              </Link>
            </li>
            {listingCategoryPath(listing.category, listing.title).map((label) => (
              <li key={label} className="flex items-center gap-1.5">
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                  strokeWidth="1.8" className="shrink-0 text-amber-600 dark:text-amber-400">
                  <path d="m6 3 5 5-5 5" />
                </svg>
                <Link prefetch={false} href={`/marketplace?${new URLSearchParams({ category: label })}`}
                  className="inline-flex min-h-9 items-center hover:underline">
                  {label}
                </Link>
              </li>
            ))}
            <li aria-current="page" className="sr-only">{listing.title}</li>
          </ol>
        </nav>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8">
          {/* Images */}
          <ListingGallery
            images={listing.images}
            title={listing.title}
            isSold={listing.status === "sold"}
          />

          {/* Details */}
          <div className="space-y-5">
            <div>
              <div className="flex items-start justify-between gap-3">
                <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">{listing.title}</h1>
                <ShareButton
                  variant="icon"
                  url={`${APP_BASE_URL}/marketplace/${listing.listingId}`}
                  title={listing.title}
                  text={`Check out "${listing.title}" on Penthouse Drift`}
                  label="Share this listing"
                  className="mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-zinc-300 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                />
              </div>
              {/* Price + variation selector (client). Picking a variation updates
                  the displayed price and stock. */}
              <div className="mt-1">
                <ListingVariantPricing
                  price={listing.price}
                  status={listing.status}
                  available={Math.max(0, listing.quantity - listing.soldCount)}
                  showAvailable
                  variationLabel={listing.variationLabel}
                  variants={listing.hasVariations ? buyOptions : []}
                />
              </div>
            </div>

            {/* Reserved hold — item is being held for a buyer; no one can buy it
                right now, but it is NOT sold. */}
            {listing.status !== "sold" && reservedView && myHeld === 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
                <span>🔖</span>
                <span>This item is reserved and is not currently available to buy.</span>
              </div>
            )}

            {/* Drafts: say why there's no buy / reserve option, and offer to publish. */}
            {listing.isDraft && (
              <div className="space-y-3 rounded-xl border border-dashed border-amber-400 bg-amber-50 p-4 dark:border-amber-500/50 dark:bg-amber-500/10">
                <div>
                  <p className="text-sm font-black text-amber-900 dark:text-amber-200">This listing is a draft</p>
                  <p className="text-xs text-amber-800/80 dark:text-amber-200/70">
                    Only you and admins can see it. Buying and reserving switch on once it&apos;s published.
                  </p>
                </div>
                {canManage && <PublishDraftButton listingId={listing.listingId} />}
              </div>
            )}

            {/* Only the member it's reserved for sees this. */}
            {listing.status !== "sold" && <MyReservationNotice reservations={myReservations} />}

            {/* Online Buy & Collect — shown at the top so buyers see the primary
                action first. Available items physically at the track can be paid
                for online via SumUp and collected from staff. Hidden while
                reserved. */}
            {showBuyBox && (
              <BuyAndCollect
                footer={canReserve ? reserveButton("inBox") : undefined}
                listingId={listing.listingId}
                price={listing.price}
                title={listing.title}
                image={listing.images[0]}
                available={
                  Math.max(0, listing.quantity - listing.soldCount - Math.max(0, listing.reservedCount)) +
                  (listing.hasVariations ? 0 : myHeld)
                }
                hasVariations={listing.hasVariations}
                variationLabel={listing.variationLabel}
                variants={buyOptions}
              />
            )}

            {/* Admin only, when the Buy box isn't showing (e.g. fully reserved): same button, standalone. */}
            {canReserve && !showBuyBox && reserveButton("standalone")}

            {/* Owner/staff management (incl. "Record a sale") — shown near the
                top so staff can record sales without scrolling. Hidden for
                regular buyers. */}
            {canManage && (
              <section aria-label="Listing management" className="min-w-0 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
                <ListingDetailActions
                  heading={viewerId === listing.userId ? "Manage your listing" : "Moderator controls"}
                  soldByPhd={listing.soldByPhd}
                  price={listing.price}
                  reservedCount={listing.reservedCount}
                  listingId={listing.listingId}
                  initialStatus={listing.status}
                  quantity={listing.quantity}
                  initialSoldCount={listing.soldCount}
                  soldByAsboRc={listing.soldByAsboRc}
                  facilitatedByPhd={listing.facilitatedByPhd}
                  hasVariations={listing.hasVariations}
                  variationLabel={listing.variationLabel}
                  variants={listing.variants.map((v) => ({
                    id: v.id,
                    name: v.name,
                    price: v.price,
                    quantity: v.quantity,
                    soldCount: v.soldCount,
                    reservedCount: v.reservedCount,
                  }))}
                />
                {canReserve && (
                  <div className="px-4 pb-4">
                    <MemberReservations
                      listingId={listing.listingId}
                      hasVariations={listing.hasVariations}
                      variationLabel={listing.variationLabel}
                      free={Math.max(0, listing.quantity - listing.soldCount - Math.max(0, listing.reservedCount))}
                      anonHeld={Math.max(0, listing.reservedCount - memberHeldFor())}
                      variants={listing.variants.map((v) => {
                        const held = Math.max(0, v.reservedCount ?? 0);
                        return {
                          id: v.id,
                          name: v.name,
                          free: Math.max(0, v.quantity - v.soldCount - held),
                          anonHeld: Math.max(0, held - memberHeldFor(v.id)),
                        };
                      })}
                      reservations={adminReservations}
                    />
                  </div>
                )}
              </section>
            )}

            <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">{authorName}</span>
              {listing.location && <span>· {listing.location}</span>}
              {listing.createdAt > 0 && <span>· Listed {formatDate(listing.createdAt)}</span>}
            </div>

            <div className="flex flex-wrap gap-2">
              {listing.atTrack && (
                <div className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
                  <span>📍</span>
                  <span>At Penthouse Drift — buy in person at the track</span>
                </div>
              )}
              {(listing.soldByPhd || listing.soldByAsboRc) && (
                <div className="inline-flex items-center gap-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-800 dark:border-teal-500/40 dark:bg-teal-500/10 dark:text-teal-300">
                  <span>🏷️</span>
                  <span>{listing.soldByAsboRc ? "Facilitated by PHD" : "Sold by PHD"}</span>
                </div>
              )}
              {listing.facilitatedByPhd && !listing.soldByPhd && !listing.soldByAsboRc && (
                <div className="inline-flex items-center gap-2 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300">
                  <span>🤝</span>
                  <span>Facilitated by PHD</span>
                </div>
              )}
            </div>

            {/* Owner payout — SENSITIVE. Only the listing owner and admins see
                it; never shown to other buyers. */}
            {listing.facilitatedByPhd && canSeePayout && (
              <div className="space-y-1 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 dark:border-indigo-500/40 dark:bg-indigo-500/10">
                <h2 className="text-sm font-semibold text-indigo-800 dark:text-indigo-300">
                  {viewerId === listing.userId ? "Your payout" : "Owner payout"}
                  <span className="ml-2 rounded bg-indigo-200/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200">
                    Private
                  </span>
                </h2>
                {listing.hasVariations ? (
                  <p className="text-sm text-indigo-800 dark:text-indigo-200">
                    Payout is set per option — see each variation&apos;s payout in the listing
                    editor.
                  </p>
                ) : (
                  <p className="text-sm text-indigo-800 dark:text-indigo-200">
                    {viewerId === listing.userId ? "You are" : "The owner is"} paid{" "}
                    <span className="font-bold">
                      £{(listing.ownerPayoutPrice ?? listing.price).toFixed(2)}
                    </span>{" "}
                    when this sells
                    {listing.ownerPayoutPrice != null && listing.price >= listing.ownerPayoutPrice
                      ? ` — the club keeps £${(listing.price - listing.ownerPayoutPrice).toFixed(2)}.`
                      : " (the full sale price)."}
                  </p>
                )}
                <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/70">
                  Only you and the admins can see this. Buyers only ever see the sale price.
                </p>
              </div>
            )}

            {listing.status === "sold" && (
              <div className="rounded-lg bg-red-500/10 px-4 py-3">
                <p className="text-sm font-medium text-red-500 dark:text-red-400">
                  {listing.quantity > 1
                    ? "All units of this item have sold."
                    : "This item has been marked as sold."}
                </p>
              </div>
            )}

            {listing.description && (
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-zinc-600 dark:text-zinc-300">Description</h2>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {listing.description}
                </p>
              </div>
            )}

            {/* How-to-buy / contact seller — hidden entirely while reserved. */}
            {reservedView ? null : listing.status !== "sold" && phdHandled && !listing.atTrack ? (
              <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50 p-4 dark:border-teal-500/40 dark:bg-teal-500/10">
                <h2 className="text-sm font-semibold text-teal-800 dark:text-teal-300">
                  How to buy
                </h2>
                <div className="flex items-center gap-2 text-sm font-medium text-teal-800 dark:text-teal-200">
                  <span>📍</span>
                  <span>
                    {listing.facilitatedByPhd && !listing.soldByPhd && !listing.soldByAsboRc
                      ? "Facilitated by Penthouse Drift — come to the track to buy it in person."
                      : "Sold by Penthouse Drift — just come to the track to buy it in person."}
                  </span>
                </div>
              </div>
            ) : (
              listing.status !== "sold" &&
              !phdHandled &&
              (listing.contactValue || listing.meetAtTrack) && (
                <div className="space-y-2 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <h2 className="text-sm font-semibold text-zinc-600 dark:text-zinc-300">
                    Contact the seller
                  </h2>

                  {listing.meetAtTrack && (
                    <div className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                      <span>🤝</span>
                      <span>Meet {listing.contactName || authorName} at the track to arrange the sale.</span>
                    </div>
                  )}

                  {listing.contactValue && (
                    <>
                      <p className="text-sm text-zinc-700 dark:text-zinc-300">
                        {listing.contactName || authorName}
                        <span className="text-zinc-400"> · {listing.contactMethod}</span>
                      </p>
                      <ContactButton method={listing.contactMethod} value={listing.contactValue} />
                      <p className="break-words text-center text-xs text-zinc-400 dark:text-zinc-500">
                        {listing.contactValue}
                      </p>
                    </>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </div>
    </VariantSelection>
  );
}
