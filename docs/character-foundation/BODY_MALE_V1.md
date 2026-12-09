# Hood Hero character foundation v1: male base body

**Its skeleton is the canonical skeleton for every human character (owner decision 2026-12-06):** `HUMANOID_SKELETON_STANDARD.md`.

Status: **the owner approved this body on 2026-12-07** (frozen copy in `art/source/hood-hero/body-male-v1/approved/`; characters start from a duplicate). Earlier status: **the skeleton is the approved canonical standard (2026-12-06). The body and its animations are still in progress (owner, 2026-12-07):** more custom animation from owner references comes first, starting with a confident urban walk (`docs/handoff/body-v1-next.md`). This is a body and skeleton foundation, not a finished character. Its likeness, clothing, hair and textures have not been started, and won't be until the body is finished.

- Test page (iPhone-sized): `body.html` (Lab, after merge: `/Hood-Hero-Lab/body.html`).
- Game GLB: `public/assets/models/characters/body-male-v1/body_male_v1.glb`.
- Editable sources: `art/source/hood-hero/body-male-v1/source/`.
- Pipeline scripts: `art/source/hood-hero/body-male-v1/pipeline/`.
- Deformation captures: `art/source/hood-hero/body-male-v1/previews/`.

## 1. Tools and licences (checked 2026-12-06)

| Tool | Version | Licence | What we ship from it |
| --- | --- | --- | --- |
| Blender (pip `bpy`) | 5.3 | GPL | nothing (the tool only) |
| MPFB (MakeHuman Plugin for Blender) | 2.0.18, `makehumancommunity/mpfb2` @ `3dd4b202ab5c2f1ac47e391d89302e0258ca3803` | code GPLv3; **assets CC0 1.0** | base mesh, targets and rig templates, all CC0. The MakeHuman team "makes no claim whatsoever" over exports, renders and saved files made with MPFB (`LICENSE.md` section D). |
| Rigify (bundled with Blender) | Blender 5.3 | GPL | the generated control rig, only in the editable `_rig.blend`. Its UI script is stripped from the game `.blend` and the GLB. |
| EL4CTEO blender-skills | pinned per `docs/CHARACTER_PIPELINE.md` | not re-checked | **not used for this body.** Its scripts target the Meshy-mesh pipeline (cleanup, auto-rig, retarget); MPFB and Rigify replace those steps here. It stays the tool for the Meshy pipeline. |

No paid tools and no subscriptions. MPFB's manifest asks for Blender 4.2 or newer. It installs and runs headless on Blender 5.3 as a user extension (`pipeline/mpfb_boot.py`), with no patches needed.

| Meshy text-to-motion (prime) | `meshy-cli` 0.4.0, generated 2026-12-07 on the owner's Meshy account (10 credits a clip) | generated for the owner under Meshy's terms of service | Idle and the four standing fidgets, retargeted (§16) |
| 100STYLE motion capture dataset | Zenodo record 8127870 (`Neutral_FW.bvh`, `Neutral_FR.bvh`, `Frame_Cuts.csv`) | **CC BY 4.0** (credit required) | the Walk and Jog clips, retargeted (§11) |

**Network note:** at first this container reached GitHub only, so every validation clip was keyed by hand on the Rigify controls (see §5). On 2026-12-06 the owner allowed `zenodo.org`, and Walk and Jog now come from 100STYLE motion capture (§11).

**Credit (required wherever these clips ship):** motion capture from the 100STYLE dataset, Ian Mason, Sebastian Starke and Taku Komura, "Real-Time Style Modelling of Human Locomotion via Feature-Wise Transformations and Local Motion Phases" (2022), https://doi.org/10.1145/3522618, data https://doi.org/10.5281/zenodo.8127870, licensed CC BY 4.0. Retargeted and trimmed to loops for this body. `body.html` shows the credit.

## 2. The body

MPFB macros: male 1.0, age 0.5 (about 25 years), muscle 0.55, weight 0.42, height 0.545, proportions 0.5 (regular), African 1.0. These were revised on 2026-12-06 after a scale check in the city (§9). The first build (height 0.45, muscle 0.65, proportions 1.0) was 6 cm shorter than the MC and broader in the shoulders than the clothed cast.

