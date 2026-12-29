import { useRef, useState } from "react";
import { assemble, caption, deckAdvice, deckTrick, type Trick } from "./circuit";
import { groups, sizes, moveById, options, power, type Deck, type Pool, type Group } from "./deck";
import { CarArt } from "./Art";
import { CrewArt } from "./Garage";
import { buzz } from "../ui/feedback";
import s from "./game.module.css";
import d from "./editor.module.css";

const labels: Record<Group, string> = {
  Cars: "Cars",
  Crew: "Crew",
  Manoeuvres: "Moves",
  Disruptions: "Disruptions",
  Signatures: "Signatures",
};
const tips: Record<Group, string> = {
  Cars: "All three fight. Tap a driver to act and a rival to attack. Car cards lend their ability. HP is the stat total, and every 3 matching stat points add 1 move damage.",
  Crew: "Each car keeps its own crew until replaced. Match your car to boost moves by 3 damage instead of 1.",
  Manoeuvres: "Pick moves that suit your cars. Compare damage with each car below. Shields absorb damage first.",
  Disruptions: "Pick more shield to survive big hits or more damage to finish a rival.",
  Signatures: "Choose between immediate damage and setting up your next attack.",
};
const total = groups.reduce((n, g) => n + sizes[g], 0);
export function DeckHelp() {
  return (
    <div className={d.help}>
      <strong>{total} cards per deck · Draw 5 to start</strong>
      <p>{groups.map((g) => sizes[g] + " " + labels[g].toLowerCase()).join(" · ")}</p>
      <small>
        Hit deals damage, Guard builds shield and Boost powers your next hit. Play all three in three turns for +8
        damage.
      </small>
    </div>
  );
}
function CardInfo({ card, lineup }: { card: Trick; lineup: Trick[] }) {
  return (
    <div className={d.card} data-suit={card.suit}>
      <div className={d.art}>
        {card.car ? (
          <CarArt car={card.car} index={0} />
        ) : card.crewCard ? (
          <CrewArt crew={card.crewCard} />
        ) : (
          <b aria-hidden>{card.suit === "Hit" ? "»" : card.suit === "Guard" ? "⬟" : "ϟ"}</b>
        )}
        <span>{card.suit}</span>
      </div>
      <div>
        <strong>{card.name}</strong>
        {(card.car?.loan || card.crewCard?.loan) && <small> · Loan</small>}
        <div className={d.effect}>
          {card.car && power(card.car) + " HP · "}
          {card.move ? "Base " : ""}
          {caption(card)}
        </div>
        <small>{deckAdvice(card, lineup)}</small>
      </div>
    </div>
  );
}
export function DeckSummary({ pool, deck, active }: { pool: Pool; deck: Deck; active?: Deck }) {
  const lineup = assemble(pool, deck);
  const changes = active ? groups.flatMap((g) => deck[g].filter((id) => !active[g].includes(id))) : [];
  const byId = new Map(lineup.map((c) => [c.id, c]));
  return (
    <>
      <div className={d.cars}>
        {lineup.map(
          ({ car }) =>
            car && (
              <div key={car.id}>
                <CarArt car={car} index={0} />
                <b>{car.name}</b>
                <span>{power(car)} HP</span>
              </div>
            ),
        )}
      </div>
      <div className={d.mix}>
        {(["Hit", "Guard", "Boost"] as const).map((suit) => (
          <b key={suit} data-suit={suit}>
            {lineup.filter((c) => c.suit === suit).length} {suit}
          </b>
        ))}
      </div>
      {active && (
        <small>
          {changes.length
            ? changes.length +
              " changed · " +
              changes
                .slice(0, 3)
                .map((id) => byId.get(id)?.name)
                .join(", ") +
              (changes.length > 3 ? "…" : "")
            : "Same cards as your active deck"}
        </small>
      )}
      <details className={d.contents}>
        <summary>View all {lineup.length} cards & effects</summary>
        {groups.map((g) => (
          <section key={g}>
            <h3>
              {labels[g]} · {deck[g].length}/{sizes[g]}
            </h3>
            {deck[g].map((id) => (
              <CardInfo key={id} card={byId.get(id)!} lineup={lineup} />
            ))}
          </section>
        ))}
      </details>
    </>
  );
}
export function DeckEditor({
  pool,
  deck,
  save,
  initialName,
  close,
}: {
  pool: Pool;
  deck: Deck;
  save: (deck: Deck, name: string) => void;
  initialName: string;
  close: () => void;
  simple?: boolean;
}) {
  const [name, rename] = useState(initialName);
  const [draft, setDraft] = useState(deck);
  const [group, choose] = useState<Group>("Cars");
  const [slot, focus] = useState(0);
  const [query, search] = useState("");
  const [limit, more] = useState(12);
  const modal = useRef<HTMLDialogElement>(null);
  const [notice, say] = useState("");
  const selected = draft[group];
  const lineup = assemble(pool, draft);
  const map = new Map(lineup.map((c) => [c.id, c]));
  const source = new Map([...pool.cars, ...pool.supports].map((c) => [c.id, c]));
  const choices = options(pool, group).filter((id) => !selected.includes(id));
  const matches = choices.filter((id) => {
    if (!query.trim()) return true;
    const c = deckTrick(source.get(id) ?? moveById(id));
    return [c.name, c.suit, c.tag, caption(c), deckAdvice(c, lineup)]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  });
  const current = map.get(selected[slot])!;
  function replace(c: Trick) {
    setDraft({ ...draft, [group]: selected.map((id, i) => (i === slot ? c.id : id)) });
    say(c.name + " replaced " + current.name + ". Save deck to keep the change.");
    modal.current?.close();
    buzz(10);
  }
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
        <input maxLength={24} value={name} onChange={(e) => rename(e.target.value)} />
      </label>
      <div className={d.header}>
        <strong>
          ✓ {lineup.length}/{total} selected
        </strong>
        <button className={s.primary} disabled={!name.trim()} onClick={() => save(draft, name.trim())}>
          Save deck
        </button>
      </div>
      <div className={d.tabs}>
        {groups.map((g) => (
          <button
            key={g}
            aria-pressed={g === group}
            onClick={() => {
              choose(g);
              focus(0);
              say("");
            }}
          >
            {labels[g]}{" "}
            <b>
              {draft[g].length}/{sizes[g]}
            </b>
          </button>
        ))}
      </div>
      <p>{tips[group]}</p>
      <div className={d.note} role="status">
        {notice ||
          (choices.length
            ? "All " + sizes[group] + " slots filled. Tap Swap to compare " + choices.length + " alternatives."
            : "All " + selected.length + " available cards are in this deck. Collect more to unlock swaps.")}
      </div>
      {selected.map((id, i) => (
        <section key={id} className={d.entry}>
          <div className={d.row}>
            <b>
              ✓ {deck[group].includes(id) ? "In deck" : "Added"} · {i + 1}/{sizes[group]}
            </b>
            {choices.length > 0 && (
              <button
                aria-label={"Swap " + map.get(id)!.name + " in slot " + (i + 1)}
                onClick={() => {
                  focus(i);
                  search("");
                  more(12);
                  modal.current?.showModal();
                  modal.current?.scrollTo(0, 0);
                }}
              >
                Swap ↔
              </button>
            )}
          </div>
          <CardInfo card={map.get(id)!} lineup={lineup} />
        </section>
      ))}
      <dialog className={d.modal} ref={modal} aria-label={"Replace " + current.name}>
        <div className={d.pin}>
          <div className={d.row}>
            <b>
              Replacing · {slot + 1}/{sizes[group]}
            </b>
            <button onClick={() => modal.current?.close()}>Cancel</button>
          </div>
          <CardInfo card={current} lineup={lineup} />
        </div>
        <div className={d.options}>
          <h3>Choose one replacement</h3>
          {choices.length > 6 && (
            <input
              aria-label="Search alternatives"
              placeholder="Search name, stat or effect"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                more(12);
              }}
            />
          )}
          {!matches.length && <p>No matching cards.</p>}
          {matches.slice(0, limit).map((id) => {
            const card = deckTrick(source.get(id) ?? moveById(id));
            return (
              <button key={id} onClick={() => replace(card)}>
                <CardInfo card={card} lineup={lineup} />
                <b>Replace with {card.name} →</b>
              </button>
            );
          })}
          {matches.length > limit && <button onClick={() => more(limit + 12)}>More cards</button>}
        </div>
      </dialog>
    </>
  );
}
