export default function ProtectedLoading() {
  return (
    <div role="status" className="mx-auto w-full max-w-6xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <span className="sr-only">Loading page…</span>
      <div aria-hidden="true" className="space-y-5 motion-safe:animate-pulse">
        <div className="h-8 w-2/5 max-w-56 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-12 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70" />
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1, 2, 3].map(index => (
            <div key={index} className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="h-6 w-1/2 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-4 rounded bg-zinc-100 dark:bg-zinc-800" />
              <div className="h-4 w-3/4 rounded bg-zinc-100 dark:bg-zinc-800" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
