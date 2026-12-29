import { abilityTier, abilitySuit } from "../car-abilities";
import { useRef } from "react";
import { FullArtCard } from "@/components/cards/FullArtCard";
import { CarArt } from "./Art";
import { moveBonus, statName, crewPower, type Side } from "./circuit";
import { power, type Car, type Support } from "./deck";
import g from "./garage.module.css";

export function CrewArt({ crew }: { crew: Support }) {
  const src = crew.source?.imageUrl;
  return src ? (
    <div className={g.crewArt} style={{ backgroundImage: "url(" + JSON.stringify(src) + ")" }} />
  ) : (
    <span>⚙</span>
  );
}
export function Face({ car }: { car: Car }) {
  if (car.source?.imageUrl) return <FullArtCard card={car.source} flat showDurability={false} />;
  const color = ["180SX", "RX-7", "GT-R", "AE86", "E30"].indexOf(car.name);
  return (
    <div className={g.face} data-paint={color}>
      <strong>{car.name}</strong>
      <CarArt car={car} index={Math.max(0, color)} />
      <em>{car.talent.name}</em>
      <div>
        {Object.entries(car.stats).map(([key, value]) => (
          <span key={key}>
            {key}
            <b>{value}</b>
          </span>
        ))}
      </div>
    </div>
  );
}
export function Garage({ side, rival = false }: { side: Side; rival?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const car = side.driver,
    crew = side.activeCrew,
    boost = crewPower(car, crew);
  return (
    <>
      <button
        className={g.active}
        data-rival={rival}
        onClick={() => dialog.current?.showModal()}
        aria-label={(rival ? "Rival" : "Your") + " car and crew · " + car.name}
      >
        <div className={g.swap} data-shielded={side.shield > 0} key={car.id}>
          <Face car={car} />
        </div>
        <div className={g.attached} data-match={boost === 3} key={crew?.id}>
          {crew ? (
            <>
              <CrewArt crew={crew} />
              <b>Crew +{boost}</b>
            </>
          ) : (
            <b>+ Crew</b>
          )}
        </div>
      </button>
      <dialog
        className={g.detail}
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div>
          <button onClick={() => dialog.current?.close()}>Back to table</button>
          <div className={g.showcase}>
            <Face car={car} />
          </div>
          <h3>
            {car.name} · {car.talent.name} T{abilityTier(car.source)} · {abilitySuit(car.talent.id)}
          </h3>
          <p>
            {side.hp} / {power(car)} HP · {Object.values(car.stats).join(" + ")} = {power(car)} max HP
          </p>
          <p>Every 3 points add 1 damage to moves with that stat.</p>
          <div className={g.bonuses}>
            {(Object.keys(car.stats) as (keyof Car["stats"])[]).map((stat) => (
              <span key={stat}>
                {statName(stat)} {car.stats[stat]} <b>+{moveBonus(car.stats[stat])} damage</b>
              </span>
            ))}
          </div>
          <p>
            Best crew match · <b>{car.talent.crew}</b>
          </p>
          {crew ? (
            <>
              <h3>{crew.name}</h3>
              <p>
                {crew.category} · {boost === 3 ? "Matched! " : ""}+{boost} damage on drift moves until replaced.
              </p>
              {crew.source && (
                <div className={g.showcase}>
                  <FullArtCard card={crew.source} flat showDurability={false} />
                </div>
              )}
            </>
          ) : (
            <p>Play a Crew card to boost drift moves by 1. Match the car to boost them by 3.</p>
          )}
        </div>
      </dialog>
    </>
  );
}
