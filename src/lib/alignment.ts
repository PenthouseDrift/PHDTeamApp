// Steering and alignment geometry for the garage alignment guide.
// Angles are in degrees. Sign conventions match the setup form (CalibrationForm):
// camber is negative when the top of the wheel leans in; toe is per wheel,
// positive for toe-in and negative for toe-out; Ackermann is a percentage where 0 is
// parallel steering, 100 is full (ideal) Ackermann and negative is reverse.
// The suspension settings (squat, shock angle, active camber and toe) are not
// in the setup form; their ranges are typical of 1/10 RWD drift chassis.
// Suspension movement is illustrative: it shows direction and rough size, not
// a measured simulation of any one chassis.

export type Alignment = {
  frontCamber: number;
  rearCamber: number;
  frontToe: number;
  rearToe: number;
  frontCaster: number;
  ackermann: number;
  steeringAngle: number;
  /** Rear lower arm pivot angle. Positive is anti-squat, negative is pro-squat. */
  antiSquat: number;
  /** Rear shock angle from vertical. More angle lays the shock down. */
  rearShockAngle: number;
  rearShockLower: number;
  frontShockAngle: number;
  frontShockLower: number;
  frontToeGain: number;
  /** Camber change over 5 mm of compression. Negative gains negative camber. */
  frontCamberGain: number;
  rearCamberGain: number;
  /** Rear toe change over 5 mm of compression. Positive gains toe-in. */
  rearUpperHeight: number;
  rearUpperOffset: number;
  rearToeHeight: number;
  rearToePickup: number;
  rearToeGain: number;
};

/** A typical 1/10 RWD drift chassis, in millimetres. */
export const chassis = { wheelbase: 257, track: 190 };

/** A common starting point for a modern RWD drift chassis. */
export const baseline: Alignment = {
  frontCamber: -6,
  rearCamber: -1,
  frontToe: -1,
  rearToe: 1.5,
  frontCaster: 8,
  ackermann: 0,
  steeringAngle: 60,
  antiSquat: 1,
  rearShockAngle: 25,
  rearShockLower: 72,
  frontShockAngle: 10,
  frontShockLower: 72,
  frontToeGain: 0,
  frontCamberGain: -1.5,
  rearCamberGain: -1,
  rearUpperHeight: 0,
  rearUpperOffset: 0,
  rearToeHeight: 0,
  rearToePickup: 14,
  rearToeGain: 1,
};

/** Input ranges. The first seven match the setup form so saved values fit. */
export const limits: Record<keyof Alignment, [number, number, number]> = {
  frontCamber: [-20, 20, 0.5],
  rearCamber: [-20, 20, 0.5],
  frontToe: [-20, 20, 0.5],
  rearToe: [-20, 20, 0.5],
  frontCaster: [0, 30, 1],
  ackermann: [-100, 100, 5],
  steeringAngle: [0, 90, 1],
  antiSquat: [-3, 3, 0.5],
  rearShockAngle: [-15, 45, 1],
  rearShockLower: [50, 90, 1],
  frontShockAngle: [-15, 45, 1],
  frontShockLower: [50, 90, 1],
  frontToeGain: [-3, 3, 0.5],
  frontCamberGain: [-4, 2, 0.5],
  rearCamberGain: [-4, 2, 0.5],
  rearUpperHeight: [-6, 6, 0.5],
  rearUpperOffset: [-6, 6, 0.5],
  rearToeHeight: [-5, 5, 0.5],
  rearToePickup: [0, 22, 1],
  rearToeGain: [-2, 3, 0.5],
};

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function clamp(key: keyof Alignment, value: number) {
  const [min, max, step] = limits[key];
  const snapped = Math.round(value / step) * step;
  return Math.min(max, Math.max(min, +snapped.toFixed(2)));
}

/**
 * Steering angle of the inside wheel for a given outside wheel angle.
 * The ideal (100%) angle puts both wheel axes through one point on the rear
 * axle line. Percentages blend between parallel (0) and ideal, and go beyond
 * in either direction (negative is reverse Ackermann).
 */
