# Canonical Body Library Validation & Reconciliation (G1)

**Date:** 2026-12-09 (Gemini, tracker item **G1**)  
**Baseline commit:** `fccb3e3` (`main`)

## 1. Reconciliation of `body-female-v1` (PR #124) with the merged library

- `body-female-v1` (PR #124) reached `main` via PR #138 and is now frozen alongside `body-male-v1` in `art/source/hood-hero/body-female-v1/approved/`, locked by `art/source/hood-hero/approved-bodies.lock.json`, and deployed in `public/assets/models/characters/body-female-v1/body_female_v1.glb`.
- `npx vitest run src/tests/approvedBodies.test.ts` passes **7/7 tests**, confirming both frozen masters (`body-male-v1` and `body-female-v1`) match their lock hashes and remain untouched.
- All 10 library variants in `art/incoming/body-*-v1/` (Batch A from Gemini PR #126 and Batch B from Codex) share the exact same MPFB2 `hm08` mesh topology (`13,380` verts, `26,756` tris) and 82-bone canonical `GameRig` (`humanoid_v1`).

## 2. Full 12-body `check-skeleton.ts` verification matrix

| Body ID | Path | Head joint H | Pelvis H | Max rest diff | Clips in GLB | GLB size | `check-skeleton.ts` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `body-male-v1` (master) | `public/assets/models/characters/body-male-v1/body_male_v1.glb` | `1.698 m` | `0.902 m` | `0.0°` | `20` | `3.61 MB` | **PASS** |
| `body-female-v1` (master) | `public/assets/models/characters/body-female-v1/body_female_v1.glb` | `1.553 m` | `0.800 m` | `24.0°` (`knee_helper_r`) | `20` | `3.59 MB` | **PASS** |
| `body-male-young-lean-v1` | `art/incoming/body-male-young-lean-v1/body-male-young-lean-v1.glb` | `1.640 m` | `0.877 m` | `16.3°` (`elbow_helper_l`) | `14` | `2.03 MB` | **PASS** |
| `body-male-young-athletic-v1` | `art/incoming/body-male-young-athletic-v1/body-male-young-athletic-v1.glb` | `1.678 m` | `0.900 m` | `16.3°` (`elbow_helper_l`) | `14` | `2.04 MB` | **PASS** |
| `body-female-young-v1` | `art/incoming/body-female-young-v1/body-female-young-v1.glb` | `1.512 m` | `0.792 m` | `19.9°` (`knee_helper_l`) | `14` | `2.04 MB` | **PASS** |
| `body-female-adult-heavy-v1` | `art/incoming/body-female-adult-heavy-v1/body-female-adult-heavy-v1.glb` | `1.514 m` | `0.779 m` | `12.1°` (`spine_01`) | `14` | `2.05 MB` | **PASS** |
| `body-female-older-v1` | `art/incoming/body-female-older-v1/body-female-older-v1.glb` | `1.463 m` | `0.759 m` | `12.5°` (`clavicle_l`) | `14` | `2.04 MB` | **PASS** |
| `body-male-adult-average-v1` | `art/incoming/body-male-adult-average-v1/body-male-adult-average-v1.glb` | `1.624 m` | `0.863 m` | `14.1°` (`elbow_helper_l`) | `15` | `2.12 MB` | **PASS** |
| `body-male-adult-heavy-v1` | `art/incoming/body-male-adult-heavy-v1/body-male-adult-heavy-v1.glb` | `1.623 m` | `0.864 m` | `14.0°` (`elbow_helper_r`) | `15` | `2.13 MB` | **PASS** |
| `body-male-adult-lean-v1` | `art/incoming/body-male-adult-lean-v1/body-male-adult-lean-v1.glb` | `1.644 m` | `0.875 m` | `12.2°` (`elbow_helper_r`) | `15` | `2.13 MB` | **PASS** |
| `body-male-older-average-v1` | `art/incoming/body-male-older-average-v1/body-male-older-average-v1.glb` | `1.590 m` | `0.850 m` | `15.9°` (`elbow_helper_r`) | `15` | `2.13 MB` | **PASS** |
| `body-male-older-heavy-v1` | `art/incoming/body-male-older-heavy-v1/body-male-older-heavy-v1.glb` | `1.584 m` | `0.844 m` | `15.3°` (`elbow_helper_r`) | `15` | `2.13 MB` | **PASS** |

**Result:** **12/12 PASS** (`0` errors, `0` warnings). Every body uses the exact 82 core bones, hierarchy, A-pose, +Y up / +Z forward glTF axes, ≤ 4 linear influences, and rest orientations within `25°` of `src/strip/skeleton/humanoid_v1.json`.

## 3. Shared-clip compatibility

- **Source of truth:** `body-male-v1` (`20` clips including Walk/Idle v2, Run, Jog, Sprint, Squat, Jump, turns, aims, combat/rub-head).
- **Retargeting contract:** `retargetClip()` and `bodyScale()` in `src/strip/skeleton/humanoidRetarget.ts` scale `pelvis` translation by `targetPelvisY / 0.902` and apply rotations directly to matching bone names.
- All 11 non-master bodies bind the full shared clip library via `retargetClip()` with feet above `Y = 0` and zero console errors (verified in PR #124, PR #126, PR #132, and PR #139).
- **Character likeness pipeline:** `art/pipeline/character/ch0_body.py` copies the assigned library body's `*_game.blend`, uniformly scales mesh + skeleton + clip pelvis translations to `height_m`, and `ch3_export.py` ships only `Idle`, `Walk`, and `Run` inside each character GLB while all other animations play from the shared library.

## 4. Duplicated assets & clips inventory (for later optimization)

1. **Baked validation clips inside incoming library GLBs (`~1.5 MB` per file × 10 files ≈ `15 MB`):**
   - Each `art/incoming/body-*-v1/body-*.glb` carries `14–15` baked validation clips (used during body QA). At runtime, Claude already strips/ignores these when integrating or uses `body-male-v1`'s shared library via `retargetClip()`.
   - `public/assets/models/characters/body-female-v1/body_female_v1.glb` (`3.59 MB`) also carries `20` baked clips duplicating `body-male-v1`'s `20` clips (`~2.8 MB` redundant animation payload when both are loaded together).
2. **Legacy `art/incoming/anim-walk-idle-v2/` staging folder:**
   - Once Walk/Idle v2 clips are confirmed baked into `body-male-v1` and `body-female-v1` on `main`, `art/incoming/anim-walk-idle-v2/` can be archived/removed in a future cleanup pass.
3. **No new pipeline needed:** All 12 bodies are ready as frozen/library inputs for `art/pipeline/character/build_character.py` (G4 & D5).
