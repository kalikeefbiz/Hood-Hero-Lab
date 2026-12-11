# MC likeness v1 (Claude, in progress)

**Starting point:** a duplicate of the owner-approved `body-male-v1` (2026-12-07). It is copied byte for byte from `../../body-male-v1/approved/`, so git stores no second copy until it changes. **The frozen base is never edited.**

**References** (owner, 2026-12-07), all in `../ref/`. These are the authority:

| File | What it fixes |
| --- | --- |
| `mc-head-front-2026-12-07.png`, `mc-head-side-2026-12-07.png` | Face, skin, eyes, goatee, earrings, hairline, curls, ponytail and its black tie |
| `mc-body-front-2026-12-07.png` | Full-body front, in the first outfit |
| `mc-identity-sheet-2026-12-07.png`, `mc-master-sheet-2026-12-07.png` | Turnarounds, material close-ups, palette, wardrobe layers and the next outfits. Their "origin" label is a known error; the Canon Bible stands. |

**Specification:**
- **Body:** 1.83 m, lean athletic, 18 to 22, mixed heritage, light-brown skin.
- **Face and hair:** brown eyes, a light goatee, and long dark-brown curly hair in a low ponytail with face-framing curls.
- **Jewellery:** studs in both ears and a simple silver chain.
- **Marks:** no tattoos and no gang colours.
- **Outfit:** separate, swappable garments, starting with the default outfit:
  - a black full-zip fleece hoodie, regular fit;
  - a white crew tee;
  - straight, stacked dark washed denim;
  - original white low-tops, with no real logo or model.

**Progress:**
- **Step 1, done 2026-12-07:** `pipeline/l1_height.py` writes `mc_l1.blend`.
  - **Height:** 1.8501 m to 1.8300 m, a factor of 0.98913. 601,470 location keys were scaled with it.
  - **Skeleton check:** passes.
  - **Floor sweep** (`pipeline/floor_sweep.py`): every clip's lowest point matches the base within 0.1 mm (−4.2 mm to +1.0 mm).
  - **Integration note:** the player's clip speeds scale by the same factor (about 1% slower) when this body goes into the game.

- **Step 2, first pass done 2026-12-07: face, skin and hair.** Writes `mc_l2.blend`; the owner reviews `previews/face_review_v1.png`.
  - **Head scan:** Meshy multi-image-to-3D from the two head references, about 30 credits. Task `01a24f03-27e3-7397-9904-9892f71b713f`.
  - **2a, alignment** (`pipeline/l2a_align_scan.py`): ICP with scale on the central face. Median residual 2.7 mm, 3.7° of rotation.
  - **2b, face and skin** (`pipeline/l2b_fit_bake.py`):
    - **Face fit:** 2,480 face vertices fitted, mean 2.1 mm, max 7.2 mm, smoothed.
    - **Texture:** the scan's colour baked onto the body's own UVs (`textures/mc_skin_basecolor.png`, 2048 px). It fades on the neck into an even body tone, #956c55.
  - **2c, hair** (`pipeline/l2c_hair.py`):
    - **Mesh:** curls, ponytail and tie taken from the scan, 30k triangles, double-sided.
    - **Texture and rigging:** `textures/mc_hair_basecolor.png`, 1024 px, skinned to `head`.
  - **Known for pass 2:** a small dark artifact at the nostrils; the curls look faceted up close; and the earrings show only as part of the skin texture until step 4.

- **Owner, 2026-12-07:** the first face pass is good enough to continue.
- **Step 4, done 2026-12-07: jewellery** (`pipeline/l4_jewellery.py`). Writes `mc_l4.blend`; preview in `previews/jewellery_v1.png`.
  - **Studs:** a glossy stone at each earlobe, skinned to `head`.
  - **Chain:** a silver chain of 152 real interlocking links, 0.64 m (about 25 in), 9.7k triangles.
    - **Shape:** smoothed into a hanging curve and kept 3 mm off the skin.
    - **Skinning:** weights from the nearest body surface, at most 4 influences.
  - **Step 3** (hair) was folded into step 2c.


