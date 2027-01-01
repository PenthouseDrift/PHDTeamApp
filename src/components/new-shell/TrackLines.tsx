// Decorative hairpin, scaled to the available space without a remote image.
export function TrackLines() {
  const path = "M20 258 212 42C269 -22 356 48 307 117L252 196C207 262 303 298 345 231L490 0";
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 -z-10 h-full w-3/5 text-amber-400 [mask-image:linear-gradient(to_right,transparent,black)]"
      viewBox="0 0 400 210" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="currentColor">
      {[164, 144, 124, 104, 84, 64, 44].map(width => (
        <path key={width} d={path} strokeWidth={width} strokeOpacity=".033" />
      ))}
      <path d={path} strokeWidth="44" strokeOpacity=".4" />
      <path d={path} strokeWidth="41" stroke="#19191c" />
      <path d={path} strokeWidth="3" strokeDasharray="13 9" strokeOpacity=".68" />
    </svg>
  );
}
