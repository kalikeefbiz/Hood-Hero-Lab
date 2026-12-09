# Handoff: MC clothing v2 (2026-12-08)

This picks up the MC (playable protagonist) likeness work in a fresh chat. Read `AGENTS.md` (00C, 00I), `docs/handoff/protagonist-mc.md` and `art/source/hood-hero/protagonist-mc/likeness-v1/README.md` ("Clothing v2 progress") first.

- **Branch:** `claude/one-hand-aim-stance-k9jt52`. Commit and push only there. No pull request unless the owner asks.
- **Nothing is in the game yet.** Every garment waits for the owner's playtest review.

## Where things stand

| Piece | State | Script | Preview |
| --- | --- | --- | --- |
| Head v2 (Meshy graft) | Approved | `mh1_meshy_head.py` | `head_v2_*.png` |
| Body v2 (athletic, baked definition) | Approved 2026-12-07 | `b1_athletic_build.py`, `b2_definition.py` | `body_v2_*.png` |
| Jeans (washed black, straight, stacked hem) | Owner liked them; both requested fixes done | `c2_jeans.py` | `jeans_v2.png`, `jeans_v2_fixes.png` |
| Sneakers (original white leather low-top, no logos) | Awaiting review | `c5_sneakers.py` | `sneakers_v2.png` |
| White crew tee | Awaiting review (known: V at the neck in the jog, a small collar nick, armpit skin) | `c3_tee.py` | `tee_v2.png` |
| Black open full-zip hoodie | Replaced by the puffer (owner, 2026-12-08: the lying hood read as a cloak) | `c4_hoodie.py` (kept as an alternative) | `hoodie_v2.png` (the old hood) |
| Black down puffer, worn open | **Built 2026-12-08 to the owner's references; awaiting review** | `c6_puffer.py` | `puffer_v2.png` |
| Chain on the new head | Not started | `l4_jewellery.py` (v1) | `jewellery_v1.png` |
| Full assembly and export | Not started | `l6_export.py` | none |

The paths above are relative to `art/source/hood-hero/protagonist-mc/likeness-v1/` (`pipeline/`, `previews/`, `textures/`).

**Hoodie history:** the last commit (2ee68fa) changed only the hoodie script. The hood now hangs flat down the back instead of wrapping the shoulders. The hoodie's textures and preview were not rebuilt after it.

## Puffer jacket: built, awaiting the owner's review

The owner sent four reference photos on 2026-12-08: a boxy retro down puffer, front zipped and open, back, and back three-quarter. They were not committed: they are retail photos with a real brand's logo, and the repo is public. Decisions taken from them:
- all black
- satin sheen, not mirror gloss
- worn open
- stand collar only, no visible hood
- no logo

The details, the checks and the known issues are in the likeness README ("Puffer jacket"). Rebuild:

```bash
STAGE=shape $PY c6_puffer.py -- ../mc_outfit_stack_v2.blend $OUT/c6s.blend   # geometry, weights and checks (8 s)
RES=2048    $PY c6_puffer.py -- ../mc_outfit_stack_v2.blend $OUT/c6t.blend   # with textures (35 s, writes textures/mc_puffer_*)
```

`DEBUG=1` prints any uncovered vertex. `render_crop.py` now takes `RES` (tile size in pixels; default 700) for quicker checks. EEVEE needs `libegl1` (`apt-get install -y libegl1`). Without it, renders fail with "Couldn't open libEGL.so.1".

**If the owner asks for changes,** the main controls are at the top of `c6_puffer.py`:
- `HEM_Z`: the length.
- `STITCH_Z` and `RINGS`: the baffle layout.
- `T_BASE` and `AMP`: the thickness and how round the tubes are.
- The exponent in `tube()`: how flat the crowns are.
- `PROF` and `flare`: the collar's shape.

## How to run things

- **Blender:** headless Blender 5.3 as a Python module, `pip install bpy==5.3.* numpy scipy pillow` in a venv (Python 3.11 to 3.13). In the old session the interpreter was `/home/user/blvenv/bin/python`. Recreate it if it's missing.
- **Garment stack:** `art/.../likeness-v1/mc_outfit_stack_v2.blend` holds the body, head, rig with all clips, sneakers, jeans and tee. It's the input for the outer layer:

