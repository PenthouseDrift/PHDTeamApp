import Link from "next/link";
import { getTodayCheckIns, getSelfCheckInStatus } from "@/actions/admin/checkins";
import { getActiveRentals } from "@/actions/admin/rentals";
import { getCurrentWeekWinnerInfo } from "@/actions/admin/showcase";
import { getActiveShopOrders } from "@/actions/orders";
import { getReservedListings } from "@/actions/marketplace";
import { getReservationContext } from "@/actions/marketplace-reservations";
import { formatGbp } from "@/lib/reserved-display";
import { money } from "@/components/admin/desk/desk-utils";
import { getUnpaidSummary } from "@/actions/admin/unpaid";
import { UnpaidPanel } from "@/components/admin/UnpaidPanel";
import { ShellIcon } from "@/components/new-shell/shell-icons";
import { excludeAdminCheckIns } from "@/lib/checkin-stats";
import { OrdersToCollect } from "@/components/admin/OrdersToCollect";
import { OwnerPayoutsToday } from "@/components/admin/OwnerPayoutsToday";
import { getFacilitatedPayoutReport } from "@/actions/phd-facilitated";

/**
 * "Today" for staff in the new experience, laid out for a desktop screen and working on a phone.
 *
 * It answers, in order: what do I do right now (check someone in), what is the state of play (a row of figures that each jump to
 * their section), and is anything wrong (unpaid, overdue rentals, winner). On a wide screen the work sits in a main column
 * (check-in, alerts, Click & Collect, unpaid) with the money and shortcuts beside it. On a phone the same things stack, and the
 * row of figures at the top jumps straight to each one, so nothing is lost at the bottom of a long page.
 *
 * It has no "next event" panel: the events page covers that, and self check-in (which follows the event times) shows as a status
 * chip in the header.
 *
 * It deliberately skips the full member scan the classic home page does just to
 * show "Total members": that's one SCAN plus three reads per member on every
 * load. Member totals live on the Members page.
 */

/** Server-side snapshot of how many running rentals have passed their end time. */
function countOverdue(rentals: Array<{ sessionEndsAt?: number | null }>): number {
  const now = Date.now();
  return rentals.filter((r) => r.sessionEndsAt && now > r.sessionEndsAt).length;
}

/** "For Sam ×1, Alex ×2" plus any older holds that aren't tied to a member. */
function holdersText(
  reservations: Array<{ holderName?: string; quantity: number }> | undefined,
  totalHeld: number
): string {
  const named = reservations ?? [];
  const namedQty = named.reduce((s, r) => s + r.quantity, 0);
  const parts = named.map((r) => `${r.holderName ?? "Member"} ×${r.quantity}`);
  if (totalHeld > namedQty) parts.push(`no member ×${totalHeld - namedQty}`);
  return parts.length > 0 ? `For ${parts.join(", ")}` : "";
}

