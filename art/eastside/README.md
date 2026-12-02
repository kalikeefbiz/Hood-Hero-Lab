# Eastside (Rio Gabriel) Art & Pipeline

Built street by street in headless Blender 5.3 (`bpy`) to the [Visual Bible](../../docs/neighborhoods/VISUAL_BIBLE.md) standard, reusing `art/strip/scripts/lib3d.py` and the Reservoir's shared texture set in `public/assets/tex/` (strictly read-only).

## Scripts & Spec Extensions

- `scripts/prep_textures.py`: prepares `<id>_atlas.png`, `<id>_emissive.png`, `<id>_side.png` from measured front elevations. Extends the Reservoir texture prep with:
  - `side_skip_y: [y0, y1]` to interpolate clean wall color across overhanging awnings/canopies when sampling the side-wall vertical band.
  - `emissive_rects: [[x0, x1, y0, y1, strength], ...]` for backlit sign boxes and porch lanterns (never glowing doors).
  - `banner_crop: [x0, x1, y0, y1]` to split a hanging cloth balcony banner onto its own `<id>_banner.png` and cleanly patch stucco behind it in the facade atlas.
- `scripts/storefront.py`: extends Reservoir `storefront.py` with:
  - `steps: [[x0_px, x1_px, y_top_px], ...]` stepped mission/commercial parapets with concrete or 3D terracotta barrel-tile coping (`cap_mat: "terracotta"`).
  - `bars: [cols, rows]` real 3D dark-metal security window bars in front of recessed glass openings.
  - `tarp` sloped canvas awnings with canvas side returns and shaded wall behind `y=0` (prevents double valance lettering from street level).
  - `tile_eave` Spanish barrel-tile front roof overhang with exposed timber rafter tails, `balcony` wrought-iron railings + hanging cloth banners, and `lanterns`.
- `scripts/angels_mural.py`: perspective-rectified Gabriel's Angels wing-and-crown mural building + fenced lot with yellow/white cinderblock knee wall and open gate (`rio.angels-mural`).
- `scripts/mission.py`: San Gabriel Mission landmark (`rio.mission`) from the authoritative standalone render (stone rubble base, nave, 4 buttresses per side, barrel-tile gable roof, 3-bell espadaña with 3D bronze bells & iron cross, stone portal & steps).
- `scripts/courtyard_apts.py`: Courtyard Apartments (`rio.courtyard`) from the authoritative standalone render (U-shaped 2-story stucco complex, arched front entry gateway, terracotta hip roofs, inner courtyard & wrought-iron upper walkways).
- `scripts/warehouse_4dock.py`: 4-dock industrial brick & corrugated steel warehouse from the authoritative standalone render.
- `scripts/brick_commercial.py`: brick & limestone commercial hall (`Rio Gabriel Supply`) from the authoritative standalone render.
- `scripts/rio_homes.py`: 3 Eastside residential stucco houses (`rio-home-blue-stucco` / `home.rio.1`, `rio-home-corner-bungalow` / `home.rio.2`, `rio-home-courtyard-end` / `home.rio.3`) with front yards, porches, and terracotta roofs.
- `scripts/avenue.py`: Eastside street builder matching Reservoir road/sidewalk/curb dimensions (`9.4 m` road at `-0.15`, `3.2 m` sidewalks at `0`) plus Eastside-only Mexican fan palm trees, red/yellow curb paint accents, and Rio Gabriel pole wraps/banners.
- `scripts/share_textures_readonly.mjs`: strips shared tileable textures already present in `public/assets/tex/` into material `extras.shared` without writing or modifying `public/assets/tex/`.
- `scripts/preview.py` & `scripts/side_by_side.py`: denoised Cycles 3/4 + street-level renders and side-by-side reference comparison plates.
- `scripts/verify_layout.py` & `scripts/collect_metrics.py`: validates `public/assets/eastside/placement.json` (overlaps, door placement, canonical IDs), renders `eastside-layout-map.png`, and collects exact triangle counts and packed GLB sizes.
- `scripts/build_streets_3_4_5.sh`: batch pipeline runner for Streets 3, 4, and 5.

## Pipeline Commands

1. Extract shared Reservoir textures to `/tmp/lj/tex/` (read-only from `public/assets/tex/*.ktx2` + `chainlink`/`grass_card` from `public/assets/reservoir/blocc-boy-blvd.glb`).
2. `prep_textures.py` → `storefront.py` (or landmark script) → `art/strip/scripts/bake_export.py` (`1024`, `48` samples) → `art/reservoir/scripts/pack_building.mjs` (UASTC atlas/normals, ETC1S rest, meshopt) → `share_textures_readonly.mjs` → `preview.py` & `side_by_side.py`.
3. Every asset goes through the Review & Fix Loop before placement in `public/assets/eastside/placement.json`.
