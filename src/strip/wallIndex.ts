import type { Rect } from "./cityMap";

// Spatial broad phase for the immutable city footprints. Each bucket includes a generous
// apron for camera booms, wall slides and queries that straddle a tile boundary. Preserve
// authored order, since resolving against two adjacent walls can depend on it.
const SIZE = 16,
  APRON = 12;
const index = new WeakMap<readonly Rect[], Map<number, Rect[]>>();
const key = (x: number, z: number) => x * 65536 + z;
const cell = (v: number) => Math.floor(v / SIZE);
const empty: readonly Rect[] = [];

export function indexCityWalls(walls: readonly Rect[]) {
  const tiles = new Map<number, Rect[]>();
  for (const wall of walls) {
    for (let x = cell(wall.x0 - APRON); x <= cell(wall.x1 + APRON); x++)
      for (let z = cell(wall.z0 - APRON); z <= cell(wall.z1 + APRON); z++) {
        const id = key(x, z);
        if (!tiles.has(id)) tiles.set(id, []);
        tiles.get(id)!.push(wall);
      }
  }
  index.set(walls, tiles);
}

// Custom collision scenes and longer rays retain the complete query.
export function localWalls(
  walls: readonly Rect[],
  x: number,
  z: number,
  reach: number,
) {
  const tiles = index.get(walls);
  if (!tiles || reach > APRON) return walls;
  return tiles.get(key(cell(x), cell(z))) ?? empty;
}
