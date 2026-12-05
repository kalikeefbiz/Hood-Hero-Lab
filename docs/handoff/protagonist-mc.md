# Playable protagonist (MC): production notes

The player avatar in the walkable city is now one complete character, built from the owner-approved A-pose (`art/source/hood-hero/protagonist-mc/ref/mc-a-pose.png`). It replaces the Round 5 modular prototype as the default player. Round 5 still runs with `strip.html?avatar=round5`.

## Look

He's a young adult, tall and slim, with a light-brown complexion and a long curly ponytail. He wears an open black zip hoodie over a white tee, dark denim and white sneakers, with a chain and earrings. Clothes, hair and accessories are part of one mesh and one texture set. There is no wardrobe swapping on this model (see `docs/questions/MC_OUTFIT_SYSTEM.md`).

## Files

| What | Path |
| --- | --- |
| Runtime asset | `public/assets/models/characters/protagonist-mc/protagonist-mc.glb` |
| Approved reference | `art/source/hood-hero/protagonist-mc/ref/mc-a-pose.png` |
| Blender source (textures packed, all six actions on NLA tracks) | `art/source/hood-hero/protagonist-mc/source/protagonist-mc_source.blend` |
| Build report (clip timing, speeds, loop seams) | `art/source/hood-hero/protagonist-mc/build-report.json` |
| Pipeline scripts | `art/source/hood-hero/protagonist-mc/pipeline/` |
| Visual evidence | `art/source/hood-hero/protagonist-mc/previews/` |
| Avatar spec | `protagonistMC()` in `src/strip/player/avatar.ts` |

## Budgets

| | Value |
| --- | --- |
| Triangles | 60,000 (one mesh, one material, one skin) |
| File size | 6.1 MB (KTX2 textures, meshopt geometry and animation) |
| Textures | base colour 2048², normal 2048², metallic-roughness 1024² |
| Bones | 24 |
| Height | 1.83 m, feet on the ground at the origin, faces +Z |

For comparison, the Round 5 body plus one head and a three-piece outfit loads several GLBs and more draw calls. The MC is one draw call (plus its shadow).

## Rig

The rig is Meshy's auto-rig, with 24 bones:

- Spine: `Hips`, `Spine02`, `Spine01`, `Spine`, `neck`, `Head`, `head_end`, `headfront`
- Each side: `Shoulder`, `Arm`, `ForeArm`, `Hand`, `UpLeg`, `Leg`, `Foot`, `ToeBase`

The rest pose is the A-pose, and the hands have no finger bones.

## Clips

| Clip | Length | Use | Source |
| --- | --- | --- | --- |
| `Idle` | 13.97 s loop | Standing: breathing, weight shifts, small looks | Meshy animation library (idle variant C) |
| `Walk` | 1.03 s loop | Walking, authored at 1.45 m/s | Meshy rig's walk |
| `Run` | 0.77 s loop | Running, authored at 4.18 m/s, slight forward lean, right arm lower with reduced swing | Meshy text-to-motion (prompt below), retargeted |
| `Stop` | 1.87 s one-shot | Run-out: stride shortens, weight settles back, feet plant | Meshy text-to-motion, retargeted |
| `TurnL` / `TurnR` | 0.93 s / 1.10 s one-shot | Setting off from standing in a direction well behind you | Meshy library idle turns, yaw removed (the controller turns the body) |

### Blending and transitions

All blending happens in `Avatar.update`:

- **Idle → walk → run.** These blend by ground speed:
  - run weight = smoothstep(2.4, 3.8 m/s);
  - idle weight = 1 − smoothstep(0.08, 0.45 m/s);
  - walk takes the rest.
- **Shared stride phase.** Walk and Run both start on the left foot forward (`phase: "left"` at build time). They share one normalised phase (`phaseSync`), so the feet never cross mid-blend going walk → run → walk. Playback rate follows the player's actual speed, clamped (walk 0.6–1.5×, run 0.75–1.3×), so feet don't slide.
- **Stop.** Releasing the stick from a run plays `Stop` over the controller's run-out. The controller now carries about 0.4 s of momentum out of a run instead of 0.2 s. Pushing the stick again cancels it.
- **Turns.** Setting off from standing more than about 95° away from your facing plays `TurnL`/`TurnR` over 0.45 s. While moving, turning is procedural: the body yaw eases (rate 16), and the body leans into the turn by up to about 8.5°.
- **Loops.** Loop seams are exact (seam error 0 in the build report). Root motion is removed from every clip, and the controller moves the character.

### Prompts used (Meshy text-to-motion, prime)

- **Run:** "Man jogging forward in a straight line at a steady pace, about 4 meters per second. Torso leans forward 5-10 degrees. Full alternating strides, natural knee flexion, hip extension and ankle push-off, brief airborne phase. Subtle pelvis rotation, shoulder counter-rotation, natural vertical bounce. Left arm swings in opposition; right arm lower by the hip with reduced swing, elbow bent."
- **Stop:** "Forward run decelerating to a standing stop. Stride shortens over two to three steps, torso shifts slightly back, knees flex to absorb momentum. Lead foot plants firmly, trailing foot steps into a balanced shoulder-width stance. Pelvis settles, spine returns upright, arm swing fades out. Ends with subtle balance settling, both feet planted. No snapping or sliding."

