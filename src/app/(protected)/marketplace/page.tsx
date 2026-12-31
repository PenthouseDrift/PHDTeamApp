import Link from "next/link";
import { auth } from "@/lib/auth";
import { getListingsPage, getListingAuthorName, getDraftListings } from "@/actions/marketplace";
import { ListingCard } from "@/components/marketplace/ListingCard";
import { MarketplaceSearch } from "@/components/marketplace/MarketplaceSearch";
import { BasketShortcut } from "@/components/marketplace/BasketShortcut";
import { MARKETPLACE_CATEGORIES } from "@/types";
import { getReservationContext } from "@/actions/marketplace-reservations";

export const dynamic = "force-dynamic";

const PER_PAGE = 14;

interface MarketplacePageProps {
  searchParams: Promise<{ page?: string; q?: string; category?: string; sold?: string }>;
}

export default async function MarketplacePage({ searchParams }: MarketplacePageProps) {
  const [session, { page: pageParam, q: qParam, category: catParam, sold: soldParam }] = await Promise.all([
    auth(),
    searchParams,
  ]);
  const viewerId = session?.user?.id ?? "";
  const isStaff = session?.user?.role === "admin" || session?.user?.role === "moderator";
  const isAdmin = session?.user?.role === "admin";

  // Role that may manage drafts (admin or ASBO-RC). getDraftListings re-checks
  // and scopes server-side, so this only gates the card's manage affordances.
  const canManageDrafts = session?.user?.role === "admin" || session?.user?.role === "asbo-rc";

  const query = (qParam ?? "").trim();
  // Only honour a category that's in the fixed set; anything else is ignored.
  const category = (MARKETPLACE_CATEGORIES as readonly string[]).includes((catParam ?? "").trim())
    ? (catParam as string).trim()
    : "";
    // "Sold by PHD" toggle: off unless the URL says sold=phd. It combines with search and category.
  const soldByPhd = (soldParam ?? "").trim().toLowerCase() === "phd";
  const isFiltered = Boolean(query || category || soldByPhd);
  const requestedPage = Math.max(1, Number(pageParam) || 1);
  const [{ listings, page, totalPages, total }, drafts, reservationCtx] = await Promise.all([
    getListingsPage(requestedPage, PER_PAGE, { query, category, soldByPhd }),
    // Drafts only show on the first page of an unfiltered view, so they don't
    // clutter search results or deeper pages. Empty for non-admin/ASBO-RC.
    !isFiltered && requestedPage === 1 ? getDraftListings() : Promise.resolve([]),
    // Viewer-specific: your own reservations, plus holders for admins only.
    getReservationContext(),
  ]);

    // Build hrefs that preserve the active query, category and Sold by PHD toggle.
  const withParams = (overrides: { page?: number; category?: string | null; soldByPhd?: boolean }) => {
    const sp = new URLSearchParams();
    if (query) sp.set("q", query);
    const cat = overrides.category === undefined ? category : overrides.category;
    if (cat) sp.set("category", cat);
    if (overrides.soldByPhd === undefined ? soldByPhd : overrides.soldByPhd) sp.set("sold", "phd");
    if (overrides.page && overrides.page > 1) sp.set("page", String(overrides.page));
    const qs = sp.toString();
    return qs ? `/marketplace?${qs}` : "/marketplace";
  };
  const pageHref = (p: number) => withParams({ page: p });

  // Resolve author display names in parallel (de-duped by userId) for this page
  // only, including any drafts shown above the grid.
  const uniqueUserIds = [...new Set([...listings, ...drafts].map((l) => l.userId))];
  const authorNamesArr = await Promise.all(
    uniqueUserIds.map(async (uid) => [uid, await getListingAuthorName(uid)] as [string, string])
  );
  const authorNames = new Map(authorNamesArr);

  // Quick-access shortcuts shown as small cards above the grid.
  const shortcuts = [
    {
      title: "My Listings",
      description: "Items you're selling",
      href: "/marketplace/mine",
      icon: "🏷️",
      color: "border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    },
    {
      title: "My Orders",
      description: "Click & Collect orders",
      href: "/orders",
      icon: "📦",
      color: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    },
  ];

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Marketplace</h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {query ? (
                <>
                  {total} result{total === 1 ? "" : "s"} for{" "}
                  <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                    &ldquo;{query}&rdquo;
                  </span>
                </>
              ) : (
                <>
                  Buy and sell gear with the Penthouse Drift community
                  {total > 0 && (
                    <span className="text-zinc-400 dark:text-zinc-500">
                      {" "}· {total} item{total === 1 ? "" : "s"}
                    </span>
                  )}
                </>
              )}
            </p>
          </div>
          {/* Full-width actions on mobile, inline on larger screens */}
          <div className="flex flex-col gap-2 sm:flex-row">
          <Link
            href="/marketplace/request"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm font-semibold text-zinc-800 transition-colors hover:border-amber-500 hover:text-amber-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 sm:w-auto sm:rounded-lg sm:py-2"
          >
            Request an Item
          </Link>
          <Link
            href="/marketplace/submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-black transition-colors hover:bg-amber-400 active:bg-amber-600 sm:w-auto sm:rounded-lg sm:py-2"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            List an Item
          </Link>
          </div>
        </div>

        {/* Quick-access shortcut cards — Basket / My Listings / My Orders.
            Hidden in the new shell, where the top-bar basket and section chips cover them. */}
        <div data-classic-only className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          <BasketShortcut />
          {shortcuts.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              className="group flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3 shadow-sm transition-all hover:border-amber-500/50 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900 sm:p-4"
            >
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border text-xl ${s.color}`}>
                {s.icon}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-zinc-900 transition-colors group-hover:text-amber-600 dark:text-zinc-100 dark:group-hover:text-amber-500">
                  {s.title}
                </p>
                <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{s.description}</p>
              </div>
            </Link>
          ))}
        </div>

        {/* Search (syncs itself with external URL changes, so no key needed) */}
        <MarketplaceSearch
          initialQuery={query}
          basePath="/marketplace"
          category={category}
          soldByPhd={soldByPhd}
        />

                {/* Filter chips. Each preserves the active search query and the other filters
            and resets to page 1. "Sold by PHD" is an on/off toggle; "All" clears the category. */}
        <div data-chip-row className="flex flex-wrap gap-2">
          <Link
            href={withParams({ soldByPhd: !soldByPhd, page: 1 })}
            role="switch"
            aria-checked={soldByPhd}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              soldByPhd
                ? "border-teal-600 bg-teal-600 text-white"
                : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            }`}
          >
            <span
              aria-hidden
              className={`relative inline-block h-3.5 w-6 rounded-full transition-colors ${
                soldByPhd ? "bg-white/40" : "bg-zinc-300 dark:bg-zinc-600"
              }`}
            >
              <span
                className={`absolute top-0.5 h-2.5 w-2.5 rounded-full bg-white shadow transition-all ${
                  soldByPhd ? "left-3" : "left-0.5"
                }`}
              />
            </span>
            Sold by PHD
          </Link>
          <Link
            href={withParams({ category: null, page: 1 })}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              !category
                ? "border-amber-500 bg-amber-500 text-black"
                : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            }`}
          >
            All
          </Link>
          {MARKETPLACE_CATEGORIES.map((c) => (
            <Link
              key={c}
              href={withParams({ category: category === c ? null : c, page: 1 })}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                category === c
                  ? "border-amber-500 bg-amber-500 text-black"
                  : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              }`}
            >
              {c}
            </Link>
          ))}
        </div>

        {/* Drafts — staff-only (admin sees all, ASBO-RC sees their own). Stocked
            but not yet published; hidden from members and the public website. */}
        {drafts.length > 0 && (
          <section className="space-y-3 rounded-xl border border-dashed border-amber-400/60 bg-amber-50/40 p-4 dark:border-amber-500/40 dark:bg-amber-500/5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                Drafts · not yet published
              </h2>
              <span className="text-xs text-amber-700/70 dark:text-amber-400/70">
                {drafts.length} item{drafts.length === 1 ? "" : "s"}
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Only you and staff can see these. Publish an item to make it live for members and
              the website.
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {drafts.map((draft) => (
                <ListingCard
                  key={draft.listingId}
                  listing={draft}
                  authorName={authorNames.get(draft.userId) || "Member"}
                  viewerId={viewerId}
                  isStaff={canManageDrafts}
                  isAdmin={isAdmin}
                  reservations={reservationCtx.all[draft.listingId]}
                  myReservations={reservationCtx.mine[draft.listingId]}
                />
              ))}
            </div>
          </section>
        )}

        {/* Grid */}
        {listings.length === 0 ? (
          isFiltered ? (
            <div className="rounded-xl border border-zinc-200 bg-white p-12 text-center dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-zinc-500 dark:text-zinc-400">
                                {soldByPhd
                  ? `No items sold by PHD${category ? ` in ${category}` : ""}${query ? ` match “${query}”` : ""}.`
                  : query && category
                  ? `No ${category} items match “${query}”.`
                  : query
                  ? `No items match “${query}”.`
                  : `No items in ${category} yet.`}
              </p>
              <Link
                href="/marketplace"
                className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-amber-600 transition-colors hover:text-amber-500"
              >
                Clear filters
              </Link>
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-200 bg-white p-12 text-center dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-zinc-500 dark:text-zinc-400">
                Nothing for sale yet. Be the first to list an item!
              </p>
              <Link
                href="/marketplace/submit"
                className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-amber-600 transition-colors hover:text-amber-500"
              >
                List an item →
              </Link>
            </div>
          )
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {listings.map((listing) => (
                <ListingCard
                  key={listing.listingId}
                  listing={listing}
                  authorName={authorNames.get(listing.userId) || "Member"}
                  viewerId={viewerId}
                  isStaff={isStaff}
                  isAdmin={isAdmin}
                  reservations={reservationCtx.all[listing.listingId]}
                  myReservations={reservationCtx.mine[listing.listingId]}
                />
              ))}
            </div>

            {totalPages > 1 && (
              <nav
                className="flex items-center justify-center gap-3 pt-2"
                aria-label="Marketplace pagination"
              >
                {page > 1 ? (
                  <Link
                    href={pageHref(page - 1)}
                    scroll
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    ← Previous
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-300 dark:border-zinc-800 dark:text-zinc-600">
                    ← Previous
                  </span>
                )}

                <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
                  Page {page} of {totalPages}
                </span>

                {page < totalPages ? (
                  <Link
                    href={pageHref(page + 1)}
                    scroll
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    Next →
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-300 dark:border-zinc-800 dark:text-zinc-600">
                    Next →
                  </span>
                )}
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
