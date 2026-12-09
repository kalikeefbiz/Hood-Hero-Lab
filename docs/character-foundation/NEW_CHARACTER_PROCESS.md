# Making more characters on the foundation body

The process that built `body-male-v1`. Everything is a script, and nothing needs the Blender UI or a paid tool. Read `BODY_MALE_V1.md` first for the skeleton and export rules.

**Scope today (owner decision 2026-12-07, `AGENTS.md` 00J):** base bodies for the NPC cast, from the library in `NPC_BODY_LIBRARY.md`. The steps are written so that a new body is only a change of macros, not a new pipeline. Likeness and clothing: since 2026-12-09 (owner lifted the hold) they follow `CHARACTER_LIKENESS_PROCESS.md`, on a finished library body; this document stays the process for bodies.

## Set-up (once per machine)

1. Blender 5.3 as a Python module (`pip install bpy==5.3.*` in a venv), or a full Blender 5.3 running `blender -b --python`.
2. MPFB from GitHub, pinned to the commit in `BODY_MALE_V1.md` §1:
   `git clone https://github.com/makehumancommunity/mpfb2 && git -C mpfb2 checkout <commit>`
3. Point `MPFB_SRC` at `mpfb2/src/mpfb` (default `/home/user/makehumancommunity/mpfb2/src/mpfb`). `pipeline/mpfb_boot.py` links it in as a user extension and enables MPFB and Rigify. Do not call `read_factory_settings` after that: it switches the add-ons off.

`BL` below is the Blender Python (`.../bin/python`).

## Steps

Run from `art/source/hood-hero/<id>/pipeline/` (copy `body-male-v1/pipeline` for a new body).

| Step | Command | Output | Check before going on |
| --- | --- | --- | --- |
| 1. Body and Rigify rig | `$BL step1_body.py step1.blend` | MPFB human plus the generated `BodyRig` (Rigify `human_toes`) | `STEP1` JSON: height, lowest Z ≈ 0, vertex count |
| 2. Game skeleton | `$BL step2_gamerig.py step1.blend step2.blend` | `GameRig` (clean deform skeleton, constrained to the Rigify DEF bones) and `BodyGame` (shape keys and mask applied, weights merged to game bones, 4 influences, B-bones off) | `STEP2` JSON: 82 bones, 0 unweighted vertices, bone table |
| 3. Validation clips | `$BL step3_anims.py step2.blend step3.blend` | the hand-keyed actions on the Rigify controls. This is the **editable rig file** (`source/<id>_rig.blend`) | render the contact sheets (step 5) |
| 3m. Motion capture | `$BL step3m_mocap.py step3.blend Neutral_FW.bvh Neutral_FR.bvh step3m.blend` (100STYLE BVHs from Zenodo record 8127870, CC BY 4.0) | Walk replaced and Jog added, retargeted from the capture; step 4 then reads `step3m.blend` | `STEP3M` JSON: chosen frames, speed; then look at the Walk/Jog captures |
| 3v. Video-reference walk | `$BL step3v_video_walk.py step3m.blend art/reference/motion/<set>/cycle.json step3v.blend --name Walk --speed 1.5 --style urban --keep-old WalkStroll` | the 100STYLE Walk renamed `WalkStroll`; the urban Walk built from the owner's reference (`BODY_MALE_V1.md` §15); step 3g follows | `STEP3V` JSON: period, planted-foot speed (within 3% of the target, or it retimes once), `leg_x_cm`; then look at the captures |
| 3g. Generated idle and fidgets | `$BL step3g_meshy_motion.py -- step3v.blend step3g.blend Idle=idle.fbx:loop IdleLookAround=look.fbx IdleRubHead=rub.fbx IdlePhone=phone.fbx IdlePockets=pockets.fbx` (FBX from `meshy text-to-motion create --mode prime`; `:loop` makes a clip loop) | the Meshy clips on this body, feet locked and on the floor (`BODY_MALE_V1.md` §16); step 4 then reads `step3g.blend` | `STEP3G` JSON per clip: `lowest_mm` at or above 0, `max_short_mm` near 0 (the legs reach), `planted` share; then look at the captures |
| 4. Bake and export | `$BL step4_bake_export.py step3g.blend game.blend <id>.glb` | baked clips on `GameRig`; authoring objects deleted; `source/<id>_game.blend` plus the GLB | `STEP4` JSON: clips, 82 bones, scale dropped from non-leaf bones ≤ about 5% |
| 4b. Compress | `node compress.mjs <id>.glb <id>.min.glb` (run from a scratch folder holding `@gltf-transform/{core,extensions,functions}` and `meshoptimizer`, as in `docs/CHARACTER_PIPELINE.md`) | meshopt GLB, about 40% of the raw size | `COMPRESS` line |
| 5. Captures | `BL=$BL ./captures.sh game.blend ../previews` | 8 contact sheets of the **game** mesh and skeleton (Cycles, CPU) | look at every sheet (list below) |
| 6. Three.js test | copy the GLB to `public/assets/models/characters/<id>/`; open `body.html?m=<url>`; run `npx playwright test tests/body-preview.spec.ts` | | joints, clips bound, height, feet, no console errors |

