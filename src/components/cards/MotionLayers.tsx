import type { CardMotion } from "@/lib/card-motion";
import fx from "./motion-layers.module.css";

// The art is a single print. Mask ambient light to the sky, leaving the
// central car silhouette clear. Near-camera effects cross the lower edges.
export function MotionLayers({ motion }: { motion: CardMotion }) {
  if (!motion.background && !motion.foreground) return null;
  return (
    <div aria-hidden className={fx.layers}>
      {motion.background && (
        <div className={fx.sky} data-look={motion.background} />
      )}
      {motion.foreground && (
        <div className={fx.front} data-look={motion.foreground}>
          {(motion.foreground === "sakura" ||
            motion.foreground === "kitsune") &&
            [5, 82, 26, 65, 93, 40, 16].map((x, i) => (
              <i
                key={x}
                style={{ left: x + "%", animationDelay: -i * 1.15 + "s" }}
              />
            ))}
        </div>
      )}
    </div>
  );
}
