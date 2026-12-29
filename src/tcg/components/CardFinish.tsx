"use client";
import { useState } from "react";
import type { MemberCard } from "@/lib/card-roll";
import { saveFinish } from "../finish-actions";
import { canFinish, samePrint, type Finish } from "../card-finish";

export function CardFinish({
  card,
  cards,
  update,
}: {
  card: MemberCard;
  cards: MemberCard[];
  update: (c: MemberCard) => void;
}) {
  const copy = cards.find((c) => samePrint(card, c));
  const [frame, setFrame] = useState<Finish["frame"]>(card.raceFinish?.frame ?? "factory");
  const [number, setNumber] = useState(card.raceFinish?.number ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <details className="rounded-xl border border-zinc-700 bg-zinc-900 p-3 text-xs text-zinc-200">
      <summary className="cursor-pointer text-sm font-bold">Race number &amp; frame</summary>
      <p className="my-2">
        Foil unlocks with a second copy of this set card or 5 races. Flames unlock at 15 races. You keep both cards. The
        finish stays with this car when traded.
      </p>
      <div className="mb-2 grid grid-cols-3 gap-1">
        {(["factory", "foil", "fire"] as const).map((item) => (
          <button
            key={item}
            type="button"
            disabled={busy || (!canFinish(card, item, copy) && card.raceFinish?.frame !== item)}
            className="min-h-11 rounded-lg border border-white/20 font-bold capitalize disabled:opacity-40 aria-pressed:bg-cyan-300 aria-pressed:text-black"
            aria-pressed={frame === item}
            onClick={() => {
              setFrame(item);
              setMessage("");
            }}
          >
            {item === "fire" ? "Flames" : item}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <label className="flex flex-1 items-center gap-1">
          Race no.
          <input
            aria-label="Race number"
            inputMode="numeric"
            maxLength={3}
            placeholder="000"
            value={number}
            disabled={busy}
            onChange={(e) => {
              setNumber(e.target.value.replace(/[^0-9]/g, ""));
              setMessage("");
            }}
            className="min-h-11 w-16 rounded-md bg-white text-center font-mono text-lg font-black text-black"
          />
        </label>
        <button
          type="button"
          className="min-h-11 rounded-lg bg-amber-400 px-3 font-bold text-black"
          disabled={busy || !!card.listedPrice}
          onClick={async () => {
            setBusy(true);
            try {
              const res = await saveFinish(card.id, { frame, number }, frame === "foil" ? copy?.id : undefined);
              if (res.success) {
                update({ ...card, raceFinish: res.data });
                setMessage("Finish applied.");
              } else setMessage(res.error);
            } catch {
              setMessage("Could not save this finish. Try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : card.listedPrice ? "Listed" : "Apply"}
        </button>
      </div>
      <p role="status">{message}</p>
    </details>
  );
}
