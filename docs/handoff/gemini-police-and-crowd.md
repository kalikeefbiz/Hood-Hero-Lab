# Police and the street (Gemini, with G6 Stage 3)

Vesper's police patrols (CCJ-02A/B, `docs/CCJ_02_INTEGRATION.md`) run on your street simulation. Vesper owns what the police decide, in `src/sim/police.ts` and `src/systems/PoliceState.ts`. You own everybody else on the sidewalk. Three pieces of this are yours; do them as part of Stage 3, after the police are on `main`.

1. **Who fights, and why.** `streetDispute` in `src/sim/police.ts` picks the first two adults standing side by side near the player, so two friends out walking together (`withIds`) start swinging at each other. Give it a pair with a reason, from what Stage 3 knows: rivals on the same block, two people hustling the same corner, rough blocks more than quiet ones, late more than early. Keep the function's record and report calls as they are, and agree any change to that file with Vesper first.
2. **What everybody else does.** People walk past a fight as if it weren't there. Some should stop and watch from a distance, some cross over or turn round, and the street should settle afterwards. The live fight reaches the crowd as `ctx.fight` in `StreetCrowdSim.step`.
3. **What a patrol does to a block.** The officers' positions are in `getStreetPeople()` with `kind: "police"`. People hustling on a corner can drift off when one comes, and come back after. Rough ground and gang turf should read the same with and without an officer on it.

Don't add a second police presence: `pickClockKind` no longer makes unnamed police, and the roster is Vesper's. Keep turf as data that can be swapped, because the owner plans a new Nawf territory layout. Claude draws whatever you put in `doing`; ask for a pose if you need one that doesn't exist (watching, backing away).

**Check:** in 20 minutes of play on one street, no pair of friends fights, a fight draws a reaction from the people near it, and `scripts/sim/street-audit.ts` and `scripts/sim/patrol-audit.ts` are no worse than on `main`.
