import { memo, useState } from "react";
import { centreDistance } from "@/lib/calculator";

function outline(teeth: number) {
  const points = [];
  for (let n = 0; n < teeth; n++) {
    for (const [offset, depth] of [
      [-0.35, -1.2],
      [-0.14, 1],
      [0.14, 1],
      [0.35, -1.2],
    ]) {
      const a = ((n + offset) * 2 * Math.PI) / teeth;
      points.push(((teeth + depth) * Math.cos(a)).toFixed(2) + "," + ((teeth + depth) * Math.sin(a)).toFixed(2));
    }
  }
  return "M" + points.join("L") + "Z";
}

const Wheel = memo(function Wheel({ teeth, small, spin }: { teeth: number; small: boolean; spin: boolean }) {
  const start = small || teeth % 2 ? 0 : 180 / teeth;
  const end = start + (small ? 360 : -360);
  const paint = small ? "#fbbf24" : "#cbd5e1";
  return (
    <g transform={`rotate(${start})`}>
      {spin && (
        <animateTransform
          attributeName="transform"
          type="rotate"
          from={String(start)}
          to={String(end)}
          dur={`${teeth / 9}s`}
          repeatCount="indefinite"
        />
      )}
      <path d={outline(teeth)} fill={paint} />
      <circle r={teeth * 0.85} fill={small ? "#714416" : "#293449"} />
      {[0, 60, 120, 180, 240, 300].map((angle) => (
        <circle key={angle} cx={teeth * 0.58} r={teeth * 0.18} fill="#0d1420" transform={`rotate(${angle})`} />
      ))}
      <circle r={teeth * 0.31} fill={paint} />
      <circle r={teeth * 0.18} fill="#0d1420" />
      <circle cy={-teeth * 0.78} r={teeth * 0.04} fill="white" />
    </g>
  );
});

export const GearPreview = memo(function GearPreview({ pinion, spur }: { pinion: number; spur: number }) {
  const [spin, setSpin] = useState(false);
  const height = 2 * Math.max(pinion, spur) + 10;
  return (
    <div className="gear-preview">
      <div className="flex justify-between text-xs font-bold">
        <span className="text-amber-300">{pinion}T pinion</span>
        <span>{spur}T spur</span>
      </div>
      <svg
        className="mx-auto h-40 w-full sm:h-52"
        role="img"
        aria-label={`${pinion} tooth pinion meshed with ${spur} tooth spur`}
        viewBox={`${-pinion - 4} ${-height / 2} ${2 * (pinion + spur) + 8} ${height}`}
      >
        <Wheel teeth={pinion} small spin={spin} />
        <g transform={`translate(${pinion + spur} 0)`}>
          <Wheel teeth={spur} small={false} spin={spin} />
        </g>
      </svg>
      <div className="flex items-center justify-between gap-1 text-xs">
        <span className="text-slate-300">48P centres · {centreDistance(spur, pinion).toFixed(2)} mm</span>
        <button
          type="button"
          aria-pressed={spin}
          className="min-h-10 rounded-lg border border-white/25 px-3 font-bold hover:bg-white/10"
          onClick={() => setSpin(!spin)}
        >
          {spin ? "Pause" : "Spin gears"}
        </button>
      </div>
    </div>
  );
});
