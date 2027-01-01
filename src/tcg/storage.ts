import { redis } from "@/lib/redis";
import { sanitizeFullArtCard, type FullArtCardData } from "@/lib/full-art-card";
import {
  CREW_CARD_SET,
  DEBUFF_CARD_SET,
  UK_TRACK_CARD_SET,
  type CrewCardDefinition,
  type DebuffCardDefinition,
  type TrackCardDefinition,
} from "@/lib/crew-cards";
import { fullArtCardKey } from "@/lib/member-card-store";
import {
  STANDARD_PACK_ID,
  applyVariant,
  bonusIsActive,
  bonusPullCard,
  entryOverallPct,
  effectivePcts,
  packExtraCounts,
  packNeedsGeneration,
  type PackConfig,
  MAX_CARDS_PER_PACK,
} from "@/lib/pack-config";
import { entryRefs, loadAllPackConfigs, loadPackConfig, loadRuntimeFor } from "@/lib/pack-config-store";
import { ALL_TIERS, type PackStyle } from "@/lib/pack-styles";
import { presetById } from "@/lib/art-presets";
import { loadPackStyles } from "@/lib/pack-styles-store";
import { RARITY_RANK, type MemberCard } from "@/lib/card-roll";
import { CUSTOM_BUNDLE_ID, DEFAULT_STANDARD_PACK_PRICE, MAX_CUSTOM_BUNDLES, P_CREDIT_BUNDLES, describeBundle, isOnSale } from "./config";
import type {
  PCreditBundle,
  TcgCustomPack,
  TcgCustomPackCardEntry,
  TcgCustomPackWithCards,
  TcgMarketListing,
  TcgStoreConfig,
} from "./types";

/**
 * Penthouse TCG — Redis Storage Layer
 *
 * Keys:
 *   member:<userId> (field: pCredits) — Member's P-Credits balance
 *   tcg:market:listing:<id>           — JSON of TcgMarketListing
 *   tcg:market:active                 — Sorted set of active listing IDs (score = createdAt)
 *   tcg:market:bycard                 — Hash mapping cardId -> listingId
 *   tcg:market:lock:<id>              — Short-lived mutex preventing concurrent buys/cancels
 *   tcg:store:config                  — JSON of TcgStoreConfig (standardPackPrice, etc.)
 *   tcg:pack:<id>                     — JSON of TcgCustomPack
 *   tcg:packs:index                   — Sorted set of custom pack IDs (score = createdAt)
 */

const P_CREDITS_FIELD = "pCredits";
const memberKey = (userId: string) => `member:${userId}`;

export const tcgMarketListingKey = (listingId: string) => `tcg:market:listing:${listingId}`;
export const TCG_MARKET_ACTIVE_KEY = "tcg:market:active";
export const TCG_MARKET_BY_CARD_KEY = "tcg:market:bycard";
export const tcgMarketLockKey = (id: string) => `tcg:market:lock:${id}`;

export const TCG_STORE_CONFIG_KEY = "tcg:store:config";
export const TCG_CLASH_CARDS_CONFIG_KEY = "tcg:clash:cards:config";
export const tcgCustomPackKey = (packId: string) => `tcg:pack:${packId}`;
export const TCG_CUSTOM_PACKS_INDEX_KEY = "tcg:packs:index";

export interface ClashGameCardsConfig {
  crewCards: CrewCardDefinition[];
  debuffCards: DebuffCardDefinition[];
  trackCards: TrackCardDefinition[];
  updatedAt?: number;
}

// ── P-Credits Ledger ────────────────────────────────────────────────────────

