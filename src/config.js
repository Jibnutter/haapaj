// Shared settings (kept here so modules can import them without circular imports)
export const WORLD_SIZE = 600; // m, the world is a square from -300 to 300
export const ROAD_WIDTH = 7; // m, two lanes
export const SIDEWALK_WIDTH = 2.5; // m
// Street grid: roads run north-south at these x and east-west at these z.
// The one at 0 is the original crossroads in the middle of town.
export const STREETS = [-200, -100, 0, 100, 200];
// Road center to the outer edge of the sidewalk
export const PAVED_HALF_WIDTH = ROAD_WIDTH / 2 + SIDEWALK_WIDTH;
