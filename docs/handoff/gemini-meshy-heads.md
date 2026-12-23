# Gemini: make and save the Meshy heads

Keith's Meshy plan may end around 2026-12-24. The job is to make as many heads as possible and save them here. They go on bodies later, so do no grafting, rigging or city work now.

## Before you start

- Check the credit balance and tell Keith. Each textured head costs about 30 credits, so the 14 below cost about 420.
- Make one head first (Mr. Lewis), look at it from the front, side and back, then run the rest.

## For each person

1. Use the three images in `art/incoming/<id>/meshy/`: `<id>-head-front.png` first, then `-side.png`, then `-back.png`.
2. Meshy multi-image to 3D, latest full model, textured, PBR maps on, 4K texture, GLB. Leave low-poly, remesh and auto-rig off.
3. Download the original the same day. Meshy deletes models made through its API after 3 days.
4. Look at the head from the front, side and back. Check that it looks like the images, has both ears, has skin on the back of the neck, and has no holes. Retry a bad head once at most, then note it and move on.
5. Cut it down for the repository with Blender's Python:
   `python art/pipeline/character/scan_prep/reduce_scan.py original.glb art/incoming/<id>/meshy/head.glb 150000 -`
   Open the result and check that the face still matches the original.

## Order

`mr-lewis`, `ty-ty`, `pablo`, `reggie-auto`, `dre-reservoir`, `dre-towers`, `miss-rochelle`, `pops-leonard`, `tre-court`, `nique`, `miss-viv`, `smoke`, `hector-auto`, `panic`

## Where the files go

| File | Place |
| --- | --- |
| Reduced head, about 5 to 10 MB | `art/incoming/<id>/meshy/head.glb` on `main` |
| Full-size original | A GitHub release on this repository tagged `meshy-heads-originals`, as `<id>-original.glb` |

Never commit an original: GitHub refuses files over 100 MB, and Meshy's often are. Release files can be up to 2 GB each. Don't leave the only copy of anything in `/tmp` or on Meshy.

## Finishing

Open one pull request per batch of finished heads instead of waiting for all 14. Change only `head.glb` files. In the description, list each head, credits spent, credits left, and anything that looks wrong. Claude reviews and merges.
