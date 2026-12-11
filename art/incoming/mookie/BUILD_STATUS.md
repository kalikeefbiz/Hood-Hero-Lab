# Mookie likeness build

Built by Claude on 2026-12-11 with `build_character.py`, after the owner approved Meshy heads for Mookie and Lil Deuce (about 60 credits, then up to 35 more for Mookie).

## Head: Meshy, third attempt

- **Task 01a26394-96d4… (30 credits):** a bust in his hoodie from the reference crops. The hood left no skin at the back of the neck (a hole at the nape) and the 5 M-triangle coils shattered into shards at the game budget. Not used.
- **Remesh 01a263ca-78ca… (5 credits):** the same scan at 30k triangles. The coils still shattered. Not used.
- **Task 01a263eb-0cb1-735a-b396-3287ffdea8e5 (30 credits, used):** the head-front crop with the sheet's lettering painted out, both crops 4x upscaled, and a texture prompt for a bare neck. Rounder coils and skin at the back of the neck above the hood.
- Total Meshy spend for Mookie: 65 credits.
- **Scan prep:** `meshy/head.glb` is the scan cut to 150k faces with 2k textures (`art/pipeline/character/scan_prep/reduce_scan.py`), because Meshy's file is 233 MB.
- **Alignment:** this scan's smooth skull fitted the face at the wrong size (0.148, a crushed face). `head.align_scale: 0.235` now narrows the scale search to +-15% around the size of his first scan; residual 2.42 mm.
- **Neck:** `head.capped: false`. A Meshy bust has no neck cap, and the cap search took the hood's inside and opened the nape.

## Build

- **Body:** `body-male-adult-average-v1` (1.82 m), Walk v2 (planted) and the library Run.
- **Outfit:** black pullover hoodie with the blue "Blocc Boys" script, black cargos, chain, blue low-tops.
- **Result:** every step `ok`, check PASS on `npc`, skeleton PASS. Walk 1.52 m/s, Run 4.07 m/s. In the city review loop the stance foot's median slip stays under 0.15 m/s (`tests/strip-characters.spec.ts`).

## Still open

- No white tee under the hoodie (two tops don't layer yet), no neck tattoo, and the shoes are all blue (a tint colours the whole shoe).
- A small dark patch at the left temple from the hair/skin split.
