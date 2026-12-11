# BlackHouse Character Validation Lab

**Live:** https://kalikeefbiz.github.io/Hood-Hero-Lab/character-lab.html
**Code:** `character-lab.html`, `src/strip/lab/` (Claude). **Baseline:** [`character-lab/BASELINE_2026-12-11.md`](character-lab/BASELINE_2026-12-11.md).

## Purpose

The Lab is the production gate for characters. Before a character goes into the city, it is loaded here and put through eleven standard deformation and motion tests on the owner's iPhone. The Lab measures; it never fixes. It doesn't edit, re-export or re-weight any model, skeleton or clip, and it adds no corrective shapes or bones.

It loads each character through the game's own path:
- **The same `Avatar` class** that draws the player and the NPCs (`src/strip/player/avatar.ts`).
- **The same loader setup** as the city: GLTFLoader with Meshopt and KTX2, and the same Basis transcoder.

So the materials, skinning, wardrobe dressing, clip retargeting and scale it shows are what ships.

It is development infrastructure: no game state, no saves, nothing linked from play. Its only links are from `body.html` and the README.

## The gate

1. **Load.** The builder or Claude loads the new character in the Lab.
2. **Review.** On the iPhone, the reviewer plays each test, looks at the joints, reads the indicators and taps **PASS**, **FAIL** or **N/A** with a note.
3. **Export.** **Export report** saves the JSON report. That report is the gate record. Commit it to `docs/character-lab/reports/<id>-<date>.json` with the character's PR.
4. **Owner review.** **A character enters production only after the owner has reviewed its Lab report.** A FAIL goes back to the step of the pipeline that caused it (CHARACTER_LIKENESS_PROCESS.md: fix it where it starts). The fix is never lowering a check.

The report's `gate` field says whether every test has a verdict and lists any FAIL. It records the review; it doesn't approve anything.

## Using it on the iPhone

- **Top bar:**
  - **The character picker:** changing it reloads the page, which frees the last character's GPU memory.
  - **Device:** shows the stats panel.
  - **The eleven test buttons:** a coloured dot marks a verdict.
- **Play:**
  - Play or pause, a scrub bar and the speed (1×, ½×, ¼×, 0.1×).
  - Preset cameras aimed at the joint under test (Knee, Behind knee, Armpit and so on). A preset follows the joint.
  - **Free orbit:** drag to orbit, pinch to zoom, two fingers to pan. Touching the view also hands the camera to you.
  - **Runtime test:** **Measure 6 s** and **Crowd ×8**.
- **View:**
  - **Shaded:** as shipped.
  - **Wireframe.**
  - **Bones:** the skeleton drawn over the model.
  - **Weights:** a heatmap of the chosen bone's weight, blue 0 to red 1. It starts on the joint under test.
  - **Influences:** bones per vertex. Magenta marks unweighted or stray vertices.
  - **Strain:** each edge's stretch at the last measurement (for clips, the worst frame).
- **Readouts:** what the test checks, the indicators, and the character's skin-weight facts.
- **Verdict:** PASS, FAIL or N/A, a note and the reviewer's name, plus **Export report** and **Copy**.
  - Verdicts are kept in this browser's `localStorage` under `hh-character-lab-v1:<id>`, never a game save key.

## The tests

**Static tests** (1 to 5 and 9) are procedural poses. They are written in `src/strip/lab/suite.ts` as anatomical turns on joint roles, so they need no animation assets.
- A turn is stated in the character's own rest frame, so it means the same on every rig whatever its bone roll: "thigh 115° forward" or "aim the upper arm straight up".
- `aim` and `total` turns reach the same pose from an A-pose or a T-pose rest.
- Roles resolve to the canonical skeleton's bones first, then the legacy rigs still in the game: Meshy's 24 bones, the 36-bone Rigify rig and the old board Quanny (`rig.ts`).
- A joint the rig lacks is listed and left at rest.
- Each pose eases in for 1.2 s, holds for 1.6 s and eases out for 1.2 s. The feet are kept on the floor. Readouts are taken at the middle of the hold.

