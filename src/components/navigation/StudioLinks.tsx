import Link from "next/link";
import { ShellIcon } from "../new-shell/shell-icons";
import { cardTools } from "@/lib/directory";

export function StudioLinks({ pathname }: { pathname: string }) {
  return (
    <div className="space-y-1 border-t border-zinc-200 pt-3 dark:border-zinc-800">
      <Link
        href="/admin/driftclash"
        aria-current={pathname === "/admin/driftclash" ? "page" : undefined}
        className="flex items-center justify-between rounded-lg px-3 py-2 text-xs font-bold uppercase tracking-wider text-zinc-700 hover:bg-amber-500/10 dark:text-zinc-200"
      >
        DriftClash <span aria-hidden>→</span>
      </Link>
      {cardTools.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          aria-current={pathname === href ? "page" : pathname.startsWith(href + "/") ? "location" : undefined}
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-100 aria-[current=page]:bg-amber-400 aria-[current=page]:text-black dark:text-zinc-300 dark:hover:bg-zinc-800 dark:aria-[current=page]:text-black"
        >
          <ShellIcon name={icon} className="size-5" />
          {label}
        </Link>
      ))}
    </div>
  );
}
