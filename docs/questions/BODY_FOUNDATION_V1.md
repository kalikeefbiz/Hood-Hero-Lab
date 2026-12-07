# Body foundation v1: decisions for the owner (paste to Vesper)

**Context.** Claude built a new male base body and game skeleton for Hood Hero from free tools: MPFB (MakeHuman) plus Blender's Rigify. The body is 1.85 m tall (1.84 m standing, the MC's height) and slim, untextured, with no clothes or likeness yet, on an 82-bone game skeleton. You can see it on `body.html` (iPhone-sized movement test) and in the contact sheets in `art/source/hood-hero/body-male-v1/previews/`. The full report is `docs/character-foundation/BODY_MALE_V1.md`. Work has stopped here for your visual approval, as the brief asked.

## 1. Approve the body as the foundation?

- **Decided 2026-12-06:** the body's **skeleton** is the canonical skeleton for every human character (`docs/character-foundation/HUMANOID_SKELETON_STANDARD.md`). The body's look (height, build, proportions) is still waiting for your visual approval below.
- **Decided 2026-12-06: the skeleton is approved** as the canonical foundation (the owner: telling Claude to standardise the work was the approval).
- **Corrected 2026-12-07: the body and its animations are not finished.** The owner is supplying references for more custom, frame-by-frame animation work (a confident urban walk first). Likeness and clothing wait until the body is finished.

- **Decided 2026-12-07: the owner approved both base bodies** (male 1.85 m and female 1.70 m) and moved on to likeness. Frozen copies are in each body's `approved/` folder; every character starts from a duplicate (AGENTS.md 00C).
- Changing build or height is cheap: it is one line of MPFB sliders and a re-run of the scripts.

## 2. Where production movement should come from

The validation clips were keyed by hand, because this environment cannot reach motion-capture libraries. Only GitHub is reachable. They prove the skeleton and the skinning, but they move stiffer than a real person.

- **Options:**
  - (a) allow network access to one free mocap source, such as the CC BY 100STYLE dataset on Zenodo, or CMU mocap;
  - (b) the owner supplies clips (Mixamo or Moveset exports), which Claude retargets to this skeleton;
  - (c) keep improving the hand-keyed clips.
- **Decided 2026-12-06:** (a). `zenodo.org` is allowed.
- **Done 2026-12-06:** Walk and a new Jog are 100STYLE motion capture fitted to this body (CC BY 4.0, credited in `BODY_MALE_V1.md` §1 and on `body.html`). See them on `body.html`.
- **Still open: a run at game speed.** 100STYLE's neutral takes are slow: the walk is about 0.8 m/s, and the "run" is a compact jog peaking at 1.9 m/s. The game walks at 1.6 m/s and runs at 4.2 m/s. Run, Sprint and the weapon run stay hand-keyed for now.
  - **Options:**
    - (a) allow one more free source with real runs, such as the CMU motion capture database (free to use, though not under one of our listed licences, so the owner must accept that) or a CC BY or CC0 run pack;
    - (b) the owner supplies run clips (Mixamo or Moveset), which Claude retargets with the same script;
    - (c) keep the hand-keyed runs.
  - **Recommended default:** (c) until the body is approved, then (a) or (b). Claude carries on with (c); it is reversible.

## 3. Skeleton scope

- The skeleton has fingers and corrective helper bones, but no face bones (no facial animation).
- **Options:** keep / add a face rig now.
- **Recommended default:** keep. Add a face rig only when dialogue close-ups need one.

## 4. One-hand aim: does it match your references? (added 2026-12-06)

`AimOneHand` is built from your security-camera clips, used for posture only. It is on `body.html` ("Aim one hand", with the stand-in pistol) and in `previews/12_reference_aim_1h.png`.
- **The pose:** body turned side-on and leaning away from the line of fire; gun arm straight out at shoulder height with the slide up; head looking along the arm; free fist tucked up at the gun-side shoulder, elbow down; feet wide.
- **Decided 2026-12-06:** the two-hand and one-hand aims stay **separate stances**, used to vary how characters shoot (`BODY_MALE_V1.md` §14).
- **Still open:** approve the pose, or say what to adjust (how side-on, gun height, fist position, a sideways tilt of the gun, the stance).
- **Next after approval:** moving while aimed (`BODY_MALE_V1.md` §14). **Default:** not started until you OK the held stance.

## 5. Fix the hands, hand placement and toe dip in clips you already reviewed?

- **Decided and done 2026-12-06:** approved and applied. The 2H aim, the weapon-low run, Run, Sprint and Jump were rebuilt. Their poses stay as you reviewed them; only the hands and feet changed (`BODY_MALE_V1.md` §13).

## 6. How much slower is movement while aiming? (added 2026-12-06)

Your direction: an aiming player or NPC still moves freely in every direction, slightly slower; the lowered one-arm weapon carry is full speed.
- **Decision needed:** the speed while aimed, as a share of normal speed.
- **Options:** 90% (barely slower) / 80% / 70% (clearly slower) / a different value for sideways and backwards than for forwards.
- **Decided 2026-12-06: 80%** in every direction while aimed, 100% with the weapon lowered.
- Whether moving also makes a shot less accurate is a combat rule. That is Codex's call, or yours, and is not decided here.
