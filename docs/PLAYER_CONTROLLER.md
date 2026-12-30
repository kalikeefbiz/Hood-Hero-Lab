# Player controller (Claude)

The reusable walking controller for the city. Code lives in `src/strip/player/**`, the walk-mode host in `src/strip/walk.ts`, and the preview in `strip.html`. Ownership follows `AGENTS.md` 00A (owner decision 2026-11-22).

## Pieces

| File | Does | Depends on |
| --- | --- | --- |
| `player/controller.ts` | Walk/run speed, camera-relative steering, facing, collision, arrival/leave at anchors. Pure TypeScript, runs headless. | `anchors.ts`, `player/collision.ts` |
| `player/collision.ts` | Circle vs `WALLS` rects, `FENCES` segments, people (circles) and `WALK_BOUNDS`. Sliding, sub-stepped so nothing tunnels. Also `firstWallHit` for the camera. | `cityMap.ts` |
| `player/avatar.ts` | Loads a rigged model plus idle/walk/run clips (and optional stop/turn one-shots) and blends them by motion, with foot speed matched to ground speed. `AvatarSpec` swaps the character. | three.js |
| `player/traverse.ts` | What can be gone over or hidden behind from where the player stands (fences, benches, barriers, dumpsters), and whether there is room to land. | `cityMap.ts`, `generated/fenceTops.json` |
| `player/moves.ts` | The jump, running jump, vault and climb as short tables of whole-body poses. Pure numbers. | none |
| `player/moveLayer.ts` | Puts those poses, the crouch, cover and the run's arms on Astra's rig, over her live motion. | `src/astra` |
| `player/followCamera.ts` | Third-person follow camera. Drag orbits, pinch zooms, it eases back behind you while you walk, and pulls in when a footprint would hide you. | `collision.ts` |
| `walk.ts` | Touch stick and WASD (Shift runs), the "Go in / Talk to" prompt, and wiring to the engine-backed place card. | all of the above, `preview.ts` |

## Interfaces others can rely on

```ts
interface PlayerView {          // controller.view(): frozen snapshot
  x: number; z: number;         // metres, cityMap coordinates
  heading: number;              // radians about +Y, 0 = +Z (same as cityMap facing)
  speed: number;                // m/s actually travelled
  motion: "idle" | "walk" | "run";
  nearby: CityAnchor[];         // anchors whose radius contains the player, nearest first
}
controller.onArrive(anchor => …)   // fires once when the player enters an anchor's radius
controller.onLeave(anchor => …)
```

- **Position and motion:** use `view()`. Nothing outside the controller writes position. `place()` exists for spawning or restoring at a door, not as a gameplay teleport.
- **Arrival:** being near a door only offers it. Using it (tapping "Go in") calls the engine's normal `moveTo` and then Codex's `queryLocation`. Walking past a door never triggers arrival hooks.
- **Codex:** the engine decides eligibility, costs and outcomes. The controller only says where the player physically is.
- **Gemini:** the NPC simulation can import `resolveCircle`, `moveCircle`, `blocked` and `MAP_SOLIDS` from `player/collision.ts`, and `anchorsAt` from `anchors.ts`, so NPCs and the player agree on what is solid and what counts as "at a door". The controller never moves NPCs. NPCs at their spots are solid circles for the player.

## Player avatar: the MC (default)

The player is the playable protagonist (`protagonistMC()` in `src/strip/player/avatar.ts`): since 2026-12-08 the likeness MC on the canonical skeleton (82 bones and the `prop_weapon_r` socket). Each garment and the chain are separate meshes; `dressMC` wears them all and hides the skin they cover. Full notes are in `docs/handoff/protagonist-mc.md` and `art/source/hood-hero/protagonist-mc/likeness-v1/README.md`. The 5 December MC remains as `?avatar=mc-dec5`.
- **File:** `public/assets/models/characters/protagonist-mc/protagonist-mc.glb`.
  - **Clips:** `Idle`, `Walk`, `Run`, `Stop`, `TurnLeft` and `TurnRight`, plus the standing fidgets.
  - **Actions:** `DrawOneHand`, `DrawTwoHand`, `Holster`, `HolsterTwoHand`, `AimOneHand`, `AimRaised`, `RecoilOneHand`, `RecoilRaised` and `Reload`.
  - **Armed loops:** `IdleArmed`, `WalkArmed` and `RunArmed`.
- **Blending:** idle, walk and run blend by ground speed. Walk and run share one stride phase (`phaseSync`), so the feet never cross mid-blend. Playback follows the real speed: walk is authored at 1.58 m/s and run at 4.2 m/s.
- **One-shots:**
  - `Stop` plays when you release from a run.
  - `TurnL`/`TurnR` play when you set off from standing in a direction well behind you.
  - While moving, the body leans into turns instead.
- **Actions:** `avatar.perform(name, hold)` plays a named standing action (`drawOneHand`, `drawTwoHand`, `holster`). With `hold` the final pose stays until `release()`; moving off always ends it. This is presentation only: combat or an encounter result decides when to call it. `strip.html?dev` previews them on keys 1, 2 and 3.
- **Read-only hooks:** `avatar.state` (locomotion) and `avatar.oneShot` (`"stop"`, `"turnL"`, `"turnR"` `act:<name>` or null). The walk API exposes `avatarModel()` and `avatarOneShot()` for tests.
- **Wardrobe:** gameplay's wardrobe state is still read, but it is not drawn on this model (`docs/questions/MC_OUTFIT_SYSTEM.md`).

