// Shared settings (kept here so modules can import them without circular imports)
export const WORLD_SIZE = 600; // m, the world is a square from -300 to 300
export const ROAD_WIDTH = 7; // m, two lanes
export const SIDEWALK_WIDTH = 2.5; // m
// Road center to the outer edge of the sidewalk
export const PAVED_HALF_WIDTH = ROAD_WIDTH / 2 + SIDEWALK_WIDTH;

// Streets: north-south roads at these x, east-west roads at these z. Unevenly spaced, so
// blocks come in different sizes. The ones at 0 meet at the original crossroads in the
// middle of town; 100 bounds the dirt jumps block.
export const STREETS_X = [-245, -170, -100, 0, 100, 165, 240];
export const STREETS_Z = [-240, -150, -65, 0, 100, 180, 250];

// Diagonal avenues cutting across the outer town, from crossing to crossing
export const AVENUES = [
  { x0: 100, z0: -65, x1: 240, z1: -240 }, // north-east
  { x0: -100, z0: 100, x1: -245, z1: 250 }, // south-west
];

// Distance from (x, z) to an avenue's center line
export function avenueDistance(x, z, a) {
  const dx = a.x1 - a.x0;
  const dz = a.z1 - a.z0;
  const t = Math.max(0, Math.min(1, ((x - a.x0) * dx + (z - a.z0) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (a.x0 + t * dx), z - (a.z0 + t * dz));
}

// Is (x, z) on a street or avenue (road or sidewalk), with `margin` m to spare?
export function onRoad(x, z, margin = 0) {
  const r = PAVED_HALF_WIDTH + margin;
  return STREETS_X.some((c) => Math.abs(x - c) < r) || STREETS_Z.some((c) => Math.abs(z - c) < r)
    || AVENUES.some((a) => avenueDistance(x, z, a) < r);
}
