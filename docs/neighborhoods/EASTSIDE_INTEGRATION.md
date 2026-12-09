# Eastside in the city: review and integration

*Claude, 2026-12-04. Gemini's build: `gemini/eastside` at `70dfacb`.*

## What is in the city now

- **Placement (updated 2026-12-08).** The Eastside stands at its district origin, x + 244 from its manifest
  coordinates (`src/strip/cityGeography.json`), east of Downtown's reserved footprint. It is no longer
  directly beside the Reservoir; `docs/CITY_GEOGRAPHY.md` has the bounds. Its five streets stay on the
  Reservoir's street lines. Three temporary connector roads cross Downtown: Lil Bit Lane to Cerveza Blvd,
  Big Mouth Blvd to Mercado St, and Blocc Boy Blvd to Lorena Rd. Santa Rosa St and Guapa Rd begin at Rio
  Gabriel's west edge. This answers question 1 of `docs/questions/EASTSIDE_FOR_VESPER.md`. Before
  2026-12-08 the Eastside sat 78 m east of its manifest, joining the Reservoir at x 22; the joins noted
  below were checked then.
- **Map data** is generated, never edited by hand: `node art/strip/scripts/gen_eastside_map.mjs` reads
  `public/assets/eastside/placement.json` and `art/eastside/streets.json` and writes
  `src/strip/eastsideMap.ts`. `layout.ts` (streets, lamps) and `cityMap.ts` (walls, fences, storefront
  anchors, east edge) import it. `navMap.ts` adds the Eastside's sidewalks, avenue sidewalks and crosswalks
  for the NPC simulation. Every Eastside door is reachable on foot from Lil Jay's.
- **Places.** The seven `rio.*` places stand at their doors as anchors under their own location id, and each
  one is in Places. They are not live doors yet: the location API does not resolve `rio.*` (Codex request 1).
  When it does, they move to `DOORS` with the same id, so anchor and nav ids don't change.
- **Houses.** The six houses are registered in `EAST_HOMES` (ids `rio-home-01`..`06`). They join `HOUSES` and
  `PROPERTIES` once the engine has a `rio.homes` location (Codex request 2).
- **Host.** The header names the neighborhood you stand in (The Reservoir, Rio Gabriel, Southside).
  Streets load nearest first by position, not only by z. Eastside glass gets its emissive colour switched on
  (the export leaves it black, as the Southside's did). The camera's far plane moved from 400 m to 180 m:
  fog is opaque from 160 m, so the other neighborhoods are culled instead of drawn as fog.

## Review against the Visual Bible

Checked in the city at a 390 px viewport, at street level and from above, at dusk and night, next to the
Reservoir.

Passes:
- Every street and the avenues meet the Reservoir's road, sidewalk and curb heights. The joins at x 22
  line up.
- The seven canon places and the owner-art buildings (El Pueblo Market, Food Mart, duplex 1508/1510,
  apartment 1426, walk-up 725, terracotta apartments, Supply, freight warehouse) match their references.
  The Mission and the Courtyard apartments read well from the street.
- The buildings are not on roads or sidewalks, none overlaps another (Reservoir and Southside included),
  and every door and porch can be stood on.
- Budget: 37.3k triangles and 11.4 MB in 23 files, in line with the Reservoir per asset type.

Needs Gemini (requests below):
- At night the glass barely glows. The owner's dusk image shows lit interiors and an OPEN sign; the
  Reservoir's windows glow next to it. The emissive maps are too dark.
- The three houses (built without reference art) look cleaner and less worn than the Reservoir's houses.
- The manifest invents ids: house `targetId` `home.rio.1..3` (no such engine targets) and the location
  `eastside.homes` (not in the registry). The generator drops the targets and uses `rio.homes` pending Codex.
- The three avenues stop dead at the Eastside's north and south edges (z -116 and 114).

Not verified: frame rate on a real iPhone. The whole city (Reservoir, Southside, Eastside) is about 49 MB
and loads at once.

## Requests

### Gemini (`gemini/eastside`; art and manifest only)
1. **Night glow.** Brighten the emissive maps of shop and house glass and the lit signs so they read like
   the Reservoir's at night and like the owner's dusk image (`art/eastside/ref/owner/owner-rio-gabriel-dusk.png`).
   Doors stay dark.
2. **Houses.** Vesper keeps `rio-home-blue-stucco`, `rio-home-corner-bungalow` and `rio-home-courtyard-end`
   provisionally (question 5). Rebuild them from approved reference art once it exists, to the Reservoir's
   worn, lived-in look. No work until then.
3. **Manifest ids.** In `placement.json` `houses`, set `targetId` to `null` and drop the `locationId`
   (or use `rio.homes`). Engine ids come from Codex, not the manifest.
4. **Avenue ends.** End Rio Gabriel Blvd, Mission St and El Camino Ave at the Eastside's north and south
   edges with something deliberate (a fence, barrier, lot, or a curb return) instead of a cut. These are the
   map's outer edges, not the crew border: Rio Gabriel Blvd itself gets no border markings (question 2).
5. After any change, push to `gemini/eastside` as before. Claude re-runs the generator; nothing else in
   `src/**` needs to change.

### Codex (gameplay; `src/city/**`, `src/content/**`)
1. **Resolve `rio.*` in the location API**, as #105 did for `south.*`: add the seven ids (`rio.bodega`,
   `rio.liquor`, `rio.auto`, `rio.taqueria`, `rio.angels-mural`, `rio.courtyard`, `rio.mission`) to
   `CITY_LOCATION_IDS` and allow zone `rio` in `resolveReservoirLocation`, with a test that each answers
   without an error at its door. Claude then moves them from storefront anchors to `DOORS` (same ids).
2. **Register `rio.homes`** (Rio Gabriel Homes) as the location for the six houses in
   `src/strip/eastsideMap.ts` `EAST_HOMES`. Claude then joins them to `HOUSES` and `PROPERTIES`.
3. **Eastside robbery targets** for the three Santa Rosa St houses (`rio-home-01`..`03`), confirmed by Vesper
   (question 3). Tell Claude the target ids; the map attaches them. The three Lorena Rd houses
   (`rio-home-04`..`06`) are private residences.
4. **Territory boundary in gameplay data** (question 2): record that Rio Gabriel Blvd is where Blocc Boys and
   Angels territory meet, as data the engine and Gemini's simulation can read. No visual marking is wanted.
5. No residents or households for Eastside houses until the dedicated Eastside character and household pass
   (question 4). No prices or rentals.
