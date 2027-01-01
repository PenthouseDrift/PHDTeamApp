"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { departmentFor, departments, matchesType } from "@/lib/marketplace-categories";

export function MarketplaceCategories({
  category,
  query,
  soldByPhd,
}: {
  category: string;
  query: string;
  soldByPhd: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [term, setTerm] = useState("");
  const selected = departmentFor(category)?.name;
  const [expanded, setExpanded] = useState(selected);
  const filter = term.trim().toLowerCase();
  const groups = departments
    .map(({ name, types }) => ({
      name,
      types: types.filter((type) => matchesType(name, type, filter)),
    }))
    .filter((group) => group.types.length);

  function href(value: string) {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (value) params.set("category", value);
    if (soldByPhd) params.set("sold", "phd");
    return params.size ? "/marketplace?" + params : "/marketplace";
  }

  const choice = (value: string, title: string) => (
    <Link
      key={value}
      prefetch={false}
      scroll={false}
      href={href(value)}
      onClick={() => dialog.current?.close()}
      aria-current={category === value ? "true" : undefined}
      className="flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-medium hover:bg-zinc-100 aria-[current=true]:bg-amber-400 aria-[current=true]:text-black dark:hover:bg-zinc-800"
    >
      {title}
      <span aria-hidden="true">{category === value ? "✓" : "→"}</span>
    </Link>
  );

  return (
    <>
      <div className="flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-zinc-300 bg-white text-sm font-bold dark:border-zinc-700 dark:bg-zinc-900">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            setTerm("");
            setExpanded(selected);
            dialog.current?.showModal();
          }}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left"
        >
          <svg
            className="shrink-0"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
            <rect x="14" y="14" width="7" height="7" rx="1" />
          </svg>
          <span className="min-w-0 flex-1 break-words">{category || "All categories"}</span>
          {!category && (
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m3 6 5 5 5-5" />
            </svg>
          )}
        </button>
        {category && (
          <Link
            prefetch={false}
            scroll={false}
            aria-label="Clear category"
            href={href("")}
            className="grid size-11 shrink-0 place-items-center bg-amber-400 text-xl text-black"
          >
            ×
          </Link>
        )}
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="shop-categories"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
        className="fixed inset-0 m-auto w-[min(94vw,32rem)] rounded-2xl bg-white text-zinc-950 shadow-2xl backdrop:bg-black/55 dark:bg-zinc-900 dark:text-white"
      >
        <div className="flex max-h-[85dvh] flex-col">
          <div className="bg-zinc-950 p-4 text-white">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="shop-categories" className="text-xl font-black tracking-tight">
                Shop by category
              </h2>
              <button
                type="button"
                aria-label="Close categories"
                className="size-11 rounded-full bg-white/10 text-2xl"
                onClick={() => dialog.current?.close()}
              >
                ×
              </button>
            </div>
            <input
              type="search"
              aria-label="Find a category"
              placeholder="Find wheels, servos, paint…"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-zinc-600 bg-zinc-800 px-3 text-base text-white placeholder:text-zinc-400"
            />
          </div>
          <div key={filter} className="min-h-0 overflow-y-auto overscroll-contain p-3">
            {!filter && choice("", "All categories")}
            {groups.map(({ name, types }) => {
              const open = !!filter || expanded === name;
              return (
                <div key={name} className="border-b border-zinc-200 last:border-0 dark:border-zinc-700">
                  {filter ? (
                    <h3 className="px-3 pt-3 text-xs font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                      {name}
                    </h3>
                  ) : (
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setExpanded(open ? undefined : name)}
                      className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm font-bold"
                    >
                      {name}
                      <span className="text-xl font-normal" aria-hidden="true">
                        {open ? "−" : "+"}
                      </span>
                    </button>
                  )}
                  {open && (
                    <div className="mb-2 ml-3 border-l-2 border-amber-400 pl-2">
                      {(!filter || name.toLowerCase().includes(filter)) &&
                        choice(name, "All " + name.toLowerCase())}
                      {types.map((type) => choice(type, type))}
                    </div>
                  )}
                </div>
              );
            })}
            {!groups.length && (
              <p className="p-4 text-sm">No matching categories. Try a product type like “motor”.</p>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
