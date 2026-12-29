"use client";
import { useEffect, useMemo, useState, useRef, type ReactNode } from "react";
import type { MemberCard } from "@/lib/card-roll";
import { buzz } from "../ui/feedback";
import { levels } from "./trials";
import { Battle, Race, useFx } from "./Battle";
import { KnockoutContext } from "./KnockoutContext";
import { DeckEditor, DeckSummary, DeckHelp } from "./DeckEditor";
import { StatBattle } from "./StatBattle";
import { CarArt } from "./Art";
import {
  buildPool,
  groups,
  options,
  repairDeck,
  roster,
  perks,
  moveById,
  power,
  type Pool,
  type Deck,
  type Group,
  type Car,
  type Move,
} from "./deck";
import { start, deploy, advance, type Match, type Turn } from "./engine";
import s from "./game.module.css";

const defaultNames = ["Deck 1", "Deck 2", "Deck 3"];
function load(pool: Pool, key: string) {
  let saved: unknown[] = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(parsed)) saved = parsed;
  } catch {
    /* In private browsing, use session decks. */
  }
  return defaultNames.map((fallback, i) => {
    const entry = saved[i] as (Partial<Deck> & { name?: string; active?: boolean }) | undefined;
    return {
      cards: repairDeck(pool, entry),
      name: typeof entry?.name === "string" && entry.name.trim() ? entry.name.trim().slice(0, 24) : fallback,
      active: entry?.active === true,
    };
  });
}
function Tag({ children }: { children: ReactNode }) {
  return <span className={s.tag}>{children}</span>;
}
function Cars({
  cars,
  picked,
  used = [],
  onPick,
}: {
  cars: Car[];
  picked: string;
  used?: string[];
  onPick: (id: string) => void;
}) {
  return (
    <div className={s.cars}>
      {cars.map((c, i) => (
        <button key={c.id} aria-pressed={c.id === picked} disabled={used.includes(c.id)} onClick={() => onPick(c.id)}>
          <span className={s.row}>
            <b>{power(c)}</b>
            <small>{used.includes(c.id) ? "USED" : c.loan ? "LOAN" : "OWNED"}</small>
          </span>
          <CarArt car={c} index={i} />
          <strong>{c.name}</strong>
          <span>{c.talent.name}</span>
        </button>
      ))}
    </div>
  );
}
function CarInfo({ car }: { car: Car }) {
  return (
    <div className={s.info}>
      <div className={s.row}>
        <b>{car.talent.name}</b>
        <small>+2 with {car.talent.crew}</small>
      </div>
      {perks[car.talent.id]}
      <div className={s.stats}>
        {Object.entries(car.stats).map(([key, v]) => (
          <span key={key}>
            {key} <b>{v}</b>
          </span>
        ))}
      </div>
    </div>
  );
}
function Guide() {
  return (
    <details className={s.guide}>
      <summary>How to play</summary>
      <p>
        Each race shuffles six challenges. Play a move, then earn +2 or +4 for skill. Each win raises the difficulty one
        step up to Elite. A loss resets it to your selection. Auto combo picks a support for each move. Only the chosen
        pair is spent. Tap Support to pick your own.
      </p>
      <p>
        <b>Lead for three corners.</b> Take a different line to open a gap for +2. The chaser scores +3 for matching the
        lead line instead. Switch roles with a fresh car. Highest combined score wins.
      </p>
      <p>
        <b>Read the rival.</b> One of the two reported lines is already locked. A telemetry Crew card reveals it and
        uses your support slot. The track line gives either driver +2.
      </p>
      <p>
        <b>Manage your hand.</b> Each manoeuvre scores its printed power plus the relevant car stat divided by four and
        rounded, with a minimum base of 1. Played moves leave your hand. Regroup restores resources and keeps your
        cards.
      </p>
      <p>
        <b>Build momentum.</b> Match the track or change line for 1 momentum, up to 3. Spend 1 to play a signature. Each
        corner allows one optional Crew, disruption or signature. Every support is single-use. Matching Crew grants +2
        chemistry.
      </p>
      <p>
        <b>Switch cars.</b> New cars start with 3 boost and 4 grip, each capped at 5. Your hand and momentum carry over.
        Tied after six? The spare cars face off without lead or chase bonuses. Grip breaks another tie, then momentum,
        then the challenger wins.
      </p>
    </details>
  );
}
function describe(m: Move) {
  return [
    m.boost && (m.boost > 0 ? "−" : "+") + Math.abs(m.boost) + " boost",
    m.grip && (m.grip > 0 ? "−" : "+") + Math.abs(m.grip) + " grip",
  ]
    .filter(Boolean)
    .join(" · ");
}
function Builder({
  pool,
  deck,
  save,
  close,

  simple = false,
  initialName,
}: {
  simple?: boolean;
  initialName: string;
  pool: Pool;
  deck: Deck;
  save: (d: Deck, name: string) => void;
  close: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [group, setGroup] = useState<Group>("Cars");
  const [query, setQuery] = useState("");
  const [slot, setSlot] = useState(0);
  const [draft, setDraft] = useState(deck);
  const cars = new Map(pool.cars.map((c) => [c.id, c])),
    supports = new Map(pool.supports.map((c) => [c.id, c]));
  function data(id: string) {
    const car = cars.get(id),
      support = supports.get(id);

    if (car)
      return {
        title: car.name,
        detail: car.talent.name + " · " + power(car) + " pts",
        rule: simple
          ? Object.entries(car.stats)
              .map(([stat, value]) => stat + " " + value)
              .join(" · ")
          : perks[car.talent.id] + " +2 with " + car.talent.crew,
      };
    if (support)
      return {
        title: support.name,
        detail: (support.loan ? "Loan · " : "") + (support.category ?? support.kind),
        rule: support.rule,
      };
    const move = moveById(id);
    return {
      title: move.name,
      detail: move.line + " · " + move.stat + " +" + move.power,
      rule: describe(move) + ". " + move.rule,
    };
  }
  const [limit, setLimit] = useState(18);
  const selected = draft[group];
  const eligible = options(pool, group).filter((id) => !selected.includes(id));
  const found = eligible.filter(
    (id) => !query || Object.values(data(id)).join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  const focus = data(selected[slot]);
  return (
    <>
      <div className={s.row}>
        <h2>Edit deck</h2>
        <button className={s.mini} onClick={close}>
          Cancel
        </button>
      </div>
      <label className={s.nameField}>
        Deck name
        <input maxLength={24} value={name} placeholder="Enter a deck name" onChange={(e) => setName(e.target.value)} />
      </label>
      <small>
        {simple
          ? "Pick a car to replace, then choose another from your collection."
          : "Choose a card type, then select a card to replace."}
      </small>
      {!simple && (
        <div className={s.tabs}>
          {groups.map((g) => (
            <button
              key={g}
              aria-pressed={group === g}
              onClick={() => {
                setSlot(0);
                setQuery("");
                setGroup(g);
                setLimit(18);
              }}
            >
              {g} · {draft[g].length}
            </button>
          ))}
        </div>
      )}
      <div className={s.chips}>
        {selected.map((id, i) => (
          <button key={id} aria-pressed={slot === i} onClick={() => setSlot(i)}>
            {i + 1} · {data(id).title}
          </button>
        ))}
      </div>
      <div className={s.info}>
        <b>{focus.detail}</b>
        <br />
        {focus.rule}
      </div>
      <button className={s.primary} disabled={!name.trim()} onClick={() => save(draft, name.trim())}>
        Save deck
      </button>
      <Tag>
        Replace slot {slot + 1} · {focus.title}
      </Tag>
      {eligible.length > 6 && (
        <input
          aria-label="Filter available cards"
          placeholder="Search by name or ability"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(18);
          }}
        />
      )}
      {!found.length && (
        <p>{query ? "No matches." : "All available cards are equipped. Collect more to swap this slot."}</p>
      )}
      {found.slice(0, limit).map((id) => {
        const item = data(id),
          car = cars.get(id);
        return (
          <button
            className={s.list}
            key={id}
            onClick={() => {
              setDraft({ ...draft, [group]: selected.map((v, i) => (slot === i ? id : v)) });
              buzz();
            }}
          >
            {car && (
              <span className={s.thumb}>
                <CarArt car={car} index={slot} />
              </span>
            )}
            <span>
              <strong>{item.title}</strong> · {item.detail}
              <small>{item.rule}</small>
            </span>
            <b>↔</b>
          </button>
        );
      })}
      {limit < found.length && (
        <button className={s.mini} onClick={() => setLimit(limit + 18)}>
          More cards
        </button>
      )}
    </>
  );
}
function Score({ r }: { r: Turn["you"] }) {
  const parts = [
    ["Base", r.base],
    ["Skill", r.timing],
    ["Track", r.track],
    ["Duel", r.role],
    ["Ability", r.talent],
    ["Combo", r.combo],
    ["Support", r.support],
    ["Chemistry", r.chemistry],
    ["Disruption", -r.penalty],
  ] as const;
  return (
    <div>
      <small>
        {r.car.name} · {r.move.line}
      </small>
      <strong>{r.move.name}</strong>
      <small>{r.card?.name ?? "No support"}</small>
      <h2>+{r.total}</h2>
      {parts.map(
        ([k, v]) =>
          v !== 0 && (
            <div className={s.row} key={k}>
              <span>{k}</span>
              <b>{v}</b>
            </div>
          ),
      )}
    </div>
  );
}
function Report({ turn }: { turn: Turn }) {
  return (
    <div className={s.breakdown}>
      <Score r={turn.you} />
      <Score r={turn.rival} />
    </div>
  );
}
export default function Game({
  cards, userId, onBack, knockoutSlot,
}: {
  cards: MemberCard[];
  userId: string;
  onBack: () => void;
  knockoutSlot?: ReactNode;
}) {
  const pool = useMemo(() => buildPool(cards), [cards]);
  const storage = "dc:tandem:v1:" + userId;
  const [decks, setDecks] = useState(() => load(pool, storage));
  const slot = Math.max(
    0,
    decks.findIndex((d) => d.active),
  );
  const [record, saveRecord] = useState({ wins: 0, losses: 0, draws: 0 });
  const [showClassic, setClassic] = useState(false);
  const classic = !knockoutSlot || showClassic;
  const [arcade, setArcade] = useState(false);
  const [managing, manage] = useState(false);
  const [editing, edit] = useState<number>();
  const [message, say] = useState("");
  const [match, setMatch] = useState<Match>();
  const [leaving, leave] = useState(false);
  const [pick, pickCar] = useState("");
  const deck = repairDeck(pool, decks[slot].cards);
  const current = match?.you.cars ?? roster(pool, deck).cars;
  const used = match?.you.used ?? [];
  const focus =
    current.find((c) => c.id === pick && !used.includes(c.id)) ??
    current.find((c) => !used.includes(c.id)) ??
    current[0];
  const ref = useRef<HTMLDivElement>(null);
  const top = () => requestAnimationFrame(() => ref.current?.scrollIntoView({ block: "nearest" }));
  function transition(next?: Match) {
    setMatch(next);
    pickCar("");
    leave(false);
    say("");
    buzz(16);
    top();
  }
  function begin() {
    fx("go");
    transition(deploy(start(pool, deck, Math.random, level), focus.id));
  }
  function persist(list: typeof decks, notice: string) {
    setDecks(list);
    pickCar("");
    try {
      localStorage.setItem(storage, JSON.stringify(list.map((d) => ({ ...d.cards, name: d.name, active: d.active }))));
      say(notice);
    } catch {
      say("Storage unavailable. Changes apply for this session only.");
    }
    top();
  }
  function save(next: Deck, name: string) {
    persist(
      decks.map((d, i) => (i === editing ? { ...d, cards: next, name } : d)),
      name + " saved on this device.",
    );
    edit(undefined);
  }
  function select(index: number) {
    persist(
      decks.map((d, i) => ({ ...d, active: i === index })),
      "",
    );
    manage(false);
    buzz(10);
  }
  const { fx, muted, toggle } = useFx();
  const [streak, setStreak] = useState(0);
  const [base, setBase] = useState(1);
  const level = Math.min(2, base + streak);
  useEffect(() => {
    if (match?.phase !== "result" || leaving) return;
    const id = window.setTimeout(() => {
      const next = advance(match);
      setMatch(next);
      if (next.phase === "finished") {
        setStreak((v) => (next.winner === "You" ? v + 1 : 0));
        fx(next.winner === "You" ? "win" : "miss");
      }
    }, 1600);
    return () => clearTimeout(id);
  }, [match, leaving, fx]);
  const paint = current.findIndex((c) => c.id === (match?.phase === "deploy" || !match ? focus.id : match.you.car?.id));

  const finished = match?.phase === "finished";
  const result = match?.phase === "result";
  const n = (match?.turns.length ?? 0) - (result ? 1 : 0);
  const next = match?.phase === "deploy";

  const changeDeck = (
    <>
      <div className={s.deckBar}>
        <div>
          <small>Active deck</small>
          <strong>{decks[slot].name}</strong>
        </div>
        <button
          className={s.mini}
          onClick={() => {
            manage(true);
            say("");
            top();
          }}
        >
          Change deck →
        </button>
      </div>
      {message && <small role="status">{message}</small>}
    </>
  );
  const knockout = !classic && !arcade;
  const Editor = knockout ? DeckEditor : Builder;
  if (managing)
    return (
      <div ref={ref} className={s.game}>
        {editing !== undefined ? (
          <Editor
            key={editing}
            simple={classic && !arcade}
            pool={pool}
            deck={repairDeck(pool, decks[editing].cards)}
            initialName={decks[editing].name}
            save={save}
            close={() => {
              edit(undefined);
              top();
            }}
          />
        ) : (
          <>
            <header className={s.row}>
              <button
                className={s.mini}
                onClick={() => {
                  manage(false);
                  say("");
                  top();
                }}
              >
                ‹ Back to {arcade ? "Arcade" : "battle"}
              </button>
              <h2>My decks</h2>
            </header>
            {knockout ? (
              <DeckHelp />
            ) : (
              <p>
                Choose the deck for your next match. Edit a deck to rename it or swap{" "}
                {classic && !arcade ? "cars" : "cards"}.
              </p>
            )}
            {message && <small role="status">{message}</small>}
            {decks.map((d, index) => {
              const lineup = roster(pool, repairDeck(pool, d.cards)).cars;
              return (
                <section key={index} className={s.deckPanel} data-active={index === slot}>
                  <div className={s.row}>
                    <strong>{d.name}</strong>
                    {index === slot && <Tag>✓ Active</Tag>}
                  </div>
                  {knockout ? (
                    <DeckSummary
                      pool={pool}
                      deck={repairDeck(pool, d.cards)}
                      active={index === slot ? undefined : deck}
                    />
                  ) : (
                    <div className={s.cars}>
                      {lineup.map((car, i) => (
                        <div key={car.id}>
                          <CarArt car={car} index={i} />
                          <b>{car.name}</b>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className={s.deckActions}>
                    <button
                      className={s.mini}
                      aria-label={"Edit deck " + (index + 1) + " · " + d.name}
                      onClick={() => {
                        edit(index);
                        say("");
                        top();
                      }}
                    >
                      Edit deck
                    </button>
                    <button
                      className={s.primary}
                      aria-label={"Use deck " + (index + 1) + " · " + d.name}
                      onClick={() => select(index)}
                    >
                      {index === slot ? "Continue →" : "Use deck →"}
                    </button>
                  </div>
                </section>
              );
            })}
          </>
        )}
      </div>
    );
  if (knockout)
    return (
      <div className={s.game} ref={ref}>
        <KnockoutContext.Provider value={{
          deck, pool, userId, top, onBack, children: changeDeck,
          classic: () => {
            setClassic(true);
            top();
          },
          arcade: () => {
            setArcade(true);
            top();
          },
        }}>
          {knockoutSlot}
        </KnockoutContext.Provider>
      </div>
    );
  if (!arcade)
    return (
      <div className={s.game} ref={ref}>
        <StatBattle
          record={record}
          save={saveRecord}
          cars={current}
          top={top}
          onBack={() => {
            if (!knockoutSlot) return onBack();
            setClassic(false);
            top();
          }}
          arcade={() => {
            setArcade(true);
            top();
          }}
        >
          {changeDeck}
        </StatBattle>
      </div>
    );
  return (
    <div className={s.game} ref={ref}>
      <header className={s.row}>
        <button
          className={s.mini}
          onClick={() => (match && !finished ? leave(!leaving) : (transition(), setArcade(false)))}
        >
          ‹ {match && !finished ? "Leave" : classic ? "Cards" : "K.O."}
        </button>
        <span className={s.brand}>
          TIMED <em>ARCADE</em>
        </span>
        <button className={s.mini} onClick={toggle}>
          {muted ? "Sound off" : "Sound on"}
        </button>
      </header>
      {leaving ? (
        <>
          <h2>Leave this battle?</h2>
          <p>Match progress will be lost. Your cards are safe.</p>
          <button className={s.primary} onClick={() => leave(false)}>
            Continue match
          </button>
          <button className={s.mini} onClick={() => transition()}>
            Back to lineup
          </button>
        </>
      ) : (
        <>
          {match && !next ? (
            <Battle key={finished ? "finish" : n} paint={paint} fx={fx} m={match} commit={setMatch} />
          ) : (
            <Race paint={paint} />
          )}
          {!match && (
            <>
              <div className={s.row}>
                <Tag>Pick your ride</Tag>
                <small>AI · {streak} win streak</small>
              </div>
              {changeDeck}
              <Cars
                cars={current}
                used={used}
                picked={focus.id}
                onPick={(id) => {
                  pickCar(id);
                  buzz(8);
                  fx("pick");
                }}
              />
              <div className={s.levels} aria-label="Starting difficulty">
                {levels.map((name, index) => (
                  <button
                    key={name}
                    aria-pressed={base === index}
                    onClick={() => {
                      setBase(index);
                      setStreak(0);
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <button className={s.primary} onClick={begin}>
                Race with {focus.name} · {levels[level]} →
              </button>
            </>
          )}
          {next && (
            <>
              <h2>{n === 3 ? "Your turn to chase" : "One more time"}</h2>
              <p>
                {n === 3
                  ? "Match the leader’s line for +3. Save one car for a tie."
                  : "Scores level. One decisive corner with the spare cars."}{" "}
                Your hand and momentum carry over.
              </p>
            </>
          )}
          {match && next && (
            <>
              <Cars
                cars={current}
                used={used}
                picked={focus.id}
                onPick={(id) => {
                  pickCar(id);
                  buzz(8);
                }}
              />
              <CarInfo car={focus} />
              <button
                className={s.primary}
                onClick={() => {
                  fx("go");
                  transition(deploy(match, focus.id));
                }}
              >
                {n === 3 ? "Chase with " : "Deploy "}
                {focus.name} →
              </button>
              <small>Exhibition · No wear, credits or rank changes.</small>
            </>
          )}
          {finished && match && (
            <>
              <button
                className={s.primary}
                onClick={() => {
                  fx("go");
                  transition(deploy(start(pool, deck, Math.random, level), match.you.used[0]));
                }}
              >
                Race again · {levels[level]} · {streak} win streak
              </button>
              <button className={s.mini} onClick={() => transition()}>
                Change cars & deck
              </button>
              <small>{match.tieJudge ?? "Combined lead and chase scores"}</small>
              {match.turns.map((turn, i) => (
                <details className={s.guide} key={i}>
                  <summary>
                    {turn.role} · {turn.name} · {turn.you.total}–{turn.rival.total}
                  </summary>
                  <Report turn={turn} />
                </details>
              ))}
            </>
          )}
          {!finished && !result && <Guide />}
        </>
      )}
    </div>
  );
}