export function insideAngle(
  outside: number,
  ackermann: number,
  { wheelbase, track } = chassis,
) {
  const a = Math.abs(outside);
  if (a < 0.01) return outside;
  const radius = wheelbase / Math.tan(rad(Math.min(a, 89.9)));
  // Past this lock the ideal inside wheel would point behind the rear axle.
  const ideal =
    radius > track ? deg(Math.atan(wheelbase / (radius - track))) : 90;
  const result = a + (ackermann / 100) * (ideal - a);
  return Math.sign(outside) * Math.min(90, Math.max(0, result));
}

export type WheelAngles = {
  /** Positive turns the front of the wheel to the car's left. */
  steer: { left: number; right: number };
  /** Camber after the caster effect from steering. */
  camber: { left: number; right: number };
};

/**
 * Front wheel angles at a steering input from -1 (full right) to 1 (full left).
 * The outside wheel follows the steering angle; the inside one follows
 * Ackermann. Static toe is added on top. Caster adds negative camber to the
 * outside wheel and positive camber to the inside one as the wheels turn.
 */
export function frontWheels(
  a: Alignment,
  input: number,
  geometry = chassis,
): WheelAngles {
  const outside = a.steeringAngle * Math.max(-1, Math.min(1, input));
  const inside = insideAngle(outside, a.ackermann, geometry);
  const turningLeft = outside > 0;
  // Toe-in points each wheel towards the centre line.
  const toe = a.frontToe;
  const left = (turningLeft ? inside : outside) - toe;
  const right = (turningLeft ? outside : inside) + toe;
  const gain = (steer: number) => a.frontCaster * Math.sin(rad(steer));
  return {
    steer: { left, right },
    // Steering left, the right wheel is outside and gains negative camber.
    camber: {
      left: a.frontCamber + gain(left + toe),
      right: a.frontCamber - gain(right - toe),
    },
  };
}

/**
 * Where each front wheel's axis crosses the rear axle line, measured sideways
 * from the car's centre in millimetres. With ideal Ackermann both meet; any
 * gap means one wheel is scrubbing against the other.
 */
export function turnCentres(
  steer: { left: number; right: number },
  { wheelbase, track } = chassis,
) {
  const cross = (angle: number, x: number) =>
    Math.abs(angle) < 0.05 ? null : x - wheelbase / Math.tan(rad(angle));
  return {
    left: cross(steer.left, -track / 2),
    right: cross(steer.right, track / 2),
  };
}

/** Driving loads, each from -1 to 1 (throttle and bump from 0 to 1). */
export type Load = {
  /** Steering input: 1 is full left lock. */
  input: number;
  /** Cornering load: positive loads the right-hand side. */
  roll: number;
  throttle: number;
  /** Both axles compressed together, as over a crest or landing. */
  bump: number;
};
export const still: Load = { input: 0, roll: 0, throttle: 0, bump: 0 };

export type Corner = {
  /** Toe per wheel, independent of commanded steering. */
  toe: number;
  /** Suspension compression in mm. Negative is droop. */
  compression: number;
  camber: number;
  /** Heading of the wheel. Positive points its front to the car's left. */
  heading: number;
};
export type Corners = { fl: Corner; fr: Corner; rl: Corner; rr: Corner };
export type ChassisState = {
  corners: Corners;
  /** Parallel steering reference before per-wheel toe, in degrees. */
  parallelSteer: number;
  /** Average compression in mm. */
  heave: number;
  /** Degrees. Positive is nose down. */
  pitch: number;
  /** Degrees. Positive is the right-hand side down. */
  roll: number;
};

// Lower eye distance from pivot as a percentage of arm length.
// Equal linear springs, small displacements, no anti-roll bars.
export function shockRatio(angle: number, lower = 72) {
  return (lower / 100) * Math.cos(rad(angle));
}
export function shockSoftness(angle: number, lower = 72) {
  return (0.72 / shockRatio(angle, lower)) ** 2;
}

