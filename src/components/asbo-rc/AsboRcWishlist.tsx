"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addWishlistItem, removeWishlistItem, requestWishlistItem, updateWishlistItem } from "@/actions/asbo-rc-wishlist";
import { WISHLIST_LIMITS, type WishlistItem } from "@/lib/asbo-rc-wishlist";

const inputCls =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";
const labelCls = "mb-1 block text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400";
const primaryBtn =
  "inline-flex min-h-10 items-center justify-center rounded-lg bg-teal-600 px-4 text-sm font-bold text-white transition-colors hover:bg-teal-500 disabled:opacity-50";
const secondaryBtn =
  "inline-flex min-h-10 items-center justify-center rounded-lg border border-zinc-300 px-4 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800";

interface FormState {
  name: string;
  url: string;
  description: string;
  quantity: string;
}

const EMPTY: FormState = { name: "", url: "", description: "", quantity: "" };

/** The add / edit form. `item` is set when editing. */
function WishlistForm({
  item,
  request = false,
  onDone,
  onCancel,
}: {
  item?: WishlistItem;
  /** A member asking for an item from the marketplace, rather than an admin editing the list. */
  request?: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const [form, setForm] = useState<FormState>(
    item ? { name: item.name, url: item.url, description: item.description, quantity: item.quantity === null ? "" : String(item.quantity) } : EMPTY
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const set = (key: keyof FormState) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      // An empty quantity is a general request, with no set amount.
      const payload = { ...form, quantity: form.quantity.trim() === "" ? null : Number(form.quantity) };
      const res = request
        ? await requestWishlistItem(payload)
        : item
          ? await updateWishlistItem(item.id, payload)
          : await addWishlistItem(payload);
      if (res.success) onDone();
      else setError(res.error);
    });
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3 dark:border-teal-900/50 dark:bg-teal-950/20 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
        <div>
          <label htmlFor={`${id}-name`} className={labelCls}>
            Name
          </label>
          <input
            id={`${id}-name`}
            className={inputCls}
            value={form.name}
            onChange={set("name")}
            maxLength={WISHLIST_LIMITS.name}
            required
            placeholder="e.g. Yokomo YD-2 chassis kit"
          />
        </div>
        <div>
          <label htmlFor={`${id}-qty`} className={labelCls}>
            Quantity <span className="font-medium normal-case tracking-normal">(optional)</span>
          </label>
          <input
            id={`${id}-qty`}
            className={inputCls}
            type="number"
            inputMode="numeric"
            min={1}
            max={WISHLIST_LIMITS.maxQuantity}
            step={1}
            value={form.quantity}
            onChange={set("quantity")}
            placeholder="Any"
            aria-describedby={`${id}-qty-hint`}
          />
          <p id={`${id}-qty-hint`} className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
            Leave empty for a general request.
          </p>
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-url`} className={labelCls}>
          Link to the product
        </label>
        <input
          id={`${id}-url`}
          className={inputCls}
          type="url"
          inputMode="url"
          value={form.url}
          onChange={set("url")}
          maxLength={WISHLIST_LIMITS.url}
          placeholder="https://"
        />
      </div>
      <div>
        <label htmlFor={`${id}-desc`} className={labelCls}>
          Description
        </label>
        <textarea
          id={`${id}-desc`}
          className={`${inputCls} min-h-20 resize-y`}
          value={form.description}
          onChange={set("description")}
          maxLength={WISHLIST_LIMITS.description}
          placeholder="Colour, size, who asked for it…"
        />
      </div>
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={isPending} className={primaryBtn}>
          {isPending ? "Saving…" : request ? "Send request" : item ? "Save changes" : "Add to wishlist"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={isPending} className={secondaryBtn}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/**
 * The customer wishlist at the top of the ASBO-RC page: what customers have asked for, with a link to each product. Admins
 * add, edit and remove items here. `readOnly` is the ASBO-RC partner's view: the same list, with nothing to change.
 */
export function AsboRcWishlist({ items, readOnly = false }: { items: WishlistItem[]; readOnly?: boolean }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const done = () => {
    setAdding(false);
    setEditingId(null);
    router.refresh();
  };

  const remove = (item: WishlistItem) => {
    if (!confirm(`Remove "${item.name}" from the wishlist?`)) return;
    setError(null);
    setBusyId(item.id);
    startTransition(async () => {
      const res = await removeWishlistItem(item.id);
      setBusyId(null);
      if (res.success) router.refresh();
      else setError(res.error);
    });
  };

  // Only requests with a set quantity add to the total; general ones ("any") have no amount to add.
  const totalWanted = items.reduce((sum, i) => sum + (i.quantity ?? 0), 0);
  const generalCount = items.filter((i) => i.quantity === null).length;

  return (
    <section
      aria-label="Customer wishlist"
      className="overflow-hidden rounded-xl border border-teal-200 bg-white shadow-sm dark:border-teal-900/50 dark:bg-zinc-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-200 bg-teal-50 px-4 py-3 dark:border-teal-900/50 dark:bg-teal-950/30">
        <div className="flex items-center gap-2">
          <span className="text-lg" aria-hidden>
            🛒
          </span>
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-teal-700 dark:text-teal-300">Customer wishlist</h2>
            <p className="text-[11px] text-teal-700/80 dark:text-teal-300/70">
              {items.length === 0
                ? readOnly
                  ? "Nothing requested right now"
                  : "Products customers have asked for"
                : `${items.length} request${items.length === 1 ? "" : "s"}${totalWanted > 0 ? ` · ${totalWanted.toLocaleString("en-GB")} wanted in all` : ""}${
                    generalCount > 0 ? ` · ${generalCount} general` : ""
                  }`}
            </p>
          </div>
        </div>
        {!adding && !readOnly && (
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setAdding(true);
            }}
            className={primaryBtn}
          >
            + Add item
          </button>
        )}
      </div>

      <div className="space-y-3 p-4">
        {adding && !readOnly && <WishlistForm onDone={done} onCancel={() => setAdding(false)} />}

        {error && (
          <p role="alert" className="text-sm font-semibold text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        {items.length === 0 && !adding ? (
          <p className="rounded-xl border border-dashed border-zinc-200 p-6 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            {readOnly
              ? "Nothing on the wishlist right now. Products customers ask for will appear here."
              : "Nothing on the wishlist yet. Add a product a customer has asked for, with a link so it&apos;s easy to find."}
          </p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {items.map((item) =>
              editingId === item.id && !readOnly ? (
                <li key={item.id} className="py-3">
                  <WishlistForm item={item} onDone={done} onCancel={() => setEditingId(null)} />
                </li>
              ) : (
                <li key={item.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
                  <span
                    className="mt-0.5 inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg bg-teal-100 px-2 text-sm font-black tabular-nums text-teal-800 dark:bg-teal-500/20 dark:text-teal-200"
                    aria-label={item.quantity === null ? "General request, any quantity" : `Quantity ${item.quantity}`}
                  >
                    {item.quantity === null ? "Any" : `×${item.quantity}`}
                  </span>
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="break-words text-sm font-bold text-zinc-900 dark:text-zinc-100">{item.name}</p>
                    {item.description && (
                      <p className="mt-0.5 whitespace-pre-line break-words text-xs text-zinc-600 dark:text-zinc-400">{item.description}</p>
                    )}
                    {item.requestedBy && (
                      <p className="mt-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        Requested by {item.requestedBy.name} in the marketplace
                      </p>
                    )}
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-block break-all text-xs font-semibold text-teal-700 underline-offset-2 hover:underline dark:text-teal-300"
                      >
                        View product ↗
                      </a>
                    )}
                  </div>
                  {!readOnly && (
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAdding(false);
                        setEditingId(item.id);
                      }}
                      disabled={isPending}
                      className={`${secondaryBtn} min-h-9 px-3 text-xs`}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(item)}
                      disabled={isPending}
                      aria-label={`Remove ${item.name}`}
                      className="inline-flex min-h-9 items-center justify-center rounded-lg border border-red-300 px-3 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      {busyId === item.id ? "Removing…" : "Remove"}
                    </button>
                  </div>
                  )}
                </li>
              )
            )}
          </ul>
        )}
      </div>
    </section>
  );
}

/** The "Request an item" form in the marketplace. Adds the request to the ASBO-RC customer wishlist. */
export function WishlistRequestForm() {
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/50 p-4 text-sm dark:border-teal-900/50 dark:bg-teal-950/20">
        <p className="font-bold text-teal-800 dark:text-teal-200">Thanks, your request has been sent.</p>
        <p className="text-zinc-600 dark:text-zinc-400">We&apos;ll look at getting it in. You can request another item if you need to.</p>
        <button type="button" onClick={() => setSent(false)} className={`${secondaryBtn} min-h-10 px-4 text-xs`}>
          Request another item
        </button>
      </div>
    );
  return <WishlistForm request onDone={() => setSent(true)} />;
}
