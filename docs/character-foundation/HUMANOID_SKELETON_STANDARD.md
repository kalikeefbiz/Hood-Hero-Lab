# Hood Hero humanoid skeleton standard (v1)

**Owner decision, 2026-12-06.** Body V1's humanoid deformation skeleton is the canonical foundation for **every human character in Hood Hero**: protagonists and NPCs, every gender, every level of gameplay importance. This standard replaces the per-character Rigify game skeletons of the 2026-11-23 character pipeline. `AGENTS.md` §00C points here.

- **Reference skeleton:** `GameRig` in `public/assets/models/characters/body-male-v1/body_male_v1.glb`. Editable source: `art/source/hood-hero/body-male-v1/source/`.
- **Machine-readable spec:** `src/strip/skeleton/humanoid_v1.json`. It lists 82 bones with their parents, groups, rest rotations and reference rest positions.
- **Checker:** `node --experimental-strip-types scripts/check-skeleton.ts <file.glb> [--variant variant.json]`. It prints `PASS` or names every problem. `--inventory <dir>` checks a whole folder.
- **Runtime retarget (three.js):** `src/strip/skeleton/humanoidRetarget.ts`.
- **Tests:** `src/tests/humanoidSkeleton.test.ts`. They prove what the checker accepts and rejects, and how clips transfer.
- **Body report:** `BODY_MALE_V1.md` (how the reference was built). **Process for a new body:** `NEW_CHARACTER_PROCESS.md`.

## 1. What every human character must keep

These rules make one animation library play on every body.

1. **Core bone names, exactly.** There are 82 bones in `snake_case`, with `_l`/`_r` sides: `root`, `pelvis`, `spine_01`–`03`, `neck_01`–`02`, `head`; per side `clavicle`, `upperarm`, `upperarm_twist`, `lowerarm`, `lowerarm_twist`, `hand`, four metacarpals, three joints for each finger and the thumb, `thigh`, `thigh_twist`, `calf`, `calf_twist`, `foot`, `ball`; and the volume helpers. The full list is in the spec.
2. **Core hierarchy, exactly.** Every core bone has the same parent as in the spec. Nothing is inserted between core bones.
3. **Rest-pose conventions:**
   - **Pose:** the A-pose, with the arms about 45° below horizontal and the **elbows bent about 46° forward**. Tools must not assume a straight-arm T-pose.
   - **Placement:** feet on the floor at Y = 0; `root` at the origin on the floor; left/right symmetric.
   - **Axes:** in glTF and three.js, up is +Y, the character faces +Z and its left is +X. In Blender, up is +Z, forward is −Y and the left is +X.
   - **Units:** metres.
   - **Orientation:** each core bone's local rest rotation is within **25°** of the spec, so bone axes and roll match and rotations transfer.
4. **Deformation:**
   - linear blend skinning, at most **4 influences** per vertex, normalised;
   - no B-bones, no shape-key deformation of the body.
   - **The volume helpers deform by scaling**, so engines must keep bone scale.
5. **Clips:**
   - 30 fps base rate. Fast clips may be sampled denser (Run and Sprint at 4 samples a frame), with linear keys.
   - **In place:** `root` never moves; the game moves the character.
   - Scale is animated only on helpers and leaf bones.

## 2. What may differ

- **Anatomical proportions.** Bone lengths and joint positions change with the body: height, build, leg length, shoulder width, female and male anatomy, age. Fit the joints to the body; never rename, re-parent or re-orient them.
- **Justified auxiliary bones.** Hair, cloth, props, accessories and a future face rig can add bones. Rules:
  - each one hangs under a core bone, as a leaf subtree;
  - it is never inserted between core bones;
  - its name starts with a category prefix: `hair_`, `cloth_`, `prop_`, `face_`, `acc_` or `aux_`;
  - the PR or the character's manifest gives the reason for it;
  - auxiliary bones don't take part in the shared clips, which carry no tracks for them.
- **Breast, belly and other soft-tissue helpers** for different anatomy are auxiliary bones by the same rules. If one turns out to be needed on every body of a type, propose adding it to the spec (§5).

## 3. Alternative skeletons and reduced variants

Anything else needs **documented technical justification and demonstrated compatibility** before it ships.

- **A reduced variant** (for example a crowd level-of-detail body without fingers):
  - It may drop only whole subtrees from the spec's `droppable` list: finger chains, thumbs and volume helpers. Every bone it keeps keeps its name, parent and rest orientation, so the shared clips still play: their tracks for missing bones are simply skipped.
  - Declare it in a variant file, `{ "variant", "justification", "dropped": [subtree roots] }`, and pass it to the checker with `--variant`.
  - The justification must name the measured cost it saves, such as a device frame time or a draw budget. "Fewer bones" alone is not a reason.
