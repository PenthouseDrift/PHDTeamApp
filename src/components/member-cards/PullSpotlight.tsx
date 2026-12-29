import { type CSSProperties } from "react";
import type { MemberCard } from "@/lib/card-roll";
import type { Moment } from "./reveal-plan";
import fx from "./spotlight.module.css";

// Mount with the fan so the image can decode before the turn. CSS delays
// share the deal clock, even when the main thread is busy.
export function PullSpotlight({
  moment,
  card,
}: {
  moment: Moment;
  card: MemberCard;
}) {
  const { index, tier, duration, start, art } = moment;
  const { scene } = art;
  const petals = scene === "shrine" || scene === "blossom";
  const mythic = tier === "mythic";
  const legend = tier === "legend";
  const particles = mythic ? 20 : legend ? 15 : 10;
  return (
    <div
      key={index}
      aria-hidden
      className={fx.scene}
      data-scene={scene}
      style={
        {
          "--ink": art.ink,
          "--hot": art.hot,
          "--shade": art.shade,
          "--life": duration + "s",
          "--start": start + "s",
        } as CSSProperties
      }
    >
      <div className={fx.sky} />
      {scene === "kitsune" && (
        <>
          <div className={fx.moon} />
          {[0, 1].map((i) => (
            <svg
              key={i}
              className={fx.tails}
              viewBox="0 0 100 400"
              preserveAspectRatio="none"
            >
              {[0, 90, 180].map((y) => (
                <path
                  key={y}
                  transform={`translate(0 ${y})`}
                  fill="#03788c"
                  stroke="#67ffe1"
                  strokeWidth="3"
                  d="M98 231Q-30 158 20 87Q5 94 4 114Q-8 71 34 15Q23 53 63 83Q84 102 55 148Q64 114 41 112Q17 150 98 231Z"
                />
              ))}
            </svg>
          ))}
        </>
      )}
      {scene === "oni" && (
        <svg
          className={fx.horns}
          viewBox="0 0 360 440"
          preserveAspectRatio="none"
        >
          {[0, 1].map((i) => (
            <g key={i} transform={i ? "translate(360 0) scale(-1 1)" : ""}>
              <path
                fill="#b91025"
                stroke="#ffbf39"
                strokeWidth="3"
                d="M0 88L31 107L7 100L25 132L4 119L37 223L2 194L49 358L117 70Z"
              />
              <path
                fill="#ffb527"
                stroke="#fff0af"
                strokeWidth="2"
                d="M12 3Q18 85 126 98L90 47Q50 49 12 3Z"
              />
            </g>
          ))}
        </svg>
      )}
      {scene === "sakura" && (
        <>
          <div className={fx.sun} />
          <div className={fx.train} />
        </>
      )}
      {scene === "rain" && (
        <>
          <div className={fx.city} />
          <div className={fx.downpour} />
          <div className={fx.beam} />
          <div className={fx.beam} />
        </>
      )}
      {scene === "solar" && (
        <>
          <div className={fx.sunset} />
          <div className={fx.highway} />
        </>
      )}
      {scene === "tide" && (
        <>
          <div className={fx.redSun} />
          {[0, 1].map((side) => (
            <svg
              key={side}
              className={fx.wave}
              viewBox="0 0 360 480"
              preserveAspectRatio="none"
            >
              <path
                fill="#052f4c"
                stroke="#ffe8ba"
                strokeWidth="6"
                d="M-15 490V165Q6 34 89 39Q155 41 151 118Q120 67 77 101Q32 151 97 257T295 409L390 501Z"
              />
              <path
                fill="#328dab"
                stroke="#f9dfad"
                strokeWidth="3"
                d="M-20 355Q-5 24 115 66Q-19 61 89 274Q152 382 300 455Q37 409 -20 355"
              />
              <path
                fill="none"
                stroke="#fff2cc"
                strokeWidth="4"
                strokeDasharray="2 9"
                strokeLinecap="round"
                d="M0 139Q72 -65 165 109M-15 200Q44 399 190 422M0 297Q3 80 77 75"
              />
              <path
                fill="#ffebc5"
                d="M-4 161Q15 7 110 38Q158 47 161 126L139 91L133 112L110 83L99 96L70 81L54 109L38 99L30 131L24 121Z"
              />
            </svg>
          ))}
        </>
      )}
      {scene === "manga" && (
        <svg
          className={fx.burst}
          viewBox="-100 -100 200 200"
          preserveAspectRatio="none"
        >
          {Array.from({ length: 60 }, (_, i) => (
            <path
              key={i}
              transform={`rotate(${i * 6})`}
              fill={i % 4 ? "#080705" : "var(--hot)"}
              d={`M-5 -150 H${2 + (i % 6)} L0 -${18 + ((i * 13) % 65)} Z`}
            />
          ))}
        </svg>
      )}
      {scene === "split" && (
        <>
          <div className={fx.panel} />
          <div className={fx.panel} />
        </>
      )}
      {scene === "aurora" && (
        <>
          <div className={fx.ribbon} />
          <div className={fx.ribbon} />
          <div className={fx.orbit} />
          <div className={fx.orbit} />
        </>
      )}
      {(scene === "eclipse" || scene === "oni") && (
        <>
          {scene === "eclipse" && <div className={fx.eclipse} />}
          <svg
            className={fx.bolt}
            viewBox="0 0 360 400"
            preserveAspectRatio="none"
            fill="none"
            stroke="var(--hot)"
            strokeWidth="2"
          >
            <path d="M134 33L38 106L60 101L5 178L34 165L9 264L41 225L16 350 M50 116L22 123L4 151 M215 0L339 87L310 83L357 170L330 158L352 272L327 246L348 360 M343 227L317 193L323 208L283 170" />
          </svg>
        </>
      )}
      {petals && (
        <>
          <div className={fx.sun} />
          <svg
            viewBox="0 0 360 400"
            className={fx.gate}
            preserveAspectRatio="none"
          >
            <path
              fill="#43090b"
              stroke="var(--ink)"
              strokeWidth="2"
              d="M42 50H62L52 355H25ZM298 50H318L335 355H308ZM16 78Q180 92 344 78V89Q180 103 16 89ZM0 27Q180 63 360 27L345 49Q180 82 15 49Z"
            />
            <path
              fill="none"
              stroke="var(--hot)"
              strokeWidth="4"
              d="M0 26Q180 62 360 26M33 350L50 91M327 350L310 91"
            />
          </svg>
        </>
      )}
      {(petals || scene === "split") && <div className={fx.smoke} />}
      {scene === "gold" && (
        <>
          <div className={fx.ring} />
          <div className={fx.ring} />
        </>
      )}
      {Array.from({ length: particles }, (_, i) => (
        <i
          key={i}
          className={
            petals || scene === "sakura"
              ? fx.petal
              : scene === "aurora"
                ? fx.star
                : fx.trail
          }
          style={
            {
              "--x": ((i * 37) % 100) + "%",
              "--y": ((i * 59) % 100) + "%",
              "--angle": i * 137.5 + "deg",
              "--delay": (i % 7) * 0.023,
              "--reach": 46 + ((i * 17) % 38) + "cqh",
            } as CSSProperties
          }
        />
      ))}
      {["manga", "gold", "split"].includes(scene) && (
        <div className={fx.slash} />
      )}
      <div className={fx.title}>{tier}</div>
      <div className={fx.name}>{card.name}</div>
    </div>
  );
}
