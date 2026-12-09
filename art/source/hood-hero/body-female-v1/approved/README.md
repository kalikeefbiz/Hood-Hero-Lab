# body-female-v1: owner-approved base (frozen)

Approved by the owner on 2026-12-07. These are frozen fallback copies:
- `body_female_v1_rig.blend`: the editable Rigify file, with every clip;
- `body_female_v1_game.blend`: the baked game file;
- `body_female_v1.glb`: the runtime file.

**Never edit, replace or delete them.** `src/tests/approvedBodies.test.ts` checks them against `art/source/hood-hero/approved-bodies.lock.json`.

**Likeness work:** a character (the MC, Mega, Quanny and the rest) starts from a **duplicate** of these files in its own folder, `art/source/hood-hero/<character>/`. Height, build, face, skin, hair and clothes change in that copy, never here.

**Working copies:** the files in `../source/` and `public/assets/models/characters/body-female-v1/` may still improve, for example clips in the shared animation library such as the walk-shake fix. A new approved version would be a new frozen set, owner-approved, with `approved/` for v1 left as it is.
