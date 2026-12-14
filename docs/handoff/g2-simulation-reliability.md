# G2 — City Simulation and Navigation Reliability Report

**Agent:** Gemini  
**Date:** 2026-12-12  
**Branch:** `gemini/g2-sim-navigation-reliability`  
**Scope:** Autonomous population simulation validation and reliability hardening across the three-district Stixx City geography (`Reservoir`, `Downtown` temporary connectors, `Southside`, and `Rio Gabriel`). Zero edits to Claude-owned geometry/renderer (`src/strip/**`), character assets, or gameplay rules.

---

## 1. Confirmed Simulation Defects Fixed (`src/sim/**`)

| # | Defect | Root Cause | Fix | Before -> After |
| --- | --- | --- | --- | --- |
| **SIM-1** | **311 / 752 nav nodes misclassified as `"reservoir"`** (41.4% of the city graph) | `resolveHoodHeroNodeZone` in `src/sim/agency/hoodHeroAdapter.ts` only checked ID prefixes, a Reservoir/Southside street-name set, and hardcoded `z >= 135`, ignoring `x` and `DISTRICT_FRAMES` from `src/strip/cityGeography.ts`. | Updated `resolveHoodHeroNodeZone` to consume authoritative `DISTRICT_FRAMES` / `inBounds` from `src/strip/cityGeography.ts` (matching `src/strip/districts.ts`). | **311 mismatches** (248 Rio, 60 Downtown, 3 Southside) -> **0 mismatches** across all 752 nodes. Quanny (`blocks`, hostile to `angels`) Rio Gabriel routine-accessible nodes: **248 -> 0** (261/261 blocked). |
| **SIM-2** | **Circle-vs-AABB vs Square-vs-AABB mismatch at building corners** | `resolveWorldCollision` (`src/sim/derivedNavMap.ts`) resolved collisions with Euclidean circle-vs-AABB at exact `radius`, whereas `isPointWalkable` used square `pointInRect` (`<= margin`), inflating corners by `sqrt(2)` and rejecting exact-boundary points. | Aligned `isPointWalkable` to true circle-vs-AABB distance and added a `1e-3` push epsilon + 2-pass relaxation to `resolveWorldCollision`. | Tight-anchor `settleSlot` unwalkable rejections: **8 -> 0**. 24-hour 25-NPC unwalkable steps: **6 / 120,000 -> 0 / 120,000**. |
| **SIM-3** | **Dead stall-detection code (`blockedTicks`) & `settleSlot` wall-walking** | `npc.blockedTicks` was initialized and cleared but never incremented or acted on. In `stepNpcMovement`, NPCs unable to reach a `settleSlot` past a wall stayed in `locomotion = "walk"` forever. | Wired `blockedTicks` stall detection (>= 8 zero-progress ticks triggers re-anchor & replan, logged as `route_stall_recovered`) and ended `settleSlot` stepping when `moved <= 1e-3`. | Pinned NPCs recover within **0.4 s** (8 ticks at 20 Hz); 16-NPC crowd convergence settles with **0** wall-walking NPCs. |
| **SIM-4** | **Boxed-in O(V) A* spike & repeated 6 s blocked-route storms** | `findNavPath` (`src/sim/pathfinding.ts`) ignored precomputed `componentByNodeId`. `pickReachableFallback` (`src/sim/engine.ts`) ran full A* against ~250 Reservoir nodes when boxed in, ignored non-Reservoir districts during cross-district fallback, and retried blocked targets every 6 s indefinitely. | Added O(1) connected-component early exit in `findNavPath`, O(degree) boxed-in check + nearest-12 bounded shortlist across current/home district in `pickReachableFallback`, and exponential backoff (`6s -> 12s -> 24s`, reset immediately on `blockNode(..., false)`). | Boxed-in single-tick time: **6.70 ms -> 1.71 ms** (~3.9x faster). Persistent 30 s blockage retries bounded cleanly; unblocking recovers within **<= 3 s**. |
| **SIM-5** | **C2 persistence compatibility gaps (`src/sim/persistence.ts`)** | C2's `isNavCompatible` was only called in `reconcileSimFromCampaign` (not `restoreSimFromSave`), and did not validate `interruptedGoal.targetNodeId`, finite coordinates, `pathIndex` bounds, or walkability (allowing < 40 m shifts into solid walls/Downtown reserve). | Exported `isSnapshotNavCompatible` with finite-coord, `interruptedGoal`, `pathIndex`, and walkability checks; guarded both `reconcileSimFromCampaign` and `restoreSimFromSave`. | Stale pre-C2 coordinates, reserve-wall positions, removed `interruptedGoal` nodes, and bad `pathIndex` values are cleanly rejected and rebuilt deterministically. |
| **SIM-6** | **Live navigation health telemetry** | Dev Inspector (`?dev`) exposed step timing but no route completion/failure/stall/district-occupancy metrics. | Added `getNavHealthStats()` (`SimNavHealthStats`) to `LivingBlockSim`, attached `navHealth` to `SimInspectorSnapshot`, and rendered `Nav Health` in `src/sim/inspector.ts`. | Live route completion, failure, stall recovery, active recovery count, and per-district NPC counts visible in `?dev`. |

