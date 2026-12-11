/**
 * A tiny in-memory cache that keeps a value for a short time, per server instance. It is for reads that are the same for
 * everyone (or that barely change) and are asked for again and again, where being a few seconds out of date does not matter.
 * Two callers who ask for the same key while it is being read share one read. A failed read is never kept.
 * Server only (each instance has its own copy, and an instance forgets it when it is recycled).
 */
export function createTtlCache<T>(ttlMs: number, maxEntries = 50) {
  const entries = new Map<string, { at: number; value: Promise<T> }>();

  return {
    /** The kept value for `key` when it is fresh, else `load()`'s result (which is then kept). */
    get(key: string, load: () => Promise<T>): Promise<T> {
      const now = Date.now();
      const hit = entries.get(key);
      if (hit && now - hit.at < ttlMs) return hit.value;

      const value = load();
      entries.delete(key);
      entries.set(key, { at: now, value });
      value.catch(() => {
        if (entries.get(key)?.value === value) entries.delete(key);
      });

      // Keep it small: drop the oldest entries first.
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
      return value;
    },
    /** Forget one key, or everything. */
    clear(key?: string) {
      if (key === undefined) entries.clear();
      else entries.delete(key);
    },
  };
}
