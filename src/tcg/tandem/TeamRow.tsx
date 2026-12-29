import { CarArt } from "./Art";
import { crewPower, team, type Side } from "./circuit";
import { power } from "./deck";
import s from "./team-row.module.css";

type RowProps = {
  side: Side;
  rival: boolean;
  marked: string;
  onPick: (id: string) => void;
  disabled: boolean;
  hint: string;
  struck?: string;
};

export function TeamRow({
  side,
  rival,
  marked,
  onPick,
  disabled,
  hint,
  struck,
}: RowProps) {
  const cars = team(side);
  const label = rival ? "Rival" : "You";
  const remaining = cars.filter((c) => c.hp > 0).length;
  return (
    <div
      className={s.row}
      data-rival={rival}
      role="group"
      aria-label={label + " · " + hint}
    >
      <div className={s.heading}>
        <b>
          {label} · {remaining}/{cars.length}
        </b>
        <span>{hint}</span>
      </div>
      <div className={s.cars}>
        {cars.map(({ driver, hp, charge, shield, activeCrew, lane }) => {
          const max = power(driver);
          const alive = hp > 0;
          const chosen = alive && side.driver.id === driver.id;
          const alert =
            alive && marked === driver.id ? (rival ? "Next" : "Incoming") : "";
          const crew = crewPower(driver, activeCrew);
          const summary = [
            rival ? "Rival" : "Your car",
            driver.name,
            alive ? hp + "/" + max + " HP" : "Knocked out",
            alert,
            shield && alive && shield + " shield",
            charge && alive && "+" + charge + " next hit",
            activeCrew && alive && activeCrew.name + " crew +" + crew,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <button
              type="button"
              key={driver.id}
              className={s.car}
              aria-pressed={chosen}
              aria-label={summary}
              title={summary}
              data-out={!alive}
              disabled={disabled || !alive}
              onClick={() => onPick(driver.id)}
            >
              <div className={s.art} aria-hidden>
                <CarArt car={driver} index={lane} />
                {chosen && <span className={s.check}>✓</span>}
                {alert && <span className={s.alert}>{alert}</span>}
                {!alive && <strong className={s.ko}>K.O.</strong>}
              </div>
              <b className={s.name}>{driver.name}</b>
              <span className={s.hp}>
                {hp}/{max} HP
              </span>
              <span className={s.bar}>
                <i
                  data-low={hp <= max * 0.3}
                  style={{ width: (hp / max) * 100 + "%" }}
                />
              </span>
              <span className={s.effects} aria-hidden>
                {alive && shield > 0 && (
                  <b title="Shield">
                    <svg viewBox="0 0 16 18">
                      <path d="M8 0 15 3V8Q15 14 8 18Q1 14 1 8V3Z" />
                    </svg>
                    {shield}
                  </b>
                )}
                {alive && charge > 0 && (
                  <b title="Next hit">
                    <svg viewBox="0 0 16 18">
                      <path d="M9 0 1 10H7L5 18 15 7H9L12 0Z" />
                    </svg>
                    {charge}
                  </b>
                )}
                {alive && activeCrew && (
                  <b title={activeCrew.name + " · crew bonus"}>
                    <svg viewBox="0 0 16 18">
                      <circle cx="8" cy="5" r="4" />
                      <path d="M1 17V14Q1 10 8 10Q15 10 15 14V17Z" />
                    </svg>
                    +{crew}
                  </b>
                )}
              </span>
              {struck === driver.id && (
                <i key={hp + "/" + shield} className={s.hit} aria-hidden />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
