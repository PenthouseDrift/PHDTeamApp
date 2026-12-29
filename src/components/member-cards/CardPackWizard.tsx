"use client";
import {AbilityPull,AbilityOdds} from "@/tcg/components/AbilityPull";
import type {AbilityCard} from "@/tcg/car-abilities";
import { carAbility } from "@/tcg/car-abilities";

import type { customCover } from "@/tcg/pack-display";
import Link from "next/link";
import { Fragment, useCallback, useState, useSyncExternalStore, useTransition } from "react";
import ImageUploader from "@/components/ui/ImageUploader";
import { PackOpening, bestCardOf, splitStorePackCards } from "@/components/member-cards/PackOpening";
import { ChassisSelector } from "@/components/cars/ChassisSelector";
import { keepCard, openCardPack, rerollCard } from "@/actions/member-cards";
import { buyStandardPackWithPCredits, openCustomPackWithCar } from "@/tcg/actions";
import { QuickSellSheet } from "@/tcg/components/QuickSellSheet";
import { getQuickSellPrice } from "@/tcg/config";
import { deleteSpecSheet, getMemberSpecSheets, saveSpecSheet } from "@/actions/spec-sheets";
import { PartSelector } from "@/components/member-cards/PartSelector";
import { REROLL_ENABLED, rarityLabel, type MemberCard } from "@/lib/card-roll";
import { parseRememberedPack, readRememberedPack, saveRememberedPack, type RememberedPack } from "@/lib/card-pack-memory";
import { PARTS_LINE_MAX, PART_CATEGORIES, composeParts, emptyParts, type PartCategory, type PartKey, type PartValues } from "@/lib/rc-parts-data";
import { specSheetSummary, type CarSpecSheet } from "@/lib/spec-sheets";

/**
 * The step-by-step card pack flow:
 *   1 name (filled in from the account)  2 team (optional)  3 chassis and car photo (from the garage)
 *   4 parts (motor, ESC, gyro, servo, controller; all optional)  5 review and open
 * then the pack animation, then keep the card or re-roll it once.
 */

/** What to put in the chassis box for a garage car: its saved chassis, else its name (many people name the car after the chassis). */
const chassisFor = (car: { chassis: string; name: string } | null | undefined) => car?.chassis?.trim() || car?.name?.trim() || "";

/** Teams anyone can tap, alongside the member's own recent teams. */
const COMMON_TEAMS = ["Penthouse Drift", "Independent"];