/** Read a member's current P-Credits balance. */
export async function getPCredits(userId: string): Promise<number> {
  if (!userId) return 0;
  const raw = await redis.hget(memberKey(userId), P_CREDITS_FIELD);
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Add P-Credits to a member's balance. Returns the new balance. */
export async function grantPCredits(userId: string, amount: number): Promise<number> {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (!userId || n <= 0) return getPCredits(userId);
  const next = await redis.hincrby(memberKey(userId), P_CREDITS_FIELD, n);
  return Math.max(0, next);
}

/**
 * Atomically spend P-Credits from a member's balance.
 * If the member doesn't have enough P-Credits, rolls back the deduction immediately
 * and returns `{ ok: false, balance }`.
 */
export async function spendPCredits(
  userId: string,
  amount: number
): Promise<{ ok: boolean; balance: number }> {
  const cost = Math.max(0, Math.floor(Number(amount) || 0));
  if (!userId) return { ok: false, balance: 0 };
  if (cost === 0) return { ok: true, balance: await getPCredits(userId) };

  const after = await redis.hincrby(memberKey(userId), P_CREDITS_FIELD, -cost);
  if (after < 0) {
    const restored = await redis.hincrby(memberKey(userId), P_CREDITS_FIELD, cost);
    return { ok: false, balance: Math.max(0, restored) };
  }
  return { ok: true, balance: after };
}

/**
 * Atomically transfer P-Credits from buyer to seller.
 */
export async function transferPCredits(
  fromUserId: string,
  toUserId: string,
  amount: number
): Promise<{ ok: boolean; buyerBalance: number }> {
  const spent = await spendPCredits(fromUserId, amount);
  if (!spent.ok) return { ok: false, buyerBalance: spent.balance };
  await grantPCredits(toUserId, amount);
  return { ok: true, buyerBalance: spent.balance };
}

// ── Marketplace Storage ─────────────────────────────────────────────────────

export function parseMarketListing(raw: unknown): TcgMarketListing | null {
  try {
    const val = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!val || typeof val !== "object") return null;
    const l = val as TcgMarketListing;
    if (
      typeof l.id !== "string" ||
      typeof l.cardId !== "string" ||
      typeof l.sellerId !== "string" ||
      typeof l.price !== "number" ||
      !l.card
    ) {
      return null;
    }
    return l;
  } catch {
    return null;
  }
}

/** Return the active listing ID for a card, or null if not listed. */
export async function getListingIdForCard(cardId: string): Promise<string | null> {
  if (!cardId) return null;
  const id = await redis.hget<string>(TCG_MARKET_BY_CARD_KEY, cardId);
  return id ? String(id) : null;
}

/** Remove a marketplace listing and clean up its indices. */
export async function removeMarketListingRecord(listingId: string, cardId?: string): Promise<void> {
  let resolvedCardId = cardId;
  if (!resolvedCardId) {
    const existing = parseMarketListing(await redis.get(tcgMarketListingKey(listingId)));
    resolvedCardId = existing?.cardId;
  }
  const tx = redis.multi().del(tcgMarketListingKey(listingId)).zrem(TCG_MARKET_ACTIVE_KEY, listingId);
  if (resolvedCardId) {
    tx.hdel(TCG_MARKET_BY_CARD_KEY, resolvedCardId);
  }
  await tx.exec();
}

/** The navigation badge needs no card data. Keep the same cap as the market tab. */
export async function marketOverview(open: boolean) {
  if (!open) return { count: Math.min(200, await redis.zcard(TCG_MARKET_ACTIVE_KEY)), rows: null };
  const rows = await listActiveMarketListings();
  return { count: rows.length, rows };
}

/** List all active marketplace listings, newest first. */
export async function listActiveMarketListings(limit = 200): Promise<TcgMarketListing[]> {
  const ids = (await redis.zrange(TCG_MARKET_ACTIVE_KEY, 0, limit - 1, { rev: true })) as string[];
  if (!ids || ids.length === 0) return [];
  const rows = await redis.mget(...ids.map((id) => tcgMarketListingKey(String(id))));
  const out: TcgMarketListing[] = [];
  for (let i = 0; i < ids.length; i++) {
    const parsed = parseMarketListing(rows[i]);
    if (parsed) {
      out.push(parsed);
    } else {
      // Clean up stale index entry
      await redis.zrem(TCG_MARKET_ACTIVE_KEY, String(ids[i])).catch(() => {});
    }
  }
  return out;
}

