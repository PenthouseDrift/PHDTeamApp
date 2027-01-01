"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { PHD_SELLER_NAME, stockLocation } from "@/lib/marketplace-seller";
import { DEFAULT_PENTHOUSE_CUT_PCT, round2 } from "@/lib/asbo-rc";
import ImageUploader from "@/components/ui/ImageUploader";
import { createListing, updateListing } from "@/actions/marketplace";
import type { MarketplaceListing, MarketplaceCategory } from "@/types";
import { departments, departmentFor, productTypeFor } from "@/lib/marketplace-categories";

const MAX_DESCRIPTION_LENGTH = 1000;
const MAX_TITLE_LENGTH = 80;

type ContactMethod = "email" | "phone" | "facebook" | "instagram" | "other";

interface ListingFormProps {
  mode: "create" | "edit";
  /** Required in edit mode: the listing being edited. */
  listing?: MarketplaceListing;
  /**
   * Viewer's role resolved on the SERVER (honours dev impersonation reliably,
   * unlike the client useSession() which can be stale). Drives which
   * admin/ASBO-RC-only controls are shown. The server actions re-check anyway.
   */
  viewerRole?: "admin" | "moderator" | "member" | "asbo-rc";
  /**
   * Admin-only (create mode): the list of members an admin can create a listing
   * on behalf of. Empty for non-admins, which hides the picker. When a member
   * is chosen, the listing is owned by them (shows under their profile).
   */
  members?: MemberOption[];
}

interface MemberOption {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

export function ListingForm({ mode, listing, viewerRole, members = [] }: ListingFormProps) {
  const router = useRouter();
  const { data: session } = useSession();
  const [isPending, startTransition] = useTransition();

  const [images, setImages] = useState<string[]>(listing?.images ?? []);
  const [title, setTitle] = useState(listing?.title ?? "");
  const [price, setPrice] = useState(
    listing ? String(listing.price) : ""
  );
  // ASBO consignment base (the 7% split runs on this; uplift above it is kept
  // by Penthouse). Empty => falls back to the sell price.
  const [consignmentPrice, setConsignmentPrice] = useState(
    listing?.consignmentPrice != null ? String(listing.consignmentPrice) : ""
  );
  const [location, setLocation] = useState(listing?.location ?? "");
  const [description, setDescription] = useState(listing?.description ?? "");
  const [category, setCategory] = useState<MarketplaceCategory | "">(listing?.category ?? "");
  const department = departmentFor(category);
  const suggestedType = productTypeFor("", title);
  const [contactName, setContactName] = useState(listing?.contactName ?? "");
  const [contactMethod, setContactMethod] = useState<ContactMethod>(
    listing?.contactMethod ?? "email"
  );
  const [contactValue, setContactValue] = useState(listing?.contactValue ?? "");
  const [atTrack, setAtTrack] = useState(listing?.atTrack ?? false);
  const [meetAtTrack, setMeetAtTrack] = useState(listing?.meetAtTrack ?? false);
  const [quantity, setQuantity] = useState(
    String(listing?.soldByAsboRc && !listing.hasVariations ? listing.quantity : listing?.quantity || 1)
  );
  const [soldByAsboRc, setSoldByAsboRc] = useState(listing?.soldByAsboRc ?? false);
  const [soldByPhd, setSoldByPhd] = useState(listing?.soldByPhd ?? false);
  const [saveAsDraft, setSaveAsDraft] = useState(listing?.isDraft ?? false);
  // Admin "sell on behalf of" / owner reassignment. In create mode this starts
  // empty (the admin owns it unless they pick someone). In edit mode it starts
  // as the listing's current owner so admins can change it. `memberQuery` is the
  // search text for filtering the member list.
  const [onBehalfOfUserId, setOnBehalfOfUserId] = useState(
    mode === "edit" ? listing?.userId ?? "" : ""
  );
  const [memberQuery, setMemberQuery] = useState("");
  // "Facilitated by PHD" — available to every seller. PHD sells the item on the
  // owner's behalf at the track; the owner is paid `ownerPayoutPrice` and the
  // club keeps the rest. Separate from ASBO-RC consignment.
  const [facilitatedByPhd, setFacilitatedByPhd] = useState(listing?.facilitatedByPhd ?? false);
  const payoutRef = useRef<HTMLInputElement>(null);
  const [ownerPayoutPrice, setOwnerPayoutPrice] = useState(
    listing?.ownerPayoutPrice != null ? String(listing.ownerPayoutPrice) : ""
  );

  // Variants (available to all sellers). Each has its own price + stock.
  const [hasVariations, setHasVariations] = useState(listing?.hasVariations ?? false);
  const [variationLabel, setVariationLabel] = useState(listing?.variationLabel ?? "");
  const [variants, setVariants] = useState<
    { id?: string; name: string; price: string; consignmentPrice: string; ownerPayoutPrice: string; quantity: string }[]
  >(
    listing?.variants?.length
      ? listing.variants.map((v) => ({
          id: v.id,
          name: v.name,
          price: String(v.price),
          consignmentPrice: v.consignmentPrice != null ? String(v.consignmentPrice) : "",
          ownerPayoutPrice: v.ownerPayoutPrice != null ? String(v.ownerPayoutPrice) : "",
          quantity: String(v.quantity),
        }))
      : [{ name: "", price: "", consignmentPrice: "", ownerPayoutPrice: "", quantity: "1" }]
  );

  const [error, setError] = useState<string | null>(null);

  const addVariant = () =>
    setVariants((vs) => [...vs, { name: "", price: "", consignmentPrice: "", ownerPayoutPrice: "", quantity: "1" }]);
  const removeVariant = (i: number) =>
    setVariants((vs) => (vs.length > 1 ? vs.filter((_, idx) => idx !== i) : vs));
  const updateVariant = (
    i: number,
    field: "name" | "price" | "consignmentPrice" | "ownerPayoutPrice" | "quantity",
    value: string
  ) => setVariants((vs) => vs.map((v, idx) => (idx === i ? { ...v, [field]: value } : v)));

  const isEdit = mode === "edit";
  // Prefer the server-resolved role (reliable under impersonation); fall back
  // to the client session only if a role wasn't passed in.
  const role = viewerRole ?? session?.user?.role;
  // The member picker is admin-only and needs a member list. Shown in both
  // create mode (sell on behalf of) and edit mode (reassign the owner).
  const canSellOnBehalf = role === "admin" && members.length > 0;
  const selectedMember = members.find((m) => m.id === onBehalfOfUserId) ?? null;
  // Filter the member list by the search text (name or email). Cap the rendered
  // list so a large membership doesn't render thousands of rows.
  const filteredMembers = (() => {
    const q = memberQuery.trim().toLowerCase();
    const list = q
      ? members.filter(
          (m) => m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q)
        )
      : members;
    return list.slice(0, 50);
  })();
  // Only admins and ASBO-RC partners may flag an item as ASBO-RC consignment.
  const canSellForAsboRc = role === "admin" || role === "asbo-rc";
  // Only admins control the standalone "Sold by PHD" badge. ASBO-RC partners
  // don't see it — PHD facilitates the sale, so it's set for them automatically.
  const isAdmin = role === "admin";
  // ASBO consignment always implies the "Sold by PHD" badge.
  const effectiveSoldByPhd = soldByPhd || soldByAsboRc;
  // Items handled in person at the track by PHD (no seller contact needed):
  // Sold-by-PHD / ASBO consignment, OR a member's own item facilitated by PHD.
  const handledAtTrack = effectiveSoldByPhd || facilitatedByPhd;

