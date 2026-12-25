// Each baked street exports the same positions for rendering, collision and ground contact.
// Ranges are in city metres, including the short road joins outside the district rectangle.
import nawf from "./generated/nawf.json";
import downtown from "./generated/downtown.json";
import kirkwoodEl from "./generated/kirkwoodEl.json";
import type { Street } from "./layout";
import type { Bounds } from "./cityGeography";

export const DOWNTOWN_STREETS: Street[] = downtown;
/** The elevated line over Kirkwood St, between the Westside and Downtown (art/streets/kirkwood_el.py). */
export const KIRKWOOD_EL: Street[] = kirkwoodEl;
export const NAWF_STREETS: Street[] = nawf;
const blocks = [...downtown, ...kirkwoodEl, ...nawf];
export const CENTRAL_WALLS = blocks.flatMap((b) => b.walls);
export const CENTRAL_LAMPS = blocks.flatMap((b) => b.lamps) as [
  number,
  number,
  number,
][];

type Surface = Bounds & { y: number };
const tiles = new Map<number, Surface[]>();
const key = (x: number, z: number) => x * 1024 + z;
for (const block of blocks)
  for (const surface of block.surfaces) {
    for (
      let x = Math.floor(surface.x0 / 16);
      x <= Math.floor(surface.x1 / 16);
      x++
    )
      for (
        let z = Math.floor(surface.z0 / 16);
        z <= Math.floor(surface.z1 / 16);
        z++
      ) {
        const id = key(x, z);
        if (!tiles.has(id)) tiles.set(id, []);
        tiles.get(id)!.push(surface);
      }
  }
/** The Lab's default pavement is y=0. Only roads, stairs and raised landings differ. */
export function streetHeight(x: number, z: number) {
  const surfaces = tiles.get(key(Math.floor(x / 16), Math.floor(z / 16)));
  if (surfaces)
    for (const s of surfaces)
      if (x >= s.x0 && x < s.x1 && z >= s.z0 && z < s.z1) return s.y;
  return 0;
}
