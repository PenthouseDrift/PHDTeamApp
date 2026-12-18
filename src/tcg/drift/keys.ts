/**
 * Drift Run's Redis keys. Kept on their own (no server-only imports) so the card transfer code can clear a card's Drift Run
 * progress when it changes hands.
 *
 *   tcg:drift:player:<userId>   hash: dCredits, earned, runs, best
 *   tcg:drift:cars:<userId>     hash: card id -> that car's progress (JSON: xp, build, parts)
 *   tcg:drift:run:<userId>      the run in progress (JSON, expires)
 *
 * A car's progress belongs to the card for its current owner: when a card is traded, gifted or sold, its entry is removed from
 * both the old and the new owner's hash, so it starts fresh.
 */
export const driftPlayerKey = (userId: string) => `tcg:drift:player:${userId}`;
export const driftCarsKey = (userId: string) => `tcg:drift:cars:${userId}`;
export const driftRunKey = (userId: string) => `tcg:drift:run:${userId}`;