**Owner review, 2026-12-07: face and clothing NOT approved.**
- **Face:** "way more definition in the jaw and chin, a more square face" in the reference. The model reads soft and generic ("too simple").
  - **Why:** step 2b moved only the central face, by 7 mm at most, so the generic MPFB jaw, chin and cheek shape stayed.
  - **Also:** the colour came from Meshy's regenerated texture, not the photos, and there was no normal detail.
- **Clothing:** the body-offset shells read as plain, pyjama-like surfaces: no folds, structure, seams, zip, drawstrings, pockets or denim.
- **Next:** v2 techniques, below.

**v2 plan (Claude, 2026-12-07):**
- **Face:**
  - **Whole-head shape:** fitted with MPFB's own face shapes (square head, jaw and chin width, chin prominence and height, cheekbones), solved against the scan and the photo silhouettes.
  - **Detail:** a landmark wrap over the whole head, jaw and neck included, for what remains.
  - **Normal map:** baked from the 4.8M-vertex scan, for pores, lip lines and the jaw edge.
  - **Colour:** projected from the owner's front and side photos, not Meshy's regenerated texture.
  - **Review:** overlays against the references at every step.
- **Clothing:** real garments, not shells.
  - **Recommended:** pattern-cut panels draped by Blender's cloth simulation onto the body, for true folds and structure, then baked and weighted.
  - **Detail:** modelled zip, drawstrings, cuffs, pockets and seams, plus fabric textures (fleece, cotton, washed denim) with normal maps.
  - **Not available:** MakeHuman's topology-fitted clothing packs would fit this body directly, but this environment can't reach them (blocked network).