The owner's sprint, idle and walk prompts were not generated. Here is why each was dropped:

- **Idle:** the library idle already breathes and shifts weight.
- **Walk:** the rig's walk reads well.
- **Sprint:** the game has no third speed tier yet.

They remain an option if playtesting asks for them.

## Pipeline (reproducible)

1. **Mesh.** Meshy image-to-3d from the reference (task `01a24451-78c0-7187-98dc-c4a421a23dc4`).
2. **Game weight.** `pipeline/reduce.py raw.glb mc_step2.glb 1.83 60000 1.0 0.45`
   - Merges split seams and decimates to 60k triangles. The face and hands are partly protected (head weight 0.45).
   - Scales to 1.83 m and grounds the feet.
   - Raises the roughness of the dark cloth to 0.9, so the hoodie and denim don't look wet.
3. **Rig.** Meshy rigging on the step-2 mesh (task `01a2445e-b480-768f-9804-dbb4f750ead8`). It also returns `walking.glb` and `running.glb`.
4. **Library animations.** Meshy animate, one action per task: 11 tasks, listed under "Credits".
5. **Prompt animations.** Meshy text-to-motion returns an SMPL-H FBX with a T-pose rest. `pipeline/retarget_smpl.py rigged.glb motion.fbx jog2_rt.glb Jog` retargets it onto the Meshy rig. Each bone takes the source bone's world rotation change, swing-aligned per bone, so the T-pose source drives the A-pose target. Hips travel is scaled by height.
6. **Assemble.** `pipeline/build_mc.py pipeline/build-config.json`. It:
   - samples every clip at 30 fps;
   - optionally windows it and extracts the cleanest cycle;
   - removes root motion and the yaw of the turns;
   - phase-aligns the loops and makes their seams exact;
   - reports speeds;
   - writes the NLA tracks, the raw GLB and the source `.blend`.

   Config paths are relative to the config file; put the inputs in `art/source/hood-hero/protagonist-mc/work/`, which git ignores.
7. **Compress.** `node art/source/hood-hero/quanny/pipeline/compress.mjs protagonist-mc_raw.glb protagonist-mc.glb 2048` produces KTX2 textures and meshopt geometry, keeping the PBR channels.

Blender is Blender 5.3 as the pip `bpy` module. `pipeline/blender` is a minimal `blender` CLI shim on top of it, so the pinned EL4CTEO/blender-skills scripts (MIT) run headless the same way.

**Review tools:**

- `scripts/render-clips.mjs` renders frame strips or video frames with the city lighting.
- `scripts/review-character.mjs` produces turnaround sheets.

**Verified:** rebuilding from `pipeline/build-config.json` reproduced `build-report.json` exactly.

## Credits (Meshy)

The owner approved 159 credits; 98 were spent.

| Task | Credits |
| --- | --- |
| image-to-3d `01a24451-78c0-7187-98dc-c4a421a23dc4` | 30 |
| rigging `01a2445e-b480-768f-9804-dbb4f750ead8` | 5 |
| 11 × animate (3 each). Idle A, B, C; run-to-walk; sprint stop; idle turn L/R; walk turn L/R; run turn L/R (`01a24463-2b3b…`, `-2f6f…`, `-33ad…`, `-3734…`, `-3b1a…`, `-3eca…`, `-4295…`, `-467b…`, `-4a64…`, `-4e3e…`, `-51ed…`) | 33 |
| 3 × text-to-motion prime (10 each). Jog v1 `01a24468-3ed0…` came out jogging in place and was rejected; Stop `01a24468-493c…`; Jog v2 `01a2446b-7c6b…` | 30 |

Six of the paid library clips are not used:

- **Idle A and B:** a look-back fidget and an arm held out.
- **Run-to-walk:** blending covers it.
- **Sprint stop:** a theatrical skid.
- **Walk and run turns:** they assume a fixed 90° turn, which fights free stick steering, so the procedural lean replaced them.

## Performance

- **Measured:** headless Chromium with software WebGL. Same scene and camera, iPhone 13 viewport:
  - MC: 2.6 fps;
  - Round 5: 2.8 fps.

  Software rendering is CPU-bound, so the numbers only show that the swap adds no measurable cost. The in-game captures show 20 fps under the screenshot harness.
- **Not measured:** a real iPhone. The cost is one skinned mesh of 60k triangles with 24 bones, one material and about 8 MB of GPU texture memory (2K KTX2). That is within what the Reservoir's other characters already use. If a device check shows strain, the first lever is 1K textures (a 1K build was 3.4 MB).

## Defects and limits

- **Skin.** The skin reads a little lighter than the reference under the warm morning sun. The base colour is already warmed (`skinWarm`); a texture pass can push it further.
- **Hair.** The front of the hair has a few stiff twists, and the hair is part of the mesh with no secondary motion.
- **Hands.** No finger bones, so the hands stay in one relaxed pose.
- **Colour under the sun.** In warm daylight the black hoodie and dark denim read charcoal-brown. They read correctly at night and in shade.
- **Turns.** The turn one-shots play only when setting off from standing. Sharp turns while moving use the lean.
- **Stop timing.** The stop plays over a fixed 1.5 s. A very short run (released within 0.35 s of reaching run speed) still triggers it.
- **Wardrobe.** Gameplay's wardrobe state is not drawn on this model.
