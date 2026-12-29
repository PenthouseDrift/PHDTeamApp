import { loadBattlePassConfig } from "@/tcg/battle-pass/store";
import Link from "next/link";
import Image from "next/image";
import { auth } from "@/lib/auth";
import { getMemberHash } from "@/lib/dashboard-pref";
import { getCurrentWeekWinnerInfo } from "@/actions/admin/showcase";
import { Directory } from "./Directory";
import { memberDirectory } from "@/lib/directory";
import { ClassicSwitchRow, QrRow, ShareRow, SignOutRow } from "@/components/new-shell/MenuActions";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://app.penthousedrift.com").replace(/\/$/, "");

export async function MemberDirectory({ classic = false }: { classic?: boolean }) {
  const session = await auth();
  if (!session?.user) return null;

  const user = session.user;
  const isAdmin = user.role === "admin";

  const [memberData, winnerInfo, pass] = await Promise.all([
    getMemberHash(user.id),
    isAdmin ? getCurrentWeekWinnerInfo() : Promise.resolve(null),
    loadBattlePassConfig(),
  ]);

  const nickname = ((memberData?.nickname as string) || "").trim();
  const avatar = (memberData?.customAvatar as string) || user.image || null;
  const displayName = nickname || user.name || "Member";
  const day = new Date().getDay();
  const winnerPending = isAdmin && (day === 0 || day === 6) && Boolean(winnerInfo && !winnerInfo.shellId);

  const roleLabel =
    user.role === "admin"
      ? "Admin"
      : user.role === "moderator"
        ? "Moderator"
        : user.role === "asbo-rc"
          ? "ASBO-RC partner"
          : "Member";

  return (
    <div className="min-h-full bg-zinc-50 px-4 py-6 dark:bg-zinc-950 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <Link
          href="/profile"
          className="flex items-center gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800/50"
        >
          {avatar ? (
            <Image
              src={avatar}
              alt=""
              width={56}
              height={56}
              className="h-14 w-14 rounded-full object-cover ring-2 ring-zinc-200 dark:ring-zinc-700"
            />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-500 text-lg font-bold text-white">
              {displayName.slice(0, 2).toUpperCase()}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg font-bold text-zinc-900 dark:text-zinc-100">{displayName}</span>
            <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{user.email}</span>
            <span className="mt-1 inline-block rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold uppercase text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              {roleLabel}
            </span>
          </span>
          <span className="shrink-0 text-xs font-semibold text-amber-600 dark:text-amber-400">Edit</span>
        </Link>

        <Directory sections={memberDirectory(user.role, classic, winnerPending, pass.enabled)} />
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">App</h2>
          <div className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            <QrRow userId={user.id} />
            <ShareRow url={APP_URL} />
            {!classic && <ClassicSwitchRow />}
            <SignOutRow />
          </div>
        </section>
      </div>
    </div>
  );
}
