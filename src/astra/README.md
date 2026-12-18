# Astra runtime (Motion Lab III) for the city

Copied unchanged from BHLab `main` at a5afbde (`character/3/{rig,motion,gait,world,grip,contact}.js`,
`rig.json`, `support.json`; `hero/deform.js` and `hero/pose.js` with their import paths shortened).
BHLab is the source of truth: when Astra's body or motion changes there, copy the files again.
The `.d.ts` files are this repository's own, typing only what the city calls.

`src/strip/player/astraAvatar.ts` draws a character on this runtime: Astra's 68-joint skeleton and
live motion (dual-quaternion skinning, 13 corrective shapes), not the canonical city skeleton.