```bash
cd art/source/hood-hero/protagonist-mc/likeness-v1/pipeline
PY=/home/user/blvenv/bin/python; OUT=/tmp/claude-0/s/<session>/scratchpad   # any scratch dir
STAGE=shape $PY c4_hoodie.py -- ../mc_outfit_stack_v2.blend $OUT/c4s.blend           # geometry only, grey
RES=2048    $PY c4_hoodie.py -- ../mc_outfit_stack_v2.blend $OUT/c4t.blend           # with textures (writes textures/)
CX=0 $PY render_crop.py -- $OUT/c4t.blend $OUT/crop.png 1.25 0.65 0 60 180           # CZ SCALE YAWs (rest pose)
ACTION=Jog FRAME=18 $PY render_crop.py -- ...                                        # a posed close-up
TORSO=1 $PY render_poses.py -- $OUT/c4t.blend $OUT/poses.png Idle:60 Walk:9 Jog:18 IdleRubHead:60
```

- **Full chain from the body,** if a lower layer changes. Each step takes the previous blend:
  1. `c5_sneakers.py -- ../mc_body_v2.blend <shoe.glb> sh.blend`
  2. `c2_jeans.py -- sh.blend j.blend`
  3. `c3_tee.py -- j.blend t.blend`
  4. the outer layer
- **Sneaker source:** `<shoe.glb>` is the Meshy sneaker download, which is not committed (44 MB). Meshy refine task `01a25312-0b84-778d-b12f-4bdc6f5391b2`, from preview task `01a25311-1784-72b1-85b3-89ba364336a5`. Re-download it with the Meshy CLI if the sneakers ever need rebuilding. The stack blend already has the finished shoes.
- **Meshy:** CLI `npm exec --yes --package=meshy-cli@0.4.0 -- meshy`. The balance was about 2,600 credits on 2026-12-07. Quote the cost to the owner before any spend.
- **Clips for checks:** Idle 240 frames, Walk 35, Jog 25, IdleRubHead 150, AimOneHand 60, IdleLookAround 180. Check idle, walk, jog and IdleRubHead at minimum.

## Conventions (learned the hard way)

- **Axes:**
  - Blender: front is −y, the wearer's left is +x, metres.
  - Arm bones: shoulder (0.196, −0.022, 1.468), elbow (0.371, −0.021, 1.266), wrist (0.518, −0.234, 1.124).
  - `neck_01` starts at 1.36 m, so the upper chest follows the head. Collars must take their weights from lower down.
- **Library:**
  - `garment_lib.py` (geometry): shell, relax, weights_from_body, chain.
  - `garment_tex.py` (textures): pattern_uvs, raster, height_to_normal, save_png, value_noise.
- **Clearance below the chest:** drape it from a clearance grid (angle × height around a fixed torso axis, ray reach), not from per-vertex radii, which fold into shards.
- **Seams:** define them analytically in 3D. Panel borders zigzag with the faces.
- **Hem weights:** any hem over the jeans uses the shared pelvis-leaning lookup (`jeans_remap` in `c2_jeans.py`). Otherwise the jeans rise through it in the jog.
- **Clean drape:** never push the hem band with the nearest-surface relax: it shoves the turned-in band through the shell.
- **Checks:** every garment script prints a JSON stat line and asserts its checks (0 unweighted, 0 inside the layer below). Keep and tighten them (00I).

## Then, after the owner reviews the puffer

1. Redo the chain on the new head (`l4_jewellery.py`).
2. **Assembly:**
   - Delete the body faces hidden under the garments; this also removes the armpit skin under the tee.
   - Check idle, walk and jog for poke-through at the neckline, shoulders, hems and ankles.
   - Export with `l6_export.py` and compress.
   - Run `node --experimental-strip-types scripts/check-skeleton.ts <glb>`. This MC is on the canonical skeleton (82 core bones and hierarchy match `humanoid_v1.json`, checked 2026-12-08; built from `body-male-v1`), so the check must pass. Only the MC currently in the game (`protagonistMC()`, 2026-12-05) is on the legacy skeleton; this one replaces it.
3. Previews and README, then wait for the owner's approval before anything goes into the game.

## Standing rules for this work

- No personal details in external requests.
- No model names in commits.
- Commit trailer as in the session's attribution.
- Never commit reference videos or web images.
- Approved base bodies (`approved/`) are frozen: edit only the MC's own copy.
- Sneakers and jackets are original: no real brand logos or model copies.
