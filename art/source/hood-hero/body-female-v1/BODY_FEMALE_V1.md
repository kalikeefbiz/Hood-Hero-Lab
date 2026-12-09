# Hood Hero Character Foundation v1: Neutral Female Base Body (`body-female-v1`)

**Status:** **approved by the owner on 2026-12-07.** The frozen copy is in `approved/`, and characters start from a duplicate (AGENTS.md 00C). Before approval: Gemini delivered it to `art/incoming/body-female-v1/` (PR #124, `AGENTS.md` §00C). Claude reviewed it, put Body V1's current clips on it and moved it into place on 2026-12-07 (§5): the game file is `public/assets/models/characters/body-female-v1/body_female_v1.glb`, shown in `body.html?body=female`. It is not anyone's avatar yet.  
**Companion to:** `docs/character-foundation/BODY_MALE_V1.md` & `docs/character-foundation/HUMANOID_SKELETON_STANDARD.md`.

---

## 1. Source Asset & License Verification

- **Original male foundation source:** **MPFB (MakeHuman Plugin for Blender) 2.0.18**, repository `https://github.com/makehumancommunity/mpfb2`, pinned commit **`3dd4b202ab5c2f1ac47e391d89302e0258ca3803`**.
- **License:** Add-on code is GPLv3; **all base meshes (`hm08`), anatomical targets, and rig templates are CC0 1.0** (*"The MakeHuman team makes no claim whatsoever over exports, renders and saved files made with MPFB"*, `LICENSE.md` §D). Commercially safe and redistributable in `Hood-Hero-Lab`.
- **Compatible female base from the same creator:** **Yes.** MPFB's native `hm08` neutral humanoid base provides the exact **`gender = 0.0` (female)** macro target on the **identical 13,380-vertex / 26,756-triangle topology**, identical default UV layout, and identical `rigify.human_toes` template as `body-male-v1`.
- **Meshy credits spent:** **0.** No Meshy civilian meshes were used as foundation geometry. PR #120 remains blocked pending evaluation against the canonical standards.

---

## 2. Neutral Female Master Specifications

| Property | `body-female-v1` (this master) | `body-male-v1` (reference) | Parity |
| --- | --- | --- | --- |
| Base mesh & topology | `hm08` (`13,380` verts / `26,756` tris) | `hm08` (`13,380` verts / `26,756` tris) | **Exact 1:1** |
| UV layout & material | MPFB default UVs, untextured `BodyClay` | MPFB default UVs, untextured `BodyClay` | **Exact 1:1** |
| Likeness / clothing / hair | None (neutral balanced 1/3 ethnicity) | None (untextured clay) | Neutral master |
| Macros | `gender: 0.0`, `age: 0.5`, `muscle: 0.45`, `weight: 0.48`, `height: 0.59`, `proportions: 0.5`, `african/asian/caucasian: 1/3` | `gender: 1.0`, `age: 0.5`, `muscle: 0.55`, `weight: 0.42`, `height: 0.545`, `proportions: 0.5`, `african: 1.0` | Same MPFB system |
| Rest height (crown / head joint) | **1.700 m** (head joint `1.553 m`, `minZ = -0.001 m`) | `1.852 m` (head joint `1.698 m`) | Natural 5'7" female |
| Pelvis rest height (`pelvis`) | **0.800 m** (`bodyScale = 0.888`) | `0.902 m` (`bodyScale = 1.000`) | Scaled by `bodyScale()` |
| Skeleton (`GameRig`) | **82 core bones** (`humanoid_v1`), 0 aux bones | **82 core bones** (`humanoid_v1`) | **Exact 1:1** |
| Skinning | Linear blend, **≤ 4 influences**, normalized, **0 unweighted**, no B-bones, no shape keys | Same | **Exact 1:1** |
| Rest pose & axes | MPFB A-pose (~45° arms, ~46° elbows), `+Y` up, `+Z` forward, `+X` left, metres, `root` at origin | Same | **Exact 1:1** |
| Compressed GLB size | **2.15 MB** (`2,145,848 B`, meshopt + quant) | `2.23 MB` | Comparable |
| `scripts/check-skeleton.ts` | **`PASS` (0 errors, 0 warnings, max rest diff `24.0° <= 25°`)** | `PASS` | **PASS** |

### Female Rig Alignment Note (Important for Reproducibility)
MPFB's `gender = 0.0` `rigify.human_toes` metarig initially tilts `neck_01`/`neck_02` and the 4 corrective volume helpers (`elbow_helper_l/r`, `knee_helper_l/r`) by `26°–31°` relative to `humanoid_v1.json` (exceeding the `25°` limit in `HUMANOID_SKELETON_STANDARD.md §1`). `pipeline/step1_body.py` aligns the edit-bone tail directions/rolls of those 6 bones to canonical axes while keeping **100% of the female joint head positions and bone lengths** intact. Result: all 82 bones pass `check-skeleton.ts` (`max diff = 24.0°`) with zero mesh distortion and full `retargetClip()` compatibility.

---

## 3. Reproducible Production Pipeline (Zero Paid Tools)

Body V1's pipeline (`art/source/hood-hero/body-male-v1/pipeline/`, `docs/character-foundation/NEW_CHARACTER_PROCESS.md`), with this folder's `pipeline/step1_body.py` in place of step 1 (female macros and the helper alignment above). Every later step is Body V1's own script, run on this body's files:

```bash
export MPFB_SRC=/path/to/mpfb2/src/mpfb   # pinned @ 3dd4b202ab5c2f1ac47e391d89302e0258ca3803
P=art/source/hood-hero/body-male-v1/pipeline
BL="blender --background --python"     # or Body V1's pip bpy: python <script> args
$BL art/source/hood-hero/body-female-v1/pipeline/step1_body.py -- step1.blend
$BL $P/step2_gamerig.py -- step1.blend step2.blend
$BL $P/step3_anims.py -- step2.blend step3.blend
$BL $P/step3m_mocap.py -- step3.blend Neutral_FW.bvh Neutral_FR.bvh step3m.blend
$BL $P/step3v_video_walk.py -- step3m.blend art/reference/motion/walk-male-grid-v1/cycle.json step3v.blend --name Walk --speed 1.5 --style urban --keep-old WalkStroll
$BL $P/step3g_meshy_motion.py -- step3v.blend source/body_female_v1_rig.blend Idle=idle.fbx:loop IdleLookAround=look.fbx IdleRubHead=rub.fbx IdlePhone=phone.fbx IdlePockets=pockets.fbx
$BL $P/step4_bake_export.py -- source/body_female_v1_rig.blend source/body_female_v1_game.blend raw.glb
node $P/compress.mjs raw.glb public/assets/models/characters/body-female-v1/body_female_v1.glb
```

The walk used Body V1's shipped `step3v_video_walk.py` (commit 8e549a1); the branch's later version is unfinished work on the walk shake.

---

## 4. Validation Requirements & Results

Every future female base variant or character derived from `body-female-v1` must pass:
1. **Canonical skeleton gate:**
   ```bash
   node --experimental-strip-types scripts/check-skeleton.ts public/assets/models/characters/body-female-v1/body_female_v1.glb
   ```
   **Result:** `PASS public/assets/models/characters/body-female-v1/body_female_v1.glb: Hood Hero humanoid skeleton v1` (`82` bones, `20` baked clips since §5 (Gemini's delivery had 14), `height 1.553 m` to head joint, `pelvis 0.800 m`, largest rest-orientation diff `24.0°`).
2. **Shared-clip Three.js retargeting gate (`src/strip/skeleton/humanoidRetarget.ts`):**
   - Tested live in Three.js against all **15 shared clips** from `public/assets/models/characters/body-male-v1/body_male_v1.glb` (including 100STYLE motion-capture `Walk` and `Jog`, plus `Idle`, `Run`, `Sprint`, `Squat`, `Jump`, `AimRaised`, `AimOneHand`) via `retargetClip()` and `bodyScale() = 0.888`.
   - Visual proofs in `previews/`:
     - `previews/female_vs_male_foundation.png` (side-by-side rest A-pose & shared Idle: front, 3/4, side, back)
     - `previews/female_retarget_proof.png` (8 shared Body V1 clips retargeted live onto `body_female_v1.glb`)
     - `previews/female_retarget_walk_run.gif` (animated side-by-side 100STYLE `Walk` and `Run` via `retargetClip()`)
3. **Downstream female character rules:**
   - Likeness, skin textures, hair, and clothing are authored on top of this neutral master without modifying the 82-bone `GameRig` hierarchy or orientations.
   - Optional soft-tissue or hair bones (e.g., `hair_*`, `aux_breast_l/r`) follow `HUMANOID_SKELETON_STANDARD.md §2` leaf-subtree prefix rules.
   - Shared female gait variants (if desired for civilian/protagonist variety) are added to the shared clip library (§6), not forked into a separate skeleton.

---

## 5. Review and animations (Claude, 2026-12-07)

**Review: it works.** Rendered in Blender (linear skinning, what three.js shows) at rest from four sides, and through the stress clips:
- **Rest:** a clean neutral female in the A-pose, feet on the floor, no mesh defects.
- **Neck:** Gemini moved the neck joint to keep `neck_01/02` inside the 25° limit. The nod and tilt in `HeadNeck` deform cleanly; a small crease at the trapezius in the deep nod matches Body V1's.
- **Elbows, knees, shoulders:** clean through `Arms` (overhead, out, back), `HipKnee` and a full `Squat`.
- **Margin:** the largest rest-orientation difference is 24.0° (`knee_helper_r`) against a 25° limit. It passes, but any change to her proportions needs the checker rerun.
- **Packaging:** `check-character.mjs` asks for a hyphenated GLB name and three.js review sheets. Those rules are for Meshy character deliveries; this body follows Body V1's layout instead.

**Animations: Body V1's full current set, fitted to her.** Her rig controls are Body V1's, so each generated or captured clip was rebuilt on her own rig with the same steps (rather than retargeting his baked clips at run time). Each clip then fits her proportions, with the feet locked and on the floor:
- **Hand-keyed** (Gemini's step 3): Run, Sprint, RunWeaponLow, TurnLeft/Right, Squat, Jump, the aims and the range-of-motion clips.
- **100STYLE** (step 3m): `WalkStroll` (0.73 m/s on her) and `Jog` (1.69 m/s).
- **Urban walk** (step 3v): `Walk` at 1.5 m/s. Her shorter legs take a quicker stride: a 0.93 s cycle against his 1.13 s.
- **Meshy idle and fidgets** (step 3g): `Idle`, `IdleLookAround`, `IdleRubHead`, `IdlePhone` and `IdlePockets`. Feet planted within a few millimetres; lowest point −1.4 to +6.4 mm.

**Checks:**
- `check-skeleton.ts` passes with 20 clips.
- `tests/body-preview.spec.ts` runs the 120-samples-a-second floor sweep on her too.
- **Capture:** `previews/clips_on_female.png`.

**Open, for the owner:**
- **Walk style:** `Walk` is the male urban walk (wide stance, shoulder roll). The female grid reference is saved frame by frame (`art/reference/motion/walk-female-grid-v1/`) for a walk of her own, once its cycle is rebuilt and checked.
- **Use:** she is not an avatar or NPC model yet. Which characters use her is the owner's call.
