"use client";

/**
 * Drift Run: drive one of your car cards round a short 3D arena. Hold the target angle through the corners, get the tail close
 * to the wall at the clipping points, and reach each checkpoint before the clock runs out. Runs pay Drift XP, D-Credits (for
 * performance parts) and car XP (which levels the car and opens its garage options), and go on the leaderboard.
 *
 * The server owns all of it (src/tcg/drift/actions.ts): it picks the track, works out the car, takes the run's repair unit,
 * replays the recorded inputs to get the real score, and pays out. This screen plays the run and shows the results.
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { cardKind, type MemberCard } from "@/lib/card-roll";
import { FULL_ART_TIERS } from "@/lib/full-art-card";
import { isCarBroken } from "@/lib/mechanical-faults";
import { getCardPower, getNormalizedCardStats } from "@/tcg/progression";
import { buzz } from "@/tcg/ui/feedback";
import type { CarInput } from "@/tcg/drift/physics";
import { dCreditsFor, type Grade, type RunTotals } from "@/tcg/drift/sim";
import { ZONE_TOLERANCE_DEG, type Track } from "@/tcg/drift/track";
import { generateTrack, trackCode } from "@/tcg/drift/track-gen";
import { MAX_PART_LEVEL, NO_PARTS, type CarSetup, type DriftStats, type PartId, type PartLevels } from "@/tcg/drift/upgrades";
import { carLevel, carXpFor, cleanBuild, type CarBuild, type SlotId } from "@/tcg/drift/cosmetics";
import { DRIFT_WEAR_PER_RUN, EMPTY_PROGRESS, driftXp, packInputs, type CarProgress, type DriftPlayer } from "@/tcg/drift/progress";
import {
  buyDriftPartAction,
  finishDriftRunAction,
  loadDriftLobbyAction,
  saveDriftBuildAction,
  startDriftRunAction,
  type DriftRunResult,
} from "@/tcg/drift/actions";
import type { RushBoardData } from "@/tcg/minigames/rush-board";
import type { DriftLook } from "@/tcg/drift/scene";
import { favouritesFirst, useFavouriteCars } from "@/tcg/favourite-cars";
import { DriftCarViewer } from "./DriftCarViewer";
import { DriftGarage } from "./DriftGarage";
import { DriftRace } from "./DriftRace";
import { RushBoard } from "./RushBoard";
import { RushCarPicker, type RushCarOption } from "./RushCarPicker";
import { Burst, CountUp, GameStage, XpLine, stageBtnPrimary, stageBtnSecondary } from "./GameStage";

const PitGarageRepairModal = dynamic(() => import("@/components/member-cards/PitGarageRepairModal").then((m) => m.PitGarageRepairModal), {
  ssr: false,
});

const WEAR_PER_RUN = DRIFT_WEAR_PER_RUN;
const LAPS = 2;
const HOW_TO_KEY = (userId: string) => `phd:drift-howto-seen:v1:${userId}`;
/** The car used when a member has no car cards: middling at everything, no wear. */
const HOUSE_CAR_ID = "house-car";
const HOUSE_STATS: DriftStats = { drift: 10, accel: 10, grip: 10, steer: 10 };
const NO_PLAYER: DriftPlayer = { dCredits: 0, earned: 0, runs: 0, best: 0 };
/** How long after the last change in the garage the build is saved. */
const SAVE_BUILD_MS = 700;

const GRADE_LABEL: Record<Grade, string> = { perfect: "Perfect", great: "Great", good: "Good", ok: "OK", miss: "Miss" };

type Phase = "lobby" | "garage" | "race" | "done";

interface RunResult {
  totals: RunTotals;
  track: Track;
  seed: number;
  carId: string;
  /** Filled in once the server has checked the run (until then the numbers are this device's own). */
  server: DriftRunResult | null;
  saving: boolean;
  error: string | null;
}

const partsTotal = (p: PartLevels) => p.engine + p.tyres + p.angleKit + p.gyro;

