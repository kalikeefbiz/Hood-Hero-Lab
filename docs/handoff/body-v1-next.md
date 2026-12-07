# Handoff: body-male-v1, next session (Claude)

**State on 2026-12-06** (branch `claude/keen-johnson-nf16zb`, PR #119; body work up to `0a45404`).

- Body v1 (MPFB plus Rigify, 82-bone `GameRig`): its skeleton is the approved canonical standard. **The body and animations are not finished** (owner, 2026-12-07), so no likeness or clothing work yet.
- Clips: 15 in total.
  - Walk and Jog are 100STYLE motion capture (CC BY 4.0, credited).
  - Run, RunWeaponLow and AimRaised were reworked from the owner's posture reference.
  - AimOneHand (held) was built from the owner's security-camera references on 2026-12-06 (`BODY_MALE_V1.md` §13). Waiting for the owner's review: `docs/questions/BODY_FOUNDATION_V1.md` §4.
  - The rest are hand-keyed validation clips.
- Docs: `docs/character-foundation/BODY_MALE_V1.md` (§11 mocap, §12 reference pass) and `NEW_CHARACTER_PROCESS.md`. Owner questions: `docs/questions/BODY_FOUNDATION_V1.md`.
- Preview: https://claude.ai/artifact/8m3fL4eXMGcW5AopJA7Sea (slug `3ed65617-c6cd-4c3d-a8d8-5fecc98c88e7`). Republish: upload the GLB with `upload_asset`, build `body.html` with `VITE_BODY_MODEL=/_blob/<id>`, then `publish_files`.

## Next tasks, in order

1. **One-hand aim: held stance DONE 2026-12-06** (branch `claude/one-hand-aim-stance-k9jt52`, `BODY_MALE_V1.md` §13). The spec below is kept for reference. **Still to do: the moving variant, only after the owner OKs the held stance.** Original spec: The untrained street stance seen on security cameras. The owner's references are real security-camera clips. Use them for posture only: they are not stored in the repository, nothing is traced, and no likeness is used.
   - **Pose read from the references:**
     - **Gun arm (right):** fully extended, nearly straight, out to the side at shoulder height. It is not centred in front of the face. The gun is level or a little down, slide up.
     - **Free arm (left):** folded tight. The elbow is down by the ribs, the forearm crosses the chest diagonally, and the fist is up near the right (gun-side) shoulder or collarbone. It braces or guards; it does not support the gun.
     - **Torso:** side-on to the target (shoulders turned about 60–80° from square), leaning slightly back and away from the line of fire.
     - **Head:** turned to look along the gun arm, not lined up behind the sights.
     - **Legs:** wide, loose stance, often mid-step.
   - **Build:**
     - Make a new **held** clip `AimOneHand` (60 frames, like `AimRaised`) with the reach solver in `step3_anims.py` (`"reach"` on `upper_arm_fk.X`).
     - **Gun hand:** wrist at full reach to the side (about 0.95 of the arm length), with `hand_y` along the aim line and `hand_x` = (−1, 0, 0) rotated with the aim, so the slide stays up.
     - **Free hand:** `"rel"` wrist about 0.10 m below and in front of the right shoulder, with a pole that keeps the elbow down and in. Close the fist (finger masters at about 80).
     - **Body:** chest and hips turned side-on, head turned to the aim, feet wide.
   - **Hand axes on this rig:** +Z is the thumb side on both hands; the right palm is −X and the left palm is +X.
   - **Show and test it:**
     - Add it to `GUN_CLIPS` in `src/strip/bodyPreview.ts`, to `ORDER` and `LABEL` ("Aim one hand"), and to the clip list in `tests/body-preview.spec.ts`.
     - Render `render_views.py ... --action AimOneHand --gun` (front, side, 3q, back) and look at the result. Save the sheet as `previews/12_reference_aim_1h.png`.
   - **Then:** a **moving** variant (sidestep while aiming), built on the held stance. Ask the owner before building it.
2. **A full-speed run from a free source.** Network now allows these (2026-12-06):
   - **Quaternius Universal Animation Library 1 and 2:** CC0, from `opengameart.org` (mirror) or `quaternius.com`. Hand-animated game clips: runs, sprints, pistol idle, aim and fire, jumps, rolls. Retarget them with the position-based limb method in `step3m_mocap.py`. Their rig differs, so add a joint map.
   - **CMU motion capture, BVH conversion:** on GitHub (for example `meshula/cmu-mocap`). CMU says it is free for any use, but it has no formal licence, so **the owner must accept it** before anything ships (`docs/questions/BODY_FOUNDATION_V1.md` §2).
3. **After formal approval:** likeness, then clothing (`AGENTS.md` §00C), then wire the body in as the player avatar (display only; combat rules stay with Codex).

## Tools (rebuild in a fresh container; nothing below is in the repository)

- Blender 5.3 as pip `bpy` in a venv. MPFB2 cloned at the commit in `BODY_MALE_V1.md` §1, under `/home/user/makehumancommunity/mpfb2` (`pipeline/mpfb_boot.py` links it in).
- `@gltf-transform/{core,extensions,functions}` and `meshoptimizer` in a scratch folder, for `compress.mjs`.
- 100STYLE BVHs: Zenodo record 8127870, `Neutral_FW.bvh`, `Neutral_FR.bvh`, `Frame_Cuts.csv`.
- Build chain: `step1` → `step2` → `step3_anims` → `step3m_mocap` → `step4` → `compress.mjs`, then copy the result to `public/assets/models/characters/body-male-v1/`.
- Checks:
  - `npx playwright test tests/body-preview.spec.ts --project=chromium-mobile`. It checks the feet's skin against the floor; WebKit can't launch in the container.
  - `node scripts/measure-body.mjs`.
  - `render_views.py ... --gun` for weapon clips.

## Proposed order of work (2026-12-06, corrected 2026-12-07)

The skeleton is approved; the body and animations are not finished. The owner is supplying references for frame-by-frame custom animation toward a full Hood Hero movement library. Items marked (needs owner) wait on those references. Steps 2 and 3 start only once the owner calls the body finished.

1. **A confident urban walk:** **built 2026-12-07, waiting for owner review.** It is made from the owner's grid reference with an urban style layer, at 1.58 m/s (`BODY_MALE_V1.md` §15, `previews/13_urban_walk.png`). The old walk is kept as `WalkStroll`.
   - **Female walk:** the owner's female reference is saved frame by frame in `art/reference/motion/walk-female-grid-v1/` for a future female body. Its one-stride cycle still needs a clean rebuild (README there).
   - **More references:** the owner will keep supplying them for frame-by-frame clips. Each one goes through `art/reference/motion/tools/`, then `step3v` or a new step, then the sweep.
2. **The MC's head** (needs owner: approved face reference). Prototype both routes and let the owner pick from renders:
   - (a) the MPFB head, shaped with its face targets and sculpted;
   - (b) a Meshy head joined at the neck.
   In both, the detail is baked to normal maps on a clean, game-weight head.
3. **One benchmark outfit end to end** (tee, jeans, sneakers), to prove the wardrobe pipeline before building a whole wardrobe. Then make Body V1 the player avatar.

## Standard (owner decision 2026-12-06)

- **Body V1's skeleton is the canonical skeleton for every human character:** `docs/character-foundation/HUMANOID_SKELETON_STANDARD.md` and `AGENTS.md` §00C.
  - **Spec:** `src/strip/skeleton/humanoid_v1.json`. Regenerate it with `scripts/check-skeleton.ts --write-spec` **only for an owner-approved version change**.
  - **Checker:** `scripts/check-skeleton.ts`. **Retarget:** `src/strip/skeleton/humanoidRetarget.ts`. **Tests:** `src/tests/humanoidSkeleton.test.ts`.
- **Every agent is to improve on the standard in its own lane** (`AGENTS.md` §00I): more organic motion, a growing shared library, tighter checks.
- **Aimed movement speed: 80%** (decided).
- **Next standard work** (not started):
  - aim and carry as upper-body layers, with strafe and backpedal clips;
  - `retargetClip()` wired in where a second canonical body first appears in the city;
  - migrating the legacy characters (standard §7), in the order the owner chooses.

## Known and open items

- **Done 2026-12-06 (owner approved):** closed hands, hand placement and the toe dip are fixed in every reviewed clip (`BODY_MALE_V1.md` §13). The fast clips are baked denser. `tests/body-preview.spec.ts` sweeps every clip deterministically and passes every run. The TurnLeft cross-fade check depends on the test's timing: it dips about 4 cm if TurnLeft starts while Squat is deep. Keep the per-clip wait in that loop.
- **Owner direction 2026-12-06: aiming and movement** (`BODY_MALE_V1.md` §14). The 2H and 1H aims stay separate, to vary shooting. Movement stays free while aimed, at reduced speed (default 80%, open in `docs/questions/BODY_FOUNDATION_V1.md` §6). The lowered one-arm carry is full speed. This means aim and carry as upper-body layers over locomotion, plus strafe and backpedal leg clips. Build that only after the owner OKs the held stances.
- **Playwright in a fresh container:** the repo's pinned Playwright expects a browser build that isn't installed. Use a local config that is not committed, setting `launchOptions.executablePath: "/opt/pw-browsers/chromium"`, and run `npm run build` first, because the web server is `vite preview`.
- **Incremental clip work:** `step3_anims.py --only <Clip>` on `source/body_male_v1_rig.blend`, then step 4. This needs no MPFB rebuild and no 100STYLE download (`NEW_CHARACTER_PROCESS.md`). Zenodo timed out on 2026-12-06.

- Two `tests/strip-walk.spec.ts` cases fail on `main` too. They are handed to Codex in `docs/handoff/codex-audit-strip-walk.md`.
- The mocap walk was captured at 0.83 m/s, so the city's 1.6 m/s walk plays it about 1.9× fast.
- Posture references from the owner (game footage and a film still) are **not** stored in the repository. Use them for posture only.
