# Character likeness process: from an approved reference to a playable character

**Status:** the one way to build a human character's likeness in Hood Hero (AGENTS.md 000 C3, 00C, 00J). Written by Claude on 2026-12-09 from the method that built the approved likeness MC (`art/source/hood-hero/protagonist-mc/likeness-v1/`). The owner lifted the 00J likeness hold on 2026-12-09.

**Who follows it:** Codex and Gemini, when Vesper releases a character to them (tracker: `docs/INTEGRATION_MAP.md`). Claude follows it too, for the benchmark and for its own characters.

**Retired:** the whole-body Meshy route in `docs/CHARACTER_PIPELINE.md` steps 1 to 4 (a Meshy body, cleaned up, refitted to the skeleton). It gave torn faces, clothing fused to the body and no way to change clothes. Its delivery layout, checkers and review sheets are kept, and this process uses them.

## What the finished character should look like

The target has two parts, and an agent works towards both:
- **The character's own reference set:** its face, build, hair and outfit.
- **The likeness MC:** the quality bar, the one character the owner has approved under this method. Look at these previews in `art/source/hood-hero/protagonist-mc/likeness-v1/previews/`:
  - `head_v2_meshy_compare.png` and `head_v2_poses.png`: a grafted Meshy head that reads as its reference, with no seam at the neck;
  - `tee_v2.png`, `jeans_v2.png`, `puffer_v2.png` and `sneakers_v2.png`: separate garments that sit on the body, with no floating and no fusing;
  - `body_v2_views.png` and `body_v2_poses.png`: the whole character, at rest and in motion.

A delivery is finished when it meets the acceptance criteria below and stands beside the MC without looking like a lesser method. Passing the automated gates is necessary but not enough.

## The rules

**The standard and the route are fixed. Fixing defects along the way is your job.** The scripts are a working template, not a finished tool. You will meet defects the proof run didn't, and you are expected to fix them yourself, without waiting for Claude.

1. **Keep the route.** Every character is built through `build_character.py` and the steps it runs:
   - the assigned library body;
   - a grafted Meshy head;
   - wardrobe garments fitted by `wd_fit.py`;
   - the deformation check, the export, the compression;
   - the skeleton and character checks.

   Don't replace a step with a different method. That rules out:
   - a whole-body Meshy model;
   - a new rig;
   - clothing sculpted onto the body;
   - a head built some other way.

   A different method is a parallel pipeline (AGENTS.md 000), and needs Claude's and Vesper's agreement first.
2. **Fix defects in the step that causes them.** When a step gives a wrong result, or a check catches a fault:
   - correct the script, or add a setting to `character.json`, so the next character gets the fix too;
   - say what you changed and why in your PR, and show the before and after sheets.

   A one-off hand fix in a `.blend` is the last resort. When you use one, record it in the PR, so the next agent knows the step still has that defect. Changes to the shared scripts in `art/pipeline/character/` come in your PR, and Claude reviews them before merging, because every character depends on them.
3. **Never lower the bar to pass** (00I):
   - no loosened limits in a checker;
   - no weaker gates;
   - no skipped steps.

   If a gate seems wrong, say so in the PR with evidence. A tighter check is always welcome.
4. **Garments come from the wardrobe.** If the reference needs one the catalogue doesn't have:
   - make it by the route in stage 5;
   - add it to the catalogue in your PR, proved on three library bodies.

   Or ask Claude for it. Either way it becomes shared, so the next character can use it. Don't use one-off clothing that only fits one character.
5. **Never edit the approved bodies or the library bodies' files.** That means `art/source/hood-hero/<body>/approved/` and `art/incoming/body-*/` (00C). The driver copies what it needs into the character's own `work/` folder.
6. **Characters are written to `art/incoming/<id>/`** (00C). Your changes to the shared scripts and the wardrobe go in the same PR, marked as such.
7. **Meshy credits need the owner's approval** before a new task (`CHARACTER_PIPELINE.md`, "Credits"). One character needs one head task, about 30 credits. Meshy's 4 free retries of the same task need no approval.

## Setting up once

From the repository root:
```
npm ci                                          # the checkers and the three.js review sheets
npm ci --prefix art/pipeline/character          # compress.mjs
```
You also need one of these:
- a Python with Blender 5.3's `bpy` module (`pip install bpy==5.3.*`), used by default or named in `$BLENDER_PY`;
- Blender 5.3 itself, named in `$BLENDER`. The driver then runs `blender -b --python <step> -- …`.