function lookFor(card: MemberCard | null): DriftLook {
  const tier = FULL_ART_TIERS.find((t) => t.id === card?.tier) ?? FULL_ART_TIERS[0];
  return {
    body: tier.palette.accent,
    glow: tier.palette.glow,
    light: tier.palette.light,
    dark: tier.palette.dark,
    imageUrl: card?.imageUrl || null,
    driver: card?.driver || undefined,
    team: card?.team || undefined,
    name: card?.name ?? "PHD house car",
    seed: card?.id ?? "house-car",
  };
}

export function DriftRun({
  userId,
  cards,
  pCredits,
  onPCreditsChange,
  onBack,
  onCardsUpdated,
  onGameXp,
}: {
  userId: string;
  cards: MemberCard[];
  pCredits?: number;
  onPCreditsChange?: (pCredits: number) => void;
  onBack: () => void;
  /** Cards that changed (a car that wore down or was repaired) and cards that were used up (repair consumables). */
  onCardsUpdated?: (updated: MemberCard[], removedIds?: string[]) => void;
  /** The member's Drift XP total after a run. */
  onGameXp?: (total: number) => void;
}) {
  const [player, setPlayer] = useState<DriftPlayer>(NO_PLAYER);
  const [progress, setProgress] = useState<Record<string, CarProgress>>({});
  const [board, setBoard] = useState<RushBoardData | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [phase, setPhase] = useState<Phase>("lobby");
  const [pickedId, setPickedId] = useState("");
  const [repairing, setRepairing] = useState<MemberCard | null>(null);
  const [race, setRace] = useState<{ n: number; runId: string; setup: CarSetup; look: DriftLook; carId: string; track: Track; seed: number } | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  const [favourites, toggleFavourite] = useFavouriteCars(userId);
  // The car's worn card is handed to the rest of the app after the run, not at its start (that would make the countdown stutter).
  const pendingCar = useRef<MemberCard | null>(null);
  const flushCar = () => {
    const car = pendingCar.current;
    pendingCar.current = null;
    if (car) onCardsUpdated?.([car]);
  };
  // How to play: opens by itself the first time a member opens Drift Run on this device, and from the button after that.
  const [howTo, setHowTo] = useState(() => {
    try {
      return !window.localStorage.getItem(HOW_TO_KEY(userId));
    } catch {
      return false;
    }
  });
  const closeHowTo = () => {
    setHowTo(false);
    try {
      window.localStorage.setItem(HOW_TO_KEY(userId), "1");
    } catch {
      // Storage blocked: it just opens again next time.
    }
  };

  // The member's Drift Run numbers, every car's progress and the leaderboard, in one request.
  useEffect(() => {
    let cancelled = false;
    loadDriftLobbyAction()
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setPlayer(res.data.player);
          setProgress(res.data.cars);
          setBoard(res.data.board);
        } else setError(res.error);
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Couldn't load your garage. Check your connection and try again.");
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
      // Leaving in the middle of a run: the car still wore, so the rest of the app is told now.
      flushCar();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const progressOf = (id: string) => progress[id] ?? EMPTY_PROGRESS;

  const options: RushCarOption[] = useMemo(
    () =>
      favouritesFirst(
        cards
          .filter((c) => cardKind(c) === "car" && c.kept !== false && !c.archived)
          .map((card) => {
            const p = progress[card.id] ?? EMPTY_PROGRESS;
            return {
              card,
              // For sorting: the card's power (its tier and stats, so Mythics come first), then its Drift Run level and parts.
              bonus: getCardPower(card) * 10_000 + carLevel(p.xp) * 100 + partsTotal(p.parts),
              left: typeof card.battlesRemaining === "number" ? card.battlesRemaining : typeof card.maxBattles === "number" ? card.maxBattles : null,
              max: typeof card.maxBattles === "number" ? card.maxBattles : null,
              broken: isCarBroken(card),
            };
          })
          // Strongest card first, whether or not it needs a repair, so the order never jumps about. Favourites go first of all.
          .sort((a, b) => b.bonus - a.bonus || a.card.name.localeCompare(b.card.name)),
        favourites
      ),
    [cards, progress, favourites]
  );

  // The car on show: the one tapped (even if it needs a repair, so it can be previewed and repaired from here), else the best
  // car that is ready.
  const selected = options.find((o) => o.card.id === pickedId) ?? options.find((o) => !o.broken) ?? options[0] ?? null;
  const usingHouseCar = options.length === 0;
  const needsRepair = !!selected?.broken;
  const allBroken = options.length > 0 && options.every((o) => o.broken);
  const repairSelected = () => {
    if (selected) setRepairing(selected.card);
  };
  const carId = usingHouseCar ? HOUSE_CAR_ID : (selected?.card.id ?? "");
  const stats: DriftStats = selected ? getNormalizedCardStats(selected.card) : HOUSE_STATS;
  const carProgress = progressOf(carId);
  const parts = carProgress.parts ?? NO_PARTS;
  const carXp = carProgress.xp;
  const level = carLevel(carXp);
  const build = useMemo(() => cleanBuild(carProgress.build, level, []), [carProgress.build, level]);
  const selectedCard = selected?.card ?? null;
  const baseLook = useMemo(() => lookFor(selectedCard), [selectedCard]);
  // The lobby preview: this car with its build fitted.
  const previewLook = useMemo(() => ({ ...baseLook, build }), [baseLook, build]);
  const best = player.best;
  const lastRun = !!selected && selected.left !== null && selected.left <= WEAR_PER_RUN;
  // After a run: whether the car just raced is now broken (then "New track" would quietly switch cars, so it isn't offered).
  const usedOption = result ? options.find((o) => o.card.id === result.carId) : undefined;
  const usedWorn = !!usedOption && usedOption.broken;

  const start = async () => {
    if (starting || !loaded) return;
    if (!usingHouseCar && (!selected || selected.broken)) return;
    const card = selected?.card ?? null;
    const raceCarId = carId;
    const raceLook = { ...lookFor(card), build };
    setError(null);
    setStarting(true);
    flushCar();
    try {
      const res = await startDriftRunAction({ carId: usingHouseCar ? null : raceCarId });
      if (!res.success) {
        setError(res.error);
        return;
      }
      // The car has used its repair unit; the rest of the app is told once the run is over.
      pendingCar.current = res.data.car;
      setResult(null);
      setRace({
        n: (race?.n ?? 0) + 1,
        runId: res.data.runId,
        setup: res.data.setup,
        look: raceLook,
        carId: raceCarId,
        track: generateTrack(res.data.seed),
        seed: res.data.seed,
      });
      setPhase("race");
      buzz(10);
    } catch {
      setError("Couldn't start the run. Check your connection and try again.");
    } finally {
      setStarting(false);
    }
  };

  const finish = async (totals: RunTotals, inputs: CarInput[]) => {
    if (!race) return;
    const done = race;
    // The results show straight away with this device's numbers; the server's checked numbers replace them a moment later.
    setResult({ totals, track: done.track, seed: done.seed, carId: done.carId, server: null, saving: true, error: null });
    if (done.carId !== HOUSE_CAR_ID) setPickedId(done.carId);
    setPhase("done");
    setTimeout(flushCar, 400);
    try {
      const res = await finishDriftRunAction({ runId: done.runId, inputs: packInputs(inputs), clientScore: totals.score });
      if (!res.success) {
        setResult((r) => (r ? { ...r, saving: false, error: res.error } : r));
        return;
      }
      const data = res.data;
      setPlayer(data.player);
      setProgress((p) => ({ ...p, [data.carId]: { ...data.progress, build: p[data.carId]?.build ?? data.progress.build } }));
      if (data.board) setBoard(data.board);
      if (data.gameXp !== null) onGameXp?.(data.gameXp);
      setResult((r) => (r ? { ...r, totals: data.totals, server: data, saving: false } : r));
    } catch {
      setResult((r) => (r ? { ...r, saving: false, error: "Couldn't save that run. Check your connection." } : r));
    }
  };

  const quit = () => {
    setRace(null);
    setPhase("lobby");
    flushCar();
  };

  // Garage changes show at once and are saved a moment after the last one (one request for a burst of taps).
  const buildTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const latestBuilds = useRef<Record<string, Partial<CarBuild>>>({});
  useEffect(() => {
    const timers = buildTimers.current;
    const pendingBuilds = latestBuilds.current;
    return () => {
      // Leaving the game: save anything still waiting.
      for (const [id, t] of Object.entries(timers)) {
        clearTimeout(t);
        const pending = pendingBuilds[id];
        if (pending) void saveDriftBuildAction({ carId: id, build: pending }).catch(() => {});
      }
    };
  }, []);
  const fit = (slot: SlotId, option: string) => {
    const id = carId;
    if (!id) return;
    const nextBuild = { ...(latestBuilds.current[id] ?? progressOf(id).build), [slot]: option };
    latestBuilds.current[id] = nextBuild;
    setProgress((p) => ({ ...p, [id]: { ...(p[id] ?? EMPTY_PROGRESS), build: nextBuild } }));
    clearTimeout(buildTimers.current[id]);
    buildTimers.current[id] = setTimeout(() => {
      delete buildTimers.current[id];
      const sending = latestBuilds.current[id];
      delete latestBuilds.current[id];
      if (!sending) return;
      saveDriftBuildAction({ carId: id, build: sending })
        .then((res) => {
          if (!res.success) setError(res.error);
        })
        .catch(() => setError("Couldn't save your build. Check your connection."));
    }, SAVE_BUILD_MS);
  };

  const upgrade = async (part: PartId) => {
    if (buying) return;
    setBuying(true);
    setError(null);
    try {
      const res = await buyDriftPartAction({ carId, part });
      if (!res.success) {
        setError(res.error);
        return;
      }
      buzz(14);
      setPlayer(res.data.player);
      setProgress((p) => ({ ...p, [carId]: { ...res.data.progress, build: p[carId]?.build ?? res.data.progress.build } }));
    } catch {
      setError("Couldn't buy that part. Check your connection.");
    } finally {
      setBuying(false);
    }
  };

  const dPill = (
    <p className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/10 px-3 py-1 text-xs font-black text-amber-200" aria-label={`${player.dCredits} D-Credits`}>
      <span aria-hidden>Ⓓ</span> {player.dCredits.toLocaleString()} <span className="font-bold text-amber-300/70">D-Credits</span>
    </p>
  );

  const carName = selected?.card.name ?? "PHD house car";
  const errorLine = error && (
    <p role="alert" className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
      {error}
    </p>
  );

  return (
    <GameStage
      icon="💨"
      title="Drift Run"
      tagline="Angle. Wall. Clock."
      accent="amber"
      runsLeft={null}
      maxRuns={0}
      onClose={onBack}
    >
      {phase === "lobby" && (
        <div className="flex min-h-[calc(100dvh-7rem)] flex-col items-center gap-5 py-4 text-center">
          <div className="mg-slide-in">
            <p className="mg-bounce text-6xl" aria-hidden>
              💨
            </p>
            <h3 className="mt-2 bg-gradient-to-b from-white to-amber-300 bg-clip-text text-4xl font-black uppercase tracking-tight text-transparent sm:text-5xl">
              Drift Run
            </h3>
            <p className="mt-1 text-sm text-amber-100/80">
              A new track layout every run · {LAPS} laps · under a minute
            </p>
            <div className="mt-3">{dPill}</div>
          </div>

          <button
            type="button"
            onClick={() => setHowTo(true)}
            className="gx-tap inline-flex min-h-10 -skew-x-12 items-center gap-2 rounded-md border border-white/20 bg-white/10 px-4 text-xs font-black uppercase tracking-wider text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 [touch-action:manipulation]"
          >
            <span className="skew-x-12">❓ How to play</span>
          </button>

          {/* The selected car as it will look in the race, turning in 3D. Tap another card below to see that one. */}
          {(selected || usingHouseCar) && (
            <section
              aria-label={`Preview of ${carName}`}
              className={`relative w-full overflow-hidden rounded-2xl border bg-gradient-to-b from-zinc-900/80 to-black ${needsRepair ? "border-rose-500/50" : "border-white/10"}`}
            >
              <DriftCarViewer look={previewLook} className="h-48 w-full sm:h-60" />
              {needsRepair && (
                <div className="absolute inset-x-0 top-12 flex justify-center">
                  <button
                    type="button"
                    onClick={repairSelected}
                    className="gx-tap inline-flex -skew-x-12 items-center gap-1.5 rounded-md border border-rose-300/70 bg-rose-600 px-3 py-1.5 text-xs font-black uppercase text-white shadow-[0_0_16px_rgba(244,63,94,0.55)] focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <span className="skew-x-12">🔧 Needs repair · Repair now</span>
                  </button>
                </div>
              )}
              <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2.5 text-left">
                <div className="min-w-0">
                  <p className="text-[9px] font-black uppercase tracking-[0.25em] text-amber-300">Your car</p>
                  <p className="truncate text-sm font-black italic text-white">{carName}</p>
                </div>
                <span className="inline-flex shrink-0 -skew-x-12 items-center rounded bg-gradient-to-b from-orange-400 to-orange-600 px-1.5 py-0.5 text-[11px] font-black text-black">
                  <span className="skew-x-12">LV {level}</span>
                </span>
              </div>
              <div className="absolute inset-x-0 bottom-2 flex items-center justify-center gap-2">
                <span className="pointer-events-none rounded-full bg-black/50 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300">Drag to spin</span>
                <button
                  type="button"
                  onClick={() => setPhase("garage")}
                  className="gx-tap rounded-full border border-amber-400/60 bg-amber-500/20 px-3 py-1 text-[11px] font-black uppercase text-amber-100 hover:bg-amber-500/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  🔩 Customise
                </button>
              </div>
            </section>
          )}

          {options.length > 0 ? (
            <RushCarPicker
              options={options}
              selectedId={selected?.card.id ?? ""}
              onSelect={setPickedId}
              onRepair={setRepairing}
              previewBroken
              wearPerRun={WEAR_PER_RUN}
              favourites={favourites}
              onToggleFavourite={toggleFavourite}
              badge={(o) => `Lv ${carLevel(progressOf(o.card.id).xp)} · ${partsTotal(progressOf(o.card.id).parts)}/${MAX_PART_LEVEL * 4} parts`}
              describe={(o) => (
                <>
                  <strong className="text-zinc-200">{o.card.name}</strong>: car level {carLevel(progressOf(o.card.id).xp)}. Each run uses{" "}
                  {WEAR_PER_RUN} of its repair units.
                </>
              )}
            />
          ) : (
            <p className="text-xs text-zinc-400">No car cards yet, so you&apos;ll drive the PHD house car. Open packs to race your own.</p>
          )}

          {allBroken && (
            <p role="status" className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              🔧 All your cars need a repair. Pick one above and repair it to race.
            </p>
          )}
          {errorLine}

          <div className="grid w-full gap-2">
            <button
              type="button"
              onClick={needsRepair ? repairSelected : start}
              disabled={starting || !loaded}
              className={`${stageBtnPrimary} ${needsRepair || starting ? "" : "mg-cta-pulse"}`}
            >
              {!loaded
                ? "Loading your garage…"
                : starting
                  ? "Warming up…"
                  : needsRepair
                    ? `🔧 Repair ${carName} to race`
                    : lastRun
                      ? "Start run (last run on this car)"
                      : "Start run"}
            </button>
            <button type="button" onClick={() => setPhase("garage")} disabled={!loaded} className={stageBtnSecondary}>
              🔩 Garage: customise {carName}
            </button>
          </div>

          <p className="text-[11px] text-zinc-400">
            Up to {driftXp({ score: Number.MAX_SAFE_INTEGER })} Drift XP a run.{" "}
            {best > 0 ? <>Your best: {best.toLocaleString()}. </> : null}
            {player.runs > 0 ? <>{player.runs} runs, {player.earned.toLocaleString()} D-Credits earned.</> : null} Best played with your phone
            sideways.
          </p>

          <RushBoard board={board} loading title="Drift Run leaderboard" unit="pts" />
        </div>
      )}

      {phase === "garage" && (
        <>
          {errorLine && <div className="pt-2">{errorLine}</div>}
          <DriftGarage
            card={selectedCard}
            carName={carName}
            look={baseLook}
            build={build}
            xp={carXp}
            rare={[]}
            onFit={fit}
            stats={stats}
            parts={parts}
            dCredits={player.dCredits}
            dPill={dPill}
            onUpgrade={(part) => void upgrade(part)}
            onBack={() => setPhase("lobby")}
            onRace={() => void start()}
            canRace={!needsRepair && !starting}
          />
        </>
      )}

      {phase === "race" && race && (
        <DriftRace
          key={race.n}
          track={race.track}
          trackLabel={`${race.track.def.name} · #${trackCode(race.seed)}`}
          setup={race.setup}
          look={race.look}
          best={best}
          onFinish={(totals, inputs) => void finish(totals, inputs)}
          onQuit={quit}
        />
      )}

      {phase === "done" && result && (
        <DriftResults
          result={result}
          board={board}
          lastRun={usedWorn}
          canRace={!needsRepair && !starting}
          starting={starting}
          error={error}
          onAgain={() => void start()}
          onGarage={() => setPhase("garage")}
          onLobby={() => setPhase("lobby")}
          onLeave={onBack}
        />
      )}

      {howTo && <DriftHowTo onClose={closeHowTo} />}

      {/* A broken-down car: the same repair screen as the collection. */}
      {repairing &&
        typeof document !== "undefined" &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label="Repair a car" className="fixed inset-0 z-[110] flex flex-col bg-zinc-950 text-white">
            <PitGarageRepairModal
              car={cards.find((c) => c.id === repairing.id) ?? repairing}
              allCards={cards}
              onBack={() => setRepairing(null)}
              onClose={() => setRepairing(null)}
              pCredits={pCredits}
              onPCreditsChange={onPCreditsChange}
              onRepairSuccess={(updatedCar, usedKitId) => {
                onCardsUpdated?.([updatedCar], usedKitId ? [usedKitId] : []);
                if (!isCarBroken(updatedCar)) setPickedId(updatedCar.id);
                setRepairing(null);
              }}
            />
          </div>,
          document.body
        )}
    </GameStage>
  );
}

