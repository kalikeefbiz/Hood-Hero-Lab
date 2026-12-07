# Civilian Compatibility Report — PR #120 vs Canonical Humanoid Skeleton (`humanoid_v1`)

**Scope:** Analysis only (no assets generated, converted, or modified; 0 Meshy credits spent).  
**Base commit:** `origin/main` (`176037c`)  
**Assets audited:** Five Batch 01 civilian GLBs from PR #120 (`gemini/batch01-civilian-npcs`, commit `1bd5ec1`):
1. `civ-southside-m-01` (Southside male — grey Oxford, khaki chinos, sneakers)
2. `civ-riogabriel-ramirez` (Rio Gabriel male — Ramirez Auto Repair mechanic uniform, shop rag, work boots)
3. `civ-reservoir-m-01` (Reservoir male — locs, oversized Stixx City tee, stacked distressed jeans, sneakers)
4. `civ-southside-f-01` (Southside female — high puff bun, charcoal crewneck, leggings, socks & slides)
5. `civ-reservoir-f-01` (Reservoir female — long curly hair, cropped black zip hoodie, olive cargo pants, sneakers)

**References consulted:** `AGENTS.md §00C`, `docs/character-foundation/HUMANOID_SKELETON_STANDARD.md`, `BODY_MALE_V1.md`, `NEW_CHARACTER_PROCESS.md`, `docs/CHARACTER_PIPELINE.md`, `src/strip/skeleton/humanoid_v1.json`, `src/strip/skeleton/humanoidRetarget.ts`, `scripts/check-skeleton.ts`, `scripts/check-character.mjs`, `art/source/hood-hero/body-male-v1/`.

---

## 1. Compatibility Matrix & Verdicts

All five PR #120 civilians were built on the pre-2026-12-06 per-character 36-joint Rigify `basic_human` skeleton (`GAME_RIG_Body`) and **fail** `node --experimental-strip-types scripts/check-skeleton.ts` with 4 identical structural errors each.

| Civilian | Sex / Hood | Height / Pelvis Y | `bodyScale()` (post-rebind) | Tris / GLB | `check-skeleton.ts` | Rest Arm Drop / Elbow Bend (spec: 45° / 46°, ±25°) | Source Skinning (`rig_check.py`) | `check-character.mjs` | Bucket Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `civ-southside-m-01` | M · Southside | 1.78 m / 0.899 m | `0.997` | 31,142 / 619 KB | **FAIL** (4 errors, 35 warns) | **61.8° / 29.8°** (within 25°) | 0 unwtd; 538 >4 in `.blend` (≤4 in GLB) | PASS | **Convert** (lowest effort — **recommended first**) |
| `civ-riogabriel-ramirez` | M · Rio Gabriel | 1.78 m / 0.899 m | `0.997` | 31,564 / 658 KB | **FAIL** (4 errors, 35 warns) | **57.9° / 21.0°** (elbow at 25° edge) | 0 unwtd; 479 >4 in `.blend` (≤4 in GLB) | PASS | **Convert** (medium effort) |
| `civ-reservoir-m-01` | M · Reservoir | 1.78 m / 0.899 m | `0.997` | 31,002 / 650 KB | **FAIL** (4 errors, 35 warns) | **64.7° / 12.1°** (elbow −33.9°, exceeds 25°) | 0 unwtd; 210 >4 in `.blend` (≤4 in GLB) | PASS | **Convert** (medium-high effort) |
| `civ-southside-f-01` | F · Southside | 1.66 m / 0.838 m | `0.930` | 26,483 / 587 KB | **FAIL** (4 errors, 35 warns) | **71.6° / 16.4°** (both exceed 25°) | 0 unwtd; 984 >4 in `.blend` (≤4 in GLB) | PASS | **Convert** *(fits skeleton via joint/length changes; see §3 for female-base/gait decisions)* |
| `civ-reservoir-f-01` | F · Reservoir | 1.66 m / 0.838 m | `0.930` | 23,410 / 609 KB | **FAIL** (4 errors, 36 warns incl. `neutral_bone`) | **70.7° / 15.9°** (both exceed 25°) | **18 unwtd** (`neutral_bone`); 1,001 >4 in `.blend` | PASS | **Convert** *(fits skeleton via joint/length changes after mesh cleanup; see §3)* |

