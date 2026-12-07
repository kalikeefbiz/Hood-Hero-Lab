# MC locomotion quality test (2026-12-06)

The owner's rigging research asked which stage makes characters look like static A-pose models pushed through running clips: rig, animation, retargeting or runtime playback. It asked for that to be isolated on the playable MC before anything else is commissioned. This file records what was measured and what it shows.

**Play it:** `gait.html?b=<planted glb>` in the Lab (a dev page), or the hosted [MC locomotion test](https://claude.ai/artifact/6sfqDwKwH2ezkd7BTikY6T). A and B are both the MC, on the same runtime (`Avatar`), at the same speed, filmed by the same camera. Each foot leaves a floor mark while it is down: a dot means planted, a streak means sliding, and no mark means the foot never reaches the floor.

## Method

- **In the game runtime:** a probe drives the real `Avatar` at fixed ground speeds of 0–4.2 m/s, with the same speed mapping the controller uses. It records world-space joints, then reports:
  - stance-foot slide;
  - the lowest ankle and toe heights, compared with the idle stance;
  - hips bob, yaw and roll;
  - arm swing, and arm flare away from the body;
  - knee range.
- **In Blender:** the same height and slide measurements on the source clips, before our build touches them. That covers Meshy's stock walk, Meshy's text-to-motion jog FBX, and our retarget of that jog.

## Findings

| Stage | Verdict | Evidence |
| --- | --- | --- |
| Rig | Not the main fault | The idle plants both feet (toe joint at 0.008 m). Walk proportions are normal: knee 11–76°, hips yaw 11°, roll 7.5°. Arm flare is 16–19° in the walk against 12° at idle, so there is little A-pose left in it. |
| Walk animation (Meshy stock) | **Floats** | At their lowest, the ankle sits 6 cm and the toe 5 cm above the standing contact height. This is the same in Blender on Meshy's own file. The right foot also wobbles about 0.2 m/s on the ground. |
| Run animation (Meshy text-to-motion) | **Source skates; the stride is too short** | In Meshy's own FBX the stance foot slides 0.9 m/s while the pelvis travels 3.4 m/s. Its stance feet sweep back at only about 2.5 m/s, a slow jog, but the game runs at 4.2 m/s. No single playback speed plants both feet (left 2.67, right 2.28 m/s). |
| Our build's run edits | **Make it worse** | The 1.25× bounce gives 17.5 cm of hips bob (a jog is about 6–10 cm), and the feet spend about 10% of the cycle on the ground. The 1.7× right-arm exaggeration flares that arm 35° away from the body: that's the "A-pose" look while running. The authored speed (4.18) came from the hips travel over one 1.6-second window, not from the feet. |
| Retargeting | Preserves, doesn't cause | Our retarget slides 1.1 m/s, where the source slides 0.9 m/s. The pinned Blender skills' `retarget.py` uses the same method as our `retarget_smpl.py`. |
| Runtime playback | **Skates in the walk-to-run blend** | Between 2.2 and 3.8 m/s the feet slid 0.5–0.9 m/s, because the walk rate was capped at 1.5×. The player only passes through this band while speeding up or slowing down, since steady speeds are 1.6 and 4.2. |

## What changed (on PR #119's branch, not shipped to the MC yet)

1. **The runtime blend is fixed** (`src/strip/player/avatar.ts`). The shared stride phase now advances at ground speed divided by the blended stride length. With the current clips, slide at 2.6 m/s fell from 0.76/0.92 to 0.51/0.77 m/s. The rest comes from the clips themselves.
2. **A Blender `plant` pass** (`build_mc.py`, variant config `pipeline/cfg_plant.json`). It lowers the hips to the standing contact height, then pins each stance foot to one straight backward sweep with an analytic two-bone IK, written into the keys. This is the "IK pins, then bake" clean-up the pinned Blender skills recommend but don't script.
   - **Walk (B):** grounded (toe 0.008 m, matching idle), stance locked at 1.381 m/s with a residual of 0.003 m/s, and slide about 0.1 m/s on both feet (it was 0.05 left and 0.24 right).
   - **Run (B):** slide is down to 0.4–0.5 m/s from about 1.2. However, the pass can only pin it at its natural 2.48 m/s, and forcing 3.6–4.2 m/s leaves the knees straight at full reach. **It is not a fix for the run.**

The shipped GLB is unchanged. B exists only in the test page until the owner has watched it.

## Recommendation

- **Adopt the plant pass for walks.** It's cheap and fixes the floating, which every Meshy stock walk shares: Mega's walk measures the same.
- **Replace the run source.** No clean-up turns a 2.5 m/s jog into a 4.2 m/s run.
- **Don't regenerate the population yet.** Fix one rig-to-runtime pipeline on the MC first.
- **Open decision:** where the new run comes from. See `docs/questions/RUN_SOURCE.md`.
- **Moveset Free and Rokoko could not be tested here.** This environment's network blocks extensions.blender.org and the asset sites. Only GitHub is reachable.
