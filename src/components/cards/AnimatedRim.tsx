import type { AnimatedBorder } from "@/lib/full-art-card";
import fx from "./rim.module.css";

const corners = [
  "",
  "translate(252 0) scale(-1 1)",
  "translate(252 352) scale(-1 -1)",
  "translate(0 352) scale(1 -1)",
];
const rim = { x: 2, y: 2, width: 248, height: 348, rx: 12, pathLength: 1000 };

export function AnimatedRim({
  effect,
  still,
}: {
  effect: AnimatedBorder;
  still: boolean;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 252 352"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={fx.rim}
      data-look={effect}
      data-still={still}
    >
      <rect {...rim} stroke="var(--edge)" strokeWidth="4" opacity=".8" />
      <rect
        {...rim}
        className={fx.stream}
        stroke="var(--tail)"
        strokeWidth="4"
        strokeDasharray="104 146"
      />
      <rect
        {...rim}
        className={fx.stream}
        stroke="#fffce1"
        strokeWidth="2"
        strokeDasharray="24 226"
      />
      {corners.map((transform, i) => (
        <g key={i} transform={transform}>
          {effect === "spirit" && (
            <g className={fx.spirit}>
              <path
                fill="#007586"
                stroke="#86fff7"
                d="M2 76Q-10 61 0 42Q-9 46 -8 55Q-16 35 2 21Q-5 22 -6 27Q-9 10 11 3Q19 -6 29 -4Q25 -1 22 3Q38 -4 47 0Q36 6 25 6Q5 4 5 30Q-3 54 2 76Z"
              />
              <path fill="#b7ffed" d="M-2 41L-4 28L0 31L3 18L8 10L4 26Z" />
              <path
                fill="#ffce60"
                stroke="#80381a"
                d="M-2 -2L11 1L12 12L1 10Z"
              />
              <path fill="#ae351b" d="M1 1L9 3L8 8L3 7Z" />
            </g>
          )}
          {effect === "horns" && (
            <g className={fx.armor}>
              <path
                fill="#b6061c"
                stroke="#ffad22"
                d="M3 64L-4 31L1 34L-4 2L25 -3L22 2L53 0L28 8L15 6L6 16Z"
              />
              <path
                fill="#ffe48b"
                stroke="#a14201"
                d="M8 15Q-9 9 -9 -10Q-1 1 13 3L6 7ZM13 4L39 -6L24 4Z"
              />
              <path fill="#ff572b" d="M-1 15L5 8L2 25Z" />
            </g>
          )}
          {effect === "petals" && (
            <>
              <path
                stroke="#67355b"
                strokeWidth="2"
                d="M1 57Q8 10 2 3Q20 8 53 -2M4 32L-4 21M28 4L37 10"
              />
              {[
                [5, 5, 1],
                [-2, 25, 0.6],
                [32, 5, 0.7],
              ].map(([x, y, size]) => (
                <g key={x} transform={`translate(${x} ${y}) scale(${size})`}>
                  <g className={fx.flower}>
                    {[0, 72, 144, 216, 288].map((a) => (
                      <path
                        key={a}
                        transform={`rotate(${a})`}
                        fill="#ffe4f2"
                        stroke="#f875af"
                        strokeWidth=".7"
                        d="M0 0 Q-8 -7 -2 -11L0 -9L2 -11Q8 -7 0 0Z"
                      />
                    ))}
                    <circle r="2.4" fill="#ffbc59" />
                  </g>
                </g>
              ))}
            </>
          )}
          {effect === "electric" && (
            <g className={fx.arc}>
              <path
                stroke="var(--edge)"
                strokeWidth="3"
                d="M-1 97L4 77L-4 82L2 52L-3 58L4 26L0 31L4 12L14 2L34 -3L27 2L72 -2"
              />
              <path
                stroke="white"
                strokeWidth="1.1"
                d="M-1 97L4 77L-4 82L2 52L-3 58L4 26L0 31L4 12L14 2L34 -3L27 2L72 -2 M2 52L-6 45L-4 42L-8 36M34 -3L48 -6L45 -3L59 -5"
              />
            </g>
          )}
          {effect === "surf" && (
            <g className={fx.swell}>
              <path
                fill="#063257"
                stroke="#fff4ce"
                strokeWidth="1.4"
                d="M2 77C4 49 -9 38 -2 25C-1 34 4 31 3 19Q1 4 19 2C38 2 32 -7 23 -4C41 -17 45 7 66 1Q52 9 25 5Q5 5 6 28Q7 59 2 77Z"
              />
              <path
                stroke="#3ce5ea"
                strokeWidth="1.8"
                d="M2 49Q-3 4 16 4T38 1"
              />
              <path
                stroke="#fff2c9"
                strokeWidth="2.8"
                strokeDasharray="0.2 6"
                d="M-3 69Q-12 8 9 -2T60 -4"
              />
              <path
                stroke="#ffd074"
                strokeWidth="2"
                d="M2 8L-2 0L5 4L10 -3L8 6Z"
              />
            </g>
          )}
          {effect === "corona" && (
            <g className={fx.flare}>
              <path
                fill="#ff7535"
                d="M5 6L-5 -6L7 4L29 -1L10 7L16 16L7 10L0 33Z"
              />
              <path fill="#ffface" d="M1 1L7 5L22 1L9 8L13 13L6 9L1 23L4 8Z" />
              <path
                stroke="#ffc163"
                strokeWidth="1.7"
                d="M-4 42Q-7 0 39 -5M-3 50L-3 59M44 -5L59 -5"
              />
            </g>
          )}
        </g>
      ))}
      {effect === "corona" &&
        [0, 252].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path
              className={fx.sparks}
              stroke="#ffbf70"
              strokeWidth="2"
              strokeDasharray="2 27 6 57 1 33"
              d="M-4 57V298M4 38V310"
            />
          </g>
        ))}
    </svg>
  );
}