| | |
| --- | --- |
| Height | 1.852 m at rest (crown), **1.84 m standing in Idle**; feet on Z = 0 (lowest vertex −0.2 cm). Canon: the protagonist is "tall and slim", 1.83 m. |
| Mesh | one body mesh, 13,380 vertices (14,517 after UV seams in the GLB), 26,756 triangles |
| Separate parts | none attached. No hair, eyebrows, eyes, teeth, clothes or accessories; the MPFB helper geometry is masked out and deleted. |
| Material | one untextured clay material (`BodyClay`); no images in the GLB |
| UVs | MPFB default UV layout, kept for the future skin |
| Rest pose | MPFB A-pose. Arms are about 45° down from horizontal and the **elbows are bent 46° forward at rest**: animation tools must not assume a straight-arm T-pose. |

## 3. Game skeleton (`GameRig`)

82 bones, all deforming and all named in `snake_case` with `_l` / `_r` sides. One `root` bone on the floor; no IK, control, mechanism or widget bones. Rest pose = the A-pose above.

```
root
└ pelvis
  ├ spine_01 ─ spine_02 ─ spine_03
  │   ├ neck_01 ─ neck_02 ─ head
  │   └ clavicle_l/r ─ upperarm ─ upperarm_twist ─ lowerarm ─ lowerarm_twist ─ hand
  │        ├ shoulder_helper                        └ metacarpal_01..04 ─ index/middle/ring/pinky_01..03
  │        └ (upperarm_twist) elbow_helper              (metacarpal_01) thumb_01..03
  ├ pelvis_side_l/r
  ├ hip_helper_l/r ─ hip_helper_front
  └ thigh_l/r ─ thigh_twist ─ calf ─ calf_twist ─ foot ─ ball
                 └ knee_helper
```

| Group | Bones | Notes |
| --- | --- | --- |
| Spine | pelvis, spine_01–03, neck_01–02, head | `head` also carries the face weights; no face bones (no facial animation in v1) |
| Arms (each side) | clavicle, upperarm, upperarm_twist, lowerarm, lowerarm_twist, hand | the twist bones spread forearm and upper-arm roll over two segments |
| Hands (each side) | 4 metacarpals, 3 joints each for index, middle, ring, pinky and thumb | |
| Legs (each side) | thigh, thigh_twist, calf, calf_twist, foot, ball | toes merged into `ball` |
| Volume helpers | shoulder_helper, elbow_helper, knee_helper, hip_helper, hip_helper_front, pelvis_side | MPFB corrective bones. Their motion is baked into every clip and the leaf helpers keep their **scale** keys; an engine that drops bone scale loses some knee/hip volume |

Units: metres. Blender axes: up +Z, forward −Y, character's left +X. In glTF/Three.js: **up +Y, the character faces +Z, left is +X.** The `pelvis` sits 0.902 m up at rest; head joint 1.698 m.

The full bone table (parent, rest head position, length) is printed by `pipeline/step2_gamerig.py` as JSON on its `STEP2` line.

## 4. Export spec

