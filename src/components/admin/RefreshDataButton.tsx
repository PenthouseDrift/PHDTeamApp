"use client";

import { useState, useTransition } from "react";
import { refreshAdminPath } from "@/actions/admin/refresh";

export function RefreshDataButton({ path }: { path: string }) {
  const [isPending, startTransition] = useTransition();
  const [lastRefreshed, setLastRefreshed] = useState<number | null>(null);

  function handleRefresh() {
    startTransition(async () => {
      await refreshAdminPath(path);
      setLastRefreshed(Date.now());
    });
  }

  return (
    <div className="flex items-center gap-3">
      {lastRefreshed && (
        <span className="text-[10px] font-medium text-zinc-400 dark:text-zinc-500 hidden sm:inline-block">
          Refreshed {new Date(lastRefreshed).toLocaleTimeString(undefined, {
            hour: '2-digit', minute: '2-digit', second: '2-digit'
          })}
        </span>
      )}
      <button
        onClick={handleRefresh}
        disabled={isPending}
        className="inline-flex min-h-11 items-center gap-2 px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
      >
        <svg aria-hidden="true" className={isPending ? "size-4 motion-safe:animate-spin" : "size-4"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 5v6h-6M4 19v-6h6M20 11a8 8 0 0 0-14-4M4 13a8 8 0 0 0 14 4" />
        </svg>
        {isPending ? "Refreshing..." : "Refresh"}
      </button>
    </div>
  );
}
