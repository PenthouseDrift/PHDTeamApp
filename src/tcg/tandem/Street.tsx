import type { Line } from "./deck";
import a from "./street.module.css";

function Coupe({ rival = false, line }: { rival?: boolean; line?: Line }) {
  return (
    <div className={rival ? a.enemy : a.player}>
      <svg viewBox="0 0 220 100" className={a.coupe} data-line={line} aria-hidden>
        <ellipse cx="109" cy="88" rx="104" ry="8" fill="#090718" />
        <path d="M190 55L340 46V83L190 64Z" fill="#fffde1" opacity=".28" />
        <path d="M8 71L-110 79L-30 69L-99 63L9 63" fill="currentColor" opacity=".64" />
        <path
          d="M9 52L17 40L55 36L85 18H130L163 41L198 49L212 61L214 82L8 80Z"
          fill="currentColor"
          stroke="#110e20"
          strokeWidth="3"
        />
        <path d="M11 55L18 42L54 39L83 24L65 43L166 43L202 54L62 48Z" fill="white" opacity=".52" />
        <path d="M61 39L88 21H128L157 41L102 39L105 22L99 22L95 40Z" fill="#14152e" />
        <path d="M109 23H126L145 37L121 33Z" fill="#9860ae" />
        <path d="M14 42L6 26H44L46 30H14L23 41Z M9 64L145 59L120 79H9ZM3 78L218 79V84H4Z" fill="#171329" />
        <path d="M69 75L93 51H105L82 75ZM88 75L112 51H116L94 75Z" fill="white" />
        <path d="M11 46H37L28 55H9Z" fill="#fc174d" />
        <path d="M181 50L200 54L209 62L188 59Z" fill="white" />
        <path d="M194 68H213M89 44H104" stroke="#171329" strokeWidth="4" />
        {[45, 166].map((x) => (
          <g key={x} transform={"translate(" + x + " 72)"}>
            <circle r="22" fill="#100e1e" />
            <circle r="15" fill="#cad9fc" />
            <circle r="12" fill="#343047" />
            <path d="M-12 0H12M0 -12V12M-8 -8L8 8M-8 8L8 -8" stroke="#eff7ff" strokeWidth="3" className={a.spin} />
            <circle r="4" fill="#171327" />
          </g>
        ))}
      </svg>
      <div className={a.smoke}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <i key={i} style={{ animationDelay: i * 0.083 + "s" }} />
        ))}
      </div>
    </div>
  );
}

export function Street({
  gap = 0,
  move,
  rival,
  impact = false,
  finish = false,
  paint = 0,
}: {
  gap?: number;
  move?: Line;
  rival?: Line;
  impact?: boolean;
  finish?: boolean;
  paint?: number;
}) {
  return (
    <div
      className={a.scene}
      data-racing={!!move}
      data-impact={impact}
      data-finish={finish}
      data-paint={paint}
      aria-hidden
    >
      <div className={a.sun} />
      <div className={a.city}>
        {[0, 1].map((k) => (
          <div key={k}>
            {Array.from({ length: 24 }, (_, i) => (
              <i key={i} style={{ height: 20 + ((i * 37) % 79) + "%" }}>
                {i % 6 === 1 && <b>{i % 4 === 1 ? "東京" : "峠"}</b>}
              </i>
            ))}
          </div>
        ))}
      </div>
      <div className={a.rail} />
      <div className={a.asphalt} />
      <div className={a.stripe} />
      {finish && <div className={a.flag} />}
      <div className={a.position} style={{ transform: "translateX(" + -gap + "%)" }}>
        <Coupe rival line={rival} />
      </div>
      <div className={a.position} style={{ transform: "translateX(" + gap + "%)" }}>
        <Coupe line={move} />
      </div>
      <div className={a.foreground} />
    </div>
  );
}
