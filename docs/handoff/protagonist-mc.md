# Playable protagonist (MC): production notes

> **Update 2026-12-08:** the playable MC is now the likeness MC on the canonical skeleton (`art/source/hood-hero/protagonist-mc/likeness-v1/`; its README has the pipeline, checks and known issues). It is at `public/assets/models/characters/protagonist-mc/protagonist-mc.glb`. The model described below, the 5 December MC, moved to `protagonist-mc-2026-12-05.glb` (`protagonistMCDec5()`, `strip.html?avatar=mc-dec5`). Its notes stay as its record.

The player avatar in the walkable city is now one complete character, built from the owner-approved A-pose (`art/source/hood-hero/protagonist-mc/ref/mc-a-pose.png`). It replaces the Round 5 modular prototype as the default player. Round 5 still runs with `strip.html?avatar=round5`.

## Look

He's a young adult, tall and slim, with a light-brown complexion and a long curly ponytail. He wears an open black zip hoodie over a white tee, dark denim and white sneakers, with a chain and earrings. Clothes, hair and accessories are part of one mesh and one texture set. There is no wardrobe swapping on this model (see `docs/questions/MC_OUTFIT_SYSTEM.md`).

## Files

| What | Path |
| --- | --- |
| Runtime asset | `public/assets/models/characters/protagonist-mc/protagonist-mc.glb` |
| Approved reference | `art/source/hood-hero/protagonist-mc/ref/mc-a-pose.png` |
| Blender source (textures packed, every clip on NLA tracks, Law-19 parented to the hand) | `art/source/hood-hero/protagonist-mc/source/protagonist-mc_source.blend` |
| Build report (clip timing, speeds, loop seams, waistband moments) | `art/source/hood-hero/protagonist-mc/build-report.json` |
| Pipeline scripts | `art/source/hood-hero/protagonist-mc/pipeline/` |
| Visual evidence | `art/source/hood-hero/protagonist-mc/previews/` |
| Law-19 prop (Meshy, prepared) | `art/source/hood-hero/protagonist-mc/props/law19.glb` |
| Avatar spec | `protagonistMC()` in `src/strip/player/avatar.ts` |

## Budgets

| | Value |
| --- | --- |
| Triangles | 60,000 body (one skinned mesh, one material) plus the Law-19, 4,092 (rigid, on `RightHand`, own 512² material) |
| File size | 6.8 MB (KTX2 textures, meshopt geometry and animation) |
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
| `Run` | 0.77 s loop | Running, authored at 4.18 m/s, forward lean, full arm swing, bounce | Meshy text-to-motion (prompt below), retargeted, then loosened in Blender (see Run below) |
| `Stop` | 1.87 s one-shot | Run-out: stride shortens, weight settles back, feet plant | Meshy text-to-motion, retargeted |
| `TurnL` / `TurnR` | 0.93 s / 1.10 s one-shot | Setting off from standing in a direction well behind you | Meshy library idle turns, yaw removed (the controller turns the body) |
| `DrawOneHand` | 1.93 s action | Fast draw from the front-right waistband to a level one-handed aim | Meshy text-to-motion (owner prompt 5), retargeted, ends at the level aim (the source then sank), pistol grip in Blender |
| `DrawTwoHand` | 2.97 s action | Draw to a steady two-handed aim, feet set apart | Meshy text-to-motion (owner prompt 3), retargeted, pistol grip in Blender |
| `IdleArmed` / `WalkArmed` / `RunArmed` | as Idle / Walk / Run | Locomotion with the Law-19 out: gun carried low at the right side, muzzle down and tipped forward, a small arm sway; the left arm keeps its swing | Idle / Walk / Run with the Blender `carry` pass |
| `Holster` | 2.27 s action | From the one-hand aim straight back to the front-right waistband | `DrawOneHand` reversed at 0.85× speed |
| `HolsterTwoHand` | 3.50 s action | From the two-hand aim back to the waistband | `DrawTwoHand` reversed at 0.85× speed |

### Blending and transitions

All blending happens in `Avatar.update`:

- **Idle → walk → run.** These blend by ground speed:
  - run weight = smoothstep(2.4, 3.8 m/s);
  - idle weight = 1 − smoothstep(0.08, 0.45 m/s);
  - walk takes the rest.