### Exact `check-skeleton.ts` Failures Recorded (All 5 GLBs)
Every civilian printed the exact same 4 `FAIL` lines:
```text
FAIL  missing core bones (81): pelvis, hip_helper_l, hip_helper_front_l, hip_helper_r, hip_helper_front_r, pelvis_side_l, pelvis_side_r, spine_01, spine_02, spine_03, clavicle_l, shoulder_helper_l…
FAIL  clip Idle: scale animated on core bones: root
FAIL  clip Run: scale animated on core bones: root
FAIL  clip Walk: scale animated on core bones: root
```
Plus 35 `warn <bone>: auxiliary bone without a category prefix` warnings for the legacy Rigify names (`spine`, `spine.001..006`, `shoulder.L/R`, `upper_arm.L/R`, etc.), and an additional 36th warning on `civ-reservoir-f-01`:
```text
warn  neutral_bone: auxiliary bone without a category prefix (aux_ hair_ cloth_ prop_ face_ acc_)
```
(`neutral_bone` was auto-created by Blender's glTF exporter for the 18 unweighted stray vertices on `civ-reservoir-f-01`, bringing its exported skin to 37 joints instead of 36.)

---

## 2. Detailed Comparison Against `HUMANOID_SKELETON_STANDARD.md §1`

1. **82 core bones & exact hierarchy (§1.1–1.2):** **FAIL on all 5.** Only `root` matches `humanoid_v1.json`. All 81 remaining core bones (`pelvis`, `spine_01..03`, `neck_01..02`, `head`, `clavicle_l/r`, `upperarm/lowerarm/thigh/calf` + `_twist`, `hand`, `foot`, `ball`, 12 volume helpers, and 38 finger/thumb/metacarpal bones) are missing.  
   - *Reduced-variant note (§3):* `humanoid_v1.json` marks 20 subtrees as `droppable` (finger chains, thumbs, and volume helpers). Dropping all 20 reduces the skeleton to 32 core bones, but still requires full rebind to canonical names/hierarchy/orientations **plus** a `--variant` file with measured mobile cost savings. Keeping the full 82-bone `GameRig` (with fingers either weighted or rigid-to-hand) avoids any variant exception and guarantees 100% shared-clip compatibility.
2. **A-pose & 25° rest-orientation tolerance (§1.3):** **Mixed — critical conversion requirement.**
   - Canonical spec: arms ~**45°** below horizontal, **elbows bent ~46° forward**, every core bone within **25°** local rest rotation of `humanoid_v1.json`.
   - `civ-southside-m-01` (`61.8° / 29.8°`) is within 25° of canonical rest.
   - `civ-riogabriel-ramirez` (`57.9° / 21.0°`) sits right on the 25° elbow boundary.
   - `civ-reservoir-m-01` (`64.7° / 12.1°`), `civ-southside-f-01` (`71.6° / 16.4°`), and `civ-reservoir-f-01` (`70.7° / 15.9°`) exceed the 25° tolerance on elbows (and on upper arms for both females).
   - **Action during conversion:** Pre-pose each Meshy mesh's arms/elbows toward the canonical ~45°/46° A-pose (using the existing rig, apply Armature modifier as the new rest mesh, then rebind to `GameRig`) so the canonical bone orientations stay well inside the 25° tolerance without distorting shoulder/elbow topology.
3. **Axes, units, floor & origin (§1.3):** **PASS on all 5.** Exported GLBs are in metres (`1.78 m` males, `1.66 m` females), `+Y` up, `+Z` forward, `+X` left, `root` at `(0, 0, 0)`, feet at `Y ≈ 0`.
4. **Skinning at ≤ 4 influences, normalized, no B-bones/shape keys (§1.4):** **PASS in GLB, needs cleanup in `.blend`.** All 5 GLBs use single `JOINTS_0`/`WEIGHTS_0` (`JOINTS_1` absent) with no shape keys or B-bones, but the `.blend` sources retained `210–1,001` vertices with `> 4` influences from `bind_mesh.py`'s proxy fallback (and `18` unweighted verts on `civ-reservoir-f-01`). Rebinding must enforce 0 unweighted, ≤ 4 influences, and normalized weights in the source `.blend` before export.
5. **Clips & `root` scale (§1.5):** **FAIL on all 5.** `export_asset.py` emitted constant 2-key `scale` tracks on `root` in `Idle`, `Walk`, and `Run`. Standard §1.5 allows scale tracks **only** on helpers and leaf bones. Export must strip scale tracks from `root` and all non-helper/non-leaf bones (as `art/source/hood-hero/body-male-v1/pipeline/step4_bake_export.py` does).

---

## 3. Female Civilians — Separate Analysis (`HUMANOID_SKELETON_STANDARD.md §2`)

Neither female civilian (`civ-southside-f-01`, `civ-reservoir-f-01`) should or can share `body-male-v1`'s **male base body geometry**. However, per **Standard §2** (*"Bone lengths and joint positions change with the body: height, build, leg length, shoulder width, female and male anatomy, age. Fit the joints to the body; never rename, re-parent or re-orient them."*):

- **Skeleton compatibility (bone-length & joint changes only): YES for both.**
  - **`civ-southside-f-01` (1.66 m, curvier build, `pelvisY = 0.838 m`, `hipX = 0.113 m`, `bodyScale = 0.930`):** Fits the 82-bone canonical skeleton via joint/length placement alone after pre-posing arms from `71.6°/16.4°` to ~`45°/46°`. No male geometry is involved because her own Meshy mesh and texture are kept. If chest/sweatshirt deformation needs subtle volume support, optional `aux_breast_l`/`aux_breast_r` under `spine_03` is explicitly allowed by §2.
  - **`civ-reservoir-f-01` (1.66 m, slim build, `pelvisY = 0.838 m`, `hipX = 0.065 m`, `bodyScale = 0.930`):** Fits the 82-bone canonical skeleton via joint/length placement alone after (a) removing the remaining cross-weighted ankle-cuff bridge strand and 18 unweighted stray vertices, and (b) pre-posing arms from `70.7°/15.9°` to ~`45°/46°`. Her long curly hair hanging past the shoulders either needs smooth `head`/`spine_03` blending or `hair_*` auxiliary bones under `head` (with manifest justification per §2).
- **What is blocked on a Claude/owner decision:**
  1. **Standalone Meshy rebind vs `body-female-v1`:** If female civilians are allowed to ship as rebound full-body Meshy meshes on `GameRig` (like male civilians), neither is blocked. If the owner wants female civilians built on a unified MPFB female base (`NEW_CHARACTER_PROCESS.md` §Next milestones #4), both are **blocked until `body-female-v1` is authorized and built**.
  2. **Shared female locomotion clip:** Both females can technically play Body V1's clips via `retargetClip()`, but male-authored `Idle`/`Walk` arm hang risks hand-to-hip brushing on `civ-southside-f-01`'s wider hips (`hipX = 0.113 m`) and transfers a male shoulder/pelvis gait.

---

## 4. Animation Retargeting Analysis (`retargetClip()` & `bodyScale()`)

Audited against `src/strip/skeleton/humanoidRetarget.ts`:
- **Current state (pre-conversion):** **0 of 5 work.** `target.get("pelvis")` is `undefined` (so `bodyScale()` defaults to `1.0`) and `retargetClip()` drops 81 of 82 tracks because bone names do not match.
- **Post-conversion (rebound to `GameRig` with arms pre-posed within 25° of spec):**
  - **`civ-southside-m-01`, `civ-riogabriel-ramirez`, `civ-reservoir-m-01` (`bodyScale = 0.997`):** **Will play all 15 shared Body V1 clips cleanly.** Pelvis vertical bob, crouch, and locomotion speed scale by `0.997×` (effectively 1:1 with Body V1's `0.902 m` pelvis), keeping feet planted with zero skating. Note: because Meshy hands have fused/low-detail fingers, weapon/aim clips (`AimRaised`, `AimOneHand`, `RunWeaponLow`) will position the hands accurately in space, though finger curl will look softer than MPFB's articulated hands.
  - **`civ-southside-f-01`, `civ-reservoir-f-01` (`bodyScale = 0.930`):** **Will play shared clips mathematically cleanly** (pelvis bob and ground speed scale by `0.930×` — e.g., `Walk` `0.83 → 0.77 m/s`, `Jog` `1.90 → 1.77 m/s` — preventing foot slide). **Visual caveats:** (1) male-authored `Idle`/`Walk` arm clearance may graze `civ-southside-f-01`'s wider outer hips/thighs; (2) `civ-reservoir-f-01`'s long hair will move rigidly with `head`/`spine_03` during `HeadNeck` and `Run` unless `hair_` auxiliary bones are added; (3) overall gait reads masculine until a female walk/idle variant is added to the shared library.

---

## 5. Export Requirements & `check-character.mjs` Compatibility

- **Already satisfied by all 5 PR #120 exports:** GLB format, metres, A-pose, `+Y` up / `+Z` forward, `root` at `(0, 0, 0)`, feet at `Y = 0`, 1 skin, 1 material, `1024×1024` KTX2, meshopt + `KHR_mesh_quantization`, `587–658 KB` (`<= 1,367 KB`), `23.4k–31.6k` tris (`in 8k..40k`).
- **Already supported by `scripts/check-character.mjs` on `main`:** Bone-part regexes accept `pelvis`, `spine_01..03`, `neck_01`, `head`, `upperarm_l/r`, `lowerarm_l/r`, `hand_l/r`, `thigh_l/r`, `calf_l/r`, `foot_l/r`; joint cap is `20..100` (accepts 82); and line 178 (`const HELPER = /helper|^pelvis_side_/;`) already exempts canonical volume helpers from the animated-scale failure.
- **Required export changes during conversion:**
  1. Strip `scale` tracks from `root` and all non-helper/non-leaf bones (so `check-skeleton.ts` passes).
  2. Eliminate all unweighted vertices (removes `neutral_bone` on `civ-reservoir-f-01`).
  3. Update `manifest.json` `"rig": "humanoid-v1"` (or canonical rig tag) and confirm `clips` durations match the exported or shared-retargeted clips.

---

## 6. Migration Plan (Ordered Lowest → Highest Effort)

For every character: keep the approved Meshy mesh and 2K texture; pre-pose arms/elbows to ~45°/46° where needed; rebind to `GameRig` (`art/source/hood-hero/body-male-v1/source/body_male_v1_rig.blend` template, fitting joint positions/lengths only, never renaming/re-parenting/re-orienting); enforce 0 unweighted + ≤ 4 normalized influences; transfer/bake in-place `Idle`/`Walk`/`Run` (or bind to shared library) with `root` scale stripped; compress with `compress.mjs`; verify in Three.js (`review-character.mjs` + `body.html` / city).

| Order | Civilian | Work Required | Specific Risk Areas | Verification Commands |
| --- | --- | --- | --- | --- |
| **1** | `civ-southside-m-01` | Fit `GameRig` joints to mesh (arms already within 25° tol, light ~10° elbow pre-pose recommended); clean ≤ 4 weights; strip `root` scale; re-export & compress. | **Neckline:** button-down collar fold during `HeadNeck` 50° turn. **Shoulders:** Oxford sleeve seam under `shoulder_helper` + `upperarm_twist`. **Hems:** untucked shirt tail over khaki pockets in `Run`/`Squat`. **Ankles:** tapered chino cuff over sneakers (low risk, well separated). | `node --experimental-strip-types scripts/check-skeleton.ts art/incoming/civ-southside-m-01/civ-southside-m-01.glb` <br> `node scripts/check-character.mjs art/incoming/civ-southside-m-01` |
| **2** | `civ-riogabriel-ramirez` | Pre-pose elbows ~10–15° forward (currently 21°, on 25° edge); fit `GameRig` to broader torso/chest; clean ≤ 4 weights; assign red shop rag cleanly to `pelvis`/`thigh_r` (or `cloth_rag_r`); strip `root` scale; export & compress. | **Neckline:** open mechanic collar + chain. **Shoulders:** broad deltoids + short sleeves + forearm tattoos (`upperarm_twist`/`lowerarm_twist`). **Hems:** loose work-shirt hem + **red shop rag** stretching across hip crease in `Walk`/`Run`. **Ankles:** heavy work pants over boots (clean separation). | `node --experimental-strip-types scripts/check-skeleton.ts art/incoming/civ-riogabriel-ramirez/civ-riogabriel-ramirez.glb` <br> `node scripts/check-character.mjs art/incoming/civ-riogabriel-ramirez` |
| **3** | `civ-reservoir-m-01` | Pre-pose arms/elbows from `64.7°/12.1°` toward `45°/46°`; fit `GameRig`; lock locs to `head` and chain to `spine_03`/`neck_01`; clean ≤ 4 weights; strip `root` scale; export & compress. | **Neckline:** silver chain + neck tattoos + short locs near collar. **Shoulders:** oversized drop-shoulder graphic tee (`shoulder_helper` volume). **Hems:** long boxy tee hem stretching over pelvis in `Run`. **Ankles:** heavily stacked jeans cuffs over sneakers (check `calf_twist`/`foot` crease). | `node --experimental-strip-types scripts/check-skeleton.ts art/incoming/civ-reservoir-m-01/civ-reservoir-m-01.glb` <br> `node scripts/check-character.mjs art/incoming/civ-reservoir-m-01` |
| **4** | `civ-southside-f-01` | Pre-pose arms/elbows from `71.6°/16.4°` toward `45°/46°`; fit `GameRig` to female proportions (`pelvisY = 0.838 m`, `hipX = 0.113 m`); lock high bun/hoops to `head`; test arm-to-hip clearance in shared `Idle`/`Walk`; clean ≤ 4 weights; strip `root` scale; export & compress. | **Neckline:** gold cross necklace + crewneck collar + hoop earrings. **Shoulders:** relaxed sweatshirt drop-shoulders + fuller bust/torso. **Hems:** ribbed sweatshirt waistband at wide hips (`pelvis_side`/`hip_helper`). **Ankles:** tight leggings + socks + open slides (`foot`/`ball` toe bend). | `node --experimental-strip-types scripts/check-skeleton.ts art/incoming/civ-southside-f-01/civ-southside-f-01.glb` <br> `node scripts/check-character.mjs art/incoming/civ-southside-f-01` |
| **5** | `civ-reservoir-f-01` | Fix remaining cross-leg ankle-cuff bridge & 18 unweighted verts (`neutral_bone`); pre-pose arms/elbows from `70.7°/15.9°` toward `45°/46°`; fit `GameRig` (`pelvisY = 0.838 m`, `hipX = 0.065 m`); resolve long curly hair weighting (`head`/`spine_03` blend vs `hair_*` aux bones); clean ≤ 4 weights; strip `root` scale; export & compress. | **Neckline:** long curly hair + hoops + cross necklace over zip hoodie. **Shoulders:** fitted cropped hoodie sleeves + hair over shoulders. **Hems:** exposed midriff between cropped zip hoodie and cargo waistband (`spine_01`/`spine_02` bend). **Ankles:** wide cargo cuffs + hanging straps (must be cleanly split L/R so zero cross-leg stretch occurs in `Run`). | `node --experimental-strip-types scripts/check-skeleton.ts art/incoming/civ-reservoir-f-01/civ-reservoir-f-01.glb` <br> `node scripts/check-character.mjs art/incoming/civ-reservoir-f-01` |

---

## 7. Waiting on Claude / Owner

1. **Final canonical character IDs for Batch 01:** Confirm or provide the exact 5 canonical IDs (PR #120 used provisional neighborhood-scoped IDs `civ-southside-m-01`, `civ-riogabriel-ramirez`, `civ-reservoir-m-01`, `civ-southside-f-01`, `civ-reservoir-f-01`) before renaming/converting.
2. **Female civilian path (`civ-southside-f-01`, `civ-reservoir-f-01`):** Decide whether to (a) convert their existing Meshy meshes directly onto `GameRig` now via joint/length fitting (Standard §2), or (b) hold them for the future `body-female-v1` base body milestone (`NEW_CHARACTER_PROCESS.md`).
3. **Female locomotion gait:** Decide whether female civilians use Body V1's shared `Idle`/`Walk`/`Jog` clips via `retargetClip()` temporarily, or wait for a shared female gait variant in the library (especially for arm-to-hip clearance on `civ-southside-f-01`).
4. **Full 82 bones vs crowd `--variant`:** Confirm whether background civilian NPCs should ship with all 82 bones (simplest, zero variant file needed) or a reduced no-finger/no-helper crowd variant once mobile profiling justifies it (§3).
5. **Auxiliary bones approval (if used):** Confirm whether `cloth_rag_r` (on Ramirez) or `hair_*` (on `civ-reservoir-f-01`) should be added as §2 auxiliary bones or kept strictly on core bones.

---

## 8. Recommended First Conversion (No Owner Input Needed)

**`civ-southside-m-01`** is the cleanest, lowest-risk first conversion and needs **zero owner decisions** to prove the Meshy-to-`humanoid_v1` conversion workflow:
- Male proportions (`1.78 m`, `pelvisY = 0.899 m`, `bodyScale = 0.997`) match Body V1 almost 1:1.
- Rest arm/elbow angles (`61.8° / 29.8°`) are already within the 25° spec tolerance.
- Clean single-mesh topology (`31,142` tris, `0` unweighted verts, no `neutral_bone`, no ankle bridge, no dangling rag or long hair).
- Converting `civ-southside-m-01` first validates the exact Blender rebind script, `root`-scale stripping, `check-skeleton.ts` PASS, `check-character.mjs` PASS, and Three.js `retargetClip()` playback in `body.html` before scaling to the remaining four civilians.