- File: one GLB with `GameRig` (skin, 82 joints) and `BodyGame` (one skinned mesh). Nothing else: no Rigify rig, controls, widgets, cameras or lights.
- Skinning: linear blend, **at most 4 influences** per vertex, normalised. No B-bones (Rigify's 10-segment B-bones are set to 1 before weights are transferred, so Blender and Three.js deform identically). No preserve-volume, no shape keys.
- Animation: 20 clips (actions mode), with translation and rotation on every bone, and scale on the leaf helpers only. Clips are sampled at 30 fps, except the fast ones (Run, RunWeaponLow, Sprint and the urban Walk 4 times a frame, Jump twice), as linear keys: three.js interpolates joint angles in a straight line between samples, and at 30 fps a fast knee let the planted foot sink up to 2 cm between frames (§13). Locomotion clips play **in place**: the game moves the character (§6), and `root` never moves.
- Compression: meshopt geometry and animation with quantization (`pipeline/compress.mjs`), 2.23 MB (5.2 MB raw). Animation is **not** resampled and keys are **not** dropped: Blender's "optimise animation size" did both and moved the feet by up to 1 cm between samples. Loaders need the Meshopt decoder (as every Lab character already does). No textures, so no KTX2.

| Clip | Length | What it validates |
| --- | --- | --- |
| Idle | 7.97 s loop, **generated** (Meshy, §16) | standing at ease: breathing, slow weight shifts, loose arms and hands; the city's player idle |
| IdleLookAround | 5.97 s, generated (§16) | standing fidget: glances left, then right, then back |
| IdleRubHead | 4.97 s, generated (§16) | standing fidget: rubs the back of his head |
| IdlePhone | 7.97 s, generated (§16) | standing fidget: looks down at a phone in the left hand and scrolls with the right thumb (no phone prop yet) |
| IdlePockets | 6.97 s, generated (§16) | standing fidget: hands into the front pockets, a stance shift, hands out |
| Walk | 1.13 s loop, 1.58 m/s, **confident urban walk** from the owner's video reference (§15); waiting for owner review | the city walk |
| WalkStroll | 1.40 s loop, 0.83 m/s, **motion capture** (100STYLE neutral; the previous Walk) | a slow stroll, for NPCs |
| Jog | 0.80 s loop, 1.90 m/s, **motion capture** (100STYLE) | jogging, flight phase |
| Run | 0.67 s loop, 4.2 m/s, hand-keyed after the owner's reference (§12) | running at game speed |
| Sprint | 0.67 s loop, 6.2 m/s | sprinting |
| RunWeaponLow | 0.67 s loop, 4.2 m/s, after the owner's reference (§12) | run with a pistol carried low, muzzle down |
| TurnLeft / TurnRight | 1.67 s | stepping round 90° on the spot |
| Squat | 2.67 s | full squat and recovery |
| Jump | 2.53 s | preparation, extension, flight, landing |
| HeadNeck | 5.00 s | head and neck turn, nod and tilt on their own |
| Arms | 6.67 s | each arm on its own: forward, back, overhead, deep elbow bend, upper-arm twist, shrug, raised high |
| HipKnee | 6.00 s | high knee, heel to seat, hip extension, abduction |
| AimRaised | 2.00 s, after the owner's reference (§12) | two-hand aim at eye level, support hand cupped |
| AimOneHand | 2.00 s, after the owner's references (§13) | one-hand street aim: side-on, gun arm straight out, free fist at the gun-side shoulder |

## 5. Verification (what was checked and how)

| Check | Result | How |
| --- | --- | --- |
| Skeleton integrity | 82 joints, 20 clips, every track binds | Three.js `PropertyBinding.findNode` on every channel (`tests/body-preview.spec.ts`) |
| Scale | 1.85 m tall in Three.js (1.84 m standing) | bounding box after load; cast comparison in §9 |
| Orientation | faces +Z, up +Y | test page plus captures |
| Feet on the floor | lowest vertex −0.2 to −0.1 cm in every standing frame of every clip; foot joints never below rest once a cross-fade has finished (during one: within 3 cm, see §7) | Blender: lowest skinned vertex every 2nd frame. Three.js: lowest foot joint vs rest, checked per clip by the e2e |
| Bake fidelity | baked GameRig matches the Rigify-driven GameRig frame for frame | side-by-side renders |
| Weights | 0 unweighted vertices; max 4 influences | `step2_gamerig.py` |
| Smooth transitions | 0.3 s cross-fade between any two clips, with ground speed eased on the same curve | test page |
| Independent layers | a head/neck look-around and a two-arm aim, each layered over any clip | test page; the head-turn bug found and fixed (§7) |
| iPhone viewport | 390 × 844, every button at least 44 px, readout clear of the controls | e2e (`chromium-mobile`, iPhone 13) |
| Browser tests | `tests/body-preview.spec.ts` passes on chromium-mobile | `npx playwright test tests/body-preview.spec.ts`. The webkit-mobile project cannot launch in this container (it runs the Chromium binary as root); the existing combat test fails the same way here. |

## 6. Using it in the game

- Locomotion clips are in place: move the character at the authored speed, or scale the clip's playback rate by `groundSpeed / authoredSpeed` (the same scheme as `avatar.ts`).
- Upper-body layers: write head/neck or arm rotations **after** `mixer.update()`, and put each layered bone back to its clip value **before** the next update. Three.js only rewrites a bone when its sampled value changes, so a layer on a held pose would otherwise pile up. `src/strip/bodyPreview.ts` (`restoreClipPose` / `applyLayers`) shows the pattern.
- The body is not wired into `strip.html`, the avatar registry or gameplay. Nothing in combat or the game rules changed.

## 7. Defects found, fixes, and what is still limited

**Fixed during this milestone**

1. **Arms held out in front in every clip.** MPFB's rest arms point forward with the elbow bent 46°. Upper arms are now aimed with body-frame direction targets, and authored elbow values are the true bend (the rest bend is subtracted).
2. **Feet 1.4 cm under the floor after baking.** Rigify's stretch bones carry up to 5% scale, which the bake was dropping in a way that moved the children. Scale is now stripped from parent matrices before locals are computed, so every child keeps its exact world position. Helper leaf bones keep their scale for volume.
3. **Deep elbow bend pushed the hands into the face.** The pose was adjusted.
4. **Raised aim did not read as a two-hand grip.** The support hand was 13 cm behind the gun hand; now the hands meet.
5. **Run and weapon-low run knees too high** (high-knee drill look). Swing-foot lift lowered from 0.36 to 0.27 m; sprint lowered from 0.46 to 0.40 m.
6. **Head-look layer rolled and spun the head on still clips** (test page only). Fixed with the restore-before-update pattern above.
7. **Clavicles were parented to the neck.** Now on `spine_03`.
8. **Feet dipped about 1 cm between keyframes in Three.js.** The glTF exporter's animation-size optimisation dropped keys. It is off; meshopt compression keeps the size down instead.
9. **Switching between gaits dropped the body by 6 cm.** The new clip started at frame 1 while the old one was mid-stride. The test page now carries the stride phase across, as the game avatar does.

**Known limitations (honest list)**

- **Run, Sprint and RunWeaponLow are still hand-keyed.** Walk and Jog are motion capture (§11), but 100STYLE has no run at game speed. The hand-keyed runs are stiffer than the target, with the knee drive on the high side.
- **Neck crease at the full head turn** (35° neck plus 35° head, about 70° in total): a small fold under the jaw on the turning side. Fine up to about 50°.
- **Cross-fades between unlike poses dip a foot briefly.** For example, Jump to Run over 0.3 s puts a foot joint up to about 1.5 cm low for a moment, because the blend is joint rotations with no foot IK. The clips themselves are clean. In the game, use foot IK or a shorter fade for such pairs.
- **Linear skinning only.** Shoulders raised overhead and elbows bent past 120° lose a little volume, as any 4-influence linear-skinned body does. The MPFB helpers keep it within reason; no candy-wrapper twist was seen in the forearm or upper arm.
- **No face rig.** The fingers curl in the weapon clips and move in the generated idle clips (§16); no other hand poses were authored.
- **Foot contact is checked on the joints and the lowest vertex, not per-toe.** The `ball` joint carries all five toes.
- **One body only** (when this document was written). NPC and female bodies are now authorised (`AGENTS.md` 00J, `NPC_BODY_LIBRARY.md`).

**Not claimed:** this is not a production-ready character. It is a foundation that passed the checks above and needs the owner's eyes on `body.html` and the captures.

## 9. Scale check against the city and the cast (2026-12-06)

The owner asked for a check that the body is not too short or wide next to the world and the game characters. `scripts/measure-body.mjs` measures each GLB at the height the city scales it to, in its own standing clip. The comparison is with the arms hanging, so A-pose and T-pose rest poses don't distort widths. A lineup was also rendered on the sidewalk outside Lil Jay's Market in the live Reservoir (`previews/00_city_lineup.png`, `previews/00_city_old_vs_new.png`).

| Model | Standing height | Shoulders (across the deltoids) | Shoulders ÷ height | Notes |
| --- | --- | --- | --- | --- |
| **Body v1, revised** | **1.84 m** | **0.51 m nude** | **0.28** | about 0.54 m once clothed |
| Body v1, first build | 1.76 m | 0.57 m nude | 0.32 | too short for the MC, and broader than the clothed cast |
| MC (protagonist, clothed) | 1.82 m | 0.54 m | 0.30 | canon 1.83 m, "tall and slim" |
| Quanny (clothed) | 1.87 m | 0.53 m | 0.28 | |
| Mega (clothed) | 1.85 m | 0.65 m | 0.35 | heavy build |
| Mr. Lewis (clothed) | 1.76 m | 0.58 m | 0.33 | |
| Flacco (clothed) | 1.75 m | 0.55 m | 0.31 | |

Result: the revised body stands at the MC's height, level with Mega and just under Quanny, and taller than Mr. Lewis and Flacco. His shoulders sit within the cast's range once clothes are allowed for: slimmer than Mega and Mr. Lewis, close to the MC and Quanny. The change came from MPFB's own sliders (height, and proportions 0.5 instead of the idealised 1.0), with no shape targets. The skeleton naming, the bone count and the clips are unchanged. The idle stance now sinks 1 cm instead of 2.5 cm.

To walk him through the city as the player (developer comparison only, nothing saved): `strip.html?sandbox&avatar=body-v1`.

## 11. Motion capture: Walk and Jog from 100STYLE (2026-12-06)

`pipeline/step3m_mocap.py` runs between steps 3 and 4. It replaces the hand-keyed Walk and adds Jog.

1. **Pick the stride.** The takes wander around a small capture area. The script cuts each take (inside its `Frame_Cuts.csv` range) at every left heel-strike. It scores each stride on straightness, loop closure (end pose against start pose) and closeness to the game's speed, then takes the best. Walk: frames 3012–3095 of `Neutral_FW` (77 candidates). Jog: frames 499–546 of `Neutral_FR` (70 candidates).
2. **Retarget onto the Rigify FK controls.** Spine, neck, head, clavicles, hands and feet take the source bone's world rotation, after each target bone is swung to point where its source bone points at rest. (The source rests in a T-pose, this body in an A-pose.) Arms and legs are set from joint positions instead: each upper and lower bone points along the source's joint-to-joint line, and is rolled so its elbow or knee hinge lies on the source's bend plane. The legs bake on FK (the action's `leg_fk` flag; step 4 sets Rigify's IK/FK switch per clip). Step 4 also starts every clip from the rest pose, so no clip inherits another's unkeyed channels.
3. **Root.** Turned to travel along −Y, the forward travel removed (in place), hip motion scaled by hip height (×1.013). Then one constant height shift so the lowest point of the body over the loop sits on the floor.
4. **Loop.** The leftover end-to-start difference is spread over the cycle, then resampled to 30 fps.

**Checks.** Lowest vertex over the loop is 0.0 to 3.1 cm for Walk and 0.1 to 6.2 cm for Jog (flight phase). The body never goes under the floor. `tests/body-preview.spec.ts` passes with the foot-height checks. Captures: `previews/09_mocap_walk_jog.png`. The source skeleton for the same jog stride: `previews/09b_100style_source_jog.png`. (`03_walk_run_sprint.png` still shows the old hand-keyed walk.)

**What the captures can't give us:**
- **Speeds.** 100STYLE's neutral walk is a stroll at about 0.8 m/s (the whole take). Its "forward run" is a jog that peaks at 1.9 m/s. The game walks at up to 1.6 m/s and runs at 4.2 m/s. So the mocap run became **Jog**, and Run stays hand-keyed. In the city (`strip.html?avatar=body-v1`) the walk is authored at 0.83 m/s, so a full-tilt walk plays it about 1.9× fast. The feet stay planted, but the step rate is hurried.
- **The jog's style.** The actor jogs compactly: elbows tight, hands crossing in front of the chest, head forward. The fit is faithful to the capture (compare `09b`), but it is not an athletic run.
- Production running needs a capture at game speed. Options are in `docs/questions/BODY_FOUNDATION_V1.md` §2.

## 12. Reference pass: run, weapon-low run and two-hand aim (2026-12-06)

The owner supplied two references. One is a short clip of a third-person run with a pistol held low. The other is a film still of a two-hand aim. Both were used **for posture only**. Neither is stored in the repository, nothing was traced frame by frame, and no likeness was taken. What was read from them, and how it was built:

- **Run (all running clips share it):**
  - torso upright (5° lean, down from 9°) and head up;
  - pelvis higher through stance;
  - arm pump with the elbow near 85° and the hands in loose fists at chest height;
  - heels kicked up behind (`heel_kick`) before the knee comes through.
- **Run, weapon low:** the gun arm hangs almost straight beside the thigh, with the muzzle down along the forearm and the thumb side forward. It barely swings; the free arm pumps.
- **Aim raised (two hands):**
  - gun at eye level just right of centre, arms long with soft elbows;
  - slide up, support hand cupped under the gun hand;
  - torso upright and square, head level behind the gun.

The hands are placed with a two-bone **reach** solver in `step3_anims.py`. A pose gives the wrist position, the elbow direction, where the hand points and its roll; the solver sets the FK controls. On this rig, +Z on either hand is the thumb side, the right palm is −X and the left palm is +X. Review renders and `body.html` show a **stand-in pistol** (two boxes) for these clips. It is not a game prop. Captures: `previews/10_reference_aim_2h.png` and `previews/11_reference_run_weapon_low.png`.

**Defects found and fixed on the way:**
- **The mocap step had voided every hand-keyed elbow and wrist.** `step3m_mocap.py` switched the forearm and hand controls to quaternions, and a bone has one rotation mode for all clips. So the hand-keyed clips' Euler keys were ignored: arms stayed straight at the elbow in Arms, Squat, the runs and the aim. This shipped in d7d8b6f. The step now keys each control in its own mode.
- **`body.html` measured the floor wrong since it was first written.** It took the rest pose from `skeleton.pose()`, which leaves out the model root's transform, so foot heights came out about 99 cm high, and the test's foot check could never fail. The page now uses the bones' own rest transforms. The test checks the **skin** (the lowest foot and shin vertex) against the standing body's lowest point, and asserts that the rest reference is sane. The real check then found a 6 mm toe dip at toe-off in the runs: the foot now lifts a few millimetres as the heel rolls.

**Next:** the one-hand aim, built in §13.

## 13. Reference pass: one-hand aim (2026-12-06)

The owner supplied real security-camera clips of the untrained one-hand street stance. They were used **for posture only**: they are not stored in the repository, nothing was traced, and no likeness was taken. `AimOneHand` is a held clip (60 frames, like `AimRaised`): a raise from standing over 18 frames, then the hold with a slow breath.

- **What was read from the references, and how it was built** (`ONE_HAND` in `step3_anims.py` holds every value):
  - **Torso side-on:** the shoulder line is turned 67° from square (torso 48°, chest 20° more). The chest leans 11° away from the line of fire and 7° back.
  - **Gun arm:** the wrist is at 95% of the arm's reach, straight out along the aim line at shoulder height, 3° down. The slide is up and the thumb is on top. The gun shoulder is lifted a little.
  - **Free arm:** the wrist is 15 cm in front of and 10 cm below the gun-side shoulder, placed from the posed chest. The elbow is down by the ribs, the forearm crosses the chest, and the fist is closed with the palm toward the chest.
  - **Head:** turned back 64° through the neck and head, so it looks along the gun arm.
  - **Legs:** wide and loose, 61 cm between the feet, with the gun-side foot ahead and the knees soft (pelvis 7 cm down).
  - **Aim direction:** straight ahead (−Y), as in every clip. The game turns the character to face what it aims at.
- **Checks:**
  - The lowest skin over the clip is −0.19 cm, the same as standing (Blender, every frame).
  - It binds and plays in `body.html`; `tests/body-preview.spec.ts` covers it.
  - Captures: `previews/12_reference_aim_1h.png`. Top row: front, side, three-quarter and back. Bottom row: mid-raise, the free fist from two sides, and the gun hand.
- **Built incrementally:** `step3_anims.py --only AimOneHand` added the clip to the committed rig file, then step 4 re-baked. The other 14 clips and the mesh in the new GLB are bit-identical to the previous GLB (compared channel by channel after compression).

**Defects found and fixed on the way:**
- **The reach solver read the wrong frame's body.** Before each solve, `key()` updated the depsgraph, which re-applies the action at the scene's frame, and that was never the frame being keyed. So the solver read the standing torso and chest. In this clip the whole gun arm came out turned 67°, with the chest. `key()` now moves to its frame first.
- **Finger masters bend only the base knuckle.** On Rigify fingers the middle and end joints are curled by the `.02` and `.03` controls, which were never keyed. Every "closed" hand was therefore an L shape with straight fingers. `grip()` now curls all three joints. `AimOneHand` uses it for the gun hand and the fist.
- **Applied to the reviewed clips on 2026-12-06 (owner approved).** `AimRaised`, `RunWeaponLow`, `Run`, `Sprint` and `Jump` were rebuilt with `--only`:
  - **Closed hands:** the gun hands share `gun_hand()`, the 2H support hand is cupped round the gun hand, and the running fists are closed.
  - **2H hand placement:** `AimRaised`'s wrist target had been written against the rest-pose eye height. The solver bug made it come out right, so with the bug fixed the target is re-aimed at the reviewed pose (the gun hand is within 1 mm of it, the support hand within 6 mm).
  - **Weapon-low hand:** `RunWeaponLow`'s gun hand moves by at most 1.3 cm and now keeps its authored angle through the stride (before, it twisted by up to 14°).
  - **Toe dip:** the toes dipped into the floor between baked frames, by up to 20 mm in Sprint, 6 mm in the runs and 5 mm in Jump. The rig's own motion never dips (checked in Blender at quarter frames). The cause was the 30 fps sampling, so the fast clips are now baked denser (see §4). Every clip, stepped at 120 samples a second in `body.html`, now stays within 1.3 mm of the standing floor level.
  - **Untouched:** the other clips match the previous GLB to within 1e-6.
  - **Exporter change:** keys are now exported as written (`export_force_sampling` off), which also drops the constant scale tracks on bones that never scale.
  - **Test:** `tests/body-preview.spec.ts` now sweeps every clip this way, instead of relying on whichever frames happen to be drawn.
  - **Captures:** `previews/10_reference_aim_2h.png` and `previews/11_reference_run_weapon_low.png` are re-rendered.

## 14. Aiming, weapon carry and movement (owner direction, 2026-12-06)

Every rule here applies to the player and to NPCs.

- **Two separate aim stances, kept apart on purpose.** `AimRaised` (two hands, square-on) and `AimOneHand` (one hand, side-on street stance) vary how characters shoot, so that not everyone uses the same two-hand aim. Neither replaces the other. More variants can join them (for example a canted grip).
  - Who uses which stance is character data or canon (Codex's records, or the owner and Vesper), not a renderer choice.
- **Movement stays free while aiming.** An aiming character can still move in any direction (forward, back and sideways) with a **slight reduction in speed: 80%** of normal speed in every direction (owner decision 2026-12-06).
- **Lowered weapon means full mobility.** Dropping into the one-arm weapon-low carry (`RunWeaponLow`'s arm) returns the character to full walk, jog and run speed.
- **What this means for animation:**
  - **The aim is a layer, not a whole-body clip.** The legs come from the locomotion clip and the arms and chest from the aim pose. `body.html`'s "Arms aim" toggle is a first sketch of that layer.
  - **Weapon-low is a layer too:** the carry arm over Idle, Walk, Jog and Run.
  - **Moving while aimed needs leg clips for every direction:** strafe left and right, and a backpedal, so the feet don't slide when the character moves sideways or backwards.
  - **The one-hand stance turns the chest side-on.** While moving, the hips follow the direction of travel and the chest stays on the target.
- **Ownership:** speed is movement, not a combat rule (`docs/CCJ_01_INTEGRATION.md` leaves movement to the host). Claude applies it in the player controller. Gemini applies it in NPC locomotion. Whether moving lowers aim quality is a combat question for Codex, and is not decided here.
- **Not built yet:** the layers, the strafe and backpedal clips and the moving one-hand aim are planned, waiting for the owner's OK on the held stances.

## 15. Confident urban walk from the owner's video reference (2026-12-07)

The owner judged the 100STYLE walk "slouched, like they are sad" and asked for a confident urban walk. The owner supplied four reference videos, and Claude chose the cleanest one to measure. The data and the reasons are in `art/reference/motion/README.md`.

- **Source:** the male grid reference, with side and front views in sync. The female grid reference is saved frame by frame for a future female body; it is not used on this one.
- **Feel:** the owner's street-walk video, used by eye for the urban style.
- **Old walk:** the 100STYLE walk is kept as `WalkStroll`.

**How (`pipeline/step3v_video_walk.py`, after step 3m, before step 4):**

1. **Track.** MediaPipe Pose tracks both views of the reference (33 landmarks a frame).
2. **One stride.** The walker's near (right) side is measured. The far side is the near side mirrored and shifted half a cycle. The stride closing best is fitted with a 6-harmonic periodic curve (`art/reference/motion/tools/`).
3. **Fit to the body.** Every point is scaled to this body's hip height.
   - Arms and legs point along the reference's joint-to-joint lines, rolled onto the measured elbow and knee bend planes (as step 3m does).
   - The pelvis takes yaw from the hip line, and roll and sway from the front view.
   - The chest takes yaw and roll from the shoulder line.
   - The feet follow the heel-to-toe line, and the toes bend when the heel is up on a planted toe tip.
4. **Timing from the feet, not the video clock.** The reference is slow motion. The period is set so the planted foot travels at the target speed, then checked on the posed body and retimed once.
   - **Result:** 1.58 m/s. The city walks at 1.6 m/s, so the feet don't slide at full walk speed.
5. **Urban style layer** (`STYLES["urban"]`, every value named in the script):
   - **Posture:** a slight forward carriage over the rest spine (which already curves back), the clavicles back and down for an open chest, and the chin up.
   - **Upper-body motion:** more shoulder roll (1.8×, plus 5°). The arms swing from the shoulder at 70% of the reference's swing, with under half its elbow pump over a relaxed 12° bend, carried 6° wide. The reference pumps its arms like a power walk.
   - **Stance:** ankles 10 cm either side of the line of travel, toes out 7°.
   - **Bounce and hands:** 80% of the reference's bounce, and loose hands.
6. **Ground lock.** At every quarter frame the body is raised or lowered so its lowest point is on the floor; a walk always has a foot down. Keys go in at quarter frames, linear, and are baked 4 times a frame.

**Defects found and fixed on the way, each with a check:**
- **Feet on the centre line.** In the front view the rear leg hides behind the front one, and the tracker put it near the centre line, so each foot swung 20 cm sideways and landed on the line. Leg width now comes from the frames where each foot is forward and visible. The step's `leg_x_cm` output reports it.
- **Too wide.** The forward foot is nearer the front camera and reads too wide. The step width is normalised.
- **Leaning back.** The reference's landmark lean, stacked on the rig's own rest lean, leaned the trunk back about 10°. The body now keeps its own rest posture and takes only the reference's change in lean.
- **Legs on IK in renders.** `render_views.py` now drives the legs on FK for motion clips, as step 4 bakes them; before, it rendered them on IK.
- **Starting foot.** The walk starts on the left heel strike, like Run, because the city syncs walk and run by phase.

**Checks:**
- **Floor:** the lowest vertex over the loop is −2.4 to +3.4 mm in Blender. `tests/body-preview.spec.ts` (120 samples a second) passes.
- **Skeleton:** `check-skeleton.ts` passes.
- **Captures:** `previews/13_urban_walk.png`.

**Waiting for the owner's review:** the style values are a first pass. A reference for each change (arm carriage, bounce, lean) can tune them, or a different reference can be put through the same step.

## 16. Living idle and standing fidgets from Meshy text-to-motion (2026-12-07)

The owner: "The idle needs motion… Humans don't stand in place still. We breathe, adjust our weight, use our arms for balance or place them in our pockets, rub our heads… look at our phones", and asked to try generating the motions with Meshy and moving them onto our rig. The hand-keyed Idle held the arms out in a relaxed A-pose.

- **Generated:** six prime-mode clips, 60 credits in all (prompts in `pipeline/step3g_prompts.json`). Shipped: `Idle`, `IdleLookAround`, `IdleRubHead`, `IdlePhone`, `IdlePockets`. Dropped: a nose scratch, because raising the arm across the face tears the chest mesh (a skinning limit of the frozen body, not of the clip), and a first look-around that dropped into a crouch. It was regenerated with a calmer prompt (10 more credits; the account had 2,761 credits before).
- **Skeleton:** Meshy returns FBX on the SMPL-H skeleton (52 bones with fingers, T-pose rest, 30 fps). Every joint maps onto a Body V1 FK control, so no converter beyond the retarget was needed.

**How (`pipeline/step3g_meshy_motion.py`, after step 3v, before step 4):**
1. **Spine, neck, collars:** each control turns by the source bone's world rotation, after swinging its rest direction onto the source's joint-to-child direction. The FBX bone axes don't point at the child joints, so directions come from joint positions.
2. **Arms:** joint-to-joint lines rolled onto the elbow bend plane (as step 3m). This takes the arms from the A-pose rest to hanging naturally.
3. **Hands:** the source wrist rotation, after the forearm's rest swing (T-pose against A-pose). **Head and feet:** the source's world rotation alone.
4. **Fingers:** the curl of each joint, measured from the source's finger bends less its rest bend.
5. **Collars at half:** a full SMPL collar raise tears the body's shoulder skinning.
6. **Feet:**
   - **Leg IK:** two-bone IK onto the source ankle paths, scaled to this body's hip height. The pelvis height makes the legs extend as much as the source's do.
   - **Foot lock:** generated motion skates, 2–10 cm in these clips. Where a source foot is planted (slower than 0.15 m/s and near its lowest), its target is pinned at the plant's mean position, easing in and out over 0.2 s, and the foot is kept flat. Real steps (Pockets shifts its stance) still move.
   - **Floor:** wherever the body still dips into the floor, the pelvis and foot targets lift by that key's dip.
7. **Loop:** `Idle` loops (the end-against-start difference is spread over the clip). The fidgets start and end standing and crossfade.

**In the city (`avatar.ts`, presentation only):** `bodyMaleV1()` lists the four fidgets. After the player has stood still for 8–14 s, one plays (never the same twice running) and crossfades back to Idle; moving off ends it. `body.html` lists all five clips.

**Checks:**
- **Feet:** the planted feet stay within 1–2 mm (the right foot's heel lifts 2 cm in Idle's weight shift, as a real one does). The lowest vertex is +1.0 to +7.1 mm across the five clips in Blender, and `tests/body-preview.spec.ts` (120 samples a second) passes.
- **Skeleton:** `check-skeleton.ts` passes.
- **City test:** `tests/strip-walk.spec.ts` checks that a fidget starts while standing and settles back to idle.
- **Captures:** `previews/14_living_idle.png`.
- **Size:** the GLB is 3.78 MB, up from 2.45 MB (about 35 s of new motion, baked every frame).

**Limits:**
- **No phone prop:** `IdlePhone` holds an empty hand. A `prop_` bone under the left hand can carry one later.
- **Pockets on a bare body:** `IdlePockets` puts the hands at the front of the hips; check it with clothes on.
- **Left over:** some generated hand jitter. The clips are a first pass for the owner's review.

## 10. Rebuilding

See `docs/character-foundation/NEW_CHARACTER_PROCESS.md`.