// Neutral geometry shared with the 3D model. Heights above the chassis
// are 56 mm at the tower and 8 to 14 mm along the arm.
export function shockMount(
  front: boolean,
  track: number,
  lower: number,
  angle: number,
) {
  const fraction = lower / 100;
  const pivot = front ? 30 : 34;
  const x = pivot + (track / 2 - 19 - pivot) * fraction;
  const height = 48 - 6 * fraction;
  return { fraction, x, height, top: x - height * Math.tan(rad(angle)) };
}

// A lower-eye move changes the measured angle while the tower stays put.
export function adjustMount(
  a: Alignment,
  k: keyof Alignment,
  value: number,
  size = stockSize,
): Alignment {
  const next = { ...a, [k]: value };
  if (k !== "frontShockLower" && k !== "rearShockLower") return next;
  const front = k === "frontShockLower",
    track = front ? size.frontTrackWidth : size.rearTrackWidth;
  const key = front ? "frontShockAngle" : "rearShockAngle";
  const old = shockMount(front, track, a[k], a[key]);
  const moved = shockMount(front, track, value, 0);
  const angle = deg(Math.atan2(moved.x - old.top, moved.height));
  const [lo, hi] = limits[key];
  if (angle < lo || angle > hi) return a;
  next[key] = +angle.toFixed(3);
  return next;
}

export function springBalance(a: Alignment, size = stockSize) {
  const front = shockRatio(a.frontShockAngle, a.frontShockLower) ** 2;
  const rear = shockRatio(a.rearShockAngle, a.rearShockLower) ** 2;
  const f = front * size.frontTrackWidth ** 2,
    r = rear * size.rearTrackWidth ** 2;
  return { front, rear, frontShare: (100 * f) / (f + r), total: f + r };
}

/** Rear compression from throttle. Anti-squat resists it, pro-squat adds to it. */
export function squat(a: Alignment, throttle: number) {
  return (
    throttle *
    3 *
    (1 - a.antiSquat / 4) *
    shockSoftness(a.rearShockAngle, a.rearShockLower)
  );
}

const travel = (mm: number) => Math.max(-6, Math.min(8, mm));

/** Equal vertical force on a test stand, 4 mm at the reference rate. */
export function benchWheels(a: Alignment, force: number) {
  const front = travel(
    4 * force * shockSoftness(a.frontShockAngle, a.frontShockLower),
  );
  const rear = travel(
    4 * force * shockSoftness(a.rearShockAngle, a.rearShockLower),
  );
  return wheelGeometry(
    a,
    0,
    { fl: front, fr: front, rl: rear, rr: rear },
    stockSize,
  );
}

// Small-angle rear upright model. A measured gain already includes the
// stock links, so add only the change in arc from relocating their pivots.
// Static toe and camber are re-set at ride height after each adjustment.
export function rearAlignment(
  a: Alignment,
  travel: number,
  track = chassis.track,
) {
  const span = track / 2 - 19;
  // Fixed length link, horizontal reach at ride height vs at bump.
  const arc = (run: number, rise: number) =>
    Math.sqrt(Math.max(0, run * run - 2 * rise * travel - travel * travel)) -
    run;
  const upperShift =
    arc(span - 24 - a.rearUpperOffset, -a.rearUpperHeight) - arc(span - 24, 0);
  const camberChange = deg(Math.atan2(upperShift, 26));
  // Toe ball trails the hub by 18 mm. Its lateral displacement combines
  // toe-link swing with the camber-induced movement of the upright.
  const toeShift =
    arc(span - 34, a.rearToePickup - 14 - a.rearToeHeight) - arc(span - 34, 0);
  const baseLean = rad((a.rearCamberGain * travel) / 5);
  const pickupShift =
    a.rearToePickup * Math.sin(baseLean + rad(camberChange)) -
    14 * Math.sin(baseLean);
  return {
    camber: a.rearCamber + (a.rearCamberGain * travel) / 5 + camberChange,
    toe:
      a.rearToe +
      (a.rearToeGain * travel) / 5 +
      deg(Math.atan2(toeShift - pickupShift, 18)),
  };
}