**Motion tests** (6 to 8) play the character's own clips, starting with the clip the game itself plays for that role.
- A clip the character lacks is reported as **MISSING CLIP**. It is never faked or silently substituted.
- Sprint takes a `Sprint` clip if the character has one. Otherwise it measures the game's Run, its top gait, and says so.

| # | Test | What runs | What the reviewer judges |
| --- | --- | --- | --- |
| 1 | Deep squat | Pose: thighs 115° forward, knees 140°, feet flat, torso leaning forward | Hips, knees and thighs keep their volume: no collapse behind the knee, no flattened buttocks, no groin tear |
| 2 | Bicep flex | Pose: elbows to a 145° bend | The inner elbow folds without the forearm passing through the bicep; the point of the elbow keeps its shape |
| 3 | Overhead reach | Pose: arms straight up, clavicles raised | The shoulder cap stays round and the armpit stretches without tearing |
| 4 | Torso rotation | Pose: about 65° of twist over still hips, forearms pronated 70° | The waist twists evenly, without candy-wrapping |
| 5 | Closed fist | Pose: every finger joint curled toward the palm, the thumb across | The knuckles keep their shape and no finger passes through another. N/A on a rig with no finger bones |
| 6 | Standing idle | Clip: the game's idle | Breathing, balance, weight shift, planted feet |
| 7 | Sprint | Clip: `Sprint`, else the game's Run | Knees and hips at full flexion, arm drive, no pops between frames |
| 8 | Sudden stop | Clip: the game's `Stop` | Momentum through the torso, compensation, feet planting without skating |
| 9 | Seated posture | Pose: hips and knees at 90° on a seat at knee height | Hip compression, the lap, clothing at the hips |
| 10 | Clothing | Poses 1 to 4 and 9 in turn | Garments follow without poke-through, floating, stretching or tearing. N/A without separate garment meshes |
| 11 | Runtime | The game's Run (or walk, or idle), live | On the iPhone: frame rate alone and in a crowd of eight, and the character's draw calls, triangles, bones, morph targets and texture memory |

## Automated readouts

The readouts are **indicators, not verdicts**. Green, amber and red say where to look, and the reviewer decides.
- Every figure is read from the skinned vertices exactly as three.js draws them (`SkinnedMesh.getVertexPosition`).
- At rest, every edge measures 1.000× and every probe 0%. The page checks this (`__lab.selfCheck()`) and so does the e2e test.

- **Joint volume vs rest.**
  - Each probe takes the drawn surface around a joint: skin, and garments where they cover it. It keeps vertices within a radius of the joint, driven mainly by that limb's bones.
  - It compares their mean squared distance from the limb's axis (the line through the joint) with the rest pose. That is a cross-section, and so a volume, proxy.
  - "Thinnest 5% keep N% of radius" shows a crease or a collapse.
  - The bands are set so the approved base bodies read amber at their deepest bends: **watch** below −20% or under 45% of the radius, **high** below −45% or under 20%.
- **Edge stretch and squash.** Every unique mesh edge's length, posed against rest, for skin and garments separately:
  - the extremes, with the mesh, the driving bone and the edge's rest length;
  - the 1st to 99th percentile;
  - the worst meshes;
  - the count of edges stretched above 1.5× or squashed below 0.5×.
- **Skin weights (whole character):**
  - the most influences on any vertex, and a count of vertices at each influence count;
  - unweighted vertices (weight sum under 0.5);
  - sums off 1 by more than 1%;
  - **stray weights:** an influence of 0.05 or more from a bone over 30 cm away (scaled to height). These are listed by bone.
- **Motion:**
  - the largest joint turn between 30 fps frames, to catch pops and flips. A sprint's legs turn 20° to 35° a frame, so **watch** starts at 40°;
  - **Idle:** chest movement (a breathing proxy), pelvis travel (weight shift), how far the pelvis sits off the centre of the feet, and foot travel;
  - **Stop:** pelvis excursion, chest turn against the final stance (compensation), and foot travel while settling;
  - a single-frame "clip" is flagged.