/** Attach `listingId` and `listedPrice` to any cards currently listed on the Marketplace. */
export async function attachListingStateToCards(cards: MemberCard[]): Promise<MemberCard[]> {
  if (cards.length === 0) return cards;
  // Only this member's cards are looked up, not the whole table of everything listed on the Marketplace.
  const byCard =
    (await redis.hmget<Record<string, string | null>>(
      TCG_MARKET_BY_CARD_KEY,
      ...cards.map((c) => c.id)
    )) ?? {};
  const listedCardIds = cards.filter((c) => Boolean(byCard[c.id])).map((c) => c.id);
  if (listedCardIds.length === 0) return cards;

  const listingIds = listedCardIds.map((cId) => String(byCard[cId]));
  const rows = await redis.mget(...listingIds.map((lId) => tcgMarketListingKey(lId)));
  const priceByCardId = new Map<string, { listingId: string; price: number }>();

  for (let i = 0; i < listingIds.length; i++) {
    const parsed = parseMarketListing(rows[i]);
    if (parsed) {
      priceByCardId.set(parsed.cardId, { listingId: parsed.id, price: parsed.price });
    }
  }

  return cards.map((c) => {
    const info = priceByCardId.get(c.id);
    return info ? { ...c, listingId: info.listingId, listedPrice: info.price } : c;
  });
}

// ── Pack Store & Custom Packs Storage ───────────────────────────────────────

function sanitizePCreditBundles(rawBundles: unknown): PCreditBundle[] {
  if (!Array.isArray(rawBundles) || rawBundles.length === 0) {
    return P_CREDIT_BUNDLES.map((b) => ({ ...b }));
  }
  const byId = new Map<string, Partial<PCreditBundle>>();
  for (const item of rawBundles) {
    if (item && typeof item === "object" && typeof (item as PCreditBundle).id === "string") {
      byId.set((item as PCreditBundle).id, item as Partial<PCreditBundle>);
    }
  }
  const builtIn = P_CREDIT_BUNDLES.map((def) => {
    const custom = byId.get(def.id);
    if (!custom) return { ...def };
    const pCredits = Math.max(10, Math.min(1_000_000, Math.round(Number(custom.pCredits) || def.pCredits)));
    const priceGbpRaw = Number(custom.priceGbp);
    const priceGbp =
      Number.isFinite(priceGbpRaw) && priceGbpRaw >= 0.5
        ? Math.round(priceGbpRaw * 100) / 100
        : def.priceGbp;
    const saleRaw =
      custom.salePriceGbp !== null && custom.salePriceGbp !== undefined && String(custom.salePriceGbp) !== ""
        ? Number(custom.salePriceGbp)
        : null;
    const salePriceGbp =
      saleRaw !== null && Number.isFinite(saleRaw) && saleRaw >= 0.5 && saleRaw < priceGbp
        ? Math.round(saleRaw * 100) / 100
        : null;
    return {
      id: def.id,
      name: typeof custom.name === "string" && custom.name.trim() ? custom.name.trim().slice(0, 40) : def.name,
      pCredits,
      priceGbp,
      salePriceGbp,
      badge: typeof custom.badge === "string" ? custom.badge.trim().slice(0, 24) || undefined : def.badge,
      // The built-in text names the default amount, so unless the admin wrote their own, it follows the amount actually sold.
      description:
        typeof custom.description === "string" && custom.description.trim() && custom.description.trim() !== def.description
          ? custom.description.trim().slice(0, 140)
          : describeBundle(def, pCredits),
    };
  });
  // Bundles the admin added: kept in the order they were saved, after the built-in ones. One that is missing a name or a usable
  // amount or price is dropped rather than guessed at.
  const added: PCreditBundle[] = [];
  for (const item of rawBundles) {
    if (added.length >= MAX_CUSTOM_BUNDLES) break;
    const c = (item && typeof item === "object" ? item : {}) as Partial<PCreditBundle>;
    const id = typeof c.id === "string" ? c.id : "";
    if (!CUSTOM_BUNDLE_ID.test(id) || added.some((x) => x.id === id)) continue;
    const name = typeof c.name === "string" ? c.name.trim().slice(0, 40) : "";
    const pCredits = Math.round(Number(c.pCredits));
    const priceGbp = Math.round(Number(c.priceGbp) * 100) / 100;
    if (!name || !Number.isFinite(pCredits) || pCredits < 10 || pCredits > 1_000_000) continue;
    if (!Number.isFinite(priceGbp) || priceGbp < 0.5) continue;
    const saleRaw = c.salePriceGbp !== null && c.salePriceGbp !== undefined && String(c.salePriceGbp) !== "" ? Number(c.salePriceGbp) : null;
    const salePriceGbp = saleRaw !== null && Number.isFinite(saleRaw) && saleRaw >= 0.5 && saleRaw < priceGbp ? Math.round(saleRaw * 100) / 100 : null;
    const badge = typeof c.badge === "string" ? c.badge.trim().slice(0, 24) || undefined : undefined;
    const description =
      typeof c.description === "string" && c.description.trim()
        ? c.description.trim().slice(0, 140)
        : `${pCredits.toLocaleString("en-GB")} P-Credits.`;
    added.push({ id, name, pCredits, priceGbp, salePriceGbp, ...(badge ? { badge } : {}), description });
  }
  return [...builtIn, ...added];
}

