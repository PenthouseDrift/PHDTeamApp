// Body contact measurements in metres, taken after the GLB transforms.
// Rear: centre depth, shoulder depth, corner depth, half width, lower edge.
// Sill widths run rear to front. Roof values are mount stations and contact heights.
type End = [number, number, number, number, number];
interface Kit {
  rear: End;
  sill: [number, number, number, number];
  roof: [number, number, number, number];
  deck: [number, number, number];
  tip: [number, number];
}
export const kits: Record<string, Kit> = {
  sx180: {
    rear: [2.313, 2.26, 2.07, 0.83, 0.16],
    sill: [0.878, 0.878, 0.85, 0.122],
    roof: [-0.62, 1.16, 0.04, 1.14],
    deck: [-1.99, 0.846, 0.855],
    tip: [0.5, 0.172],
  },
  ae86: {
    rear: [2.128, 2.104, 1.94, 0.76, 0.302],
    sill: [0.794, 0.795, 0.786, 0.192],
    roof: [-0.65, 1.295, 0.11, 1.264],
    deck: [-1.91, 0.965, 0.772],
    tip: [0.483, 0.234],
  },
  r32: {
    rear: [2.204, 2.152, 2.011, 0.827, 0.311],
    sill: [0.838, 0.838, 0.845, 0.186],
    roof: [-0.59, 1.267, 0.08, 1.237],
    deck: [-1.945, 0.924, 0.826],
    tip: [0.51, 0.272],
  },
  fc: {
    rear: [2.099, 2.063, 1.887, 0.808, 0.319],
    sill: [0.851, 0.842, 0.849, 0.22],
    roof: [-0.64, 1.245, -0.04, 1.21],
    deck: [-1.902, 0.925, 0.792],
    tip: [0.555, 0.267],
  },
  s15: {
    rear: [2.232, 2.197, 1.99, 0.847, 0.184],
    sill: [0.909, 0.866, 0.876, 0.134],
    roof: [-0.55, 1.18, 0.13, 1.17],
    deck: [-2.08, 0.83, 0.91],
    tip: [0.147, 0.207],
  },
  m4: {
    rear: [2.274, 2.22, 2.014, 0.835, 0.241],
    sill: [0.898, 0.892, 0.874, 0.175],
    roof: [-0.61, 1.332, 0.105, 1.319],
    deck: [-1.95, 1.042, 0.846],
    tip: [0.543, 0.254],
  },
  mustang: {
    rear: [2.203, 2.151, 1.966, 0.849, 0.377],
    sill: [0.871, 0.905, 0.914, 0.187],
    roof: [-0.49, 1.307, 0.125, 1.301],
    deck: [-2.002, 0.98, 0.87],
    tip: [0.561, 0.29],
  },
  e30: {
    rear: [2.202, 2.164, 2.04, 0.773, 0.259],
    sill: [0.817, 0.824, 0.815, 0.148],
    roof: [-0.65, 1.447, 0.18, 1.42],
    deck: [-1.945, 0.953, 0.792],
    tip: [0.455, 0.245],
  },
  roush: {
    rear: [2.312, 2.236, 2.079, 0.842, 0.255],
    sill: [0.841, 0.838, 0.84, 0.18],
    roof: [-0.596, 1.295, 0.06, 1.27],
    deck: [-1.972, 0.959, 0.853],
    tip: [0.61, 0.26],
  },
};
