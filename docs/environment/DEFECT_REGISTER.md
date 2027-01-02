# Environment defect register (HH-ENV-01, Phase 1)

Scope: the Reservoir (Westside), Southside and Rio Gabriel (Eastside), inspected on 2026-12-13 at pedestrian height, from elevated views and through the gameplay follow camera. Every view is a fixed camera in [`views.json`](views.json) (52 views), so any shot here can be retaken identically with `scripts/env/capture-views.mjs`. Machine findings come from the in-browser audit (`window.__strip.envAudit()`, [`src/strip/envAudit.ts`](../../src/strip/envAudit.ts)), which measures rendered triangles, not just bounding boxes; every finding below was also looked at in a screenshot before it went into the register.

How to read it: coordinates are three.js world metres (x east, z south, y up). Severity: **critical** breaks play or reads as broken from the gameplay camera; **major** is visible or walk-through in normal play; **minor** is a tolerance miss a player rarely notices. Status: **fixed** (in this PR), **open** (recorded, not touched: the brief keeps this pass to Lil Bit Lane), **verify** (the audit flags it but the screenshots do not show it clearly).

Totals (audit, non-info findings):

| District | main before | this branch | Notes |
| --- | --- | --- | --- |
| Lil Bit Lane (benchmark) | 18 | **0** | Clean; the e2e test keeps it at zero |
| Reservoir (rest) | 32 | 32 | untouched (includes the two Southside street GLBs, S07) |
| Southside | 90 | 48 | 16 critical in-road went with the loader fix (R01) |
| Rio Gabriel | 59 | 59 | untouched |

## City-wide (root cause in shared code)

| Id | Defect | Where | Sev. | Likely cause | Status |
| --- | --- | --- | --- | --- | --- |
| R01 | Buildings stand **backwards**, their fronts through the sidewalk and into the road, depending on where you start (which copy of a GLB loads first). Seen on the Southside bandos on Back Street Blvd (122, 232.5) and elsewhere. | every reused GLB with `rotY` = π | critical | `loadScene` returns the original scene first and clones for later copies. `Object3D.copy` copies the quaternion, so a π-turned source became Euler (π,0,π); the old `rotation.y = rotY` then left the clone flipped. | **fixed**: `src/strip/placement.ts` `applyPlacement` resets the whole rotation; regression test in `src/tests/environment.test.ts`. Shots: `shots/register/R01-bando-backwards-{before,after}.jpg`, `R01-bando-backstreet-{before,after}.jpg` |

## Lil Bit Lane (Reservoir, benchmark street; all fixed)

| Id | Defect | Asset / id | At (x, z) | Sev. | Likely cause | Fix |
| --- | --- | --- | --- | --- | --- | --- |
| L01 | Tan house garage sits in Blocc Boy Blvd's storefronts behind the south lot | `house-tan.glb` (south copy), `Garage_tan` | (-2.5, 27) | critical | Placement of a north-lot model on a shallow south lot | Garage omitted on that copy (`omit`), collision rect cut back to 30.5. `R02-tan-garage-in-storefronts.jpg` |
| L02 | North tan garage stands outside its lot, no collision | `house-tan.glb` north, `Garage_tan` | (-17, -18.5) | major | Lot generator 19 m deep, garage at 21 m | Generator `LOT_D` 23; wall `house-tan-garage`. `R03-tan-garage-outside-lot.jpg` |
| L03 | South lots bare: no grounds, walks, fences, the abandoned lot undressed | `street.glb` | z 16..33 | major | Generator only dressed the north side | `SOUTH_LOTS` in `street.py`: ground, walk to each porch step, side/back fences, bando-lot grass. `lbl-05`, `lbl-09`, `lbl-14` |
| L04 | West end stops in a raw cut: road ends at nothing | `street.glb` | x -50 | major | No terminator in generator | Sidewalk wrap, curb lip, guardrail with marker; solid `lil-bit-dead-end-rail`. `lbl-11` |
| L05 | Walkways and gates do not meet the porch steps | `street.glb`, homes 01-07 | north and south lots | major | Walks at lot centre, houses off-centre | `NORTH_STEPS` / per-lot `steps`; home anchors moved onto the steps (ids unchanged) |
| L06 | Kirkwood house (res-home-07) unfenced, sits on bare ground; sidewalk seam | `street.glb` | (22, 24) | major | Generator stopped at Kirkwood | Lot ground, front fence with gate at x 22, side fences. `lbl-10`, `R05-kirkwood-seam-and-lots.jpg` |
| L07 | Bench in the middle of the sidewalk, no back | `street.glb` | (-6, 13) | minor | Placement | Moved to the back of the walk with a backrest; solid `lil-bit-bench` |
| L08 | Visible fences with no collision; Lil Jay's dumpster walk-through | `street.glb` | 28 fence runs | major | Collision hand-copied into `cityMap.ts` and drifted | Generator writes `src/strip/generated/lilBitLane.json` (28 fences, 3 solids); `cityMap.ts` spreads it into `FENCES`/`WALLS` |
| L09 | Giant stretched crack texture on asphalt and walks | `street.glb` | whole street | major | Committed GLB was older than its script's UV tiling | Rebuilt from source with `art/strip/scripts/build_street.sh` |
| L10 | Curb grass growing on Kirkwood asphalt; z-fighting back field | `street.glb` | x 6.3..14.3 | minor | Scatter ignored the cross street; overlapping planes | Scatter skips Kirkwood; ground split |