/** A row of tap-to-fill buttons. The one matching the current value is highlighted. */
function QuickPicks({
  title,
  options,
  value,
  onPick,
}: {
  title: string;
  options: string[];
  value: string;
  onPick: (option: string) => void;
}) {
  if (options.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{title}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={title}>
        {options.map((o) => {
          const active = value.trim().toLowerCase() === o.toLowerCase();
          return (
            <button
              key={o}
              type="button"
              aria-pressed={active}
              onClick={() => onPick(o)}
              className={`min-h-11 rounded-full border-2 px-4 text-sm font-bold text-zinc-800 dark:text-zinc-100 ${
                active ? "border-amber-500 bg-amber-500/10" : "border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
              }`}
            >
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface GarageCar {
  carId: string;
  name: string;
  chassis: string;
  images: string[];
  parts?: PartValues;
}

type Step = 1 | 2 | 3 | 4 | 5;
const STEPS: Array<{ n: Step; label: string }> = [
  { n: 1, label: "Name" },
  { n: 2, label: "Team" },
  { n: 3, label: "Chassis" },
  { n: 4, label: "Parts" },
  { n: 5, label: "Open" },
];

const input =
  "w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-3 text-sm text-zinc-900 placeholder-zinc-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";
const label = "mb-1.5 block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300";
const panel = "rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900";
const primary =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-black text-black transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "inline-flex min-h-12 items-center justify-center rounded-xl border border-zinc-300 px-5 text-sm font-bold text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800";

interface WizardProps {
  /** Whose answers are remembered on this device. */
  userId: string;
  defaultName: string;
  /** Other names the member could tap to use (nickname, first name, account name). */
  nameOptions: string[];
  /** Teams from the member's earlier cards. */
  recentTeams: string[];
  cars: GarageCar[];
  initialCredits: number;
  initialSpecSheets?: CarSpecSheet[];
  partCategories?: PartCategory[];
  /** Chassis other members have added that aren't in the built-in list. */
  communityChassis?: string[];
  /**
   * Opening a store pack that needs a car (instead of a Standard Pack). It costs P-Credits rather than
   * a pack credit, and is opened with the same car photo or community cars choice.
   */
  customPack?: {
    cover: ReturnType<typeof customCover>;
    id: string;
    name: string;
    price: number;
    pCredits: number;
    /** The pack can be opened with a pack credit as well as with its price in P-Credits. */
    allowCardCredits?: boolean;
        /** How many pack credits the member has to spend. */
    cardCredits?: number;
  };
  /**
   * Opening a Standard Pack: its price and the member's P-Credits, so that when they run out of pack credits they can
   * buy another Standard Pack and open it straight away. With `allowCardCredits` false the pack can't be opened with a
   * pack credit at all: it is paid for with its price in P-Credits when it is opened.
   */
  standardPack?: { price: number; pCredits: number; allowCardCredits?: boolean };
}

/** What the form starts with: the garage defaults, replaced by the last pack's answers when there are any. */
function startingAnswers(
  cars: GarageCar[],
  defaultName: string,
  remembered: RememberedPack | null,
  specSheets: CarSpecSheet[] = []
) {
  const firstCar = cars[0];
  const matchingFirstSheet = firstCar
    ? specSheets.find(
        (s) =>
          (s.carId && s.carId === firstCar.carId) ||
          (s.carName && s.carName.trim().toLowerCase() === firstCar.name.trim().toLowerCase()) ||
          (s.name && s.name.trim().toLowerCase() === firstCar.name.trim().toLowerCase())
      )
    : null;

  const initialCarParts: PartValues = {
    motor: firstCar?.parts?.motor || matchingFirstSheet?.parts?.motor || "",
    esc: firstCar?.parts?.esc || matchingFirstSheet?.parts?.esc || "",
    gyro: firstCar?.parts?.gyro || matchingFirstSheet?.parts?.gyro || "",
    servo: firstCar?.parts?.servo || matchingFirstSheet?.parts?.servo || "",
    controller: firstCar?.parts?.controller || matchingFirstSheet?.parts?.controller || "",
  };

  const start: {
    driver: string;
    team: string;
    carId: string | null;
    chassis: string;
    photoUrl: string;
    parts: PartValues;
  } = {
    driver: defaultName,
    team: "",
    carId: firstCar?.carId ?? null,
    chassis: chassisFor(firstCar),
    photoUrl: firstCar?.images[0] ?? "",
    parts: initialCarParts,
  };
  if (!remembered) return start;

  if (remembered.driver) start.driver = remembered.driver;
  start.team = remembered.team;

  if (remembered.carId) {
    // A garage car that has since been deleted is ignored, so the defaults stay.
    const savedCar = cars.find((c) => c.carId === remembered.carId);
    if (savedCar) {
      start.carId = savedCar.carId;
      start.chassis = remembered.chassis || chassisFor(savedCar);
      start.photoUrl = remembered.photoUrl || (savedCar.images[0] ?? "");
      const matchingSheet = specSheets.find(
        (s) =>
          (s.carId && s.carId === savedCar.carId) ||
          (s.carName && s.carName.trim().toLowerCase() === savedCar.name.trim().toLowerCase()) ||
          (s.name && s.name.trim().toLowerCase() === savedCar.name.trim().toLowerCase())
      );
      start.parts = {
        motor: remembered.parts?.motor || savedCar.parts?.motor || matchingSheet?.parts?.motor || "",
        esc: remembered.parts?.esc || savedCar.parts?.esc || matchingSheet?.parts?.esc || "",
        gyro: remembered.parts?.gyro || savedCar.parts?.gyro || matchingSheet?.parts?.gyro || "",
        servo: remembered.parts?.servo || savedCar.parts?.servo || matchingSheet?.parts?.servo || "",
        controller: remembered.parts?.controller || savedCar.parts?.controller || matchingSheet?.parts?.controller || "",
      };
    }
  } else {
    if (remembered.photoUrl) {
      start.carId = null;
      start.chassis = remembered.chassis;
      start.photoUrl = remembered.photoUrl;
    }
    if (remembered.parts) {
      start.parts = remembered.parts;
    }
  }
  return start;
}

const noSubscription = () => () => {};

/**
 * Reads the last pack's answers from this device's localStorage, then shows the form filled in with
 * them. localStorage doesn't exist on the server, so the first render uses the defaults and the form
 * is swapped for the filled-in one as soon as the browser has read the storage (before anyone types).
 */
export function CardPackWizard(props: WizardProps) {
  const stored = useSyncExternalStore(
    noSubscription,
    () => readRememberedPack(props.userId),
    () => undefined,
  );
  return (
    <CardPackWizardForm
      key={stored === undefined ? "loading" : "ready"}
      {...props}
      remembered={stored === undefined ? null : parseRememberedPack(stored)}
    />
  );
}

function CardPackWizardForm({
  userId,
  defaultName,
  nameOptions,
  recentTeams,
  cars,
  initialCredits,
  initialSpecSheets = [],
  partCategories,
  communityChassis,
    customPack,
  standardPack,
  remembered,
}: WizardProps & { remembered: RememberedPack | null }) {
  const [credits, setCredits] = useState(initialCredits);
  // The Standard Pack with pack credit opening switched off: paid for in P-Credits at the moment it is opened.
  const payStandardWithPCredits = Boolean(!customPack && standardPack && standardPack.allowCardCredits === false);
  // What the member can still spend, kept up to date as packs are opened so "open another" shows the right choices.
  const [pBalance, setPBalance] = useState(customPack?.pCredits ?? standardPack?.pCredits ?? 0);
  const [cardCreditBalance, setCardCreditBalance] = useState(customPack?.cardCredits ?? 0);
  const [buying, setBuying] = useState(false);
  // How a store pack is paid for. A member who has a pack credit and a pack that takes one starts on the pack credit.
  const [payWith, setPayWith] = useState<"pcredits" | "cardCredit">(
    customPack?.allowCardCredits && (customPack.cardCredits ?? 0) > 0 ? "cardCredit" : "pcredits"
  );
  const [specSheets, setSpecSheets] = useState<CarSpecSheet[]>(initialSpecSheets);
  const [activeSpecId, setActiveSpecId] = useState<string | null>(null);
  const [specSavedMsg, setSpecSavedMsg] = useState<string | null>(null);
  // Shown by the Save button at the bottom of the wizard, where the member just pressed it.
  const [specSaveNote, setSpecSaveNote] = useState<string | null>(null);
  const [savingSpec, startSpecTransition] = useTransition();
  const [start] = useState(() => startingAnswers(cars, defaultName, remembered, initialSpecSheets));
  const categories = partCategories && partCategories.length > 0 ? partCategories : PART_CATEGORIES;

  // The answers
  const [step, setStep] = useState<Step>(1);
  const [driver, setDriver] = useState(start.driver);
  const [team, setTeam] = useState(start.team);
  const [carId, setCarId] = useState<string | null>(start.carId);
  const [chassis, setChassis] = useState(start.chassis);
  const [photoUrl, setPhotoUrl] = useState(start.photoUrl);
  const [uploadKey, setUploadKey] = useState(0);
  const [parts, setParts] = useState(start.parts);
  const [skipPersonalCar, setSkipPersonalCar] = useState(false);
  // The parts become the card's one line of text, e.g. "Hobbywing XeRun V10 G4 · Acuvance Xarvis XX".
  const description = composeParts(parts);
  const partsTooLong = description.length > PARTS_LINE_MAX;

  // The pack
  const [mode, setMode] = useState<"form" | "pack">("form");
  const [run, setRun] = useState(0);
  const [card, setCard] = useState<MemberCard | null>(null);
  /** The second card some packs hold, built from another member's card. */
  const [bonus, setBonus] = useState<MemberCard | null>(null);
  /** The tactical Crew Modifier card included in every Standard Pack. */
  const [crew, setCrew] = useState<MemberCard | null>(null);
  /** The rare fourth card from the admin's pullable set. */
  const [featured, setFeatured] = useState<MemberCard | null>(null);
  /** The Maintenance Consumable card for repairing mechanical faults. */
  const [maintenance, setMaintenance] = useState<MemberCard | null>(null);
  /** Cards after the third in a custom pack, such as its bonus pull. */
  const [extras, setExtras] = useState<MemberCard[]>([]);
  /** Cards in this pack that are new to the member's album, so the reveal can mark them. */
  const [abilityDrop,setAbilityDrop]=useState<AbilityCard>();
  const [newCardIds, setNewCardIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [confirmReroll, setConfirmReroll] = useState(false);
  const [saved, setSaved] = useState(false);
  // Quick selling the whole pack from the result screen.
  const [sellOpen, setSellOpen] = useState(false);
  const [soldIds, setSoldIds] = useState<string[]>([]);
  const [soldNote, setSoldNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const car = cars.find((c) => c.carId === carId) ?? null;

  const chooseCar = (next: GarageCar | null) => {
    setCarId(next?.carId ?? null);
    setChassis(chassisFor(next));
    setPhotoUrl(next?.images[0] ?? "");
    setUploadKey((k) => k + 1);

    if (next) {
      const matchingSheet = specSheets.find(
        (s) =>
          (s.carId && s.carId === next.carId) ||
          (s.carName && s.carName.trim().toLowerCase() === next.name.trim().toLowerCase()) ||
          (s.name && s.name.trim().toLowerCase() === next.name.trim().toLowerCase())
      );
      const prefilledParts: PartValues = {
        motor: next.parts?.motor || matchingSheet?.parts?.motor || "",
        esc: next.parts?.esc || matchingSheet?.parts?.esc || "",
        gyro: next.parts?.gyro || matchingSheet?.parts?.gyro || "",
        servo: next.parts?.servo || matchingSheet?.parts?.servo || "",
        controller: next.parts?.controller || matchingSheet?.parts?.controller || "",
      };
      setParts(prefilledParts);
      if (matchingSheet) {
        setActiveSpecId(matchingSheet.id);
        if (matchingSheet.driver) setDriver(matchingSheet.driver);
        if (matchingSheet.team) setTeam(matchingSheet.team);
      } else {
        setActiveSpecId(null);
      }
    } else {
      setActiveSpecId(null);
    }
  };

  function applySpecSheet(sheet: CarSpecSheet) {
    if (sheet.driver) setDriver(sheet.driver);
    setTeam(sheet.team || "");
    const matchingCar =
      (sheet.carId ? cars.find((c) => c.carId === sheet.carId) : null) ??
      (sheet.carName ? cars.find((c) => c.name.trim().toLowerCase() === sheet.carName.trim().toLowerCase()) : null) ??
      null;
    setCarId(matchingCar?.carId ?? null);
    setChassis(sheet.chassis || chassisFor(matchingCar));
    setPhotoUrl(sheet.photoUrl || matchingCar?.images[0] || "");
    setParts({ ...emptyParts(), ...sheet.parts });
    setUploadKey((k) => k + 1);
    setActiveSpecId(sheet.id);
    setSpecSavedMsg(`Loaded spec sheet: ${sheet.name}`);
  }

  function handleSaveCurrentAsSpecSheet() {
    setSpecSavedMsg(null);
    setSpecSaveNote(null);
    startSpecTransition(async () => {
      const sheetName = car?.name || chassis.trim() || "My Car Setup";
      const res = await saveSpecSheet({
        name: sheetName,
        driver: driver.trim(),
        team: team.trim(),
        carId,
        carName: car?.name || chassis.trim(),
        chassis: chassis.trim(),
        photoUrl,
        parts,
      });
      if (res.success) {
        setSpecSheets(res.data.sheets);
        setActiveSpecId(res.data.sheet.id);
        setSpecSaveNote(`Saved "${res.data.sheet.name}" to your spec sheets.`);
      } else {
        setError(res.error);
      }
    });
  }

  function handleDeleteSpecSheet(id: string) {
    startSpecTransition(async () => {
      const res = await deleteSpecSheet(id);
      if (res.success) {
        setSpecSheets(res.data.sheets);
        if (activeSpecId === id) setActiveSpecId(null);
      }
    });
  }

  const canNext =
    step === 1
      ? skipPersonalCar || driver.trim().length > 0
      : step === 3
        ? skipPersonalCar || Boolean(photoUrl)
        : step === 4
          ? !partsTooLong
          : true;

  const onRevealed = useCallback(() => setRevealed(true), []);

    function open(payOverride?: "pcredits" | "cardCredit") {
    const pay = payOverride ?? payWith;
    setError(null);
    setCard(null);
    setBonus(null);
    setCrew(null);
    setFeatured(null);
    setMaintenance(null);
    setExtras([]);
    setNewCardIds([]);
    setReady(false);
    setRevealed(false);
    setConfirmReroll(false);
    setSaved(false);
    setSellOpen(false);
    setSoldIds([]);
    setSoldNote(null);
    setRun((r) => r + 1);
    setMode("pack");
    startTransition(async () => {
      const answers = {
        driver: skipPersonalCar ? (driver.trim() || defaultName || "Driver") : driver,
        team: skipPersonalCar ? "" : team,
        chassis: skipPersonalCar ? "" : chassis,
        description: skipPersonalCar ? "" : description,
        carName: skipPersonalCar ? undefined : car?.name,
        referenceUrl: skipPersonalCar ? "" : photoUrl,
        skipPersonalCar,
      };
      const res = customPack
        ? await openCustomPackWithCar(customPack.id, { ...answers, payWith: pay }).then((r) =>
            r.success
              ? {
                  success: true as const,
                  data: {
                    ...(() => {
                      const split = splitStorePackCards(r.data.cards);
                      return { card: split.card ?? r.data.cards[0], bonus: split.bonus, featured: split.featured, extras: split.extras };
                    })(),
                                        crew: null,
                    maintenance: null,
                    // A store pack is bought one at a time, so there is nothing left to open afterwards.
                    credits: 0,
                    pCredits: r.data.pCredits,
                    packCredits: r.data.packCredits,
                    newCardIds: r.data.newCardIds,
                    abilityDrop: r.data.abilityDrop,
                  },
                }
              : r
          )
        : await openCardPack({
            ...answers,
            carId: skipPersonalCar ? null : carId,
            parts: skipPersonalCar ? undefined : parts,
            payWith: payStandardWithPCredits ? "pcredits" : "cardCredit",
          });
      if (res.success) {
        // Remember these answers so the next pack starts filled in if car was configured.
        if (!skipPersonalCar) {
          saveRememberedPack(userId, { driver: driver.trim(), team: team.trim(), carId, chassis: chassis.trim(), photoUrl, parts });
        }
        getMemberSpecSheets(userId).then(setSpecSheets).catch(() => {});
        setCard(res.data.card);
        setBonus(res.data.bonus);
        setCrew(res.data.crew);
        setFeatured(res.data.featured);
        setMaintenance(res.data.maintenance);
        setExtras((res.data as { extras?: MemberCard[] }).extras ?? []);
        setAbilityDrop(res.data.abilityDrop);
        setNewCardIds(res.data.newCardIds ?? []);
                setCredits(res.data.credits);
        // A store pack reports what the member has left of each kind of credit.
        const left = res.data as { pCredits?: number; packCredits?: number };
        if (typeof left.pCredits === "number") setPBalance(left.pCredits);
        if (customPack && typeof left.packCredits === "number") setCardCreditBalance(left.packCredits);
        setReady(true);
      } else {
        // Nothing was spent, so go back to the form with the reason.
        setError(res.error);
        setMode("form");
        if (res.field === "driver") setStep(1);
        else if (res.field === "referenceUrl") setStep(3);
        else setStep(5);
      }
    });
  }

    /** Out of pack credits: buy another Standard Pack with P-Credits, then open it with the same answers. */
    async function buyStandardPack(): Promise<boolean> {
    if (!standardPack) return false;
    setBuying(true);
    setError(null);
    const res = await buyStandardPackWithPCredits();
    setBuying(false);
    if (!res.success) {
      setError(res.error);
      return false;
    }
    setPBalance(res.data.pCredits);
    setCredits(res.data.packCredits);
    return true;
  }
  async function buyAnotherAndOpen() {
    if (await buyStandardPack()) open();
  }
  function reroll() {
    if (!card) return;
    const previous = card;
    setError(null);
    setConfirmReroll(false);
    setReady(false);
    setRevealed(false);
    setCard(null);
    setRun((r) => r + 1);
    startTransition(async () => {
      const res = await rerollCard(previous.id);
      if (res.success) {
        setCard(res.data.card);
        setReady(true);
      } else {
        // The old card is untouched, so show it again.
        setError(res.error);
        setCard(previous);
        setReady(true);
      }
    });
  }

  function keep() {
    if (!card) return;
    startTransition(async () => {
      const res = await keepCard(card.id);
      if (res.success) {
        setCard(res.data.card);
        setSaved(true);
      } else {
        setError(res.error);
      }
    });
  }

  // ── Standard Pack paid in P-Credits, and the member can't cover it ──
  if (mode === "form" && payStandardWithPCredits && standardPack && pBalance < standardPack.price) {
    return (
      <div className={`${panel} space-y-4 text-center`}>
        <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100">You need more P-Credits</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          The Standard Pack costs {standardPack.price.toLocaleString()} P-Credits, and you have {pBalance.toLocaleString()}. Top up your
          P-Credits, then come back to open it.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link href="/cards?tab=p-credits" className={primary}>
            Get P-Credits
          </Link>
          <Link href="/cards" className={secondary}>
            My cards
          </Link>
        </div>
      </div>
    );
  }

  // ── No credits ──
  if (mode === "form" && credits <= 0 && !payStandardWithPCredits) {
    return (
      <div className={`${panel} space-y-4 text-center`}>
        <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100">You need a pack credit</h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
          You earn 1 pack credit every time you check in at the track, or 2 with a membership. Check in on your next visit and come back to open a pack.
          {standardPack && standardPack.price > 0 && pBalance >= standardPack.price ? " Or use your P-Credits to buy a Standard Pack now." : ""}
        </p>
        {error && (
          <p role="alert" className="text-sm font-bold text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          {standardPack && standardPack.price > 0 && pBalance >= standardPack.price && (
            <button type="button" className={primary} onClick={() => void buyStandardPack()} disabled={buying}>
              {buying ? "Buying…" : `Buy a Standard Pack · ${standardPack.price.toLocaleString()} P-Credits`}
            </button>
          )}
          <Link href="/track-checkin" className={standardPack && pBalance >= standardPack.price ? secondary : primary}>
            Check in
          </Link>
          <Link href="/cards" className={secondary}>
            My cards
          </Link>
        </div>
      </div>
    );
  }

  // ── The pack ──
  if (mode === "pack") {
    // Nothing left to decide once a card is final: after its one re-roll, or always while re-rolling is off.
    const finalCard = card?.rerolled || !REROLL_ENABLED;
    // The text about the pull is about the best car card in the pack, the one the opening builds up to.
    const bestPull = bestCardOf([card, bonus, featured, ...extras]) ?? card;
    // Everything in the pack that has not been sold yet.
    const sellable = [card, bonus, crew, featured, maintenance, ...extras].filter((c): c is MemberCard => Boolean(c) && !soldIds.includes((c as MemberCard).id));
    const sellableTotal = sellable.reduce((sum, c) => sum + getQuickSellPrice(c), 0);
    return (
      <div className="space-y-4">
        <PackOpening
          key={run}
          ready={ready}
          card={card}
          bonus={bonus}
          crew={crew}
          featured={featured}
          maintenance={maintenance}
          extras={extras}
          cover={customPack?.cover}
          newCardIds={newCardIds}
          onRevealed={onRevealed}
        />

        {error && (
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs font-semibold text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        {sellOpen && (
          <QuickSellSheet
            cards={sellable}
            userId={card?.userId}
            title="Quick sell this pack"
            subtitle={customPack?.name ?? "Standard Pack"}
            keepRareByDefault
            onClose={() => setSellOpen(false)}
            onSold={(result) => {
              setSoldIds((prev) => [...prev, ...result.soldIds]);
              setPBalance(result.pCredits);
              setSellOpen(false);
              const left = result.skipped.length;
              setSoldNote(
                `Sold ${result.soldIds.length} card${result.soldIds.length === 1 ? "" : "s"} for +${result.payout.toLocaleString()} P-Credits.${
                  left > 0 ? ` ${left} could not be sold and ${left === 1 ? "stays" : "stay"} in your collection.` : ""
                }`
              );
            }}
          />
        )}
        {revealed && abilityDrop && <AbilityPull card={abilityDrop}/>}
        {revealed && card && bestPull && (
          <div className={`${panel} space-y-4`}>
            <div className="text-center">
              <p className="text-xs font-bold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
                {bestPull === card ? (card.bonus ? "Community Car Card #1" : "You pulled a") : bestPull === featured ? "🔥 Rare Bonus Drop" : "Your best pull"}
              </p>
              <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100">{rarityLabel(bestPull.tier)} card</p>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">{bestPull.name}</p>
              {bestPull !== card && (
                <p className="mt-2 text-sm font-bold text-zinc-700 dark:text-zinc-300">
                  + {card.bonus ? "Community Car Card #1" : "Your card"}: {rarityLabel(card.tier)} {card.name}
                </p>
              )}
              {bonus && bestPull !== bonus && (
                <p className="mt-2 text-sm font-bold text-amber-600 dark:text-amber-400">
                  + Community Car Card {card.bonus ? "#2" : ""}: {rarityLabel(bonus.tier)} {bonus.name}
                </p>
              )}
              {crew && (
                <p className="mt-1.5 text-sm font-bold text-cyan-600 dark:text-cyan-400">
                  + Tactical Crew Card: {crew.crewIcon ?? "⚡"} {rarityLabel(crew.tier)} {crew.name} ({crew.ability})
                </p>
              )}
              {featured && bestPull !== featured && (
                <p className="mt-2 text-sm font-black text-rose-600 dark:text-rose-400">
                  🔥 Rare Bonus Drop! A {rarityLabel(featured.tier)} card, {featured.name}, was also in your pack!
                </p>
              )}
              {maintenance && (
                <p className="mt-1.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  + Maintenance Consumable: 🔧 {maintenance.name}
                </p>
              )}
              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                Swipe the cards above to inspect every card in your pack. {soldIds.length === 0 ? "All of them have been added to your collection." : "The ones you did not sell are in your collection."}
              </p>
            </div>

            {saved || finalCard ? (
              <div className="space-y-3 text-center">
                <p role="status" className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {finalCard && !saved ? "This is your card. It's in your collection." : "Added to your collection."}
                </p>
                {sellable.filter(c => carAbility(c)).map(c => <Link key={c.id} href="/cards?tab=clash"
                  onClick={() => { try { localStorage.setItem("tcg:tryCar", c.id); } catch { /* Fall back to normal lineup. */ } }}
                  className="block rounded-xl border border-cyan-500/30 p-3 text-sm font-bold text-cyan-700 dark:text-cyan-300">
                  Try {c.name} · {carAbility(c)?.name} →
                </Link>)}
                {soldNote && (
                  <p role="status" className="text-sm font-bold text-amber-600 dark:text-amber-400">
                    {soldNote}
                  </p>
                )}
                {error && (
                  <p role="alert" className="text-sm font-bold text-red-600 dark:text-red-400">
                    {error}
                  </p>
                )}
                <div className="flex flex-wrap justify-center gap-2">
                  {sellable.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSellOpen(true)}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/10 px-4 text-sm font-black text-rose-600 transition-colors hover:bg-rose-500/20 dark:text-rose-300"
                    >
                      Quick sell this pack · +{sellableTotal.toLocaleString()} P
                    </button>
                  )}
                  <Link
                    href="/cards"
                    className={(payStandardWithPCredits ? Boolean(standardPack && pBalance >= standardPack.price) : credits > 0) ? secondary : primary}
                  >
                    View my cards
                  </Link>
                                    {customPack && (
                    <>
                      {/* A store pack: another one, paid for with P-Credits or a pack credit, whichever the member has. */}
                      {pBalance >= customPack.price && (
                        <button type="button" className={primary} onClick={() => open("pcredits")} disabled={pending}>
                          Open another · {customPack.price.toLocaleString()} P-Credits
                        </button>
                      )}
                      {customPack.allowCardCredits !== false && cardCreditBalance > 0 && (
                        <button
                          type="button"
                          className={pBalance >= customPack.price ? secondary : primary}
                          onClick={() => open("cardCredit")}
                          disabled={pending}
                        >
                          Open another with a pack credit ({cardCreditBalance} left)
                        </button>
                      )}
                    </>
                  )}
                  {payStandardWithPCredits && standardPack && pBalance >= standardPack.price && (
                    <>
                      {/* Paid for when it is opened, so another one is just another opening at the price. */}
                      <button type="button" className={primary} onClick={() => open()} disabled={pending}>
                        Open another with same settings · {standardPack.price.toLocaleString()} P-Credits
                      </button>
                      <button type="button" className={secondary} onClick={() => { setMode("form"); setStep(1); setCard(null); setError(null); }}>
                        Change settings
                      </button>
                    </>
                  )}
                  {!customPack && !payStandardWithPCredits && credits <= 0 && standardPack && standardPack.price > 0 && pBalance >= standardPack.price && (
                    <>
                      <button type="button" className={primary} onClick={buyAnotherAndOpen} disabled={pending || buying}>
                        {buying ? "Buying…" : `Buy & open another · ${standardPack.price.toLocaleString()} P-Credits`}
                      </button>
                      <button type="button" className={secondary} onClick={() => { setMode("form"); setStep(1); setCard(null); setError(null); }}>
                        Change settings
                      </button>
                    </>
                  )}
                  {credits > 0 && !payStandardWithPCredits && (
                    <>
                      {/* Same answers as the pack just opened: straight to the next pack. */}
                      <button type="button" className={primary} onClick={() => open()} disabled={pending}>
                        Open another with same settings ({credits} left)
                      </button>
                      <button type="button" className={secondary} onClick={() => { setMode("form"); setStep(1); setCard(null); setError(null); }}>
                        Change settings
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : confirmReroll ? (
              <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
                <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  Re-roll this card? You will lose this {rarityLabel(card.tier)} card and get a brand new roll, including a new
                  rarity. It could be better or worse, and you can only do this once.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={primary} onClick={reroll} disabled={pending}>
                    Yes, re-roll it
                  </button>
                  <button type="button" className={secondary} onClick={() => setConfirmReroll(false)}>
                    Keep this card
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" className={primary} onClick={keep} disabled={pending}>
                  {pending ? "Saving…" : "Keep this card"}
                </button>
                <button type="button" className={secondary} onClick={() => setConfirmReroll(true)} disabled={pending}>
                  Re-roll once
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ── The form ──
  return (
    <div className="space-y-5">
      <AbilityOdds />
      {/* Saved Spec Sheets quick-selector */}
      <section className={`${panel} space-y-3`} aria-label="Saved spec sheets">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">Saved Spec Sheets</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Tap a spec sheet to auto-fill your car, chassis, photo and parts. Use &quot;Save as spec sheet&quot; at the bottom to keep your current setup.
            </p>
          </div>
        </div>

        {specSheets.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-200 px-3.5 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            No saved spec sheets yet. Fill in your car details below (or open a pack) and it will be saved here automatically for next time.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {specSheets.map((s) => {
              const selected = activeSpecId === s.id;
              return (
                <div
                  key={s.id}
                  className={`group relative flex items-center gap-2.5 rounded-xl border-2 p-2 text-left transition-colors ${
                    selected
                      ? "border-amber-500 bg-amber-500/10"
                      : "border-zinc-200 bg-zinc-50/60 hover:border-amber-400 dark:border-zinc-800 dark:bg-zinc-800/40"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => applySpecSheet(s)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    {s.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.photoUrl} alt="" className="h-11 w-14 shrink-0 rounded-lg object-cover bg-zinc-200 dark:bg-zinc-700" />
                    ) : (
                      <span className="flex h-11 w-14 shrink-0 items-center justify-center rounded-lg bg-zinc-200 text-[10px] font-bold text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300">
                        SPEC
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-black text-zinc-900 dark:text-zinc-100">{s.name}</span>
                        {selected && (
                          <span className="shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-black text-black">
                            Loaded
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {specSheetSummary(s)}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSpecSheet(s.id)}
                    disabled={savingSpec}
                    aria-label={`Delete spec sheet ${s.name}`}
                    title="Delete spec sheet"
                    className="shrink-0 rounded-lg p-1.5 text-xs text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {specSavedMsg && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <span>✓ {specSavedMsg}</span>
            {step < 5 && Boolean(driver.trim() && photoUrl && !partsTooLong) && (
              <button
                type="button"
                onClick={() => setStep(5)}
                className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-black text-black hover:bg-amber-400"
              >
                Jump to Review &amp; Open →
              </button>
            )}
          </div>
        )}
      </section>

      {/* Progress */}
      <ol className="flex items-center justify-between gap-1" aria-label="Steps">
        {STEPS.map((s, i) => {
          const done = step > s.n;
          const active = step === s.n;
          return (
            <li key={s.n} className="flex flex-1 items-center gap-1" aria-current={active ? "step" : undefined}>
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                  active ? "bg-amber-500 text-black" : done ? "bg-emerald-500 text-white" : "bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                }`}
              >
                {done ? "✓" : s.n}
              </span>
              <span className={`hidden text-xs font-bold sm:block ${active ? "text-zinc-900 dark:text-zinc-100" : "text-zinc-500 dark:text-zinc-400"}`}>
                {s.label}
              </span>
              {i < STEPS.length - 1 && <span className="mx-1 h-px flex-1 bg-zinc-200 dark:bg-zinc-800" aria-hidden />}
            </li>
          );
        })}
      </ol>

      {error && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs font-semibold text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      <div className={`${panel} space-y-4`}>
        {step === 1 && (
          <>
            <div
              className={`rounded-xl border-2 p-4 transition-colors cursor-pointer ${
                skipPersonalCar ? "border-amber-500 bg-amber-500/10" : "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-800/40"
              }`}
              onClick={() => setSkipPersonalCar(!skipPersonalCar)}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="text-2xl mt-0.5">👥</span>
                  <div>
                    <span className="block text-sm font-black text-zinc-900 dark:text-zinc-100">
                      Don&apos;t generate my car
                    </span>
                    <span className="block text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                      Don&apos;t have an RC car yet? Select this to pull two community car cards from other racers — no driver name, team, chassis or car photos needed!
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={skipPersonalCar}
                  onChange={(e) => setSkipPersonalCar(e.target.checked)}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-1 h-5 w-5 rounded border-zinc-300 text-amber-500 focus:ring-amber-500"
                />
              </div>

              {skipPersonalCar && (
                <div className="mt-3 flex items-center justify-between border-t border-amber-500/30 pt-3">
                  <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                    ✓ No details needed. You can open your pack now!
                  </span>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={(e) => {
                      e.stopPropagation();
                      open();
                    }}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-black text-black transition-colors hover:bg-amber-400 disabled:opacity-50"
                  >
                    {pending ? "Opening pack…" : "Open pack now →"}
                  </button>
                </div>
              )}
            </div>

            {!skipPersonalCar && (
              <>
                <div className="pt-2">
                  <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100">What name goes on the card?</h2>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">This is printed as the driver. We filled in your account name.</p>
                </div>
                <div>
                  <label htmlFor="cp-name" className={label}>Your name</label>
                  <input id="cp-name" className={input} value={driver} maxLength={30} autoComplete="name" onChange={(e) => setDriver(e.target.value)} />
                </div>
                <QuickPicks title="Or tap one" options={nameOptions} value={driver} onPick={setDriver} />
              </>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Are you on a team?</h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Optional. Tap one, type your own, or skip if you drive solo.</p>
            </div>
            <div>
              <label htmlFor="cp-team" className={label}>Team name</label>
              <input id="cp-team" className={input} value={team} maxLength={30} placeholder="e.g. Penthouse Racing" onChange={(e) => setTeam(e.target.value)} />
            </div>
            <QuickPicks
              title="Or tap one"
              options={[...new Set([...recentTeams, ...COMMON_TEAMS])]}
              value={team}
              onPick={(t) => setTeam((cur) => (cur.trim().toLowerCase() === t.toLowerCase() ? "" : t))}
            />
          </>
        )}

        {step === 3 && (
          <>
            <div>
              <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Which car is the card of?</h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                The art is drawn from a photo of your car, so pick one from your garage, upload a photo, or choose to pull 2 community cards instead.
              </p>
            </div>

            {/* Option to skip personal car */}
            <div
              className={`rounded-xl border-2 p-4 transition-colors cursor-pointer ${
                skipPersonalCar
                  ? "border-amber-500 bg-amber-500/10"
                  : "border-zinc-200 bg-zinc-50/50 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-800/30"
              }`}
              onClick={() => setSkipPersonalCar(!skipPersonalCar)}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="text-2xl mt-0.5">👥</span>
                  <div>
                    <p className="text-sm font-black text-zinc-900 dark:text-zinc-100">
                      Don&apos;t generate my car
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Don&apos;t have an RC car yet? We&apos;ll pull two community car cards from other racers instead of custom car art.
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={skipPersonalCar}
                  onChange={(e) => setSkipPersonalCar(e.target.checked)}
                  onClick={(e) => e.stopPropagation()}
                  className="h-5 w-5 rounded border-zinc-300 text-amber-500 focus:ring-amber-500"
                />
              </div>
              {skipPersonalCar && (
                <div className="mt-3 flex items-center justify-between border-t border-amber-500/30 pt-3">
                  <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                    ✓ 2 Community Cards will be pulled for this pack.
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setStep(5);
                    }}
                    className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-black text-black hover:bg-amber-400"
                  >
                    Jump to Review &amp; Open →
                  </button>
                </div>
              )}
            </div>

            {!skipPersonalCar && (
              <>
                {cars.length > 0 && (
                  <fieldset className="space-y-2">
                    <legend className={label}>Your garage</legend>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {cars.map((c) => {
                        const active = c.carId === carId;
                        return (
                          <button
                            key={c.carId}
                            type="button"
                            aria-pressed={active}
                            onClick={() => chooseCar(c)}
                            className={`overflow-hidden rounded-xl border-2 text-left ${active ? "border-amber-500" : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700"}`}
                          >
                            <span className="block aspect-video bg-zinc-100 dark:bg-zinc-800">
                              {c.images[0] ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={c.images[0]} alt="" className="h-full w-full object-cover" />
                              ) : (
                                <span className="flex h-full items-center justify-center text-xs text-zinc-400">No photo</span>
                              )}
                            </span>
                            <span className="block truncate px-2.5 py-2 text-xs font-bold text-zinc-800 dark:text-zinc-100">{c.name}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        aria-pressed={carId === null}
                        onClick={() => chooseCar(null)}
                        className={`flex min-h-24 items-center justify-center rounded-xl border-2 border-dashed px-2 text-center text-xs font-bold text-zinc-700 dark:text-zinc-200 ${carId === null ? "border-amber-500 bg-amber-500/10" : "border-zinc-300 hover:border-zinc-400 dark:border-zinc-700"}`}
                      >
                        A different car
                      </button>
                    </div>
                  </fieldset>
                )}

                <div className="space-y-2">
                  <p className={label}>Chassis (optional)</p>
                  <ChassisSelector value={chassis} onChange={setChassis} communityChassis={communityChassis} />
                  {car &&
                    (car.chassis.trim() ? (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">Filled in from your garage. You can change it for the card.</p>
                    ) : (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {car.name} has no chassis saved in your garage, so we used its name. Pick a chassis above, or{" "}
                        <Link href={`/cars/${car.carId}/edit`} className="font-bold text-amber-600 underline dark:text-amber-400">
                          set the chassis in your garage
                        </Link>{" "}
                        so it fills in every time.
                      </p>
                    ))}
                </div>

                <div className="space-y-2">
                  <p className={label}>Photo of the car</p>
                  {car && car.images.length > 0 && (
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Choose a photo">
                      {car.images.map((url, i) => (
                        <button
                          key={url}
                          type="button"
                          aria-pressed={photoUrl === url}
                          aria-label={`Use photo ${i + 1}`}
                          onClick={() => {
                            setPhotoUrl(url);
                            setUploadKey((k) => k + 1);
                          }}
                          className={`h-16 w-24 overflow-hidden rounded-lg border-2 ${photoUrl === url ? "border-amber-500" : "border-transparent"}`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url} alt="" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                  {/* Always available: take or upload a different photo instead of the garage ones. */}
                  <ImageUploader
                    key={uploadKey}
                    maxFiles={1}
                    label={car && car.images.length > 0 ? "Or take / upload a different photo" : "Take or upload a photo of your car"}
                    initialUrls={photoUrl && !(car?.images ?? []).includes(photoUrl) ? [photoUrl] : []}
                    onUploadComplete={(urls) => {
                      if (urls[0]) setPhotoUrl(urls[0]);
                      else setPhotoUrl(car?.images[0] ?? "");
                    }}
                  />
                </div>
              </>
            )}
          </>
        )}

        {step === 4 && (
          <>
            <div>
              <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Tell us about the car</h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {skipPersonalCar
                  ? "Since you selected to pull 2 community car cards, parts are optional and will not be applied to this pack."
                  : "Pick the parts in your car and they are printed on the card. Every part is optional, and you can type your own if it isn't listed."}
              </p>
            </div>

            {!skipPersonalCar ? (
              <>
                <div className="space-y-3">
                  {categories.map((c) => (
                    <PartSelector key={c.key} category={c} value={parts[c.key]} onChange={(v) => setParts((p) => ({ ...p, [c.key as PartKey]: v }))} />
                  ))}
                </div>

                <div aria-live="polite" className="space-y-1">
                  <p className="flex justify-between text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                    <span>On the card</span>
                    <span className={`font-semibold normal-case tracking-normal ${partsTooLong ? "text-red-600 dark:text-red-400" : ""}`}>
                      {description.length}/{PARTS_LINE_MAX}
                    </span>
                  </p>
                  <p className="rounded-xl bg-zinc-100 px-3.5 py-3 text-sm text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100">
                    {description || "Nothing picked yet"}
                  </p>
                  {partsTooLong && (
                    <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
                      That is too long for the card. Shorten a typed part or clear one.
                    </p>
                  )}
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-amber-500/40 bg-amber-500/10 p-4 text-xs font-medium text-amber-800 dark:text-amber-300">
                You chose <strong>Don&apos;t generate my car</strong>. Both cars in your pack will be drawn from the community pool with their owners&apos; specs.
              </div>
            )}
          </>
        )}

        {step === 5 && (
          <>
            <div>
              <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Ready to open your pack?</h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {customPack ? (
                  <>
                    <strong>{customPack.name}</strong> costs {customPack.price.toLocaleString()} P-Credits (you have{" "}
                    {customPack.pCredits.toLocaleString()}). You are only charged once your cards are ready. Its cards are drawn from{" "}
                    {skipPersonalCar ? "community cars" : "your car and community cars"}, and some may be fixed set cards.
                  </>
                ) : (
                  <>
                    {payStandardWithPCredits && standardPack
                      ? `It costs ${standardPack.price.toLocaleString()} P-Credits (you have ${pBalance.toLocaleString()}). If the pack can't be opened, you get them back.`
                      : `It costs 1 pack credit (you have ${credits}).`}{" "}
                    Every Standard Pack contains{" "}
                {skipPersonalCar ? (
                  <>
                    <strong>2 Community Car cards</strong>
                  </>
                ) : (
                  <>
                    <strong>1 of your car</strong> and <strong>1 Community card</strong>
                  </>
                )}
                , <strong>1 Tactical Crew card</strong> (for Clash Arena), and <strong>1 Maintenance Repair Kit</strong>, plus a chance to pull a rare <strong>Bonus Set card</strong>!
                  </>
                )}
              </p>
            </div>
            {customPack?.allowCardCredits && (
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-bold text-zinc-900 dark:text-zinc-100">How would you like to pay?</legend>
                {(
                  [
                    ["cardCredit", `Use 1 pack credit (you have ${customPack.cardCredits ?? 0})`, (customPack.cardCredits ?? 0) < 1],
                    ["pcredits", `Pay ${customPack.price.toLocaleString()} P-Credits (you have ${customPack.pCredits.toLocaleString()})`, customPack.pCredits < customPack.price],
                  ] as const
                ).map(([value, label, unavailable]) => (
                  <label
                    key={value}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${
                      payWith === value ? "border-amber-500 bg-amber-500/10" : "border-zinc-200 dark:border-zinc-700"
                    } ${unavailable ? "opacity-60" : ""}`}
                  >
                    <input
                      type="radio"
                      name="pack-payment"
                      className="h-4 w-4"
                      checked={payWith === value}
                      onChange={() => setPayWith(value)}
                    />
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">{label}</span>
                  </label>
                ))}
              </fieldset>
            )}
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="font-bold text-zinc-500 dark:text-zinc-400">Driver</dt>
              <dd className="text-zinc-900 dark:text-zinc-100">{skipPersonalCar ? "Community Drivers (2 cards)" : (driver.trim() || "None")}</dd>
              <dt className="font-bold text-zinc-500 dark:text-zinc-400">Team</dt>
              <dd className="text-zinc-900 dark:text-zinc-100">{skipPersonalCar ? "Community Teams" : (team.trim() || "None")}</dd>
              <dt className="font-bold text-zinc-500 dark:text-zinc-400">Cars in Pack</dt>
              <dd className="text-zinc-900 dark:text-zinc-100 font-semibold text-amber-600 dark:text-amber-400">
                {skipPersonalCar ? "2 Community Car cards (Don't generate my car)" : (car?.name ?? "Custom card from photo")}
              </dd>
              {!skipPersonalCar && (
                <>
                  <dt className="font-bold text-zinc-500 dark:text-zinc-400">Chassis</dt>
                  <dd className="text-zinc-900 dark:text-zinc-100">{chassis.trim() || "Not set"}</dd>
                  {categories.map((c) => (
                    <Fragment key={c.key}>
                      <dt className="font-bold text-zinc-500 dark:text-zinc-400">{c.label}</dt>
                      <dd className="text-zinc-900 dark:text-zinc-100">{parts[c.key].trim() || "Not set"}</dd>
                    </Fragment>
                  ))}
                </>
              )}
            </dl>
            {REROLL_ENABLED && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                You can re-roll a card once if you want to try again, but you will lose the tier you pulled.
              </p>
            )}
          </>
        )}
      </div>

      {specSaveNote && (
        <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          ✓ {specSaveNote}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {step > 1 ? (
          <button type="button" className={secondary} onClick={() => setStep((s) => (s - 1) as Step)}>
            Back
          </button>
        ) : (
          <span />
        )}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {/* Keep this car setup for next time. Not offered when the member is not making a car of their own. */}
          {!skipPersonalCar && (
            <button
              type="button"
              onClick={handleSaveCurrentAsSpecSheet}
              disabled={savingSpec || pending || (!chassis.trim() && !car && !description.trim())}
              className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-500/10 px-3.5 text-sm font-bold text-amber-700 transition-colors hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40 dark:text-amber-300"
            >
              <span aria-hidden>💾</span>
              {savingSpec ? (
                "Saving…"
              ) : (
                <>
                  <span className="sm:hidden">Save spec</span>
                  <span className="hidden sm:inline">Save as spec sheet</span>
                </>
              )}
            </button>
          )}
        {skipPersonalCar ? (
          <button type="button" className={primary} disabled={pending} onClick={() => open()}>
            {pending
              ? "Opening pack…"
              : payStandardWithPCredits && standardPack
                ? `Open pack now · ${standardPack.price.toLocaleString()} P-Credits`
                : "Open pack now (2 Community Cards)"}
          </button>
        ) : step < 5 ? (
          <button type="button" className={primary} disabled={!canNext} onClick={() => setStep((s) => (s + 1) as Step)}>
            {(step === 2 && !team.trim()) || (step === 4 && !description.trim()) ? "Skip" : "Next"}
          </button>
        ) : (
          <button type="button" className={primary} disabled={pending || !driver.trim() || !photoUrl} onClick={() => open()}>
            {pending
              ? "Opening pack…"
              : payStandardWithPCredits && standardPack
                ? `Open my pack · ${standardPack.price.toLocaleString()} P-Credits`
                : "Open my pack"}
          </button>
        )}
        </div>
      </div>
    </div>
  );
}
