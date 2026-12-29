import { DRIVING_STYLES, type DrivingStyle } from "../car-abilities";

export function DrivingStylePicker({
  value,
  onChange,
  remaining,
}: {
  value: DrivingStyle;
  onChange: (style: DrivingStyle) => void;
  remaining?: number;
}) {
  return (
    <fieldset className="my-2 rounded-2xl border border-white/10 bg-zinc-950/90 p-2 text-white">
      <legend className="px-2 text-[10px] font-black uppercase tracking-widest text-zinc-400">Driving style</legend>
      <div className="grid grid-cols-4 gap-1">
        {(Object.keys(DRIVING_STYLES) as DrivingStyle[]).map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={value === key}
            onClick={() => onChange(key)}
            className={`min-h-11 rounded-lg text-xs font-bold transition-colors ${value === key ? "bg-amber-400 text-zinc-950" : "bg-white/5"}`}
          >
            {DRIVING_STYLES[key].label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs text-zinc-300">
        {DRIVING_STYLES[value].hint.split(" · ")[0]}
        {value === "conservative" ? " · +25% shield" : ""} · {DRIVING_STYLES[value].wear} durability used
        {remaining != null && (
          <span className={remaining <= DRIVING_STYLES[value].wear ? "text-rose-300 font-bold" : ""}>
            {" "}
            ·{" "}
            {remaining <= DRIVING_STYLES[value].wear
              ? "Repair needed after race"
              : remaining - DRIVING_STYLES[value].wear + " left"}
          </span>
        )}
      </p>
    </fieldset>
  );
}
