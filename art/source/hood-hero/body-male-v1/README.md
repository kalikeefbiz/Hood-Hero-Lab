# body-male-v1: Hood Hero male base body (foundation v1)

Untextured base body on the 82-bone game skeleton, made with MPFB (CC0 assets) and Rigify. **Waiting for owner visual approval.** Not wired into the game.

- `source/body_male_v1_rig.blend`: editable. MPFB body, Rigify control rig, every clip on the controls (15, motion capture included), and the constrained `GameRig`.
- `source/body_male_v1_game.blend`: export scene. `GameRig` and `BodyGame` only, with the baked clips.
- `pipeline/`: scripts that rebuild everything from MPFB (`step1`–`step4`, `captures.sh`).
- `previews/`: deformation captures of the game mesh and skeleton.
- GLB: `public/assets/models/characters/body-male-v1/body_male_v1.glb`. Test page: `body.html`.

Spec and report: `docs/character-foundation/BODY_MALE_V1.md`. Process: `docs/character-foundation/NEW_CHARACTER_PROCESS.md`.
