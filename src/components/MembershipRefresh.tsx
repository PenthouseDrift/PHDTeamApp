"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Keeps what a signed-in member sees (check-in open or closed, membership, wallet) from going stale.
 *
 * A phone app that was backgrounded is usually resumed as the same frozen page, not reloaded, so
 * server-rendered state such as "Check-in is open" can be from yesterday. To fix that we:
 *   - refresh when the app comes back to the front after being away for a little while
 *     (visibilitychange, and pageshow for a page restored from the back/forward cache),
 *   - refresh on a slow 5-minute cadence while the app is visible, so a check-in window that opens
 *     or closes while the screen is on is picked up too.
 * Refreshing re-renders the server components and keeps client state, so nothing in progress is lost.
 *
 * A refresh re-runs the whole page on the server, and that costs server time (Vercel Active CPU) every time. The DriftClash game
 * (/cards) is by far the heaviest page and does not show check-in or membership state, and it keeps itself up to date as the player
 * plays (every game, pack and purchase returns the new balances). So on the game there is no timed refresh, and coming back
 * after a short time away does not refresh either: only a long absence does, so a game left open overnight still catches up.
 */
const REFRESH_MS = 5 * 60 * 1000; // visible-app cadence
const AWAY_MS = 20 * 1000; // shorter trips (e.g. a payment popup) are covered by the pages themselves
const GAME_AWAY_MS = 30 * 60 * 1000; // the game only catches up after a long absence

export function MembershipRefresh() {
  const router = useRouter();
  const pathname = usePathname();
  const isGame = pathname === "/cards" || pathname.startsWith("/cards/");

  useEffect(() => {
    let hiddenAt: number | null = document.visibilityState === "hidden" ? Date.now() : null;
    const awayLimit = isGame ? GAME_AWAY_MS : AWAY_MS;

    // No timed refresh on the game. Everywhere else it runs every 5 minutes while the app is on screen.
    const timer = isGame
      ? null
      : setInterval(() => {
          if (document.visibilityState === "visible") router.refresh();
        }, REFRESH_MS);

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const awayFor = hiddenAt === null ? Infinity : Date.now() - hiddenAt;
      hiddenAt = null;
      if (awayFor >= awayLimit) router.refresh();
    };

    // A page restored from the back/forward cache is not reloaded, and may be a day old.
    const onPageShow = (e: PageTransitionEvent) => {
      // On the game, coming back after a long absence is already handled by the visibility change above.
      if (e.persisted && !isGame) router.refresh();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router, isGame]);

  return null;
}
