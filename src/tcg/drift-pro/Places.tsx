import { destinations } from "./track";

// Small landscape illustrations keep the route picker usable before a 3D scene loads.
export function Places({
  place,
  select,
}: {
  place: number;
  select: (i: number) => void;
}) {
  return (
    <div className="places" role="group" aria-label="Free roam destination">
      {destinations.map((name, i) => (
        <button key={name} aria-pressed={place === i} onClick={() => select(i)}>
          <svg
            viewBox="0 0 132 64"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={"drSky" + i} x2="0" y2="1">
                <stop stopColor={["#7b3f72", "#22195b", "#2b6972"][i]} />
                <stop
                  offset="1"
                  stopColor={["#ffb65b", "#f351a4", "#c5eeb8"][i]}
                />
              </linearGradient>
            </defs>
            <rect width="132" height="64" fill={"url(#drSky" + i + ")"} />
            <circle
              cx={i === 2 ? 91 : 69}
              cy="31"
              r={i === 1 ? 10 : 17}
              fill={i === 1 ? "#ffd4ee" : "#ffda91"}
            />
            {i === 2 ? (
              <>
                <path
                  fill="#437d76"
                  d="M0 40L30 21 50 36 85 9 126 35 132 23V64H0Z"
                />
                <path
                  fill="#dafff1"
                  d="M68 22L85 9 102 20 88 16 84 19 81 15Z"
                />
                <path fill="#1c454a" d="M0 20L61 49 132 25V64H0Z" />
                {Array.from({ length: 17 }, (_, k) => (
                  <path
                    key={k}
                    transform={
                      "translate(" +
                      k * 8 +
                      " " +
                      (20 + Math.sin(k / 5) * 18) +
                      ")"
                    }
                    fill="#0b2932"
                    d="M0 0L7 22H-7Z"
                  />
                ))}
                <path
                  d="M60 41 Q96 43 65 48 T87 64H38 Q8 56 58 47 T60 41"
                  fill="#b7d0b0"
                />
              </>
            ) : (
              <>
                {Array.from({ length: 15 }, (_, k) => {
                  const h =
                    9 + ((17 * k + 5) % 23) + (k < 4 || k > 11 ? i * 18 : 0);
                  return (
                    <g
                      key={k}
                      transform={"translate(" + k * 9 + " " + (50 - h) + ")"}
                    >
                      <rect
                        width="10"
                        height={h}
                        fill={k % 2 ? "#242443" : "#363051"}
                      />
                      <path
                        stroke={i ? "#73edff" : "#ffc76c"}
                        strokeDasharray="2 2"
                        d="M2 3v10 M6 3v9"
                      />
                      {i === 1 && (
                        <rect
                          x="1"
                          y="4"
                          width="2"
                          height={h * 0.65}
                          fill={k % 2 ? "#fe459c" : "#51ded4"}
                        />
                      )}
                    </g>
                  );
                })}
                {i === 1 ? (
                  <path
                    fill="none"
                    stroke="#ff997f"
                    strokeWidth="2"
                    d="M35 47L41 4 47 47M36 34H46M38 22H44M37 39L45 31M45 39L37 31"
                  />
                ) : (
                  <path
                    fill="none"
                    stroke="#17172b"
                    strokeWidth="2"
                    d="M0 35 Q34 42 49 26Q66 42 106 26Q122 43 132 35M49 18V50M106 18V50"
                  />
                )}
                <path fill="#151629" d="M0 46H132V64H0Z" />
                <path fill="#45405e" d="M59 46H76L119 64H11Z" />
                <path
                  stroke="#ffcf9d"
                  strokeDasharray="3 3"
                  d="M66 47L63 64M69 47L72 64"
                />
              </>
            )}
          </svg>
          <strong>{name}</strong>
          <small>{["Skid pad", "Night streets", "Hairpins"][i]}</small>
        </button>
      ))}
    </div>
  );
}
