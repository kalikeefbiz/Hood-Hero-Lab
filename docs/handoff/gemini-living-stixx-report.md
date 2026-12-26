# G6 — Living Stixx City: Plan & Progress Report (Gemini)

**Owner direction:** `docs/handoff/gemini-living-stixx.md` (2026-12-26)  
**Test for everything we build:** Stop anywhere, pick any person on the street, and there is a true answer to *Where did they come from? Where are they going? Why through here?* — never printed to the player, always readable by watching.

---

## 1. Architecture in One Page

One deterministic, seeded simulation (`src/sim/**`) governs **every person on the street** — both canonical named NPCs (`LivingBlockSim`) and the unnamed city population (`StreetCrowdSim`), sharing one navigation graph (`src/strip/navMap.ts`), one obstacle layer (walls + fences + street furniture), and one local steering & locomotion solver (`src/sim/locomotion.ts`).

### Core layers
1. **City-wide Navigation Graph (`src/strip/navMap.ts`)**
   - Built directly from the city's own geometry data (no hand-moved copies).
   - Both sides of every built street and avenue, real painted corner crosswalks only (zero fake mid-block crossings baked into the graph), and corridor widths (`edge.width`) used by steering.
   - Expands in Stage 2 to cover Downtown and The Nawf (including Nawf Ave Station stairs/platform) plus indoor portal nodes.
2. **Unified Locomotion & Steering (`src/sim/locomotion.ts` + `src/sim/streetObstacles.ts`)**
   - **Route diversity:** Seeded per-person, per-trip edge cost variation in `findNavPath` so two people making the same trip pick natural parallel sidewalks and corners instead of identical trails.
   - **Full sidewalk utilization:** Each walker owns a comfortable lateral lane offset across the usable sidewalk width (clamped to walls, fences, and curbs), narrows smoothly at doors and crosswalks, and curves around corners via lookahead.
   - **Human passing & overtaking:** Predictive half-step-aside for oncoming pedestrians and lateral overtaking of slower walkers ahead (replacing the 1.4 s `yield_wait` freeze). Pairs of friends walk side-by-side (`withIds`) and briefly single-file around tight pinches.
   - **Zero-collision obstacle avoidance:** Spatial-grid circular collision + predictive steering around poles, lamp posts, tree trunks, palms, hydrants, bins, and newspaper boxes — active during normal walking *and* fleeing.
   - **Personal mid-block crossing:** Rare, individual opportunistic road cuts (young/bold/late/empty street/meaningful detour saved), picked at a trip-specific spot rather than a crowd hotspot.
3. **Two-Tier Population Engine (`LivingBlockSim` + `StreetCrowdSim`)**
   - **Named NPCs (full engine):** Agency, memory, relationships, faction politics, schedules, group sessions, and `peopleHere` presence (saved in checkpoints).
   - **Unnamed Street Population (lightweight, stateless-rebuildable):** Generated deterministically from `(seed, day, minuteOfDay, district)` around the player's view. Never enters `peopleHere` or campaign saves. Appears/disappears only off-camera, at far distance, or through doors (Stage 2+).
   - **Single drawing seam (`StreetPerson`):** Exposed via `LivingBlockSim.getStreetPeople(...)` and `AvatarAdapter.syncStreetPeople(...)` so Claude's `crowd.ts` becomes a thin renderer of simulation-owned people.
4. **World Presence, Hood Identity & Emergence (Stages 2–5)**
   - **Stage 2:** Indoor/outdoor lifecycle (people actually enter homes, shops, and workplaces through doors; 3 AM streets are quiet with only purposeful night walkers), full 24h rhythm on World Clock V3, and full-city coverage (Nawf + Downtown + SW/SE).
   - **Stage 3:** District demographic & street-grain profiles matching `CANON_BIBLE.md` and `RESERVOIR_CANON.md`; dynamic block-level local danger heat map that steers unaffiliated civilians around hot corners while residents/workers/relatives move with local knowledge.
   - **Stage 4:** Smart-object place advertisements (capacity, open hours, offered needs: food, groceries, haircut, beauty, repair, laundry, church, court, park, transit) driving real customer flow at Hero businesses and real commuters on Nawf Ave Station stairs/platform.
   - **Stage 5:** Cross-system emergence linking `worldEvents.ts`, `informationPropagation.ts`, `groupSessions.ts`, and `StreetCrowdSim` (e.g., shootings emptying a Nawf block for hours, loitering regulars deterring timid shoppers, cookouts filling by word of mouth and thinning when rivals approach, family ties granting safe passage).

