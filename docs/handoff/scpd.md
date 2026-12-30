# Stixx City PD • Central Precinct and patrol SUVs

## Assignment for the police-system chat

Integrate these designs into the existing Hood Hero Lab police system. Start from your latest police branch. Import only this handoff and art/reference/scpd/ from codex/scpd-reference if absent. Keep current work, save compatibility, dispatch, case outcomes, timers and movement authority intact. This package supplies concept art only. Source observations below use main at d5ca45a. Recheck your branch before editing.

## Official Stixx City Police badge

![Badge master](../../art/reference/scpd/badge.png)

Use this transparent master for the precinct, vehicle decals and uniform insignia. Retain the stepped gold crown, olive enamel, three towers, interlocking double X and river lines. Use the master for fine lettering even where small scene details differ.

## Central Precinct on Lil Bit Lane

![Daylight facade](../../art/reference/scpd/central-day.png)

Use warm gray stone piers, dark glazing, a deep olive band and canopy, gold serif lettering, the official badge and two lit doorway bays. Set clean lettering **STIXX CITY POLICE** over **CENTRAL PRECINCT**. Rebuild lettering from text. Use the street geometry for scale and placement even where the illustration differs.

1. Trace the loaded downtown chunk and search all references to precinct.glb and downtown.precinct. The street builder already places the station. Avoid a second building or collision shell. Check where the standalone GLB is used before replacing it.
2. In art/streets/downtown.py, precinct(m) uses block downtown-3-2, center (129,31) in X/Z metres, rotation π, shell 26 × 20 m and wall height 12.7 m. Keep the canopy pillars, clear bollard gaps and walkable entrances. Preserve three window bands without inferring new accessible floors.
3. Rebuild affected generated outputs through the street pipeline if geometry changes. Check art/streets/doors.py and src/strip/generated/northDoors.json. Both downtown.precinct entries must resolve. Door centers are (130.45,20.22) and (127.55,20.22), with approach Z 19.72. Preserve ordering because src/sim/precinctRoute.ts selects the first match. Keep the boulevard drop-off separate from the pedestrian doors.

## Patrol fleet

![Patrol SUV turnaround](../../art/reference/scpd/suv-214.png)

Use the profile for proportions and door graphics. Follow unit 214 over incidental cars in the precinct scenes. Satin olive green across the full body and bare roof, twin rising gold pinstripes, badge on each front door, reflective gold serif POLICE above STIXX CITY, gold unit numbers, black steel wheels, push bar and unbranded grille. No exterior roof light or mount in any state or LOD. Use readable decals on both sides. Share one SUV mesh with replaceable quarter-panel numbers. 214 and 218 are proposed visual examples only. Use existing unit IDs where available.

1. Inspect all consumers of public/assets/models/police-cruiser.glb. Supply a production GLB at the existing path or update the shared asset mapping consistently. Keep heavy reference PNGs outside runtime bundles.
2. src/strip/precinctRide.ts normalizes full X extent to 4.75 m, centers X/Z, grounds minimum Y, adds 0.025 m above streetHeight and rotates by heading + π/2. Author Y up with nose toward local −X. Check heading zero travels toward +Z. Include bumpers in bounds. Keep helpers out of measured geometry.
3. Preserve transportPose, policeTime, trip visibility, camera smoothing, streaming focus, loading fallback, retry and abort cleanup. Inspect src/sim/police.ts, src/systems/PoliceContact.ts and PoliceState.ts before wiring any effects. Share the model across existing patrol and ride renderers where appropriate. Never spawn another active ride to illustrate the lineup.

![Night lighting and two unit examples](../../art/reference/scpd/fleet-night.png)

Keep entrance lights warm. Use the night scene for placement. Mount paired red and blue LED modules inside the cabin behind the upper windshield and inside the rear hatch glass. Check visibility through tinted glass from both ends. Drive both sets from existing response state where available, defaulting to off. Isolate emissive changes per unit. The image shows lighting contrast only. Keep parked units clear of the ride endpoint and crossings.

## Verification and return

- Run npm run build and npm test -- src/tests/police.test.ts src/tests/policeContact.test.ts src/tests/policeMissions.test.ts src/tests/policeReferrals.test.ts src/tests/northDoors.test.ts
- Run npm run test:e2e -- tests/strip-police-contact.spec.ts with the project's browser setup.
- Exercise an existing transport from pickup through a turn, mid-trip reload, arrival and return to normal control. Check slow model loading, camera clearance, grounded tires, readable markings and absence of duplicate rides. Compare parked and responding lights together.
- Inspect the station on foot by day and night, both door approaches, collisions and a stream-out/return. Check a phone-sized viewport. Return screenshots, changed paths, asset sizes, test results and unresolved issues in the integration PR.
