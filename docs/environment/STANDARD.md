# Environmental craftsmanship standard (HH-ENV-01)

The bar every street, lot and building in the city meets before it ships. Lil Bit Lane in the Reservoir is the reference: it passes every rule below, and `tests/strip-environment.spec.ts` keeps it that way. The rules are engine-neutral and apply to any Black House game built on this host.

## 1. One source for what you see and what you hit

- **Generated assets carry their own collision.** A generator that builds visible fences, rails, bins or walls also writes their collision (Lil Bit Lane: `art/strip/scripts/street.py` writes `src/strip/generated/lilBitLane.json`, which `cityMap.ts` spreads into `FENCES` and `WALLS`). No hand-copied coordinates for generated geometry.
- **Generated files are reproducible.** Every generated GLB or JSON has one script that rebuilds it from its authoritative inputs (`art/strip/scripts/build_street.sh`). Never hand-edit an output; change the input and rebuild.
- **District placement sources stay authoritative** (`layout.ts`, `cityGeography.json`, placement manifests). Fix a defect where it starts: the asset if the geometry is wrong, the placement if the asset is sound, the shared generator if the defect repeats.
- **Placement is applied in one function** (`src/strip/placement.ts`), which sets the full rotation. Never set one Euler component on a cloned object.

## 2. Tolerances (checked by the audit)

| Check | Rule | Tolerance |
| --- | --- | --- |
| Road intersection | No building, fence, prop or tree geometry below 2 m over asphalt (foliage canopy excepted) | 0 vertices (grass: minor) |
| Ground contact | Lowest geometry sits on the ground around it | gap ≤ 4 cm (median ground 0.2 m outside the footprint) |
| Ground evenness | Ground around a building is level, or the step is modelled | ≤ 4 cm, else a modelled step |
| Visual vs collision | Collision follows the visible walls | ≤ 0.3 m either way; invisible wall > 0.5 m or overhang > 2.5 m is major |
| Overlap | Buildings on neighbouring lots do not interpenetrate | 0 (upper floors included) |
| Fence continuity | Every visible fence run has collision along it; no collision without a visible fence | ≤ 0.6 m uncovered or invisible |
| Doors and anchors | Every door, home, storefront and gathering anchor is standable: no wall or fence within the player radius, not on asphalt, on the walk or step that leads to it | player radius 0.35 m |
| Architectural alignment | Buildings square to the street grid; walks meet porch steps; gates line up with walks | rotation a multiple of 90° unless authored otherwise |
| Bounds and placement | Every placed object lies inside its lot and district; nothing leaves a lot into a neighbour's | lot bounds |
| Sidewalk continuity | Walks run unbroken to corners, cross streets and dead ends; a dead end gets a finished terminator | no open cuts |
| Same plane | Two surfaces never share a plane at the same depth: separate them by 1 cm or more at the source, or rank the material in `src/strip/surfaceLayers.ts` | `node scripts/env/zfight.mjs out.json` |
| Pictures | Sides are multiples of 4 (desktop graphics chips refuse others) | `scripts/pack-pictures.mjs` repairs them |

## 3. Lots and streets

- Every lot reads as owned: ground cover, a walk from the sidewalk to the porch step, a front fence or hedge with a gate on the walk (open-lot bandos excepted, by design), side and back fences that meet.
- Street furniture sits at the back of the sidewalk, never mid-walk, and has collision.
- Street ends are finished (kerb, rail or wall), never a raw cut.
- Identity, geography and gameplay locations are preserved: stable ids never change in an environment pass; an anchor may move only onto the physical step of the same door.

## 4. Mobile budget (iPhone Safari)

- Whole city loaded: ≤ 300,000 triangles (budget in `docs/environment/baseline.json`).
- A polish pass must not raise draw calls by more than a handful on the three benchmark cameras; report before and after.
- Textures: KTX2, shared tileables in `public/assets/tex`; no new embedded duplicates.

## 5. Evidence and tools

| Tool | What it does | Run |
| --- | --- | --- |
| `window.__strip.envAudit()` | In-browser audit of everything placed: road, ground, collision, overlap, fences, anchors, render totals | `strip.html?select&sandbox`, then in the console |
| `scripts/env/audit.mjs` | Runs the audit headless, adds perf on three cameras and download bytes, writes JSON | `node scripts/env/audit.mjs audit.json --base http://127.0.0.1:4173/` |
| `scripts/env/capture-views.mjs` | Fixed-camera shots (elevated, pedestrian and gameplay follow) from `docs/environment/views.json` | `node scripts/env/capture-views.mjs docs/environment/views.json out/ --base … [--only lbl-01-overview,…]` |
| `src/tests/environment.test.ts` | Unit checks: clone rotation, square placement, generated collision present, unique ids, standable anchors | `npx vitest run src/tests/environment.test.ts` |
| `tests/strip-environment.spec.ts` | Browser ratchet: the benchmark street has zero findings, every other count ≤ baseline, triangles under budget | `npm run test:e2e -- tests/strip-environment.spec.ts` |

**Before/after evidence** is always from identical cameras: add a view to `views.json`, capture on main and on the branch, and compare side by side. Bounding-box checks alone are not evidence.

**The baseline only ratchets down.** A PR that fixes defects lowers the matching counts in `baseline.json`; no PR raises one. A new street or building joins the benchmark rule (zero findings) before it ships.

## 6. Process for the next street

1. Capture its views and run the audit; add its defects to `DEFECT_REGISTER.md`.
2. Fix at the source (asset, placement or generator, §1). Rebuild generated files with their script.
3. Re-run audit, tests and captures; lower the baseline; attach before/after pairs and perf to the PR.
4. Send the iPhone link. The owner approves the look before the next street starts.