## The ten stages

The tracker lists these stages (`INTEGRATION_MAP.md`, "Character production pipeline"). Stages 1 to 3 are inputs. The driver runs stages 4 to 9. Claude does stage 10.

### 1. Approved character reference

**Input:** the reference set in `art/reference/characters/<id>/`, with these images:
- `-head-front`, `-head-side`;
- `-front`, `-side`, `-back`;
- `-garments`, when there is one.

Read its `README.md`: the look, the body shape, and "do not copy" notes such as real sneaker models or lettering.

**Gate:** the set is owner-approved canon. Vesper's proposals say "not yet owner-approved"; wait for the approval, and record it as `"approvedBy": "owner"` in `character.json` only once it is given.

### 2. Assigned canonical body

The character's body is a registry decision, made by Claude from the owner's answers (`docs/questions/NPC_BODIES_FOR_VESPER.md`). Use the body you were given, at the height the canon or the reference gives (`body.height_m`). Within the body you were given, you may change only the height. Stage 4 scales the whole body and every clip uniformly. Build changes come from choosing a different library body. You never sculpt one.

### 3. Individual likeness: the Meshy head

**Command:** one Meshy multi-image-to-3D task from the two head references, `-head-front` and `-head-side`.
- **Settings:** as the MC's (task `01a24f03…`): the latest model, a textured head, no rigging.
- **Output:** save it as `art/incoming/<id>/meshy/head.glb`, and record the task id in `head.meshyTaskIds`.

**Before shot:**
```
node scripts/review-character.mjs --raw art/incoming/<id>/meshy/head.glb --bust --out art/incoming/<id>/previews/raw
```

**Gate, by eye:**
- the face matches the reference: jaw, nose, lips, eyes, hairline, facial hair;
- nothing is torn or smeared.

