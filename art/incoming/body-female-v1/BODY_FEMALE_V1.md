# Hood Hero Character Foundation v1: Neutral Female Base Body (`body-female-v1`)

**Status:** Master candidate awaiting owner visual approval (delivered in `art/incoming/body-female-v1/` per `AGENTS.md §00C`; not yet wired into `public/assets/**` or `src/**`).  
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

Uses the exact same 4-step MPFB + Rigify pipeline as `art/source/hood-hero/body-male-v1/pipeline/` (copied into `art/incoming/body-female-v1/pipeline/` with female macros & helper alignment in `step1_body.py`):

```bash
export MPFB_SRC=/path/to/mpfb2/src/mpfb   # pinned @ 3dd4b202ab5c2f1ac47e391d89302e0258ca3803
P=art/incoming/body-female-v1/pipeline

blender --background --python "$P/step1_body.py" -- step1.blend
blender --background --python "$P/step2_gamerig.py" -- step1.blend step2.blend
blender --background --python "$P/step3_anims.py" -- step2.blend source/body_female_v1_rig.blend
blender --background --python "$P/step4_bake_export.py" -- source/body_female_v1_rig.blend source/body_female_v1_game.blend raw.glb
node "$P/compress.mjs" raw.glb art/incoming/body-female-v1/body_female_v1.glb
```

---

## 4. Validation Requirements & Results

Every future female base variant or character derived from `body-female-v1` must pass:
1. **Canonical skeleton gate:**
   ```bash
   node --experimental-strip-types scripts/check-skeleton.ts art/incoming/body-female-v1/body_female_v1.glb
   ```
   **Result:** `PASS art/incoming/body-female-v1/body_female_v1.glb: Hood Hero humanoid skeleton v1` (`82` bones, `14` baked clips, `height 1.553 m` to head joint, `pelvis 0.800 m`, largest rest-orientation diff `24.0°`).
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