**Head v2: the Meshy head, whole (owner direction 2026-12-07; face approved: "the face looks much better").**
- **Why:** the owner asked to use a generated head instead of reshaping the base head. No facial animation is planned (dialogue is on-screen text), so a head with fixed eyes and mouth works. The photo-landmark fit (`f2_landmark_fit.py`) was dropped: it did not settle and could not give the jaw definition.
- **Source:** the Meshy multi-image head already made from the owner's front and side photos (task `01a24f03…`). No new credits were spent.
- **Pipeline** (`pipeline/mh1_meshy_head.py`; base `mc_l2.blend`, output `mc_head_v2.blend`):
  - **Weld:** Meshy splits its mesh at every texture seam; it is welded first, or decimation leaves cracks and shards (`l2a_align_scan.py` now welds before reducing).
  - **Skin and hair:** split by the texture colour, keeping only large connected skin regions. Small patches inside the skin count as skin.
  - **Triangle budgets:** 20k skin and 36k hair, decimated separately (one pass spent everything on the curls and flattened the face).
  - **Textures:** each part gets its own texture layout and 2048 px colour and normal maps, baked from the dense head (Meshy's own layout smears when decimated).
  - **Neck seam:** the head's skin and the body are each cut by a level plane at 1.555 m. The head's lowest 2.5 cm is drawn onto the body's neck, moved straight out from the neck's centre line, so it never climbs. The body ends 5 mm higher, hidden under it.
  - **Seam blending:** over the last 3 cm the head's colour fades to the body's skin and its bump detail to flat. The surface normals on the ring are copied from the body.
  - **Skinning:** the neck tube keeps the uncut body's own weights. Chin, jaw, face, hair and ponytail follow `head`, fading in from 4.5 to 7.5 cm above the seam.
- **Bugs fixed on the way, so the next run doesn't repeat them:**
  - **Stale group handles:** a vertex-group handle taken before a modifier is applied is stale afterwards. Writes through it went nowhere and left 2,000 vertices unweighted, which tore the neck in the jog. The group is re-fetched now, and `unweighted_verts` is reported (must be 0).
  - **Texture colour space:** Blender's baked buffer is linear, so the fade is done on the saved PNG.
  - **Fade gaps:** the cut leaves quads, so the head mesh is triangulated before the fade.
- **Checked:**
  - **Poses:** front, three-quarter, side and back; HeadNeck, Jog and IdleRubHead frames: no tearing at the neck.
  - **Export:** `check-skeleton` PASS. 75k triangles (head 56.7k, body 18.2k), 10.1 MB after compression.
- **Open:**
  - **Curls:** they still read slightly crumpled up close.
  - **Throat shadows:** low-poly shadow edges show on the throat in the EEVEE previews. The model is clean with shadows off; check it under the game's lights.
  - **IdleRubHead:** the hand sinks into the curls (the hair is bulkier than the old head).
  - **Old work to redo:** v1 jewellery (chain) and clothing were built on the old head and get redone on this one.
- **Previews:** `previews/head_v2_meshy_compare.png` (owner photos vs head), `previews/head_v2_poses.png`.

**Steps:** each one is checked before the next.
1. Height to 1.83 m in this copy, then confirm the clips still keep the feet on the floor (`check-skeleton`, body-preview floor sweep).
2. Head shape fitted to the front and side views, then the skin and face texture projected from them. The owner reviews the face up close.
3. Hair: a curly ponytail with the face-framing curls, plus the tie, on `hair_` auxiliary bones if it needs to move.
4. Jewellery on `acc_` bones.
5. Default outfit as separate garments fitted to this body (weights transferred, no floating shells), checked in idle, walk and jog for poke-through at the neckline, shoulders, hems and ankles.
6. Export, review in the city and on the body preview, then wait for the owner's approval before it replaces the current MC in play.

**Body v2: athletic build and muscle definition (owner direction 2026-12-07; awaiting owner review).**
Owner: arms, chest, abs and legs read "basic", "a body that wasn't sculpted to have defined biceps, forearms, triceps, collar bone". Changed in the MC's copy only; `body-male-v1/approved` is untouched.
- **Build** (`pipeline/b1_athletic_build.py`): MPFB rebuilds the base body twice, at the approved macros (muscle 0.55, weight 0.42) and at muscle 1.0, weight 0.22, plus MPFB's local muscle shapes ×1.5 (pecs, lats, deltoids, upper arms, forearms, thighs, calves, stomach tone). The difference is added to BodyGame. The fit is exact (same vertex numbering, 0.0 mm residual), the feet are faded out so floor contact is unchanged, and no joint moves. Changes at p95: chest 28 mm, upper arm 18, abs 17, thigh 18, calf 14. A softer first pass (0.85/0.30/×1.0) read too soft.
- **Definition** (`pipeline/b2_definition.py`): 31 anatomical features are placed from grid renders of this body's rest pose and masked by bone weights: collarbone, pec edge, deltopectoral groove, sternum, linea alba, three ab lines, semilunaris, serratus, V-line, spine, erectors, shoulder blades, lat edge, deltoid borders, bicep/tricep split, bicep and tricep heads, forearm groups, quads, sartorius, vastus medialis, IT band, calf heads and shin. A 214k-vertex copy is displaced 1–4 mm and baked to `textures/mc_body_normal.png`, minus a plain bake so only the definition remains. Grooves darken at most 6% in `textures/mc_body_basecolor.png`. The arms carry a ×1.6–1.8 gain and the ab lines ×0.8 after the first review render.
- **Head:** re-grafted with `mh1_meshy_head.py` onto the new body, giving `mc_body_v2.blend`. The skeleton check passes, 20 clips, 10.2 MB compressed.
- **Shoulder:** `shoulder_helper` is already weighted (259 vertices) and turns at about half the arm's rotation in the clips. No re-weight was done; the review renders show no collapse in IdleRubHead. It will be revisited if the owner sees one in game.
- **Bug fixed:** `mh1_meshy_head.py` left the head textures unpacked (gated on `has_data`, which is false right after `reload()`), so `mc_head_v2.blend` pointed at scratch files and rendered scrambled. It now always packs and asserts that nothing is left unpacked. `mc_head_v2.blend` was repaired from the committed `textures/`.
- **Previews:** `previews/body_v2_poses.png` (IdleRubHead, Walk, Idle) and `previews/body_v2_views.png` (front, side, back), before and after.

**Owner, 2026-12-07: body v2 approved; next phase (clothing v2) started.**

**Garment references (owner, 2026-12-07)**, in `../ref/garments/`. They set the look of each garment in clothing v2:
- **Jeans** (`jeans-2026-12-07.png`): washed black with a mottled, marbled wash. Copper-orange contrast topstitching, a five-pocket front with a coin pocket, rivets, a metal shank button and a J-stitched fly. Lighter fade on the thighs and knees, and a straight leg that stacks over the shoe.
- **Tee** (`tee-2026-12-07.png`): plain white crew neck. Rib-knit collar, set-in short sleeves, and twin-needle hems at the sleeves and body.
- **Hoodie** (`hoodie-2026-12-07.png`): black fleece full zip. Silver zip and pull, a lined hood, metal eyelets, flat drawcords with metal aglets, a kangaroo pocket split by the zip, and rib cuffs and hem. The reference is zipped shut; the MC wears it **open** over the tee, as in `mc-body-front`.
- **Sneakers** (`sneakers-look-2026-12-07.png`): a look reference only, for a clean all-white leather low-top with a chunky cupsole, a stitched toe cap, flat laces and a padded collar. The pictured shoe is a recognisable branded model (side logo, toe perforations, tread), so it is **not copied**: the spec stays "original white low-tops, with no real logo or model".

**Clothing v2 progress** (nothing is in the game yet; each garment waits for the owner's review):
- **Handoff:** `docs/handoff/mc-clothing-v2.md`. The garment stack (body, sneakers, jeans and tee) is saved as `mc_outfit_stack_v2.blend`, the input for the outer layer. The owner replaced the hoodie with a puffer jacket, 2026-12-08 (`c6_puffer.py`, built from the owner's references); `c4_hoodie.py` stays as an alternative.
- **Jeans** (`pipeline/c2_jeans.py`, `previews/jeans_v2.png`): owner liked them, 2026-12-07, and asked for two fixes, both done (`previews/jeans_v2_fixes.png`):
  - **Laces showing through the front hem:** the clearance below the knee is now one smooth envelope over the ring and angle grid, instead of per-vertex radii that folded into shards and gaps. The nearest-surface push no longer runs below the knee, because it shoved the turned-in hem band out through the shell.
  - **Back waistband corner flaps:** the top edge is snapped level, smoothed, and turned in (3 mm in, 2.5 cm down), so it has thickness.
  - **New check:** the build fails if any shoe vertex above the hem line shows through the jeans (now 0).
- **Sneakers** (`pipeline/c5_sneakers.py`, `previews/sneakers_v2.png`): a new original white leather court low-top from Meshy text-to-3D, with no logos, text or perforations and no real model (preview plus refine, 30 credits). The 1.26 M-triangle model is the source:
  - **Weld, then decimate:** welded first, then decimated to 8,000 triangles per shoe. v1 decimated the unwelded mesh, which opened every UV island: that was the cracked look.
  - **Baked maps:** normal, colour and occlusion are baked onto new UVs. Occlusion comes from the high shoe alone, because the coincident low cage left grey patches.
  - **Fit:** at least 9 mm wider than the foot on each side, and mirrored for the right foot.
  - **Jeans:** re-run on the new shoe: 0 poke-through.
- **Tee** (`pipeline/c3_tee.py`, `previews/tee_v2.png`; awaiting owner review):
  - **Fit:** standard fit, 6 mm ease over the chest and shoulders, then it hangs. Below the chest the cloth sits at the widest point above it (5% taper, smoothed round a fixed torso axis), never closer than 6 mm to the body or 12 mm to the jeans at the hem. That hides the navel and abs as a real tee does.
  - **Construction:** loose set-in short sleeves; the hem (2.2 cm) and sleeve bands (1.8 cm) turned in; a crew rib collar that rises 1.7 cm, hugs the neck 5 mm off, and folds back inside.
  - **Neckline:** a smooth curve, 1.472 m at the throat, 1.545 at the sides and 1.525 at the nape, low-passed to 4 harmonics. A box cut left tabs; v1's lower cut read as a scoop; a cut below the flat trapezius line left horns.
  - **Surface:** off-white jersey with a faint heather and soft drape folds. Sunk seams with raised allowances (side and shoulder, a near-vertical armhole, underarm, collar), all defined in 3D, because seams following panel borders zigzag with the faces. Twin-needle stitching at both hems and below the collar, and rib knit on the collar.
  - **Weights:** the hem uses the same pelvis-leaning lookup as the jeans under it (`c2_jeans.py` `jeans_remap`), so the jeans' front hip no longer rises through the hem in the jog. The collar keeps 60% of its neck weight.
  - **Checks:** 0 vertices inside the body at rest and 0 inside the jeans. Idle, walk, jog and IdleRubHead are clean at the hem and sleeves.
  - **Known, for the owner's review:**
    - The neckline pulls toward a V when the head drops in the jog: neck_01 starts at 1.36 m, so the upper chest follows the head.
    - A small nick can show at the collar in idle.
    - The armpit skin pokes through at rest. It is covered skin, which the assembly step removes (body faces hidden under the garments).
- **Puffer jacket** (`pipeline/c6_puffer.py`, `previews/puffer_v2.png`; awaiting owner review; replaces the hoodie):
  - **References:** four product photos of a boxy retro down puffer the owner sent, 2026-12-08. Not committed: they are retail photos carrying a real brand's logo. Choices taken from them: all black, satin-sheen ripstop nylon, worn open, tall stand collar with no visible hood.
  - **No branding:** the chest and back logos in the references are left out, the same rule as the sneakers.
  - **Fit:** the hoodie's lining line (16 mm ease over the chest and shoulders, relaxed), but hanging straight down below the armpit with no taper (boxy), at least 8 mm off the tee, jeans and body. The hem is at 0.96 m, so the tee shows below it, as in the references.
  - **Down:** lofted off the lining line along smoothed normals, 36 mm median on the body, 25 mm on the sleeves, 39 mm at most. The loft is capped at 42% of the free space in front of each vertex (rays against the jacket itself), so the armpit and inner sleeve never cross.
  - **Baffles:** four body tubes of about 10 cm between the hem band (0.995) and the yoke seam (1.39), the yoke one big puff over the shoulders, and five sleeve rings from the shoulder cap to the cuff. Each tube is pinched to the lining at its stitch lines and a little fuller below its middle, where down settles. The stitch lines are edge loops in the mesh, so the silhouette shows them.
  - **Edges:**
    - **Hem:** a smooth 3.5 cm elastic ring drawn 9 mm in under the last tube. The first version followed the lining line there, which zigzags with the body's faces and faceted the band.
    - **Cuffs:** 3 cm elastic.
    - **Open front:** each edge rounds into a black zip tape.
    - **Facings:** every edge turns in as a facing, so the jacket shows its thickness when it swings open.
    - **Slider and pull:** metal, at the hem on the wearer's right.
  - **Collar:** an 8.5 cm stand collar, puffed and closed over its top, flaring a little at the open front, a little lower behind. Per column it moves out as a whole until it clears the neck and the hair below its top 2.5 cm (at most 25 mm), so the curls lie over the back of it. A per-vertex nearest-surface push caught the hair cards and shredded the back of the collar.
  - **Surface:** black ripstop (a 5 mm grid) with down-proof crinkle that gathers toward the stitch lines. Roughness runs from 0.36 on the crowns of the tubes to about 0.55 in the creases. Tonal stitching sits in every baffle crease, at the armhole and round the collar's middle; the elastic is gathered into pleats. Slanted zipped hand pockets on the lower front have dark coil teeth and gunmetal pulls.
  - **Weights:**
    - **Shell:** looked up on the lining line, not 4 cm out.
    - **Sleeves:** looked up 2.5 cm off the arm bone.
    - **Under the arm:** the body's side keeps no arm weight (faded by sleeve weight). At first the side lifted into a wing in IdleRubHead; it is now a small web.
    - **Hem, collar, cuffs:** the hem uses the jeans' pelvis-leaning lookup, the collar keeps 40% of its neck weight, and the cuffs take theirs from before the wrist.
  - **Checks (asserted):** 0 unweighted vertices. Outside the open front, 0 tee or body vertices from the hem to the chest are uncovered by the jacket, tested with rays straight out from the torso axis or the arm bone. A nearest-surface test miscounted where the sleeve passes the side. Idle, walk, jog, IdleRubHead and AimOneHand were checked visually.
  - **Size:** 24.7k triangles; one 2048 material (basecolor, normal, ORM), 54% coverage at about 0.86 mm per texel.
  - **Known, for the owner's review:**
    - A small web of fabric under a fully raised arm (IdleRubHead).
    - Slight saw-tooth shading where the body's stitch lines meet the sleeve at the armhole.
    - The hair pokes through the collar's top edge at the back in places.
    - The stand collar is a separate puffed band, not one piece with the shell.
- **Hoodie** (`pipeline/c4_hoodie.py`, `previews/hoodie_v2.png`; awaiting owner review):
  - **Fit:** black full-zip fleece, worn open over the tee. 16 mm ease over the chest and shoulders. Below the armpit it hangs from the widest point (3% taper), never closer than 8 mm to the body, tee or jeans, and ends at 0.935 m, below the tee hem.
  - **Construction:** loose set-in sleeves that narrow to rib cuffs before the wrist; a 5 cm rib hem band; both front edges finished with an 11 mm zip tape, with a slider and pull at the hem on the wearer's right.
  - **Hood:** lies down around the neck and over the upper back, with thickness and a tucked edge. Mirrored metal eyelets, flat drawcords hanging to about 1.215 m, and metal aglets.
  - **Surface:** brushed fleece with soft mottling. Sunk side, armhole, band, cuff and hood seams, all defined in 3D. A split kangaroo pocket with slanted openings, topstitching, silver zip teeth, and rib knit on the hem and cuffs.
  - **Weights:** the hem uses the same pelvis-leaning lookup as the jeans and tee. The hood and collar take their weights from below the neck, so they don't follow the head. The cuffs take theirs from before the wrist.
  - **Checks:** 0 unweighted vertices. Idle, walk, jog and IdleRubHead show no poke-through at the hem, cuffs or hood.
  - **Known, for the owner's review:**
    - The chest still reads slightly through the fleece.
    - The lying hood is bulky at the shoulders.
    - The texture packing is loose (50% coverage, about 0.8 mm per texel on the fleece). Fine at game distance; it can be tightened later.

**Game copy: 78k triangles (2026-12-08; awaiting the owner's review).**
- **Why:** the full export (`c8_export.py`) is 151k triangles, and the game's MC budget has been about 60k.
- **Pipeline** (`pipeline/c9_game_lod.py`; input: `c8_export.py`'s saved scene, run with `BLEND=`). The full-detail export stays the source; nothing here edits it.
- **Clothes and body:** each mesh is reduced by its own ratio:
  - puffer 24.7k → 12.3k;
  - jeans 20.8k → 9.4k;
  - tee 14.8k → 7.4k;
  - each sneaker 8.0k → 3.2k;
  - each hand 2.9k → 1.6k;
  - torso 2.9k → 2.2k.
  - Weights are limited to 4 influences and normalised. The garments stay separate and the body stays in regions, so clothing still changes. The Law-19 is not reduced.
- **Head 56.7k → 27.7k:**
  - **Why the hair is rebuilt:** it was 41k of the head's triangles and is one welded tangle of curls. Neither Blender's collapse nor meshoptimizer will reduce it; both stop near 40k.
  - **How:** it is voxel-remeshed at 2.5 mm, reduced to 12k, given its weights from the original hair, laid out afresh, and baked from the original (colour, and normal including the curl detail). The bakes are `textures/mc_head_hair_{basecolor,normal}_lod.png`.
  - **The skin (15.7k) is untouched:** its lowest ring is fitted exactly to the body's neck.
- **Checked:**
  - `check-skeleton` PASS, 20 clips.
  - Side by side with the full model in three.js (`previews/game_lod_v1.png`): at full-body distance the two are hard to tell apart; up close, the forehead curls are slightly softer.
  - No poke-through seen in Idle, Walk, Run, Rub head, Gun out (AimOneHand) and Squat.
- **Size:**
  - **Runtime copy:** with the repo's compressor (`quanny/pipeline/compress.mjs`: 1024 KTX2 textures, meshopt geometry) it is **10.4 MB**: textures 7.5 MB, geometry 2.5 MB, animation 1.0 MB.
  - **Against the 5 December MC:** 7.7 MB, with 6 textures.
  - **Why the textures cost more:** each garment keeps its own 20-texture set, so clothes stay swappable. One shared atlas would be smaller, but it would lock the outfit.

**Weapon socket and grips (2026-12-08).** Run in order on `c8_export.py`'s saved scene: `pipeline/c10_grip.py`, then `pipeline/c11_support.py` (each takes `-- in.blend out.blend`).
- **Socket:** a new auxiliary bone, `prop_weapon_r`, under `hand_r` (standard §2: a justified `prop_` bone).
  - Its head is at the gun's origin; it points along the barrel, and its roll keeps the gun's top up.
  - The Law-19 is parented to it, so any held prop goes in the same place.
- **Right hand (`c10_grip.py`):** the gun is seated in the hand, then each finger is curled until it touches.
  - **Seating:** the grip sits in the fist, between the palm and the middle, ring and little fingers. The aim is kept: the seat may turn at most 8°.
  - **Fingers:** the thumb wraps the far side (70°); the trigger finger lies straight along the frame (−25°), off the trigger; the other three close round the grip (95°).
  - **Checked:** no hand vertex inside the gun in AimOneHand, AimRaised or RunWeaponLow; 147 vertices touch it. The barrel points 4° left and 2° up of straight ahead in AimOneHand.
  - Preview: `previews/grip_one_hand_v1.png`.
- **Support hand in AimRaised (`c11_support.py`):** the left hand cups under the right.
  - **How:** the left palm is placed flat on the grip's left side, angled forward and down, so the fingers wrap over the right hand's fingers. An IK chain (upper arm, lower arm, their twist bones) takes the wrist there; then the position is refined to 1 mm.
  - **Baked into the clip:** the arm keys are rewritten. The hand blends into the grip only while it is within 40 cm of the gun (fully within 20 cm), so the raise and the lowering keep their own motion.
  - **Checked:** before, 180 left-hand vertices were inside the gun or the right hand; after, none, with 34 touching.
  - **Known:** the left thumb points forward under the trigger guard instead of lying along the frame. At game distance it reads as a two-hand grip.
  - Preview: `previews/support_grip_v1.png`.

**Combat clips on the canonical skeleton (2026-12-08).** `pipeline/c12_combat.py` (input: `c11_support.py`'s scene), with `pipeline/clip_lib.py`.
- **New clips:**
  - DrawOneHand 1.933 s (the gun appears at 1.033 s) and Holster 2.267 s (it goes at 1.067 s);
  - DrawTwoHand 2.967 s (appears at 0.467 s) and HolsterTwoHand 3.5 s (goes at 2.867 s);
  - IdleArmed, WalkArmed and RunArmed (loops);
  - RecoilOneHand and RecoilRaised (0.3 s);
  - Reload (1.6 s).
  - The lengths and prop moments are the 5 December MC's, so the game's show/hide times carry over.
- **How they are made:** no constraints. The gun is keyed along a path (waistband → lift → clear → aim), and the right hand follows it rigidly through the socket. The arm is solved by two-bone IK.
  - **Draw:** the gun is taken from the front-right waistband (appendix, flat against the body, muzzle down). The legs keep the idle stance; the upper body eases into the aim.
  - **Two hands:** the left hand joins on the way up and lands in c11's support grip.
  - **Reload:** the left hand goes from the support grip to the left hip, then under the grip to seat the magazine, then back.
  - **Armed loops:** the idle, walk and run with RunWeaponLow's carry on the right arm, keeping a quarter of the clip's own arm swing.
- **Helper and twist bones on every new or edited clip** (`clip_lib.Helpers`):
  - **Twist bones:** half the joint's twist, the rule measured on the approved clips (0.48–0.51).
  - **Volume helpers:** nearest neighbours on their joint's rotation, learned from the approved clips.
  - **Leave-one-clip-out check:** twists within 1°; helpers within about 10°, except in out-of-range poses.
- **AimOneHand fixed:** the free left arm no longer folds into the chest. It eases into the idle's hanging arm during the raise. AimRaised's helpers were recomputed after c11 moved its arm.
- **Previews:** `previews/combat_draw_v1.png`, `combat_twohand_reload_v1.png`, `combat_armed_recoil_v1.png`.
- **Known:** in the draw, the hand passes into the jacket's front panel at the grab, which reads as reaching under the jacket. The magazine is part of the gun mesh, so nothing drops during the reload.

**Puffer armpits (2026-12-08).** `pipeline/c13_deform.py` (input: `c12_combat.py`'s scene).
- **The fault:** with the arm raised (IdleRubHead, AimRaised), the puffer's side panel lifted with the sleeve into a flat sheet down to the waist. Panel vertices from 1.15 m up carried upper-arm weight (up to 1.0) and rose up to 41 cm.
- **The fix:** each vertex is classed as sleeve or body panel, by whichever is nearer at rest: the arm's bone line or the torso's surface. Body-panel vertices below the armpit seam (1.42 m) give up their arm weight: none below 1.18 m, easing back to full at the seam. Three light smoothing passes follow; then 4 influences, normalised. The sleeves are untouched.
- **Result:**
  - **The sheet:** in IdleRubHead it now ends at the chest instead of the waist.
  - **Stretched puffer edges:** Idle 109 → 94, Walk 61 → 32 (edges grown more than 1.2 cm and by more than half).
  - **Preview:** `previews/puffer_armpit_v1.png`, before above, after below.
- **Known, not fixed:**
  - **The armpit:** with the arm raised near vertical, the sleeve's underside still stretches into a short web. Weights can't remove that; it needs a corrective shape driven by the arm's lift at runtime (a glTF morph target that `avatar.ts` sets from the upper arm's angle), which is a new runtime feature.
  - **The bicep corrective:** needs the same mechanism, so it waits for that feature.

**Into the game (2026-12-08).**
- **Game copy:** 82k triangles, 11.9 MB, 31 clips, `check-skeleton` PASS. It is the player's model (`protagonistMC()`); the 5 December MC is kept as `?avatar=mc-dec5`.
- **Necklace (`c7_chain.py`):** no link crosses the tee or the body (both 0, asserted). In the game copy it is reduced to 30% (3.9k triangles).
- **Stop (`c12_combat.py`):** a run-out (run → walk → idle stance, 1.5 s) for the game's let-go-of-a-run one-shot. The 5 December MC had a motion-capture run-out; this one is built from the library's run and walk. A captured run-out in the shared library would be better.
- **`clip_lib` writes scale keys only on the volume helpers:** `check-skeleton` caught animated scale on core bones in the first export.
- **Known:**
  - **Separate skins:** the exporter writes one skin per garment (22). They share one joint list, and the test checks that.
  - **Size:** the file is 11.9 MB, against the 5 December MC's 6.9 MB, so a first load over a phone connection takes longer.

## Runtime copy recompressed (2026-12-10, city integration, owner-approved)
- **The problem:** the `protagonist-mc.glb` merged in C1 still carried 20 plain JPEG textures, 16 of them 2048². That is about 350 MB of GPU texture memory, more than twice the whole city, and iPhone Safari kept killing and reloading the tab.
- **The fix:** it was rerun through `art/pipeline/character/compress.mjs <live glb> <out> 1024`: KTX2 textures, about 25 MB on the GPU, 10.9 MB on disk.
- **Checks:** 31 clips kept; `check-skeleton` passes.
- **Known look change, accepted by the owner:** the puffer reads glossier after compression. Fix it in the compress step at the next rebuild. Evidence: `docs/handoff/mc-mobile-memory.md`.

## Idle arms clear the outfit (2026-12-10, owner playtest)
- **The problem:** standing idle, the MC's hands sat inside his loose jeans: invisible from the front, melted into his thighs from behind (the owner's iPhone screenshot). The shared library's Idle hangs the arms straight down, as authored on the bare base body; the puffer and the jeans make him wider than that.
- **The fix:** `art/pipeline/character/idle_arms.mjs` swings each upper arm out 9° about the body's forward axis on every Idle key, in the runtime GLB (textures and geometry untouched, written back with meshopt). The Idle animation records `idleArmsDeg: 9` in its extras, so a second run changes nothing. 6° cleared only the right hand.
- **Checks:** `check-skeleton` passes, 31 clips. Before/after (behind, then the fix from behind and the front): `previews/idle_arms_before_after.png`.
- **Not changed:** Walk, Run, the fidgets and the Stop run-out. The fidgets start from the old idle pose; the game cross-fades into them.
- **At the next full rebuild:** apply the same 9° in the clip step, so the source scene matches the game copy.

## Idle arms forward (2026-12-11, owner: "handcuffed behind")
- **The problem:** the library Idle carries the pelvis about 6 cm ahead of the shoulders, so the hands hung behind the thighs on every character (measured in the city: hands 6 cm behind the pelvis).
- **The fix:** `idle_arms.mjs` now also swings each upper arm forward 8° about the body's left axis on every Idle key (`idleArmsFwdDeg: 8`), applied to the runtime GLB. The hands now hang level with the pelvis, at the trouser side seam.
- **Not changed:** Walk, Run, the fidgets and the Stop run-out.