---

## 2. Review of C2's Persistence Compatibility Change (`src/sim/persistence.ts`)

C2 introduced `isNavCompatible` (`MAX_NODE_DRIFT = 40` m) so pre-move Rio Gabriel Lab saves rebuild cleanly (`incompatible_nav_map`) instead of restoring NPCs 166 m west inside Downtown's reserve.

- **Verified sound:** `MAX_NODE_DRIFT = 40` m comfortably accommodates any legitimate mid-journey NPC (sidewalk subdivisions are `<= 8` m, crosswalks `<= 12.4` m, approach edges `<= 9` m, so valid mid-journey drift from `currentNodeId` is `< 15` m). Mid-connector saves at `x ≈ 108` restore and complete their journey cleanly.
- **Hardened in G2:**
  1. Extended `isSnapshotNavCompatible` to validate `Number.isFinite(x/z)`, `interruptedGoal?.targetNodeId`, `0 <= pathIndex <= path.length`, and `isPointWalkable(x, z, navMap, NPC_COLLISION_RADIUS - 0.05)` so smaller geometry shifts (`< 40` m) into a building or reserve wall are also rejected.
  2. Applied `isSnapshotNavCompatible` inside `restoreSimFromSave` as well as `reconcileSimFromCampaign`.

---

## 3. Reproducible Stress Tests & Reliability Measurements

Suite: `src/tests/g2NavigationReliability.test.ts` (run via `npx vitest run src/tests/g2NavigationReliability.test.ts`).

| Scenario | Coverage | Completion / Reliability | CPU / Step Cost |
| --- | --- | --- | --- |
| **1. Graph & Geography Integrity** | 752 nodes, 780 edges, 113 walls, 147 fences, 81 destinations | 1 connected component; 81/81 reachable; 0/752 unwalkable nodes; 0/752 district mismatches; 0 unwalkable resolved settle slots | — |
| **2. Cross-District Journeys** | 5 travelers crossing all 3 Downtown connectors (`Lil Bit <-> Cerveza`, `Big Mouth <-> Mercado`, `Blocc Boy <-> Lorena`) + Southside (`south.towers`, `south.church -> rio-home-01`, ~460 m) | **5/5 (100%)** arrived; **0** unwalkable steps; **0** failed routes; 5/5 verified in `peopleHere()` (including `rio.homes` rollup) | 136 ms total for 450 s sim |
| **3. Territorial Awareness** | Blocc Boys (`quanny`) vs Rio Gabriel (`angels`), Angels (`pablo`) vs Downtown connectors & Reservoir, authorized faction activity | 261/261 Rio nodes blocked for Blocc Boys routine; 60/60 Downtown nodes neutral for both Blocc Boys & Angels; authorized route succeeds | — |
| **4. 24-Hour Daily Population** | 25 canonical Reservoir NPCs, 4,800 active 20 Hz ticks + twelve 2-hour World Clock V3 skips (120,000 NPC-steps) | **619** routes planned, **0** failed, **0** stall recoveries, **0** active recovering, **0** unwalkable steps | **avg 0.567 ms**, **p95 1.719 ms** |
| **5. Busy Sidewalks & Crowds** | 16 NPCs converging from opposite ends of Lil Bit Lane onto `door:reservoir.lil-jays` & `spot:res-lil-jays-stoop` (1,200 ticks @ 20 Hz) | **16/16 (100%)** arrived & settled (`locomotion !== "walk"`), **0** deadlocks, **0** unwalkable steps, `peopleHere("reservoir.lil-jays") === 16` | 562 ms total |
| **6. Blocked Routes, Boxed-In & Stalls** | Dynamic node block, all-neighbors boxed-in, 30 s persistent block backoff, wall-pinned physical stall | Boxed-in tick **1.71 ms**; backoff caps retries cleanly; unblock recovers in `<= 3 s`; wall-pinned stall recovered via `blockedTicks` (`stallRecoveries >= 1`) | Boxed-in: **1.71 ms** |
| **7. Extended Off-Screen 1 Hz** | 30 simulated minutes (1,800 ticks @ 1 Hz) cross-district journey + return to 20 Hz active view | **100%** arrival; **0** unwalkable steps; `prevX/prevZ` synced on view return (zero snap) | 146 ms for 1,800 ticks (~0.08 ms/tick) |
| **8. Mid-Journey Save/Load & C2 Guard** | Save mid-Downtown connector (`x ≈ 108`), restore & finish; reject wall-embedded, stale `interruptedGoal`, and bad `pathIndex` snapshots | **100%** mid-journey completion post-restore; **100%** stale/incompatible snapshot rejection | — |

---

## 4. Environment-Related Defect Register for Claude (No `src/strip/**` Edits Made)

