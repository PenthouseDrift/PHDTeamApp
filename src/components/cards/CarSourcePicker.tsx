"use client";

import { useRef, useState } from "react";
import { listCardSources } from "@/actions/admin/card-sources";
import {
  sourceDraft,
  type CarSource,
  type SourceKind,
} from "@/lib/card-source";
import type { FullArtCardData } from "@/lib/full-art-card";

const choices = [
  ["specs", "Spec sheets"],
  ["registrations", "Registrations"],
  ["garage", "My garage"],
] as const;

export function CarSourcePicker({
  onPick,
  onUpload,
  disabled,
}: {
  onPick: (card: FullArtCardData) => boolean;
  onUpload: () => void;
  disabled: boolean;
}) {
  const [kind, choose] = useState<SourceKind>();
  const [cars, setCars] = useState<CarSource[]>();
  const [error, setError] = useState("");
  const [query, search] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [car, select] = useState<CarSource>();
  const request = useRef(0);

  async function load(next: SourceKind) {
    const id = ++request.current;
    choose(next);
    setCars(undefined);
    setError("");
    search("");
    select(undefined);
    try {
      const res = await listCardSources(next);
      if (id !== request.current) return;
      if (!res.success) return setError(res.error);
      setCars(res.data.cars);
      setTruncated(res.data.truncated);
    } catch {
      if (id === request.current)
        setError("Could not load photos. Choose the source again to retry.");
    }
  }

  const filtered = cars?.filter((c) =>
    [c.name, c.ability, c.driver, c.team]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <section
      aria-label="Choose an original car photo"
      className="space-y-4 rounded-2xl bg-zinc-950 p-4 text-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-black">Start from an original photo</h2>
        <button
          type="button"
          onClick={onUpload}
          className="min-h-10 rounded-lg border border-white/30 px-3 text-xs font-bold"
        >
          Upload my own →
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/10 p-1">
        {choices.map(([value, text]) => (
          <button
            type="button"
            key={value}
            aria-pressed={kind === value}
            onClick={() => load(value)}
            className="min-h-11 rounded-lg px-1 text-xs font-bold aria-pressed:bg-amber-400 aria-pressed:text-black"
          >
            {text}
          </button>
        ))}
      </div>
      <p className="text-xs text-zinc-300">
        {!kind
          ? "Choose a source to fill in the car, driver and parts, or enter the details below."
          : kind === "registrations"
            ? "Only registrations with game consent and a usable car photo are included."
            : kind === "garage"
              ? "Use one of your own uploaded garage photos."
              : "Browse members’ saved setups with original photos."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}
      {kind && !cars && !error && (
        <p role="status" className="text-sm">
          Loading cars…
        </p>
      )}
      {filtered && !car && (
        <>
          <input
            type="search"
            aria-label="Find a car"
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="Search car, chassis, driver or team"
            className="w-full rounded-lg border border-zinc-600 bg-zinc-900 p-3 text-sm"
          />
          {truncated && (
            <p className="text-xs text-amber-300">
              Showing the latest {cars?.length} photos.
            </p>
          )}
          {filtered.length === 0 && (
            <p className="text-sm">
              No cars found. Try a different source or search.
            </p>
          )}
          <div className="grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2">
            {filtered.map((row, i) => (
              <button
                type="button"
                key={i}
                onClick={() => select(row)}
                className="flex min-w-0 items-center gap-3 rounded-xl bg-zinc-800 p-2 text-left hover:bg-zinc-700"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={row.photos[0]}
                  loading="lazy"
                  alt=""
                  className="h-16 w-16 rounded-lg object-cover"
                />
                <span className="min-w-0">
                  <strong className="block truncate text-sm">{row.name}</strong>
                  <span className="block truncate text-xs text-zinc-300">
                    {[row.driver, row.ability].filter(Boolean).join(" · ")}
                  </span>
                  <span className="text-xs text-amber-300">
                    {row.photos.length}{" "}
                    {row.photos.length === 1 ? "photo" : "photos"}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      {car && (
        <>
          <button
            type="button"
            className="text-xs font-bold text-amber-300"
            onClick={() => select(undefined)}
          >
            ← Car list
          </button>
          <p className="font-bold">
            {car.name} · {car.driver}
          </p>
          <p className="text-xs text-zinc-300">
            Select an original to start a new draft. Keep the photo or use it as
            a reference for AI art.
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {car.photos.map((url, i) => (
              <button
                key={url}
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (onPick(sourceDraft(car, url))) {
                    choose(undefined);
                    setCars(undefined);
                    select(undefined);
                  }
                }}
                className="overflow-hidden rounded-lg bg-white/10 text-xs font-bold hover:bg-amber-500 hover:text-black"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt=""
                  className="aspect-[4/3] w-full object-cover"
                />
                <span className="block p-2">Use photo {i + 1}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
