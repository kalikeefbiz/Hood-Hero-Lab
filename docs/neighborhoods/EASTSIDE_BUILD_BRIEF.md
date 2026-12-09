# Eastside Build Brief

> **Status 2026-12-08: delivered and closed.** The Eastside is placed in the city. On 2026-12-08 Rio Gabriel moved east of Downtown's reserved footprint without changing its internal geometry (`docs/CITY_GEOGRAPHY.md`). Gemini maintains no separate city build (AGENTS.md 000). Kept for history.

*2026-12-01.*

## Your assignment

Build the Eastside of Stixx City, street by street, so the Eastside can be placed in the city next to the finished Reservoir. Read `docs/neighborhoods/VISUAL_BIBLE.md` first. It is the standard for the look, the pipeline, the reference art spec, the review loop and the budgets, and everything below assumes you have read it.

Done means the Eastside's streets, buildings, houses and landmarks are finished and delivered at the same quality and style as the Reservoir, with the Eastside's own identity. A neighborhood with missing or placeholder pieces is not done.

What the Eastside contains (streets, businesses, landmarks, named places) comes from the owner and the approved master images. Do not invent it.

**How to weigh references (owner, 2026-12-01).** High-quality standalone renders of single buildings are the authoritative references. Master sheets, reconciliation sheets and district plans are guides: use them for layout, names, counts and mood, and where they conflict with a standalone render, the render wins. Treat sheet dimensions and plan scale bars as concept, and set the real metric grid yourself. Make tasteful calls on details the references leave open instead of waiting for answers.

**Eastside-specific:** palm trees are allowed on the Eastside (they are not allowed anywhere else in the city). Street names come from the game's existing data or the owner; the Eastside is Rio Gabriel in the game, and its existing `rio.*` place ids in `src/board/locations.ts` (bodega, liquor, auto, taqueria, angels-mural, courtyard, mission) must be kept, and building names may follow them or the owner's art.

## Before you start

The pipeline needs a real Blender (headless, through `bpy`), a way to run the packing scripts, and write access to the files you will add. Check what you actually have, and tell the owner the result before building:

- Can you run Blender or `bpy` and the packing scripts? (`pip install bpy` installs Blender 5.3 as a Python module on Python 3.11 to 3.13.) If not, say so. Do not substitute a different method and report it as the same result.
- Which repository, branch and folders may you write to? You have limited access to the art folders for this task only: use what is already there as input, change nothing that already exists, and add only your own Eastside files, by default under `art/eastside/` (sources, specs, scripts, reference art) and `public/assets/eastside/` (packed assets). This is not a change to who owns what.
- Can you produce a preview link the owner can open on an iPhone?

If any answer is no, stop and report what you need. Do not work around it silently.

## Steps

1. **Master images.** Generate the Eastside neighborhood master (street-level establishing image plus color and material board) to the reference art spec. The owner approves it before anything is modeled.
2. **Plan.** Propose the street order and building list for the Eastside from the approved art. Build one street at a time, finishing each before the next.
3. **Reference pairs.** For each building, produce the front and angled views to the reference art spec, in batches of 10.
4. **Build.** Follow the pipeline from measurement through packing, in the same order, reusing the shared textures and street conventions. Do not change the shared texture set.
5. **Review each asset** with the review and fix loop before moving on. Keep the side-by-side renders.
6. **Placement manifest.** For each street, write a placement manifest (coordinates, doors, house entries, walls, fences, in the format the Reservoir's street data uses) next to your assets. You do not edit the city map files; the map owner places your street from your manifest.

## Preview link

Push your work to the branch `gemini/eastside` (create it from fresh `main`). Every push rebuilds your preview at **https://kalikeefbiz.github.io/Hood-Hero-Lab/eastside/** within a few minutes. It renders your neighborhood with the city's own renderer, lighting and shared textures, on throwaway test state. Do not push to `main` and do not change the workflows.

The preview reads `public/assets/eastside/placement.json`. Asset files must live under `public/assets/eastside/`. Coordinates are Eastside-local metres (x east, z south, Y up, rotY in radians, fronts facing +Z), the same conventions as `src/strip/layout.ts`:

```json
{
  "name": "Eastside",
  "start": { "eye": [-4, 14, 70], "target": [-10, 2, 48] },
  "bounds": { "x0": -60, "x1": 30, "z0": 20, "z1": 80 },
  "streets": [
    { "name": "Street name", "z": 52.7, "assets": [
      { "file": "assets/eastside/street-name.glb", "x": 0, "z": 0 },
      { "file": "assets/eastside/some-building.glb", "x": -14.6, "z": 44.8, "rotY": 0 }
    ] }
  ]
}
```

`start` is the opening camera, `bounds` limits camera panning, and `z` per street sets load order. This file is also your placement manifest: add doors, house entries, walls and fences to each street as extra fields in the same metres.

## Handback

For each finished street, hand back:

- The packed assets and the placement manifest at the paths above, with a preview link the owner can open on an iPhone.
- The side-by-side reference and render for every building.
- Triangle count and download size per asset.
- Every deviation from the reference and every simplification, stated plainly. If something is not finished, say it is not finished.
- Any request for something you do not own or cannot decide.

Your work is reviewed against the Visual Bible and the Reservoir before it counts as done. Expect specific changes, and make them.
