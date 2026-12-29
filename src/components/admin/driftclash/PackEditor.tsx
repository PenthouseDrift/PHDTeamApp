"use client";

import { packStyleChoices, presetById } from "@/lib/art-presets";
import { useCallback, useMemo, useState, useTransition } from "react";
import { FullArtCard } from "@/components/cards/FullArtCard";
import { MemberCarPicker } from "@/components/admin/driftclash/MemberCarPicker";
import { RegistrationCardPicker } from "@/components/admin/driftclash/RegistrationCardPicker";
import { SavedSetCardPicker, describeVariant } from "@/components/admin/driftclash/SavedSetCardPicker";
import { SimulatePackDialog } from "@/components/admin/driftclash/SimulatePackDialog";
import { EntryStatsDialog } from "@/components/admin/driftclash/StatsModeControl";
import { OriginalPhotoCard, StyleCardWizard } from "@/components/admin/driftclash/StyleCardWizard";
import { EntryEditorDialog } from "@/components/admin/driftclash/EntryEditorDialog";
import { BonusPullEditor } from "@/components/admin/driftclash/BonusPullEditor";
import { tierFromStats } from "@/lib/card-roll";
import type { FullArtCardData, FullArtTier } from "@/lib/full-art-card";
import {
  ODDS_TIERS,
  applyVariant,
  configFromLegacyPack,
  effectivePcts,
  MAX_EXTRA_CARDS,
  emptyPackConfig,
  packExtraCounts,
  entryOverallPct,
  generatedPct,
  MAX_ENTRIES_PER_RARITY,
  oneInFromPct,
  packNeedsGeneration,
  pctFromOneIn,
  variantStatsMode,
  type EntryVariant,
  type OddsTier,
  type PackConfig,
  type PackEntry,
  MAX_CARDS_PER_PACK,
} from "@/lib/pack-config";
import { ALL_TIERS, type PackStyle } from "@/lib/pack-styles";
import {
  createFinishedSetCardAction,
  convertLegacyPackAction,
  deletePackAction,
  savePackAction,
  savePackConfigAction,
  setPackCardCreditsAction,
  setPackPurchasableAction,
  setPackStatusAction,
  setStandardPackCardCreditsAction,
  setStandardPackEnabledAction,
  setStandardPackInShopAction,
} from "@/actions/admin/driftclash-packs";
import { updateCustomPackPricingAction } from "@/tcg/actions";
import type { TcgCustomPackWithCards, TcgPackStatus } from "@/tcg/types";
import {
  FixedCardDetails,
  GeneratedDetails,
  Modal,
  PreviewTile,
  StyleDetails,
  chip,
  dangerBtn,
  fmtPct,
  generatedPreviewCard,
  inputCls,
  labelCls,
  panel,
  primaryBtn,
  secondaryBtn,
  stylePreviewCard,
  tierLabel,
} from "@/components/admin/driftclash/preview";

export type PackTarget = { kind: "standard" } | { kind: "new" } | { kind: "custom"; pack: TcgCustomPackWithCards };
export type SetCard = FullArtCardData & { id: string };
export type Notice = { text: string; error?: boolean };

type Detail =
  | { kind: "generated"; tier: FullArtTier }
  | { kind: "style"; style: PackStyle; tier: FullArtTier }
  | { kind: "card"; card: SetCard }
  | null;

const RARE_FIRST: FullArtTier[] = [...ALL_TIERS].reverse();