Before/after pairs from identical cameras: `shots/lil-bit-lane/lbl-01..14-{before,after}.jpg`.

## Reservoir (rest of district; open)

| Id | Defect | Asset / id | At (x, z) | Sev. | Likely cause |
| --- | --- | --- | --- | --- | --- |
| R10 | Visible fence runs with no collision (walk-through): 65 m on Big Mouth, 52 m on No Refund, 18.8 m on Blocc Boy, 13.5 m on Dirty Money, plus the boarded house and tan bungalows | `big-mouth-blvd.glb`, `no-refund-road.glb`, `blocc-boy-blvd.glb`, `dirty-money-drive.glb`, `boarded-house.glb`, `house-tan-bungalow.glb` | e.g. (-61..4, -28.2), (-48..4, 104.8) | major | Same as L08: street GLBs built by older copies of the generator; collision never generated. Fix by the L08 route. `R10..R13` |
| R14 | Water tower collision bigger than the visual (invisible walls up to 2 m); its door anchor stands on asphalt | `reservoir-water-tower.glb`, `reservoir.water-tower` | (-67.1, -36.4); anchor (-60.2, -35.9) | major | Rect drawn round the fenced yard, not the tower; anchor at the kerb | `R14-water-tower.jpg` |
| R15 | `lot-court` (basketball court) has no wall rect; its fence has 1.6 m without collision | `lot-court.glb` | (-16.2, 82.8) | major (audit says critical; it is an open court, so only the fence matters) | Open structure; fence collision missing |
| R16 | Curb grass over the asphalt at the Kirkwood crossings | street GLBs | (9.5,-43.7), (13.8,45), (9.7,-95), (12.8,89) | minor | L10's scatter bug in the older street GLBs |

## Southside (open)

| Id | Defect | Asset / id | At (x, z) | Sev. | Likely cause |
| --- | --- | --- | --- | --- | --- |
| S01 | Back-to-back lots: houses on adjacent streets touch at the rear (0.2-0.37 m overlap), and two collisions merge into invisible walls up to 3.35 m | `southside-bungalow`, `-two-flat`, `-vacant-house`, `-bando` | (150.7, 323.3), (70, 275.3), (122, 232.5) | major | Block depth in the Southside layout generator is shorter than two lots. Shared generator fix | 
| S02 | Porch/eave overhangs 0.3-1.1 m outside collision on most houses and both towers | Southside houses, `tower-a/b` | e.g. (40, 219.4) | minor | Collision rects from the base footprint only |
| S03 | Tree and pole of the towers court stand over the No Love Lane asphalt | `southside-towers-court.glb` | (68, 240.2) | major | Placement against the road edge |
| S04 | A 28 m-wide element of the court at z 268.3 has no collision | `southside-the-court.glb` | (27.6..56.4, 268.3) | verify | Thin (0.16 m) visual, probably a fence or rail; check in game |
| S05 | Roofs read pure black | `SS_Shingles` material | all Southside houses | major | Material/texture value too dark under the city lighting. `S01..S05` shots |
| S06 | Large empty lots read unfinished from the follow camera | Southside layout | several blocks | major | Layout has gaps with no dressing | 
| S07 | Two Southside street GLBs are classed as Reservoir in the audit | `southside-mercy-st.glb`, `southside-last-chance-ave.glb` | — | minor (tooling) | District lookup by street name; harmless, fix with the audit next pass |

## Rio Gabriel (open)

| Id | Defect | Asset / id | At (x, z) | Sev. | Likely cause |
| --- | --- | --- | --- | --- | --- |
| E01 | Home and lot fences without collision (Santa Rosa homes, Cerveza lot, mural yard) | `rio-home-blue-stucco`, `-corner-bungalow`, `-courtyard-end`, `cerveza-blvd.glb`, `rio-angels-mural` | e.g. (207..235, -95.2), (206.5, 16.7..25.5) | major | Fences in the GLBs, none in the placement manifest |
| E02 | Storefronts measured 22 cm above the yard ground around them | `rio-bodega`, `-liquor`, `-auto`, `-walkup-725`, `-food-mart`, `-el-pueblo`, `rio-angels-mural` | (215, 1.1) and others | verify | The yard ground is sunk to -0.22 while the slab sits at 0; grazing shots (`E06-bodega-base-low.jpg`) show no visible gap, so it may read as a kerb step |
| E03 | Fronts and canopies 0.4-1.8 m outside collision | most Rio buildings | e.g. (223, -102.6) | minor | Collision rects from the footprint only |
| E04 | Steps run onto the sidewalk on Mercado St | Mercado buildings | z ≈ -45 | minor | Placement setback | 

