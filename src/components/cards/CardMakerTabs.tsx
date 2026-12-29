"use client";

import { useState } from "react";
import { CardMaker } from "@/components/cards/CardMaker";
import { FullArtCardMaker } from "@/components/cards/FullArtCardMaker";
import Link from "next/link";
import { TcgClashCardsAdmin } from "@/tcg/components/TcgClashCardsAdmin";
import { TcgChallengesAdmin } from "@/tcg/components/TcgChallengesAdmin";
import type { CardData } from "@/lib/card-maker";
import type { FullArtCardData } from "@/lib/full-art-card";
import {
  CREW_CARD_SET,
  DEBUFF_CARD_SET,
  UK_TRACK_CARD_SET,
} from "@/lib/crew-cards";
import type { ClashGameCardsConfig } from "@/tcg/storage";

export type CardMakerTabKind =
  "full-art" | "clash-cards" | "challenges" | "original";

const TABS: Array<{ id: CardMakerTabKind; label: string; hint: string }> = [
  {
    id: "full-art",
    label: "Car cards",
    hint: "Create and edit full-art cards",
  },
  {
    id: "clash-cards",
    label: "Crew & tactics",
    hint: "Crew, debuffs and tracks",
  },
  {
    id: "challenges",
    label: "Challenges",
    hint: "Rules, cups and rewards",
  },
  {
    id: "original",
    label: "Classic cards",
    hint: "Original layout and colours",
  },
];

/**
 * Top-level switch between the card designs and the TCG Pack Manager.
 * Panels stay mounted (the inactive ones are hidden) so switching tabs never loses work in progress.
 */
export function CardMakerTabs({
  initialTab = "full-art",
  openLibrary = false,
  initialFullArtSaved,
  initialOriginalSaved,
  initialFeatured = {},
  initialClashCardsConfig = {
    crewCards: CREW_CARD_SET,
    debuffCards: DEBUFF_CARD_SET,
    trackCards: UK_TRACK_CARD_SET,
  },
}: {
  initialTab?: CardMakerTabKind;
  openLibrary?: boolean;
  initialFullArtSaved: FullArtCardData[];
  initialOriginalSaved: CardData[];
  /** Saved full art card id -> odds weight, for the cards that can be pulled from packs. */
  initialFeatured?: Record<string, number>;
  initialClashCardsConfig?: ClashGameCardsConfig;
}) {
  const [kind, setKind] = useState<CardMakerTabKind>(initialTab);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div
          role="tablist"
          aria-label="Card maker and store tabs"
          className="grid flex-1 grid-cols-2 gap-1 rounded-2xl bg-zinc-100 p-1.5 dark:bg-zinc-800 sm:grid-cols-4"
        >
          {TABS.map((t) => {
            const active = kind === t.id;
            return (
              <button
                key={t.id}
                id={`card-kind-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`card-kind-panel-${t.id}`}
                onClick={() => setKind(t.id)}
                className={`min-h-14 rounded-xl px-3 py-2 text-left transition-colors ${
                  active
                    ? "bg-white shadow-sm dark:bg-zinc-700"
                    : "hover:bg-white/60 dark:hover:bg-zinc-700/50"
                }`}
              >
                <span
                  className={`block text-sm font-black ${
                    active
                      ? "text-zinc-900 dark:text-zinc-100"
                      : "text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  {t.label}
                </span>
                <span className="hidden text-xs font-medium text-zinc-500 dark:text-zinc-400 sm:block">
                  {t.hint}
                </span>
              </button>
            );
          })}
        </div>
        <Link
          href="/admin/driftclash/packs"
          className="flex min-h-11 items-center justify-center rounded-xl bg-zinc-900 px-5 text-sm font-black text-white dark:bg-white dark:text-zinc-950"
        >
          Pack maker →
        </Link>
      </div>

      <div
        role="tabpanel"
        id="card-kind-panel-full-art"
        aria-labelledby="card-kind-tab-full-art"
        hidden={kind !== "full-art"}
      >
        <FullArtCardMaker
          initialSaved={initialFullArtSaved}
          initialFeatured={initialFeatured}
          openLibrary={openLibrary}
        />
      </div>

      <div
        role="tabpanel"
        id="card-kind-panel-clash-cards"
        aria-labelledby="card-kind-tab-clash-cards"
        hidden={kind !== "clash-cards"}
      >
        <TcgClashCardsAdmin initialConfig={initialClashCardsConfig} />
      </div>

      <div
        role="tabpanel"
        id="card-kind-panel-challenges"
        aria-labelledby="card-kind-tab-challenges"
        hidden={kind !== "challenges"}
      >
        <TcgChallengesAdmin />
      </div>

      <div
        role="tabpanel"
        id="card-kind-panel-original"
        aria-labelledby="card-kind-tab-original"
        hidden={kind !== "original"}
      >
        <CardMaker initialSaved={initialOriginalSaved} />
      </div>
    </div>
  );
}
