# Lil Deuce likeness build

Built by Claude on 2026-12-11 with `build_character.py`, after the owner approved Meshy heads for Mookie and Lil Deuce.

## Head: Meshy task 01a26394-a064-760f-af8b-1d3dac874ba5 (30 credits)

- **The cap is the scan's own.** Meshy modelled his royal-blue fitted cap on the head, worn with the brim to the back. Keeping it saved a material, which brought his chain back.
- **League logo removed (reference README: do not copy it).** The scan's cap carried a real league logo. It was painted out of the base colour, and the logo's faces were remapped onto plain cap blue (`art/pipeline/character/scan_prep/uv_logo.py`), because its raised frame kept showing as a white outline. A faint plain patch remains where it was. Our "BB" mark is not on the cap yet.
- **Scan prep:** `meshy/head.glb` is the scan cut to 150k faces with 2k textures (`scan_prep/reduce_scan.py`); Meshy's file is 113 MB.
- `head.capped: false` (a Meshy bust has no neck cap). Alignment residual about 2.4 mm.

## Build

- **Body:** `body-male-young-lean-v1` (1.84 m), Walk v2 (planted) and the library Run.
- **Outfit:** grey zip hoodie (`hoodie-zip-v1`, brought in from Codex's #162: its shoulder spikes are on the heavy and older bodies, not this one), white tee, blue baggy jeans, chain, blue low-tops.
- **Result:** every step `ok`, 8 materials, check PASS on `npc`, skeleton PASS. Walk 1.52 m/s, Run 4.17 m/s. Review-loop slip under 0.15 m/s.

## Still open

- **No pocket bandana:** it would be a 9th material (limit 8).
- The cap's brim faces back, where the reference wears it forward. The jeans are plain blue, not distressed.
- Shoes are all blue, as on Quanny and Mookie.