function wheelGeometry(
  a: Alignment,
  input: number,
  { fl, fr, rl, rr }: Record<keyof Corners, number>,
  size: CarSize,
): Corners {
  const front = frontWheels(a, input, {
    wheelbase: size.wheelbase,
    track: size.frontTrackWidth,
  });
  const gain = (g: number, c: number) => (g * c) / 5;
  const left = rearAlignment(a, rl, size.rearTrackWidth),
    right = rearAlignment(a, rr, size.rearTrackWidth);
  const corners: Corners = {
    fl: {
      compression: fl,
      toe: a.frontToe + gain(a.frontToeGain, fl),
      camber: front.camber.left + gain(a.frontCamberGain, fl),
      heading: front.steer.left - gain(a.frontToeGain, fl),
    },
    fr: {
      compression: fr,
      toe: a.frontToe + gain(a.frontToeGain, fr),
      camber: front.camber.right + gain(a.frontCamberGain, fr),
      heading: front.steer.right + gain(a.frontToeGain, fr),
    },
    // Toe-in points the left rear's front to the right (negative heading).
    rl: {
      compression: rl,
      toe: left.toe,
      camber: left.camber,
      heading: -left.toe,
    },
    rr: {
      compression: rr,
      toe: right.toe,
      camber: right.camber,
      heading: right.toe,
    },
  };
  return corners;
}

/** Where every wheel and the chassis sit under a given load. */
export const stockSize = {
  wheelbase: chassis.wheelbase,
  frontTrackWidth: chassis.track,
  rearTrackWidth: chassis.track,
};
export type CarSize = typeof stockSize;
export function chassisState(
  a: Alignment,
  load: Load,
  size = stockSize,
): ChassisState {
  // Both axles resist one roll moment. Calibrate full load to 4 mm
  // outside travel with two upright reference pairs on a 190 mm track.
  const balance = springBalance(a, size);
  const slope = (4 * load.roll * 2 * 0.72 ** 2 * chassis.track) / balance.total;
  const frontRoll = slope * size.frontTrackWidth,
    rearRoll = slope * size.rearTrackWidth;
  const lift =
      1.5 * load.throttle * shockSoftness(a.frontShockAngle, a.frontShockLower),
    sq = squat(a, load.throttle),
    bump = 5 * load.bump;
  const fl = travel(bump - frontRoll - lift),
    fr = travel(bump + frontRoll - lift),
    rl = travel(bump - rearRoll + sq),
    rr = travel(bump + rearRoll + sq);
  const corners = wheelGeometry(a, load.input, { fl, fr, rl, rr }, size);
  const c = corners;
  return {
    corners,
    parallelSteer: a.steeringAngle * Math.max(-1, Math.min(1, load.input)),
    heave:
      (c.fl.compression +
        c.fr.compression +
        c.rl.compression +
        c.rr.compression) /
      4,
    pitch: deg(
      Math.atan(
        (c.fl.compression +
          c.fr.compression -
          c.rl.compression -
          c.rr.compression) /
          2 /
          size.wheelbase,
      ),
    ),
    roll: deg(
      Math.atan(
        ((c.fr.compression - c.fl.compression) / size.frontTrackWidth +
          (c.rr.compression - c.rl.compression) / size.rearTrackWidth) /
          2,
      ),
    ),
  };
}

export type Note = { title: string; text: string };