- **Shared stride phase.** Walk and Run both start on the left foot forward (`phase: "left"` at build time). They share one normalised phase (`phaseSync`), so the feet never cross mid-blend going walk → run → walk. Playback rate follows the player's actual speed, clamped (walk 0.6–1.5×, run 0.75–1.3×), so feet don't slide.
- **Stop.** Releasing the stick from a run plays `Stop` over the controller's run-out. The controller now carries about 0.4 s of momentum out of a run instead of 0.2 s. Pushing the stick again cancels it.
- **Turns.** Setting off from standing more than about 95° away from your facing plays `TurnL`/`TurnR` over 0.45 s. While moving, turning is procedural: the body yaw eases (rate 16), and the body leans into the turn by up to about 8.5°.
- **Run.** The retargeted jog read stiff. `build_mc.py` now pushes each bone's rotation away from its mean pose over the cycle (`exaggerate`: arms 1.5 left / 1.7 right, forearms 1.25, spine 1.4, hips 1.3, neck 1.2, shoulders 1.15, thighs 1.1), adds a 6° forward lean at `Spine02` and scales the vertical bounce by 1.25. Shoulders above 1.15 flared the arms sideways, so they stay low.
- **Holsters are reversed draws.** The Meshy holster take bent the arm badly. Playing each draw backwards gives the same waistband and path, and it starts exactly from the held aim. The Meshy holster take (prompt 4, take 2) is retired.
- **Pistol grip.** The source motion has no weapon, so the wrists ended flat (one hand) or bent up into a "push" (two hands). A Blender pass (`grip`) lines each named hand up with its forearm, thumb up, palm in, blending in from 15 to 35 cm in front of the hip (so a reversed draw blends out the same way). 60% of the twist goes on the forearm, under the sleeve.
- **Armed carry.** From the owner's reference (a gun-in-hand run): `carry` swings the right upper arm and forearm to fixed carry directions at the side, keeping 10–12% of the clip's own arm swing (none on idle). The hand then lines up with the forearm, thumb forward, and the wrist tips the muzzle forward. The armed loops keep the plain loops' lengths and phase, so `Avatar` crossfades between them (`AvatarSpec.armedClips`) whenever the Law-19 is out. The stop and turn one-shots are skipped while armed, because they swing the gun arm.
- **Loops.** Loop seams are exact (seam error 0 in the build report). Root motion is removed from every clip, and the controller moves the character.

### Actions (draw, aim, holster)

The actions are named standing clips in `AvatarSpec.actions`, and `avatar.perform(name, hold)` plays them. They are presentation only: nothing in the game triggers them yet. Combat and encounters are Codex's, and whoever decides that a draw happens calls `perform`.

