import { still, type Alignment, type Load, limits } from "@/lib/alignment";
export const stages = [
  {
    name: "At rest",
    hint: "Check static toe and camber before the run.",
    load: still,
    key: "frontToe",
  },
  {
    name: "Turn in",
    hint: "The car starts a left turn. Load builds on the right tyres.",
    load: { input: 0.34, roll: 0.58, throttle: 0.1, bump: 0 },
    key: "frontToe",
  },
  {
    name: "Hold angle",
    hint: "The rear slides out. Countersteer right while the right side stays loaded.",
    load: { input: -0.81, roll: 0.86, throttle: 0.54, bump: 0 },
    key: "frontCaster",
  },
  {
    name: "Transition",
    hint: "Steering crosses centre as the load moves to the left.",
    load: { input: 0.64, roll: -0.72, throttle: 0.27, bump: 0 },
    key: "ackermann",
  },
  {
    name: "Power out",
    hint: "Throttle compresses the rear as you unwind the steering.",
    load: { input: 0.18, roll: -0.28, throttle: 0.94, bump: 0 },
    key: "antiSquat",
  },
  {
    name: "Bump",
    hint: "A 5 mm bump with neutral steering isolates toe and camber gain.",
    load: { ...still, bump: 1 },
    key: "rearToeGain",
  },
] as const;
export function loadAt(t: number): Load {
  const pos = Math.max(0, Math.min(stages.length - 1, t));
  const i = Math.floor(pos),
    f = pos - i,
    weight = f * f * (3 - 2 * f);
  const a = stages[i].load,
    b = stages[Math.min(i + 1, stages.length - 1)].load;
  const blend = (k: keyof Load) => a[k] + (b[k] - a[k]) * weight;
  return {
    input: blend("input"),
    roll: blend("roll"),
    throttle: blend("throttle"),
    bump: blend("bump"),
  };
}
export type Key = keyof Alignment;
export const order: Key[] = [
  "frontToe",
  "rearToe",
  "frontCamber",
  "rearCamber",
  "frontCaster",
  "ackermann",
  "steeringAngle",
  "antiSquat",
  "frontShockAngle",
  "rearShockAngle",
  "frontShockLower",
  "rearShockLower",
  "frontToeGain",
  "rearToeGain",
  "frontCamberGain",
  "rearCamberGain",
  "rearUpperHeight",
  "rearUpperOffset",
  "rearToeHeight",
  "rearToePickup",
];
export const names: Record<Key, string> = {
  frontToe: "Front toe",
  rearToe: "Rear toe",
  frontCamber: "Front camber",
  rearCamber: "Rear camber",
  frontCaster: "Caster",
  ackermann: "Ackermann",
  steeringAngle: "Steering lock",
  antiSquat: "Anti / pro-squat",
  frontShockAngle: "Front upper · angle",
  frontShockLower: "Front lower · arm %",
  rearShockAngle: "Rear upper · angle",
  rearShockLower: "Rear lower · arm %",
  frontToeGain: "Front toe gain",
  rearToeGain: "Rear toe gain",
  frontCamberGain: "Front camber gain",
  rearUpperHeight: "Upper arm · height",
  rearUpperOffset: "Upper arm · outward",
  rearToeHeight: "Toe link · height",
  rearToePickup: "Toe pickup · above pivot",
  rearCamberGain: "Rear camber gain",
};
export const rearLinks = order.slice(16);
export const unit = (k: Key) =>
  rearLinks.includes(k)
    ? " mm"
    : k === "ackermann" || k.endsWith("Lower")
      ? "%"
      : "°";
export function valid(k: Key, value: string) {
  const [lo, hi] = limits[k];
  return (
    value.trim() !== "" &&
    Number.isFinite(Number(value)) &&
    Number(value) >= lo &&
    Number(value) <= hi
  );
}
export const tips: Record<Key, string> = {
  frontToe:
    "For a sharper first response, try 0.5° more toe-out per wheel. Check straight-line stability on the next run.",
  rearToe:
    "If the rear rotates too quickly, try 0.5° more toe-in. Watch for a car that becomes harder to rotate.",
  frontCamber:
    "At countersteer, watch the loaded front wheel. Try 0.5° less negative camber if it leans too far in.",
  rearCamber:
    "Compare the rear wheels under power. Try reducing negative camber if the driven tyres lean too far in.",
  frontCaster:
    "If the steering feels slow to return, try 1° more caster. Compare front camber at countersteer.",
  ackermann:
    "If the front tyres fight each other at lock, move 5% towards parallel and compare the heading gap.",
  steeringAngle:
    "Check your steering stops and tyre clearance before adding lock. Extra throw can help catch a slide.",
  antiSquat:
    "Try 0.5° more anti-squat to reduce rear compression on power. Negative angles encourage squat.",
  frontShockLower:
    "Slide the blue eye towards the wheel to increase leverage. The upper mount stays fixed. If the angle reaches its limit, move the upper mount first.",
  frontShockAngle:
    "Lay the shocks down 5° to soften the front response. Check how much the loaded side compresses.",
  rearShockLower:
    "Slide the blue eye towards the wheel to increase leverage. The upper mount stays fixed. If the angle reaches its limit, move the upper mount first.",
  rearShockAngle:
    "Stand the shocks up 5° if the rear settles too far under power. Check rear toe and camber as well.",
  frontToeGain:
    "If bumps steer the car, try moving gain closer to zero. Check the tie-rod height on your chassis.",
  rearToeGain:
    "Try a little more toe-in gain for stability under power. Compare rear toe at rest and on exit.",
  frontCamberGain:
    "If front camber changes too much in roll, try moving gain towards zero. Recheck at lock.",
  rearUpperHeight:
    "Raise or lower the inner mount. Watch the change in camber as the rear compresses.",
  rearUpperOffset:
    "Move the chassis mount outwards to shorten the upper link span. Compare camber in compression and droop.",
  rearToeHeight:
    "Raise the inner toe link to change bump steer. Check both rear wheels through the transition.",
  rearToePickup:
    "Height of the toe ball above the lower hub pivot. At zero, camber changes no longer steer the rear through this lever.",
  rearCamberGain:
    "Check how much negative camber builds as the rear squats. Reduce gain if the tyres lean too far in.",
};
