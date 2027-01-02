# Astra runtime (Motion Lab III) for the city

Copied from BHLab `main` at ca040d2 by `node scripts/sync-astra.mjs ../BHLab`: the runtime
(`character/3`, `hero/deform.js`, `hero/pose.js`), the body types (`bodies/`), and the library animations the city plays (`clip.js`, `moves/`). The script only rewrites
import paths. BHLab is the source of truth: when something changes there, run the script again, don't edit the
copies. The `.d.ts` files are this repository's own, typing only what the city calls.

`src/strip/player/astraAvatar.ts` draws a character on this runtime: Astra's 68-joint skeleton and
live motion (dual-quaternion skinning, 13 corrective shapes), not the canonical city skeleton.

**2026-12-28:** only `bodies/types.js` is newer, from BHLab eea568f (three rebuilt characters and the police). Astra's
milestone 02 changes to the gait, aim and fit are not in yet: Keith wants to wait for Astra to finish. Mega's relaxed
stand, which sits in the same BHLab file as the new aim, is `src/strip/player/relaxedStand.ts` until then.

## People

Everyone but the player is **baked**: BHLab's own code dresses them, then `scripts/bake-cast.mjs` saves the
visible surface as one mesh with one picture, at three levels of detail
(`public/assets/models/characters/cast/<id>.glb`, drawn by `src/strip/player/castModel.ts`).

A face, body, outfit or tattoo changed in BHLab reaches the city like this, and nothing else has to change:

1. If the body or figure changed (`bodies/types.js`), run the sync script above. The file and the figure go together.
2. `node scripts/bake-cast.mjs ../BHLab <id> [<id> …]` (about 30 seconds each; BHLab needs `npm ci` once).
3. Look at them on a phone: `strip.html?sandbox&lineup=<id>,<id>` or `?sandbox&review=<id>`.

A new person: somebody in BHLab's `wardrobe/gangs.js` needs only their id. Others get a line in
`scripts/bake-cast/people.mjs`. Then add them to `ASTRA_CAST` in `astraAvatar.ts`, once the owner has approved the look.

**Passersby, and neighbors whose heads are put on here**, are recipes in `scripts/bake-cast/crowd/people.mjs`: a scanned
head from `art/incoming` (`scans.mjs` says how it sits), what is changed about it, a body type and clothes.
`node scripts/build-crowd.mjs ../BHLab <id>` makes the model (30 seconds; needs BHLab's `tools/mc-likeness` set up), then bake
it as above. Their heads are sewn up, thinned to 6,000 triangles and given a fresh picture (`rewrap.mjs`), so each file is
about half a megabyte. Who can be out in which hood, and what is dyed, is `PASSERSBY` in `src/strip/crowdLooks.ts`.
See them all with `strip.html?sandbox&lineup=people`.

The player's model is the exception: `astra/mc.glb`, packed with `scripts/compress-astra.mjs`. From BHLab's `hero/MC-scan.glb`:
`compress-astra.mjs <in> <tmp> --drop Base/tee`, then `pack-pictures.mjs <tmp> <out> --bumps 1024`. The dropped part is the
bare arms and shoulders under his hoodie, which showed through at the wrist. Keep them once he can take the hoodie off.

## Passersby

`src/strip/crowd.ts` draws the unnamed people of the street simulation (`src/sim/streetCrowd.ts`): no names, never in a
save. Three dozen baked people (`crowdLooks.ts`), a dozen or so to a hood, and their clothes get their own colours. `?crowd=<n>` fixes how many there
are (0 for none); otherwise the number follows the phone's frame rate.
