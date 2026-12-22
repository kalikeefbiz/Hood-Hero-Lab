# Astra runtime (Motion Lab III) for the city

Copied from BHLab `main` at 64c1dbf by `node scripts/sync-astra.mjs ../BHLab`: the runtime
(`character/3`, `hero/deform.js`, `hero/pose.js`), the body types (`bodies/`) and the outfits and
jewelry (`wardrobe/`). The script only rewrites import paths and packs the garments for phones.
BHLab is the source of truth: when something changes there, run the script again, don't edit the copies.
The `.d.ts` files are this repository's own, typing only what the city calls.

A changed head or body is a new model file. For Mega, from BHLab's `mega/Mega.glb`:
`node scripts/compress-astra.mjs ../BHLab/mega/Mega.glb public/assets/models/characters/astra/mega.glb --drop Hoodie,Denim,Chain --thin MG_Head=0.35`

Joker, Dizzy and Baby Canon wear nothing of the base clothes, so all of them are dropped:
`node scripts/compress-astra.mjs ../BHLab/joker/Joker.glb public/assets/models/characters/astra/joker.glb --drop Hoodie,Crewneck,Chain,Denim,LowTops,Base --thin JK_Head=0.35`
(`dizzy/Dizzy.glb` and `baby-canon/BabyCanon.glb` the same way with `DZ_Head` and `BC_Head`, keeping `Base`).

The Southside's neighbors share BHLab's blank dressed body, reshaped in the browser to a body type:
`node scripts/compress-astra.mjs ../BHLab/bodies/base.glb public/assets/models/characters/astra/neighbor.glb --drop Chain`

`src/strip/player/astraAvatar.ts` draws a character on this runtime: Astra's 68-joint skeleton and
live motion (dual-quaternion skinning, 13 corrective shapes), not the canonical city skeleton.