export async function getTcgStoreConfig(): Promise<TcgStoreConfig> {
  try {
    const raw = await redis.get(TCG_STORE_CONFIG_KEY);
    if (!raw) {
      return {
        standardPackPrice: DEFAULT_STANDARD_PACK_PRICE,
        standardPackSalePrice: null,
        standardPackEnabled: true,
        pCreditBundles: P_CREDIT_BUNDLES.map((b) => ({ ...b })),
        updatedAt: 0,
      };
    }
    const parsed = typeof raw === "string" ? JSON.parse(raw) : (raw as Partial<TcgStoreConfig>);
    const price = Number(parsed?.standardPackPrice);
    const standardPackPrice =
      Number.isFinite(price) && price >= 1 ? Math.floor(price) : DEFAULT_STANDARD_PACK_PRICE;
    const saleRaw =
      parsed?.standardPackSalePrice !== null && parsed?.standardPackSalePrice !== undefined
        ? Math.floor(Number(parsed.standardPackSalePrice))
        : null;
    const standardPackSalePrice = isOnSale(standardPackPrice, saleRaw) ? saleRaw : null;

    return {
      standardPackPrice,
      standardPackSalePrice,
      // Only an explicit "no" removes it; a config saved before this existed still sells the Standard Pack.
      standardPackEnabled: parsed?.standardPackEnabled !== false,
      pCreditBundles: sanitizePCreditBundles(parsed?.pCreditBundles),
      updatedAt: Number(parsed?.updatedAt) || 0,
    };
  } catch {
    return {
      standardPackPrice: DEFAULT_STANDARD_PACK_PRICE,
      standardPackSalePrice: null,
      standardPackEnabled: true,
      pCreditBundles: P_CREDIT_BUNDLES.map((b) => ({ ...b })),
      updatedAt: 0,
    };
  }
}

export async function setTcgStoreConfig(config: Partial<TcgStoreConfig>): Promise<TcgStoreConfig> {
  const current = await getTcgStoreConfig();
  const standardPackPrice =
    config.standardPackPrice !== undefined
      ? Math.max(1, Math.floor(Number(config.standardPackPrice) || DEFAULT_STANDARD_PACK_PRICE))
      : current.standardPackPrice;

  const rawSale =
    config.standardPackSalePrice !== undefined
      ? config.standardPackSalePrice === null
        ? null
        : Math.floor(Number(config.standardPackSalePrice))
      : current.standardPackSalePrice;

  const standardPackSalePrice = isOnSale(standardPackPrice, rawSale) ? rawSale : null;

  const pCreditBundles =
    config.pCreditBundles !== undefined
      ? sanitizePCreditBundles(config.pCreditBundles)
      : current.pCreditBundles;

  const standardPackEnabled = config.standardPackEnabled !== undefined ? config.standardPackEnabled !== false : current.standardPackEnabled !== false;

  const next: TcgStoreConfig = {
    standardPackPrice,
    standardPackSalePrice,
    standardPackEnabled,
    pCreditBundles,
    updatedAt: Date.now(),
  };
  await redis.set(TCG_STORE_CONFIG_KEY, JSON.stringify(next));
  return next;
}

