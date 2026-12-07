# Making the base bodies look like our characters: what we need (paste to Vesper)

**For:** Vesper, on the owner's behalf. **From:** Claude, 2026-12-07.

## Where we are

Hood Hero now has two **owner-approved** base bodies (2026-12-07) on one shared game skeleton:
- **Male base:** 1.85 m, slim.
- **Female base:** 1.70 m.

Both are untextured "clay" bodies: no face likeness, skin, hair or clothes yet. They already carry the game's animations:
- a breathing, weight-shifting idle, with fidgets (looking around, rubbing his head, phone, hands in pockets);
- the urban walk, a stroll, jog, run and sprint;
- turns, jumps and aims.

Any character built on them gets all of that for free. The owner can see both on the body preview page.

The next step is turning these bodies into actual characters. Here is the split:
- **Claude:** the **male protagonist (MC)**, meaning his likeness, skin and hair, and **his first outfit**. Claude also reviews every character in the city and puts it into the game.
- **Gemini:** **the NPCs**, starting with Mega, Quanny and the rest of the cast, on the same base bodies and the same process. Its work goes to `art/incoming/<id>/` for Claude's review.

Below is everything we need from you to start. Where something is already decided in the Canon Bible, we say so; you only need to confirm or correct it. Each section ends with what we'll do if you can't answer yet.

## Ground rules for every reference

- **Original characters only.** Please don't send photos of real, identifiable people (celebrities, artists, anyone you know) as a face to copy. We can't build a character's likeness from a real person. Images you generate or draw for our own characters are what we need.
- **No real brands or logos.** Clothing, sneakers and jewellery should be original designs: no real logos, swooshes, monograms or recognisable sneaker models.
- **Gang symbols are wanted.** Colours, symbols, hand signs, graffiti tags, tattoos and clothing details for every faction help the city read right. Send them as flat images.
  - **Recommendation:** each faction's own designs, which can draw on real street culture without lifting a real gang's exact insignia. The owner decides.
- **How to shoot references (this matters more than anything else):**
  - **Lighting and background:** even, flat light, with no strong shadows or coloured lighting, and a plain light-grey background.
  - **Views:** front, side and back of the full body in an A-pose (arms about 45° down), plus a front and side close-up of the head.
  - **Camera:** straight on, with no wide-angle distortion or perspective tilt.
  - **Size:** at least 2048 px on the long side, with no text or watermarks over the character.
- **Mark what is approved.** For each image, tell us whether the owner has approved it as canon or it is your proposal for the owner to approve.

## Owner answers, 2026-12-07

The owner sent six full-body front references and the build order below. Everything not answered here stays on each section's "if you can't answer yet" default. The images are approved looks; each one's notes say what we change when we build it.

**Build order:**

| # | Character | Builder | Reference | Notes |
| --- | --- | --- | --- | --- |
| 1 | **MC** | Claude | `art/source/hood-hero/protagonist-mc/ref/mc-a-pose.png` (same approved A-pose, resent) | Section A and B defaults apply: likeness, outfit and jewellery as the image shows. |
| 2 | **Quanny** `quanny` | Gemini | `art/source/hood-hero/quanny/ref/quanny-front-2026-12-07.png` | Shirtless, chest and arm tattoos, short locs under a blue bandana, blue bandana at the left hip, plaid boxers over a belt, baggy dark denim, blue and white sneakers. The image is illustrated: build it at the same realism as the other references. |
| 2b | **Ty Ty** `ty-ty` | Gemini | Quanny's face (twins) | **Owner:** like Quanny but **no gang colours**, a **different haircut**, and a **clean-cut, fly look with glasses**. Built from Quanny's head so the twins share a face. |
| 3 | **Mr. Lewis** `mr-lewis` | Gemini | `art/source/hood-hero/mr-lewis/ref/mr-lewis-front-2026-12-07.png` | Older, grey beard, worn brown jacket over a check shirt, green canvas shop apron with pens, brown trousers, work boots. |
| 4 | **Flacco** `flacco` | Gemini | `art/source/hood-hero/flacco/ref/flacco-front-2026-12-07.png` | Replaces `ref/front.jpg` as his look: short twists, black leather puffer vest over a dark hoodie with a grey crown print, gold chain, diamond studs, neck tattoo, ripped mid-wash denim, black-and-white bandana at the right hip, black and white sneakers. |
| 5 | **Westside ordinary resident** | Gemini | `art/source/hood-hero/dre-reservoir/ref/dre-front-2026-12-07.png` | **Named by Claude at the owner's request:** **Dre** (proposed id `dre-reservoir`). Young adult, short twists, neck and sleeve tattoos, faded black "RESERVOIR / StixxCity" tee with a street photo print, silver chain and watch, stacked light-wash ripped denim, white and black high-tops. Codex registers the record. |
| 6 | **Westside mechanic** `reggie-auto` | Gemini | `art/source/hood-hero/reggie-auto/ref/reggie-front-2026-12-07.png` | **Canon change (owner):** the mechanic reference made for the Eastside is now the Westside mechanic, to diversify the Westside ethnically. He is **Reggie**, the Steward at No Refund Auto & Tires: a Latino man in his forties, slicked-back hair, goatee, sleeve tattoos, a grimy work shirt, cargo work pants, a red shop rag and work boots. The patches change: the name patch reads **Reggie** and the shop patch reads **No Refund Auto & Tires**, not "Ramirez" and "Rio Gabriel Auto Repair". |