- **A different skeleton altogether:**
  - **Needs:** a written case in `docs/questions/` that the owner approves; a converter or retarget map onto this skeleton; and a demonstration that the shared clip library plays on it in `body.html` or the city, with the foot sweep and screenshots.
  - **Default answer:** no.

## 4. Animation contract

- **The shared library** is the clip set in the reference GLB (`BODY_MALE_V1.md` §4). It grows over time (§6). A clip is authored once on the canonical skeleton and plays on every compliant character.
- **In Blender,** an action from the library can be appended onto any character fitted to this skeleton and plays directly. Pose-bone keys there are already relative to each bone's rest, so the character keeps its own bone lengths. To fit vertical bob and crouch to a different body, scale the `pelvis` location keys by the character's pelvis height ÷ 0.902 m.
- **In three.js,** exported tracks hold absolute values. `retargetClip()` plays a library clip on a different body:
  - **rotation:** transfers as the change from the canonical rest;
  - **translation:** an offset from the canonical rest, so the target keeps its bone lengths;
  - **the pelvis offset:** scaled by `bodyScale()` (the pelvis-height ratio);
  - **locomotion ground speed:** scales by the same `bodyScale()` factor;
  - **on the canonical body:** clips play unchanged.
- **Gameplay layers** (owner direction, 2026-12-06; `BODY_MALE_V1.md` §14):
  - **Aim stances:** the two-hand and one-hand aims are separate stances, used to vary how characters shoot.
  - **Aiming is an upper-body layer over locomotion:** movement stays free in every direction at **80% speed** (decided 2026-12-06).
  - **Weapon lowered:** the one-arm weapon-low carry is full speed.
  - **The layers need:** strafe and backpedal leg clips; for the one-hand stance, the hips follow travel while the chest stays on target.

## 5. Changing the standard

- **Spec changes** are versioned. The spec is regenerated from the reference with `check-skeleton.ts --write-spec`, and its `version` is bumped. Examples: a new core bone, a new droppable subtree, a face rig moving from auxiliary to core.
- **Keep the library working:** a change keeps every existing clip playing, or the same PR updates them.
- **Approval:** the owner approves a version change. A proposal goes in `docs/questions/` with the reason and the compatibility evidence.

## 6. Building on it (every agent, in its own lane)

Meeting this standard is the floor. `AGENTS.md` §00I asks every agent to raise it where it can. For characters and animation that means:

- **More organic movement:**
  - motion capture from licensed free sources (100STYLE CC BY, CC0 libraries) over hand keys where it fits;
  - weight shift, follow-through, overlapping action, breathing, small idle variation;
  - feet that plant without sliding, at the speed the game moves the character.
- **A growing shared library:**
  - new clips are authored on the canonical skeleton and added to the library, not kept per character;
  - name clips by what they do (`AimOneHand`, `RunWeaponLow`);
  - record each clip's source and licence.
  - **Personality** (a character's gait, a stance) goes in as a variant clip or an additive layer that other characters can use too.
- **Quality checks that tighten, never loosen:**
  - the foot sweep (`body.html`, 120 samples a second), the skeleton checker, the review sheets and the iPhone preview;
  - when a defect is found, add the check that would have caught it.

## 7. Legacy characters (inventory on 2026-12-06)

These shipped before the standard and **fail** the checker. They keep working where they are, and nothing removes them. New work on them is limited to the migration path.

| Character | Skeleton | Joints |
| --- | --- | --- |
| MC (`protagonist-mc`, the current player avatar) | Mixamo-style | 24 |
| Round 5 protagonist, its heads and wardrobe (`protagonist-male/`) | per-character Rigify | 36 |
| Flacco, Mr. Lewis | per-character Rigify | 36 |
| Mega (`mega*.glb`) | Mixamo-style | 24 |
| Quanny | custom | 32 |

**Migration path:**
- Rebind each mesh to the canonical skeleton (`CHARACTER_PIPELINE.md` steps 3 and 4), then check it in the city against the old file.
- Wardrobe and heads are refitted along with the body they belong to.
- The order is the owner's call. The default is the player avatar first, because it shows the shared clips the most. Body V1 is the planned avatar base (`body-v1-next.md`).
- The checker's `--inventory` mode lists the state at any time.
