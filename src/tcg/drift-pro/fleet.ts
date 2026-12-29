import { starter, type Profile } from "./garage";
import { carSetup, type PartLevels } from "./upgrades";
function spec(
  name: string,
  body: string,
  color: string,
  price: number,
  feel: string,
  accel: number,
  steer: number,
  grip: number,
  drift: number,
) {
  return {
    name,
    body,
    color,
    price,
    feel,
    stats: { accel, steer, grip, drift },
  };
}
export const lot = [
  spec(
    "Nissan 180SX",
    "sx180",
    "#df4031",
    350,
    "Balanced fastback • smooth transitions",
    16,
    17,
    14,
    18,
  ),
  spec(
    "Toyota AE86",
    "ae86",
    "#faf4dc",
    300,
    "Light hatch • quick steering",
    10,
    23,
    13,
    16,
  ),
  spec(
    "Nissan Skyline R32",
    "r32",
    "#599bc8",
    400,
    "Old-school coupe • strong drive",
    19,
    12,
    16,
    13,
  ),
  spec(
    "Mazda RX-7 FC",
    "fc",
    "#fabc30",
    750,
    "Rotary • sharp turn-in",
    18,
    22,
    18,
    19,
  ),
  spec(
    "Nissan Silvia S15",
    "s15",
    "#778bef",
    1300,
    "Spec-R • high-angle control",
    22,
    24,
    20,
    24,
  ),
  spec(
    "BMW M4 Competition",
    "m4",
    "#25b796",
    2200,
    "G82 • high-speed power",
    25,
    20,
    24,
    23,
  ),
  spec(
    "1967 Ford Mustang",
    "mustang",
    "#20659b",
    450,
    "1967 fastback • strong acceleration",
    21,
    12,
    15,
    14,
  ),
  spec(
    "BMW M3 E30",
    "e30",
    "#ba2722",
    425,
    "E30 • balanced grip and angle",
    16,
    18,
    17,
    19,
  ),
  spec(
    "2019 Ford Mustang",
    "roush",
    "#ef6821",
    650,
    "ROUSH Stage 3 • strong acceleration",
    22,
    13,
    15,
    14,
  ),
];
export const starterIds = [1, 8, 7];
export const jobs = [
  { title: "Engine rebuild", cost: 95, detail: "Recover lost power" },
  { title: "Tyres & steering", cost: 65, detail: "Restore grip and lock" },
  {
    title: "Body restoration",
    cost: 120,
    detail: "Restore gloss and refinish panels",
  },
];
export type Fleet = {
  version: 2;
  active: number;
  points: number;
  xp: number;
  cars: Record<number, Profile>;
  fixed: Record<number, number>;
  legacy?: Record<number, Profile>;
};
export function restore(raw: string): Fleet {
  const data = JSON.parse(raw);
  if (data.version === 2) return data;
  const old = Object.values(data) as Profile[];
  const best = old.sort((a, b) => b.xp - a.xp)[0];
  return {
    version: 2,
    active: -1,
    points: old.reduce((s, p) => s + p.points, 0),
    xp: old.reduce((s, p) => s + p.xp, 0),
    cars: best ? { 5: best } : {},
    fixed: best ? { 5: 7 } : {},
    legacy: best ? data : undefined,
  };
}
export function take(f: Fleet, id: number): Fleet {
  const first = f.active < 0;
  if (!Number.isInteger(id) || !lot[id] || (first && !starterIds.includes(id)))
    return f;
  if (f.cars[id]) return { ...f, active: id };
  const cost = first ? 0 : lot[id].price;
  if (f.points < cost) return f;
  return {
    ...f,
    active: id,
    points: f.points - cost,
    cars: { ...f.cars, [id]: starter() },
    fixed: { ...f.fixed, [id]: first ? 0 : 7 },
  };
}
export function fix(f: Fleet, i: number): Fleet {
  const n = f.active,
    flag = 1 << i;
  if (
    n < 0 ||
    !Number.isInteger(i) ||
    !jobs[i] ||
    f.fixed[n] & flag ||
    f.points < jobs[i].cost
  )
    return f;
  return {
    ...f,
    points: f.points - jobs[i].cost,
    fixed: { ...f.fixed, [n]: f.fixed[n] | flag },
  };
}
// Approximate playable builds, not factory specifications. kg, m, front load
// fraction, yaw radius of gyration (m), base kW, wheel force (N), tyre scale.
const calibration: Record<
  string,
  [number, number, number, number, number, number, number]
> = {
  sx180: [1240, 2.475, 0.53, 1.12, 165, 7300, 0.96],
  ae86: [980, 2.4, 0.53, 1.04, 106, 5150, 0.94],
  r32: [1440, 2.615, 0.56, 1.21, 225, 9400, 1],
  fc: [1260, 2.43, 0.5, 1.09, 165, 7450, 0.97],
  s15: [1260, 2.525, 0.52, 1.13, 195, 8400, 1],
  m4: [1750, 2.857, 0.52, 1.32, 375, 14300, 1.04],
  mustang: [1490, 2.743, 0.56, 1.33, 212, 8200, 0.88],
  e30: [1296, 2.562, 0.52, 1.16, 143, 7350, 0.87],
  roush: [1730, 2.72, 0.54, 1.31, 343, 13600, 1.02],
};
export function tune(id: number, fixed: number, parts: PartLevels) {
  const s = carSetup(lot[id].stats, parts);
  const [mass, wheelbase, frontShare, yawRadius, kw, force, grip] =
    calibration[lot[id].body];
  s.body = lot[id].body;
  s.chassis = { mass, wheelbase, frontShare, yawRadius };
  s.power = kw * 1000 + parts.engine * 25000;
  s.maxDrive = force + parts.engine * 600;
  s.mu *= grip;
  if (!(fixed & 1)) {
    s.power *= 0.78;
    s.maxDrive *= 0.84;
  }
  if (!(fixed & 2)) {
    s.mu *= 0.91;
    s.lock *= 0.9;
  }
  return s;
}
