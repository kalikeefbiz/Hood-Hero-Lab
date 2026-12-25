# Stixx City geography

**Owner of this file and of the layout:** Claude (AGENTS.md 00A). **Decision:** the owner, through Vesper's production realignment of 2026-12-08: Downtown separates the Westside from the Eastside.

**Single source:** `src/strip/cityGeography.json`. **Typed access:** `src/strip/cityGeography.ts`. **Tests:** `src/tests/cityGeography.test.ts`, plus the e2e "temporary connector" test in `tests/strip-walk.spec.ts`.

## 1. The layout

```
                         The Nawf (Northside)
                         x -82 .. 310, z -378 .. -118
  The Reservoir   |   Downtown              |   Rio Gabriel
  (Westside)      |   (central)             |   (Eastside)
  x -82 .. 28     |   x 28 .. 184           |   x 184 .. 310
  z -118 .. 112   |   z -118 .. 112         |   z -116 .. 114
  South-West      |   Southside             |   South-East
  x -82 .. -2     |   x -2 .. 184           |   x 184 .. 310
  z 112 .. 378    |   z 112 .. 378          |   z 114 .. 378
```

Units are metres in three.js world coordinates: x runs east, z runs south, y is up. One unit is one metre, the same scale as every district's assets.

| District | Status | World origin of its local (0, 0) | Footprint (world) |
| --- | --- | --- | --- |
| The Reservoir | built | (0, 0) | x -82..28, z -118..112 |
| Downtown | built | (106, 0), the footprint's centre on the street line | x 28..184 (156 m), z -118..112 (230 m) |
| Rio Gabriel | built | (244, 0) | x 184..310, z -116..114 |
| Southside | built | (0, 0) | x -2..184, z 112..378 |
| The Nawf | built | (106, -248) | x -82..310, z -378..-118 |
| South-West | built | (0, 0) | x -82..-2, z 112..378 |
| South-East | built | (0, 0) | x 184..310, z 114..378 |

**Why Downtown is 156 m wide:** that is wider than Rio Gabriel (126 m) and the Reservoir's built core (about 86 m), and it matches the Southside's ground, which already covers x -66..184. The reserve ends where that ground ends, so Downtown's land is already drawn. Its north-south extent equals the Reservoir's and Rio Gabriel's, so all five of their east-west street lines cross it.

**Rio Gabriel's move:** its origin went from x 78 (directly beside the Reservoir) to x 244, a shift of 166 m east. Its internal geometry, streets, buildings, assets and ids are unchanged; only the origin moved.