---

## 2. Stage Order (Keeping Proposed 1 → 5 Sequence)

The brief's five stages are in the right engineering order — each stage creates the foundation the next one depends on, and every stage ships as a standalone, verifiable PR:

| Stage | Branch / Focus | Player-visible jump |
| --- | --- | --- |
| **Stage 1** | `gemini/g6-stage1-street-locomotion` — **Nobody walks like an ant** | Clean walking graph (no fake mid-block crossings, missing Reservoir/Kirkwood/Baylor sidewalks fixed), zero pole/tree/bin collisions, full sidewalk use, smooth passing/overtaking, friend pairs, unified `StreetCrowdSim` + `StreetPerson` seam ready for Claude's renderer. |
| **Stage 2** | **Everyone has a reason to be here** | Indoors/outdoors through real doors (quiet 3 AM streets), clock-driven daily rhythm, Nawf + Downtown nav & population, persistent identity while watched, `BYSTANDERS` handoff list. |
| **Stage 3** | **You can tell which hood you are in from the people** | Hood & street-level demographics (Reservoir, Southside, Rio Gabriel, Nawf, Downtown, SW/SE), visible street truth (hustlers, working families, unhoused/struggling neighbors), dynamic local danger avoidance & faction reading. |
| **Stage 4** | **They use the city** | Smart-object venues, real customer flow at Lil Jay's / Unc Ray's / Ms. Tonya's / Reggie's, Nawf Ave Station commuter flow up/down the stairs. |
| **Stage 5** | **Things happen without us** | Emergent rumor-driven detours, business foot-traffic shifts, dynamic cookouts/gatherings, kinship-based safe passage. |

---

## 3. Proposed `StreetPerson` Seam, `kind` and `doing` Lists (For Claude C14)

Defined in `src/sim/streetTypes.ts` and re-exported from `src/sim/index.ts` and `src/render/AvatarAdapter.ts`:

```ts
export interface StreetPerson {
  id: string;                 // stable while they exist
  characterId?: string;       // named people only
  kind: StreetPersonKind;     // demographic / faction visual bucket
  look: number;               // deterministic integer seed (body/palette/gait)
  x: number; z: number; y?: number;
  heading: number; speed: number;
  doing: StreetPersonActivity;
  withIds?: string[];         // walking companions or active conversation partners
}
```

### `kind` values (15 total)
| Category | `kind` | Visual intent (for Claude C14) |
| --- | --- | --- |
| General community | `"resident"` | Everyday neighborhood civilian |
| | `"elder"` | Older neighbor, slower comfortable gait |
| | `"youth"` | Younger resident / teenager, quicker stride |
| | `"worker"` | Workwear / warehouse / garage / dock / trades |
| | `"commuter"` | Downtown / train-station commuter attire |
| | `"shopper"` | Neighborhood errand-goer (bags when carrying) |
| | `"hustler"` | Corner-working street look (unaffiliated or subtle) |
| | `"unhoused"` | Worn-down everyday clothes (dignified, never caricature) |
| | `"police"` | Uniformed patrol officer (especially Downtown) |
| Factions | `"blocks"` | Blocc Boys (Reservoir) |
| | `"backstreet"` | Back Street (Southside) |
| | `"angels"` | Gabriel's Angels (Rio Gabriel) |
| | `"blips"` | Blips (The Nawf) |
| | `"muds"` | Mudgang (The Nawf) |
| Named cast | `"named"` | Named NPC (always paired with `characterId`) |

