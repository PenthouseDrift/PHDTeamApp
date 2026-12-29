import { ABILITIES, abilityDrops, abilityKey, type AbilityCard } from "./car-abilities";
export const inventoryKey = (uid: string) => "tcg:abilities:" + uid;
export function inventoryEntries(counts: Record<string, unknown> | null) {
  return ABILITIES.flatMap(({ id }) =>
    abilityDrops.map(({ tier }) => {
      const card = { id, tier };
      return { ...card, count: Number(counts?.[abilityKey(card)] ?? 0) };
    }),
  )
    .filter((c) => Number.isSafeInteger(c.count) && c.count > 0)
    .sort((a, b) => b.tier - a.tier);
}
export type AbilityStack = AbilityCard & { count: number };

// Compare exact stored JSON without re-encoding the card's arrays in Lua.
export const readAbilityTarget = `local raw=redis.call("GET",KEYS[1])
if not raw then return "" end
return "!"..raw`;
export const consumeAbility = `if redis.call("EXISTS",KEYS[3])==1 or redis.call("GET",KEYS[1])~=ARGV[1] then return -1 end
local count=tonumber(redis.call("HGET",KEYS[2],ARGV[2]) or "0")
if not count or count<1 then return -2 end
redis.call("HINCRBY",KEYS[2],ARGV[2],-1)
redis.call("SET",KEYS[1],ARGV[3])
return count-1`;