export function PackEditor({
  incoming,
  target,
  standardConfig,
  standardPrice,
  standardSalePrice,
  standardInShop,
  styles: savedStyles,
  cards,
  legacyPullable,
  onStandardConfig,
  onStandardInShop,
  onCardCreated,
  onPackSaved,
  onPackDeleted,
  onNotify,
}: {
  incoming?: SetCard;
  target: PackTarget;
  standardConfig: PackConfig;
  standardPrice: number;
  standardSalePrice: number | null;
  /** Whether the Standard Pack is sold in the pack shop (false once it has been removed). */
  standardInShop: boolean;
  styles: PackStyle[];
  cards: SetCard[];
  /** The old pullable list (card id -> odds weight), which the Standard Pack can move into its bonus pull. */
  legacyPullable: Record<string, number>;
  onStandardConfig: (config: PackConfig) => void;
  onStandardInShop: (inShop: boolean) => void;
  /** A set card was just made from a member's car, so the page's list of saved cards needs it. */
  onCardCreated: (card: SetCard) => void;
  onPackSaved: (pack: TcgCustomPackWithCards) => void;
  onPackDeleted: (id: string) => void;
  onNotify: (notice: Notice) => void;
}) {
  const styles = useMemo(() => packStyleChoices(savedStyles), [savedStyles]);
  const pack = target.kind === "custom" ? target.pack : null;
  const legacy = pack && !pack.config ? pack : null;
  const isStandard = target.kind === "standard";

  const [draft, setDraft] = useState<PackConfig>(() => {
    if (target.kind === "standard") return standardConfig;
    if (target.kind === "new") return emptyPackConfig("new-pack-draft");
    if (target.pack.config) return target.pack.config;
    return configFromLegacyPack(
      target.pack.id,
      target.pack.setList.map((e) => ({ cardId: e.card.id!, weight: e.weight, tier: e.card.tier }))
    );
  });
  const [oneInText, setOneInText] = useState<Record<OddsTier, string>>(() => {
    const out = {} as Record<OddsTier, string>;
    for (const t of ODDS_TIERS) out[t] = String(oneInFromPct(draft.oddsPct[t]) ?? "");
    return out;
  });

  const [name, setName] = useState(pack?.name ?? "");
  const [description, setDescription] = useState(pack?.description ?? "");
  const [price, setPrice] = useState(String(pack?.price ?? 150));
  const [salePrice, setSalePrice] = useState(pack?.salePrice ? String(pack.salePrice) : "");
  const [cardsPerPack, setCardsPerPack] = useState(String(pack?.cardsPerPack ?? 1));
  const [status, setStatus] = useState<TcgPackStatus>(pack?.status ?? "draft");
  /** Whether a live pack can be bought. Off means members can see the pack and what is in it, but not buy it. */
  const [purchasable, setPurchasable] = useState(pack?.purchasable !== false);
  /** Whether a pack credit can open this pack instead of paying its price. */
  const [allowCardCredits, setAllowCardCredits] = useState(pack?.allowCardCredits !== false);

  const [activeTier, setActiveTier] = useState<FullArtTier>(incoming?.tier ?? RARE_FIRST.find(tier => draft.rarities[tier].length > 0) ?? "bronze");
  const [reviewId, setReviewId] = useState<string>();
  const [adding, setAdding] = useState<FullArtTier | null>(null);
  const [addTab, setAddTab] = useState<"members" | "registrations" | "styles" | "cards" | "photos">("cards");
  const closeAdd = useCallback(() => setAdding(null), []);
  /** The style chosen on the Styles tab, while the admin decides how to use it. */
  const [pickedStyle, setPickedStyle] = useState<PackStyle | null>(null);
  /** The set card being edited in the card editor. */
  const [editing, setEditing] = useState<{ tier: FullArtTier; index: number } | null>(null);
  const closeEditing = useCallback(() => setEditing(null), []);
  const [statsFor, setStatsFor] = useState<{ tier: FullArtTier; index: number } | null>(null);
  const closeStats = useCallback(() => setStatsFor(null), []);
  const [detail, setDetail] = useState<Detail>(null);
  /** The "Simulate opening" window. */
  const [simulating, setSimulating] = useState(false);
  const closeSimulating = useCallback(() => setSimulating(false), []);
  const [pending, startTransition] = useTransition();

  const readOnly = Boolean(legacy);
  const oddsEditable = !readOnly && (!isStandard || draft.oddsOverride);
  const pcts = effectivePcts(draft);
  const oddsTotal = ODDS_TIERS.reduce((s, t) => s + draft.oddsPct[t], 0);
  const needsCar = !isStandard && packNeedsGeneration(draft);

  const styleById = new Map(styles.map((s) => [s.id, s]));
  const cardById = new Map(cards.map((c) => [c.id, c]));

  function openPicker(tier: FullArtTier, id?: string) {
    setActiveTier(tier);
    setReviewId(id);
    setAddTab("cards");
    setPickedStyle(null);
    setAdding(tier);
  }
  function setEntries(tier: FullArtTier, entries: PackEntry[]) {
    setDraft((d) => ({ ...d, rarities: { ...d.rarities, [tier]: entries } }));
  }
  function setOneIn(tier: OddsTier, text: string) {
    setOneInText((t) => ({ ...t, [tier]: text }));
    const n = Number(text);
    setDraft((d) => ({ ...d, oddsPct: { ...d.oddsPct, [tier]: text.trim() === "" ? 0 : pctFromOneIn(n) } }));
  }
  function addEntry(tier: FullArtTier, kind: PackEntry["kind"], refId: string, variant?: EntryVariant) {
    if (draft.rarities[tier].some(e => e.kind === kind && e.refId === refId)) {
      setAdding(null);
      return;
    }
    const chancePct = Math.min(5, generatedPct(draft.rarities[tier]));
    setEntries(tier, [...draft.rarities[tier], { kind, refId, chancePct, ...(variant ? { variant } : {}) }]);
    setAdding(null);
  }
  /**
   * Add several set cards to a rarity in one go. A card already in the rarity is skipped. What is left of the 100% is shared
   * evenly between the new entries, up to 5% each (the same cap as adding one at a time), so a big batch is not left with 0%
   * on the last cards. The chances can be set afterwards. Returns how many were added and how many were skipped as already there.
   */
  function addCardEntries(tier: FullArtTier, items: { refId: string; variant?: EntryVariant }[]): { added: number; skipped: number } {
    const entries = [...draft.rarities[tier]];
    let used = entries.reduce((s, e) => s + e.chancePct, 0);
    let added = 0;
    let skipped = 0;
    const fresh = items.filter((item) => !entries.some((e) => e.kind === "card" && e.refId === item.refId)).slice(0, MAX_ENTRIES_PER_RARITY - entries.length);
    // Rounded down to two places so the shares never add up to more than what was left.
    const share = fresh.length > 0 ? Math.max(0, Math.min(5, Math.floor(((100 - used) / fresh.length) * 100) / 100)) : 0;
    for (const item of items) {
      if (entries.length >= MAX_ENTRIES_PER_RARITY || entries.some((e) => e.kind === "card" && e.refId === item.refId)) {
        skipped++;
        continue;
      }
      const chancePct = share;
      used += chancePct;
      entries.push({ kind: "card", refId: item.refId, chancePct, ...(item.variant ? { variant: item.variant } : {}) });
      added++;
    }
    setEntries(tier, entries);
    setAdding(null);
    return { added, skipped };
  }
  /** True when the card as this pack uses it is not the card as saved: another rarity, a restyle, a redraw, or stats set by hand. */
  function differsFromSaved(saved: SetCard, entry: PackEntry, tier: FullArtTier): boolean {
    const v = entry.variant;
    return saved.tier !== tier || Boolean(v?.styleId || v?.artUrl || v?.stats || v?.edits);
  }
  /**
   * Turn a card as this pack would use it (the entry's changes, or changes just made in the editor) into a real saved set
   * card, so it is in Saved set cards and the Card maker, and point the entry at it. Only "reroll at the pull" stays on the
   * entry. The card it was made from is left as it is. Resolves to an error message, or null when it worked.
   */
    async function saveEntryAsCardWith(
    tier: FullArtTier,
    index: number,
    variant: EntryVariant | undefined,
    displayPullable?: boolean
  ): Promise<string | null> {
    const entry = draft.rarities[tier][index];
    if (!entry || entry.kind !== "card") return "That card is no longer in the pack.";
    const res = await createFinishedSetCardAction({ source: { kind: "saved", id: entry.refId }, tier, variant });
    if (!res.success) return res.error;
    const created = res.data.card as SetCard;
    onCardCreated(created);
    setDraft((d) => ({
      ...d,
      rarities: {
        ...d.rarities,
        [tier]: d.rarities[tier].map((e, i) => {
                    if (i !== index || e.refId !== entry.refId) return e;
          const { variant: _old, displayPullable: _shown, ...rest } = e;
          void _old;
          void _shown;
          const shown = displayPullable ?? e.displayPullable;
          return {
            ...rest,
            refId: created.id,
            ...(res.data.entryVariant ? { variant: res.data.entryVariant } : {}),
            ...(shown ? { displayPullable: true } : {}),
          };
        }),
      },
    }));
    onNotify({
      text: `Saved "${created.name}" as a new ${tierLabel(tier)} set card and pointed this pack at it. The card it was made from is unchanged. Save the pack to keep your changes.`,
    });
    return null;
  }
  function saveEntryAsCard(tier: FullArtTier, index: number) {
    const entry = draft.rarities[tier][index];
    if (!entry || entry.kind !== "card") return;
    startTransition(async () => {
      const error = await saveEntryAsCardWith(tier, index, entry.variant);
      if (error) onNotify({ text: error, error: true });
    });
  }
  /** Replace everything this pack changes about a set card in a rarity. The saved card is not changed. */
    function setEntryVariant(tier: FullArtTier, index: number, variant: EntryVariant | undefined, displayPullable: boolean) {
    setEntries(
      tier,
      draft.rarities[tier].map((e, i) => {
        if (i !== index) return e;
        const { variant: _old, displayPullable: _shown, ...rest } = e;
        void _old;
        void _shown;
        return { ...rest, ...(variant ? { variant } : {}), ...(displayPullable ? { displayPullable: true } : {}) };
      })
    );
  }
  /** Change what happens to a set card's stats in a rarity. Kept on the entry only; the saved card is not changed. */
  function setEntryStats(tier: FullArtTier, index: number, fields: Pick<EntryVariant, "stats" | "rerollOnPull">) {
    setEntries(
      tier,
      draft.rarities[tier].map((e, i) => {
        if (i !== index) return e;
        // Take out the old stats choice, put the new one in, and drop the variant if nothing is left in it.
        const { stats: _stats, rerollOnPull: _reroll, ...rest } = e.variant ?? {};
        void _stats;
        void _reroll;
        const variant: EntryVariant = { ...rest, ...fields };
        const { variant: _old, ...entry } = e;
        void _old;
        return Object.keys(variant).length > 0 ? { ...entry, variant } : entry;
      })
    );
  }
  function setChance(tier: FullArtTier, index: number, value: string) {
    const n = Math.max(0, Math.min(100, Number(value) || 0));
    setEntries(
      tier,
      draft.rarities[tier].map((e, i) => (i === index ? { ...e, chancePct: n } : e))
    );
  }
  function removeEntry(tier: FullArtTier, index: number) {
    setEntries(
      tier,
      draft.rarities[tier].filter((_, i) => i !== index)
    );
  }

  function problem(): string | null {
    if (draft.bonus && draft.bonus.chancePct > 0 && draft.bonus.entries.length === 0) {
      return "The bonus pull has a chance but no cards. Add a card to it, or clear its chance.";
    }
    if (oddsEditable && oddsTotal > 100.0001) return "The rarity odds add up to more than 100%.";
    for (const tier of ALL_TIERS) {
      const sum = draft.rarities[tier].reduce((s, e) => s + e.chancePct, 0);
      if (sum > 100.0001) return `${tierLabel(tier)}: the chances add up to more than 100%.`;
    }
    return null;
  }

  function save() {
    const bad = problem();
    if (bad) return onNotify({ text: bad, error: true });
    startTransition(async () => {
      if (isStandard) {
        const res = await savePackConfigAction(draft);
        if (res.success) {
          setDraft(res.data);
          onStandardConfig(res.data);
          onNotify({ text: "Standard Pack saved." });
        } else onNotify({ text: res.error, error: true });
        return;
      }
      const res = await savePackAction({
        id: pack?.id,
        name,
        description,
        price: Number(price),
        salePrice: salePrice.trim() ? Number(salePrice) : null,
        status,
        purchasable,
        allowCardCredits,
        cardsPerPack: Number(cardsPerPack),
        config: draft,
      });
      if (res.success) {
        onPackSaved(res.data);
        onNotify({ text: `Saved "${res.data.name}" (${res.data.status === "live" ? "live in the store" : "draft"}).` });
      } else onNotify({ text: res.error, error: true });
    });
  }

  function toggleStandard() {
    startTransition(async () => {
      const res = await setStandardPackEnabledAction(!standardConfig.enabled);
      if (res.success) {
        onStandardConfig(res.data);
        setDraft((d) => ({ ...d, enabled: res.data.enabled }));
        onNotify({
          text: res.data.enabled
            ? "Custom styles and set cards are ON for the Standard Pack."
            : "Switched OFF. The Standard Pack rolls exactly as it always has.",
        });
      } else onNotify({ text: res.error, error: true });
    });
  }

  function convert() {
    if (!pack) return;
    startTransition(async () => {
      const res = await convertLegacyPackAction(pack.id);
      if (res.success) {
        onPackSaved(res.data);
        onNotify({ text: `"${res.data.name}" moved to the rarity layout. Every card keeps its odds.` });
      } else onNotify({ text: res.error, error: true });
    });
  }

  function saveLegacyPrice() {
    if (!pack) return;
    startTransition(async () => {
      const res = await updateCustomPackPricingAction(pack.id, Number(price), salePrice.trim() ? Number(salePrice) : null);
      if (res.success) {
        onPackSaved(res.data);
        onNotify({ text: `Updated the price of "${res.data.name}".` });
      } else onNotify({ text: res.error, error: true });
    });
  }

  /** Live in the store or a draft. For a pack that exists this takes effect straight away; for a new pack it applies when created. */
  function toggleLive() {
    const next: TcgPackStatus = status === "live" ? "draft" : "live";
    if (!pack) {
      setStatus(next);
      return;
    }
    startTransition(async () => {
      const res = await setPackStatusAction(pack.id, next);
      if (res.success) {
        setStatus(res.data.status);
        onPackSaved(res.data);
        onNotify({
          text: res.data.status === "live" ? `"${res.data.name}" is now live in the store.` : `"${res.data.name}" is now a draft and hidden from the store.`,
        });
      } else onNotify({ text: res.error, error: true });
    });
  }

  /** Whether members can buy this live pack. For a pack that exists this takes effect straight away; for a new pack it applies when created. */
  function togglePurchasable() {
    const next = !purchasable;
    if (!pack) {
      setPurchasable(next);
      return;
    }
    startTransition(async () => {
      const res = await setPackPurchasableAction(pack.id, next);
      if (res.success) {
        setPurchasable(res.data.purchasable !== false);
        onPackSaved(res.data);
        onNotify({
          text:
            res.data.purchasable === false
              ? `"${res.data.name}" can't be bought right now. ${res.data.status === "live" ? "Members can still see it and what is in it." : "It is still a draft, so members can't see it."}`
              : `"${res.data.name}" can be bought again.`,
        });
      } else onNotify({ text: res.error, error: true });
    });
  }

  /** Whether a pack credit can open this pack. For a pack that exists this takes effect straight away; for a new pack it applies when created. */
  function toggleCardCredits() {
    const next = !allowCardCredits;
    if (!pack) {
      setAllowCardCredits(next);
      return;
    }
    startTransition(async () => {
      const res = await setPackCardCreditsAction(pack.id, next);
      if (res.success) {
        setAllowCardCredits(res.data.allowCardCredits !== false);
        onPackSaved(res.data);
        onNotify({
          text:
            res.data.allowCardCredits !== false
              ? `Members can now open "${res.data.name}" with a pack credit.`
              : `"${res.data.name}" can only be opened with P-Credits now.`,
        });
      } else onNotify({ text: res.error, error: true });
    });
  }

  /** Sell the Standard Pack in the pack shop, or remove it. Takes effect straight away; nothing about the pack is deleted. */
  function toggleStandardInShop() {
    const next = !standardInShop;
    if (
      !next &&
      !window.confirm(
        "Remove the Standard Pack from the pack shop?\n\nMembers won't see it, buy it or open it. Pack credits will only work on store packs that allow them. Its setup is kept, and you can put it back at any time."
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await setStandardPackInShopAction(next);
      if (res.success) {
        onStandardInShop(res.data.standardPackEnabled);
        onNotify({
          text: res.data.standardPackEnabled
            ? "The Standard Pack is back in the pack shop."
            : "The Standard Pack has been removed from the pack shop. Members can no longer see, buy or open it.",
        });
      } else onNotify({ text: res.error, error: true });
    });
  }

  /** Whether a pack credit can open the Standard Pack. Takes effect straight away, like the switch above it. */
  function toggleStandardCardCredits() {
    const next = standardConfig.allowCardCredits === false;
    startTransition(async () => {
      const res = await setStandardPackCardCreditsAction(next);
      if (res.success) {
        onStandardConfig(res.data);
        // Keep the open editor's copy in step, so saving the setup below can't put the old value back.
        setDraft((d) => {
          const { allowCardCredits: _previous, ...rest } = d;
          void _previous;
          return res.data.allowCardCredits === false ? { ...rest, allowCardCredits: false } : rest;
        });
        onNotify({
          text:
            res.data.allowCardCredits === false
              ? "The Standard Pack can only be opened with P-Credits now."
              : "Members can now open the Standard Pack with a pack credit.",
        });
      } else onNotify({ text: res.error, error: true });
    });
  }

  function remove() {
    if (!pack || !window.confirm(`Delete the pack "${pack.name}"? This can't be undone.`)) return;
    startTransition(async () => {
      const res = await deletePackAction(pack.id);
      if (res.success) {
        onPackDeleted(pack.id);
        onNotify({ text: `Deleted "${pack.name}".` });
      } else onNotify({ text: res.error, error: true });
    });
  }

  const effectiveStandardPrice =
    standardSalePrice && standardSalePrice > 0 && standardSalePrice < standardPrice ? standardSalePrice : standardPrice;

  const entries = draft.rarities[activeTier];
  const used = entries.reduce((sum, item) => sum + item.chancePct, 0);
  const rest = generatedPct(entries);
  const rolled = pcts[activeTier] > 0;
  const full = rest <= 0 || entries.length >= MAX_ENTRIES_PER_RARITY;
  const linked = incoming && entries.find(e => e.kind === "card" && e.refId === incoming.id);
  const tier = activeTier;
  const issue = problem();
  const totalEntries = ALL_TIERS.reduce((count, rarity) => count + draft.rarities[rarity].length, 0);
  const steps = [
    ["pack-details", "Setup"],
    ["pack-odds", "Rarity odds"],
    ["pack-contents", "Cards & styles"],
    ["pack-bonus", "Bonus"],
    ...(!readOnly ? [["pack-save", "Review & save"]] : []),
  ];

  return (
    <div className="space-y-5">
      <nav aria-label="Pack editor" className="flex flex-wrap gap-1 rounded-2xl bg-zinc-100 p-1.5 dark:bg-zinc-800">
        {steps.map(([id, title], index) => (
          <a key={id} href={`#${id}`} className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-xs font-bold hover:bg-white dark:hover:bg-zinc-700">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900">{index + 1}</span>{title}
          </a>
        ))}
      </nav>

      {incoming && (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-amber-500/50 bg-amber-500/5 p-4">
          <div className="w-20 shrink-0"><FullArtCard card={incoming} showDurability={false} /></div>
          <div className="min-w-40 flex-1 space-y-1">
            <p className={labelCls}>From the card maker · {tierLabel(incoming.tier)}</p>
            <h3 className="font-black">{incoming.name}</h3>
            <p className="text-xs">
              {readOnly ? "Convert this pack below before adding a card." : linked
                ? `Already in ${tierLabel(activeTier)} at ${fmtPct(linked.chancePct)}. Save the pack to keep any changes.`
                : full ? "This rarity is full. Free up space or choose another rarity."
                : "Review the saved card, then add it to this draft. The original stays in the library."}
            </p>
            {linked && !readOnly && <a href="#pack-save" className="inline-block text-sm font-bold underline">Review &amp; save</a>}
          </div>
          {!readOnly && <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Destination rarity" className={`${inputCls} !w-auto`} value={activeTier} onChange={e => setActiveTier(e.target.value as FullArtTier)}>
              {RARE_FIRST.map(t => <option key={t} value={t}>{tierLabel(t)} · {fmtPct(pcts[t])}</option>)}
            </select>
            {linked || full
              ? <a className={secondaryBtn} href="#pack-contents">View rarity</a>
              : <button type="button" className={primaryBtn} disabled={pending} onClick={() => openPicker(activeTier, incoming.id)}>Review card</button>}
          </div>}
        </div>
      )}
      {/* ── Header ───────────────────────────────────────────────────── */}
      {isStandard ? (
        <section id="pack-details" className={`${panel} scroll-mt-28`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl space-y-1">
              <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Standard Pack</h3>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {effectiveStandardPrice.toLocaleString()} P-Credits. Members choose their car photo, or generate from the community.
                Both car cards roll the setup below.
              </p>
            </div>
            <label className="flex items-center gap-3 text-sm font-bold text-zinc-800 dark:text-zinc-100">
              <span>{standardConfig.enabled ? "Custom styles & set cards ON" : "Custom styles & set cards OFF"}</span>
              <button
                type="button"
                role="switch"
                aria-checked={standardConfig.enabled}
                aria-label="Use custom styles and set cards in the Standard Pack"
                disabled={pending}
                onClick={toggleStandard}
                className={`relative h-7 w-12 rounded-full transition-colors disabled:opacity-50 ${standardConfig.enabled ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"}`}
              >
                <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${standardConfig.enabled ? "left-[22px]" : "left-0.5"}`} />
              </button>
            </label>
          </div>
          <label className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800/60">
            <span>
              <span className="block text-sm font-black text-zinc-900 dark:text-zinc-100">
                {standardInShop ? "Sold in the pack shop" : "Removed from the pack shop"}
              </span>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                {standardInShop
                  ? "Turn this off to take the Standard Pack away from members: it disappears from the pack shop and Home, and can't be bought or opened. Store packs are not affected."
                  : "Members can't see, buy or open the Standard Pack. Its price, setup and cards are all kept, so turning this back on restores it exactly. Pack credits only work on store packs that allow them. Takes effect straight away."}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={standardInShop}
              aria-label="Sell the Standard Pack in the pack shop"
              disabled={pending}
              onClick={toggleStandardInShop}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${standardInShop ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"}`}
            >
              <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${standardInShop ? "left-[22px]" : "left-0.5"}`} />
            </button>
          </label>
          <p className="rounded-xl bg-zinc-100 p-3 text-xs text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-300">
            {standardConfig.enabled
              ? "ON: after a card's rarity is rolled, the entries on that rarity can take its place."
              : "OFF: whatever is set up below is ignored and the Standard Pack rolls exactly as it always has. You can set things up first and switch on when ready."}
          </p>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800/60">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0 accent-amber-500"
              checked={standardConfig.allowCardCredits !== false}
              disabled={pending}
              onChange={toggleStandardCardCredits}
            />
            <span>
              <span className="block text-sm font-black text-zinc-900 dark:text-zinc-100">Allow pack credit opening</span>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                {standardConfig.allowCardCredits !== false
                  ? "Members can open the Standard Pack with 1 pack credit (earned by checking in at the track), or buy one with P-Credits. Takes effect straight away."
                  : "Members can only open the Standard Pack by paying its price in P-Credits when they open it. Pack credits they already hold can't open it, but still work on any other pack that allows them. Takes effect straight away."}
              </span>
            </span>
          </label>
        </section>
      ) : (
        <section id="pack-details" className={`${panel} scroll-mt-28`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100">{pack ? pack.name : "New pack"}</h3>
            <div className="flex flex-wrap gap-1.5">
              {legacy ? <span className={chip}>Old layout</span> : <span className={chip}>{needsCar ? "Needs a car when opened" : "Opens instantly"}</span>}
            </div>
          </div>
          <label className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800/60">
            <span>
              <span className="block text-sm font-black text-zinc-900 dark:text-zinc-100">
                {status === "live" ? "Live in the store" : "Draft (hidden from members)"}
              </span>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                {pack
                  ? "Takes effect straight away."
                  : "Applies when you create the pack. Leave it off to build the pack first."}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={status === "live"}
              aria-label="Pack is live in the store"
              disabled={pending}
              onClick={toggleLive}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${status === "live" ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"}`}
            >
              <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${status === "live" ? "left-[22px]" : "left-0.5"}`} />
            </button>
          </label>
          <label className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800/60">
            <span>
              <span className="block text-sm font-black text-zinc-900 dark:text-zinc-100">
                {purchasable ? "Members can buy this pack" : "Not available to buy right now"}
              </span>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                {purchasable
                  ? "Turn this off to keep the pack in the store for members to look at, without letting them buy or open it."
                  : status === "live"
                    ? "Members can still see the pack and everything in it, but the buy button is off."
                    : "Takes effect once the pack is live. While it is a draft, members can't see it at all."}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={purchasable}
              aria-label="Members can buy this pack"
              disabled={pending}
              onClick={togglePurchasable}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${purchasable ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"}`}
            >
              <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${purchasable ? "left-[22px]" : "left-0.5"}`} />
            </button>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800/60">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0 accent-amber-500"
              checked={allowCardCredits}
              disabled={pending}
              onChange={toggleCardCredits}
            />
            <span>
              <span className="block text-sm font-black text-zinc-900 dark:text-zinc-100">Allow pack credit opening</span>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                {allowCardCredits
                  ? "Members can open this pack with 1 pack credit (earned by checking in at the track), as well as with P-Credits."
                  : "Members can only open this pack with P-Credits. Tick this to let them use a pack credit too."}
                {pack ? "" : " Applies when the pack is created."}
              </span>
            </span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pk-name" className={labelCls}>Name</label>
              <input id="pk-name" className={inputCls} value={name} maxLength={60} disabled={readOnly} onChange={(e) => setName(e.target.value)} placeholder="e.g. Black Flame Series" />
            </div>
            <div>
              <label htmlFor="pk-desc" className={labelCls}>Description</label>
              <input id="pk-desc" className={inputCls} value={description} maxLength={200} disabled={readOnly} onChange={(e) => setDescription(e.target.value)} placeholder="Shown in the store" />
            </div>
            <div>
              <label htmlFor="pk-price" className={labelCls}>Price (P-Credits)</label>
              <input id="pk-price" type="number" min={1} className={inputCls} value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            <div>
              <label htmlFor="pk-sale" className={labelCls}>Sale price (optional)</label>
              <input id="pk-sale" type="number" min={1} className={inputCls} value={salePrice} onChange={(e) => setSalePrice(e.target.value)} placeholder="Blank for no sale" />
            </div>
            {!readOnly && (
              <>
                <div>
                  <label htmlFor="pk-count" className={labelCls}>Cards per pack</label>
                  <select id="pk-count" className={inputCls} value={cardsPerPack} onChange={(e) => setCardsPerPack(e.target.value)}>
                    {Array.from({ length: MAX_CARDS_PER_PACK }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
                {!isStandard && (
                  <>
                    <div>
                      <label htmlFor="pk-crew" className={labelCls}>Crew cards per pack</label>
                      <select
                        id="pk-crew"
                        className={inputCls}
                        value={packExtraCounts(draft).crew}
                        onChange={(e) => setDraft((d) => ({ ...d, crewCards: Number(e.target.value) }))}
                      >
                        {Array.from({ length: MAX_EXTRA_CARDS + 1 }, (_, n) => (
                          <option key={n} value={n}>{n === 0 ? "None" : n}</option>
                        ))}
                      </select>
                      <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">Tactical Crew cards for Clash Arena, rolled from the crew set.</p>
                    </div>
                    <div>
                      <label htmlFor="pk-repair" className={labelCls}>Repair kits per pack</label>
                      <select
                        id="pk-repair"
                        className={inputCls}
                        value={packExtraCounts(draft).repair}
                        onChange={(e) => setDraft((d) => ({ ...d, repairCards: Number(e.target.value) }))}
                      >
                        {Array.from({ length: MAX_EXTRA_CARDS + 1 }, (_, n) => (
                          <option key={n} value={n}>{n === 0 ? "None" : n}</option>
                        ))}
                      </select>
                      <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">Maintenance cards that repair a mechanical fault. Not drawn by AI.</p>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
          {legacy && (
            <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
              <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">This pack uses the old layout (one weighted card list).</p>
              <p className="text-xs text-zinc-600 dark:text-zinc-300">
                What you see below is the same pack shown by rarity. Moving it over keeps every card&apos;s odds exactly, and lets you add
                styles and change the rarity odds. After moving, pulled cards keep the rarity and frame colours they were saved with.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={primaryBtn} disabled={pending} onClick={convert}>
                  {pending ? "Moving…" : "Move to the rarity layout"}
                </button>
                <button type="button" className={secondaryBtn} disabled={pending} onClick={saveLegacyPrice}>Save price</button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ── Rarity odds ──────────────────────────────────────────────── */}
      <section id="pack-odds" className={`${panel} scroll-mt-28`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-zinc-900 dark:text-zinc-100">Rarity odds</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {isStandard && !draft.oddsOverride
                ? "The Standard Pack's usual odds, which come from the rolled stats."
                : "How often each rarity is rolled. Bronze is whatever is left."}
            </p>
          </div>
          {isStandard && (
            <label className="flex items-center gap-2 text-sm font-bold text-zinc-800 dark:text-zinc-100">
              <input
                type="checkbox"
                checked={draft.oddsOverride}
                onChange={(e) => setDraft((d) => ({ ...d, oddsOverride: e.target.checked }))}
              />
              Use my own rarity odds
            </label>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {RARE_FIRST.map((tier) => {
            const pct = pcts[tier];
            return (
              <div key={tier} className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800/60">
                <p className="text-xs font-black uppercase text-zinc-500 dark:text-zinc-400">{tierLabel(tier)}</p>
                {tier !== "bronze" && oddsEditable ? (
                  <div className="mt-1 flex items-center gap-1.5 text-sm">
                    <label htmlFor={`oneIn-${tier}`} className="text-zinc-600 dark:text-zinc-300">1 in</label>
                    <input
                      id={`oneIn-${tier}`}
                      type="number"
                      min={1}
                      step="any"
                      inputMode="decimal"
                      className={`${inputCls} !px-2 !py-1.5`}
                      value={oneInText[tier as OddsTier]}
                      onChange={(e) => setOneIn(tier as OddsTier, e.target.value)}
                      placeholder="never"
                    />
                  </div>
                ) : (
                  <p className="mt-1 text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {pct > 0 ? `1 in ${Number((100 / pct).toFixed(pct < 1 ? 0 : 1))}` : "never"}
                  </p>
                )}
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{fmtPct(pct)}</p>
              </div>
            );
          })}
        </div>
        {oddsEditable && oddsTotal > 100.0001 && (
          <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">The odds above add up to more than 100%. Lower one of them.</p>
        )}
      </section>

      {/* ── Each rarity ──────────────────────────────────────────────── */}
      <section id="pack-contents" className={`${panel} scroll-mt-28`} aria-labelledby="pack-cards-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 id="pack-cards-title" className="text-lg font-black">Cards &amp; styles</h3>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Choose a rarity. Set how often each card appears within it.</p>
          </div>
          {!readOnly && <button type="button" className={primaryBtn} disabled={pending || full} onClick={() => openPicker(tier)}>
            {full ? "Rarity full" : `+ Add to ${tierLabel(tier)}`}
          </button>}
        </div>
        <div role="group" aria-label="Choose a rarity" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {RARE_FIRST.map(t => {
            const count = draft.rarities[t].length;
            const over = draft.rarities[t].reduce((sum, item) => sum + item.chancePct, 0) > 100.0001;
            return <button key={t} type="button" aria-pressed={tier === t} onClick={() => setActiveTier(t)}
              className={`rounded-xl border p-3 text-left ${tier === t ? "border-amber-500 bg-amber-500/10" : "border-zinc-200 dark:border-zinc-700"}`}>
              <span className="block text-sm font-black">{tierLabel(t)}</span>
              <span className={`text-xs ${over ? "text-red-500" : "text-zinc-600 dark:text-zinc-400"}`}>
                {over ? "Over 100%" : `${count} ${count === 1 ? "entry" : "entries"} · ${fmtPct(pcts[t])}`}
              </span>
            </button>;
          })}
        </div>
        <div className="space-y-4" key={tier}>
          {!rolled && <p className="text-sm font-bold text-amber-700 dark:text-amber-300">Players cannot pull this rarity until you increase its <a href="#pack-odds" className="underline">rarity odds</a>.</p>}
          {full && !readOnly && <p className="text-sm">To add more, reduce an entry’s chance or remove a card.</p>}
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id={`rar-${tier}`} className="text-base font-black text-zinc-900 dark:text-zinc-100">
              {tierLabel(tier)}{" "}
              <span className="text-xs font-bold text-zinc-500 dark:text-zinc-400">
                {rolled ? `${fmtPct(pcts[tier])} of cards` : "not rolled by this pack"}
              </span>
            </h3>
            <span className={`text-xs font-bold ${used > 100.0001 ? "text-red-600 dark:text-red-400" : "text-zinc-500 dark:text-zinc-400"}`}>
              Entries use {fmtPct(used)} · normal card {fmtPct(rest)}
            </span>
          </div>

          <div className="flex flex-wrap gap-4">
            {(isStandard || needsCar || rest > 0 || entries.length === 0) && (
              <PreviewTile
                card={generatedPreviewCard(tier)}
                title="Normal card"
                subtitle={`${fmtPct(rest)} of ${tierLabel(tier)}`}
                onOpen={() => setDetail({ kind: "generated", tier })}
              />
            )}

            {entries.map((entry, index) => {
              const style = entry.kind === "style" ? styleById.get(entry.refId) : undefined;
              const saved = entry.kind === "card" ? cardById.get(entry.refId) : undefined;
              // The card as this pack uses it: with its rolled stats, restyled frame and redrawn picture, if any.
              const card = saved ? applyVariant(saved, entry.variant, styleById, tier) : undefined;
              const overall = entryOverallPct(pcts, tier, entry);
              // Stats rolled at the pull always fit the rarity, so only kept or hand-set stats can be a mismatch.
              const mismatch = card ? !entry.variant?.rerollOnPull && tierFromStats(card.stats) !== card.tier : false;
              const missing = !style && !card;
              const changes = entry.kind === "card" && entry.variant ? describeVariant(entry.variant) : "";
              return (
                <PreviewTile
                  key={`${entry.kind}-${entry.refId}`}
                  card={
                    style
                      ? stylePreviewCard(style, tier)
                      : card ?? { ...generatedPreviewCard(tier), name: "Missing", ability: "Deleted" }
                  }
                  title={style?.name ?? card?.name ?? "Missing"}
                  subtitle={
                    missing
                      ? "Remove this entry"
                      : `${entry.kind === "style" ? "Style" : changes ? `Set card (${changes})` : "Set card"} · ${fmtPct(overall)} of all`
                  }
                  onOpen={() => {
                    if (style) setDetail({ kind: "style", style, tier });
                    // A set card opens the editor. A pack still on the old layout can't be edited, so it just shows the card.
                    else if (card && saved) {
                      if (readOnly) setDetail({ kind: "card", card });
                      else setEditing({ tier, index });
                    }
                  }}
                >
                  <div className="flex items-center gap-1">
                    <label htmlFor={`ch-${tier}-${index}`} className="sr-only">
                      Chance of {style?.name ?? card?.name ?? "entry"} on {tierLabel(tier)}
                    </label>
                    <input
                      id={`ch-${tier}-${index}`}
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      inputMode="decimal"
                      disabled={readOnly}
                      className={`${inputCls} !px-2 !py-1.5`}
                      value={entry.chancePct}
                      onChange={(e) => setChance(tier, index, e.target.value)}
                    />
                    <span className="text-xs font-bold text-zinc-500">%</span>
                  </div>
                  {mismatch && <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">Stats don&apos;t match its rarity</p>}
                  {entry.kind === "card" && card && (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {{ keep: "Keeps its stats", reroll: "Rerolled at each pull", custom: "Your own stats" }[variantStatsMode(entry.variant)]}
                    </p>
                  )}
                  {!readOnly && card && (
                    <button type="button" className={`${secondaryBtn} !min-h-8 !px-2`} onClick={() => setStatsFor({ tier, index })}>
                      Stats…
                    </button>
                  )}
                  {!readOnly && saved && card && entry.kind === "card" && differsFromSaved(saved, entry, tier) && (
                    <button
                      type="button"
                      className={`${secondaryBtn} !min-h-8 !px-2`}
                      disabled={pending}
                      onClick={() => saveEntryAsCard(tier, index)}
                    >
                      Save as new card
                    </button>
                  )}
                  {!readOnly && (
                    <button type="button" className={`${dangerBtn} !min-h-8 !px-2`} onClick={() => removeEntry(tier, index)}>
                      Remove
                    </button>
                  )}
                </PreviewTile>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Bonus pull ───────────────────────────────────────────────── */}
      <div id="pack-bonus" className="scroll-mt-28">
        <BonusPullEditor
          bonus={draft.bonus}
          cards={cards}
          isStandard={isStandard}
          legacyPullable={legacyPullable}
          styles={styles}
          readOnly={readOnly}
          onChange={(bonus) => setDraft((d) => ({ ...d, bonus }))}
          onCardCreated={onCardCreated}
          onNotify={onNotify}
          onOpenCard={(card) => setDetail({ kind: "card", card })}
        />
      </div>

      {/* ── Save ─────────────────────────────────────────────────────── */}
      {!readOnly && (
        <div id="pack-save" className={`${panel} scroll-mt-28`}>
          <div>
            <h3 className="font-black">Review &amp; save</h3>
            <p className="text-sm">{isStandard ? "Standard Pack" : name.trim() || "New pack"} · {totalEntries} {totalEntries === 1 ? "entry" : "entries"} · {draft.bonus?.entries.length ?? 0} bonus cards</p>
            {!isStandard && !name.trim() && <a className="text-sm font-bold underline" href="#pack-details">Enter a pack name in Setup to save.</a>}
            {issue && <p role="alert" className="text-sm font-bold text-red-600 dark:text-red-400">{issue}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={primaryBtn} disabled={pending || !!issue || (!isStandard && !name.trim())} onClick={save}>
              {pending ? "Saving…" : isStandard ? "Save Standard Pack" : pack ? "Save pack" : "Create pack"}
            </button>
            <button type="button" className={secondaryBtn} disabled={pending} onClick={() => setSimulating(true)}>
              Simulate opening
            </button>
            {pack && (
              <button type="button" className={dangerBtn} disabled={pending} onClick={remove}>
                Delete pack
              </button>
            )}
            {isStandard && !standardConfig.enabled && (
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                The rarity setup is saved but not used until the switch above is on. The bonus pull works either way.
              </span>
            )}
          </div>
        </div>
      )}

      {/* ── Simulate opening ─────────────────────────────────────────── */}
      {simulating && (
        <SimulatePackDialog
          config={draft}
          cardsPerPack={Number(cardsPerPack) || 1}
          styles={styles}
          title={isStandard ? "Standard Pack" : name.trim() || "New pack"}
          onClose={closeSimulating}
        />
      )}

      {/* ── Add dialog ───────────────────────────────────────────────── */}
      {adding && (
        <Modal title={`Add to ${tierLabel(adding)}`} onClose={closeAdd}>
          <div role="tablist" aria-label="What to add" className="grid shrink-0 grid-cols-2 gap-1 sm:grid-cols-5 rounded-2xl bg-zinc-100 p-1.5 dark:bg-zinc-800">
            {(
              [
                ["cards", "Saved cards"],
                ["photos", "Original photos"],
                ["members", "Members' cars"],
                ["registrations", "Registrations"],
                ["styles", "Styles"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={addTab === id}
                onClick={() => {
                  setAddTab(id);
                  setPickedStyle(null);
                }}
                className={`min-h-11 rounded-xl px-2 text-sm font-black transition-colors ${
                  addTab === id ? "bg-white shadow-sm dark:bg-zinc-700" : "text-zinc-600 hover:bg-white/60 dark:text-zinc-300 dark:hover:bg-zinc-700/50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {addTab === "photos" && (
            <OriginalPhotoCard
              tier={adding}
              styles={styles}
              onCardAdded={(card, variant) => {
                onCardCreated(card);
                addEntry(adding, "card", card.id, variant);
                onNotify({ text: `Saved “${card.name}” to the library and added it to ${tierLabel(adding)}. Save the pack to keep this entry.` });
              }}
            />
          )}
          {addTab === "members" && (
            <MemberCarPicker
              tier={adding}
              styles={styles}
              onImported={(card, variant) => {
                onCardCreated(card);
                addEntry(adding, "card", card.id, variant);
                onNotify({
                  text: `Added "${card.name}" to ${tierLabel(adding)} with ${describeVariant(variant)}. The member's car is saved as a set card once and reused if you pick it again. Save the pack to keep your changes.`,
                });
              }}
              onImportedMany={(items, failed) => {
                items.forEach((i) => onCardCreated(i.card));
                const { added, skipped } = addCardEntries(
                  adding,
                  items.map((i) => ({ refId: i.card.id, variant: i.variant }))
                );
                const parts = [
                  `Added ${added} member car${added === 1 ? "" : "s"} to ${tierLabel(adding)}.`,
                  skipped > 0 ? `${skipped} ${skipped === 1 ? "was" : "were"} already included or beyond the rarity limit and skipped.` : "",
                  failed.length > 0 ? `Could not add: ${failed.join("; ")}.` : "",
                  "Each car is saved as a set card once. Set their chances below, then save the pack to keep your changes.",
                ].filter(Boolean);
                onNotify({ text: parts.join(" "), error: failed.length > 0 && added === 0 });
              }}
            />
          )}

          {addTab === "registrations" && (
            <RegistrationCardPicker
              tier={adding}
              styles={styles}
              onCardAdded={(card, variant) => {
                onCardCreated(card);
                addEntry(adding, "card", card.id, variant);
                onNotify({
                  text: `Saved "${card.name}" as a new ${tierLabel(adding)} set card from a registration and added it. Save the pack to keep your changes.`,
                });
              }}
            />
          )}

          {addTab === "cards" && (
            <SavedSetCardPicker
              initialCardId={reviewId}
              tier={adding}
              styles={styles}
              cards={cards.filter((c) => !draft.rarities[adding].some((e) => e.kind === "card" && e.refId === c.id))}
              onAdd={(card, variant, created) => {
                if (created) onCardCreated(card);
                addEntry(adding, "card", card.id, variant);
                onNotify({
                  text: created
                    ? `Saved "${card.name}" as a new ${tierLabel(adding)} set card and added it. Your original card is unchanged. Save the pack to keep your changes.`
                    : `Added "${card.name}" to ${tierLabel(adding)}${variant ? ` with ${describeVariant(variant)}` : ""}. The saved card is unchanged and no new card was saved. Save the pack to keep your changes.`,
                });
              }}
              room={Math.max(0, MAX_ENTRIES_PER_RARITY - draft.rarities[adding].length)}
              onAddMany={(items) => {
                const { added, skipped } = addCardEntries(
                  adding,
                  items.map((i) => ({ refId: i.card.id, variant: i.variant }))
                );
                onNotify({
                  text: [
                    `Added ${added} saved card${added === 1 ? "" : "s"} to ${tierLabel(adding)}.`,
                    skipped > 0 ? `${skipped} ${skipped === 1 ? "was" : "were"} already included or beyond the rarity limit and skipped.` : "",
                    "The saved cards are unchanged and nothing new was saved. Set their chances below, then save the pack to keep your changes.",
                  ]
                    .filter(Boolean)
                    .join(" "),
                });
              }}
            />
          )}

          {addTab === "styles" &&
            (() => {
              const inRarity = new Set(draft.rarities[adding].filter((e) => e.kind === "style").map((e) => e.refId));
              if (pickedStyle) {
                return (
                  <StyleCardWizard
                    tier={adding}
                    style={pickedStyle}
                    styles={styles}
                    alreadyInRarity={inRarity.has(pickedStyle.id)}
                    onBack={() => setPickedStyle(null)}
                    onUseStyle={() => {
                      addEntry(adding, "style", pickedStyle.id);
                      onNotify({
                        text: `Added the style "${pickedStyle.name}" to ${tierLabel(adding)}. Set its chance below, then save the pack.`,
                      });
                    }}
                    onCardAdded={(card, variant) => {
                      onCardCreated(card);
                      addEntry(adding, "card", card.id, variant);
                      onNotify({
                        text: `Saved "${card.name}" as a new ${tierLabel(adding)} set card in the style "${pickedStyle.name}" and added it. Save the pack to keep your changes.`,
                      });
                    }}
                  />
                );
              }
              return (
                <div>
                  <p className={labelCls}>Styles</p>
                  <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
                    Choose a style to use it on this rarity, or to make a card in it from a member&apos;s car or your own picture. To restyle an existing card, choose Saved cards.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {styles.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setPickedStyle(s)}
                        aria-label={`Choose style ${s.name}${inRarity.has(s.id) ? " (already on this rarity)" : ""}`}
                        className="w-28 text-left"
                      >
                        <FullArtCard card={stylePreviewCard(s, adding)} />
                        <span className="mt-1 block truncate text-xs font-bold">{s.name}</span>
                        {presetById.has(s.id) && <span className="block text-[11px] font-semibold text-teal-700 dark:text-teal-300">Animated preset</span>}
                        {inRarity.has(s.id) && <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">On this rarity</span>}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}
        </Modal>
      )}

      {/* ── Card editor ──────────────────────────────────────────────── */}
      {editing &&
        (() => {
          const entry = draft.rarities[editing.tier][editing.index];
          const saved = entry ? cardById.get(entry.refId) : undefined;
          if (!entry || !saved) return null;
          return (
            <EntryEditorDialog
              mode="rarity"
              tier={editing.tier}
              saved={saved}
                            variant={entry.variant}
              displayPullable={entry.displayPullable === true}
              styles={styles}
              onApply={(variant, displayPullable) => {
                setEntryVariant(editing.tier, editing.index, variant, displayPullable);
                setEditing(null);
                onNotify({ text: `Updated "${saved.name}" on ${tierLabel(editing.tier)}. The saved card is unchanged. Save the pack to keep your changes.` });
              }}
                            onSaveAsNew={async (variant, displayPullable) => {
                const error = await saveEntryAsCardWith(editing.tier, editing.index, variant, displayPullable);
                if (!error) setEditing(null);
                return error;
              }}
              onClose={closeEditing}
            />
          );
        })()}

      {/* ── Stats dialog ─────────────────────────────────────────────── */}
      {statsFor &&
        (() => {
          const entry = draft.rarities[statsFor.tier][statsFor.index];
          const saved = entry ? cardById.get(entry.refId) : undefined;
          if (!entry || !saved) return null;
          return (
            <EntryStatsDialog
              title={`Stats for ${saved.name} on ${tierLabel(statsFor.tier)}`}
              tier={statsFor.tier}
              saved={saved}
              variant={entry.variant}
              onApply={(fields) => {
                setEntryStats(statsFor.tier, statsFor.index, fields);
                setStatsFor(null);
              }}
              onClose={closeStats}
            />
          );
        })()}

      {/* ── Detail dialog ────────────────────────────────────────────── */}
      {detail && (
        <Modal
          title={
            detail.kind === "generated"
              ? `Normal ${tierLabel(detail.tier)} card`
              : detail.kind === "style"
                ? detail.style.name
                : detail.card.name
          }
          onClose={() => setDetail(null)}
        >
          {detail.kind === "generated" && <GeneratedDetails tier={detail.tier} />}
          {detail.kind === "style" && <StyleDetails style={detail.style} tier={detail.tier} />}
          {detail.kind === "card" && <FixedCardDetails card={detail.card} />}
        </Modal>
      )}
    </div>
  );
}
