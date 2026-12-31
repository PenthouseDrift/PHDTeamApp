"use client";

import { useState } from "react";
import Link from "next/link";
import { ShellIcon } from "@/components/new-shell/shell-icons";
import { filterDirectory, type Section } from "@/lib/directory";

export function Directory({ sections, searchOnly = false }: { sections: Section[]; searchOnly?: boolean }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const searching = Boolean(query.trim());
  const visible = searchOnly && !searching ? [] : filterDirectory(sections, query, category);
  return (
    <nav className="space-y-5" aria-label="Find a page">
      <div className="space-y-3">
        <div className="relative flex items-center rounded-2xl bg-white pl-4 ring-1 ring-inset ring-zinc-200 focus-within:ring-2 focus-within:ring-amber-500 dark:bg-zinc-900 dark:ring-zinc-700">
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
            aria-label="Search pages"
            placeholder="Search pages and tools"
            value={query}
            onKeyDown={(event) => {
              if (event.key === "Escape") setQuery("");
            }}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            className="w-full bg-transparent px-3 py-3 text-base text-zinc-900 outline-none dark:text-zinc-100"
          />
        </div>
        {!searchOnly && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by section">
            {["", ...sections.map((s) => s.label)].map((label) => (
              <button
                type="button"
                key={label}
                aria-pressed={label === category}
                onClick={() => setCategory(label)}
                className="min-h-11 rounded-full border border-zinc-200 px-3 text-xs font-bold text-zinc-700 transition-colors aria-pressed:border-amber-400 aria-pressed:bg-amber-400 aria-pressed:text-black dark:border-zinc-700 dark:text-zinc-200 dark:aria-pressed:text-black"
              >
                {label || "All"}
              </button>
            ))}
          </div>
        )}
      </div>
      <span role="status" className="sr-only">
        {(!searchOnly || searching) && `${visible.reduce((n, g) => n + g.items.length, 0)} pages`}
      </span>
      {(!searchOnly || searching) && !visible.length && (
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          No matching pages.{" "}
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
      {visible.map((section) => (
        <section key={section.label} className="space-y-2">
          <h2 className="px-1 text-xs font-bold uppercase tracking-widest text-zinc-600 dark:text-zinc-400">
            {section.label}
          </h2>
          <div className="grid gap-px overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-200 sm:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-800">
            {section.items.map(({ href, icon, label, detail, badge }) => (
              <Link
                key={href}
                onClick={() => {
                  if (searchOnly) setQuery("");
                }}
                prefetch={false}
                href={href}
                className="group flex min-w-0 items-center gap-3 bg-white p-3 transition-colors sm:last:odd:col-span-2 hover:bg-amber-50 focus-visible:outline-offset-[-3px] dark:bg-zinc-900 dark:hover:bg-zinc-800"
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
