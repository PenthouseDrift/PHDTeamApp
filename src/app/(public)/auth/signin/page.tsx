import Image from "next/image";
import { TrackLines } from "@/components/new-shell/TrackLines";
import { headers } from "next/headers";
import { signIn } from "@/lib/auth";
import { isDriftClashHost } from "@/lib/app-host";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  // On the game-only host this is the Drift Clash sign-in and lands in the game.
  const h = await headers();
  const driftClash = isDriftClashHost(h.get("x-forwarded-host") ?? h.get("host"));
  return (
    <div className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden bg-zinc-950 px-5 py-10">
      <TrackLines />
      <div className="bg-white dark:bg-zinc-900 rounded-2xl p-8 w-full max-w-md shadow-lg border border-zinc-200 dark:border-zinc-800">
        <div className="flex justify-center mb-6">
          <Image unoptimized width={64} height={64} src="/icons/icon-192.png" alt={driftClash ? "Drift Clash" : "Penthouse Drift"} className="size-16 rounded-2xl" />
        </div>
        <h1 className="mb-2 text-center text-2xl font-black italic uppercase tracking-tight text-zinc-950 dark:text-white">
          {driftClash ? "Drift" : "Penthouse "} <span className="text-amber-600 dark:text-amber-400">{driftClash ? "Clash" : "Drift"}</span>
        </h1>
        <p className="mb-6 text-center text-sm text-zinc-600 dark:text-zinc-300">
          {driftClash ? "Sign in to play Drift Clash" : "Sign in to access the track"}
        </p>

        <SignInContent searchParams={searchParams} redirectTo={driftClash ? "/cards" : "/dashboard"} />
      </div>
    </div>
  );
}

async function SignInContent({
  searchParams,
  redirectTo,
}: {
  searchParams: Promise<{ error?: string }>;
  redirectTo: string;
}) {
  const params = await searchParams;

  return (
    <>
      {params?.error && (
        <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 rounded-lg p-3 mb-6 text-sm text-center">
          Sign-in could not be completed. Please try again.
        </div>
      )}

      <form
        action={async () => {
          "use server";
          await signIn("google", { redirectTo });
        }}
      >
        <button
          type="submit"
          className="w-full flex items-center justify-center gap-3 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-bold py-3.5 px-4 rounded-xl hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors shadow-sm"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24">
            <path
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              fill="#4285F4"
            />
            <path
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              fill="#34A853"
            />
            <path
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              fill="#FBBC05"
            />
            <path
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              fill="#EA4335"
            />
          </svg>
          Sign in with Google
        </button>
      </form>
    </>
  );
}
