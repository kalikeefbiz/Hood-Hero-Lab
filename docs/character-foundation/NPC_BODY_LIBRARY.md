# NPC body library v1

**Owner decision 2026-12-07:** the rest of the NPC cast gets bodies now, on the canonical skeleton, using the process that built `body-male-v1` (`NEW_CHARACTER_PROCESS.md`). This file is the shared spec. Who builds which body is in each agent's own brief (`docs/handoff/`).

**Scope: base bodies only.** No likeness, face, hair, clothing, textures or tattoos. Those come after the owner calls the male body and its animations finished and approves the benchmark outfit (`docs/handoff/body-v1-next.md`). A body that passes this file will not need rework when they arrive: clothing and heads are fitted to the body's surface and weights (`AGENTS.md` 00C).

## Why a library and not one body per character

- Clothing and heads are fitted **per body**. About 30 named NPCs would mean about 30 fittings of every garment. A small set of body shapes means each garment is fitted about a dozen times.
- Height is free: the city scales each character to its own `heightM` (`src/strip/characterAssets.ts`). Keep that scaling within about ±5% of the library body so proportions hold.
- Who uses which body is a one-line registry entry, so it is cheap to change when the owner answers `docs/questions/NPC_BODIES_FOR_VESPER.md`.

## The bodies

Every body: MPFB `hm08` base mesh (same topology and UVs as `body-male-v1`), the unchanged 82-bone `GameRig`, untextured `BodyClay`, A-pose, +Z forward, metres, feet on Z = 0. Ethnic macros stay at the neutral mix used by `body-female-v1` (0.3333 / 0.3333 / 0.3334): skin tone and face come from the likeness pass, never from the body.

The macro values are **starting points, not canon**. Tune `height` (the slider is not linear) until `node scripts/measure-body.mjs` reports the target, and record the final macros in the body's `manifest.json`. MakeHuman's age scale: 0.5 is 25 years, 0.1875 is 11, 1.0 is 90, linear between. So 0.35 is about 18, 0.55 about 31, 0.6 about 38, 0.75 about 57, 0.78 about 61.

| Body id | Sex | Age | Build | Target height | gender | age | muscle | weight | Batch |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `body-male-v1` | M | ~25 | lean, athletic | 1.85 m | 1.0 | 0.5 | 0.55 | 0.42 | exists (frozen, the MC) |
| `body-female-v1` | F | ~25 | average | 1.70 m | 0.0 | 0.5 | 0.45 | 0.48 | exists (PR #124) |
| `body-male-young-lean-v1` | M | 18–21 | lean | 1.80 m | 1.0 | 0.35 | 0.45 | 0.38 | A |
| `body-male-young-athletic-v1` | M | 18–21 | athletic | 1.84 m | 1.0 | 0.35 | 0.65 | 0.45 | A |
| `body-female-young-v1` | F | 18–21 | lean | 1.66 m | 0.0 | 0.36 | 0.40 | 0.42 | A |
| `body-female-adult-heavy-v1` | F | 30–40 | heavy | 1.66 m | 0.0 | 0.58 | 0.40 | 0.72 | A |
| `body-female-older-v1` | F | 55–65 | average | 1.62 m | 0.0 | 0.78 | 0.35 | 0.50 | A |
| `body-male-adult-average-v1` | M | 30–40 | average | 1.78 m | 1.0 | 0.55 | 0.50 | 0.50 | B |
| `body-male-adult-lean-v1` | M | 30–40 | lean | 1.80 m | 1.0 | 0.55 | 0.45 | 0.38 | B |
| `body-male-adult-heavy-v1` | M | 35–45 | heavy | 1.78 m | 1.0 | 0.60 | 0.50 | 0.75 | B |
| `body-male-older-average-v1` | M | 55–65 | average | 1.74 m | 1.0 | 0.75 | 0.40 | 0.50 | B |
| `body-male-older-heavy-v1` | M | 55–65 | heavy | 1.74 m | 1.0 | 0.75 | 0.40 | 0.75 | B |

`proportions` is 0.5 for all of them (`NEW_CHARACTER_PROCESS.md`: 1.0 reads too broad).

## What a delivery holds

One folder per body, `art/incoming/<body id>/`, the same layout as `art/incoming/body-female-v1/`:

- `<body id>.glb`: 82-bone `GameRig` and one skinned mesh, meshopt-compressed. Claude strips the baked validation clips at integration, since every body plays the shared library.
- `manifest.json`: id, height, pelvis height, triangles, size, the final MPFB macros, MPFB commit and licence (CC0), `thirdParty` and a line in `CREDITS.md`.
- `source/<body id>_game.blend` (clean game mesh and `GameRig`) and `source/<body id>_rig.blend` (the editable control rig).
- `previews/`: front, side, three-quarter and back at rest; Walk and Run mid-stride; the height line-up against `body-male-v1` and `body-female-v1`.

Do not copy the pipeline scripts into each body folder. Work from a scratch copy of the scripts on `main` (`art/source/hood-hero/body-male-v1/pipeline/`, plus the female macros in `art/incoming/body-female-v1/pipeline/step1_body.py`), change only `MACROS`, and commit the final macros in the manifest.

## Gates (all must hold; paste the output in the PR)

1. `node --experimental-strip-types scripts/check-skeleton.ts art/incoming/<id>/<id>.glb` prints `PASS`.
2. `step2_gamerig.py` reports 82 bones, 0 unweighted vertices, at most 4 influences.
3. `node scripts/measure-body.mjs <id>.glb=native <male-v1>=native <female-v1>=native` shows the height within 2 cm of the target and shoulders in the cast's range (`BODY_MALE_V1.md` §9).
4. The shared library plays on it: run the `retargetClip()` proof the way PR #124 did (every clip binds, feet on the floor, no console errors).
5. Look at every preview and write what you see in plain words, including flaws (candy-wrapper forearms, a crease under the jaw, hips collapsing in Squat, feet under the floor). A passing script is not a review.
6. The PR changes **only** `art/incoming/<id>/` folders.

## What stays out

- Any change to the skeleton, a bone, a clip or the checker. Propose it in `docs/questions/` (standard §5).
- Meshy credits: this route spends none.
- Likeness, clothing, hair, textures, tattoos, accessories, a face rig.
- Editing `body-male-v1` or any adopted body (frozen, 00C).