**Changing or adding one hand-keyed clip** doesn't need the whole chain, or the motion-capture download: `$BL step3_anims.py --only AimOneHand source/<id>_rig.blend step3.blend` rebuilds just the named clips (comma-separated) on the committed rig file and keeps every other action. Then run step 4 on `step3.blend`, compress, and check that the clips you didn't touch are unchanged.

Single views: `$BL render_views.py -- in.blend outprefix --action Walk --frames 1,9 --views side,3q [--focus x,y,z,dist]` makes tiles; `python3 sheet.py out.png <cols> tiles...` puts them on a sheet.

## Making a different body

- Change `MACROS` in `step1_body.py` (MPFB's 0–1 sliders: gender, age, muscle, weight, height, proportions, ethnic mix). Height 0.545 gives 1.852 m for this male (0.45 gave 1.785 m; the slider is not linear). Proportions 1.0 is MPFB's idealised V-taper and reads broad next to the cast; use 0.5. Check every new body with `node scripts/measure-body.mjs` against the cast at their city heights (`BODY_MALE_V1.md` §9). Re-check the height in the `STEP1` line.
- Keep the rig template (`rigify.human_toes`) and `step2_gamerig.py`'s name table unchanged. Then **every body shares the same 82-bone skeleton**, and clips, clothing rigs and engine code carry over. That skeleton is the canonical standard for every human character (`HUMANOID_SKELETON_STANDARD.md`). Every new body must pass `node --experimental-strip-types scripts/check-skeleton.ts <glb>`.
- If the proportions change a lot, re-check the gait foot spacing (`FEET_IN`) and the arm hang in step 3's contact sheets. Clip values are angles and body-frame directions, so they mostly transfer.

## Review checklist (do not skip)

Look at the captures, not just the script output. A clean export is not a pass.

- Rest: proportions, feet flat on the floor, symmetry front and back.
- Squat and jump: knees track over the toes, feet planted, no hip collapse.
- Walk, run, sprint: heel contact, no foot sliding (floor dots on `body.html`), arm swing opposite to the legs.
- Turns: feet step, they don't skate.
- Head and neck: no crease under the jaw up to about 50° of turn.
- Arms: shoulder overhead, elbow at 120°, upper-arm twist with no candy-wrapper.
- Hips and knees: high knee, heel to seat, extension.
- Weapon low and aim: the right hand holds, the hands meet in the aim.

Write what you found, fixed and left in the character's doc, with the captures. Ask the owner for visual approval before any likeness, clothing or texture work.

## Next milestones (not started)

1. Likeness: transfer the approved protagonist appearance onto this body (head shape, skin), without touching the skeleton.
2. Clothing fitted to this body's surface and weights (`AGENTS.md` §00C rules).
3. Production locomotion from motion capture. Walk and Jog are done (100STYLE, `BODY_MALE_V1.md` §11); a run at game speed still needs a source.
4. Female base body on the same skeleton naming.