**South-West and South-East** (Keith, 2026-12-25: the south spans the city's whole width, as areas that blend the hoods they touch) carry the Southside's five streets west and east. Baylor Ave and Rio Gabriel's three avenues run down through them, and Grand Avenue runs down to Mercy St. The rules still count both as the Southside (`south`); they hold no game places yet. Placement: `art/southside/flanks.json`; rebuild with `art/southside/scripts/build_flanks.sh`. Passersby walk there (`PASSERSBY_NAV_MAP`); the simulated residents' graph doesn't reach them yet.

**Past the edges** the streets and houses carry on as scenery (`src/strip/cityEdge.ts`), behind the `edge-*` walls.

## 2. One transform

A district's builder works in its own local metres. Its origin places local (0, 0) in the world: `world = local + origin` (`toWorld`, `toLocal` in `cityGeography.ts`).

- **Rio Gabriel** is generated: `node art/strip/scripts/gen_eastside_map.mjs` reads `districts.rio.origin` from the JSON and writes `src/strip/eastsideMap.ts`. To move it again, change the origin and rerun the generator. Nothing else holds the offset.
- **The Reservoir and the Southside** are authored in world coordinates (origin 0, 0).
- **District detection** (`src/strip/districts.ts`, the header's "Downtown", "Rio Gabriel"…) reads the footprints from the JSON.
- **Walkable box and camera bounds** (`cityMap.ts` `WALK_BOUNDS`, `layout.ts` `BOUNDS`) are derived from the built and reserved footprints (`CITY_BUILT_BOUNDS`).

**Gameplay never sees these numbers.** The location API, saves, the engine and the simulation's territory logic work with stable location, property, anchor and character ids (`rio.bodega`, `rio-home-04`, `door:rio.mission`). None of those ids changed.

## 3. Temporary connectors (development infrastructure)

**History: Downtown is built, and its own streets replaced these.** The connector lines remain only as the routes residents take across Downtown.

Until Downtown is built, three temporary roads cross its reserve. Each continues a Reservoir street east to the Rio Gabriel street on the same line:

| Connector id | Reservoir street | Rio Gabriel street | Road (north edge to south edge) | Asphalt |
| --- | --- | --- | --- | --- |
| `dev-connector-lil-bit-cerveza` | Lil Bit Lane | Cerveza Blvd | z 3.3..12.7 | x 22..188 |
| `dev-connector-big-mouth-mercado` | Big Mouth Boulevard | Mercado St | z -40.6..-31.2 | x 22..188 |
| `dev-connector-blocc-boy-lorena` | Blocc Boy Boulevard | Lorena Rd | z 48..57.4 | x 22..188 |

- **What a connector is:** a road 9.4 m wide with a 3.2 m sidewalk each side, plain materials and orange water-filled barriers along the reserve's edge.
  - It is drawn by `src/strip/devConnectors.ts`, tagged `userData.devInfrastructure`.
  - It is not part of the neighbourhood preview (`?hood=`).
- **Collision:** the rest of Downtown is solid. `cityGeography.ts` `reserveWalls()` adds walls `downtown-reserve-1..4` around the connector corridors.
- **Dead ends:** Dirty Money Dr, No Refund Road, Santa Rosa St and Guapa Rd end at a barrier row at the reserve's edge.
- **Navigation:** in `navMap.ts`, the north sidewalk of each connected street runs from Kirkwood St along the connector into Rio Gabriel. Santa Rosa St and Guapa Rd begin at Rio Gabriel's west edge, and Rio Gabriel Blvd links them inside the district.
- **Replaceable:** no location, property, anchor, NPC spot or asset id points at a connector. When Downtown is built, its streets replace them:
  1. Remove the connector entries from the JSON.
  2. Drop `devConnectors.ts` from `city.ts`.
  3. Let Downtown's map provide its own walls and nav lines.

  No destination id changes.

## 4. Interfaces for future districts

**Downtown, when it is scheduled:**
- **Builder's frame:** it builds in local metres with (0, 0) at world (106, 0). Its footprint is local x -78..78 and local z -118..112.
- **Streets:** the five east-west street lines at z 3.3, -40.6, 48, -92 and 92 (north road edges, roads 9.4 m wide) meet the Reservoir at world x 22..28 and Rio Gabriel at world x 184..188. Continuing them keeps every NPC route and the connectors' paths.
- **Map:** a generated `downtownMap.ts` follows the Eastside pattern: a generator reads the origin from `cityGeography.json`, and `cityMap.ts`, `layout.ts`, `navMap.ts` and `districts.ts` spread its arrays. Then set `districts.downtown.status` to `built`, give Downtown its streets in `districts.ts`, and remove the connectors and reserve walls (section 3).

**The Nawf:**
- **Frame:** north of the Reservoir, Downtown and Rio Gabriel, local (0, 0) at world (106, -248).
- **Connections:** it connects through Kirkwood St's north end (x 6..14, z -118) and through Downtown's and Rio Gabriel's north edges.
- **When built:** `WALK_BOUNDS.z0` moves north, and the planned footprint becomes `built` in the JSON.

**Southside:**
- **Footprint:** unchanged. It reaches the Reservoir by Kirkwood St at x 6.
- **East edge:** walled at x 184 (`edge-east-of-southside`). The land south of Rio Gabriel is unbuilt and not in any footprint.

## 5. What was checked

- **Map consumers updated:** `eastsideMap.ts` (regenerated), `gen_eastside_map.mjs`, `cityMap.ts` (walls, reserve, walkable box), `layout.ts` (camera bounds), `navMap.ts`, `districts.ts` (detection and street loading), `city.ts` (connector drawing).
- **Unchanged and still valid:** collisions, anchors, NPC spots, gathering spots and households.
- **No coordinate assumptions found** in combat scenarios (Lil Bit Lane), spawn (`PLAYER_START`, the Reservoir), the place selector (it reads anchors), the simulation's territory logic (it uses ids) or the neighbourhood preview (its own offset of 1000 m).
- **Lab saves:** a saved simulation checkpoint whose NPC positions or paths belong to the old Rio Gabriel location is rejected on load, and the simulation rebuilds from the campaign (`src/sim/persistence.ts`, `incompatible_nav_map`).
  - The campaign itself is untouched, and the opening is unaffected (00B).
  - This is a narrow cross-owner fix in Gemini's simulation layer, flagged for G2.
