"use client";

/**
 * A slim strip on the game's Home page: the best Pit Lane Rush run set today by anyone, and a button to go and beat it. The page
 * sends the score with everything else it loads, so the strip needs no request of its own.
 */
export function RushTodayStrip({ top, onPlay }: { top: { name: string; gates: number } | null; onPlay: () => void }) {
  return (
    <section
      aria-label="Pit Lane Rush top score today"
      className="gx-fade-up flex items-center gap-3 rounded-2xl border border-rose-500/40 bg-gradient-to-r from-rose-950/70 via-zinc-950 to-black p-2.5 text-white shadow-[0_0_24px_rgba(244,63,94,0.12)]"
    >
      <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-2xl">
        🏎️
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-rose-300">Pit Lane Rush · top score today</p>
        {top ? (
          <p className="truncate text-sm text-zinc-200">
            <strong className="text-lg font-black text-white tabular-nums">{top.gates}</strong> gates by{" "}
            <strong className="font-bold text-amber-300">{top.name}</strong>
          </p>
        ) : (
          <p className="truncate text-sm text-zinc-300">Nobody has set a score yet. Be the first!</p>
        )}
      </div>
      <button
        type="button"
        onClick={onPlay}
        className="gx-tap inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-rose-500 px-3.5 text-xs font-black uppercase tracking-wider text-black transition hover:bg-rose-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      >
        {top ? "Beat it" : "Play"} <span aria-hidden className="ml-1">→</span>
      </button>
    </section>
  );
}