Mega isn't on this list, so he waits until the owner places him in the order.

**What we change in every build (standing rules, no answer needed):**
- **No real brand marks:** several of the sneakers carry real logos and real model shapes, so each pair is rebuilt as an original design. The colours stay the same.
- **Missing views are filled in:** the references are front views only, so side and back views are generated from them, and the owner reviews each character from all sides before it ships.

**Answered by the owner, 2026-12-07 (second message):**
- **Reggie** stays just "Reggie". **Ramirez** stays an Eastside character at Rio Gabriel Auto Repair, which keeps the existing Eastside canon work intact. The mechanic reference belongs to Reggie; Ramirez gets his own look later.
- **Dre** is fine. A near-clash to know about: an existing generic Reservoir resident is called **Drew** (`resident-reservoir`). Dre stays a separate new resident unless the owner prefers to give this look to Drew.
- **Mega:** his existing portraits in the repo are his look, and the owner can send more.
- **MC character sheets:** the owner sent two sheets:
  - `art/source/hood-hero/protagonist-mc/ref/mc-identity-sheet-2026-12-07.png`
  - `art/source/hood-hero/protagonist-mc/ref/mc-master-sheet-2026-12-07.png`

**What the MC sheets settle** (these answer section A, and most of B):
- **Views:** front, three-quarter, side and back of the body, plus head turnarounds and hair, skin, lip and eye close-ups.
- **Identity:** 1.83 m (6'0"), lean athletic build, age 18 to 22 at the start, mixed heritage with a light-brown complexion.
- **Personality to read in his look:** focused, observant, calculated, street aware, fits in anywhere.
- **Face and hair:**
  - **Hair:** long dark-brown curly hair in a low ponytail, with curls framing the face.
  - **Face:** a light goatee and brown eyes.
- **Jewellery:** stud earrings in both ears and a simple silver chain. A watch and bracelet come later.
- **Marks:** no tattoos at the start, and no gang colours or symbols, because affiliation is the player's choice.
- **First outfit:**
  - a black full-zip fleece hoodie, regular to slightly relaxed fit;
  - a white crew-neck tee, standard fit;
  - faded dark-indigo or washed-black denim, straight and stacked;
  - classic white leather low-top sneakers, rebuilt as an original design with no real model or logo.
- **Palette:** skin, hair, black, white, denim, grey and silver, with a navy accent.
- **Wardrobe:** the master sheet shows a layer stack and five outfits:
  - casual (the default);
  - street;
  - light layer;
  - cold weather;
  - clean fit.

  So the MC uses **separate, swappable garments** (option 2 in `MC_OUTFIT_SYSTEM.md`), starting with the default outfit. Claude builds them in that order.

**One conflict for the owner (Claude keeps the Canon Bible until told otherwise):**
- **The sheets say:** both sheets give his **origin as "Rio Gabriel (Angels-Leaning)"**.
- **The Canon Bible says** (owner-confirmed, 2026-12-03): he is an **unaffiliated Reservoir resident with Southside family roots**, and a Reservoir origin implies no faction lean. The sheets' other ties match canon: Mega is his cousin, and Panic is his incarcerated older brother.
- **Default:** canon stands, and the "Rio Gabriel" label is treated as a sheet error. His look doesn't depend on it either way.
- **If the owner means it:** it is a canon change, and goes through Vesper and the Bible first.

## A. The male protagonist's likeness (Claude)

What exists: the owner-approved A-pose of the current MC, `art/source/hood-hero/protagonist-mc/ref/mc-a-pose.png`. The Canon Bible says he is a young adult, "tall and slim", 1.83 m, with a light-brown complexion and a long curly ponytail, an unaffiliated Reservoir resident with Southside family roots.

**We need:**
1. **Is the approved A-pose his face?** Confirm it is still the likeness we are going for, or send the new one.
2. **Identity basics:**
   - his name, or confirm he stays "the MC";
   - his age;
   - his heritage and ethnicity, as far as it shapes his features;
   - his build: is "tall and slim" still right? The base body is 1.85 m standing, against 1.83 m in canon; we can match exactly.
3. **Head references:** a front view and a true side profile, neutral expression, with the hair pulled back so the hairline, ears and jaw are visible. A 3/4 view as well, if you can.
4. **Skin:**
   - **Tone:** a colour sample of his face and body skin in neutral light (a hex value is ideal), and the undertone (warm, neutral or cool).
   - **Marks:** any freckles, moles, scars, birthmarks or blemishes, with their place on the body.
5. **Tattoos:** for each one, where it is, how big it is, and the design as a flat image. Or confirm he has none.
6. **Face details:**
   - eye colour, and the shape and thickness of his eyebrows;
   - facial hair (none, stubble, mustache, goatee, beard), with its shape and length;
   - teeth: natural, or a grill (which teeth, what metal).
7. **Hair:**
   - the curl type and colour;
   - its length when it's down;
   - how the ponytail is tied and where it sits;
   - the edges and hairline (lined up or natural).

   Please send front, side and back views of the hair itself.
8. **Jewellery he always wears:**
   - **Earrings:** which ears; stud or hoop; size; metal.
   - **Chain:** length, thickness, and any pendant (original design).
   - **Other:** rings, a watch, bracelets.
9. **How realistic:** one or two images at the level of realism we're aiming for. For example, "grounded and realistic, like a modern open-world game" or "slightly stylised". The current city and the Mega, Quanny and Mr. Lewis models are the existing look.

**If you can't answer yet:** Claude builds his likeness from the approved A-pose image. Skin, eyes and hair follow that image, there are no tattoos and no facial hair beyond what it shows, and the jewellery is what it shows. Any of it can be changed later without redoing the body.

## B. His first outfit (Claude)

The approved A-pose shows: an **open black zip hoodie over a white tee, dark denim, white sneakers, a chain and earrings**. The game's wardrobe already has a starter outfit of a white tee, standard denim jeans and white court sneakers (no hoodie item yet).

**We need:**
1. **One fixed look, or a real wardrobe?** This is the open question in `docs/questions/MC_OUTFIT_SYSTEM.md`.
   - **What changed:** the new base body has no clothes of its own. So the natural way now is separate garments that fit the body and can be swapped from the game's wardrobe.
   - **Recommended:** separate garments (that question's option 2), starting with this one outfit.
2. **Is the A-pose outfit the first outfit?** Confirm it, or name a different one.
3. **For each garment:** front and back references, either worn on the body or laid flat.
4. **Fit and how it's worn:**
   - **Hoodie:** slim, regular or oversized; its length; zip open or closed; hood down or up; sleeves pushed up or not.
   - **Tee:** fitted or loose; its length; tucked or not.
   - **Jeans:** slim, straight or baggy; how they sit at the waist (natural, or sagging with the waistband showing, and if so, what shows); stacked at the ankle or cuffed.
   - **Sneakers:** low or high top; colours; an original design (no real model).
   - **Socks:** whether they show.
5. **Material and colour:** the fabric (fleece, cotton, denim wash), the colours (hex values if possible), and new and clean, or worn and faded.
6. **Graphics:** any print on the tee or hoodie, as a flat image (original design), or plain.
7. **Wardrobe names:** should the hoodie become a wardrobe item, and should the starter outfit include it?
8. **Next outfits:** a short list in priority order. Optional, but it helps us plan.

**If you can't answer yet:** Claude builds the A-pose outfit exactly as the image shows it, as separate garments: regular fit, hoodie open with the hood down, plain tee, straight dark denim at a natural waist, plain original white low-tops. It matches the game's starter outfit plus the hoodie.

## C. The NPCs (Gemini builds; Claude reviews)

**We need:**
1. **The order to build them in.** Suggested:
   1. Mega
   2. Quanny
   3. Flacco
   4. Ty Ty
   5. Mr. Lewis
   6. Mookie
   7. the Angels trio (Dizzy, Baby Canon, Joker)
   8. Justice and Pablo
   9. the six Stewards
   10. the named ordinary residents
2. **Are existing images and models the look to keep?**
   - **The portraits** in `art/source/hood-hero/`: six of Mega, plus Dizzy, Baby Canon, Joker and the Angels trio. Are they the approved likenesses?
   - **The older 3D models** of Mega, Quanny, Flacco and Mr. Lewis: should the new versions look like them, or be rebuilt from new references? Those models predate the shared skeleton and are moving onto it.
3. **One character sheet per character**, in the same shape as section A:
   - **Identity:** canonical id, age, height and build, and which base body (male or female).
   - **Face and skin:** complexion (a colour sample), front and side head references, eyes and brows, facial hair.
   - **Hair:** style, with front, side and back views.
   - **Marks:** tattoos (placement, plus the design as a flat image) and scars.
   - **Look:** the signature outfit, garment by garment as in section B, and jewellery.

   The Canon Bible already has short descriptions for some characters (for example Dizzy: "fashionable, curly Edgar haircut"; Joker: "dark-skinned, tall and athletic"). Please expand those into full sheets.
4. **Variant looks:** a character with more than one look needs each one listed. For example, Mega with and without his chain: the chain is stolen in The Chains, and portraits of both exist.
5. **Quanny and Ty Ty are twins:**
   - Are they identical or fraternal?
   - What tells them apart at a glance: hair, clothes, jewellery, or how they carry themselves?
6. **Women:**
   - **Approval:** please approve the female base body's look (1.70 m, average build) so it can be built on.
   - **Who:** the canon has female characters among the Stewards and residents: Miss Denise, Ms. Tonya, Keisha, Miss Pat and Shay. Each needs a sheet, or a "build from the description" approval.
7. **Faction looks.** For the Blocc Boys, Splash Gang, Gabriel's Angels, Back Street, the Blips and Mudgang, plus police and ordinary civilians: their colours, what members typically wear, and the symbols, hand signs, tags and tattoos that mark them (flat images, please).
8. **Ordinary residents** (crowds and named residents without a full sheet):
   - **Variety:** the mix by neighbourhood of age range, build, complexion and style. For example, the Reservoir looks different from Rio Gabriel or the Nawf.
   - **How many:** how many distinct looks each neighbourhood needs.
   - **What to avoid.**

**If you can't answer yet:** Gemini starts with Mega from the existing approved portraits, then Quanny from his existing model, and stops after each for the owner's approval. Nobody else is built until their references or a "build from the description" approval arrive.

## D. Two decisions that affect everything

1. **The base bodies.** **Decided 2026-12-07:** the owner approved both bodies as built (male 1.85 m, female 1.70 m).
   - **Fallback:** the approved versions are saved as frozen copies.
   - **Each character starts from a duplicate:** the protagonist and every NPC begin as a copy of the approved base.
   - **Height and build:** a character that needs a different height or build (for example the MC at canon 1.83 m) gets it in their own copy, never in the base.
2. **Where the characters' clothes and hair come from.**
   - **Recommended:** fit clothes and hair to the base bodies, so every character keeps the shared skeleton and animations. Use Meshy for garments, hair and props where it helps; it spends credits, and we'll quote each spend first.
   - **The alternative:** keep making whole characters in Meshy, as the older models were made. That gives faster first looks, but each one needs refitting to the skeleton, and the faces have shipped with texture problems before.

## How to send it

Upload images in the chat with the owner, named by character and view (for example `mc-head-front.png`, `mega-outfit-back.png`). Claude stores them under `art/source/hood-hero/<character>/ref/`. Text answers can go in the chat, or as replies to this file's sections.