- **Device:**
  - live: frame rate, frame time, and the scene's draw calls and triangles;
  - the character's triangles, draw calls, vertices, bones, morph targets, and an estimate of its texture memory (compressed textures from their mip data, others as RGBA8 plus mips).

**Limits:**
- **Volume helpers are not driven in the static poses.** The volume helpers (`*_helper` bones) are MPFB correctives whose motion is baked into the library clips. Procedural poses leave them at rest, so the static tests measure the skin's own deformation without that correction. The base bodies are in the baseline as the reference: a character worse than its base body has a problem of its own.
- **Poke-through is judged by eye.** Skin poking through garments isn't automated.
- **Hidden geometry still counts.** The figures include geometry hidden under clothes (the MC's neck seam is under his puffer collar). Look before you judge.
- **The frame rate is only real on the device.** A desktop or container figure says nothing about the iPhone.

## Report format

Format `hood-hero-character-lab-report`, version 1, built by `buildReport()` in `characterLab.ts`.

```jsonc
{
  "format": "hood-hero-character-lab-report", "version": 1,
  "generatedAt": "ISO time", "build": "commit from build-info.json, or dev",
  "device": { "userAgent": "…", "pixelRatio": 3, "screen": "390x844", "gpu": "Apple GPU" },
  "character": { "id": "mc", "label": "…", "group": "player|npc|legacy|body", "usedIn": "…", "model": "assets/…glb",
                 "rig": "canonical|meshy|rigify|legacy-quanny", "bones": 83, "heightM": 1.848, "clips": ["game:idle", "…"], "note": "…" },
  "reviewer": "name",
  "gate": { "complete": false, "failed": ["…"], "unreviewed": ["…"] },
  "weights": [Readout], "runtime": [Readout],
  "tests": [{ "id": "squat", "n": 1, "name": "Deep squat",
              "source": "procedural pose (suite.ts) | <clip> (<file>) | MISSING CLIP",
              "status": "measured|missing-clip|not-applicable|not-run",
              "readouts": [Readout], "verdict": "PASS|FAIL|N/A|null", "note": "", "verdictAt": "ISO time|null" }]
}
// Readout: { "key": "volume.knee L", "label": "…", "value": "-33% (21% of radius, 512 verts)", "flag": "ok|watch|high|info", "raw": -0.33 }
```

Baseline runs add `selfCheck` and `nativeHeightM` to the report. They write no frame-rate figures.

## Adding a character

- **A city NPC:** nothing to do. Every model registered in `src/strip/characterAssets.ts` appears in the Lab automatically, built exactly as `living.ts` builds it.
- **Anything else** (a player avatar, a body, a character not yet in the city): add one entry to `LAB_CHARACTERS` in `src/strip/lab/characters.ts`.

```ts
{ id: "new-id", label: "Name", group: "npc", usedIn: "Where the game uses it",
  spec: () => ({ model: "assets/models/characters/npc/new-id.glb",
                 clips: { idle: "…glb#Idle", walk: "…glb#Walk", run: "…glb#Run", stop: "…glb#Stop" },
                 height: 1.8, clipSpeed: { walk: 1.5, run: 4.0 }, phaseSync: true }) },
```

- **A rig with other bone names:** add its names to the aliases in `rig.ts`. The spine is found by structure (the bones between the pelvis and the neck), so it needs no alias.

## Adding or changing a test

Tests, poses, probes and cameras are data in `suite.ts`. A change to a test changes every character's gate, so treat it like a standard (AGENTS.md 00I):
- Raise the bar, don't lower it.
- Say why in the PR.
- Rerun the baseline.

To rerun the baseline:

```
npx vite --host 127.0.0.1 --port 5180 &
node scripts/character-lab-baseline.mjs http://127.0.0.1:5180/        # PW_CHROMIUM=/path/to/chrome if needed
```

It writes `docs/character-lab/baseline/<id>.json` for every character, plus `index.json`.
