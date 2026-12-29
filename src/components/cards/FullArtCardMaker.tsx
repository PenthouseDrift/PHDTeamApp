"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CarSourcePicker } from "./CarSourcePicker";
import { adoptPictureAction } from "@/actions/admin/driftclash-packs";
import { rollStatsForTier } from "@/lib/pack-config";
import { statTotal, tierFromStats } from "@/lib/card-roll";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { createPortal } from "react-dom";
import ImageUploader from "@/components/ui/ImageUploader";
import { MotionControls } from "./StyleStudio";
import { frameFieldsFor } from "@/lib/pack-styles";
import { AiArtPanel } from "@/components/cards/AiArtPanel";
import { FullArtCard } from "@/components/cards/FullArtCard";
import { FULL_CARD_AREA, ImageAdjuster } from "@/components/cards/ImageAdjuster";
import { deleteFullArtCard, saveFullArtCard, setCardPullable } from "@/actions/admin/full-art-cards";
import {
  ANIMATED_BORDERS,
  FULL_ART_TIERS,
  emptyFullArtCard,
  tierArtPrompt,
  tierInfo,
  type FrameEffect,
  type FullArtCardData,
  type FullArtStats,
} from "@/lib/full-art-card";

/**
 * The card maker for the full art cards. The picture fills the whole card and the tier
 * (bronze, silver, gold, legend) sets the frame colours and, for the AI art, the whole style:
 * pick a tier and the prompt, time of day, colours and scene follow it automatically.
 */

type PrintMode = "single" | "sheet" | null;
type ImageTab = "upload" | "ai";

const subscribe = () => () => {};
const useIsClient = () =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );

const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";
const label = "mb-1 block text-xs font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400";
const panel = "space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900";
const outlineButton =
  "min-h-12 rounded-xl border border-zinc-300 text-sm font-bold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800";

const BORDER_PRESETS = [
  { name: "Gold", color: "#e8b923" },
  { name: "Silver", color: "#b8c0cc" },
  { name: "Bronze", color: "#cd7f32" },
  { name: "Molten Red", color: "#ff2d55" },
  { name: "Purple", color: "#a855f7" },
  { name: "Neon Cyan", color: "#00f0ff" },
  { name: "Toxic Lime", color: "#39ff14" },
  { name: "Hot Pink", color: "#ff007f" },
  { name: "Chrome", color: "#f1f5f9" },
  { name: "Obsidian", color: "#18181b" },
];

const STAT_LABEL_PRESETS = [
  { name: "Gold", color: "#e8b923" },
  { name: "Neon Cyan", color: "#00f0ff" },
  { name: "Toxic Lime", color: "#39ff14" },
  { name: "Hot Pink", color: "#ff007f" },
  { name: "Molten Red", color: "#ff2d55" },
  { name: "Silver", color: "#b8c0cc" },
  { name: "White", color: "#ffffff" },
];

const STAT_VALUE_PRESETS = [
  { name: "Pure White", color: "#ffffff" },
  { name: "Gold", color: "#fff2a8" },
  { name: "Pale Cyan", color: "#e0f7ff" },
  { name: "Lime Glow", color: "#fef08a" },
  { name: "Pink Glow", color: "#fce7f3" },
  { name: "Bright Coral", color: "#ff8080" },
];

const BOTTOM_BG_PRESETS = [
  { name: "Dark Glass", color: "rgba(0,0,0,0.55)" },
  { name: "Deep Glass", color: "rgba(0,0,0,0.85)" },
  { name: "Pitch Black", color: "#09090b" },
  { name: "Midnight Navy", color: "#0f172a" },
  { name: "Molten Wine", color: "#450a0a" },
  { name: "Royal Purple", color: "#2e1065" },
];

const BOTTOM_BORDER_PRESETS = [
  { name: "Gold", color: "#e8b923" },
  { name: "Neon Cyan", color: "#00f0ff" },
  { name: "Toxic Lime", color: "#39ff14" },
  { name: "Hot Pink", color: "#ff007f" },
  { name: "Molten Red", color: "#ff2d55" },
  { name: "Silver", color: "#b8c0cc" },
  { name: "Obsidian", color: "#27272a" },
];

