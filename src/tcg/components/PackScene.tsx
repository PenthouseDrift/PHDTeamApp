/** Printed underneath the featured card on the two launch sets. */
export function PackScene({ flame }: { flame: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 160"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
    >
      {flame ? (
        <>
          <path
            fill="#ff5415"
            d="M0 112V43Q3 52 11 56Q7 42 15 29Q13 48 26 59L51 91Q76 66 79 28Q87 42 84 53Q96 44 98 24Q101 56 90 71L100 65V114Z"
          />
          <path
            fill="#ffb32d"
            d="M0 110V61L12 73Q8 65 9 55L30 78H73Q94 57 96 45Q93 66 82 81L100 72V112Z"
          />
          <path
            fill="#170d10"
            d="M0 126V87Q18 97 3 70Q26 90 17 60L67 72Q85 66 90 56Q89 69 78 85L97 78Q87 87 86 95L100 86V127Z"
          />
          <path
            fill="#ec4420"
            d="M0 114L14 99L4 104L23 85L18 100L36 90L29 110L61 106L86 87L81 98L100 90V116Z"
          />
          <path
            fill="#08090c"
            d="M0 143V112L26 99L14 108L58 102L76 95L71 102L100 95V144Z"
          />
          {Array.from({ length: 42 }, (_, i) => (
            <path
              key={i}
              fill={i % 2 ? "#ffc659" : "#ff662e"}
              transform={`translate(${(i * 37) % 99} ${26 + ((i * 23) % 85)}) rotate(28)`}
              d="M0 0L.7 3L0 5L-.3 3Z"
            />
          ))}
        </>
      ) : (
        <>
          <circle cx="50" cy="66" r="36" fill="#ffb490" />
          <circle
            cx="50"
            cy="66"
            r="33"
            fill="none"
            stroke="#ec493a"
            strokeWidth=".45"
          />
          <path
            fill="#e63d35"
            d="M0 72L11 60L18 65L46 38L54 38L80 63L88 56L100 70V114H0Z"
          />
          <path
            fill="#fff0d1"
            d="M27 57L46 38H54L71 55L59 49L61 55L49 45L38 54L41 48Z"
          />
          <path
            fill="#681427"
            d="M0 60L10 72L17 68L37 85L66 71L73 75L90 60L100 64V125H0Z"
          />
          <path fill="#190e1b" d="M0 76L26 97H65L100 71V124H0Z" />
          <path
            fill="#210e19"
            d="M4 38Q50 47 96 38L92 44Q50 52 8 44ZM11 49Q50 54 89 49V52Q50 57 11 52ZM14 44H19L17 94H10ZM81 44H86L90 94H83Z"
          />
          <path
            fill="none"
            stroke="#ff6259"
            strokeWidth="1.1"
            d="M8 45Q50 53 92 45M18 47L16 93M82 47L84 93"
          />
          {Array.from({ length: 26 }, (_, i) => (
            <ellipse
              key={i}
              fill="#ffb1ad"
              transform={`translate(${(i * 23) % 100} ${30 + ((i * 17) % 74)}) rotate(${i * 37})`}
              rx="1.6"
              ry=".65"
            />
          ))}
        </>
      )}
      <path
        fill="none"
        stroke="currentColor"
        opacity=".4"
        strokeWidth=".4"
        d="M5 12H95V148H5Z"
      />
    </svg>
  );
}