If either fails, use a free retry. Only a head is used: a bust or a body costs face detail, and **a collar, hood or shoulders that rise above the neck at the back survive the cut** (the dry run's did). Retry until the head ends at bare neck all round.

**A head made chin-up is not a retry.** Meshy closes the neck with a cap. Once the face is lined up with the body's, a chin-up scan's cap tilts and rises across the back of the neck, up to the hairline (Justice, 2026-12-10). The graft (`ch1_head_graft.py`) handles it: it removes the cap and extends the neck's rim down onto the body in plain face skin (`neck_extended` in the HEAD report). It also keeps a thick neck's real nape, which stands up to 5 cm off the library body's neck. Read the back view of the neck sheet all the same.

### 4 to 9. The driver

Write `art/incoming/<id>/character.json` (schema below), then run:
```
python art/pipeline/character/build_character.py art/incoming/<id>/character.json
```
It runs every step in order and stops at the first failed gate. `--from <step>` resumes after you fix `character.json` (resume from `export` or earlier, not `compress`: the uncompressed export is deleted once compressed), and `--only <step>` runs one step. Every step's result goes into `previews/build_report.json`; its log goes into `work/<step>.log`.

| Stage | Step | Script | What it does | Gate |
| --- | --- | --- | --- | --- |
| 2 | `config` | (driver) | Checks `character.json`: an approved or library body, catalogue garments, a shoe, a bottom and a top, the references and the head scan exist, `approvedBy` is `owner`. | No errors. |
| 2 | `body` | `ch0_body.py` | The character's copy of its body, scaled to `height_m`, every clip scaled with it. | Height within 1 cm. |
| 3, 4 | `head` | `ch1_head_align.py`, `ch1_head_graft.py` | The head is lined up on the body's face by ICP, cut at the neck (from the skeleton) and grafted: the scan's neck is drawn onto the body's. Skin and hair are told apart by colours sampled on this head, so any complexion and any hair (or none) work. Anything of the scan below the cut (a collar, shoulders) is removed unless `head.long_hair` is set. The body gets a skin material in the face's own colour. Baked colour and normal maps; the face, hair and neck skin are skinned. | Alignment residual at most 4 mm. |
| 5, 6 | `fit` | `wd_fit.py` | Each garment, in layer order, follows the change from its source body to this one, then clears the body and the layers under it. It is tinted (the texture's light and dark detail kept), and trouser hems follow the shoe. | 0 vertices too close, and 0 vertices more than 1 cm inside the body (measured on its own, so a clearing filter can't hide a garment sinking into the skin; a shoe sole sits a few millimetres into the foot, which is fine). |
| 6 | `prints` | `wd_print.py` | Bakes optional transparent graphics into the fitted garment's existing base-color atlas. It keeps the garment's material count and applies ink after tint. | Each graphic lands on its selected garment surface. |
| 6 | `tattoos` | `ch2_tattoos.py` | Paints optional flat ink tattoos onto the body's and/or head's skin texture (procedural urban sleeve/hand/neck/chest/face styles or projected transparent PNG decals). Zero extra geometry or draw calls. | Every tattoo paints onto its target skin surface. |
| 7 | `deform` | `check_deform.py` | The character is posed through Idle, Walk, Run, AimOneHand, AimRaised and IdleRubHead. Inner layers showing through outer ones (the body or a lower garment) are measured at the neckline, shoulders, hems and ankles. | Each area within max(25 vertices, 1.5 × the MC's) and max(15 mm, 1.25 × the MC's) (`art/wardrobe/benchmark_deform.json`). |
| 8, 9 | `export` | `ch3_export.py` | The body is split into regions; skin under the outfit is deleted. Each mesh is reduced to the budget (garments by their catalogue ratio, then all together). Idle, Walk and Run go in the game copy with speeds measured from the planted foot. Garment textures and the head's normal maps go to 512 px. The source scene and `manifest.json` are written. | Within the triangle budget. |
| 9 | `compress` | `compress.mjs` | KTX2 textures, quantised meshopt geometry (one quantisation volume, so the file keeps one skin), giving `<id>.glb`. | File written. |
| 8 | `skeleton` | `scripts/check-skeleton.ts` | The canonical skeleton: names, hierarchy, rest pose, axes, at most 4 influences, the clip contract. | PASS. |
| 10 (prep) | `previews` | `ch4_previews.py`, `scripts/review-character.mjs` | Blender sheets (contact, head, motion poses) and the three.js face and body sheets the reviewer uses. | Sheets written. |

To see which mesh is which in a defect, add `--debug meshes` to `review-character.mjs`: every mesh is drawn in one flat colour and the colours are listed under the sheet (for example, a band at the neck shows whether it is the head, the body's skin or a garment).
| 9 | `check` | `scripts/check-character.mjs` | The delivery contract and the `npc` budget. | PASS. |

The shared animation library (stage 8) needs nothing from you. The character is on the canonical skeleton, so every clip in the library plays on it in the city through `retargetClip()`. The delivery carries Idle, Walk and Run only, as the contract asks.

### 10. In-game registration and review (Claude)

Claude:
- reviews the sheets and the report;
- moves the delivery into `public/assets/`;
- registers it in `src/strip/characterAssets.ts`;
- checks it in the city in day and night light;
- sends the owner an iPhone preview link (00J).

A delivery isn't finished until the owner has played it.

## `character.json`

```json
{
  "id": "dizzy",
  "displayName": "Dizzy",
  "profile": "npc",
  "body": {
    "id": "body-male-young-lean-v1",
    "file": "art/incoming/body-male-young-lean-v1/source/body-male-young-lean-v1_game.blend",
    "height_m": 1.78
  },
  "head": {
    "scan": "art/incoming/dizzy/meshy/head.glb",
    "meshyTaskIds": ["01a2…"],
    "credits": 30
  },
  "outfit": [
    {"garment": "sneaker-low-v1", "tint": "#d9b21f"},
    {"garment": "jeans-straight-v1", "tint": "#141414"},
    {"garment": "tee-crew-v1"},
    {"garment": "chain-curb-v1"}
  ],
  "sourceArt": [
    "art/reference/characters/dizzy/dizzy-head-front.png",
    "art/reference/characters/dizzy/dizzy-head-side.png",
    "art/reference/characters/dizzy/dizzy-front.png"
  ],
  "approvedBy": "owner"
}
```

| Field | Meaning |
| --- | --- |
| `id` | The canonical character id. The folder must be `art/incoming/<id>/`. |
| `profile` | `npc` (default) or `hero` (only when the owner says so). |
| `body.id`, `body.file` | The assigned body and its own game `.blend`. For the approved bodies, use the `approved/` copy; for the library, use `art/incoming/body-*/source/*_game.blend`. Never a copy of your own. |
| `body.height_m` | The standing height (1.4 to 2.1). Leave it out to keep the body's own height. |
| `body.clips_from` | `library` (default): Idle, Walk, Run and the other clips come from the approved animation library, the MC's, on the approved base body of the same sex, scaled to this body's hip height. `body` keeps the library body's own early clips, whose Walk is a slow stroll with the head hung (kept in the library as `WalkStroll`). |
| `body.walk` | `library` (default) or `v2`. `v2` swaps in Walk v2 (`art/incoming/anim-walk-idle-v2`, CC0, hand-keyed on `body-male-v1`), which plants its stance foot. Measured in the city runtime on 2026-12-10: the library Walk rests a foot still on the floor and flicks it back in the air, so it slides at the full ground speed whatever the playback rate (Justice 92%, the MC too); Walk v2 slides about 2% at the simulation's NPC walking speeds (1.24 to 1.49 m/s). The export measures each clip's speed from the ball joint's backward sweep while it is down, so a walk that never plants reports about 0. |
| `idle_arms_deg` | How far the upper arms swing out in Idle, in degrees (default 9; 0 to 20). The library's Idle hangs the arms as on the bare base body, so in trousers or a jacket the hands sit inside the thighs. 0 leaves it as authored. |
| `head.scan`, `head.meshyTaskIds`, `head.credits` | The Meshy head and its record. |
| `idle_arms_fwd_deg` | How far the upper arms swing forward in Idle (default 8; 0 to 20). The library Idle carries the pelvis about 6 cm ahead of the shoulders, so the hands hung behind the thighs, "handcuffed" (owner, 2026-12-11). 8 brings them to the side seam. |
| `head.capped` | Default `true`. `false` when the head has no Meshy neck cap: a head cut from an earlier model, or a Meshy bust (head and shoulders in a hoodie). The cap search otherwise takes the jaw's underside or the hood's inside and opens a hole (Quanny's throat, Mookie's nape). |
| `head.align_scale` | Only when alignment lands at a wrong size (a crushed or oversized face at a low residual): body metres per scan unit, as ALIGN reports it. The scale search is narrowed to +-15% around it. |
| `head.hair_remesh`, `head.hair_smooth` | Force the voxel hair cap and its smoothing (0 to 1) for tight coils that shatter into shards when decimated. |
| Scan prep | Meshy now returns busts of 3 to 5 M triangles (100 to 230 MB, over GitHub's limit). Cut them to 150k faces with 2k textures before committing (`art/pipeline/character/scan_prep/reduce_scan.py`). A real logo in a scan is painted out and its faces remapped (`scan_prep/uv_logo.py`); say so in BUILD_STATUS. |
| `head.long_hair` | `true` only when the reference's hair hangs below the neck (locs, a ponytail, long hair). Everything of the scan below the neck cut is removed otherwise, so a collar or shoulders Meshy added never reach the outfit. |
| `head.bald` | `true` for a shaved or bald head when the skin and crown colours are too close to tell apart automatically. |
| `head.max_residual_mm` | Leave it out (4 mm). Raising it needs Claude's agreement in the PR. |
| `outfit[]` | Catalogue garments, any order (the catalogue sets the layers). |
| `outfit[].tint` | `#rrggbb`, the garment's colour. The texture's own light and dark detail is kept. |
| `outfit[].prints` | Optional list of flat graphics on a garment with one base-color atlas. Each entry supplies `image` (a repository-relative transparent PNG), `view` (`front`, `back`, `left`, or `right`), `center_m` (`[horizontal, height]`) and `size_m` (`[width, height]`). Coordinates are in metres on the wardrobe source garment, with positive horizontal to the right in the chosen view and height measured from the floor. Left and right refer to the wearer's sides. |
| `outfit[].hem_follow_foot` | `[rise, share]`, only on trousers, and only for a heavy body whose Run fails at the ankles. Allowed values: `[0.10, 0.8]` (proved on `body-male-adult-heavy-v1`). |
| `tattoos[]` | Optional list of flat ink tattoos painted onto skin (`target`: `"body"` or `"head"`, optional `opacity` in `(0, 1]` and `ink` `#rrggbb`). Either procedural (`region` in `sleeve_l/r`, `upperarm_l/r`, `forearm_l/r`, `hand_l/r`, `neck`, `chest`, `face` + `style` in `blackwork_sleeve`, `hand_script`, `neck_wings`, `chest_script`, `face_marks`) or a projected transparent PNG (`image`, `view`, `center_m`, `size_m`, same convention as `outfit[].prints`). |
| `sourceArt` | The approved reference images used. |
| `approvedBy` | `"owner"`, once the owner has approved the reference. |
| `budget.tris`, `budget.garment_tex` | Leave them out (30,000 and 512 for `npc`). |
| `fit.body_smooth` | Normally left out (30). A different value is a fix like any other: say why in the PR. |

No other fields are accepted.

## Stage 5: adding a garment to the wardrobe

The wardrobe (`art/wardrobe/catalog.json`) holds, on 2026-12-10 (18 garments):

| Garment | Kind | Added by |
| --- | --- | --- |
| `sneaker-low-v1` | Generic white court low-top, tintable | Claude (the MC) |
| `sneaker-high-v1` | Unbranded high-top, tintable | Codex, #154 |
| `jeans-straight-v1` | Straight jeans | Claude (the MC) |
| `jeans-baggy-v1` | Low-rise loose jeans | Codex, #157 |
| `cargo-pants-v1` | Cuffed cargo pants | Codex, #151 |
| `tee-crew-v1` | Plain crew tee (prints via `outfit[].prints`) | Claude (the MC) |
| `hoodie-pullover-v1` | Pullover fleece hoodie, hood down (folded flat on the back, 2026-12-10) | Gemini, #156; hood by Claude, #180 and #183 |
| `puffer-open-v1` | Open puffer | Claude (the MC) |
| `bomber-leather-v1` | Open leather bomber: shirt collar, ribbed hem and cuffs, red piping, blank panels for prints | Codex, #165; rebuilt by Claude, #184 |
| `belt-leather-v1` | Leather belt | Codex, #158 |
| `cap-fitted-v1` | Fitted cap, curved brim | Codex, #159 |
| `chain-curb-v1` | Curb chain | Claude (the MC) |
| `windbreaker-hooded-v1` | Hooded nylon windbreaker, open, hood down | Gemini, #160 |
| `bandana-face-v1`, `bandana-head-v1`, `bandana-waist-v1`, `bandana-pocket-v1` | Paisley bandana: over the nose and mouth, as a headband, at the hip, from the back pocket; tintable | Gemini, #167 |
| `chain-curb-v1` layering (2026-12-10) | Layer 2.5: over the top, under an open jacket. An outer layer clears it, and its `hide_under: ["outer"]` cuts the part a jacket hides (behind the collar) in the fit step (`wardrobe_lib.hide_covered`), which otherwise poked up to 39 mm through the collar in motion. The deform check now measures the chain under the jacket, so the poke can't return unseen. | Claude |
| `boxers-plaid-v1` | Plaid boxer briefs, kind `underwear` (layer 0): trousers listing `underwear` in `over` keep `clear_over_by_kind` clear of them, and the covered part follows the trousers' weights (`wardrobe_lib.follow_covering_layer`) | Codex, #163 |

Most references will need more:
- hoodies, windbreakers and other jackets;
- graphic tees;
- shorts and skirts;
- caps, durags and other headwear;
- dresses.

A garment is made once and every character after that reuses it. Claude or the builder makes it, by this route, in a PR that Claude reviews:
1. **Build it:** on an approved body, with the MC's garment scripts (`art/source/hood-hero/protagonist-mc/likeness-v1/pipeline/garment_lib.py` and the `c2` to `c7` scripts) or a Meshy text-to-3D model fitted with them, with no logos, lettering or real-product shapes.
   - **Loose parts** (a hood down, and next a hood up, a scarf, a loose tail or strap) are not drawn into shape by formula alone. Build the part in the shape it really lies in, pin the seam where it is attached, and let `art/pipeline/character/wd_drape.py` (Blender's cloth solver) settle it against the body and the garment it hangs on, before UVs and textures are made. Check it against a photo of the real garment from the angle the player sees.
     - **The worked example** is the pullover hoodie's hood (`build_hoodie_pullover.py`, 2026-12-10, against the owner's photos of a hoodie from behind). A hood down is two layers folded at the crown:
       - the back of the hood lies against the back;
       - the top of the hood lies over it, outer fabric out;
       - the crown is at the bottom, and the opening is up against the back of the neck.

       Each side of the hood is built that way, and gridded along the fold (a fan from the nape for the inner layer, a fan from the peak for the outer layer), so the fold is a clean row of vertices. The solver then settles it for 30 frames. The hood is mirrored left to right, and pushed off the body (18 mm at the neck) and off the hoodie (4 mm). The build prints `hood_verts_inside`, which must be 0 for both.
     - **What didn't work** (so nobody repeats it):
       - a hood built up round the head and swung back hangs open and shows its inside;
       - a hood pulled down over the head inside the solver crumples into a knot at the collar;
       - a grid that crosses the fold tears the hood's edge.
     - **Fitted parts:** anything that must stand off the skin in motion (a collar, a neckline) stays a fitted part. The hood is sewn to the hoodie's collar roll, not to the neck.
   - To look at a top on its own, render the built garment on the body with `node scripts/review-character.mjs --raw <file.glb> --top` (front, back, side, night).
2. **Bind it:** `wd_extract.py` binds it to the shared body topology and writes `art/wardrobe/<gid>/`.
3. **Add it to the catalogue,** with all of these fields:
   - kind, layer, clearance;
   - `covers`, `over`;
   - `lod`, `recolor`;
   - source, notes.
4. **Prove it:** fit it to at least three library bodies (a lean male, a heavy male, an older female) and pass `check_deform` on each, with renders in `art/wardrobe/previews/`.

## Acceptance criteria (Claude's review, and what the owner sees)

| Area | Accepted when |
| --- | --- |
| **Likeness** | From 3 m and from 1 m, the face reads as the reference: jaw, nose, lips, eyes, hairline, facial hair, skin tone. |
| **Hair and skin** | No torn, smeared or shard-like texture, and no visible seam where the head meets the neck, in the three.js face sheet, by day and by night. The body's skin matches the neck. |
| **Clothing** | Each garment reads as the reference's (shape, colour, layering), with no real logos or lettering, and nothing floating or fused. |
| **Deformation** | `deform` passes. In the motion sheet, no skin or lower layer shows through at the neckline, shoulders, hems or ankles. Hems stay over the shoes when running. |
| **Motion** | Idle, Walk and Run play in the city without foot sliding at the game's speed, and the shared clips play on the character. |
| **Budget** | `check` passes on the `npc` profile. |
| **Process** | `build_report.json` shows every step `ok`. Any script change, new garment or hand fix is listed in the PR with before and after sheets. The PR lists the Meshy task and credits. |

## Mobile budgets (`npc` profile, provisional)

| Item | Budget | Why |
| --- | --- | --- |
| Triangles | 8,000 to 30,000 | Several share the street on an iPhone. The MC, the one hero, is about 82,000. |
| Compressed file | at most 2.6 MB | First load on mobile data. The test build without a head measured 1.6 MB. |
| Materials (draw calls) | at most 8 | Body skin, head skin, head hair and one per garment. |
| Textures | garments 512 px, head colour 1024 px, head normal 512 px | KTX2 in GPU memory. The dry run's head normals at 1024 px were 2 MB of a 3.6 MB file. |
| Skin influences | at most 4 per vertex | The skeleton standard. |
| Clips in the file | Idle, Walk, Run | Everything else comes from the shared library. |

These budgets are provisional. They will be tightened from iPhone profiling of the C3 benchmark in the city, never loosened (00I).

## Proof run (2026-12-09)

The driver was run end to end on a stand-in: `body-male-young-lean-v1` at 1.78 m, a head cut from the Meshy civilian `civ-reservoir-m-01`, sneakers, tinted jeans, a tinted tee and the chain. Every step passed: 29,997 triangles, 2.1 MB, one skin, the skeleton check and `check-character` on the `npc` profile. Sheets: `art/pipeline/character/previews/`. The run fixed four defects in the template before anyone else could meet them:
- head normal maps at 1024 px pushed the file to 3.6 MB;
- compression split the one skin into seven;
- the body's skin colour came from the neck, not the face;
- scan geometry below the neck cut was kept.

The face is torn because the stand-in is a whole-body Meshy face, which is the defect a dedicated Meshy head avoids. It proves the mechanics, not the likeness. The C3 benchmark needs a real, owner-approved head.

## What the process can't check yet

Claude's review still has to catch these by eye:
- **Likeness:** no automated face comparison.
- **Texture tears** on the head: the three.js face sheet shows them.
- **Puffer stretch under a raised arm, and the bicep:** these need corrective shapes, which the game doesn't play yet (AGENTS.md 00C, the MC's open items).
- **Clothing on the Meshy head** above the neck cut at the back (a collar or hood): stage 3's by-eye gate and the three.js neck sheet catch it.
- **Stand collars on short bodies:** the puffer's collar reads tall on the shortest library body.
- **Clothing under the bust:** an outer layer follows the bust more closely than real cloth would.
