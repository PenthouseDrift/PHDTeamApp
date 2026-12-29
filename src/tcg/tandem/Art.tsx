import type { Car } from "./deck";
import styles from "./game.module.css";

export function CarArt({ car, index }: { car: Car; index: number }) {
  const boxy = car.name === "E30" || car.name === "AE86";
  const colors: Record<string, string> = {
    "180SX": "#ffc049",
    "RX-7": "#68acff",
    "GT-R": "#c1c7d4",
    AE86: "#d6faff",
    E30: "#fa634d",
  };
  const paint = colors[car.name] ?? ["#ffc049", "#77dfe1", "#fa8166"][index % 3];
  if (car.image)
    return <div className={styles.photo} style={{ backgroundImage: "url(" + JSON.stringify(car.image) + ")" }} />;
  return (
    <svg viewBox="0 0 220 113" className={styles.art} aria-hidden>
      <path d="M0 90 L220 24V72L0 108Z" fill={paint} opacity=".13" />
      {[0, 1, 2].map((n) => (
        <path key={n} d="M0 75L210 15" transform={"translate(0," + n * 4 + ")"} stroke={paint} opacity=".45" />
      ))}
      <g transform="translate(5 9) rotate(-6 100 60)">
        <ellipse cx="101" cy="83" rx="100" ry="9" fill="#080a10" />
        <path
          d={
            boxy
              ? "M6 68L9 38L42 36L60 12H117L151 38L199 46L205 54V78L7 77Z"
              : "M6 68L12 41L47 37L75 17L118 17L152 41L190 49L204 59L205 78L7 77Z"
          }
          fill={paint}
          stroke="#070c14"
          strokeWidth="3"
        />
        <path d={boxy ? "M46 38L62 16H115L144 39Z" : "M47 40L77 21H115L144 42Z"} fill="#1c2737" />
        <path d="M85 22L78 42M119 23L126 41" stroke={paint} strokeWidth="4" />
        <path d="M86 22H111L123 33L96 31Z" fill="#6f8c9b" />
        <path d="M13 44L7 30H39L43 34H15L21 44Z M8 56L200 61V65L8 60Z M3 76L210 77V81H3Z" fill="#10131b" />
        <path d="M65 48H135L106 73H45Z" fill="#303746" />
        <path d="M80 48H89L67 74H58ZM94 48H99L77 74H72Z" fill="white" />
        <path d="M13 47H33V54H12Z" fill="#f33245" />
        <path d="M174 49L193 53L200 59L178 57Z" fill="#fff" />
        {[43, 161].map((x) => (
          <g key={x} transform={"translate(" + x + " 71)"}>
            <circle r="20" fill="#0c0d13" />
            <circle r="13" fill="#bbc3d4" />
            <circle r="10" fill="#252533" />
            <path d="M-10 0H10M0 -10V10M-7 -7L7 7M-7 7L7 -7" stroke="#b9c7db" strokeWidth="2" />
            <circle r="3" fill="#222531" />
          </g>
        ))}
      </g>
    </svg>
  );
}
