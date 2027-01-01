"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { getMarketplaceSearchIndex } from "@/actions/marketplace";
import { previewMatches, type SearchEntry } from "@/lib/marketplace-search";
import Link from "next/link";
import { ShellIcon } from "@/components/new-shell/shell-icons";
import { filterDirectory, type Section } from "@/lib/directory";

// Share the in-flight request across keystrokes and both member directories.
// Only load after a search pause, never on a plain dashboard visit.
let indexRequest: Promise<SearchEntry[]> | undefined;
let expiresAt = 0;
function loadIndex() {
  if (!indexRequest || Date.now() >= expiresAt) {
    expiresAt = Date.now() + 60_000;
    indexRequest = getMarketplaceSearchIndex().catch((error) => {
      indexRequest = undefined;
      throw error;
    });
  }
  return indexRequest;
}

export function Directory({ sections, searchOnly = false, tools = false }: { sections: Section[]; searchOnly?: boolean; tools?: boolean }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const term = query.trim();
  const searching = Boolean(term);
  const marketplace = sections.some((group) => group.label === "Marketplace");
  const searchProducts = marketplace && (!category || category === "Marketplace") && term.length >= 2;
  const [index, setIndex] = useState<SearchEntry[]>();
  const [failedTerm, setFailedTerm] = useState("");
  const failed = searchProducts && failedTerm === term && !index;
  const products = searchProducts && index ? previewMatches(index, term) : undefined;
  const loading = searchProducts && !index && !failed;

  useEffect(() => {
    if (!searchProducts) return;
    let active = true;
    const timer = setTimeout(() => {
      loadIndex().then(
        (entries) => { if (active) setIndex(entries); },
        () => { if (active) setFailedTerm(term); },
      );
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchProducts, term]);

  const visible = searchOnly && !searching ? [] : filterDirectory(sections, query, category);
  const pageCount = visible.reduce((n, group) => n + group.items.length, 0);
  return (
    <nav className={tools ? "staff-directory space-y-6" : "space-y-5"} aria-label={marketplace ? "Find a page or listing" : "Find a page"}>
      <div className="space-y-3">
        <div className="relative flex items-center rounded-2xl bg-white pl-4 shadow-sm ring-1 ring-inset ring-zinc-200 focus-within:ring-2 focus-within:ring-amber-500 dark:bg-zinc-900 dark:ring-zinc-700">
          <svg
            className="size-5 shrink-0 text-zinc-500"
            aria-hidden
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="10" cy="10" r="6.5" />
            <path d="M15 15l6 6" />
          </svg>
          <input
            type="search"
            aria-label={marketplace ? "Search pages and marketplace" : "Search pages"}
            placeholder={tools ? "Find a tool or report" : marketplace ? "Search pages and marketplace" : "Search pages and tools"}
            maxLength={120}
            value={query}
            onKeyDown={(event) => {
              if (event.key === "Escape") setQuery("");
            }}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            className="w-full bg-transparent px-3 py-3 text-base text-zinc-900 focus-visible:outline-hidden! dark:text-zinc-100"
          />
        </div>
        {!searchOnly && (
          <div className={tools ? "staff-filters" : "flex flex-wrap gap-1.5"} role="group" aria-label="Filter by section">
            {["", ...sections.map((s) => s.label)].map((label) => (
              <button
                type="button"
                key={label}
                aria-pressed={label === category}
                onClick={() => setCategory(label)}
                className="min-h-11 rounded-full border border-zinc-200 px-3 text-xs font-bold text-zinc-700 transition-colors aria-pressed:border-amber-400 aria-pressed:bg-amber-400 aria-pressed:text-black dark:border-zinc-700 dark:text-zinc-200 dark:aria-pressed:text-black"
              >
                {label || "All"}
                {tools && <span aria-hidden="true" className="ml-1.5 tabular-nums opacity-75">
                  {label ? sections.find(section => section.label === label)?.items.length : sections.reduce((sum, section) => sum + section.items.length, 0)}
                </span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <span role="status" className="sr-only">
        {(!searchOnly || searching) && `${pageCount} page${pageCount === 1 ? "" : "s"}`}
        {products && `, ${products.total} marketplace listing${products.total === 1 ? "" : "s"}`}
      </span>
      {loading && <p role="status" className="px-1 text-sm text-zinc-500">Searching marketplace…</p>}
      {failed && (
        <p role="alert" className="text-sm">
          Marketplace search is unavailable. <Link className="font-bold underline" href={`/marketplace?q=${encodeURIComponent(term)}`}>Try in Marketplace</Link>
        </p>
      )}
      {(!searchOnly || searching) && !visible.length && !loading && !products?.total && !failed && (
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          {searchProducts ? "No matching pages or listings." : "No matching pages."}{" "}
          <button
            type="button"
            className="font-bold underline"
            onClick={() => {
              setCategory("");
              setQuery("");
            }}
          >
            Clear filters
          </button>
        </p>
      )}
      {products && products.total > 0 && (
        <section className="space-y-2" aria-label="Marketplace listings">
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-600 dark:text-zinc-400">Marketplace</h2>
            <Link href={`/marketplace?q=${encodeURIComponent(term)}`} prefetch={false}
              className="py-1 text-xs font-bold text-amber-800 hover:underline dark:text-amber-400">
              View all ({products.total}) →
            </Link>
          </div>
          <div className="club-panel grid gap-px overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-200 sm:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-800">
            {products.items.map((item) => (
              <Link key={item.listingId} href={`/marketplace/${encodeURIComponent(item.listingId)}`} prefetch={false}
                onClick={() => { if (searchOnly) setQuery(""); }}
                className="flex min-w-0 items-center gap-3 bg-white p-3 hover:bg-amber-50 focus-visible:outline-offset-[-3px] sm:last:odd:col-span-2 dark:bg-zinc-900 dark:hover:bg-zinc-800">
                {item.image ? (
                  <Image src={item.image} width={48} height={48} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
                ) : (
                  <ShellIcon name="market" className="size-12 shrink-0 rounded-lg bg-zinc-100 p-3 text-zinc-600" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-sm font-bold text-zinc-900 dark:text-zinc-100">{item.title}</span>
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">{item.category}</span>
                </span>
                <span className="text-right text-xs font-bold">
                  {item.status === "sold" ? "Sold" : item.price <= 0 ? "Free / Offers" : `${item.hasVariations ? "From " : ""}£${item.price.toFixed(2)}`}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {visible.map((section) => (
        <section key={section.label} className="space-y-2">
          <h2 className="px-1 text-xs font-bold uppercase tracking-widest text-zinc-600 dark:text-zinc-400">
            {section.label}
          </h2>
          <div className="club-panel grid gap-px overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-200 sm:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-800">
            {section.items.map(({ href, icon, label, detail, badge }) => (
              <Link
                key={href}
                onClick={() => {
                  if (searchOnly) setQuery("");
                }}
                prefetch={false}
                href={href}
                className="directory-destination group flex min-w-0 items-center gap-3 bg-white p-3 transition-colors sm:last:odd:col-span-2 hover:bg-amber-50 focus-visible:outline-offset-[-3px] dark:bg-zinc-900 dark:hover:bg-zinc-800"
              >
                <span
                  className={`rounded-xl p-2.5 ${section.label === "DriftClash" ? "bg-amber-400 text-zinc-950" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"}`}
                >
                  <ShellIcon name={icon} className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-zinc-900 dark:text-zinc-100">{label}</span>
                  <span className="block text-xs text-zinc-600 dark:text-zinc-400">{detail}</span>
                </span>
                {badge && (
                  <span className="rounded-lg bg-amber-400 px-2 py-1 text-xs font-bold text-black">{badge}</span>
                )}
                <ShellIcon
                  name="back"
                  className="size-4 rotate-180 text-zinc-400 transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            ))}
          </div>
        </section>
      ))}
    </nav>
  );
}
