# SCPD patrol SUV 214

[Game model and exploded views](../../docs/handoff/scpd-214.jpg) · [Original turnaround](../reference/scpd/suv-214.png) · [Construction sheet](master.png)

## Rebuild

Use Python 3 with NumPy and Pillow, the street pipeline’s `gltfpack` 0.22 on PATH, and Liberation Serif bold and bold italic from Debian's `fonts-liberation` package. From the repository root run

```sh
python3 art/scpd/cruiser.py
```

This writes `public/assets/models/police-cruiser-214.glb` and the cropped station crest `public/assets/models/scpd.png`. The game file is then lightened from the owner's full quality cruiser, which is kept in BHLab at `public/vehicle/police-cruiser.glb` (the same bytes `cruiser.py` writes):

```sh
node art/scpd/lighten.mjs ../BHLab/public/vehicle/police-cruiser.glb public/assets/models/police-cruiser-214.glb
```

It drops what can't be seen from outside, simplifies the rest to within 2.5 mm and puts the plain finishes on one palette: 61,794 to 36,071 triangles and 31 to 14 draw calls. Compare it with the original close up before changing its limits; `src/tests/policeCruiser.test.ts` holds the result's fingerprint.

To also export a workshop GLB with individually selectable panels and mechanical assemblies, pass an output path as the last argument.

```sh
python3 art/scpd/cruiser.py ../SCPD-214-workshop.glb
```

The construction sheet and four material samples in `surfaces.png` are generated design references. They stay outside the game bundle. The official transparent crest in `art/reference/scpd/badge.png` supplies the door decal and station insignia. The build crops it once, places the cropped art in the decal atlas and embeds that atlas and a JPEG of the surface samples into the GLB. The four quadrants supply olive paint, molded plastic, tread and upholstery.

## Assembly

* `cruiser.py` defines the panel, glass, interior, tire, suspension, light and graphic surfaces. The side elevation has 115 drawing units per metre with the ground at Y 278. Door graphics follow the actual panel cuts.
* `coachwork.py` sweeps and lofts surfaces, generates normals and local UVs, welds equivalent vertices, and writes indexed glTF. The first scene faces local −X, with +Y up. The phone mesh groups matching finishes, with front and rear wheels grouped around separate axle pivots. Root extras list the workshop modules.
* The second glTF scene holds the removable light bar, in socket coordinates. It fits the empty `SCPD_RoofSocket` on the first scene. Opening the default scene leaves a smooth roof. The owner's roof-kit update supersedes the earlier restriction in the reference handoff.
* `src/strip/cruiser.ts` grounds the default scene at 4.75 m long, rolls both axles from distance traveled, clones signal materials per unit and assigns the driver's unit number. `src/strip/precinctRide.ts` loads the model once, follows the engine trip and handles the motor pool equipment button. Emergency lenses are normally dark. Fitting the bar runs a brief lamp check on the parked unit.
* Use `strip.html?sandbox&precinct` to stand on Lil Bit Lane. Approach the SUV west of the canopy to change the kit. The selection applies to the current city session. Use `strip.html?sandbox&scenario=robbery-stop` to check transport.

The board asset is frozen. Keep the owner-supplied city file byte-identical unless the owner approves a new export.

Run `npm test -- src/tests/policeCruiser.test.ts src/tests/scpd.test.ts src/tests/precinctRide.test.ts` to check module placement, size, lighting isolation, the ride camera and interrupted loads. See [Central Precinct](../../docs/INTERIORS.md#central-precinct) for the walk-in and custody checks.
