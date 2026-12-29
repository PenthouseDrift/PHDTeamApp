import { abilityTier, abilitySuit } from "../car-abilities";
import { useState, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { power, type Pool, type Deck } from "./deck";
import { TeamRow } from "./TeamRow";
import { Face, CrewArt } from "./Garage";
import { CarArt } from "./Art";
import { Street } from "./Street";
import { useFx } from "./Battle";
import { buzz } from "../ui/feedback";
import {
  assemble,
  crewPower,
  prizes,
  offer,
  caption,
  combatCaption,
  playTrick,
  preview,
  counter,
  nextTurn,
  drawCard,
  fight,
  rivals,
  moveBonus,
  statName,
  carEffect,
  type Fight,
  team,
  focus,
  targetCar,
  impact,
  type Trick,
} from "./circuit";
import s from "./game.module.css";
import k from "./ko.module.css";

type Book = { pending: string[]; owned: string[]; equipped: string; wins: number; cups: number };
function read(key: string): Book {
  let value: Book | null = null;
  try {
    value = JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {}
  const owned = prizes.map((c) => c.id).filter((id) => Array.isArray(value?.owned) && value.owned.includes(id));
  return {
    pending: prizes
      .map((c) => c.id)
      .filter((id) => Array.isArray(value?.pending) && value.pending.includes(id))
      .slice(0, 3),
    owned,
    equipped: value && owned.includes(value.equipped) ? value.equipped : "",
    wins: Number(value?.wins) || 0,
    cups: Number(value?.cups) || 0,
  };
}
const emblems: Record<string, string> = {
  nitro: "M-18 20Q-32 6 -12 -12L-11 2L9 -24L7 -6L20 -13Q30 14 9 21L9 5L-4 14L-3 1Z",
  shell: "M-33 13L-24 -18H24L33 13H21L0 -6L-21 13ZM-19 18L0 0L19 18H9L0 10L-9 18Z",
  twin: "M-36 20L-20 -20H-3L-15 3H-5L-22 20ZM-3 20L13 -20H30L18 3H28L11 20Z",
  phoenix: "M0 22L-31 2L-43 -21L-9 -6L0 -19L9 -6L43 -21L31 2ZM0 12L-17 -1L0 5L17 -1Z",
  vamp: "M-39 -17L-14 -7L-7 -20L0 -10L7 -20L14 -7L39 -17L20 9L9 21L6 3H-6L-9 21L-20 9Z",
  neon: "M0 -24L8 -7L31 -15L19 0L34 15L8 9L0 24L-8 9L-34 15L-19 0L-31 -15L-8 -7ZM-4 -5L-8 4L0 8L9 -1L4 -5Z",
  ghost: "M-34 19Q-14 13 -16 -5A20 18 0 1 1 24 -4L24 20L12 13L1 20L-8 13ZM-9 -6L2 -3L1 3L-7 0ZM18 -6L9 -3L9 3L16 1Z",
  pulse: "M-49 0H-24L-12 -20L-4 6L6 -22L16 0H48V7H11L7 -3L-6 24L-15 -3L-20 7H-49Z",
  steel: "M-33 -18H-16V11L-33 3ZM-11 -22H11V16L0 23L-11 16ZM16 -18H33V3L16 11Z",
};
function Icon({ card }: { card: Trick }) {
  if (card.crewCard) return <CrewArt crew={card.crewCard} />;
  if (card.car) return <CarArt car={card.car} index={card.suit === "Guard" ? 1 : card.suit === "Boost" ? 0 : 2} />;
  return (
    <svg viewBox="0 0 120 52" aria-hidden>
      <path stroke="currentColor" strokeWidth="2" opacity=".48" d="M0 34L96 0M0 46L120 4M10 52L120 15M38 52L120 25" />
      <g transform="translate(61 26) skewX(-12)" fill="currentColor" stroke="#0e0b23" strokeWidth="2">
        {card.tag === "Rare" ? (
          <path fillRule="evenodd" d={emblems[card.id]} />
        ) : card.heal ? (
          <path d="M-7 -21H7V-7H22V7H7V21H-7V7H-22V-7H-7Z" />
        ) : card.tag === "Disrupt" ? (
          <path d="M-32 15Q-44 -3 -26 -4Q-21 -24 -4 -14Q17 -29 25 -6Q43 -4 33 15Z M-19 4L-3 7L-6 11ZM19 4L3 7L6 11Z" />
        ) : card.suit === "Guard" ? (
          <>
            <path d="M-23 -16L0 -23L23 -16L19 5L0 24L-19 5Z" />
            <path fill="#122639" d="M-14 -10L0 -15L14 -10L10 3L0 14L-10 3Z" />
            <path stroke="white" strokeWidth="3" fill="none" d="M-8 -2L-2 5L8 -6" />
          </>
        ) : card.suit === "Boost" ? (
          <path d="M-5 -23H20L4 -5H22L-19 24L-8 5H-25Z" />
        ) : card.move?.line === "Angle" ? (
          <>
            <circle r="23" />
            <circle r="17" fill="#201326" />
            <path d="M0 -16L4 -5L16 -4L6 3L10 15L0 8L-10 15L-6 3L-16 -4L-4 -5Z" stroke="none" />
          </>
        ) : (
          <path d="M-40 17L-10 -20H13L-1 -5H37L-17 23L-6 8Z" />
        )}
      </g>
    </svg>
  );
}
function Card({
  card,
  click,
  disabled = false,
  selected = false,
  description,
}: {
  card: Trick;
  click: (event: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  selected?: boolean;
  description?: string;
}) {
  return (
    <button
      className={k.card}
      data-suit={card.suit}
      data-rare={card.tag === "Rare"}
      disabled={disabled}
      aria-pressed={selected}
      onClick={click}
    >
      <span>
        {card.car ? "Car · " : card.crewCard ? "Crew · " : card.move ? statName(card.move.stat) + " · " : null}
        {card.suit} {card.tag === "Rare" ? "★" : ""}
      </span>
      <Icon card={card} />
      <b>{card.name}</b>
      <em>{description ?? caption(card)}</em>
    </button>
  );
}
export function Knockout({
  pool,
  deck,
  userId,
  children,
  onBack,
  classic,
  arcade,
  top,
}: {
  pool: Pool;
  deck: Deck;
  userId: string;
  children: ReactNode;
  onBack: () => void;
  classic: () => void;
  arcade: () => void;
  top: () => void;
}) {
  const key = "dc:knockout:v1:" + userId;
  const [book, setBook] = useState(() => read(key));
  const [local, warn] = useState(false);
  const [screen, view] = useState<"home" | "race" | "collection" | "loot" | "champion">("home");
  const [f, set] = useState<Fight>();
  const [cards, stack] = useState<Trick[]>([]);
  const options = book.pending.flatMap((id) => prizes.filter((c) => c.id === id));
  const [inspect, peek] = useState(false);
  const mat = useRef<HTMLDivElement>(null);
  const drawStack = useRef<HTMLButtonElement>(null);
  const fan = useRef<HTMLDivElement>(null);
  const gap = useRef<HTMLDivElement>(null);
  const [selection, select] = useState("");
  const selected = f?.you.hand.find((c) => c.id === selection);
  const drawing = f?.phase === "draw";
  const [origin, setOrigin] = useState({ x: 0, y: 200, dx: 0, dy: -200 });
  const [confirm, ask] = useState(false);
  const { fx, muted, toggle } = useFx();
  const picked = prizes.find((c) => c.id === book.equipped);
  const pack = assemble(pool, deck);
  const garage = pack.flatMap((c) => (c.car ? [c.car] : []));
  const [carId, pickCar] = useState("");
  const starter = garage.find((c) => c.id === carId) ?? garage[0];
  const partner = pack.find((c) => c.crew === starter.talent.crew);
  function save(next: Book) {
    setBook(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      warn(false);
    } catch {
      warn(true);
    }
  }
  function go(next: typeof screen) {
    peek(false);
    select("");
    view(next);
    ask(false);
    top();
  }
  function start() {
    const list = picked ? [...pack, picked] : pack;
    stack(list);
    set(fight(list, 0, Math.min(5, book.cups), Math.random, starter.id));
    go("race");
    fx("go");
  }
  useEffect(() => {
    if (!f || screen !== "race" || confirm || !(f.phase === "counter" || f.phase === "reply")) return;
    const id = setTimeout(
      () => {
        if (f.phase === "counter") {
          const next = counter(f);
          set(next);
          fx(next.you.hp < focus(f.you, f.intentTo).hp ? "miss" : "pick");
          buzz(35);
        } else set(nextTurn(f));
      },
      f.phase === "counter" ? 1080 : 1280,
    );
    return () => clearTimeout(id);
  }, [f, screen, confirm, fx]);
  function draw() {
    if (!f || f.phase !== "draw") return;
    const box = gap.current?.getBoundingClientRect();
    const source = drawStack.current?.getBoundingClientRect();
    if (box && source)
      setOrigin({
        ...origin,
        dx: source.left + source.width / 2 - box.left - box.width / 2,
        dy: source.top + source.height / 2 - box.top - box.height / 2,
      });
    set(drawCard(f));
    fx("pick");
    buzz(12);
  }
  function cast(id: string) {
    const box = fan.current?.querySelector('[aria-pressed="true"]')?.getBoundingClientRect();
    const dest = mat.current?.getBoundingClientRect();
    if (box && dest)
      setOrigin({
        ...origin,
        x: box.left + box.width / 2 - dest.left - dest.width / 2,
        y: box.top + box.height / 2 - dest.top - dest.height / 2,
      });
    select("");
    if (!f || f.phase !== "play") return;
    const next = playTrick(f, id);
    if (next === f) return;
    set(next);
    buzz(next.combo ? 65 : 16);
    fx(next.phase === "won" || next.combo ? "win" : next.you.table?.suit === "Guard" ? "pick" : "hit");
    if (next.phase === "won") {
      const pending = offer(book.owned, cards).map((c) => c.id);
      save({ ...book, pending, wins: book.wins + 1, cups: book.cups + Number(f.stage === 2) });
    }
  }
  function claim(c: Trick) {
    save({ ...book, pending: [], owned: [...new Set([...book.owned, c.id])], equipped: c.id });
    const list = [...cards, c];
    stack(list);
    fx("win");
    buzz(30);
    if (!f || f.phase !== "won") go("home");
    else if (f.stage === 2) go("champion");
    else {
      set(fight(list, f.stage + 1, f.level, Math.random, starter.id));
      go("race");
    }
  }
  const enemy = f && rivals[f.stage];
  const won = f?.phase === "won",
    lost = f?.phase === "lost";
  const table =
    f?.you.table ?? f?.rival.table ?? (won ? f?.you.discard.at(-1) : lost ? f?.rival.discard.at(-1) : undefined);
  const theirs = lost || !!f?.rival.table;
  const chosen = f && selected && preview(f.you, selected);
  const attacker = f && focus(f.rival, f.intentFrom);
  const threatened = f && focus(f.you, f.intentTo);
  const intent = f && attacker && preview(attacker, f.intent);
  const hit = chosen && f && impact(chosen, f.rival);
  const cancels = !!(hit && f && f.rival.driver.id === f.intentFrom && hit.damage >= f.rival.hp);
  const guarded = !!(chosen?.block && f && f.you.driver.id === f.intentTo);
  const forecast =
    threatened && chosen && guarded
      ? { ...threatened, hp: chosen.nextHp, shield: threatened.shield + chosen.block }
      : threatened;
  const playing = f?.phase === "play";
  const planning = playing || drawing;
  const pickUnit = (side: "you" | "rival", id: string) => {
    if (!f || !playing) return;
    set(targetCar(f, side, id));
    fx("pick");
    buzz(9);
  };
  const canLeave = screen === "race" && !won && !lost;
  function back() {
    if (screen === "home") onBack();
    else if (canLeave) ask(!confirm);
    else if (screen === "race" && won) go("loot");
    else go("home");
  }
  const scene = (
    <div className={k.banner}>
      <Street gap={10} finish={screen === "champion"} />
      <div>
        {screen === "champion" ? "CIRCUIT" : "DRIFT"}
        <br />
        <em>{screen === "champion" ? "CHAMPION" : "KNOCKOUT"}</em>
      </div>
    </div>
  );
  return (
    <>
      <header className={s.row}>
        {screen === "loot" ? (
          <span className={s.tag}>Victory</span>
        ) : (
          <button className={s.mini} onClick={back}>
            ‹ {screen === "home" ? "Play" : canLeave ? "Leave" : screen === "race" && won ? "Reward" : "Home"}
          </button>
        )}
        <span className={s.brand}>
          K.O. <em>3v3</em>
        </span>
        <button className={s.mini} onClick={toggle}>
          {muted ? "Sound off" : "Sound on"}
        </button>
      </header>
      {local && <small role="alert">Storage unavailable. Rewards last for this session.</small>}
      {confirm ? (
        <>
          <h2>End this run?</h2>
          <p>Cards already unlocked stay in your collection.</p>
          <button className={s.primary} onClick={() => ask(false)}>
            Resume
          </button>
          <button onClick={() => go("home")}>End run</button>
        </>
      ) : screen === "home" ? (
        <>
          {scene}
          <div className={k.route}>
            {rivals.map((r, i) => (
              <span key={r.name}>
                <small>{i === 2 ? "BOSS" : "RIVAL " + (i + 1)}</small>
                {r.name} · {r.car}
              </span>
            ))}
          </div>
          <p>
            Knock out all three rival cars. Tap your driver, pick a target and play one card. Guard the car under threat
            or take out the attacker to cancel their turn. Draw after each exchange.
          </p>
          {children}
          <b>Your three cars · Pick a lead</b>
          <div className={k.garage}>
            {garage.map((car) => (
              <button
                key={car.id}
                aria-pressed={starter.id === car.id}
                aria-label={"Start with " + car.name}
                onClick={() => {
                  pickCar(car.id);
                  fx("pick");
                }}
              >
                <Face car={car} />
                <b>{power(car)} HP</b>
              </button>
            ))}
          </div>
          <div className={k.statGuide}>
            <b>Move damage · +1 per 3 matching stat points</b>
            <div>
              {(Object.keys(starter.stats) as (keyof typeof starter.stats)[]).map((stat) => (
                <span key={stat}>
                  {statName(stat)} {starter.stats[stat]} <b>+{moveBonus(starter.stats[stat])}</b>
                </span>
              ))}
            </div>
          </div>
          <small>
            {starter.name} · {starter.talent.name} T{abilityTier(starter.source)} · {abilitySuit(starter.talent.id)} ·{" "}
            {partner ? "Crew match: " + partner.name : "Pairs with " + starter.talent.crew}
          </small>
          {options.length ? (
            <button className={s.primary} onClick={() => go("loot")}>
              Open saved reward pack ★
            </button>
          ) : (
            <button className={s.primary} onClick={start}>
              Deal my hand · Tier {Math.min(5, book.cups) + 1} →
            </button>
          )}
          <button className={k.album} onClick={() => go("collection")}>
            ★ Rare cards · {book.owned.length}/{prizes.length}
            <small>{picked ? "Equipped · " + picked.name : "Win a fight to unlock your first card"} →</small>
          </button>
          <small>
            {book.wins} {book.wins === 1 ? "win" : "wins"} · {book.cups} {book.cups === 1 ? "cup" : "cups"} ·{" "}
            {local ? "Session only" : "Saved on this device"}
          </small>
          <div className={s.levels}>
            <button className={s.mini} onClick={classic}>
              Stat battle
            </button>
            <button className={s.mini} onClick={arcade}>
              Timed Arcade
            </button>
          </div>
        </>
      ) : screen === "collection" ? (
        <>
          <h2>Rare cards</h2>
          <p>
            Tap an unlocked card to add it to your next opening hand. Tap again to unequip. These cards are for Drift
            K.O. on this device.
          </p>
          <div className={k.hand}>
            {prizes.map((c) => (
              <Card
                key={c.id}
                card={c}
                disabled={!book.owned.includes(c.id)}
                selected={picked?.id === c.id}
                click={() => save({ ...book, equipped: picked?.id === c.id ? "" : c.id })}
              />
            ))}
          </div>
          <button className={s.primary} onClick={() => go("home")}>
            Done · {picked?.name ?? "No bonus card"}
          </button>
        </>
      ) : screen === "loot" ? (
        <>
          <div className={k.tear}>★ RARE DROP ★</div>
          <h2>Pick one to keep</h2>
          <p>Your pick goes into your next opening hand. Change your equipped card anytime in Rare cards.</p>
          <div className={k.hand}>
            {options.map((c) => (
              <div className={k.prize} key={c.id}>
                <Card card={c} click={() => claim(c)} />
                <small>{book.owned.includes(c.id) ? "Owned" : "NEW"}</small>
              </div>
            ))}
          </div>
          <small>
            {!f
              ? "Your reward is safe. Pick a card to return home."
              : f?.stage === 2
                ? "Pick a card to claim the cup."
                : "Your next fight starts at full HP."}
          </small>
        </>
      ) : screen === "champion" ? (
        <>
          {scene}
          <h2>Three rivals down!</h2>
          <p>
            {picked?.name} equipped.{" "}
            {book.cups < 6 ? "Your next circuit has tougher rivals." : "You’ve reached the top tier."}
          </p>
          <button className={s.primary} onClick={start}>
            Run it back · Tier {Math.min(5, book.cups) + 1}
          </button>
          <button onClick={() => go("collection")}>View rare cards</button>
        </>
      ) : f && enemy ? (
        <>
          <div className={k.board}>
            <TeamRow
              side={f.rival}
              rival
              marked={planning ? f.intentFrom : ""}
              onPick={(id) => pickUnit("rival", id)}
              disabled={!playing || chosen?.damage === 0}
              hint={!playing ? enemy.name : chosen?.damage === 0 ? "Support only" : "Tap an attack target"}
              struck={table && !theirs && f.popup?.startsWith("−") ? f.rival.driver.id : undefined}
            />
            <div className={k.exchange} role="status">
              {planning && intent && attacker && forecast ? (
                <>
                  <strong>
                    Turn {f.turn} · Rival {attacker.driver.name}{" "}
                    {intent.damage ? "→ your " + forecast.driver.name : "supports itself"}
                  </strong>
                  <span>
                    {cancels
                      ? "K.O. cancels their play"
                      : (f.intent.car ? "Assist · " : "") + f.intent.name + " · " + combatCaption(intent, forecast)}
                  </span>
                </>
              ) : (
                <strong>{f.message}</strong>
              )}
              <div className={k.mat} ref={mat}>
                {table ? (
                  <div
                    className={k.played}
                    key={f.log.length}
                    data-side={theirs ? "rival" : "you"}
                    data-suit={table.suit}
                    data-end={won || lost}
                    style={
                      theirs ? undefined : ({ "--fromX": origin.x + "px", "--fromY": origin.y + "px" } as CSSProperties)
                    }
                  >
                    <b>
                      {theirs ? enemy.name : "You"} · {table.suit}
                    </b>
                    <Icon card={table} />
                    <strong>{table.name}</strong>
                  </div>
                ) : null}
                {table && (
                  <div key={"hit" + f.log.length} data-side={theirs ? "rival" : "you"} className={k.impact}>
                    {f.popup}
                  </div>
                )}
              </div>
            </div>
            <TeamRow
              side={f.you}
              rival={false}
              marked={planning && intent?.damage ? f.intentTo : ""}
              onPick={(id) => pickUnit("you", id)}
              disabled={!playing}
              hint={
                !playing
                  ? drawing
                    ? "Draw to continue"
                    : "Your team"
                  : chosen?.suit === "Guard"
                    ? "Tap a car to guard"
                    : chosen?.charge
                      ? "Tap a car to boost"
                      : chosen?.crewCard
                        ? "Tap to assign crew"
                        : "Tap your driver"
              }
              struck={theirs && !f.interrupted && f.popup?.startsWith("−") ? f.intentTo : undefined}
            />
            <div className={k.ownStats}>
              <span>Hand · {f.you.hand.length} / 5</span>
              <button
                disabled={!f.you.discard.length || f.phase !== "play"}
                onClick={() => peek(!inspect)}
                aria-expanded={inspect}
              >
                Discard · {f.you.discard.length} ↗
              </button>
            </div>
          </div>
          {won || lost ? (
            <>
              <h2>{won ? enemy.name + " defeated" : "Run over"}</h2>
              <small>
                {f.turn} turns · {f.you.combos} triples ·{" "}
                {won
                  ? "Rare card earned"
                  : enemy.name + " had " + team(f.rival).filter((u) => u.hp > 0).length + " cars left"}
              </small>
              {won ? (
                <button
                  className={s.primary}
                  onClick={() => {
                    fx("go");
                    go("loot");
                  }}
                >
                  Open reward pack ★
                </button>
              ) : (
                <>
                  <button className={s.primary} onClick={start}>
                    New run →
                  </button>
                  <button onClick={() => go("home")}>Back to garage</button>
                </>
              )}
            </>
          ) : (
            <>
              <div className={k.combo}>
                {(["Hit", "Guard", "Boost"] as const).map((t) => (
                  <b key={t} data-suit={t} data-lit={f.you.chain.includes(t)}>
                    {f.you.chain.includes(t) ? "✓ " : ""}
                    {t}
                  </b>
                ))}
                <span>All 3 = +8 hit</span>
              </div>
              {inspect ? (
                <>
                  <div className={s.row}>
                    <b>Your discard pile</b>
                    <button className={s.mini} onClick={() => peek(false)}>
                      Back to hand
                    </button>
                  </div>
                  <div className={k.hand}>
                    {[...f.you.discard].reverse().map((c) => (
                      <Card key={c.id} card={c} disabled click={() => {}} />
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className={k.controls}>
                    <button
                      className={k.deck}
                      ref={drawStack}
                      disabled={!drawing}
                      onClick={draw}
                      aria-label={"Draw one card · " + f.you.pile.length + " left"}
                    >
                      <i>KO</i>
                      <span>{f.you.pile.length ? "Draw · " + f.you.pile.length : "Shuffle"}</span>
                    </button>
                    {selected ? (
                      <div className={k.pick}>
                        {chosen && selected.move && (
                          <small>
                            {statName(selected.move.stat)} {f.you.driver.stats[selected.move.stat]} · {selected.damage}{" "}
                            base + {chosen.statBonus} stat{chosen.crewBonus ? " + " + chosen.crewBonus + " crew" : ""}
                            {chosen.boostUsed ? " + " + chosen.boostUsed + " boost" : ""}
                            {chosen.combo ? " + 8 triple" : ""} = {chosen.damage} hit
                          </small>
                        )}
                        {chosen && selected.car && <small>Assist · {carEffect(selected.car)} included</small>}
                        <button className={s.primary} onClick={() => cast(selected.id)} disabled={f.phase !== "play"}>
                          Play {selected.suit} · {f.you.driver.name}
                          {chosen && hit && (
                            <span className={k.outcome}>
                              {[
                                chosen.block && "+" + chosen.block + " shield",
                                chosen.heal && "+" + chosen.heal + " HP",
                                chosen.charge && "+" + chosen.charge + " boost",
                                chosen.damage &&
                                  (hit.damage >= f.rival.hp ? "K.O." : hit.damage + " dmg") +
                                    " → " +
                                    f.rival.driver.name,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          )}
                        </button>
                      </div>
                    ) : (
                      <strong role="status">
                        {drawing
                          ? "Tap the deck to draw one"
                          : f.phase === "play"
                            ? "Choose a card from your hand"
                            : theirs
                              ? enemy.name + " plays…"
                              : "Your play…"}
                      </strong>
                    )}
                  </div>
                  <div className={k.hand + " " + k.playerFan} ref={fan}>
                    {Array.from({ length: 5 }, (_, i) => {
                      const side = f.you;
                      const style = {
                        "--offset": (i - 2) * 7 + "deg",
                        "--drop": (i - 2) ** 2 * 5 + "px",
                        "--drawX": origin.dx + "px",
                        "--drawY": origin.dy + "px",
                      } as CSSProperties;
                      if (i === side.slot)
                        return (
                          <div key="gap" ref={gap} style={style} className={k.gap}>
                            +
                          </div>
                        );
                      const card = side.hand[side.slot !== undefined && i > side.slot ? i - 1 : i];
                      const c = preview(side, card);
                      return (
                        <div
                          className={k.slot}
                          data-new={side.drawn === c.id}
                          key={c.id}
                          style={style}
                          data-up={selection === c.id}
                        >
                          <Card
                            card={c}
                            description={
                              combatCaption(c, f.rival) +
                              (card.crewCard
                                ? " · Moves +" + crewPower(side.driver, card.crewCard)
                                : card.move && c.crewBonus
                                  ? " · Crew +" + c.crewBonus + " incl."
                                  : "")
                            }
                            selected={selection === c.id}
                            click={() => {
                              select(selection === c.id ? "" : c.id);
                              fx("pick");
                            }}
                            disabled={f.phase !== "play"}
                          />
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          )}
          <details className={s.guide}>
            <summary>How to play · Battle log</summary>
            <p>
              Pick one card from your hand. Tap a friendly car to use its stats and receive any shield, boost, healing
              or crew. Tap a rival car to target the damage. Check the preview, then play. A defeated car stays out.
              Knock out all three rivals to win.
            </p>
            <p>
              Next marks the rival about to act. Incoming marks their target. Knock out the attacker to cancel that
              move. Draw one card from the glowing deck after each exchange. Discards reshuffle automatically.
            </p>
            <p>
              HP is the sum of the four stats. Every 3 points of the matching stat add 1 move damage. Shield absorbs
              damage one for one. Boost stays on that car until its next hit. Play Hit, Guard and Boost in any order
              across three turns for +8 damage.
            </p>
            <p>
              Car cards lend their printed ability to your selected driver. Crew stay with the chosen car until
              replaced. They add +1 to moves, or +3 with a match. Matching crew also deal +2 when played.
            </p>
            {f.log.map((line, i) => (
              <small key={i}>{line}</small>
            ))}
          </details>
        </>
      ) : null}
    </>
  );
}