function ColorSettingRow({
  label,
  value,
  placeholder,
  fallbackColor = "#cd7f32",
  onChange,
  presets = [],
}: {
  label: string;
  value?: string;
  placeholder: string;
  fallbackColor?: string;
  onChange: (val: string | undefined) => void;
  presets?: { name: string; color: string }[];
}) {
  const isHex = Boolean(value && /^#[0-9a-fA-F]{6}$/i.test(value));
  const pickerColor = isHex ? value! : fallbackColor;

  return (
    <div className="space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50/50 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/40">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-zinc-700 dark:text-zinc-200">{label}</label>
        {value && (
          <button
            type="button"
            onClick={() => onChange(undefined)}
            className="text-[11px] font-semibold text-zinc-500 hover:text-red-500 dark:text-zinc-400 dark:hover:text-red-400"
          >
            Reset
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <div className="relative h-8 w-9 shrink-0 overflow-hidden rounded border border-zinc-300 dark:border-zinc-700">
          <input
            type="color"
            value={pickerColor}
            onChange={(e) => onChange(e.target.value)}
            className="absolute -inset-2 h-12 w-14 cursor-pointer"
            title={`Pick ${label}`}
          />
        </div>
        <input
          type="text"
          value={value ?? ""}
          placeholder={placeholder}
          maxLength={30}
          onChange={(e) => onChange(e.target.value.trim() ? e.target.value : undefined)}
          className="min-h-8 flex-1 rounded border border-zinc-300 bg-white px-2 text-xs font-mono text-zinc-800 placeholder-zinc-400 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
        />
      </div>
      {presets.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-1">
          {presets.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => onChange(p.color)}
              title={`${p.name} (${p.color})`}
              className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition-all ${
                value === p.color
                  ? "border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-800 dark:text-zinc-300"
              }`}
            >
              <span className="h-2 w-2 rounded-full border border-black/20" style={{ background: p.color }} />
              {p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function FullArtCardMaker({
  initialSaved,
  initialFeatured = {},
  openLibrary = false,
}: {
  initialSaved: FullArtCardData[];
  /** Saved card id -> odds weight, for the cards that can be pulled from packs. */
  initialFeatured?: Record<string, number>;
  openLibrary?: boolean;
}) {
  const isClient = useIsClient();
  const router = useRouter();
  const [autoStats, setAutoStats] = useState(false);
  const [sourcePhoto, setSourcePhoto] = useState("");
  const [revision, setRevision] = useState(0);
  const version = useRef(0);
  const [section, setSection] = useState(openLibrary ? "Library" : "Car");
  const [query, search] = useState("");
  const [bonusOnly, filterBonus] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  function go(next:string) {
    setSection(next);
    top.current?.scrollIntoView({block:"start"});
  }
  const [card, setCard] = useState<FullArtCardData>(emptyFullArtCard);
  const [saved, setSaved] = useState<FullArtCardData[]>(initialSaved);
  const [imageTab, setImageTab] = useState<ImageTab>("ai");
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [printMode, setPrintMode] = useState<PrintMode>(null);
  // Touch only drags the picture while this is on, so the page can still be scrolled with a finger.
  const [touchAdjust, setTouchAdjust] = useState(false);
  const [pending, startTransition] = useTransition();
  // Cards that can drop as a pack's rare third card, and the odds weight typed for the open card.
  const [featured, setFeatured] = useState<Record<string, number>>(initialFeatured);
  const [weightText, setWeightText] = useState("10");

  const tier = tierInfo(card.tier);

  const set = <K extends keyof FullArtCardData>(key: K, value: FullArtCardData[K]) => setCard((c) => ({ ...c, [key]: value }));
  const setStat = (key: keyof FullArtStats, value: string) =>
    setCard((c) => ({ ...c, stats: { ...c.stats, [key]: value.slice(0, 3) } }));
  const applyImage = (url: string) => setCard((c) => ({ ...c, imageUrl: url, imageZoom: 100, imageX: 50, imageY: 50 }));

  // Print: render the print layer, open the dialog, then remove the layer.
  useEffect(() => {
    if (!printMode) return;
    const done = () => setPrintMode(null);
    window.addEventListener("afterprint", done, { once: true });
    const t = setTimeout(() => window.print(), 150);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printMode]);

  /**
   * Saves the card. A new card (or "Save as new card") keeps the name as typed and gets its own
   * auto-generated id on the server, like member cards, so the same name can be saved many times
   * (for example one per tier). "Save changes" updates the open card.
   */
  function save(asNew = false, thenPullable = false, openPack = false) {
    if (!card.name.trim()) {
      setMessage({ text: "Give the car a name before saving.", error: true });
      return;
    }
    setMessage(null);
    const creating = asNew || !card.id;
    const toSave: FullArtCardData = creating ? { ...card, id: undefined } : card;
    startTransition(async () => {
      let draft = toSave;
      if (sourcePhoto && draft.imageUrl === sourcePhoto) {
        // Only copy the original if it is actually used as the final art.
        const copied = await adoptPictureAction({ url: sourcePhoto });
        if (!copied.success) {
          setMessage({ text: copied.error, error: true });
          return;
        }
        draft = { ...draft, imageUrl: copied.data.imageUrl };
      }
      const res = await saveFullArtCard(draft);
      if (res.success) {
        setCard(res.data);
        setSaved((list) => {
          const updated = [res.data, ...list.filter((c) => c.id !== res.data.id)];
          return updated;
        });
        if (openPack && res.data.id) {
          router.push(packUrl(res.data.id));
          return;
        }
        const savedText = `“${res.data.name}” saved (card ${res.data.id?.slice(0, 8)})`;
        const weight = Math.round(Number(weightText));
        if (thenPullable && res.data.id && res.data.imageUrl && weight >= 1 && weight <= 100) {
          const pull = await setCardPullable(res.data.id, weight);
          if (pull.success) {
            const id = res.data.id;
            setFeatured((f) => ({ ...f, [id]: weight }));
            setMessage({ text: `${savedText} and added to pullable cards` });
          } else {
            setMessage({ text: `${savedText}, but it could not be added to pullable cards: ${pull.error}`, error: true });
          }
        } else if (thenPullable) {
          setMessage({ text: `${savedText}. Not added to pullable cards: it needs a picture and odds from 1 to 100`, error: true });
        } else {
          setMessage({ text: savedText });
        }
      } else {
        setMessage({ text: res.error, error: true });
      }
    });
  }

  const featuredTotal = Object.values(featured).reduce((sum, w) => sum + w, 0);
  const isPullable = Boolean(card.id && featured[card.id]);
  // The picture on screen is not the one saved for this card (new art was made since), so it is a different card.
  const pictureChanged = Boolean(card.id && saved.find((c) => c.id === card.id)?.imageUrl !== card.imageUrl);
  const filtered = saved.filter(c => (!bonusOnly || (c.id && featured[c.id])) &&
    [c.name,c.driver,c.team,c.ability,c.tier].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const changed = card.id ? saved.find(s=>s.id===card.id) !== card : JSON.stringify(card)!==JSON.stringify(emptyFullArtCard());
  const packUrl = (id:string) => "/admin/driftclash/packs?cardId=" + encodeURIComponent(id);
  const validStats = Object.values(card.stats).every(n => /^(?:[1-9]|1[0-9]|2[0-5])$/.test(n));
  const sections = ["Car", "Artwork", "Frame", "Finish", "Library"];
  function openCard(next:FullArtCardData, original = "") {
    if (pending || (changed && !window.confirm("Discard the current unsaved changes?"))) return false;
    setRevision(++version.current);
    setSourcePhoto(original);
    setAutoStats(Boolean(original));
    setCard(original ? {...next, stats: rollStatsForTier(next.tier, Math.random)} : next);
    setTouchAdjust(false);
    setImageTab("ai");
    setMessage(null);
    setWeightText(String((next.id && featured[next.id]) || 10));
    go("Car");
    return true;
  }

  function setPullable(on: boolean) {
    if (!card.id) return;
    const id = card.id;
    const weight = Math.round(Number(weightText));
    if (on && (!Number.isFinite(weight) || weight < 1 || weight > 100)) {
      setMessage({ text: "Odds must be a whole number from 1 to 100", error: true });
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const res = await setCardPullable(id, on ? weight : null);
      if (res.success) {
        setFeatured((f) => {
          const next = { ...f };
          if (on) next[id] = weight;
          else delete next[id];
          return next;
        });
        setMessage({ text: on ? `“${card.name}” can drop in packs (weight ${weight})` : `“${card.name}” removed from pullable cards` });
      } else {
        setMessage({ text: res.error, error: true });
      }
    });
  }

  function remove(target: FullArtCardData) {
    if (!target.id || !window.confirm(`Delete “${target.name}”? This can't be undone.`)) return;
    startTransition(async () => {
      const res = await deleteFullArtCard(target.id!);
      if (res.success) {
        setSaved((list) => {
          const updated = list.filter((c) => c.id !== target.id);
          return updated;
        });
        setFeatured((f) => {
          const next = { ...f };
          delete next[target.id!];
          return next;
        });
        if (card.id === target.id) {
          setCard(emptyFullArtCard());
          setAutoStats(false);
          setSourcePhoto("");
          setRevision(++version.current);
        }
        setMessage({ text: "Card deleted" });
      } else {
        setMessage({ text: res.error, error: true });
      }
    });
  }

  function startNew() {
    openCard(emptyFullArtCard());
  }

  const printLayer =
    isClient && printMode
      ? createPortal(
          <div data-card-print>
            {printMode === "single" ? (
              <div style={{ padding: "12mm" }}>
                <div style={{ width: "63mm" }}>
                  <FullArtCard card={card} flat />
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, 63mm)",
                  gridAutoRows: "88mm",
                  // 3mm between cards leaves room to cut: 3 x 63 + 2 x 3 = 195mm by 3 x 88 + 2 x 3 = 270mm, which fits A4.
                  gap: "3mm",
                  justifyContent: "center",
                  paddingTop: "13mm",
                }}
              >
                {Array.from({ length: 9 }, (_, i) => (
                  <div key={i}>
                    <FullArtCard card={card} flat />
                  </div>
                ))}
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={top} className="scroll-mt-24 space-y-4">
      <nav aria-label="Car card steps" className="flex flex-wrap gap-1 rounded-xl bg-zinc-950 p-1">
        {sections.map((step,i)=><button key={step} type="button" onClick={()=>go(step)} aria-current={step===section?"step":undefined} className="min-h-11 flex-1 whitespace-nowrap rounded-lg px-2 text-xs font-bold text-zinc-300 hover:bg-zinc-800 aria-[current=step]:bg-amber-400 aria-[current=step]:text-black">
          {step==="Library" ? "Saved ("+saved.length+")" : (i+1)+" · "+step}
        </button>)}
      </nav>
      <div hidden={section==="Library"}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:items-start">
      {printLayer}

      {/* Preview + actions */}
      <div className="space-y-3 lg:sticky lg:top-20">
        {section==="Car" && !card.imageUrl && <div className="lg:hidden">
          <p className="text-center text-xs font-bold text-zinc-500">Live preview</p>
        </div>}
        <div className={`mx-auto w-full lg:max-w-none ${section==="Car" && !card.imageUrl ? "max-w-[108px]" : "max-w-[180px]"}`}>
          {/* The wrapper is a size container so the adjust layer can use the card's own cqw units. */}
          <div className="relative" style={{ containerType: "inline-size" }}>
            <FullArtCard card={card} className="drop-shadow-xl" placeholders />
            {card.imageUrl && (
              <ImageAdjuster
                area={FULL_CARD_AREA}
                value={{ x: card.imageX, y: card.imageY, zoom: card.imageZoom }}
                onChange={(v) => setCard((c) => ({ ...c, imageX: v.x, imageY: v.y, imageZoom: v.zoom }))}
                touchEnabled={touchAdjust}
              />
            )}
          </div>
          {card.imageUrl && (
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Zoom {card.imageZoom}%
                <span className="hidden [@media(pointer:fine)]:inline"> · drag to move, scroll to zoom</span>
              </p>
              <button
                type="button"
                aria-pressed={touchAdjust}
                onClick={() => setTouchAdjust((on) => !on)}
                className={`min-h-11 rounded-full border-2 px-4 text-xs font-bold [@media(pointer:fine)]:hidden ${
                  touchAdjust ? "border-amber-500 bg-amber-500/10" : "border-zinc-300 dark:border-zinc-700"
                } text-zinc-800 dark:text-zinc-100`}
              >
                {touchAdjust ? "Done" : "Move & zoom"}
              </button>
            </div>
          )}
        </div>

        <div className="space-y-2">
          {message && (
            <p
              role={message.error ? "alert" : "status"}
              className={`rounded-lg border p-2.5 text-sm font-bold ${
                message.error
                  ? "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                  : "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              }`}
            >
              {message.text}
            </p>
          )}
          <button
            type="button"
            onClick={() => save()}
            disabled={pending}
            className={`min-h-12 w-full rounded-xl bg-amber-500 text-sm font-black text-black transition-colors hover:bg-amber-400 disabled:opacity-50 ${!card.name && !card.imageUrl ? "hidden lg:block" : ""}`}
          >
            {pending ? "Saving…" : card.id ? "Save changes" : "Save card"}
          </button>
          {card.id && (
            <button type="button" onClick={() => save(true)} disabled={pending} className={`${outlineButton} w-full disabled:opacity-50`}>
              Save as new card
            </button>
          )}
          {card.id && !changed && card.imageUrl && (
            <Link href={packUrl(card.id)} className="flex min-h-11 items-center justify-center rounded-xl bg-zinc-900 text-sm font-bold text-white dark:bg-white dark:text-zinc-950">Add to pack →</Link>
          )}
        </div>
      </div>

      {/* Editor */}
      <div className="space-y-4">
        <div hidden={section!=="Car"}>
          <div className="space-y-4">
            <CarSourcePicker disabled={pending} onPick={next=>openCard(next,next.imageUrl)} onUpload={()=>{setImageTab("upload");go("Artwork")}}/>
            {sourcePhoto && <p className="rounded-xl bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">Original photo loaded with starting stats. Choose Artwork to redraw it or Finish to keep the photo.</p>}
        {/* Tier */}
        <section className={panel} aria-label="Card tier">
          <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">Tier</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label="Card tier">
            {FULL_ART_TIERS.map((t) => {
              const active = card.tier === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (autoStats && !card.id && card.tier !== t.id) {
                      const stats = rollStatsForTier(t.id, Math.random);
                      setCard(c=>({...c, tier:t.id, stats}));
                    } else if (t.id === "mythic") {
                      setCard((c) => ({
                        ...c,
                        tier: "mythic",
                        stats: c.stats.drift || c.stats.accel ? c.stats : { drift: "25", accel: "25", grip: "25", steer: "25" },
                      }));
                    } else {
                      set("tier", t.id);
                    }
                  }}
                  className={`flex min-h-14 items-center gap-2.5 rounded-xl border-2 px-3 py-2 text-left text-sm font-black text-zinc-800 dark:text-zinc-100 ${
                    active ? "border-amber-500 bg-amber-500/10" : "border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  }`}
                >
                  <span
                    aria-hidden
                    className="h-6 w-6 shrink-0 rounded-full border border-black/20"
                    style={{
                      background:
                        t.id === "legend"
                          ? "conic-gradient(#7df9ff, #a78bfa, #ff7ad9, #ffd75e, #7df9ff)"
                          : t.id === "mythic"
                            ? "conic-gradient(#fff1b8, #ff2d55, #ffb020, #ff2d55, #fff1b8)"
                            : `linear-gradient(135deg, ${t.palette.light}, ${t.palette.accent} 55%, ${t.palette.dark})`,
                    }}
                  />
                  {t.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Pick the tier and the frame colours and the AI art scene, time of day, colours and effects all follow it, from a
            gritty bronze backstreet at dusk to a mythic legend sky. In the AI art tab you can add up to 3 art styles (realistic,
            cartoon, anime, pixel art and more) on top of the tier&rsquo;s prompt.
          </p>
        </section>

        {/* Details */}
        <section className={panel} aria-label="Card details">
          <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">Details</h2>
          <div>
            <label htmlFor="fa-name" className={label}>Car name</label>
            <input id="fa-name" className={input} value={card.name} maxLength={40} placeholder="e.g. Killerbody Evo" onChange={(e) => set("name", e.target.value)} />
          </div>
          <div>
            <label htmlFor="fa-ability" className={label}>Ability / chassis type</label>
            <input id="fa-ability" className={input} value={card.ability} maxLength={48} placeholder="e.g. RWD · Carbon chassis" onChange={(e) => set("ability", e.target.value)} />
          </div>
          <div>
            <label htmlFor="fa-effect" className={`${label} flex justify-between`}>
              <span>Effect / flavour text</span>
              <span className="font-semibold normal-case tracking-normal">{card.effect.length}/160</span>
            </label>
            <textarea id="fa-effect" className={`${input} min-h-20`} rows={3} value={card.effect} maxLength={160} placeholder="What does this card do?" onChange={(e) => set("effect", e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="fa-driver" className={label}>Driver</label>
              <input id="fa-driver" className={input} value={card.driver} maxLength={30} placeholder="e.g. Alex Smith" onChange={(e) => set("driver", e.target.value)} />
            </div>
            <div>
              <label htmlFor="fa-team" className={label}>Team</label>
              <input id="fa-team" className={input} value={card.team} maxLength={30} placeholder="e.g. Penthouse Racing" onChange={(e) => set("team", e.target.value)} />
            </div>
          </div>
        </section>

        {/* Stats */}
        <section className={panel} aria-label="Card stats">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-black">Stats {validStats && "· "+statTotal(card.stats)+"/100"}</h2>
            <button type="button" className="min-h-10 rounded-lg bg-zinc-100 px-3 text-xs font-bold dark:bg-zinc-800" onClick={()=>{setAutoStats(true);set("stats",rollStatsForTier(card.tier, Math.random))}}>Roll {tier.label} stats</button>
          </div>
          <p className="text-xs text-zinc-500">{!validStats ? "Enter 1–25 for each stat or roll a set for this tier." : tierFromStats(card.stats)===card.tier ? "Stats match this tier." : "This total normally belongs to "+tierInfo(tierFromStats(card.stats)).label+". Roll again to match your tier."}</p>
          <div className="grid grid-cols-4 gap-2">
            {(
              [
                ["drift", "Drift"],
                ["accel", "Accel"],
                ["grip", "Grip"],
                ["steer", "Steer"],
              ] as const
            ).map(([key, text]) => (
              <div key={key}>
                <label htmlFor={`fa-stat-${key}`} className={label}>{text}</label>
                <input
                  id={`fa-stat-${key}`}
                  className={`${input} text-center`}
                  value={card.stats[key]}
                  maxLength={3}
                  inputMode="numeric"
                  placeholder="–"
                  onChange={(e) => {setAutoStats(false); setStat(key, e.target.value)}}
                />
              </div>
            ))}
          </div>
        </section>

          </div>
        </div>
        <div hidden={section!=="Artwork"}>
        {/* Image */}
        <section className={panel} aria-label="Card image">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">Image</h2>
            <div className="flex rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800" role="tablist">
              {(["ai", "upload"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={imageTab === t}
                  onClick={() => setImageTab(t)}
                  className={`min-h-9 rounded-md px-3 text-xs font-bold transition-colors ${
                    imageTab === t ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-100" : "text-zinc-500 dark:text-zinc-400"
                  }`}
                >
                  {t === "ai" ? "AI art" : "Upload"}
                </button>
              ))}
            </div>
          </div>

          {imageTab === "upload" && (
            <ImageUploader
              maxFiles={1}
              label="Upload card image"
              initialUrls={card.imageUrl ? [card.imageUrl] : []}
              key={revision}
              onUploadComplete={(urls) => {if (revision===version.current) applyImage(urls[0] ?? "")}}
            />
          )}

          {/* Always mounted (just hidden) so the session list survives switching tabs. */}
          <div hidden={imageTab !== "ai"}>
            <AiArtPanel
              key={revision}
              sourcePhoto={sourcePhoto}
              auto={{ applyStyle: preset => setCard(c=>({...c,...frameFieldsFor(preset.frame)})), label: tier.label, hint: tier.hint, buildPrompt: (styleIds) => tierArtPrompt(card.tier, styleIds) }}
              aspectRatio="3:4"
              thumbClass="aspect-[3/4]"
              currentImageUrl={card.imageUrl}
              onUseImage={url=>{if (revision===version.current) applyImage(url)}}
              storageKey="card-maker:full-art"
              idPrefix="full-art"
              footnote="Uses Gemini. The result is portrait 3:4, the closest ratio it offers to the 63 × 88 card, and fills the whole card. Keep the car in the middle; the edges can trim a little."
            />
          </div>

          {card.imageUrl && (
            <div className="space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Move and zoom the picture on the card preview: drag it, then scroll or pinch to zoom. On a phone, switch on
                &ldquo;Move &amp; zoom&rdquo; under the preview first.
              </p>
              <button
                type="button"
                onClick={() => setCard((c) => ({ ...c, imageZoom: 100, imageX: 50, imageY: 50 }))}
                className="mr-4 min-h-10 text-sm font-bold text-amber-600 hover:underline dark:text-amber-400"
              >
                Reset position
              </button>
              <button
                type="button"
                onClick={() => setCard((c) => ({ ...c, imageUrl: "", imageZoom: 100, imageX: 50, imageY: 50 }))}
                className="min-h-10 text-sm font-bold text-red-600 hover:underline dark:text-red-400"
              >
                Remove image
              </button>
            </div>
          )}
        </section>

        </div>
        <div hidden={section!=="Frame"}>
        {/* Custom Card Styling (Admin Override) */}
        <section className={panel} aria-label="Custom Card Styling">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">Colours & effects</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Customize border color, stat labels/values, and bottom stats bar. Standard auto-generated cards keep standard tier styling.
              </p>
            </div>
            {(card.customBorderColor ||
              card.customStatLabelColor ||
              card.customStatValueColor ||
              card.customBottomBarBgColor ||
              card.customBottomBarBorderColor ||
              card.customMotion || card.customFrameEffect ||
              card.customFlameColor ||
              card.customOverlayColor) && (
              <button
                type="button"
                onClick={() =>
                  setCard((c) => ({
                    ...c,
                    customBorderColor: undefined,
                    customStatLabelColor: undefined,
                    customStatValueColor: undefined,
                    customBottomBarBgColor: undefined,
                    customBottomBarBorderColor: undefined,
                    customMotion: undefined,
                    customFrameEffect: undefined,
                    customFrameShine: undefined,
                    customFlameColor: undefined,
                    customOverlayColor: undefined,
                    customOverlayOpacity: undefined,
                  }))
                }
                className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-600 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-900/60"
              >
                Clear All Custom
              </button>
            )}
          </div>

          <MotionControls card={card} onChange={customMotion=>setCard(c=>({...c, customMotion}))}/>
          <div className="space-y-3 pt-1">
            <ColorSettingRow
              label="Card Border Color"
              value={card.customBorderColor}
              placeholder="e.g. #00f0ff or #ff007f (default: tier palette)"
              fallbackColor={tier.palette.accent}
              presets={BORDER_PRESETS}
              onChange={(val) => set("customBorderColor", val)}
            />

            <ColorSettingRow
              label="Stats Label Color (DRIFT, ACCEL, GRIP, STEER)"
              value={card.customStatLabelColor}
              placeholder="e.g. #39ff14 (default: tier accent)"
              fallbackColor={tier.palette.accent}
              presets={STAT_LABEL_PRESETS}
              onChange={(val) => set("customStatLabelColor", val)}
            />

            <ColorSettingRow
              label="Stats Value Color (Numbers & Score)"
              value={card.customStatValueColor}
              placeholder="e.g. #ffffff (default: pale tier metal)"
              fallbackColor="#ffffff"
              presets={STAT_VALUE_PRESETS}
              onChange={(val) => set("customStatValueColor", val)}
            />

            <ColorSettingRow
              label="Bottom Box Background"
              value={card.customBottomBarBgColor}
              placeholder="e.g. rgba(0,0,0,0.55) or #09090b"
              fallbackColor="#09090b"
              presets={BOTTOM_BG_PRESETS}
              onChange={(val) => set("customBottomBarBgColor", val)}
            />

            <ColorSettingRow
              label="Bottom Box Border"
              value={card.customBottomBarBorderColor}
              placeholder="e.g. #00f0ff (default: matches card border)"
              fallbackColor={card.customBorderColor || tier.palette.accent}
              presets={BOTTOM_BORDER_PRESETS}
              onChange={(val) => set("customBottomBarBorderColor", val)}
            />

            {/* Frame effect: show the Mythic flames or the Legend rainbow on any rarity, optionally in your own flame colour. */}
            <div className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
              <div>
                <label htmlFor="fa-frame-effect" className="mb-1 block text-xs font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  Frame effect
                </label>
                <select
                  id="fa-frame-effect"
                  value={card.customFrameEffect ?? ""}
                  onChange={(e) => {
                    const value = e.target.value;
                    setCard((c) => ({
                      ...c,
                      customFrameEffect: value === "" ? undefined : (value as FrameEffect),
                      customFrameShine: value === "" ? undefined : c.customFrameShine,
                      customFlameColor: value === "flames" ? c.customFlameColor : undefined,
                    }));
                  }}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="">This rarity&apos;s own (default)</option>
                  <option value="none">No effect</option>
                  <option value="flames">Flames (Mythic fire)</option>
                  <option value="prismatic">Prismatic (Legend rainbow)</option>
                  {ANIMATED_BORDERS.map(({value, label}) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              {card.customFrameEffect === "flames" && (
                <ColorSettingRow
                  label="Flame colour"
                  value={card.customFlameColor}
                  placeholder="e.g. #000000 for black fire (blank keeps the fire colours)"
                  fallbackColor="#000000"
                  presets={BORDER_PRESETS}
                  onChange={(val) => set("customFlameColor", val)}
                />
              )}
              {card.customFrameEffect && (
                <label className="flex items-center gap-2 text-sm font-bold text-zinc-800 dark:text-zinc-100">
                  <input
                    type="checkbox"
                    checked={card.customFrameShine ?? (card.tier === "legend" || card.tier === "mythic")}
                    onChange={(e) => set("customFrameShine", e.target.checked)}
                  />
                  Glint and sparkles over the picture
                </label>
              )}
            </div>

            {/* Overlay: a soft wash of colour over the picture, to tie the art to the card's colours. */}
            <div className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
              <ColorSettingRow
                label="Picture overlay colour"
                value={card.customOverlayColor}
                placeholder="e.g. #9be7a5 for a light green wash (blank for none)"
                fallbackColor="#9be7a5"
                presets={BORDER_PRESETS}
                onChange={(val) =>
                  setCard((c) => ({
                    ...c,
                    customOverlayColor: val,
                    customOverlayOpacity: val ? (c.customOverlayOpacity ?? 25) : undefined,
                  }))
                }
              />
              <div>
                <label htmlFor="fa-overlay-strength" className="mb-1 flex items-center justify-between text-xs font-bold text-zinc-700 dark:text-zinc-200">
                  <span>Overlay strength</span>
                  <span className="tabular-nums">{card.customOverlayOpacity ?? 25}%</span>
                </label>
                <input
                  id="fa-overlay-strength"
                  type="range"
                  min={1}
                  max={100}
                  step={1}
                  value={card.customOverlayOpacity ?? 25}
                  disabled={!card.customOverlayColor}
                  onChange={(e) => set("customOverlayOpacity", Number(e.target.value))}
                  className="h-8 w-full cursor-pointer"
                />
              </div>
            </div>
          </div>
        </section>

        </div>
        {section==="Finish" && <section className={panel}>
          <h2 className="text-lg font-black">{card.name || "Untitled card"}</h2>
          <p className="text-sm">{tier.label} · {validStats ? statTotal(card.stats)+"/100" : "Stats incomplete"} · {card.driver || "Driver not set"}</p>
          {(!card.imageUrl || !card.name.trim()) && <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">A name and picture are needed to add this card to a pack.</p>}
          <button type="button" className="min-h-12 w-full rounded-xl bg-amber-500 px-4 text-sm font-black text-black disabled:opacity-50" disabled={pending || !card.name.trim() || !card.imageUrl} onClick={()=>card.id && !changed ? router.push(packUrl(card.id)) : save(false,false,true)}>
            {card.id && !changed ? "Add to pack →" : "Save & choose pack →"}
          </button>
          <p className="text-xs text-zinc-500">Choose a pack and review the odds before saving it. {card.id && changed && "This updates the existing print. Choose Save as new card to keep both."}</p>
          <details className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3">
            <summary className="cursor-pointer text-sm font-black">Legacy bonus drops · Optional</summary>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Configure this card for packs that use the shared bonus list. To choose a specific pack, use Add to pack above.
            </p>
            <label htmlFor="fa-odds" className={label}>
              Odds weight (1 to 100)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="fa-odds"
                className={`${input} w-24`}
                value={weightText}
                inputMode="numeric"
                maxLength={3}
                onChange={(e) => setWeightText(e.target.value.replace(/\D/g, ""))}
              />
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Bigger number = shows up more often than your other pullable cards.
                {Object.keys(featured).length > 0 ? ` Currently ${Object.keys(featured).length} pullable.` : ""}
              </p>
            </div>

            {card.id && isPullable && !pictureChanged ? (
              <>
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  This card is pullable: weight {featured[card.id]}, {Math.round((featured[card.id] / featuredTotal) * 100)}% of bonus drops.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setPullable(true)} disabled={pending} className={`${outlineButton} disabled:opacity-50`}>
                    Update odds
                  </button>
                  <button type="button" onClick={() => setPullable(false)} disabled={pending} className={`${outlineButton} disabled:opacity-50`}>
                    Remove
                  </button>
                </div>
                <button type="button" onClick={startNew} disabled={pending} className={`${outlineButton} w-full disabled:opacity-50`}>
                  Make another card
                </button>
              </>
            ) : card.id && !pictureChanged ? (
              <button type="button" onClick={() => setPullable(true)} disabled={pending || !card.imageUrl} className={`${outlineButton} w-full disabled:opacity-50`}>
                Add this card to pullable cards
              </button>
            ) : (
              <>
                {pictureChanged && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">The picture has changed, so this will be a new card. The earlier one stays as it was.</p>
                )}
                <button
                  type="button"
                  onClick={() => save(true, true)}
                  disabled={pending || !card.imageUrl || !card.name.trim()}
                  className={`${outlineButton} w-full disabled:opacity-50`}
                >
                  Save as new card and add to pullable cards
                </button>
              </>
            )}
          </details>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setPrintMode("single")} className={outlineButton}>
              Print card
            </button>
            <button type="button" onClick={() => setPrintMode("sheet")} className={outlineButton}>
              Print sheet of 9
            </button>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Prints at 63 × 88 mm on A4. In the print dialog, set scale to 100% and turn on
            background graphics. Choose &ldquo;Save as PDF&rdquo; to keep a file.
          </p>
          {card.id && (
            <button type="button" onClick={startNew} className="min-h-10 w-full rounded-lg text-sm font-bold text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
              Start a new card
            </button>
          )}

        </section>}
        {section!=="Finish" && <button className="min-h-12 w-full rounded-xl bg-zinc-900 px-4 text-sm font-bold text-white dark:bg-white dark:text-zinc-950" type="button" onClick={()=>go(sections[sections.indexOf(section)+1])}>Next · {sections[sections.indexOf(section)+1]} →</button>}
      </div>
      </div>
      </div>
      {section==="Library" && <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <input aria-label="Search saved cards" type="search" className={input+" min-w-0 flex-1"} value={query} onChange={e=>search(e.target.value)} placeholder="Search car, driver, chassis or tier"/>
          <button type="button" className={outlineButton+" px-3 aria-pressed:bg-amber-500/20"} aria-pressed={bonusOnly} onClick={()=>filterBonus(!bonusOnly)}>Bonus only</button>
          <button type="button" className="rounded-xl bg-amber-500 px-4 text-sm font-bold text-black" onClick={startNew}>New card</button>
        </div>
        {message && <p role="status" className="text-sm">{message.text}</p>}
        {/* Saved cards */}
        <section className={panel} aria-label="Saved full art cards">
          <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">Saved car cards ({filtered.length})</h2>
          {filtered.length === 0 ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">No cards found. Try a different search or save a new card.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {filtered.map((c) => (
                <li key={c.id} className={`space-y-2 rounded-xl border p-2 ${c.id === card.id ? "border-amber-500" : "border-zinc-200 dark:border-zinc-800"}`}>
                  <button
                    type="button"
                    onClick={() => openCard(c)}
                    className="block w-full"
                    aria-label={`Edit ${c.name}`}
                  >
                    <FullArtCard card={c} />
                  </button>
                  <p className="truncate text-center text-xs font-bold text-zinc-700 dark:text-zinc-200">
                    {c.name}
                    {c.id && featured[c.id] ? " ★" : ""}
                  </p>
                  <p className="truncate text-center text-xs text-zinc-500">{tierInfo(c.tier).label} · {c.driver || c.id?.slice(0,8)} {c.id && featured[c.id] ? "· Weight "+featured[c.id] : ""}</p>
                  {c.id && c.imageUrl && <Link href={packUrl(c.id)} className="flex min-h-10 items-center justify-center rounded-lg bg-amber-400 text-xs font-black text-black">Add to pack →</Link>}
                  <button type="button" onClick={() => remove(c)} disabled={pending} className="min-h-9 w-full rounded-lg text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/30">
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>}
    </div>
  );
}