Shots: `shots/register/E01..E06`.

## Performance (same three cameras, main vs branch)

| View | main | branch |
| --- | --- | --- |
| Lil Bit street | 202 draw calls, 129,051 triangles | 202, 131,531 |
| Lil Bit overview | 271, 138,495 | 272, 140,977 |
| Gameplay camera on Lil Bit | 95, 116,313 | 96, 118,945 |
| Whole city loaded | 282,087 triangles | 284,567 (budget 300,000) |
| Downloaded | 56,474,099 bytes | 56,448,211 bytes |

`street.glb` went from about 524 KB to 498 KB.

## Environment pass, 2026-12-25

- **Fixed: R10, E01 (and R15's fence).** Every fence a model draws is solid. `node scripts/trace-fences.mjs && node scripts/measure-fences.mjs` traces them from the shipped models into `src/strip/generated/drawnFences.json` (58 runs, 608 m) and measures their height for vaulting. Three walking spots moved to use the gates the fences leave (Lot Court gate and sideline, Miss Pat's walk, the Dirty Money bando yard).
- **Fixed: flickering paint, kerbs and signs (Z01).** Paint lay level with the asphalt once packed. `src/strip/surfaceLayers.ts` draws the thing on top a few depth steps nearer. `node scripts/env/zfight.mjs out.json` lists what is left: overlaps inside one material, mostly unseen undersides, plus the two below.
- **Fixed: uneven pictures (Z02).** Four pictures were 1448x1086, which desktop graphics chips refuse; now 1448x1088. `scripts/pack-pictures.mjs` repairs any such picture it meets.
- **Open: Z03**, Southside pure black patch baked where two surfaces coincide: the Towers court walkway cross (66, 223.7). Needs the source separated and the light baked again. (The rowhouse steps, the same fault, were fixed 2027-01-02.)
- **Fixed: Z04 and S05, missing and black roofs.** Eleven models had roof faces wound the wrong way, so the city drew only the underside: the two-story and tan bungalow on Dirty Money Drive and Big Mouth Blvd, the boarded house's and duplex's porch gables, the church, bandos, vacant houses and food mart awning, the San Gabriel Mission, the Courtyard Apartments and two Eastside homes. `Builder.roof()` in lib3d.py always faces a slope up; `src/tests/roofs.test.ts` fails if one comes back.
- **Fixed: Dirty Money Drive houses.** The two-story's porch, posts, railings and stairs are square to the house, stairs meet their doors, chimneys stand on the roof, and the photo's background no longer shows at the porch ends.
- **Fixed: Lil Bit Lane trees** stood in the gaps between houses and cut into the roofs; they are in the back yards now.
- **Fixed: the Westside's open west side.** Baylor Ave runs north to south past the ends of No Refund Road, Blocc Boy Blvd and Lil Bit Lane, with six shops (blockouts, `art/reservoir/scripts/build_westside.sh`) and homes on the empty lots. `src/strip/cityEdge.ts` draws streets and houses past the walkable edge.
- **Added: the elevated line over Kirkwood St** (`art/streets/kirkwood_el.py`), the edge between the Westside and Downtown.
- **Changed: heights and empty lots** (the approved whole-city sketch). Downtown's first and last columns are 4 to 6 storeys and step up to the towers in the middle (`art/streets/downtown.py`). Seven Nawf lots are parks, courts, a garden and row houses (`GREEN` in `nawf.py`, shapes in `green_lots.py`). The Eastside's empty lots hold a market, a soccer pitch, a plaza, a garden (`art/streets/east_lots.py`) and nine more homes, scenery with no property ids.
- **Changed: the city's edge** now has streets past it on every side (`cityEdge.ts`); the Nawf's row of buildings outside the map is gone.
- **Added: South-West and South-East**, so the south spans the city's width like the Nawf (docs/CITY_GEOGRAPHY.md). Grand Avenue now reaches Mercy St; the Community Center moved 29 m east to make room. New buildings are the hoods' own; the court, market, park and school (`art/streets/south_lots.py`) are blockouts.
- **Changed: distant buildings** past the fog are skipped, and past 118 m they go without doors, trim and other small parts (`streetDetail.ts`).
- Sky views used to check this pass: 75 m up over each district, compared before and after.

## Vesper's batch 2 art, 2026-12-28

