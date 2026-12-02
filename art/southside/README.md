# Southside (Back Street territory)

Fantasy South Side Chicago: red brick, limestone trim, flat tar roofs, project towers with balcony
galleries, a brick church, no palm trees. Standard: `docs/neighborhoods/VISUAL_BIBLE.md`.
The owner's standalone renders are the authoritative references; Vesper's sheets and district plan
are guides (street names and order come from the plan, place ids from the game's `south.*` ids).

## Layout (three.js metres, x east, z south)
Kirkwood St (x 6.6..14) runs south from the Reservoir and is the Southside's west edge. Five
east-west streets run from it to x 176: Mercy St (road z 150..159.4), No Love Lane (198), Back
Street Blvd (246), Hard Times Rd (294), Last Chance Ave (342). Placement: `src/strip/layout.ts`;
collision: `src/strip/cityMap.ts`.

## Stage 1 (2026-12-01)
| Asset | Tris | Packed | Placed |
|---|---|---|---|
| southside-church | ~1.8k | 0.20 MB | Mercy St north side, x 40 (`south.church`) |
| southside-community-center | ~4.1k | 0.38 MB | Mercy St north side, x 100 (`south.community-center`) |
| southside-tower-a (15 floors) | ~6.2k | 0.31 MB | No Love Lane south side, x 40 (`south.towers`) |
| southside-tower-b (13 floors) | ~5.6k | 0.30 MB | No Love Lane south side, x 96 |
| southside-towers-court | ~0.7k | 0.27 MB | between the towers |
| five streets | ~3.5k each | 0.14-0.19 MB each | as above |

## Stage 2 (2026-12-01): the blocks
Placement lives in `placement.json` (street, side, type, x); `python scripts/gen_map.py <repo>` writes
`src/strip/southsideMap.ts` (streets, building walls, fences) and refuses overlapping buildings.
Types (one GLB each, cloned where repeated): rowhouses (4-unit block, render), two-flat and its vacant
variant (render SS-A10), bungalow (SS-A09), vacant house (SS-A11), bando (SS-A12, Back Street tags),
Southside Food Mart, Back Street Liquor, Southside Gym, Southside Auto Repair (garage render),
The Court, The Lot, and the Back Street wall (big BACK STREET piece, crown on the roof).
About 64 placed assets, 23 files, 5.9 MB for the whole Southside.
Doors for the `south.*` places come next, wired to the game's existing location ids.

## Stage 3 (2026-12-02): doors and street trees
`placement.json` entries can name the game location their door opens; `gen_map.py` writes them to
`SOUTH_DOORS` in `src/strip/southsideMap.ts` (10 places: church, community center, towers,
rowhouses, The Court, The Lot, Food Mart, Liquor, Auto Repair, Gym). They are kept out of
`cityMap.ts` `DOORS` until gameplay's location API accepts Southside ids (it resolves the Reservoir
only today); the `?dev` map overlay shows them as pink rings. Street trees (leafy and bare) stand in
sidewalk tree pits; `south_leaves.png` is a real alpha canopy card.

## Pipeline (headless Blender 5.3 via `pip install bpy`)
1. Shared tileables as PNGs in `/tmp/lj/tex`: `node scripts/ktx2png.cjs <three>/examples/jsm/libs/basis /tmp/lj/tex public/assets/tex/*.ktx2`
   (needs `sharp`; the script loads three's Basis transcoder) and
   `node scripts/extract_textures.mjs /tmp/lj/tex chainlink,grass_card,leaves public/assets/reservoir/*.glb public/assets/strip/*.glb`.
   Copy `art/strip/scripts/lib3d.py` to `/tmp/lj/`.
2. `python scripts/textures.py /tmp/lj/tex` (iron fence, sign atlases, graffiti, leaf canopy).
3. Buildings: `python scripts/southside.py -- <type id> out.blend` (ids at the top of the script).
   Streets: `python ../reservoir/scripts/avenue.py -- streets.json <street-id> out.blend`.
4. `python ../strip/scripts/bake_export.py -- out.blend out.glb 1024 64`, then
   `node ../reservoir/scripts/pack_building.mjs out.glb public/assets/southside/southside-<id>.glb` and
   `node ../reservoir/scripts/share_textures.mjs public/assets/tex public/assets/southside/*.glb`.
5. Preview: `python ../reservoir/scripts/preview.py -- out.blend prefix`, then check in the city.