### `doing` values (12 total)
`"walk"`, `"run"`, `"flee"`, `"wait"`, `"post_up"`, `"talk"`, `"browse"`, `"eat"`, `"sit"`, `"work"`, `"carry"`, `"board"`

*(Claude can map any unrecognized `kind` to a plain body and any unrecognized `doing` to stand/walk until C14's visual pass lands.)*

---

## 4. What We Need From Claude, Codex, and Keith

### Needed from Claude (C14 — do not block Stage 1)
1. **Wire `crowd.ts` / `living.ts` to the new `StreetPerson` seam:** Pass `{ player, seen, targetCount, hourOfDay, danger }` into `sim.stepStreetCrowd(...)` and render `sim.getStreetPeople(...)` (or `adapter.syncStreetPeople(sim, alpha)`) instead of `crowd.ts`'s internal random walker. Keep `crowd.ts`'s adaptive FPS target count (`want * busy`) as the `targetCount` input.
2. **Official street-furniture collision export + painted crossings list (optional upgrade):** For Stage 1 we derived poles, lamps, trees, palms, hydrants, bins, and boxes in `src/sim/streetObstacles.ts` directly from the repo's street configs (`art/strip/scripts/street.py`, `art/reservoir/scripts/blocc_boy_street.py`, `art/*/streets.json`, `art/southside/flank_streets.json`). Exporting a single canonical `STREET_OBSTACLES` / `PAINTED_CROSSINGS` array from `cityMap.ts` (including Downtown & Nawf furniture) will let us drop our derived mirror cleanly.
3. **Door anchors & gathering spots outside the Reservoir (needed for Stage 2–4):** Especially Downtown (storefronts, offices, docks), The Nawf (bodegas, projects, stoops, Nawf Ave Station stairs/platform entry), Southside & Rio Gabriel gathering spots.
4. **Visual pass (for Stage 3–4):** Distinct looks for the `kind` table above and animations for `sit`, `eat`, `carry`, `browse`, `board`.

### Needed from Codex (for Stage 2–4, not blocking Stage 1)
1. **Named `BYSTANDERS` registration (AGENTS.md 00D):** We will provide the exact list of `BYSTANDERS` in `src/strip/living.ts` needing canonical character records in Stage 2, starting with characters already known to the engine (`pablo`, `contact-angels`, `contact-blips`, `contact-muds`, etc.).
2. **NPC commerce / street-action intention contracts (Stage 4–5):** When NPC customers buy from Lil Jay's or other Hero businesses, or when street tension escalates, we will emit intention proposals rather than mutating economy/heat state.

### Open questions for Keith (non-blocking — building so answers can flip in data)
1. **Nawf turf split (Stage 3):** Which Nawf streets/blocks lean Blips vs. Mudgang? Current `BYSTANDERS` placement suggests Blips around the Projects & Nawf Ave west (`z -260..-308`) and Mudgang around Freeman Blvd & the Court (`z -150..-169`). We will use that as a data-driven default until confirmed.
2. **Second elevated train stop (Stage 4):** Nawf Ave Station is at `(67..105, -309)`. Adding a second stop on the Kirkwood El line (e.g. near Reservoir / Downtown edge) would enable real cross-city train trips; until confirmed, Stage 4 will treat Nawf Ave Station as a real off-map commuter terminal without faking a second stop.
3. **South-West & South-East residents (Stage 2–3):** Keeping them blended with adjacent hoods with no invented lore.

---

## 5. Stage 1 Progress Log ("Nobody walks like an ant")

**Branch:** `gemini/g6-stage1-street-locomotion` (based on `main` `9f8b288`)

### What changed in Stage 1
- **Clean city sidewalk graph (`src/strip/navMap.ts`):**
  - Removed all unpainted mid-block crosswalks (`lilbit-mid`, `lilbit-west`, `dirty-west`, and Southside `*-mid` links at `x = 90`).
  - Added missing Reservoir south sidewalks (`blocc-s`, `norefund-s`, `bigmouth-s`), extended Lil Bit north/south to the west end with a wrap (`lilbit-west-end`), added Baylor Ave east/west sidewalks and corner crossings, added Southside Kirkwood east sidewalk (`15.3`, south of Mercy where El piers end), and added both-side Eastside/South-East avenue sidewalks with 4-way corner crossings.
  - Centered Reservoir sidewalk lines off curbs while keeping Kirkwood St west at `x = 6.0` (`width = 1.1`) clear of Kirkwood El piers (`x <= 5.45`) and curb (`6.6`), propagated per-line `width` to `NavEdge.width`, and added perpendicular corner stops + corner-abreast destination stops so `story/route.ts` nearest-node lookup stays on the main corridor.
- **Street furniture collision & spatial index (`src/sim/streetObstacles.ts`, `src/sim/derivedNavMap.ts`):**
  - Derived 487 circular street furniture obstacles (`pole: 162`, `lamp: 105`, `tree: 81`, `bin: 55`, `hydrant: 42`, `palm: 38`, `box: 4`) directly from the repo's street data (`art/strip/scripts/street.py`, `art/reservoir/scripts/blocc_boy_street.py`, `art/*/streets.json`, `art/southside/flank_streets.json`) indexed into a 16 m spatial grid.
  - Added a WeakMap-cached 16 m spatial grid for `FENCES` in `src/sim/derivedNavMap.ts` (cutting named-sim step cost from `0.724 ms` to `0.114 ms`).
- **Unified human locomotion & route diversity (`src/sim/locomotion.ts`, `src/sim/pathfinding.ts`, `src/sim/engine.ts`):**
  - Added corridor-level personal route diversity (`createPersonalRouteModifier`) to `findNavPath` while preserving A* admissibility (`>= 1.0`).
  - Shared steering & collision solver (`stepPedestrianLocomotion`, `resolveFullCollision`) used by **both** named NPCs (`LivingBlockSim`) and unnamed passersby (`StreetCrowdSim`): full sidewalk-width lane usage, lookahead cornering, predictive half-step-aside passing & overtaking (retired the 1.4 s `yield_wait` freeze), side-by-side companion walking (`withIds`), predictive steering around street furniture and compact AABB sidewalk props (`localWalls`), monotonic curb clamping (zero lateral snap/teleport), and 2-pass wall+fence+furniture collision resolution.
- **Unified unnamed street simulation & `StreetPerson` seam (`src/sim/streetTypes.ts`, `src/sim/streetCrowd.ts`, `src/sim/engine.ts`, `src/render/AvatarAdapter.ts`):**
  - Deterministic `StreetCrowdSim` using `SeededRng` (zero `Math.random()` or `Date.now()` in `src/sim/**`): real origin→destination A* trips with provenance (`originLabel`, `destinationLabel`, `reason`), ~24% friend pairs walking side-by-side, rare personal mid-block crossings (never shared hotspots), gunfire fleeing along sidewalks with zero collisions, and zero-alloc `StreetPerson` snapshots.
  - Unnamed people never enter `peopleHere`, `peopleNear`, or saved checkpoints.

### Before / After (`npx vite-node scripts/sim/street-audit.ts`, same seed `20261226`)

| Place (60 passersby, 10 min) | `inALine` | `midBlockCrossings` | `topTwoSpotsShare` | `halfOfWalkingOn` | `insideWall` / `shoulder` / `fence` / `furniture` | `overlapping` | `avgStepMs` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Lil Bit Lane, west end** | `36.0%` → **`2.8%`** | `292` → **`0`** | `62.3%` → **`0%`** | `155 m²` → **`307 m²`** | `0 / 0 / 0 / 228*` → **`0 / 0 / 0 / 0`** | `1.6%` | `0.177 ms` |
| **Blocc Boy Blvd** | `32.2%` → **`6.6%`** | `172` → **`0`** | `70.9%` → **`0%`** | `193 m²` → `95 m²` | `0 / 0 / 0 / 105*` → **`0 / 0 / 0 / 0`** | `4.2%` | `0.188 ms` |
| **Back Street Blvd** | `32.4%` → **`2.9%`** | `98` → **`0`** | `83.7%` → **`0%`** | `194 m²` → **`345 m²`** | `0 / 0 / 0 / 81*` → **`0 / 0 / 0 / 0`** | `1.4%` | `0.183 ms` |
| **Cerveza Blvd, Rio Gabriel** | `20.5%` → **`1.6%`** | `0` → **`0`** | `0%` → **`0%`** | `380 m²` → **`447 m²`** | `0 / 0 / 0 / 96*` → **`0 / 0 / 0 / 0`** | `1.6%` | `0.191 ms` |
| **Nawf Avenue / Downtown** | `0` people (Stage 2) | — | — | — | — | — | `0.002 ms` |
| **Fleeing stress check (all 4 built hoods)** | — | — | — | — | **`0 / 0 / 0 / 0`** | `4.1%` | — |
| **Named people (38 NPCs, 1 day)** | `8.8%` → **`1.2%`** | `53` → **`0`** | `94.3%` → **`0%`** | `121 m²` → **`131 m²`** | `0 / 0 / 0 / 0` → **`0 / 0 / 0 / 0`** | `2.2%` → **`0.6%`** | `0.724` → **`0.114 ms`** |

*\*Baseline 5-minute furniture hit counts from `docs/handoff/gemini-living-stixx.md`.*
- **Combined CPU step budget:** `~0.185 ms` (60 unnamed) + `~0.114 ms` (38 named) = **`~0.30 ms/step`** (well under the `~1 ms` mobile budget).
- **Provenance:** `100%` of both unnamed walkers and named NPCs carry a real origin, destination, and reason.

### Verification run (all after final edit)
- `npx vite-node scripts/sim/street-audit.ts`: passed (numbers above).
- `npm test`: **100 / 100 test files passed, 1,007 / 1,007 tests passed** (including new `src/tests/g6Stage1StreetLocomotion.test.ts` 6/6, `livingReservoir.test.ts` 8/8, `g2NavigationReliability.test.ts` 8/8, `cityPeople.test.ts` 78/78, `storyRoute.test.ts` 3/3, `southFlanks.test.ts` 4/4).
- `npm run build` (`tsc -b && vite build && build-info.mjs`): passed cleanly (`dist/` built in 11.64s).
- Determinism check (`rg "Math\.random|Date\.now" src/sim/`): zero runtime occurrences.

### Honest limitations & what was NOT tested
1. **Live renderer hookup awaits Claude C14:** Per `AGENTS.md` §000, Gemini did not edit `src/strip/crowd.ts` or `src/strip/living.ts`. On merge, the improved `navMap.ts` graph (no fake mid-block crossings, full two-sided Reservoir sidewalks) and the upgraded named-NPC locomotion take effect immediately in the browser, while the unnamed passersby renderer in `crowd.ts` still runs its legacy walker until Claude C14 points `crowd.ts` at `sim.stepStreetCrowd(...)` / `StreetPerson`.
2. **Not tested on a real iPhone or live browser canvas:** All verification ran headlessly in Node/Vitest/vite-node (`street-audit.ts`, `npm test`, `npm run build`). Real Safari frame pacing and visual feel on Keith's iPhone still need live playtesting after Claude wires C14 and deploys.
3. **Blocc Boy Blvd pavement spread (`95 m²`, `overlapping 4.2%`):** Because Downtown (`x > 16`) is still excluded in Stage 1, the audit camera at `Blocc Boy Blvd (-10, 47)` sits 16 m west of Kirkwood St (`x = 6.0`), which is the only north-south eastern spine of the Reservoir and is only `1.1 m` wide beside the Kirkwood El piers. That narrow corridor concentrates north-south Reservoir/Southside transfers; once Downtown opens in Stage 2 and Kirkwood east side connects north, Blocc Boy's spread will widen naturally.
4. **Rare personal mid-block crossings:** The mechanism is implemented and gated to bold/hurried/late-night individuals away from corners, and stays at `0` in the standard 14:00 daytime 10-minute audit windows (well under the `< 20` ceiling, with zero hotspots). If Keith wants slightly more visible solo jaywalkers on quiet blocks at night/afternoon, the threshold in `maybeStartPersonalMidBlockCut` is a single tunable constant.
5. **Named people at 3 AM (`outdoorsAtThreeAm: 38`, `mostOnOneDoorstepAtThreeAm: 5`):** Unchanged in Stage 1 — moving people indoors through doors is Stage 2.
6. **Walls/doors report from Keith:** Still zero wall/shoulder/fence/furniture collisions across normal walking AND the 4-district gunfire fleeing stress check; we did not reproduce wall clipping in simulation, so if Keith still spots a visual clip in-browser, it is likely a drawn wall sitting up to 0.3 m outside its `WALLS` collision box or legacy `crowd.ts` prior to C14 wiring.

### Claude's review and hookup (2026-12-26)

The audit numbers reproduced exactly, and a separate check against the drawn buildings and furniture agreed: nobody walks through poles, trees or bins at the four places. Changed while connecting it to the screen, all yours to improve on:

1. **People shivered when they passed each other.** The audit samples twice a second, so it can't see this: at 60 frames a second the heading flipped up to 7 degrees one way and back on consecutive frames, about 970 reversals per person per minute at Lil Bit Lane. `stepPedestrianLocomotion` now eases its turn rate (`turnRate`, passed back in each step). `cityPeople.test.ts` guards it.
2. **People vanished in view** when the target dropped, at nightfall or when a phone struggles. Now only people off camera and 12 m away or more are let go, so the count can run over for a while.
3. **Southside looked 40% emptier than before**, because people who came in off camera were recycled after five seconds. Four in five now come in far ahead on camera.
4. `crowd.ts`'s random walk and the audit's `--legacy-crowd` mode are gone.

### Doors for Stage 2: the Nawf and Downtown (Claude, 2026-12-26)

Import from `src/strip/northDoors.ts`. Everything in it is read off the street builders by `art/streets/doors.py`, so positions match the drawn buildings.

| Export | What it holds |
| --- | --- |
| `NORTH_DOORS` (256) | Every drawn entrance: 188 in the Nawf, 68 Downtown. `x`, `z` is where to stand, `door` is the doorway, `facing` is the way out. `kind` says what it is (home, shop, food, service, office, dock, stall, police and so on), `floors` how tall the building is, `side` whether it is a front or a back door. |
| `NORTH_BLOCKS` (72), `NORTH_CROSSINGS` (240) | Pavement blocks and painted crosswalks, kerb to kerb. Enough to lay sidewalks for both hoods: they have none in `navMap.ts` today, apart from the few through-lines Downtown. |
| `NORTH_BENCHES` (72), `NORTH_SPOTS` (10) | Seats, and places to gather: The Court, two ball courts, the playground, the garden, the memorial wall, the fountain, two bus shelters and the station platform. |

- **The station:** `nawf-1-3-door-0` is the foot of the stairs. The platform is the `platform` spot, 6.84 m up; `streetHeight(x, z)` gives the height on the way. The stairs are the only way up.
- **Indoors:** walk to `x`, `z`, turn to `facing + π`, walk to `door`, and stop drawing the person there. Coming out is the reverse. City Hall's doors are up the steps, 6 m from where people stand; the walk-up stoops are 1 to 3 m.
- **Trees, lamps, hydrants, bins and shelters** in both hoods are already in `WALLS`. You don't need a furniture list for them.
- **Keep these out of `DOORS`.** `DOORS` turns on location cards and prompts for the player, and neither hood has that gameplay yet.
- **Not confirmed:** `match: "likely"` marks a building that fits a known location by trade and position but not by name. The deli's sign says River Deli, the barber's says Fresh Cuts, and all six towers signed North Courts are taken as the Nawf Projects.
- **Not covered:** apartments above the shops have only the building's back door. Nothing here says which gang holds which block; that is still Keith's call. Gathering spots for Southside and Rio Gabriel are still to come, so ask when you need them.

`northDoors.test.ts` walks the map's own collision from a Nawf street to every door, bench, spot and crossing end. All are reachable with your `NAV_CLEARANCE`. Nine doors were also checked by eye in the game.