- **Changed: Nawf shops.** Each building had one shop stretched 85 to 120 ft wide. `art/streets/storefronts.py` hangs two to four real fronts of about 26 ft side by side, with the flats' own door between them. The board, windows, door, awning and fruit stands sit at real depths. Which shops stand where: `fixed` in `nawf.py`, the one a building is known for first, so it keeps the block's first door.
- **Changed: markets, parks, playgrounds, gardens and the plaza** (`north_lots.py`, `green_lots.py`, `east_lots.py`) follow Vesper's pictures.
- **Pictures:** full-size sources as JPEG in `art/streets/vesper/`; `python3 art/streets/vesper_textures.py` packs them into shared sheets (`vesper_fronts`, `vesper_places`, about 3 MB with their night light). It also repaints the word "Bronx" on five posters, and paints nine more boards on Vesper's blank one. Fonts there are SIL Open Font License.
- **Fixed: flat ground in the open lots.** Models from `art/streets` outside Downtown and the Nawf drew their plain far copy on top of the near one. `streetDetail.ts` now switches between the two for any model that has both.
- **After changing a builder:** `nawf.py`, then `doors.py` (NPC doors), `east_lots.py`, `south_lots.py`, `gen_flanks.py`, `gen_eastside_map.mjs`, `trace-fences.mjs`, `measure-fences.mjs`.

## Shared surfaces, 2027-01-01 (owner notes #328, #344)

- **Changed: every wall, road, floor and painted part has relief, its own shine, stains and wear.** `art/surfaces/make.py` draws eight seamless pictures and one of weather (numpy, nothing downloaded). `src/strip/surfaces.ts` lays them by position in the city, in metres, and picks one from the material's name: a new material gets one by being named like its kind (`..._Brick`, `..._Concrete`, `..._Facade`), and glass, light and leaves get none.
- Brick, concrete, sidewalk and asphalt no longer use the old color and normal pictures; house fronts and painted parts keep their colors. Only for things that stand still: the pattern is fixed to the ground.
- **Precinct:** plaster walls and ceiling, waxed tile floor, wooden desks (`art/streets/central.py`).
- Measured on a Nawf block, emulated phone, software renderer: picture memory 67.5 to 69.6 MB, frame 334 to 301 ms at dusk and 367 to 399 ms at night, same draws, 5 MB more to download. Not measured on a real iPhone. `strip.html?surfaces=off` shows the city without them.

## Windows, 2027-01-02 (owner note #330)

- **Astra's 22 painted windows** (`art/streets/windows_astra`, a day and a night picture each) replace the code-drawn ones of #349 and the plain windows of the older Southside, Lil Bit Lane and Rio models. `python3 art/streets/windows.py` packs them on one sheet (`civic_windows`, `civic_lights`).
- `src/strip/windowSheet.json` says where each design is and which designs a kind of building draws from (16 each: walkup, projects, homes, rundown, downtown, civic, shop). Change a mix there, then rebuild art/streets.
- Buildings from art/streets: `window(kind, n)` in `textures.py`; `mesh.face` cuts it to the opening. Older models: `src/strip/windows.ts`, when each copy is placed, so two copies of a house differ.
- A picture is cropped rather than stretched by more than a fifth. Half are flipped, each has its own light (vertex color), and about half are lit (vertex alpha).
- Shop displays and the trains' insides are still drawn in code. Buildings with a painted front of their own (`<Name>_Window`) keep it.

## Trees and front steps, 2027-01-02

- **Changed: every street tree** is one of three models in `public/assets/trees.glb` (at most 1,136 triangles), drawn with `tex/street_trees.ktx2`; `python3 art/streets/trees.py` makes both. `src/strip/trees.ts` plants them: blocks from `art/streets` list their spots (`Block.plant`, kept in the first material's extras because gltfpack drops a node's), and the older streets' own trees are removed when they load and replaced on the spot. One draw per street. To use other models, keep three meshes of about 6 m with the trunk at the origin.
- **Fixed: front steps that stopped short of the building** (owner notes #321, #322): the Southside towers (0.9 m gap) and the Community Center (1.3 m). The landing now runs to the door and the door stands on it.
- **Fixed: the two-flats' porch rail** crossed the top of the steps, and the porch had nothing under it.
- **Fixed: pure black sides on the rowhouse and tower steps.** Steps sit side by side instead of overlapping (`stairs()` in `southside.py`).
- All 61 building models were photographed from the side to check. **Open:** the steps of Rio duplex 1508 are only painted on its front.

## Recommended order once the benchmark is approved

1. R10/E01: generate fence collision from source for every street and building GLB (the L08 route).
2. S01 + S03 + S06: Southside block depth and dressing in its layout generator.
3. S05: Southside roof material.
4. R14, R15, E02 (verify), then the minor overhang tolerances.
