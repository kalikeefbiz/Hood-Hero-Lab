# The likeness MC is too heavy for the iPhone (for the character chat)

**Found 2026-12-10 by Claude (city integration), from the owner's report:** the iPhone previews of the Lab
"kept timing out and reloading". Safari reloading a tab over and over is its out-of-memory kill.

## Evidence (live Lab, `strip.html?sandbox`, mobile Chromium, texture memory measured in the scene)

| | Player avatar | Rest of the city | Whole page |
| --- | --- | --- | --- |
| Live (`protagonist-mc.glb` as merged in C1, 2026-12-08) | **~350 MB**, 20 plain JPEG textures (16 at 2048²) | ~160 MB, all KTX2 | ~517 MB |
| Same GLB through `art/pipeline/character/compress.mjs … 1024` | ~25 MB, 20 KTX2 | ~160 MB | ~192 MB |

- The live MC never went through the pipeline's compress step (stage 9, mobile optimization). Its file is 12 MB, but on
  the GPU every 2048² JPEG decodes to ~22 MB uncompressed, and Safari also keeps a decoded copy.
- The 1024 KTX2 copy: 10.9 MB on disk (same download as now), 31 clips and 22 skins kept, `check-skeleton.ts` passes.
- At 2048 the KTX2 file is 24 MB: too slow a download for the phone.
- **Visual defect of the compressed copy:** the face, hair, tee and jeans read the same, but the puffer becomes
  noticeably glossier (roughness / specular shift through compression). Fix that in the compress step,
  not by hand in the GLB.

## Status 2026-12-10: memory fixed in the city, gloss still open
The owner accepted the 1024 KTX2 copy with the glossier puffer. Claude put it into
`public/assets/models/characters/protagonist-mc/protagonist-mc.glb` (city integration, PR #182). The iPhone memory problem is
fixed in that copy. What's left for the character chat is the puffer gloss and the budget gate below.

## Ask (remaining)
Rebuild the runtime MC through the pipeline's compress step with the puffer's material preserved, and add a texture
memory budget check to the delivery gate so an uncompressed character can't reach the city again. Owner approves the
look (00I). Claude then re-measures the city and sends the iPhone link.
