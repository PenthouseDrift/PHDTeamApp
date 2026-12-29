import { useRef, type CSSProperties, type ReactNode } from "react";
import { buzz } from "@/tcg/ui/feedback";
import styles from "./pack-fan.module.css";

const wrappers = [1, 2, 3, 4, 5];
const count = wrappers.length;
const half = Math.floor(count / 2);

export function PackFan({
  index,
  select,
  locked,
  opening,
  children,
  name,
  artwork,
  open,
}: {
  index: number;
  select: (i: number) => void;
  locked: boolean;
  opening: boolean;
  children: ReactNode;
  name: string;
  artwork: ReactNode;
  open: () => void;
}) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const suppress = useRef(false);
  function pick(i: number) {
    if (locked || opening) return;
    const next = (i + count) % count;
    if (index !== next) {
      buzz(9);
      select(next);
    }
  }
  return (
    <div
      className={styles.fan}
      data-opening={opening}
      role="group"
      aria-label={`Choose a ${name} pack`}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          pick(index + (e.key === "ArrowRight" ? 1 : -1));
        }
      }}
    >
      {!opening && (
        <div className={styles.title}>
          <b>Pick your pack</b>
          <span>Swipe or tap to choose · Same odds in every pack</span>
        </div>
      )}
      <div
        className={styles.reel}
        onPointerDown={(e) => {
          if (locked || opening || !e.isPrimary || e.button !== 0 || (e.target as Element).closest(".pc-swipe-zone"))
            return;
          suppress.current = false;
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
          (e.target as Element).setPointerCapture(e.pointerId);
        }}
        onPointerCancel={() => {
          start.current = null;
        }}
        onPointerUp={(e) => {
          const from = start.current;
          if (!from || from.id !== e.pointerId) return;
          start.current = null;
          const dx = e.clientX - from.x;
          if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(e.clientY - from.y)) {
            suppress.current = true;
            pick(index + (dx < 0 ? 1 : -1));
          }
        }}
      >
        {wrappers.map((wrapper, i) => {
          const offset = ((i - index + count + half) % count) - half;
          const distance = Math.abs(offset);
          return (
            <div
              key={wrapper}
              className={styles.slot}
              data-centre={!distance}
              aria-hidden={distance > 1 || undefined}
              style={
                {
                  "--x": offset * 83 + "%",
                  "--rotate": offset * 9 + "deg",
                  "--size": 1 - distance * 0.19,
                  "--down": distance * 9 + "%",
                  zIndex: 5 - distance,
                  opacity: distance === 2 ? 0 : 1,
                } as CSSProperties
              }
            >
              {distance === 0 ? (
                children
              ) : (
                <button
                  type="button"
                  key={i}
                  className={styles.side}
                  disabled={locked || opening || distance > 1}
                  aria-label={`Select ${name} pack ${wrapper}`}
                  onClick={(e) => {
                    if (!e.detail || !suppress.current) pick(i);
                  }}
                >
                  {artwork}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {!opening && (
        <div className={styles.footer}>
          <div className={styles.nav}>
            <button type="button" disabled={locked} onClick={() => pick(index - 1)} aria-label="Previous pack">
              ‹
            </button>
            <div role="status">
              <strong className="sr-only">
                Pack {index + 1} of {count}
              </strong>
              <div className={styles.dots} aria-hidden>
                {wrappers.map((w, i) => (
                  <i key={w} data-on={index === i} />
                ))}
              </div>
            </div>
            <button type="button" disabled={locked} onClick={() => pick(index + 1)} aria-label="Next pack">
              ›
            </button>
          </div>
          <button className={styles.open} type="button" disabled={locked} onClick={open}>
            Open this pack
          </button>
          <span>Or swipe across the top seal</span>
        </div>
      )}
    </div>
  );
}
