# Body foundation v1: decisions for the owner (paste to Vesper)

**Context.** Claude built a new male base body and game skeleton for Hood Hero from free tools: MPFB (MakeHuman) plus Blender's Rigify. The body is 1.85 m tall (1.84 m standing, the MC's height) and slim, untextured, with no clothes or likeness yet, on an 82-bone game skeleton. You can see it on `body.html` (iPhone-sized movement test) and in the contact sheets in `art/source/hood-hero/body-male-v1/previews/`. The full report is `docs/character-foundation/BODY_MALE_V1.md`. Work has stopped here for your visual approval, as the brief asked.

## 1. Approve the body as the foundation?

- **Options:** approve as is / approve with changes (say which: height, build, proportions) / reject.
- **Default:** none. This needs your eyes. Until approved, nothing is built on it (no likeness, no clothes, no game wiring).
- Changing build or height is cheap: it is one line of MPFB sliders and a re-run of the scripts.

## 2. Where production movement should come from

The validation clips were keyed by hand, because this environment cannot reach motion-capture libraries. Only GitHub is reachable. They prove the skeleton and the skinning, but they move stiffer than a real person.

- **Options:**
  - (a) allow network access to one free mocap source, such as the CC BY 100STYLE dataset on Zenodo, or CMU mocap;
  - (b) the owner supplies clips (Mixamo or Moveset exports), which Claude retargets to this skeleton;
  - (c) keep improving the hand-keyed clips.
- **Decided 2026-12-06:** (a). `zenodo.org` is allowed. The next step is retargeting 100STYLE locomotion (CC BY 4.0, credit required) onto this skeleton.

## 3. Skeleton scope

- The skeleton has fingers and corrective helper bones, but no face bones (no facial animation).
- **Options:** keep / add a face rig now.
- **Recommended default:** keep. Add a face rig only when dialogue close-ups need one.
