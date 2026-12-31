import { redis } from "@/lib/redis";

// Credit and mark the checkout in one operation. The webhook, return page,
// widget and cron may all arrive together. Never overwrite the other balance.
const creditOnce = `
  local existing = redis.call("GET", KEYS[1])
  if existing then return existing end
  redis.call("HINCRBY", KEYS[2], ARGV[1], ARGV[2])
  redis.call("HSET", KEYS[2], "userId", ARGV[3], "updatedAt", ARGV[4])
  redis.call("SET", KEYS[1], "credited", "EX", 2592000)
  return "new"
`;

export async function creditWalletPayment(
  checkoutId: string,
  memberId: string,
  item: "daypass" | "rental",
  quantity: number,
  afterCredit: () => Promise<boolean>,
): Promise<boolean> {
  const key = `payment:processed:${checkoutId}`;
  let state = await redis.eval<(string | number)[], string>(creditOnce, [key, `wallet:${memberId}`], [
    item === "daypass" ? "dayPasses" : "rentalHours", quantity, memberId, Date.now(),
  ]);
  if (state === "new") {
    const checkedIn = await afterCredit();
    await redis.set(key, checkedIn ? "checked-in" : "wallet", { ex: 86400 * 30 });
    return checkedIn;
  }
  // Give the winning request time to finish before the buyer sees the result.
  // If it stopped after crediting, leave the pass available for manual use.
  for (const delay of [150, 350, 750, 1500]) {
    if (state !== "credited") break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    state = await redis.get<string>(key) ?? "";
  }
  return state === "checked-in";
}

export async function clearBuyerCheckout(userId: string, checkoutId: string, item: string) {
  const prefix = item === "daypass" || item === "rental" ? "pending_wallet_checkout"
    : item === "pcredits" ? "pending_pcredits_checkout" : "pending_checkout";
  await redis.eval(
    'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) end return 0',
    [`${prefix}:${userId}`], [checkoutId],
  );
}
