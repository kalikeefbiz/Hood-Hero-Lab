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

**Steps:** each one is checked before the next.
1. Height to 1.83 m in this copy, then confirm the clips still keep the feet on the floor (`check-skeleton`, body-preview floor sweep).
2. Head shape fitted to the front and side views, then the skin and face texture projected from them. The owner reviews the face up close.
3. Hair: a curly ponytail with the face-framing curls, plus the tie, on `hair_` auxiliary bones if it needs to move.
4. Jewellery on `acc_` bones.
5. Default outfit as separate garments fitted to this body (weights transferred, no floating shells), checked in idle, walk and jog for poke-through at the neckline, shoulders, hems and ankles.
6. Export, review in the city and on the body preview, then wait for the owner's approval before it replaces the current MC in play.