- **Play:** `perform` plays an action at its authored speed. It crossfades in over about 0.15 s and fades out over its last 0.3 s.
- **Hold:** with `hold`, the final pose stays (an aim) until `release()`, another action, or the player moving off. Moving always ends an action.
- **Law-19:** `AvatarSpec.prop` names the gun node and the moment each action shows or hides it (from the build report's `waistband`): out at 1.033 s into `DrawOneHand` and 0.467 s into `DrawTwoHand`, away at 1.067 s into `Holster` and 2.867 s into `HolsterTwoHand`. It is hidden on load. Releasing an aim or walking off does not put it away; only a holster does. While it is out, idle, walk and run use the armed loops. Whether the player owns or carries a Law-19 is gameplay's call (Codex), made before anything calls `perform`.
- **Hooks:** the walk API exposes `avatarPerform(name, hold)`, `avatarRelease()` and `avatarArmed()`. `avatarOneShot()` reports `act:<name>`.
- **Dev preview:** with `strip.html?dev`, press 1 for a one-hand draw (held), 2 for a two-hand draw (held), 3 for the holster (two-handed after 2).
- **Combat test page:** `combat.html` is a small dusk lot with three practice targets, the touch stick, and Draw / Draw 2H / Holster buttons. Moving off with the gun out plays the armed walk and run. Draw turns him to the nearest target and holds the aim with the Law-19 out; Holster puts it away, two-handed after a two-hand draw.
  - It has playback speed (1×, ½×, ¼×), a night toggle, and a View button (side, front, behind).
  - It uses the real controller, avatar and camera, with no game state.
  - `node scripts/build-combat-preview.mjs [outDir] [--model <url>]` builds it on its own (about 1.3 MB plus the model) for hosting outside the Lab site.
- **The Law-19 model:** Meshy image-to-3d (smart topology, 4k triangles, textured) from the approved item icon `public/assets/items/law-19.webp`, task `01a244c0-dcd6-73ba-b5fc-e61a02eaa246`. `pipeline/prep_prop.py model.glb props/law19.glb` orients it (barrel +Y, top +Z), scales it to 19 cm, puts the origin in the middle of the grip and cuts its textures to 512². `build_mc.py` parents it to `RightHand` in the palm, top toward the thumb.

The owner supplied five prompts. Meshy caps a prompt at 400 characters, so each was condensed, keeping every beat.

| Prompt | Clip | Result |
| --- | --- | --- |
| 1, one-hand draw | rejected | It ended in a hunched, boxing-style guard with the hands at the face. Prompt 5 describes the same draw and came out right. |
| 2, cross-body draw | rejected | It played backwards: arm extended at the start, hand at the chest at the end. |
| 3, two-hand draw to aim | `DrawTwoHand` | ✅ |
| 4, holster | retired | The first take put the hand at the back waistband. The second (front of the hip) bent the arm badly in play, so `Holster` and `HolsterTwoHand` are now the draws reversed. |
| 5, fast one-hand draw | `DrawOneHand` | ✅ The source's aim arm sank at the end; the clip now ends at the level aim. |

Condensed prompts as sent:

- **Prompt 3:** "Arms relaxed at sides. Right hand moves fast to the front-right waist, elbow bent, then rises to chest height as the left hand moves to the torso centerline. Hands meet in front of the chest, then both arms extend forward together, elbows softly bent. Head aligns with the hands. Knees bend slightly, feet step apart into a stable stance, minimal lean. Ends in a steady two-handed aiming pose."
- **Prompt 4, take 2:** "Start in a two-handed aiming stance, both arms extended forward. Elbows bend, both hands come back to the chest. Left hand drops to the side. Right hand lowers to the front of the right hip, in front of the body, never behind the back, and tucks into the front waistband. Right hand opens and drops. Torso straightens, shoulders relax, arms rest at the sides. Feet planted. Smooth, ends relaxed."
- **Prompt 5:** "Casual stance, arms lowered. Right shoulder rolls in, elbow bends sharply, hand to the front-right waistband; small forward dip, knees flex. Right arm then pulls up to chest height and extends forward in one explosive motion. Left arm bent close to the torso. Pelvis shifts back, shoulders counter-rotate, weight even on both feet. Ends right arm extended, head aligned with the hand, body stable."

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
   - reverses and retimes clips (holsters), loosens the run (`exaggerate`, `lean`, `bounce`), reports the waistband moment of draws and holsters, applies the pistol `grip` and parents the Law-19;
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

The owner approved 159 credits. 173 have been spent: 98 on the character and locomotion, 60 on the actions, then 15 on the Law-19. The Law-19 took the total 14 over the approval: the owner asked for it to be made with Meshy after the playtest.

| Task | Credits |
| --- | --- |
| image-to-3d `01a24451-78c0-7187-98dc-c4a421a23dc4` | 30 |
| rigging `01a2445e-b480-768f-9804-dbb4f750ead8` | 5 |
| 11 × animate (3 each). Idle A, B, C; run-to-walk; sprint stop; idle turn L/R; walk turn L/R; run turn L/R (`01a24463-2b3b…`, `-2f6f…`, `-33ad…`, `-3734…`, `-3b1a…`, `-3eca…`, `-4295…`, `-467b…`, `-4a64…`, `-4e3e…`, `-51ed…`) | 33 |
| 3 × text-to-motion prime (10 each). Jog v1 `01a24468-3ed0…` came out jogging in place and was rejected; Stop `01a24468-493c…`; Jog v2 `01a2446b-7c6b…` | 30 |
| image-to-3d, Law-19 `01a244c0-dcd6-73ba-b5fc-e61a02eaa246` | 15 |
| 6 × text-to-motion prime (10 each). Actions:<br>• draw one `01a24496-e3ef…` (rejected)<br>• draw cross `01a24496-eb2d…` (rejected)<br>• draw two-hand `01a24496-f149…`<br>• holster take 1 `01a24496-f779…` (rejected)<br>• draw snap `01a24496-ff20…`<br>• holster take 2 `01a24499-885c…` | 60 |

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
- **Actions.**
  - No finger bones: the hand stays open around the Law-19's grip rather than closing on it. At phone distance it reads as held.
  - In the two-hand aim the support (left) hand sits beside the gun, not wrapped around the grip; that needs an IK pass.
  - The one-hand draw dips to the waistband and back (prompt 5's beat), so its gun shows from about 1 s.
  - A holster played without a draw before it crossfades from the aim pose.
  - The cross-body draw (prompt 2) is not in the set.

## Combat range runs on CCJ (2026-12-05)

`combat.html` is a test range for the MC's combat presentation, wired to the existing Crime, Combat & Justice API. It adds no rules of its own. The host adapter is `src/strip/combatRange.ts`. It builds a throwaway fixture campaign that is never loaded from or written to storage. In that campaign the player is certified at combat rank 4, owns the Law-19, Law-19 Switch and ARP plus 36 rounds, and has a lethal conflict with three generic set contacts who stand in as range figures.

CCJ calls used by the range:
- **Equip, draw and holster:** `setCombatCarry`.
- **Weapon and ammo display:** `firearmState`.
- **Drills:** `startCombat`, an offensive encounter (1 AP, 12 s window), checked with `queryCombat`.
- **Fire and reload:** `submitCombatIntent`, with a `CombatAim` built from the crosshair ray and a line-of-sight check.
- **Loading between drills:** `prepareCombatFirearm`.
- **Timing:** `combatTime` and `CombatFrame` for timing and presence. `advanceActiveTime` drives the clock and expiry.
- **Downed figures:** `worldCharacterStatus`.

What the range decides, all presentation:
- the aim observation (crosshair raycast, line of sight);
- which clip plays: `drawOneHand`/`holster` for the Law-19, `drawTwoHand`/`holsterTwoHand` otherwise;
- the over-the-shoulder aim camera;
- muzzle flash, tracer and impact effects;
- the HUD.

Known gaps:
- There are no fire or reload clips yet.
- The ARP has no model. The gun prop is hidden for it.
- CCJ ends a drill on the first hit, so one hit drops the figure.
