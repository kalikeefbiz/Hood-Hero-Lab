# Third-Party Credits — `body-female-v1`

- **MPFB (MakeHuman Plugin for Blender) 2.0.18** — base humanoid mesh (`hm08`), female anatomical macro targets (`gender = 0.0`), and `rigify.human_toes` template.
  - Repository: https://github.com/makehumancommunity/mpfb2
  - Pinned commit: `3dd4b202ab5c2f1ac47e391d89302e0258ca3803`
  - License: Code GPLv3; **assets CC0 1.0** ("The MakeHuman team makes no claim whatsoever over exports, renders and saved files made with MPFB", `LICENSE.md` §D). Commercial use and redistribution permitted.
- **100STYLE Motion Capture Dataset** the `WalkStroll` and `Jog` clips in `body_female_v1.glb`, retargeted to this body and trimmed to loops (credit required wherever they ship).
  - Source: Ian Mason, Sebastian Starke and Taku Komura, "Real-Time Style Modelling of Human Locomotion via Feature-Wise Transformations and Local Motion Phases" (2022), https://doi.org/10.1145/3522618, Zenodo record https://doi.org/10.5281/zenodo.8127870.
  - License: **CC BY 4.0**.
- **Meshy text-to-motion:** `Idle`, `IdleLookAround`, `IdleRubHead`, `IdlePhone` and `IdlePockets`, generated for the owner (2026-12-07) and retargeted to this body (`art/source/hood-hero/body-male-v1/pipeline/step3g_prompts.json`).
- **Walk:** measured from an owner-supplied video reference (pose landmarks only, `art/reference/motion/README.md`), with a Hood Hero style layer.
