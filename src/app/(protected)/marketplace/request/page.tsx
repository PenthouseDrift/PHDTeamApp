import Link from "next/link";
import { WishlistRequestForm } from "@/components/asbo-rc/AsboRcWishlist";
export const dynamic = "force-dynamic";
/** Members ask for something that isn't listed. The request goes on the ASBO-RC customer wishlist. */
export default function RequestItemPage() {
  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <Link data-page-back href="/marketplace" className="inline-flex items-center gap-1 text-xs font-bold text-zinc-500 hover:text-amber-500">
            ← Back to Marketplace
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-zinc-900 dark:text-zinc-100">Request an Item</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Can&apos;t find what you need? Tell us what you&apos;re after and we&apos;ll look at getting it in. A link to the product helps.
          </p>
        </div>
        <WishlistRequestForm />
      </div>
    </div>
  );
}
