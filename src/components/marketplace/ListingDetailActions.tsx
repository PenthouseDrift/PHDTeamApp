"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { formatGBP } from "@/lib/pricing";
import styles from "./ListingDetailActions.module.css";
import {
  adjustVariantSold,
  deleteListing,
  setListingStatus,
  setListingSoldCount,
  sellAsboRcUnits,
  addListingStock,
  addVariantStock,
  addListingVariant,
} from "@/actions/marketplace";

export interface DetailVariant {
  id: string;
  name: string;
  price: number;
  quantity: number;
  soldCount: number;
  reservedCount?: number;
}

interface ListingDetailActionsProps {
  heading: string;
  price: number;
  reservedCount: number;
  soldByPhd: boolean;
  listingId: string;
  initialStatus: "available" | "sold";
  quantity?: number;
  initialSoldCount?: number;
  soldByAsboRc?: boolean;
  /** "Facilitated by PHD" listings also take an owner payout on each variation. */
  facilitatedByPhd?: boolean;
  /** Whether this listing uses per-option variants (stock managed per variant). */
  hasVariations?: boolean;

  variants?: DetailVariant[];
  /** Label the listing uses for its variations (e.g. "Size"), defaults to "option". */
  variationLabel?: string;
}

export function ListingDetailActions({
  heading,
  price,
  reservedCount,
  soldByPhd,
  listingId,
  initialStatus,
  quantity = 1,
  initialSoldCount = 0,
  soldByAsboRc = false,
  facilitatedByPhd = false,
  hasVariations = false,
  variants: initialVariants = [],
  variationLabel,
}: ListingDetailActionsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState(initialStatus);
  const [soldCount, setSoldCount] = useState(initialSoldCount);
  // For ASBO-RC, quantity IS the available stock. We keep a local copy so the
  // control updates immediately after a sale.
  const [asboAvailable, setAsboAvailable] = useState(Math.max(0, quantity));
  // Total quantity (restockable). For ASBO this doubles as live available.
  const [quantityState, setQuantityState] = useState(Math.max(0, quantity));
  const [addQty, setAddQty] = useState("1");
  const [variantAddQty, setVariantAddQty] = useState<Record<string, string>>({});
  const [variants, setVariants] = useState(initialVariants);
  const [mode, setMode] = useState<"Sales" | "Restock" | "New option">("Sales");
  const [changedVariantId, setChangedVariantId] = useState<string | null>(null);
  // Confirmation / error for stock and sales changes on the page itself.
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string; n: number } | null>(null);
  const flash = (tone: "ok" | "error", text: string) =>
    setNotice((prev) => ({ tone, text, n: (prev?.n ?? 0) + 1 }));
  useEffect(() => {
    if (!notice || notice.tone === "error") return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!changedVariantId) return;
    const t = setTimeout(() => setChangedVariantId(null), 2500);
    return () => clearTimeout(t);
  }, [changedVariantId, variants]);
  const optionWord = (variationLabel || "option").toLowerCase();

  // The "add a new variation" form: a name, its own price, and starting stock.
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState(() =>
    initialVariants.length > 0 ? String(initialVariants[0].price) : "",
  );
  const [newQty, setNewQty] = useState("1");
  const [newConsignment, setNewConsignment] = useState("");
  const [newPayout, setNewPayout] = useState("");
  const [newError, setNewError] = useState<string | null>(null);
  const [newNote, setNewNote] = useState<string | null>(null);

  // Variant listings keep their stock on each variation: the listing-level quantity is everything
  // ever stocked, so what is left is the sum of each variation's remaining units.
  const variantTotal = variants.reduce((s, v) => s + v.quantity, 0);
  const variantAvailable = variants.reduce((s, v) => s + Math.max(0, v.quantity - v.soldCount), 0);

  const totalUnits = hasVariations ? Math.max(1, variantTotal) : Math.max(1, quantityState);
  // Physical stock remaining (ignores holds).
  const inStock = hasVariations
    ? variantAvailable
    : soldByAsboRc
      ? asboAvailable
      : Math.max(0, totalUnits - soldCount);
  // Units still in stock (holds are managed in the Reservations panel).
  const available = inStock;
  const multiUnit = totalUnits > 1;

  const addStock = () => {
    const n = Math.max(1, Math.floor(Number(addQty)) || 1);
    startTransition(async () => {
      const result = await addListingStock(listingId, n);
      if (result.success) {
        setAddQty("1");
        setQuantityState(result.data.quantity);
        if (soldByAsboRc) setAsboAvailable(result.data.available);
        setStatus(result.data.status);
        flash("ok", `Stock updated. Added ${n}, now ${result.data.available} in stock.`);
      } else {
        flash("error", result.error);
      }
    });
  };

  const addStockToVariant = (variantId: string) => {
    const n = Math.max(1, Math.floor(Number(variantAddQty[variantId] ?? 1)) || 1);
    startTransition(async () => {
      const result = await addVariantStock(listingId, variantId, n);
      if (result.success) {
        setVariants((list) =>
          list.map((v) => (v.id === variantId ? { ...v, quantity: result.data.variantQuantity } : v)),
        );
        setStatus(result.data.status);
        const name = variants.find((v) => v.id === variantId)?.name ?? optionWord;
        setVariantAddQty((current) => ({ ...current, [variantId]: "1" }));
        setChangedVariantId(variantId);
        flash("ok", `Stock updated. Added ${n} to ${name}.`);
      } else {
        flash("error", result.error);
      }
    });
  };

  const addNewVariant = () => {
    setNewError(null);
    setNewNote(null);
    const name = newName.trim();
    if (!name) {
      setNewError(`Give the new ${optionWord} a name.`);
      return;
    }
    if (variants.some((v) => v.name.trim().toLowerCase() === name.toLowerCase())) {
      setNewError(`There is already a ${optionWord} called "${name}".`);
      return;
    }
    const price = Number(newPrice);
    if (newPrice.trim() === "" || !Number.isFinite(price) || price < 0) {
      setNewError("Enter a price for it.");
      return;
    }
    startTransition(async () => {
      const result = await addListingVariant(listingId, {
        name,
        price,
        quantity: Math.max(0, Math.floor(Number(newQty)) || 0),
        consignmentPrice: soldByAsboRc && newConsignment.trim() !== "" ? Number(newConsignment) : null,
        ownerPayoutPrice: facilitatedByPhd && newPayout.trim() !== "" ? Number(newPayout) : null,
      });
      if (result.success) {
        const added = result.data.variant;
        setVariants((list) => [
          ...list,
          {
            id: added.id,
            name: added.name,
            price: added.price,
            quantity: added.quantity,
            soldCount: added.soldCount,
          },
        ]);
        setStatus(result.data.status);
        setNewName("");
        setNewQty("1");
        setNewConsignment("");
        setNewPayout("");
        setNewNote(`Added ${added.name}.`);
      } else {
        setNewError(result.error);
      }
    });
  };

  const payoutWarning =
    soldByAsboRc || facilitatedByPhd
      ? "This only restores stock. The original sale stays in the payout report and must be corrected separately."
      : "";
  const handleToggleSold = () => {
    if (status === "sold" && payoutWarning && !confirm(payoutWarning + " Restore stock?")) return;
    if (status !== "sold" && available > 1) {
      const warning = held ? ` This includes ${held} reserved.` : "";
      if (!confirm(`Mark all ${available} remaining units as sold?${warning}`)) return;
    }
    const next = status === "sold" ? "available" : "sold";
    startTransition(async () => {
      try {
        const result = await setListingStatus(listingId, next);
        if (result.success) {
          setStatus(result.data.status);
          setSoldCount(next === "sold" ? totalUnits : 0);
          flash("ok", next === "sold" ? "Marked as sold." : "Marked as available again.");
        } else {
          flash("error", result.error);
        }
      } catch (error) {
        console.error("[marketplace] could not update listing status:", error);
        flash("error", "Couldn't update this listing. Please refresh the page and try again.");
      }
    });
  };

  const adjustSold = (delta: number) => {
    if (delta < 0 && payoutWarning && !confirm(payoutWarning + " Restore one unit?")) return;
    const target = Math.min(totalUnits, Math.max(0, soldCount + delta));
    if (target === soldCount) return;
    startTransition(async () => {
      const result = await setListingSoldCount(listingId, target);
      if (result.success) {
        setSoldCount(result.data.soldCount);
        setStatus(result.data.status);
        flash(
          "ok",
          `${delta > 0 ? "Sale recorded" : "Stock restored"}. ${result.data.soldCount} of ${totalUnits} sold, ${Math.max(0, totalUnits - result.data.soldCount)} left.`,
        );
      } else {
        flash("error", result.error);
      }
    });
  };

  // ASBO-RC: record one sale (decrements available + logs a ledger sale).
  const sellOne = () => {
    startTransition(async () => {
      const result = await sellAsboRcUnits(listingId, 1);
      if (result.success) {
        setAsboAvailable(result.data.available);
        setQuantityState(result.data.available);
        setStatus(result.data.status);
        flash("ok", `Sale recorded and logged to the ASBO-RC ledger. ${result.data.available} left.`);
      } else {
        flash("error", result.error);
      }
    });
  };

  // Variant listings: sell (or undo) one unit of a chosen variation.
  const adjustVariant = (variantId: string, delta: number) => {
    if (delta < 0 && payoutWarning && !confirm(payoutWarning + " Restore one unit?")) return;
    startTransition(async () => {
      const result = await adjustVariantSold(listingId, variantId, delta);
      if (result.success) {
        setVariants((list) =>
          list.map((v) => (v.id === variantId ? { ...v, soldCount: result.data.variantSoldCount } : v)),
        );
        setStatus(result.data.status);
        const v = variants.find((x) => x.id === variantId);
        if (v) {
          const left = Math.max(0, v.quantity - result.data.variantSoldCount);
          const text =
            delta > 0
              ? `Sale recorded. 1 ${v.name} sold, ${left} left.`
              : `Stock restored. ${v.name} now has ${left} left.`;
          setChangedVariantId(variantId);
          flash("ok", text);
        }
      } else {
        flash("error", result.error);
      }
    });
  };

  const handleDelete = () => {
    if (!confirm("Delete this listing? This cannot be undone.")) return;
    startTransition(async () => {
      const result = await deleteListing(listingId);
      if (result.success) {
        router.push("/marketplace");
      } else {
        flash("error", result.error);
      }
    });
  };

  const heldFor = (v: DetailVariant) => Math.min(Math.max(0, v.quantity - v.soldCount), v.reservedCount ?? 0);
  const held = hasVariations
    ? variants.reduce((n, v) => n + heldFor(v), 0)
    : Math.min(available, reservedCount || 0);
  function recordOne(v?: DetailVariant) {
    const free = v ? v.quantity - v.soldCount - heldFor(v) : available - held;
    if (free <= 0 && !confirm("All remaining units are reserved. Record a sale anyway?")) return;
    if (v) adjustVariant(v.id, 1);
    else if (soldByAsboRc) sellOne();
    else if (multiUnit) adjustSold(1);
    else handleToggleSold();
  }
  const source = soldByAsboRc
    ? "ASBO-RC consignment"
    : facilitatedByPhd
      ? "Member · PHD facilitated"
      : soldByPhd
        ? "Penthouse Drift"
        : "Member listing";
  const modes = ["Sales", "Restock", "New option"] as const;
  const restock = (left: number, v?: DetailVariant) => {
    const value = v ? (variantAddQty[v.id] ?? "1") : addQty;
    const amount = Number(value);
    const limit = 10000 - (v?.quantity ?? quantityState);
    const valid = Number.isInteger(amount) && amount > 0 && amount <= limit;
    return (
      <form
        className={styles.restock}
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid || isPending) return;
          if (v) addStockToVariant(v.id);
          else addStock();
        }}
      >
        <label>
          Units to add
          <input
            aria-label={v ? `Units to add to ${v.name}` : "Units to add to stock"}
            type="number"
            inputMode="numeric"
            min={1}
            max={limit}
            required
            value={value}
            onChange={(e) => {
              const next = e.target.value;
              if (v) setVariantAddQty((m) => ({ ...m, [v.id]: next }));
              else setAddQty(next);
            }}
          />
        </label>
        <button
          className={styles.primary}
          disabled={isPending || !valid}
          type="submit"
          aria-label={v ? `Add stock to ${v.name}` : "Add stock"}
        >
          + Add stock
        </button>
        <small>
          {amount > limit ? `Maximum addition: ${limit}` : "In stock after delivery"}{" "}
          <strong>{valid ? left + amount : "—"}</strong>
        </small>
      </form>
    );
  };

  return (
    <div className={styles.panel} aria-busy={isPending}>
      <header>
        <div className={styles.title}>
          <div>
            <span>{source}</span>
            <h2>{heading}</h2>
          </div>
          <Link href={`/marketplace/${listingId}/edit`} prefetch={false} aria-label="Edit listing">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 5 4 4M4 20l4.5-1L21 6.5 17.5 3 5 15.5Z" />
            </svg>
            Edit
          </Link>
        </div>
        <dl>
          <div>
            <dt>In stock</dt>
            <dd>{available}</dd>
          </div>
          <div>
            <dt>Reserved</dt>
            <dd>{held}</dd>
          </div>
          <div>
            <dt>Free to sell</dt>
            <dd>{available - held}</dd>
          </div>
        </dl>
      </header>
      <div className={styles.body}>
        <div role="group" aria-label="Listing actions" className={styles.modes}>
          {modes.map((m) =>
            m === "New option" && !hasVariations ? null : (
              <button type="button" key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
                {m}
              </button>
            ),
          )}
        </div>
        {notice && (
          <div role="status" className={styles.notice} data-tone={notice.tone}>
            {notice.text}
            <button type="button" aria-label="Dismiss message" onClick={() => setNotice(null)}>
              ×
            </button>
          </div>
        )}
        {mode === "New option" ? (
          <form
            className={styles.create}
            onSubmit={(e) => {
              e.preventDefault();
              if (!isPending) addNewVariant();
            }}
          >
            <label className={styles.wide}>
              New {optionWord} name
              <input required maxLength={60} value={newName} onChange={(e) => setNewName(e.target.value)} />
            </label>
            <label>
              Price (£)
              <input
                type="number"
                inputMode="decimal"
                required
                min={0}
                step=".01"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
              />
            </label>
            <label>
              Starting stock
              <input
                type="number"
                inputMode="numeric"
                required
                min={0}
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
              />
            </label>
            {soldByAsboRc && (
              <label className={styles.wide}>
                ASBO consignment price (£)
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step=".01"
                  placeholder="Defaults to sale price"
                  value={newConsignment}
                  onChange={(e) => setNewConsignment(e.target.value)}
                />
              </label>
            )}
            {facilitatedByPhd && !soldByAsboRc && (
              <label className={styles.wide}>
                Owner payout (£)
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step=".01"
                  placeholder="Defaults to sale price"
                  value={newPayout}
                  onChange={(e) => setNewPayout(e.target.value)}
                />
              </label>
            )}
            <button type="submit" disabled={isPending} className={styles.primary + " " + styles.wide}>
              {isPending ? "Adding…" : `Add ${optionWord}`}
            </button>
            {newError && (
              <p role="alert" className={styles.wide}>
                {newError}
              </p>
            )}
            {newNote && !newError && (
              <p role="status" className={styles.wide}>
                {newNote}
              </p>
            )}
          </form>
        ) : (
          <>
            {mode === "Restock" ? (
              <p>Increase stock without recording a sale.</p>
            ) : (
              <p>
                {soldByAsboRc
                  ? "Each sale is recorded in the ASBO-RC report."
                  : facilitatedByPhd
                    ? "Each sale records a payout for the owner."
                    : "Record sales made in person."}
              </p>
            )}
            {held > 0 && mode === "Sales" && (
              <p className={styles.warning}>
                Stock includes reserved units. Check reservations before recording a sale.
              </p>
            )}
            {hasVariations ? (
              <ul className={styles.rows}>
                {variants.map((v) => {
                  const left = Math.max(0, v.quantity - v.soldCount);
                  return (
                    <li key={v.id} data-changed={changedVariantId === v.id}>
                      <div className={styles.line}>
                        <div>
                          <strong>{v.name}</strong> · {formatGBP(v.price)}
                          <small>
                            {left ? `${left} in stock` : "Sold out"} · {v.soldCount} sold
                            {heldFor(v) > 0 && ` · ${heldFor(v)} reserved`}
                          </small>
                        </div>
                        {mode === "Sales" && (
                          <button
                            type="button"
                            className={styles.primary}
                            onClick={() => recordOne(v)}
                            aria-label={`Mark 1 ${v.name} sold`}
                            disabled={isPending || !left}
                          >
                            Sell 1
                          </button>
                        )}
                      </div>
                      {mode === "Restock"
                        ? restock(left, v)
                        : v.soldCount > 0 && (
                            <button
                              type="button"
                              className={styles.secondary}
                              onClick={() => adjustVariant(v.id, -1)}
                              disabled={isPending}
                              aria-label={`Restore one ${v.name} to stock`}
                            >
                              Restore 1 to stock
                            </button>
                          )}
                    </li>
                  );
                })}
              </ul>
            ) : mode === "Restock" ? (
              restock(available)
            ) : (
              <>
                <div className={styles.line}>
                  <div>
                    <strong>{formatGBP(price)}</strong> per unit
                    <small>
                      {!available
                        ? "Sold out"
                        : soldByAsboRc
                          ? `${available} in stock`
                          : `${soldCount} of ${totalUnits} sold`}
                    </small>
                  </div>
                  <button
                    type="button"
                    className={styles.primary}
                    disabled={isPending || available === 0}
                    onClick={() => recordOne()}
                  >
                    {available ? "Record a sale" : "Sold out"}
                  </button>
                </div>
                {!soldByAsboRc && (
                  <div className={styles.extras}>
                    {soldCount > 0 && multiUnit && (
                      <button type="button" disabled={isPending} onClick={() => adjustSold(-1)}>
                        Restore 1 to stock
                      </button>
                    )}
                    {(status === "sold" || available > 1) && (
                      <button type="button" disabled={isPending} onClick={handleToggleSold}>
                        {status === "sold" ? (multiUnit ? "Restore all stock" : "Mark available") : "Mark all sold"}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
        <details className={styles.options}>
          <summary>Listing options</summary>
          <button type="button" disabled={isPending} onClick={handleDelete}>
            Delete listing
          </button>
        </details>
      </div>
    </div>
  );
}