### Round 5 modular prototype (`strip.html?avatar=round5`)

`protagonistMale()` is the earlier modular prototype, still available for comparison and for the wardrobe work.
- **Files:** `public/assets/models/characters/protagonist-male/` holds byte-identical copies of the approved deliveries. `art/incoming/protagonist-male-rework/` supplies the body, `heads/` and `complexions/`. `art/incoming/protagonist-male-wardrobe/` supplies `wardrobe/models/**` and `wardrobe/body-masks.json`. `src/tests/protagonistAssets.test.ts` checks that the copies match.
- **Modular:** one headless body carries the rig and the `Idle`/`Walk`/`Run` clips. A head and each garment are rebound to the body's bones by name.
- **Clothes come from gameplay:** it wears `wardrobeOf(state).equipped` (`src/systems/Wardrobe.ts`, Codex). `player/wardrobe.ts` follows the delivery's assembly rules:
  - mask ranges;
  - closed outerwear hides the top;
  - the open windbreaker shows only the tee front;
  - open footwear lifts the body by its sole offset.
- **Heads:** `?avatar=round5&face=face-02` … `face-05` previews another head.
- **Speeds:** clips authored at 1.08 m/s (walk) and 3.3 m/s (run).

`TEMP_AVATAR`, the grey Mega mannequin, is still exported for comparisons. Any `AvatarSpec` can be passed as `WalkHost.avatar`.

## Jump, vault, climb, crouch and cover (2026-12-22)

Two buttons over the prompts on the right (Space and C on a keyboard). They say what they would do here.

| Move | When | What happens |
| --- | --- | --- |
| **Jump** | nothing to go over in front | On the spot from standing; a running jump from a run. About 0.45 m high, 0.6 s in the air. |
| **Vault** | something 0.45 to 1.35 m high and up to 0.75 m deep: the yard fences, benches, barriers | A one-hand side vault: one palm stays planted and the body tips over it, the other arm flies up, and the legs swing out the opposite side and over, and the walk or run carries on. The leading hand alternates. |
| **Climb** | the same, from 1.35 to 2.05 m | Up on the hands with a foot on the mesh, one leg over, then the other, and a drop. |
| **Crouch / Cover** | always / within reach of something solid 0.75 to 1.6 m high | A low walk. In cover he stays against it, one hand on it, and moves along it; pull away to leave. Chain link is not cover. With a gun out he keeps low and comes up to shoot. |

- **Where:** decided from the real map. A move is only offered when there is clear ground to land on, so nobody ends up inside a house. Fences over 2.05 m (Lot Court, the Southside courts) stay closed.
- **Fence heights** come from the street models: run `node scripts/measure-fences.mjs` after a street with fences is rebuilt or a fence is added. `src/tests/playerMoves.test.ts` fails if one has no height.
- **Low solids** need a `top` in the map data to be vaulted or used as cover. Without one they count as full-height walls.
- **Changing a move:** each row in `moves.ts` is one beat of the move. Reference clips are read beat by beat into those rows.
- **Presentation only:** combat's hit rules are unchanged. A wall between two people stops a shot whether or not anyone is crouched, and a chain-link fence never does.
- **Walking and running** are Astra's own (BHLab `docs/VESPER-MOTION.md`, copied by `scripts/sync-astra.mjs`). The moves are laid over them; the extra run styling Claude added on 2026-12-21 was retired on 2026-12-28.
- **Astra's body only:** `?avatar=mc-canonical` and the other older bodies don't have these moves.
- **Trying them:** `strip.html?sandbox&moves` starts by a yard fence, a tall fence and a parked car. The car is a review prop (`movesReview.ts`); there are no parked cars on the streets yet.

### Hero NPCs use the same moves

An `ASTRA_CAST` entry with `hero: true` (Mega) goes over fences, takes cover and ducks to reload by himself in a fight (`npcMoves.ts`).
- **Who decides:** the simulation and combat still decide where he goes and what he does. A crossing only gets him over a fence that is in the way, with the player's own controller and landing checks. After the fight he takes a gate, or goes back over.
- **See every move:** `strip.html?sandbox&moves&review=mega` runs him through all of them, with a caption (`movesShow.ts`).

## Speeds and feel

- Walking tops out at 1.6 m/s. Running is 4.41 m/s, past 82% stick tilt; the knob turns orange. Slowing from a run eases over about 0.4 s (0.2 s from a walk), which the MC's `Stop` plays over.
- The player radius is 0.3 m.
- The camera sits 5.2 m back at 0.34 rad pitch, and pinch zooms it between 2.2 and 11 m.
- The view lifts above the place card when the card is open.

## Preview modes (`strip.html`)

- Default: **walk**. The player controller is active, and pins only point the way (tapping one shows a hint and never moves you).
- `?select`: the developer location selector (PR #54), with an orbit camera, tap-to-stand and the Places list.

Both run on the same in-memory test campaign. Nothing is saved.

## Known limits

- Collision uses the authored footprints, fences and people only. Props such as lamp posts and hydrants are not solid yet.
- The camera's occlusion test assumes a roof height per footprint (7.5 m for houses, 9 m for the warehouse, 30 m for the tower) instead of reading meshes.
- Measured only in headless Chromium with software WebGL. It has not run on an iPhone yet, so device frame rate is unknown.
- The MC has no finger bones and no hair or cloth secondary motion (see `docs/handoff/protagonist-mc.md`).