/**
 * Whether the Standard Pack is being sold. True unless an admin has removed it. If the setting can't be read it stays on, so a
 * Redis hiccup never takes the pack away from members.
 */
export async function isStandardPackInShop(): Promise<boolean> {
  try {
    return (await getTcgStoreConfig()).standardPackEnabled !== false;
  } catch {
    return true;
  }
}

export function parseCustomPack(raw: unknown): TcgCustomPack | null {
  try {
    const val = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!val || typeof val !== "object") return null;
    const p = val as TcgCustomPack;
    if (typeof p.id !== "string" || typeof p.name !== "string") return null;
    const cards: TcgCustomPackCardEntry[] = Array.isArray(p.cards)
      ? p.cards
          .map((c) => ({
            cardId: String(c?.cardId || "").trim(),
            weight: Math.max(1, Math.min(100, Math.round(Number(c?.weight) || 10))),
          }))
          .filter((c) => Boolean(c.cardId))
      : [];
    const price = Math.max(1, Math.floor(Number(p.price) || DEFAULT_STANDARD_PACK_PRICE));
    const saleRaw =
      p.salePrice !== null && p.salePrice !== undefined && String(p.salePrice) !== ""
        ? Math.floor(Number(p.salePrice))
        : null;
    const salePrice = isOnSale(price, saleRaw) ? saleRaw : null;

    return {
      id: p.id,
      name: p.name.trim(),
      description: typeof p.description === "string" ? p.description.trim() : "",
      price,
      salePrice,
      status: p.status === "live" ? "live" : "draft",
      // Only an explicit "no" turns buying off; packs saved before this existed stay purchasable.
      purchasable: p.purchasable !== false,
      allowCardCredits: p.allowCardCredits !== false,
      cardsPerPack: Math.max(1, Math.min(MAX_CARDS_PER_PACK, Math.floor(Number(p.cardsPerPack) || 1))),
      cards,
      createdAt: Number(p.createdAt) || Date.now(),
      updatedAt: Number(p.updatedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}

/** Hydrate a list of custom packs with their actual `FullArtCardData` set list records. */
export async function hydrateCustomPacks(packs: TcgCustomPack[]): Promise<TcgCustomPackWithCards[]> {
  if (packs.length === 0) return [];
  // Packs with a config open by the per-rarity rules; the rest are old packs and are read exactly as before.
  const configs = await loadAllPackConfigs();
  const allCardIds = [
    ...new Set([
      ...packs.flatMap((p) => p.cards.map((c) => c.cardId)),
      ...packs.flatMap((p) => (configs[p.id] ? entryRefs(configs[p.id]).cardIds : [])),
    ]),
  ];
  const cardMap = new Map<string, FullArtCardData>();

  if (allCardIds.length > 0) {
    const rows = await redis.mget(...allCardIds.map((id) => fullArtCardKey(id)));
    for (let i = 0; i < allCardIds.length; i++) {
      const raw = rows[i];
      if (!raw) continue;
      try {
        const val = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (val && typeof val === "object") {
          const clean = sanitizeFullArtCard(val as Partial<FullArtCardData>);
          if (clean.imageUrl) {
            cardMap.set(allCardIds[i], { ...clean, id: allCardIds[i] });
          }
        }
      } catch {
        /* ignore malformed card */
      }
    }
  }

  // A set card can carry a style of its own in a pack (its frame). Load the style library only when one is used.
  const usesVariantStyle = packs.some((p) => {
    const c = configs[p.id];
    return c && Object.values(c.rarities).some((entries) => entries.some((e) => e.variant?.styleId));
  });
  const styleMap = new Map<string, PackStyle>(presetById);
  if (usesVariantStyle) {
    try {
      for (const style of await loadPackStyles()) styleMap.set(style.id, style);
    } catch {
      /* the cards are shown without the style's frame */
    }
  }

  return packs.map((pack) => {
    const config = configs[pack.id];
    if (config) {
      // New style pack: the set list is its fixed cards, each with its overall chance across the whole pack.
      const pcts = effectivePcts(config);
      const setList: TcgCustomPackWithCards["setList"] = [];
      for (const tier of [...ALL_TIERS].reverse()) {
        for (const entry of config.rarities[tier]) {
          if (entry.kind !== "card") continue;
          const saved = cardMap.get(entry.refId);
          const card = saved ? applyVariant(saved, entry.variant, styleMap, tier) : undefined;
          const overall = entryOverallPct(pcts, tier, entry);
          if (!card || overall <= 0) continue;
          setList.push({
            card,
            weight: Math.max(1, Math.min(100, Math.round(overall))),
            chancePct: Math.round(overall * 100) / 100,
          });
        }
      }
      return {
        ...pack,
        cards: setList.map((e) => ({ cardId: e.card.id!, weight: e.weight })),
        setList,
        config,
        needsGeneration: packNeedsGeneration(config),
        ...(bonusIsActive(config.bonus) ? { bonus: { chancePct: config.bonus.chancePct, count: config.bonus.entries.length } } : {}),
        extraCards: packExtraCounts(config),
      };
    }

    const validEntries = pack.cards
      .map((entry) => {
        const card = cardMap.get(entry.cardId);
        return card ? { card, weight: entry.weight } : null;
      })
      .filter((e): e is { card: FullArtCardData; weight: number } => e !== null);

    const totalWeight = validEntries.reduce((sum, e) => sum + e.weight, 0);
    const setList = validEntries.map((e) => ({
      card: e.card,
      weight: e.weight,
      chancePct: totalWeight > 0 ? Math.round((e.weight / totalWeight) * 1000) / 10 : 0,
    }));

    return {
      ...pack,
      cards: validEntries.map((e) => ({ cardId: e.card.id!, weight: e.weight })),
      setList,
    };
  });
}

/**
 * A pack as members get it: the same pack with every chance and weight taken out (and the pack's setup, which holds them),
 * so odds are never sent to a member's browser. Prices, cards and whether a car is needed are kept.
 */
export function withoutOdds(pack: TcgCustomPackWithCards): TcgCustomPackWithCards {
  const { config, ...rest } = pack;
  void config;
  return {
    ...rest,
    cards: pack.cards.map((c) => ({ cardId: c.cardId, weight: 1 })),
    setList: pack.setList.map((s) => ({ card: s.card, weight: 1, chancePct: 0 })),
    ...(pack.bonus ? { bonus: { chancePct: 0, count: pack.bonus.count } } : {}),
  };
}

/** Home and the store fetch contents separately. Only the cover is needed to draw the pack. */
export function packPreview(pack: TcgCustomPackWithCards): TcgCustomPackWithCards {
  return withoutOdds({ ...pack, cards: [], setList: pack.setList.slice(0, 1) });
}

/** List custom packs (either all for admin, or only `live` packs with at least 1 card for members). */
export async function listCustomPacks(options?: { onlyLive?: boolean }): Promise<TcgCustomPackWithCards[]> {
  const ids = (await redis.zrange(TCG_CUSTOM_PACKS_INDEX_KEY, 0, 99, { rev: true })) as string[];
  if (!ids || ids.length === 0) return [];
  const rows = await redis.mget(...ids.map((id) => tcgCustomPackKey(String(id))));
  const packs = rows.map(parseCustomPack).filter((p): p is TcgCustomPack => p !== null);
  const hydrated = await hydrateCustomPacks(options?.onlyLive ? packs.filter((p) => p.status === "live") : packs);
  if (options?.onlyLive) {
    return hydrated.filter((p) => p.status === "live" && (p.setList.length > 0 || p.needsGeneration));
  }
  return hydrated;
}

/**
 * The packs on sale and the rare-card showcase are asked for on every visit to the game page, and building them reads and
 * sanitises every pack's cards. They change only when an admin edits a pack, so the finished lists are kept in this server's
 * memory for a short time (shared by every request it handles, and by both asks within one page load). Buying and opening a
 * pack always reads the pack fresh, so a stale list can only show an old price or card for a moment, never charge it.
 * Callers must not change what they get back.
 */
const PACK_CACHE_MS = 30_000;
type Timed<T> = { at: number; value: Promise<T> };
let livePacksCache: Timed<TcgCustomPackWithCards[]> | null = null;
const showcaseCache = new Map<number, Timed<ShowcaseRareCard[]>>();

/** Forget the kept pack lists, after an admin changes a pack. Other servers catch up when their copy expires. */
export function clearPackCaches(): void {
  livePacksCache = null;
  showcaseCache.clear();
}

/** The packs on sale, from the short-lived copy when there is one. */
export async function listLiveCustomPacks(): Promise<TcgCustomPackWithCards[]> {
  if (!livePacksCache || Date.now() - livePacksCache.at > PACK_CACHE_MS) {
    const entry: Timed<TcgCustomPackWithCards[]> = { at: Date.now(), value: listCustomPacks({ onlyLive: true }) };
    // A failed read must not be kept.
    entry.value.catch(() => {
      if (livePacksCache === entry) livePacksCache = null;
    });
    livePacksCache = entry;
  }
  return livePacksCache.value;
}

// ── Clash Game Cards Config (Crew Cards, Debuff Cards, UK Track Cards) ──────

function mergeCardPool<T extends { id: string }>(defaults: T[], saved?: T[]): T[] {
  if (!Array.isArray(saved) || saved.length === 0) return defaults;
  const savedById = new Map<string, T>();
  for (const item of saved) {
    if (item && typeof item.id === "string") {
      savedById.set(item.id, item);
    }
  }
  const merged: T[] = defaults.map((def) => {
    const override = savedById.get(def.id);
    if (override) {
      savedById.delete(def.id);
      return { ...def, ...override };
    }
    return def;
  });
  for (const custom of savedById.values()) {
    merged.push(custom);
  }
  return merged;
}

/**
 * Load the active Crew Cards, Debuff Cards, and UK Track Cards (merging any admin edits or
 * bespoke cards stored in Redis with the built-in sets).
 */
export async function getClashGameCardsConfig(): Promise<ClashGameCardsConfig> {
  try {
    const raw = await redis.get(TCG_CLASH_CARDS_CONFIG_KEY);
    if (!raw) {
      return {
        crewCards: CREW_CARD_SET,
        debuffCards: DEBUFF_CARD_SET,
        trackCards: UK_TRACK_CARD_SET,
      };
    }
    const parsed = (typeof raw === "string" ? JSON.parse(raw) : raw) as Partial<ClashGameCardsConfig>;
    return {
      crewCards: mergeCardPool(CREW_CARD_SET, parsed.crewCards),
      debuffCards: mergeCardPool(DEBUFF_CARD_SET, parsed.debuffCards),
      trackCards: mergeCardPool(UK_TRACK_CARD_SET, parsed.trackCards).map((t) => ({
        ...t,
        tier: "gold",
      })),
      updatedAt: Number(parsed.updatedAt) || Date.now(),
    };
  } catch (error) {
    console.error("[tcg] getClashGameCardsConfig error:", error);
    return {
      crewCards: CREW_CARD_SET,
      debuffCards: DEBUFF_CARD_SET,
      trackCards: UK_TRACK_CARD_SET,
    };
  }
}

export async function saveClashGameCardsConfig(
  config: ClashGameCardsConfig
): Promise<ClashGameCardsConfig> {
  const payload: ClashGameCardsConfig = {
    crewCards: config.crewCards,
    debuffCards: config.debuffCards,
    trackCards: config.trackCards,
    updatedAt: Date.now(),
  };
  await redis.set(TCG_CLASH_CARDS_CONFIG_KEY, JSON.stringify(payload));
  return payload;
}



// ── Rare pullable cards (Home showcase) ─────────────────────────────────────

export interface ShowcaseRareCard {
  card: FullArtCardData & { id: string };
}

/**
 * The cards shown under "Rare cards to pull" on the game's Home page: every set card an admin switched "Display as pullable in
 * packs" on for, in the Standard Pack or a live store pack. Rarest first. These are public (members see them in their packs), so
 * no admin check. A card only counts while it can really drop: the Standard Pack's rarity cards need its setup switched on, a
 * rarity with no chance of being rolled is left out, and a bonus card needs an active bonus pull. Shown the way "What's in the
 * pack?" shows them (a card whose stats are rolled at the pull shows "??"; a bonus card shows as it is given out). A failed read
 * gives an empty list so the page still loads.
 */
export async function getFeaturedShowcaseCards(limit = 12): Promise<ShowcaseRareCard[]> {
  const kept = showcaseCache.get(limit);
  if (kept && Date.now() - kept.at <= PACK_CACHE_MS) return kept.value;
  const entry: Timed<ShowcaseRareCard[]> = { at: Date.now(), value: buildFeaturedShowcaseCards(limit) };
  showcaseCache.set(limit, entry);
  return entry.value;
}

async function buildFeaturedShowcaseCards(limit: number): Promise<ShowcaseRareCard[]> {
  try {
    const [standard, livePacks] = await Promise.all([
      // A Standard Pack that has been removed from the shop has no rare cards to show either.
      isStandardPackInShop().then((inShop) => (inShop ? loadPackConfig(STANDARD_PACK_ID).catch(() => null) : null)),
      listLiveCustomPacks().catch(() => [] as TcgCustomPackWithCards[]),
    ]);
    const configs: PackConfig[] = [];
    if (standard) configs.push(standard);
    for (const pack of livePacks) if (pack.config) configs.push(pack.config);

    const found = new Map<string, FullArtCardData & { id: string }>();
    for (const config of configs) {
      const rarityOn = config.packId !== STANDARD_PACK_ID || config.enabled;
      const pcts = effectivePcts(config);
      const rarityPicks = rarityOn
        ? ALL_TIERS.flatMap((tier) =>
            pcts[tier] > 0
              ? config.rarities[tier]
                  .filter((e) => e.kind === "card" && e.displayPullable === true && e.chancePct > 0)
                  .map((entry) => ({ tier, entry }))
              : []
          )
        : [];
      const bonusPicks = bonusIsActive(config.bonus) ? config.bonus.entries.filter((e) => e.displayPullable === true) : [];
      if (rarityPicks.length === 0 && bonusPicks.length === 0) continue;

      const runtime = await loadRuntimeFor(config);
      for (const { tier, entry } of rarityPicks) {
        const saved = runtime.cards.get(entry.refId);
        if (!saved || found.has(entry.refId)) continue;
        found.set(entry.refId, { ...applyVariant(saved, entry.variant, runtime.styles, tier), id: entry.refId });
      }
      for (const entry of bonusPicks) {
        const saved = runtime.cards.get(entry.refId);
        if (!saved || found.has(entry.refId)) continue;
        const shown = applyVariant(saved, entry.variant, runtime.styles);
        found.set(entry.refId, { ...shown, ...bonusPullCard(shown), id: entry.refId });
      }
    }

    return [...found.values()]
      .sort((a, b) => RARITY_RANK[b.tier] - RARITY_RANK[a.tier] || a.name.localeCompare(b.name))
      .slice(0, limit)
      .map((card) => ({ card }));
  } catch (error) {
    console.error("[tcg] could not load the rare cards showcase:", error);
    return [];
  }
}
