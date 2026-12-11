"use client";

import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { CarEditor } from "@/components/cars/CarEditor";

export default function EditCarPage() {
  const { carId } = useParams<{ carId: string }>();
  const router = useRouter();
  const { data: session } = useSession();

  return (
    <div className="min-h-full bg-zinc-50 dark:bg-zinc-950 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <Link data-page-back
          href={`/cars/${carId}`}
          className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back to Car
        </Link>

        {session?.user?.id ? (
          <CarEditor
            mode="edit"
            carId={carId}
            userId={session.user.id}
            onSaved={() => router.push(`/cars/${carId}`)}
            onCancel={() => router.push(`/cars/${carId}`)}
          />
        ) : (
          <p className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">Loading...</p>
        )}
      </div>
    </div>
  );
}