All items below are in Claude-owned map/geometry files (`src/strip/cityMap.ts`, `src/strip/navMap.ts`, `src/strip/southsideMap.ts`, `src/strip/eastsideMap.ts`). None blocks basic connectivity today (81/81 destinations are reachable), but each degrades realism or navigation efficiency:

| ID | Severity | Coordinates & Asset / File | Description & Impact | Reproduction |
| --- | --- | --- | --- | --- |
| **ENV-1** | Medium | `door:reservoir.water-tower` at `(-60.20, -35.90)`; `src/strip/cityMap.ts:92`, `src/strip/navMap.ts:212` | Door anchor sits on Big Mouth Blvd road asphalt (`z = -40.6..-31.2`), and its 5.90 m approach edge (`door:reservoir.water-tower -> sw:bigmouth-n:-60.20,-41.80`) crosses the road without a crosswalk. (Big Mouth Blvd terminates at the water tower wall `x1 = -61.21`, so this is a cul-de-sac end, but moving the door anchor north onto the sidewalk or adding a curb apron avoids NPCs standing in the carriageway.) | Inspect `RESERVOIR_NAV_MAP` node `door:reservoir.water-tower` and its incident edge to `sw:bigmouth-n:-60.20,-41.80`. |
| **ENV-2** | Medium | Downtown connectors (`x 22..188`, `z = 2.2, -41.8, 47.1`); `src/strip/navMap.ts:67-79` | The three temporary connectors only author **north-sidewalk** nav lines (no south sidewalk and no crosswalk at `x = 22..28` or `x = 184..188`). NPCs departing south-side Reservoir properties (e.g., `home:res-home-07` at `(21.6, 16.9)`) toward Rio Gabriel must walk west to Kirkwood St (`x = 6.0`) to cross before heading east (~32 m unnecessary backtrack). | `findNavPath(idx, "home:res-home-07", "door:rio.bodega")` routes west to `cw:kirk-lilbit` at `x = 6.0`. |
| **ENV-3** | Low | Southside east-west streets (`x = 6..174`, `z = 148..353`); `src/strip/navMap.ts:55-60, 91-94` | Southside has only one north-south sidewalk spine (`Kirkwood St` at `x = 6.0`) across 168 m blocks, with crosswalks only at `x = 6` and `x = 90`. Eastern Southside inter-street routes (e.g., `door:south.gym` at `(132.0, 306.2)` to `door:south.the-lot` at `(98.0, 257.9)`) detour 266 m for a 59 m straight-line distance (~4.5x ratio). | `findNavPath(idx, "door:south.gym", "door:south.the-lot")`. |
| **ENV-4** | Low | Southside & Rio Gabriel (`src/strip/cityMap.ts:224-307`) | `GATHERING_SPOTS` (16 entries) and `HOUSEHOLDS` (7 entries) currently exist only for Reservoir (`0` in Southside, `0` in Rio Gabriel). When Southside and Rio Gabriel populations are hydrated into live routines, authored gathering spots and household bindings will be needed to avoid fallback convergence on single doors. | Inspect `GATHERING_SPOTS` and `HOUSEHOLDS` in `src/strip/cityMap.ts`. |
| **ENV-5** | Low | `dev-connector-blocc-boy-lorena` north sidewalk (`z = 47.1` vs road `zn = 48.0`); `src/strip/navMap.ts:41, 69` | Inheriting Reservoir's `blocc-n` line (`z = 47.1`) places the connector and Rio Lorena Rd north sidewalk centerline 0.9 m from the road edge (`48.0`) instead of centered at `46.4` (`zn - 1.6`). Walkable and collision-free (`0.42` m clearance met), noted for visual polish when Downtown replaces the connectors. | Inspect `sw:east-lorena-rd-n:*` nodes in `RESERVOIR_NAV_MAP`. |

---

## 5. Remaining Limitations

1. **Active hydrated population is currently Reservoir-scoped (`navMap.hood === "reservoir"`):** `hydratePopulationFromGangWorld` filters canonical characters by `c.home === navMap.hood` (25 Reservoir NPCs). Southside (4 canonical) and Rio Gabriel (7 canonical, 6 active) characters are ready in `queryGangWorld` and the nav graph supports them, but hydrating all three districts simultaneously into one multi-district `LivingBlockSim` is deferred until Southside/Rio households, gathering spots (`ENV-4`), and multi-district hydration are scheduled.
2. **Pairwise sidewalk yielding (`evaluatePairwiseInteractions`) stops the yielding NPC on the centerline rather than steering laterally:** Deadlocks do not occur (deterministic index ordering + 4 s cooldown), and NPCs pass cleanly without capsule overlap traps, but true lateral lane-offset steering awaits future locomotion/physical-controller integration (explicitly out of scope for G2).
3. **Browser / Inspector Demonstration:** Live `Nav Health` metrics (planned/completed/failed routes, stall recoveries, active recoveries, and per-district NPC occupancy) are rendered in the existing Dev Inspector (`strip.html?dev`, `src/sim/inspector.ts`) and exercised headless in `src/tests/g2NavigationReliability.test.ts` and `src/sim/preview/phase1.html`.