export async function NewAdminHome({ isModerator }: { isModerator: boolean }) {
  const [todayCheckIns, activeRentals, selfCheckInOpen, winnerInfo, orders, reserved, reservationCtx, unpaidGroups, payoutReport] = await Promise.all([
    getTodayCheckIns(),
    getActiveRentals(),
    getSelfCheckInStatus(),
    isModerator ? Promise.resolve(null) : getCurrentWeekWinnerInfo(),
    // Admin-gated inside the action; [] for moderators.
    getActiveShopOrders(),
    // Admin-gated too: marketplace items held for a buyer. [] for moderators.
    getReservedListings(),
    // Admin only: who each reservation is held for ({} for moderators).
    getReservationContext(),
    // Every outstanding unpaid check-in, from any event.
    getUnpaidSummary(),
    // Admin only: sold "Facilitated by PHD" items we still owe the original owner for. Null for moderators.
    // A failed read must not take the whole Today screen down, so it just hides the panel.
    isModerator ? Promise.resolve(null) : getFacilitatedPayoutReport().catch(() => null),
  ]);

  const dateLabel = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" }).format(new Date());

  const reservedUnits = reserved.reduce((sum, l) => sum + l.reservedCount, 0);
  const reservedValue = reserved.reduce((sum, l) => sum + l.reservedValue, 0);
  // Admins are auto checked in, so they're left out of the headline count.
  const attendeeCount = (await excludeAdminCheckIns(todayCheckIns)).length;
  const runningRentals = activeRentals.filter((r) => r.status === "active");
  const overdue = countOverdue(runningRentals);
  const unpaidPeople = unpaidGroups.length;
  const unpaidTotal = unpaidGroups.reduce((sum, g) => sum + g.totalOwed, 0);
  const owedToOwners = payoutReport?.outstandingToOwners ?? 0;

  const day = new Date().getDay();
  const winnerDue = !isModerator && (day === 0 || day === 6) && winnerInfo !== null && !winnerInfo.shellId;

  const alerts: Array<{ key: string; icon: string; title: string; desc: string; href: string; urgent: boolean }> = [];
  if (overdue > 0) {
    alerts.push({
      key: "overdue",
      icon: "⏱",
      title: `${overdue} rental${overdue === 1 ? "" : "s"} over time`,
      desc: "These sessions have passed their time limit.",
      href: "/admin/check-in",
      urgent: true,
    });
  }
  if (winnerDue) {
    alerts.push({
      key: "winner",
      icon: "🏆",
      title: "Pick this week's showcase winner",
      desc: day === 0 ? "Last chance before the week resets." : "Voting is closed, so you can choose now.",
      href: "/admin/showcase-winners",
      urgent: day === 0,
    });
  }

  const links: Array<{ href: string; icon: string; title: string; desc: string }> = [
    { href: "/admin/members", icon: "👥", title: "Members", desc: "Look someone up or manage a membership" },
    { href: "/marketplace", icon: "🏷", title: "Mark item as sold", desc: "Open the marketplace" },
  ];
  if (!isModerator) links.push({ href: "/admin/activity", icon: "📊", title: "Reports", desc: "Revenue, activity and history" });

  // The row of figures. Each one opens the page where that work is done.
  const tiles: Array<{ label: string; value: string | number; sub?: string; tone: string; href: string }> = [
    { label: "Checked in", value: attendeeCount, sub: "today", tone: "text-emerald-600 dark:text-emerald-400", href: "/admin/check-in" },
    {
      label: "Rentals running",
      value: runningRentals.length,
      sub: overdue > 0 ? `${overdue} over time` : undefined,
      tone: overdue > 0 ? "text-red-600 dark:text-red-400" : "text-blue-600 dark:text-blue-400",
      href: "/admin/check-in",
    },
    {
      label: "Unpaid",
      value: unpaidPeople,
      sub: unpaidPeople > 0 ? `${money(unpaidTotal)} owed` : undefined,
      tone: unpaidPeople > 0 ? "text-red-600 dark:text-red-400" : "text-zinc-400",
      href: "/admin/activity/log",
    },
  ];
  if (!isModerator) {
    tiles.push(
      { label: "To collect", value: orders.length, sub: "orders", tone: orders.length > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-400", href: "/admin/click-collect" },
      { label: "Reserved", value: reservedUnits, sub: reservedUnits > 0 ? `${formatGbp(reservedValue)} held` : undefined, tone: reservedUnits > 0 ? "text-amber-600 dark:text-amber-400" : "text-zinc-400", href: "/admin/click-collect" },
      {
        label: "Owed to owners",
        value: formatGbp(owedToOwners),
        tone: owedToOwners > 0 ? "text-indigo-600 dark:text-indigo-400" : "text-zinc-400",
        href: "/admin/facilitated-sales",
      }
    );
  }
  const wideGrid = tiles.length > 3 ? "lg:grid-cols-6" : "lg:grid-cols-3";
  const bothLists = orders.length > 0 && reserved.length > 0;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-4 sm:px-6 lg:px-8 lg:py-6">
      {/* Header: the day, and whether members can check themselves in */}
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-100 lg:text-3xl">Today</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">{dateLabel}</p>
        </div>
        <p
          className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
          title="Member self check-in follows the event times"
        >
          <span className={`h-2.5 w-2.5 rounded-full ${selfCheckInOpen ? "bg-emerald-500" : "bg-zinc-400"}`} aria-hidden />
          Self check-in is {selfCheckInOpen ? "open" : "closed"}
        </p>
      </header>

      {/* The state of play: figures that jump to their section */}
      <dl className={`grid grid-cols-2 gap-2.5 sm:grid-cols-3 ${wideGrid}`}>
        {tiles.map((t) => (
          // A tile with an href is a link: the anchor stretches over the whole tile, and the dd/dt stay direct children of the div
          // so the <dl> markup remains valid.
          <div
            key={t.label}
            className={`relative rounded-xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 ${
              t.href ? "transition-colors hover:border-emerald-400 dark:hover:border-emerald-500" : ""
            }`}
          >
            <dd className={`text-2xl font-black leading-none lg:text-3xl ${t.tone}`}>{t.value}</dd>
            <dt className="mt-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              <Link href={t.href} className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-emerald-500">
                {t.label}
              </Link>
            </dt>
            {t.sub && <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-500 dark:text-zinc-400">{t.sub}</p>}
          </div>
        ))}
      </dl>

      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        {/* Main column */}
        <div className="space-y-5 lg:col-span-8">
          <Link
            href="/admin/check-in"
            className="flex min-h-20 items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 p-5 text-white shadow-md transition-all hover:from-emerald-500 hover:to-emerald-400 active:scale-[0.99] lg:min-h-24 lg:p-6"
          >
            <span>
              <span className="block text-xl font-black lg:text-2xl">Check someone in</span>
              <span className="block text-sm font-medium text-emerald-50/90">Search, tap, done</span>
            </span>
            <span className="text-3xl" aria-hidden>
              →
            </span>
          </Link>

          {/* On a phone the shortcuts are a row of buttons here; on a wide screen they are a list beside the page. */}
          <nav aria-label="Shortcuts" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-zinc-200 bg-white px-4 text-sm font-bold text-zinc-800 shadow-sm transition-colors hover:border-amber-400/60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <span aria-hidden>{l.icon}</span>
                {l.title}
              </Link>
            ))}
          </nav>

          {/* Is anything wrong */}
          {alerts.length > 0 && (
            <section aria-label="Needs attention" className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Needs attention</h2>
              <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {alerts.map((a) => (
                  <Link
                    key={a.key}
                    href={a.href}
                    className={`flex items-center gap-3 rounded-xl border p-3.5 transition-colors ${
                      a.urgent ? "border-red-500/40 bg-red-500/10 hover:bg-red-500/15" : "border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15"
                    }`}
                  >
                    <span className="text-2xl" aria-hidden>
                      {a.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-zinc-900 dark:text-zinc-100">{a.title}</span>
                      <span className="block text-xs text-zinc-600 dark:text-zinc-400">{a.desc}</span>
                    </span>
                    <span aria-hidden className="text-zinc-400">
                      →
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Click & Collect: orders waiting to be handed over and items held for a buyer. */}
          {!isModerator && (
            <section
              id="collect"
              aria-label="Click and Collect"
              className="scroll-mt-4 overflow-hidden rounded-2xl border border-emerald-300/70 bg-white shadow-sm dark:border-emerald-500/30 dark:bg-zinc-900"
            >
              <Link
                href="/admin/click-collect"
                className="flex items-center gap-3 border-b border-emerald-100 bg-emerald-50/70 px-4 py-3.5 transition-colors hover:bg-emerald-50 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/15"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <ShellIcon name="basket" className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black text-zinc-900 dark:text-zinc-100">Click &amp; Collect</span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                    {orders.length === 0 && reservedUnits === 0 ? "Nothing waiting" : "Orders and reserved items"}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-bold text-emerald-700 dark:text-emerald-400">Open →</span>
              </Link>

              <div className="space-y-4 p-4">
                <div className={bothLists ? "grid gap-5 lg:grid-cols-2" : "space-y-4"}>
                  <OrdersToCollect orders={orders} />
                  {reserved.length > 0 && (
                    <div>
                      <h3 className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-xs font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                        <span>Reserved items</span>
                        <span className="text-emerald-700 dark:text-emerald-400">{formatGbp(reservedValue)} total value</span>
                      </h3>
                      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {reserved.slice(0, 10).map((l) => {
                          const holders = holdersText(reservationCtx.all[l.listingId], l.reservedCount);
                          return (
                            <li key={l.listingId}>
                              {/* The whole row opens the item in the marketplace. */}
                              <Link
                                href={`/marketplace/${l.listingId}`}
                                className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:hover:bg-zinc-800/60"
                              >
                                <span className="min-w-0">
                                  <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{l.title}</span>
                                  {holders && <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{holders}</span>}
                                </span>
                                <span className="flex shrink-0 items-center gap-2">
                                  <span className="flex flex-col items-end gap-0.5">
                                    <span
                                      className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                                      aria-label={`${l.reservedCount} reserved`}
                                    >
                                      ×{l.reservedCount}
                                    </span>
                                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">{formatGbp(l.reservedValue)}</span>
                                  </span>
                                  <span aria-hidden className="text-zinc-400">
                                    →
                                  </span>
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                      {reserved.length > 10 && <p className="pt-1 text-xs text-zinc-500 dark:text-zinc-400">+ {reserved.length - 10} more</p>}
                    </div>
                  )}
                </div>
                {orders.length === 0 && reserved.length === 0 && (
                  <p className="text-center text-sm text-zinc-500 dark:text-zinc-400">No orders to hand over and nothing on hold.</p>
                )}
              </div>

              {/* Second destination: the marketplace itself (browse, mark items as sold). */}
              <Link
                href="/marketplace"
                className="flex min-h-12 items-center justify-between gap-2 border-t border-zinc-100 px-4 text-sm font-bold text-teal-700 transition-colors hover:bg-teal-50 dark:border-zinc-800 dark:text-teal-300 dark:hover:bg-teal-500/10"
              >
                <span className="flex items-center gap-2.5">
                  <ShellIcon name="market" className="h-5 w-5" />
                  Open the marketplace
                </span>
                <span aria-hidden>→</span>
              </Link>
            </section>
          )}

          {/* People who checked in without paying (any event). Hidden when nobody owes. */}
          <div id="unpaid" className="scroll-mt-4 empty:hidden">
            <UnpaidPanel groups={unpaidGroups} />
          </div>
        </div>

        {/* Side column: the money we owe, and shortcuts. It stays in view while the main column scrolls on a wide screen. */}
        <aside className="space-y-5 lg:sticky lg:top-4 lg:col-span-4">
          {!isModerator && (
            <div id="payouts" className="scroll-mt-4 empty:hidden">
              <OwnerPayoutsToday report={payoutReport} />
            </div>
          )}

          <section aria-label="Shortcuts" className="hidden space-y-2 lg:block">
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Shortcuts</h2>
            <div className="grid gap-2">
              {links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className="flex min-h-16 items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3.5 shadow-sm transition-colors hover:border-amber-400/60 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-xl dark:bg-zinc-800" aria-hidden>
                    {l.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-zinc-900 dark:text-zinc-100">{l.title}</span>
                    <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{l.desc}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
