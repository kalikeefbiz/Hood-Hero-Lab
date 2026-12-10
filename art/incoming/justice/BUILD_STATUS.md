# Justice likeness build

Justice uses `body-male-older-average-v1`. The owner released Vesper's reference for production on 2026-12-09. Canon remains provisional.

## Head gate

Meshy task `01a25931-6747-72d5-aaf2-9491111751c8` ran with the two Justice head panels on the latest textured multi-image route and used 30 credits. The face, hair and facial hair are recognizable from the card. The scan includes the leather collar, shoulders and necklace. The collar rises around the back of the neck, so the raw scan fails the bare-neck gate.

The rejected [face sheet](previews/rejected-01a25931/head_raw_face.png) and [body sheet](previews/rejected-01a25931/head_raw_body.png) record the defect at the generation step. The owner approved a replacement task. Meshy task `01a259c2-77c0-736d-bbd2-48a080f20eec` used 30 additional credits and passed the bare-neck inspection. The [replacement face sheet](previews/raw/head_raw_face.png) and [replacement neck sheet](previews/raw/head_raw_body.png) show the result. Justice used 60 Meshy credits across both scans.

## Build (Claude, 2026-12-10)

The owner moved Justice to Claude on 2026-12-10. Claude built him from this paid head (no new scan) with `build_character.py`, in #184, which supersedes #173 and the bomber's #165.

- **Result:** `PASS`. Head alignment 2.38 mm (limit 4); fit 0/0 for every garment; every deformation clip within limits; 29,997 triangles (budget 30,000); 8 materials; model 2,499 KB (`npc` limit 2,539); skeleton check passes. Full report: [build_report.json](previews/build_report.json).
- **Outfit:** high-tops, cargo pants, black crew tee (`#151516`), the leather bomber (rebuilt by Claude on the MC puffer's construction) with the BS chest and back marks and the sleeve cross, the curb chain, forearm blackwork.
- **Head:** Codex's pitch search for the alignment is kept (`ch1_head_align.py`). The graft fix in Codex's branch was not taken: main already carries Gemini's hairline fix (#166).
- **Neck:** this scan was made chin-up, so once lined up Meshy's neck cap rose across the back of the neck to the hairline. The graft read it as a nape: a hole with a dark, shard-edged patch. `ch1_head_graft.py` now removes the cap and extends the neck down onto the body in plain face skin, for every character.
- **Sheets:** [contact](previews/justice_contact.png), [head](previews/justice_head.png), [motion](previews/justice_motion.png), [three.js body](previews/threejs/justice_body.png) and [face](previews/threejs/justice_face.png).

## Walk and idle (owner playtest, 2026-12-10)

- **Walk:** the first build played the library body's own early walk, a slow stroll with the head hung (the owner's "sad boy walk"). Justice now plays the approved animation library the MC plays (`body.clips_from`, default `library`): Walk 1.13 s, measured 1.99 m/s at his height; Run 0.67 s; an 8 s Idle.
- **Idle hands:** the library Idle left his hands inside the cargo pants. The upper arms now swing out 9 degrees (`idle_arms_deg`, default 9).
- **Size:** the longer Idle cost 80 KB. Clip keys within 0.0005 of a straight line are now dropped in compression (was 0.0001): 2,499 KB, inside the `npc` limit.

## In the city (Claude, 2026-12-10 night)

Rebuilt with `build_character.py`, no new scan. Every step `ok` (the Blender preview step needs `libegl1` in a fresh container).

- **Walk:** the library Walk the first rebuild used never plants a foot. Measured in the city runtime (the real `Avatar`, driven at the simulation's speeds), the lower foot moved over the ground at about 92% of his walking speed: the foot rests still on the floor, then flicks back 6 to 8 m/s in the air. The MC's walk measures the same. Justice now walks on Walk v2 (`body.walk: "v2"`), which plants: 1.6 to 1.8% slip from 1.24 to 1.49 m/s (the simulation's NPC walk range), and 1.7 to 5.9% from 2.55 to 3.07 m/s (its run range) on the library Run. Measured speeds: Walk 1.47 m/s, Run 3.9 m/s (the old 1.99 came from a broken ankle measure, now fixed in `ch3_export.py`).
- **Chain:** the chain now sits under the jacket (layer 2.5), and the part the collar hides is cut (`hide_under`). The deform check, which now sees the chain under the jacket, found it poking up to 39 mm through the collar in every clip; after the cut, 0.
- **Colour:** the bomber and cargo pants are tinted near-black (`#1d1a1b`, `#1b1a1b`), as on the card; they read brown before.
- **Neck:** neck ink added (`neck_wings` on the head's neck skin).
- **Budget:** 29,991 triangles, `check` PASS on `npc`, skeleton PASS.
- **City:** registered in `src/strip/characterAssets.ts` (1.78 m, Walk 1.47, Run 3.9, phase-synced walk/run). He isn't in the Reservoir's simulated roster, so the owner reviews him with `strip.html?sandbox&review=justice`: he stands, walks two laps, runs two, walks one, round a 6 x 4 m loop beside the player, at the simulation's NPC speeds.
- **Memory, with the MC on screen (mobile Chromium, sandbox):** Justice adds 8 MB of GPU textures (15 KTX2), 29k triangles and 9 draw calls. The MC is 24 MB and 82k triangles; the whole page's textures went from 310 to 318 MB by the same count.

## Still open

- The neck's added strip is plain skin, with faceted shading at the back (mostly under the collar). The throat carries less ink than the reference.
- Garments look shell-fitted (shared defect).
- The curls read faceted, as in the paid scan itself.
- No watch: the wardrobe has none yet.
- Not in the simulated roster: he only appears through the review link until gameplay places him (Gemini/Codex).
