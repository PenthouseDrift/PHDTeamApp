"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { CarEditor } from "@/components/cars/CarEditor";

export default function NewCarPage() {
  const router = useRouter();
  const { data: session } = useSession();

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Back to garage */}
        <Link data-page-back
          href="/cars"
          className="inline-flex items-center gap-1 text-sm font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <span>←</span> My Cars
        </Link>

        {session?.user?.id ? (
          <CarEditor
            mode="create"
            userId={session.user.id}
            onSaved={() => {
              router.refresh();
              router.push("/cars");
            }}
            onCancel={() => router.push("/cars")}
          />
        ) : (
          <p className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">Loading...</p>
        )}
      </div>
    </div>
  );
}