  const supplier = soldByAsboRc ? "asbo" : soldByPhd && !facilitatedByPhd ? "club" : "member";
  const minQuantity = soldByAsboRc && listing?.soldByAsboRc && listing.quantity === 0 && !listing.hasVariations ? 0 : 1;
  const cutPct = listing?.penthouseCutPct ?? DEFAULT_PENTHOUSE_CUT_PCT;
  const base = Number(consignmentPrice) || Number(price);
  const due = round2(base - round2(base * cutPct / 100));

  // What still blocks posting, recomputed live so the button never fails silently.
  const priceInvalid = price.trim() !== "" && (Number.isNaN(Number(price)) || Number(price) < 0);
  const missing: string[] = [];
  if (images.length === 0) missing.push("Add at least one photo");
  if (title.trim().length < 2) missing.push("Give it a title");
  if (!category) missing.push("Choose a category");
  if (priceInvalid) missing.push("Enter a valid price (0 for free / offers)");
  if (hasVariations && !variationLabel.trim()) missing.push("Label your variations (e.g. Colour)");
  if (!handledAtTrack && !meetAtTrack && !contactValue.trim()) {
    missing.push("Add contact details, or tick “Meet at the track”");
  }

  // Bring a submit error into view; on a long form it's often off-screen.
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error]);

  // Keep the existing storage model. PHD stock and ASBO use the club
  // seller badge. Only a member selling through PHD needs an owner payout.
  const previousLocation = useRef({ location, atTrack });
  function chooseSupplier(next: "club" | "asbo" | "member") {
    if (next === supplier) return;
    if (next === "asbo") {
      previousLocation.current = { location, atTrack };
      const site = stockLocation(true);
      setAtTrack(site.atTrack);
      setLocation(site.location);
    } else if (supplier === "asbo") {
      if (location === PHD_SELLER_NAME) setLocation(previousLocation.current.location);
      setAtTrack(previousLocation.current.atTrack);
    }
    setSoldByAsboRc(next === "asbo");
    setSoldByPhd(next !== "member");
    setFacilitatedByPhd(false);
  }

  // Ticking "Facilitated by PHD" clears the ASBO-RC consignment flag.
  const handleToggleFacilitated = (checked: boolean) => {
    setFacilitatedByPhd(checked);
    if (checked) {
      setSoldByAsboRc(false);
      if (!isAdmin) setSoldByPhd(false);
    }
  };

  const handleUploadComplete = (urls: string[]) => {
    setImages(urls);
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (images.length === 0) {
      setError("Please upload at least one photo of your item.");
      return;
    }
    if (title.trim().length < 2) {
      setError("Please give your listing a title.");
      return;
    }
    if (!category) {
      setError("Please choose a category.");
      return;
    }
    const priceNum = Number(price);
    if (Number.isNaN(priceNum) || priceNum < 0) {
      setError("Please enter a valid price (0 for free / offers).");
      return;
    }
    // ASBO consignment base (non-variant): must be valid and not above sell price.
    const consignmentNum = consignmentPrice.trim() === "" ? undefined : Number(consignmentPrice);
    if (
      soldByAsboRc &&
      !hasVariations &&
      consignmentNum != null &&
      (Number.isNaN(consignmentNum) || consignmentNum < 0 || consignmentNum > priceNum)
    ) {
      setError("Consignment price can't be higher than the sell price.");
      return;
    }
    // Facilitated-by-PHD owner payout (non-variant): must be valid and not above
    // the sell price (the club keeps the difference).
    const ownerPayoutNum = ownerPayoutPrice.trim() === "" ? undefined : Number(ownerPayoutPrice);
    if (
      facilitatedByPhd &&
      !hasVariations &&
      ownerPayoutNum != null &&
      (Number.isNaN(ownerPayoutNum) || ownerPayoutNum < 0 || ownerPayoutNum > priceNum)
    ) {
      setError("Owner payout can't be higher than the sell price.");
      return;
    }
    const quantityNum = hasVariations ? 1 : Math.floor(Number(quantity));
    if (!hasVariations && (Number.isNaN(quantityNum) || quantityNum < minQuantity)) {
      setError("Enter a valid stock quantity.");
      return;
    }

    // Validate variants when enabled.
    let cleanVariants: {
      id?: string;
      name: string;
      price: number;
      consignmentPrice?: number;
      ownerPayoutPrice?: number;
      quantity: number;
    }[] = [];
    if (hasVariations) {
      if (!variationLabel.trim()) {
        setError("Add a label for your variations (e.g. 'Colour').");
        return;
      }
      const rows = variants
        .map((v) => ({
          id: v.id,
          name: v.name.trim(),
          price: Number(v.price),
          consignmentPrice: !soldByAsboRc || v.consignmentPrice.trim() === "" ? undefined : Number(v.consignmentPrice),
          ownerPayoutPrice: !facilitatedByPhd || v.ownerPayoutPrice.trim() === "" ? undefined : Number(v.ownerPayoutPrice),
          quantity: Math.floor(Number(v.quantity)),
        }))
        .filter((v) => v.name.length > 0);
      if (rows.length === 0) {
        setError("Add at least one variation, or turn variations off.");
        return;
      }
      for (const r of rows) {
        if (Number.isNaN(r.price) || r.price < 0) {
          setError(`Enter a valid price for "${r.name}".`);
          return;
        }
        if (Number.isNaN(r.quantity) || r.quantity < 0) {
          setError(`Enter a valid quantity for "${r.name}".`);
          return;
        }
        if (
          soldByAsboRc &&
          r.consignmentPrice != null &&
          (Number.isNaN(r.consignmentPrice) || r.consignmentPrice > r.price)
        ) {
          setError(`Consignment price for "${r.name}" can't be higher than its sell price.`);
          return;
        }
        if (
          facilitatedByPhd &&
          r.ownerPayoutPrice != null &&
          (Number.isNaN(r.ownerPayoutPrice) || r.ownerPayoutPrice > r.price)
        ) {
          setError(`Owner payout for "${r.name}" can't be higher than its sell price.`);
          return;
        }
      }
      const names = rows.map((r) => r.name.toLowerCase());
      if (new Set(names).size !== names.length) {
        setError("Each variation must have a unique name.");
        return;
      }
      cleanVariants = rows;
    }
    // Sold-by-PHD / ASBO consignment / facilitated items are handled in person
    // at the track by PHD, so no seller contact is required.
    const boughtAtTrack = handledAtTrack;
    if (!boughtAtTrack && !meetAtTrack && !contactValue.trim()) {
      setError("Add contact details, or tick 'Meet at the track'.");
      return;
    }
    if (!session?.user?.id) {
      setError("You must be signed in.");
      return;
    }

    const payload = {
      title: title.trim(),
      description: description.trim() || undefined,
      category: category as MarketplaceCategory,
      price: priceNum,
      images,
      location: location.trim() || undefined,
      contactName: contactName.trim() || undefined,
      contactMethod,
      contactValue: contactValue.trim(),
      atTrack,
      meetAtTrack,
      quantity: quantityNum,
      // Only send the flags when the viewer is allowed to set them; the server
      // re-checks the role before trusting these.
      soldByAsboRc: canSellForAsboRc ? soldByAsboRc : undefined,
      // Admins set the badge directly; ASBO implies it (server enforces too).
      soldByPhd: isAdmin ? effectiveSoldByPhd : undefined,
      // Draft is only meaningful at creation (editing never flips draft/live —
      // that's done via Publish). Admin/ASBO-RC only; server re-checks.
      isDraft: !isEdit && canSellForAsboRc ? saveAsDraft : undefined,
      // Variants (any seller). When off, send false so an edit can also clear them.
      hasVariations,
      variationLabel: hasVariations ? variationLabel.trim() : "",
      variants: hasVariations ? cleanVariants : [],
      // ASBO consignment base (non-variant). Only sent for ASBO items; omitted
      // (undefined) when blank so it falls back to the sell price server-side.
      consignmentPrice:
        soldByAsboRc && !hasVariations && consignmentNum != null ? consignmentNum : undefined,
      // Facilitated by PHD (available to everyone). The server re-reads the flag
      // and, for facilitated non-variant items, the owner payout (blank =>
      // undefined => owner gets the full sell price).
      facilitatedByPhd,
      ownerPayoutPrice:
        facilitatedByPhd && !hasVariations && ownerPayoutNum != null ? ownerPayoutNum : undefined,
      // Admin owner selection. Create: the chosen member (or undefined = self).
      // Edit: the chosen owner, sent only when it differs from the current owner
      // (a reassignment). The server re-checks the admin role + that the member
      // exists, and ignores no-ops.
      onBehalfOfUserId: canSellOnBehalf
        ? isEdit
          ? onBehalfOfUserId && onBehalfOfUserId !== listing?.userId
            ? onBehalfOfUserId
            : undefined
          : onBehalfOfUserId || undefined
        : undefined,
    };

    startTransition(async () => {
      const result =
        isEdit && listing
          ? await updateListing(listing.listingId, payload)
          : await createListing(session.user.id, payload);

      if (result.success) {
        if (isEdit && listing) {
          router.push(`/marketplace/${listing.listingId}`);
        } else {
          router.push("/marketplace");
        }
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {canSellForAsboRc && (
        <fieldset className="space-y-3 rounded-2xl border border-zinc-200 p-4 dark:border-zinc-700">
          <legend className="px-1 text-sm font-bold">Who supplies this product?</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(["member", "club", "asbo"] as const).map((source) => {
              if (source === "club" && !isAdmin && supplier !== "club") return null;
              return (
                <label key={source} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${supplier === source
                  ? "border-amber-400 bg-amber-50 text-zinc-950 dark:bg-amber-400/10 dark:text-amber-300"
                  : "border-zinc-200 dark:border-zinc-700"}`}>
                  <input type="radio" name="supplier" value={source} checked={supplier === source}
                    onChange={() => chooseSupplier(source)} className="size-4 shrink-0 accent-amber-500" />
                  {source === "asbo" ? "Provided by ASBO-RC" : source === "club" ? "Penthouse Drift" : "Member"}
                </label>
              );
            })}
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-300" aria-live="polite">
            {supplier === "asbo" ? "Facilitated by Penthouse Drift on behalf of ASBO-RC. Included in the ASBO-RC report."
              : supplier === "club" ? "Facilitated by Penthouse Drift. The club keeps the full sale. No ASBO-RC or member payout."
              : "Member stock. Choose below whether Penthouse handles the sale for the owner."}
          </p>
        </fieldset>
      )}

      {/* Admin: choose/reassign the listing owner. The chosen member becomes the
          owner — it shows under their profile, not the admin's. In edit mode
          this reassigns an existing listing to a different member. */}
      {canSellOnBehalf && (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-500/30 dark:bg-amber-500/5">
          <label className="block text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            {supplier !== "member" ? "Listing manager" : isEdit ? "Listing owner" : "Listing on behalf of"}
          </label>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {supplier !== "member"
              ? "This account can manage the listing. It receives no member payout."
              : isEdit
              ? "Reassign this listing to a different member. It will appear under their profile and any payout is owed to them."
              : "Pick a member to sell for. The listing will appear under their profile and any payout is owed to them. Leave as “Myself” to list it as your own."}
          </p>

          {selectedMember ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-white px-3 py-2.5 dark:border-amber-500/40 dark:bg-zinc-900">
              <span className="flex min-w-0 items-center gap-2.5">
                {selectedMember.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selectedMember.image}
                    alt={selectedMember.name}
                    className="h-8 w-8 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-black">
                    {selectedMember.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {selectedMember.name}
                  </span>
                  <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                    {selectedMember.email}
                  </span>
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  // Reopen the member search. Create: empty => list as myself.
                  // Edit: an empty selection submits as "no change" (keeps the
                  // current owner) unless a different member is then picked.
                  setOnBehalfOfUserId("");
                  setMemberQuery("");
                }}
                className="shrink-0 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Change
              </button>
            </div>
          ) : (
            <>
              <input
                type="text"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Search members by name or email…"
                className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder-zinc-400 transition-colors focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
              {memberQuery.trim() && (
                <div className="max-h-56 overflow-y-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                  {filteredMembers.length === 0 ? (
                    <p className="px-3 py-3 text-sm text-zinc-500 dark:text-zinc-400">
                      No members match &ldquo;{memberQuery.trim()}&rdquo;.
                    </p>
                  ) : (
                    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {filteredMembers.map((m) => (
                        <li key={m.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setOnBehalfOfUserId(m.id);
                              setMemberQuery("");
                            }}
                            className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-amber-50 dark:hover:bg-amber-500/10"
                          >
                            {m.image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={m.image}
                                alt={m.name}
                                className="h-8 w-8 shrink-0 rounded-full object-cover"
                              />
                            ) : (
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-300 text-xs font-bold text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">
                                {m.name.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                                {m.name}
                              </span>
                              <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                                {m.email}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <p className="text-xs text-zinc-400 dark:text-zinc-500">
                {isEdit
                  ? "Pick a member to reassign this listing, or leave blank to keep the current owner."
                  : "Listing as yourself unless you pick a member."}
              </p>
            </>
          )}
        </div>
      )}

      {/* Images */}
      <div className="space-y-2">
        <label className="block text-sm font-medium text-zinc-600 dark:text-zinc-300">
          Photos <span className="text-zinc-500 dark:text-zinc-400">(up to 6)</span>
        </label>
        <ImageUploader
          maxFiles={6}
          maxSizeMB={5}
          initialUrls={listing?.images ?? []}
          onUploadComplete={handleUploadComplete}
        />
      </div>

      {/* Title */}
      <div className="space-y-2">
        <label htmlFor="title" className="block text-sm font-medium text-zinc-600 dark:text-zinc-300">
          Title
        </label>
        <input
          id="title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value.slice(0, MAX_TITLE_LENGTH))}
          placeholder="e.g. Yokomo SD2.0 chassis"
          className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder-zinc-400 transition-colors focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          maxLength={MAX_TITLE_LENGTH}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="min-w-0 text-sm font-semibold">
          Category
          <select id="category" value={department?.name ?? ""}
            onChange={e => setCategory(e.target.value as MarketplaceCategory)}
            className="mt-2 min-h-12 w-full rounded-xl border border-zinc-300 bg-white px-3 dark:border-zinc-700 dark:bg-zinc-900">
            <option value="" disabled>Choose a category…</option>
            {departments.map(({name}) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm font-semibold">
          Product type <span className="font-normal text-zinc-500">(optional)</span>
          <select disabled={!department} value={category}
            onChange={e => setCategory(e.target.value as MarketplaceCategory)}
            className="mt-2 min-h-12 w-full rounded-xl border border-zinc-300 bg-white px-3 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900">
            <option value={department?.name ?? ""}>{department ? "General" : "Choose a category first"}</option>
            {department?.types.map(type => <option key={type}>{type}</option>)}
          </select>
        </label>
        {suggestedType && (!category || category === department?.name) && (
          <button type="button" onClick={() => setCategory(suggestedType)}
            className="min-h-11 rounded-xl bg-amber-100 px-3 py-2 text-left text-sm font-bold text-amber-950 sm:col-span-2 dark:bg-amber-400/15 dark:text-amber-300">
            Use suggested category · {departmentFor(suggestedType)?.name} → {suggestedType}
          </button>
        )}
      </div>

      {/* Price + Location */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="price" className="block text-sm font-medium text-zinc-600 dark:text-zinc-300">
            Price (£)
          </label>
          <input
            id="price"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="0 for free / offers"
            className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder-zinc-400 transition-colors focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="location" className="block text-sm font-medium text-zinc-600 dark:text-zinc-300">
            Location <span className="text-zinc-500 dark:text-zinc-400">(optional)</span>
          </label>
          <input
            id="location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value.slice(0, 80))}
            placeholder="e.g. collect at the track"
            className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder-zinc-400 transition-colors focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            maxLength={80}
          />
        </div>
      </div>

      {/* Consignment price — ASBO consignment items only, non-variant. The 7%
          split is based on this; anything the sell price is above it is kept by
          Penthouse. Blank => uses the sell price (no uplift). */}
      {canSellForAsboRc && soldByAsboRc && !hasVariations && (
        <div className="space-y-2 rounded-lg border border-teal-200 bg-teal-50/40 p-4 dark:border-teal-500/30 dark:bg-teal-500/5">
          <label htmlFor="consignmentPrice" className="block text-sm font-medium text-zinc-700 dark:text-zinc-200">
            Consignment price (ASBO) <span className="text-zinc-500 dark:text-zinc-400">(optional)</span>
          </label>
          <input
            id="consignmentPrice"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={consignmentPrice}
            onChange={(e) => setConsignmentPrice(e.target.value)}
            placeholder={price ? `Defaults to £${price}` : "Defaults to the sell price"}
            className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder-zinc-400 transition-colors focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Penthouse keeps {cutPct}% of the consignment price plus any markup. Blank or zero uses the sell price.
          </p>
          {base > 0 && base <= Number(price) && (
            <p className="text-sm font-semibold tabular-nums" aria-live="polite">
              Per unit · ASBO-RC £{due.toFixed(2)} · Penthouse £{(Number(price) - due).toFixed(2)}
            </p>
          )}
        </div>
      )}

      {/* Quantity — available to everyone, defaults to 1. Hidden when the
          listing uses variations (stock is then tracked per-variant). */}
      {!hasVariations && (
      <div className="space-y-2">
        <label htmlFor="quantity" className="block text-sm font-medium text-zinc-600 dark:text-zinc-300">
          Quantity
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Decrease quantity"
            onClick={() => setQuantity((q) => String(Math.max(minQuantity, (Number(q) || minQuantity) - 1)))}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-zinc-300 text-lg font-bold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            −
          </button>
          <input
            id="quantity"
            type="number"
            inputMode="numeric"
            min={minQuantity}
            step={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            onBlur={() => setQuantity((q) => String(Math.max(minQuantity, Math.floor(Number(q) || minQuantity))))}
            className="h-11 w-24 rounded-lg border border-zinc-300 bg-white px-4 text-center text-sm font-semibold text-zinc-900 transition-colors focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
          <button
            type="button"
            aria-label="Increase quantity"
            onClick={() => setQuantity((q) => String(Math.max(minQuantity, (Number(q) || minQuantity) + 1)))}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-zinc-300 text-lg font-bold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            +
          </button>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {soldByAsboRc ? "Units in stock now. Changing this does not record a sale." : "Total units, including any already sold."}
          </span>
        </div>
      </div>
      )}

      {/* Variations — available to everyone. Each variant has its own price +
          stock. When on, the single Price/Quantity above are replaced by the
          per-variant rows below. */}
      <label
        htmlFor="hasVariations"
        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
          hasVariations
            ? "border-amber-400 bg-amber-50 dark:border-amber-500/50 dark:bg-amber-500/10"
            : "border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800/50"
        }`}
      >
        <input
          id="hasVariations"
          type="checkbox"
          checked={hasVariations}
          onChange={(e) => setHasVariations(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-zinc-300 text-amber-500 focus:ring-amber-500 dark:border-zinc-600"
        />
        <span>
          <span className="block text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            Add variations
          </span>
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            Offer options like colour or size, each with its own price and stock.
            When on, the single price and quantity above are replaced by the rows below.
          </span>
        </span>
      </label>

      {hasVariations && (
        <div className="space-y-4 rounded-lg border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-500/30 dark:bg-amber-500/5">
          {/* Variation label */}
          <div className="space-y-2">
            <label htmlFor="variationLabel" className="block text-sm font-medium text-zinc-600 dark:text-zinc-300">
              Variation label
            </label>
            <input
              id="variationLabel"
              type="text"
              value={variationLabel}
              onChange={(e) => setVariationLabel(e.target.value.slice(0, 40))}
              placeholder="e.g. Colour"
              className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder-zinc-400 transition-colors focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              maxLength={40}
            />
          </div>

          {/* Variant rows */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
                {variationLabel.trim() || "Variations"}
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {variants.length} option{variants.length === 1 ? "" : "s"}
              </span>
            </div>

            {variants.map((v, i) => (
              <div key={v.id ?? i} className="flex items-end gap-2">
                <div className="flex-1 space-y-1">
                  {i === 0 && (
                    <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Name
                    </label>
                  )}
                  <input
                    type="text"
                    value={v.name}
                    onChange={(e) => updateVariant(i, "name", e.target.value.slice(0, 60))}
                    placeholder="e.g. Black"
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    maxLength={60}
                  />
                </div>
                <div className="w-24 space-y-1">
                  {i === 0 && (
                    <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Price (£)
                    </label>
                  )}
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={v.price}
                    onChange={(e) => updateVariant(i, "price", e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
                {canSellForAsboRc && soldByAsboRc && (
                  <div className="w-24 space-y-1">
                    {i === 0 && (
                      <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Consign. (£)
                      </label>
                    )}
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      value={v.consignmentPrice}
                      onChange={(e) => updateVariant(i, "consignmentPrice", e.target.value)}
                      placeholder={v.price ? v.price : "sell"}
                      title="ASBO consignment base for this variation (defaults to its sell price)"
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                )}
                {facilitatedByPhd && (
                  <div className="w-24 space-y-1">
                    {i === 0 && (
                      <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Payout (£)
                      </label>
                    )}
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      value={v.ownerPayoutPrice}
                      onChange={(e) => updateVariant(i, "ownerPayoutPrice", e.target.value)}
                      placeholder={v.price ? v.price : "sell"}
                      title="Your payout for this variation when PHD sells it (defaults to its sell price)"
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                )}
                <div className="w-20 space-y-1">
                  {i === 0 && (
                    <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Qty
                    </label>
                  )}
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={v.quantity}
                    onChange={(e) => updateVariant(i, "quantity", e.target.value)}
                    placeholder="1"
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <button
                  type="button"
                  aria-label="Remove variation"
                  onClick={() => removeVariant(i)}
                  disabled={variants.length <= 1}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-zinc-300 text-lg font-bold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-red-950/40"
                >
                  ×
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={addVariant}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 px-3 py-2 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-500/10"
            >
              + Add another
            </button>
          </div>
        </div>
      )}

      {/* At the track */}
      <label
        htmlFor="atTrack"
        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
          atTrack
            ? "border-amber-400 bg-amber-50 dark:border-amber-500/50 dark:bg-amber-500/10"
            : "border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800/50"
        }`}
      >
        <input
          id="atTrack"
          type="checkbox"
          checked={atTrack}
          onChange={(e) => {
            setAtTrack(e.target.checked);
            if (soldByAsboRc && !e.target.checked && location === PHD_SELLER_NAME) setLocation("");
            if (soldByAsboRc && e.target.checked && !location.trim()) setLocation(PHD_SELLER_NAME);
          }}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-zinc-300 text-amber-500 focus:ring-amber-500 dark:border-zinc-600"
        />
        <span>
          <span className="block text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            This item is at Penthouse Drift
          </span>
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            The item is at the track and can be bought in person. Buyers will see an
            &ldquo;Available at the track&rdquo; badge on your listing.
          </span>
        </span>
      </label>

      {/* Facilitated by PHD — available to EVERY seller. PHD sells the item on
          the owner's behalf at the track; the owner is paid their payout and the
          club keeps the rest. Hidden when the item is ASBO-RC consignment (that
          is club stock, a different thing). */}
      {supplier === "member" && (
        <div
          className={`rounded-lg border transition-colors ${
            facilitatedByPhd
              ? "border-indigo-400 bg-indigo-50 dark:border-indigo-500/50 dark:bg-indigo-500/10"
              : "border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800/50"
          }`}
        >
          <label htmlFor="facilitatedByPhd" className="flex cursor-pointer items-start gap-3 p-4">
            <input
              id="facilitatedByPhd"
              type="checkbox"
              checked={facilitatedByPhd}
              onChange={(e) => {
                handleToggleFacilitated(e.target.checked);
                // The payout field appears right below; jump to it so it isn't missed.
                if (e.target.checked && !hasVariations) {
                  requestAnimationFrame(() => payoutRef.current?.focus());
                }
              }}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-zinc-300 text-indigo-500 focus:ring-indigo-500 dark:border-zinc-600"
            />
            <span>
              <span className="block text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                Facilitated by Penthouse Drift
              </span>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                PHD handles the sale for you at the track and the club keeps the difference between
                the sell price and your payout. Buyers only ever see the sale price.
              </span>
            </span>
          </label>

          {/* Owner payout, shown the moment the box is ticked and kept inside this
              card so it can't be missed. Blank => you get the full sell price. */}
          {facilitatedByPhd && (
            <div className="space-y-2 border-t border-indigo-200 p-4 dark:border-indigo-500/30">
              {hasVariations ? (
                <p className="text-sm font-medium text-indigo-900 dark:text-indigo-200">
                  Set <strong>Your payout</strong> on each variation above. Leave a payout blank to
                  keep that variation&apos;s full sell price.
                </p>
              ) : (
                <>
                  <label htmlFor="ownerPayoutPrice" className="block text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                    Your payout (£) <span className="font-normal text-zinc-500 dark:text-zinc-400">(what you get back)</span>
                  </label>
                  <input
                    id="ownerPayoutPrice"
                    ref={payoutRef}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={ownerPayoutPrice}
                    onChange={(e) => setOwnerPayoutPrice(e.target.value)}
                    placeholder={price ? `Defaults to £${price}` : "Defaults to the sell price"}
                    className="w-full rounded-lg border border-indigo-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder-zinc-400 transition-colors focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 dark:border-indigo-500/40 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    {price && ownerPayoutPrice && Number(price) >= Number(ownerPayoutPrice) ? (
                      <>
                        Sells for <strong>£{Number(price).toFixed(2)}</strong>, you get{" "}
                        <strong>£{Number(ownerPayoutPrice).toFixed(2)}</strong>,{" "}
                        <strong>£{(Number(price) - Number(ownerPayoutPrice)).toFixed(2)}</strong> goes to the club.
                      </>
                    ) : (
                      <>Leave blank to keep the full sale price.</>
                    )}{" "}
                    Only you and admins ever see this figure.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Save as draft — admins & ASBO-RC only, create mode only. Lets staff
          stock an item privately now and publish it later. */}
      {canSellForAsboRc && !isEdit && (
        <label
          htmlFor="saveAsDraft"
          className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
            saveAsDraft
              ? "border-amber-400 bg-amber-50 dark:border-amber-500/50 dark:bg-amber-500/10"
              : "border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800/50"
          }`}
        >
          <input
            id="saveAsDraft"
            type="checkbox"
            checked={saveAsDraft}
            onChange={(e) => setSaveAsDraft(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 rounded border-zinc-300 text-amber-500 focus:ring-amber-500 dark:border-zinc-600"
          />
          <span>
            <span className="block text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              Save as draft (stock now, publish later)
            </span>
            <span className="block text-xs text-zinc-500 dark:text-zinc-400">
              The item is stocked but stays hidden from members and the public website until
              you publish it. You can publish any time from the marketplace.
            </span>
          </span>
        </label>
      )}

      {/* Description */}
      <div className="space-y-2">
        <label htmlFor="description" className="block text-sm font-medium text-zinc-600 dark:text-zinc-300">
          Description <span className="text-zinc-500 dark:text-zinc-400">(optional)</span>
        </label>
        <textarea
          id="description"
          value={description}
          onChange={(e) => {
            if (e.target.value.length <= MAX_DESCRIPTION_LENGTH) {
              setDescription(e.target.value);
            }
          }}
          placeholder="Condition, specs, what's included..."
          rows={5}
          className="w-full resize-none rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder-zinc-400 transition-colors focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          maxLength={MAX_DESCRIPTION_LENGTH}
        />
        <p className="text-right text-xs text-zinc-500 dark:text-zinc-400">
          {description.length}/{MAX_DESCRIPTION_LENGTH}
        </p>
      </div>

      {/* Seller contact — hidden when PHD handles the sale at the track
          (Sold-by-PHD, ASBO consignment, or facilitated items). */}
      {handledAtTrack ? (
        <div
          className={`rounded-lg border p-4 text-sm ${
            facilitatedByPhd && !effectiveSoldByPhd
              ? "border-indigo-200 bg-indigo-50/50 text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-200"
              : "border-teal-200 bg-teal-50/50 text-teal-800 dark:border-teal-500/40 dark:bg-teal-500/10 dark:text-teal-200"
          }`}
        >
          <span className="font-semibold">
            Facilitated by Penthouse Drift
          </span>{" "}
          <p>Buyers deal with the club. Personal contact details stay hidden.</p>
        </div>
      ) : (
      <div className="space-y-4 rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <h2 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            How should buyers reach you?
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            This is shown publicly on your listing (including the website). Only share what
            you&apos;re comfortable making public — it won&apos;t use your account email unless
            you type it here.
          </p>
        </div>

        {/* Meet at track — no personal contact needed */}
        <label
          htmlFor="meetAtTrack"
          className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
            meetAtTrack
              ? "border-amber-400 bg-amber-50 dark:border-amber-500/50 dark:bg-amber-500/10"
              : "border-zinc-200 bg-zinc-50 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800/40 dark:hover:bg-zinc-800"
          }`}
        >
          <input
            id="meetAtTrack"
            type="checkbox"
            checked={meetAtTrack}
            onChange={(e) => setMeetAtTrack(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 rounded border-zinc-300 text-amber-500 focus:ring-amber-500 dark:border-zinc-600"
          />
          <span>
            <span className="block text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              Meet at the track
            </span>
            <span className="block text-xs text-zinc-500 dark:text-zinc-400">
              Buyers arrange the sale with you in person at Penthouse Drift. No email or phone
              needed — you can still add a contact below if you&apos;d like.
            </span>
          </span>
        </label>

        <div className="space-y-2">
          <label htmlFor="contactName" className="block text-sm font-medium text-zinc-600 dark:text-zinc-300">
            Contact name <span className="text-zinc-500 dark:text-zinc-400">(optional)</span>
          </label>
          <input
            id="contactName"
            type="text"
            value={contactName}
            onChange={(e) => setContactName(e.target.value.slice(0, 60))}
            placeholder="e.g. Alex"
            className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder-zinc-400 transition-colors focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            maxLength={60}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <label htmlFor="contactMethod" className="block text-sm font-medium text-zinc-600 dark:text-zinc-300">
              Method
            </label>
            <select
              id="contactMethod"
              value={contactMethod}
              onChange={(e) => setContactMethod(e.target.value as ContactMethod)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-sm text-zinc-900 transition-colors focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="email">Email</option>
              <option value="phone">Phone / WhatsApp</option>
              <option value="facebook">Facebook</option>
              <option value="instagram">Instagram</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <label htmlFor="contactValue" className="block text-sm font-medium text-zinc-600 dark:text-zinc-300">
              Contact details {meetAtTrack && <span className="text-zinc-500 dark:text-zinc-400">(optional)</span>}
            </label>
            <input
              id="contactValue"
              type="text"
              value={contactValue}
              onChange={(e) => setContactValue(e.target.value.slice(0, 120))}
              placeholder={
                contactMethod === "email"
                  ? "you@example.com"
                  : contactMethod === "phone"
                  ? "+44 7700 900000"
                  : contactMethod === "facebook"
                  ? "facebook.com/yourprofile"
                  : contactMethod === "instagram"
                  ? "@yourhandle"
                  : "How to reach you"
              }
              className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder-zinc-400 transition-colors focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              maxLength={120}
            />
          </div>
        </div>
      </div>
      )}

      {/* Error */}
      {error && (
        <div ref={errorRef} className="rounded-lg bg-red-500/10 px-4 py-3" role="alert">
          <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
        </div>
      )}

      {/* Everything still needed before this can be posted */}
      {missing.length > 0 && (
        <div
          id="listing-missing"
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-500/40 dark:bg-amber-500/10"
        >
          <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
            Still needed before you can {isEdit ? "save" : saveAsDraft ? "save this draft" : "post"}:
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-amber-800 dark:text-amber-300">
            {missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-3">
        {isEdit && (
          <button
            type="button"
            onClick={() => router.back()}
            disabled={isPending}
            className="rounded-lg border border-zinc-300 px-4 py-3 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={isPending}
          aria-describedby={missing.length > 0 ? "listing-missing" : undefined}
          className={`flex-1 rounded-lg bg-amber-500 px-4 py-3 text-sm font-medium text-black transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50 ${
            missing.length > 0 ? "opacity-70" : ""
          }`}
        >
          {isPending
            ? isEdit
              ? "Saving..."
              : saveAsDraft
              ? "Saving draft..."
              : "Posting..."
            : isEdit
            ? "Save Changes"
            : saveAsDraft
            ? "Save Draft"
            : "Post Listing"}
        </button>
      </div>
    </form>
  );
}
