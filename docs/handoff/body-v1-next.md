# Handoff: body-male-v1, next session (Claude)

**State on 2026-12-06** (branch `claude/keen-johnson-nf16zb`, PR #119, last commit `0a45404`).

- Body v1 (MPFB plus Rigify, 82-bone `GameRig`) is reviewed by the owner: "so close to being ready". It is not yet formally approved, so no likeness or clothing work.
- Clips: 14 in total.
  - Walk and Jog are 100STYLE motion capture (CC BY 4.0, credited).
  - Run, RunWeaponLow and AimRaised were reworked from the owner's posture reference.
  - The rest are hand-keyed validation clips.
- Docs: `docs/character-foundation/BODY_MALE_V1.md` (§11 mocap, §12 reference pass) and `NEW_CHARACTER_PROCESS.md`. Owner questions: `docs/questions/BODY_FOUNDATION_V1.md`.
- Preview: https://claude.ai/artifact/8m3fL4eXMGcW5AopJA7Sea (slug `3ed65617-c6cd-4c3d-a8d8-5fecc98c88e7`). Republish: upload the GLB with `upload_asset`, build `body.html` with `VITE_BODY_MODEL=/_blob/<id>`, then `publish_files`.

## Next tasks, in order

1. **One-hand aim (owner request).** The pistol is in the right hand and the free hand is held up across the chest, the untrained street stance. Build it as a new clip `AimOneHand` with the reach solver in `step3_anims.py` (`"reach"` on `upper_arm_fk.X`). Show it with the stand-in gun (add it to `GUN_CLIPS` in `src/strip/bodyPreview.ts`), and add it to the test's clip list.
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

## Known and open items

- Two `tests/strip-walk.spec.ts` cases fail on `main` too. They are handed to Codex in `docs/handoff/codex-audit-strip-walk.md`.
- The mocap walk was captured at 0.83 m/s, so the city's 1.6 m/s walk plays it about 1.9× fast.
- Posture references from the owner (game footage and a film still) are **not** stored in the repository. Use them for posture only.
