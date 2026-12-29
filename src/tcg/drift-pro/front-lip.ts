import * as T from "three";

// Stations on the factory valance, from centreline to wheel arch.
// Lateral distance, forward distance, underside height in millimetres.
// The 180SX and S15 already have a deep lip below the intercooler.
type Station = [number, number, number];
export const contours: Record<string, Station[]> = {
  sx180: [
    [0, 2341, 70],
    [200, 2328, 69],
    [400, 2299, 68],
    [550, 2263, 67],
    [650, 2220, 65],
    [700, 2185, 64],
    [740, 2130, 60],
    [770, 2083, 56],
    [790, 2015, 54],
    [810, 1944, 51],
    [836, 1845, 50],
  ],
  ae86: [
    [0, 2107, 203],
    [200, 2102, 202],
    [400, 2088, 202],
    [500, 2074, 203],
    [550, 2062, 203],
    [600, 2040, 203],
    [650, 1990, 203],
    [678, 1935, 203],
    [720, 1822, 203],
    [737, 1776, 203],
  ],
  r32: [
    [0, 2208, 141],
    [200, 2195, 141],
    [300, 2179, 141],
    [400, 2143, 141],
    [550, 2083, 141],
    [650, 2036, 141],
    [720, 1975, 141],
    [770, 1894, 141],
    [810, 1823, 141],
    [834, 1770, 145],
  ],
  fc: [
    [0, 2059, 208],
    [200, 2054, 208],
    [400, 2044, 207],
    [550, 2021, 207],
    [650, 1983, 207],
    [700, 1936, 207],
    [720, 1905, 207],
    [740, 1850, 207],
    [760, 1788, 207],
    [775, 1744, 207],
  ],
  s15: [
    [0, 2490, 62],
    [200, 2490, 62],
    [400, 2483, 61],
    [550, 2456, 61],
    [600, 2427, 61],
    [650, 2392, 61],
    [720, 2340, 61],
    [810, 2269, 60],
    [900, 2197, 60],
    [960, 2141, 60],
    [1010, 2101, 58],
    [1055, 2070, 59],
  ],
  m4: [
    [0, 2311, 165],
    [200, 2304, 165],
    [280, 2296, 161],
    [400, 2276, 148],
    [550, 2233, 145],
    [600, 2207, 145],
    [650, 2174, 150],
    [720, 2122, 167],
    [770, 2082, 166],
    [810, 2037, 163],
    [840, 1959, 164],
  ],
  mustang: [
    [0, 2189, 216],
    [200, 2180, 214],
    [280, 2171, 208],
    [300, 2245, 153],
    [400, 2225, 153],
    [550, 2169, 153],
    [650, 2117, 153],
    [770, 2037, 153],
    [850, 1961, 153],
    [885, 1905, 155],
  ],
  e30: [
    [0, 2178, 155],
    [200, 2165, 155],
    [400, 2137, 150],
    [550, 2111, 155],
    [650, 2087, 156],
    [720, 2048, 155],
    [770, 1981, 155],
    [795, 1940, 157],
  ],
  roush: [
    [0, 2334, 184],
    [200, 2318, 183],
    [400, 2301, 183],
    [550, 2273, 187],
    [650, 2215, 186],
    [720, 2174, 183],
    [770, 2143, 177],
    [810, 2103, 170],
    [835, 2023, 171],
    [850, 1968, 172],
  ],
};

// Sweep a chamfered section around the lip. The return flange seats inside
// the factory mesh. Taper the extension to zero at the wheel opening.
export function frontLip(key: string, style: string) {
  const half = contours[key];
  const path = [
    ...half
      .slice(1)
      .reverse()
      .map(([x, z, y]) => [-x, z, y] as Station),
    ...half,
  ];
  const track = style === "track",
    street = style === "street";
  const low = key === "sx180" || key === "s15";
  const thickness = low ? 14 : street ? 27 : 20;
  const reach = (street ? 21 : track ? 76 : 46) * (low ? 0.72 : 1);
  const vertices: number[] = [],
    indices: number[] = [];
  const sections = 8;
  path.forEach(([x, z, y], i) => {
    const before = path[Math.max(0, i - 1)],
      after = path[Math.min(path.length - 1, i + 1)];
    const dx = after[0] - before[0],
      dz = after[1] - before[1];
    const length = Math.hypot(dx, dz);
    const nx = -dz / length,
      nz = dx / length;
    const t = Math.abs(x) / half[half.length - 1][0];
    const ext = Math.max(7, reach * (1 - 0.85 * t ** 6));
    const rise = track ? Math.max(0, 1 - Math.abs(t - 0.956) * 14) * 34 : 0;
    const ring = [
      [-78, 10],
      [-13, 8],
      [1, -1],
      [ext - 5, rise - 2],
      [ext, rise - 6],
      [ext, rise - thickness + 4],
      [ext - 5, rise - thickness],
      [-78, -thickness],
    ];
    for (const [offset, height] of ring) {
      vertices.push(
        (x + nx * offset) / 1000,
        (y + height) / 1000,
        (z + nz * offset) / 1000,
      );
    }
    if (i === 0) return;
    for (let j = 0; j < sections; j++) {
      const a = (i - 1) * sections + j,
        b = (i - 1) * sections + ((j + 1) % sections);
      indices.push(a, b, a + sections, b, b + sections, a + sections);
    }
  });
  const last = (path.length - 1) * sections;
  for (let j = 1; j < sections - 1; j++)
    indices.push(0, j + 1, j, last, last + j, last + j + 1);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute(
    "uv",
    new T.Float32BufferAttribute(
      new Float32Array((vertices.length / 3) * 2),
      2,
    ),
  );
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
