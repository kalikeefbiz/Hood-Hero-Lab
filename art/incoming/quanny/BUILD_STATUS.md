# Quanny likeness build (quanny-alt reference)

Built by Claude on 2026-12-10 with `build_character.py`, on the owner's instruction to finish the Blocc Boys without new Meshy spend.

## Head: his own earlier model, no new scan

No Meshy head task was run (owner: no Meshy expenditure). Quanny's earlier approved in-game model (`art/source/hood-hero/quanny/quanny_source.blend`) already wears the quanny-alt look: long twists, the royal-blue paisley bandana as a headband. Its head was cut above the shoulders into `head/head.glb` and grafted like a Meshy head (`head.reused_from`, a new `character.json` field; credits 0).

- **Alignment:** 2.53 mm residual (limit 4), the old model at 1.145 x this body's face size.
- **Gate by eye:** the face reads clean in the three.js sheet, no tears; bare neck all round.

## Build

- **Body:** `body-male-young-lean-v1` at 1.90 m (his established height), Walk v2 (planted) and the library Run.
- **Outfit:** blue and white low-tops (one tint, so they read blue), blue plaid boxers, faded-black baggy jeans, the black belt, the blue paisley bandana from the pocket. Shirtless (`shirtless: true`, Codex's config fix from `codex/npc-quanny`).
- **Tattoos:** chest script and both sleeves (procedural blackwork).
- **Result:** every step `ok`; 29k triangles, 8 materials, `check` PASS on `npc`, skeleton PASS. Walk 1.61 m/s, Run 4.41 m/s (measured at his height).

## Defects found and fixed in the shared step that caused them

- **Belt over baggy jeans:** the waistband rode out through the belt in every clip (30 verts). The belt now carries the trousers under it (`carry_under`: their waistband takes the belt's weights) and keeps 6 mm off them.
- **Boxers through the jeans in Run (23 to 27 verts):** the part of the boxers the trousers cover is cut, keeping a 1 cm band under the waistband, covered scraps with nothing visible are dropped, and the band showing above the jeans moves with their waistband (`hide_under` on `boxers-plaid-v1`, `follow_covering_layer(near_gap)`).

## Still open

- **Likeness:** the face is the earlier model's, not a new scan from the quanny-alt head panels. It is the same character and look; a paid head would sharpen it.
- **No chain:** six garments plus tattooed skin made 9 materials (limit 8). The thin chain was dropped.
- **Tattoos are procedural**, not the reference's "Blocc Boys" chest script or his exact pieces.
- **Shoes:** a tint colours the whole court shoe blue; the reference's white panels need a two-tone shoe.
