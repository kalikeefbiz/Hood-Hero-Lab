# Black House street cast

The playable block on `astra/street-level` fits three principal characters, the player, Lil Deuce and Mookie. Background walkers use their lighter rigs. The functions in `scripts/street-cast/index.mjs` build the cast from the source assets at build time. Generated files in `dist-street/people` are disposable.

## Bringing another likeness into the block

1. Inspect the source skeleton in its bind pose. Keep its facial surface, UVs and identity. Check the jaw landmarks and cut in `neck.mjs` before fitting the continuation into the shirt. A clean silhouette at rest can hide a broken join. Inspect the underside of the jaw through a full look back and the first quarter second of a fall.
2. Fit the shoulder line, sleeve volumes, trouser rise, palms and footwear to measured joints. Check `model.mjs` and the character choices in `outerwear.mjs` before adding an ID. A new ID alone will pick up defaults meant for an existing actor.
3. Keep the four strongest skin influences per vertex normalized. The three intermediate joints around each shoulder, elbow, hip and knee inherit the measured bend, including during physical collapse. The two garment morph channels on each of `BrushedCotton` and `Twill` are in left, right order. A deep unilateral bend should compress fabric on that side only.
4. Keep the shoe tread on the `Leather` mesh. The current outsole sampler uses the lowest 21 mm of the bind mesh and reconstructs its deformation with the corresponding foot and ball weights. Update the sampler and its tests together if a shoe introduces more joints or a raised sole.
5. Add the actor to the exporter and test fixture in `src/tests/streetCast.ts`. Verify their own reach, forward gaze, supporting foot, stride speed and clothing clearance in the street scene.

## Runtime order

`Body.update` evaluates the locomotion and occupation clips, then layers stance and arm motion. Hip loading precedes contact placement. The feet alternate support during stationary changes of stance, with a separate cycle for moving sideways. The shoe solver handles the residual slope under the tread. The upper body resolves attention, hand contacts and gestures before the fall takes over. Cervical and garment deformation follow the resulting pose. This order lets the same neck and sleeves work during an interruption or an uncontrolled landing.

## Reproducing checks

```sh
npx tsc -p .
npx vitest run src/tests/street*.test.ts src/tests/combat.test.ts
npm run build:street -- --test
python3 -m http.server 4173 --directory dist-street-test
```

Start the encounter from the menu. The test build uses a manual clock. In the browser console, `streetTest.step(1.2)` advances 72 ticks and returns the current positions. `streetTest.portrait(1, -0.4, 2.2, 1.2, 0.08)` frames Deuce in the existing scene. Indices 0 and 2 select the player and Mookie. Check an interrupted phone gesture, a turn while speaking, changes of stance, acceleration into a run and a fall from motion. Also check the ordinary follow camera and touch controls in the production build made with `npm run build:street`. Production runs in real time and omits these test hooks.

The automated checks cover topology, segment length, garment response, neck volume, stance slip, ground clearance, attention and directional falls. They do not establish sustained frame rate on an actual phone or validate every clothing intersection.

## Movement and interruptions

`Rhythm` modulates stride length and cadence independently of navigation. The gait rotates the pelvis and chest in opposition, with separate timing for the three leads. Retune the profile against actual travelled distance. Use `Leg.touchdown` for the sound cue. Cycling a clip through its midpoint does not guarantee a landing.

`Conversation.prepare` shifts weight before the legs solve. Its gesture accents follow the speaking duration and intent. `Continuity` integrates each arm's residual rotation before `Reach.trace` checks the resulting knuckle displacement in the moving root frame. Full contacts and the physical fall take priority. During a phone interruption the gaze releases first and the right hand targets the moving hip.

To see both transitions in a normal run, let Deuce speak for a few seconds before intervening. Restart and look toward Mookie by the parked cars when the encounter breaks out. In the test build, use `streetTest.portrait(2, 0.46, 1.55, 1.16, 0.06)` to see the phone close up. The regression cases exercise slow walking, relative cadence, a spoken challenge and the interruption of a phone gesture.
