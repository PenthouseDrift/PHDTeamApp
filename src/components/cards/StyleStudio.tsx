"use client";

import { useState } from "react";
import { animePresets, artPresets } from "@/lib/art-presets";
import {
  backgrounds,
  foregrounds,
  reveals,
  cleanMotion,
  type CardMotion,
} from "@/lib/card-motion";
import { styleToPreviewCard, type PackStyle } from "@/lib/pack-styles";
import type { FullArtCardData } from "@/lib/full-art-card";
import { FullArtCard } from "./FullArtCard";
import { PackOpening } from "../member-cards/PackOpening";
import ui from "./studio.module.css";

function TestPack({ card }: { card: FullArtCardData }) {
  const [playing, play] = useState(false);
  const [run, replay] = useState(0);
  const sample = {
    ...card,
    id: "studio-preview",
    userId: "preview",
    createdAt: 0,
    styleIds: [],
    kept: false,
    rerolled: false,
  };
  return (
    <>
      <button type="button" className={ui.test} onClick={() => play(!playing)}>
        {playing ? "Close preview" : "Preview pack opening"}
      </button>
      {playing && (
        <div className={ui.pack}>
          <PackOpening
            key={run}
            ready
            chooseWrapper={false}
            card={sample}
            cover={{
              variant: "custom",
              name: card.name || "Studio",
              cardsLabel: "1 CARD",
              heroCard: sample,
            }}
            onRevealed={() => {}}
          />
          <button
            type="button"
            className={ui.test}
            onClick={() => replay(run + 1)}
          >
            Reset pack
          </button>
        </div>
      )}
    </>
  );
}

export function StyleStudio({
  apply,
  label,
}: {
  apply: (style: PackStyle) => void;
  label: string;
}) {
  const [anime, setAnime] = useState(true);
  const styles = anime
    ? animePresets
    : artPresets.filter((p) => !animePresets.includes(p));
  const [choice, select] = useState(0);
  const [tier, setTier] = useState<"legend" | "mythic">("legend");
  const preset = styles[choice];
  const sample = styleToPreviewCard(preset, tier);
  const value = tier === "mythic" ? "25" : "23";
  sample.stats = { drift: value, accel: value, grip: value, steer: value };
  const [applied, setApplied] = useState("");
  return (
    <section className={ui.studio} aria-label="Animated art presets">
      <h3>Animated art presets</h3>
      <div className={ui.tiers} role="group" aria-label="Art series">
        {[true, false].map((mode) => (
          <button
            key={String(mode)}
            type="button"
            aria-pressed={mode === anime}
            onClick={() => {
              setAnime(mode);
              select(0);
              setApplied("");
            }}
          >
            {mode ? "Japanese anime" : "Street & print"}
          </button>
        ))}
      </div>
      <div className={ui.choices}>
        {styles.map((p, i) => (
          <button
            type="button"
            key={p.id}
            aria-pressed={choice === i}
            onClick={() => {
              select(i);
              setApplied("");
            }}
          >
            <span
              style={{ backgroundImage: "url(" + p.sampleImageUrl + ")" }}
            />
            {p.name}
          </button>
        ))}
      </div>
      <div className={ui.layout}>
        <div className={ui.print}>
          <FullArtCard card={sample} />
        </div>
        <div className={ui.copy}>
          <h4>{preset.name}</h4>
          <p>{preset.description}</p>
          <div className={ui.tiers}>
            {(["legend", "mythic"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tier === t}
                onClick={() => setTier(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={ui.apply}
            onClick={() => {
              apply(preset);
              setApplied(preset.name);
            }}
          >
            {label}
          </button>
        </div>
      </div>
      <div role="status">{applied && applied + " applied to draft"}</div>
      <details>
        <summary>View prompt</summary>
        <p>{preset.prompt}</p>
      </details>
      <TestPack key={preset.id + tier} card={sample} />
      <small>
        Sample artwork only. Previewing uses no credits and leaves your card and
        pack odds unchanged.
      </small>
    </section>
  );
}

export function MotionControls({
  card,
  onChange,
}: {
  card: FullArtCardData;
  onChange: (value?: CardMotion) => void;
}) {
  const motion = card.customMotion;
  const controls = [
    ["background", "Background", backgrounds],
    ["foreground", "Foreground", foregrounds],
    ["reveal", "Pack reveal", reveals],
  ] as const;
  return (
    <div className={ui.controls}>
      <strong>Card animations</strong>
      {controls.map(([key, label, options]) => (
        <label key={key}>
          {label}
          <select
            value={motion?.[key] ?? ""}
            onChange={(e) =>
              onChange(cleanMotion({ ...motion, [key]: e.target.value }))
            }
          >
            <option value="">{key === "reveal" ? "Automatic" : "Off"}</option>
            {Object.entries(options).map(([value, name]) => (
              <option value={value} key={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ))}
      <small>
        Gold, Legend and Mythic cars get a pack reveal. Bronze and Silver use
        the standard flip.
      </small>
      {card.imageUrl && (
        <TestPack
          key={JSON.stringify(motion) + card.tier + card.imageUrl}
          card={card}
        />
      )}
    </div>
  );
}
