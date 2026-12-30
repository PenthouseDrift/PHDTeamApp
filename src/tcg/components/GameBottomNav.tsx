"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

export interface GameNavItem {
  id: string;
  label: string;
  shortLabel: string;
  icon: string;
  /** Small count or reward shown on the icon. */
  badge: string | null;
  /** Highlights the badge (the daily Clash win that can still be claimed). */
  urgent: boolean;
}

const noSubscription = () => () => {};

/**
 * DriftClash's own navigation on phones: one row of sections fixed to the bottom of the screen,
 * sitting directly above the app's main tab bar. It is drawn on the page body, not inside the page,
 * because the page content is wrapped in pull-to-refresh, whose transform would stop a fixed bar
 * from sticking to the screen. On larger screens the sections stay in the DriftClash header.
 */
export function GameBottomNav({
  items,
  active,
  onSelect,
}: {
  items: GameNavItem[];
  active: string;
  onSelect: (id: string) => void;
}) {
  const mounted = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const sheet = useRef<HTMLDialogElement>(null);
  const mainIds = ["home", "collection", "play", "shop"];
  const primary = mainIds.flatMap((id) =>
    items.filter((item) => item.id === id),
  );
  const others = items.filter((item) => !mainIds.includes(item.id));
  const current = others.find((item) => item.id === active);
  const more = {
    id: "more",
    label: current ? "More game sections, current page " + current.label : "More game sections",
    shortLabel: "More",
    icon: "•••",
    badge: others.find((i) => i.badge)?.badge,
    urgent: false,
  };
  // How tall the main tab bar is (it includes the phone's safe area), so this bar sits exactly on top of it.
  // The game-only Drift Clash app has no main tab bar, so there this bar sits on the bottom edge (0).
  const [offset, setOffset] = useState(0);

  useLayoutEffect(() => {
    const bar = document.querySelector<HTMLElement>(".pwa-bottom-nav");
    if (!bar) return;
    if (typeof ResizeObserver === "undefined") {
      const measure = () => setOffset(Math.round(bar.getBoundingClientRect().height));
      const frame = requestAnimationFrame(measure);
      window.addEventListener("resize", measure);
      return () => {
        cancelAnimationFrame(frame);
        window.removeEventListener("resize", measure);
      };
    }
    const observer = new ResizeObserver(() =>
      setOffset(Math.round(bar.getBoundingClientRect().height)),
    );
    observer.observe(bar);
    return () => observer.disconnect();
  }, [mounted]);

  if (!mounted) return null;

  return createPortal(
    <>
      <nav
        aria-label="DriftClash sections"
        // With no main tab bar under it, keep clear of the phone's home indicator.
        style={{
          bottom: offset,
          paddingBottom:
            offset === 0 ? "env(safe-area-inset-bottom, 0px)" : undefined,
        }}
        className="gx-fade-up fixed inset-x-0 z-30 flex overflow-x-auto overscroll-x-contain border-t border-amber-500/30 bg-zinc-950/95 px-1 shadow-[0_-8px_20px_rgba(0,0,0,0.35)] backdrop-blur-sm [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden"
      >
        {[...primary, more].map((item) => {
          const isActive =
            item.id === active || (item.id === "more" && !!current);
          return (
            <button
              key={item.id}
              type="button"
              aria-haspopup={item.id === "more" ? "dialog" : undefined}
              onClick={() =>
                item.id === "more"
                  ? sheet.current?.showModal()
                  : onSelect(item.id)
              }
              aria-current={isActive ? "page" : undefined}
              aria-label={
                item.badge ? `${item.label}, ${item.badge}` : item.label
              }
              className={`relative flex min-h-[3.25rem] min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-black transition-colors ${
                item.id === "play"
                  ? "my-1 bg-amber-400 text-black"
                  : isActive
                    ? "bg-white/5 text-amber-400"
                    : "text-zinc-300"
              }`}
            >
              {isActive && item.id !== "play" && (
                <span
                  aria-hidden
                  className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-amber-500"
                />
              )}
              <span aria-hidden className="relative text-lg leading-none">
                {item.icon}
                {item.badge && (
                  <span
                    className={`absolute -right-3.5 -top-1.5 rounded-full px-1 text-[10px] font-extrabold leading-4 ${
                      item.urgent
                        ? "bg-emerald-500 text-black"
                        : "bg-zinc-700 text-zinc-100"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </span>
              <span aria-hidden>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
      <dialog
        ref={sheet}
        aria-label="More game sections"
        className="fixed inset-x-0 bottom-0 top-auto mx-auto w-full max-w-md rounded-t-3xl bg-zinc-950 p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-white shadow-2xl backdrop:bg-black/60"
        onClick={(event) => {
          if (event.target === event.currentTarget) sheet.current?.close();
        }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-black">More in DriftClash</h2>
          <button
            type="button"
            className="rounded-full bg-white/10 px-4 py-3 text-xs font-bold"
            onClick={() => sheet.current?.close()}
          >
            Close
          </button>
        </div>
        <div className="grid gap-2">
          {others.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-current={item.id === active ? "page" : undefined}
              className="flex min-h-14 items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 text-left font-bold aria-[current=page]:border-amber-400"
              onClick={() => {
                sheet.current?.close();
                onSelect(item.id);
              }}
            >
              <span aria-hidden>{item.icon}</span>
              {item.label}
              {item.badge && (
                <span className="rounded-full bg-amber-400 px-2 text-xs text-black">
                  {item.badge}
                </span>
              )}
              <span aria-hidden className="ml-auto">
                →
              </span>
            </button>
          ))}
        </div>
      </dialog>
    </>,
    document.body,
  );
}