/** How to play, in a window over the lobby. Escape or the button closes it (not the whole game). */
function DriftHowTo({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    // After the game screen has put its own focus on its close button (it does that as it opens).
    const t = setTimeout(() => closeRef.current?.focus({ preventScroll: true }), 0);
    // Caught before the game screen's own Escape, which would leave Drift Run.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);

  const steps: Array<[string, string, string]> = [
    [
      "🕹️",
      "Stick to steer, pedals to drive",
      "Brake while steering to kick the tail out. Slide up the gas pedal for more throttle. On a computer: arrow keys or WASD, Shift for less gas, Space to brake.",
    ],
    ["💨", "Build a drift chain, then bank it", "Points pile up while you're sideways, with a combo for linking drifts. They bank when you straighten up. Crash first and they're gone."],
    ["📐", "Hold the angle in the blue zones", `Each corner has a target angle. Stay within ${ZONE_TOLERANCE_DEG}° of it to score, the closer the better.`],
    ["🧱", "Clip the wall at the amber posts", "Get the back of the car as close to the wall as you dare while drifting. Hit it hard and the clip is lost."],
    ["🎲", "Never the same track twice", "Every run builds a fresh layout: new corners, new angles to hold and new walls to clip."],
    ["⏱️", "Beat the clock", "Each checkpoint adds time. Time left at the finish is a bonus."],
    ["🔩", "Build your car", "Every run levels up the car you race, opening new bumpers, wings, wheels and more for it. Paint and liveries are free. D-Credits buy performance parts."],
    ["🔧", `Every run uses ${WEAR_PER_RUN} repair unit`, "A car that runs out needs a repair before it races again."],
  ];

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="drift-howto-title">
      <div className="absolute inset-0 bg-black/80" onClick={onClose} aria-hidden />
      <div className="mg-slide-in relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-zinc-950 text-left shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <h3 id="drift-howto-title" className="-skew-x-6 text-lg font-black uppercase italic tracking-wide text-white">
            <span aria-hidden>💨 </span>How to play
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close how to play"
            className="gx-tap inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-base font-black text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <span aria-hidden>✕</span>
          </button>
        </div>
        <ul className="grid gap-2 overflow-y-auto overscroll-contain px-4 py-3">
          {steps.map(([icon, head, sub], i) => (
            <li
              key={head}
              style={{ "--i": i } as CSSProperties}
              className="mg-deal flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5"
            >
              <span aria-hidden className="text-2xl">
                {icon}
              </span>
              <span>
                <span className="block text-sm font-black uppercase tracking-wide text-white">{head}</span>
                <span className="block text-xs text-zinc-400">{sub}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="border-t border-white/10 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button ref={closeRef} type="button" onClick={onClose} className={stageBtnPrimary}>
            Let&apos;s drift
          </button>
          <p className="mt-2 text-center text-[11px] text-zinc-500">Open this again any time from “How to play”.</p>
        </div>
      </div>
    </div>
  );
}

function DriftResults({
  result,
  board,
  lastRun,
  canRace,
  starting,
  error,
  onAgain,
  onGarage,
  onLobby,
  onLeave,
}: {
  result: RunResult;
  board: RushBoardData | null;
  lastRun: boolean;
  canRace: boolean;
  starting: boolean;
  error: string | null;
  onAgain: () => void;
  onGarage: () => void;
  onLobby: () => void;
  onLeave: () => void;
}) {
  const t = result.totals;
  const server = result.server;
  // Until the server answers, the rewards shown are what this run should pay.
  const earned = server?.earned ?? dCreditsFor(t);
  const carXp = server?.carXp ?? carXpFor(t.score);
  const newBest = server?.newBest ?? false;
  const count = (grades: Grade[], g: Grade) => grades.filter((x) => x === g).length;
  const gradeLine = (grades: Grade[]) =>
    (["perfect", "great", "good", "ok"] as Grade[])
      .map((g) => (count(grades, g) ? `${count(grades, g)} ${GRADE_LABEL[g].toLowerCase()}` : ""))
      .filter(Boolean)
      .join(", ") || "none";
  const rows: Array<[string, string, string]> = [
    ["💨", "Drifting", `${Math.round(t.driftPoints).toLocaleString()}`],
    ["📐", `Angle zones (${gradeLine(t.zones)})`, `${t.zonePoints.toLocaleString()}`],
    ["🧱", `Clipping points (${gradeLine(t.clips)})`, `${t.clipPoints.toLocaleString()}`],
    ["⏱️", t.finished ? "Time bonus" : "Time ran out", `${t.finishBonus.toLocaleString()}`],
    ["💥", `Penalties (${t.wallHits} wall, ${t.spins} spin)`, t.penalties ? `−${t.penalties.toLocaleString()}` : "0"],
  ];

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-4 py-4 text-center">
      <div className="relative">
        {newBest && <Burst count={34} spread={170} />}
        <p className="mg-bounce text-6xl" aria-hidden>
          {newBest ? "🏆" : t.finished ? "🏁" : "⏱️"}
        </p>
        <h3 className="mg-slam mt-2 text-3xl font-black uppercase tracking-tight text-white">
          {newBest ? "New best!" : t.finished ? "Run complete" : "Time up"}
        </h3>
        <p className="mt-2 text-6xl font-black leading-none text-white drop-shadow-[0_0_18px_rgba(245,158,11,0.6)]">
          <CountUp value={t.score} active ms={800} />
        </p>
        <p className="mt-1 text-xs font-bold uppercase tracking-[0.3em] text-zinc-400">
          {result.track.def.name} #{trackCode(result.seed)}
          {server ? ` · best ${server.best.toLocaleString()}` : ""}
        </p>
      </div>

      {result.saving ? (
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-zinc-500" role="status">
          Checking and saving your run…
        </p>
      ) : result.error ? (
        <p role="alert" className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {result.error} Nothing was paid for this run.
        </p>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <XpLine xp={server?.xp ?? 0} rewarded />
          <p className="mg-slam inline-block rounded-full border border-amber-400/50 bg-amber-500/15 px-4 py-1.5 text-sm font-black uppercase tracking-wider text-amber-200" role="status">
            +{earned} D-Credits
          </p>
          <p className="text-xs font-bold text-orange-200">+{carXp.toLocaleString()} car XP</p>
        </div>
      )}

      {server?.levelUp && (
        <div role="status" className="mg-slam w-full -skew-x-6 rounded-xl border border-orange-400/60 bg-gradient-to-r from-orange-600/30 to-amber-500/10 px-4 py-3 text-left">
          <div className="skew-x-6">
            <p className="text-sm font-black uppercase italic text-white">
              🔓 Car level {server.levelUp.to}
              {server.levelUp.to - server.levelUp.from > 1 ? ` (up ${server.levelUp.to - server.levelUp.from})` : ""}
            </p>
            {server.levelUp.unlocks.length > 0 && (
              <p className="mt-0.5 text-xs text-orange-100/90">
                New in the garage: {server.levelUp.unlocks.slice(0, 6).join(", ")}
                {server.levelUp.unlocks.length > 6 ? ` and ${server.levelUp.unlocks.length - 6} more` : ""}.
              </p>
            )}
          </div>
        </div>
      )}
      {server && board?.me.todayRank && (
        <p className="text-xs font-bold text-zinc-300">{board.me.todayRank === 1 ? "🥇 You hold today's top score" : `You're #${board.me.todayRank} today`}</p>
      )}

      <ul className="w-full divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/5 text-left text-sm">
        {rows.map(([icon, label, value]) => (
          <li key={label} className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="text-zinc-300">
              <span aria-hidden>{icon} </span>
              {label}
            </span>
            <span className="font-black tabular-nums text-white">{value}</span>
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 px-3 py-2 text-xs text-zinc-400">
          <span>
            Best chain {t.bestChain.toLocaleString()} · best combo ×{t.bestCombo} · longest drift {t.longestDrift.toFixed(1)}s
          </span>
          <span>{t.time.toFixed(1)}s</span>
        </li>
      </ul>

      {lastRun && (
        <p role="status" className="w-full rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          🔧 That was this car&apos;s last repair unit. Repair it, or pick another car.
        </p>
      )}
      {error && (
        <p role="alert" className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </p>
      )}

      <div className="grid w-full gap-2">
        {canRace && !lastRun ? (
          <button type="button" onClick={onAgain} disabled={starting} className={stageBtnPrimary}>
            {starting ? "Warming up…" : `New track (−${WEAR_PER_RUN} 🔧)`}
          </button>
        ) : (
          <button type="button" onClick={onLobby} className={stageBtnPrimary}>
            Change car
          </button>
        )}
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={onGarage} className={stageBtnSecondary}>
            Garage
          </button>
          <button type="button" onClick={onLobby} className={stageBtnSecondary}>
            Cars
          </button>
          <button type="button" onClick={onLeave} className={stageBtnSecondary}>
            Leave
          </button>
        </div>
      </div>

      <RushBoard board={board} title="Drift Run leaderboard" unit="pts" />
    </div>
  );
}