/** Rules of thumb for each setting. They describe trends, not exact results. */
export function behaviour(a: Alignment): Record<keyof Alignment, Note> {
  const fc = a.frontCamber,
    rc = a.rearCamber,
    ft = a.frontToe,
    rt = a.rearToe,
    c = a.frontCaster,
    k = a.ackermann,
    s = a.steeringAngle,
    q = a.antiSquat,
    sh = a.rearShockAngle,
    fg = a.frontCamberGain,
    rg = a.rearCamberGain,
    tg = a.rearToeGain;
  return {
    frontCamber: {
      title: "Front camber",
      text:
        fc > 0
          ? "Positive camber tips the tops of the tyres outward. At large angles the outer edges carry more load."
          : fc > -3
            ? "Little camber. Sharp turn-in and good straight-line grip, but the loaded outside tyre rolls onto its edge at lock, so front grip fades at high angle."
            : fc > -8
              ? "A common drift range. Keeps the outside tyre flatter at lock for steady front grip mid-drift, with a small loss of initial bite."
              : "Lots of camber. Most grip at full lock and high angle, but transitions feel vague and the tyre's inner edge wears quickly.",
    },
    rearCamber: {
      title: "Rear camber",
      text:
        rc > 0
          ? "Positive camber tips the tops of the tyres outward. At large angles the outer edges carry more load."
          : rc > -1.5
            ? "Near zero. The full tread pushes the car forward, giving the most forward drive and acceleration out of a drift."
            : rc > -4
              ? "A little negative. Trades some forward drive for more side grip, so the rear holds its line and feels more planted."
              : "Strong negative rear camber. Lots of side grip but less forward drive, which can make the car hard to push to high angle.",
    },
    frontToe: {
      title: "Front toe",
      text:
        ft < -0.25
          ? "Toe-out. The inside wheel is already turned in, so the car reacts faster on turn-in and initiates drifts easily. Too much makes it twitchy on straights."
          : ft > 0.25
            ? "Toe-in. More stable in a straight line and less nervous, but slower to turn in and initiate."
            : "Zero toe. Neutral response. A good point to start from before tuning in either direction.",
    },
    rearToe: {
      title: "Rear toe",
      text:
        rt > 2.5
          ? "Lots of toe-in. Very stable with strong forward traction, but the rear resists rotating, so the car can understeer into the drift."
          : rt > 0.25
            ? "Toe-in. The usual drift setting. Adds rear stability and forward traction while still letting the rear rotate."
            : rt < -0.25
              ? "Toe-out. Very loose and unstable. The rear steps out easily and wants to spin. Rarely used."
              : "Zero toe. The rear rotates easily and the car feels loose, with less forward bite.",
    },
    frontCaster: {
      title: "Caster",
      text:
        c < 5
          ? "Low caster. Light, quick steering with little self-centring. The wheels gain little camber when turned, so front grip at lock is lower."
          : c <= 12
            ? "A common drift range. Steering self-centres to help the gyro and counter-steer, and the outside wheel gains camber at lock for more grip."
            : "High caster. Strong self-centring and lots of camber gain at lock, but steering feels heavy and slower to respond.",
    },
    ackermann: {
      title: "Ackermann",
      text:
        k > 15
          ? "Pro Ackermann. The inside wheel turns more than the outside, which suits grip driving. At drift angle the inside wheel drags and scrubs speed."
          : k < -15
            ? "Reverse Ackermann. The inside wheel turns less. With the car sliding sideways it points closer to the direction of travel, giving more pull at high angle."
            : "Near parallel. Both wheels turn about the same. A predictable middle ground between grip and drift behaviour.",
    },
    steeringAngle: {
      title: "Steering angle",
      text:
        s < 45
          ? "Limited lock. Easy to control, but it caps how much drift angle you can hold before the car spins."
          : s <= 65
            ? "Modern drift lock. Enough to hold high angle and catch big slides."
            : "Very high lock. Allows extreme angle, but the geometry (Ackermann, bump steer and caster) matters more as you near full lock.",
    },
    antiSquat: {
      title: "Anti-squat / pro-squat",
      text:
        q > 0.25
          ? "Anti-squat. The rear arm pivots are angled so drive force pushes the rear up, so it squats less on throttle. Throttle response feels sharper and more direct; too much can make the rear skip on bumpy surfaces."
          : q < -0.25
            ? "Pro-squat. The rear squats more on throttle, which settles the rear and feels planted and progressive, but the response to throttle is softer and slower."
            : "Flat pivots. The rear squats only as much as the springs allow. A neutral starting point.",
    },
    frontShockLower: {
      title: "Front lower mount",
      text: "Moving the lower eye towards the wheel increases shock travel per millimetre of wheel travel at a fixed inclination.",
    },
    frontShockAngle: {
      title: "Front shock angle",
      text:
        "At this angle the simplified wheel rate is " +
        Math.round(100 / shockSoftness(a.frontShockAngle)) +
        "% of upright. Lay the shock down and compare front travel under the same cornering load. More movement also brings in more toe and camber change.",
    },
    frontToeGain: {
      title: "Active toe · front",
      text:
        a.frontToeGain === 0
          ? "No bump steer. The steering stays at its commanded angle as the suspension moves."
          : a.frontToeGain > 0
            ? "Compression adds toe-in. The loaded front wheel points further towards the centre. Watch for steering changes over bumps."
            : "Compression adds toe-out. Watch how the outside wheel opens up under roll, even with the steering held still.",
    },
    rearShockLower: {
      title: "Rear lower mount",
      text: "Moving the lower eye towards the wheel increases shock travel per millimetre of wheel travel at a fixed inclination.",
    },
    rearShockAngle: {
      title: "Rear shock angle",
      text:
        sh < 15
          ? "Upright shocks. The highest effective spring rate, so the rear feels firm and reacts quickly to weight transfer."
          : sh <= 30
            ? "Moderately laid down. A softer effective rate and more progressive feel: the rear moves more at first, then firms up."
            : "Laid well down. A much softer effective rate. More squat and roll, more mechanical grip, but slower to settle after transitions.",
    },
    frontCamberGain: {
      title: "Active camber · front",
      text:
        fg < -0.25
          ? "Gains negative camber in compression. As the car rolls, the loaded outside front tyre stays flatter on the ground, adding grip at angle. Too much makes grip change sharply over bumps."
          : fg > 0.25
            ? "Loses camber in compression. The loaded tyre rolls onto its outer edge, so front grip fades as load builds. Rarely wanted."
            : "Little camber change. Camber stays close to the static setting as the suspension moves, which feels consistent but gives no extra grip in roll.",
    },
    rearCamberGain: {
      title: "Active camber · rear",
      text:
        rg < -0.25
          ? "Gains negative camber in compression. Adds side grip on the loaded outside rear as the car rolls, helping it hold a line, with less forward drive at full squat."
          : rg > 0.25
            ? "Loses camber in compression. More forward drive while squatting, less side grip in roll, so the rear steps out more easily."
            : "Little camber change. The rear behaves the same across its travel.",
    },
    rearUpperHeight: {
      title: "Upper arm · height",
      text: "Raise or lower the inner mount. Watch the change in camber as the rear compresses.",
    },
    rearUpperOffset: {
      title: "Upper arm · outward",
      text: "Move the chassis mount outwards to shorten the upper link span. Compare camber in compression and droop.",
    },
    rearToeHeight: {
      title: "Toe link · height",
      text: "Raise the inner toe link to change bump steer. Check both rear wheels through the transition.",
    },
    rearToePickup: {
      title: "Toe pickup · above pivot",
      text: "Height of the toe ball above the lower hub pivot. At zero, camber changes no longer steer the rear through this lever.",
    },
    rearToeGain: {
      title: "Active toe · rear",
      text:
        tg > 0.25
          ? "Gains toe-in in compression. The loaded outside rear toes in as the car rolls and squats, adding stability and forward drive mid-drift while staying free when unloaded."
          : tg < -0.25
            ? "Gains toe-out in compression. The rear rotates more as load builds, but it can feel unstable and snap mid-drift."
            : "Little toe change. Rear toe stays at the static setting through the travel.",
    },
  };
}
