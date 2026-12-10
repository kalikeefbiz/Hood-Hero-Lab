# Justice likeness build

Justice uses `body-male-older-average-v1`. The owner released Vesper's reference for production on 2026-12-09. Canon remains provisional.

## Head gate

Meshy task `01a25931-6747-72d5-aaf2-9491111751c8` ran with the two Justice head panels on the latest textured multi-image route and used 30 credits. The face, hair and facial hair are recognizable from the card. The scan includes the leather collar, shoulders and necklace. The collar rises around the back of the neck, so the raw scan fails the bare-neck gate.

The rejected [face sheet](previews/rejected-01a25931/head_raw_face.png) and [body sheet](previews/rejected-01a25931/head_raw_body.png) record the defect at the generation step. The owner approved a replacement task. Meshy task `01a259c2-77c0-736d-bbd2-48a080f20eec` used 30 additional credits and passed the bare-neck inspection. The [replacement face sheet](previews/raw/head_raw_face.png) and [replacement neck sheet](previews/raw/head_raw_body.png) show the result. Justice used 60 Meshy credits across both scans.

## Outfit

Cargo pants, high-tops, bomber and garment printing are ready for Claude review in #151, #154, #165 and #152. The skin-tattoo step from #169 applies the forearm ink. The replacement scan preserves the neck ink from the reference. Claude owns the in-city preview after review.

## Deformation gate coverage

The approved library bodies carry five of the six required fit poses. The old deformation check silently skipped the absent IdleRubHead clip. The checker now loads that exact clip from the benchmark and fails for any requested clip it cannot load. The [coverage report](previews/deformation-coverage.json) records both cases. The pose limits stay tied to the existing benchmark.

## Retry inputs

The [retry input sheet](previews/retry-inputs/review.jpg) shows the same two approved Justice views with jacket and chain pixels masked out. The crops retain the eyes, face, curls, goatee, studs and exposed neck. Both PNGs were used for the replacement task.

## Outfit proof on the assigned body

The [outfit fit sheet](previews/outfit-proof/fit-sheet.png) uses Justice's older-average library body and its neutral head. It shows the high-tops, cargo pants, black tee, bomber and silver chain before the faction graphics and skin ink. The [gate results](previews/outfit-proof/checks.json) record zero rest-clearance failures and all six deformation clips passing.

The [printed outfit sheet](previews/outfit-proof/printed-fit-sheet.png) shows the BS chest and back marks and the cross on the left sleeve. The [print placements](previews/outfit-proof/print-settings.json) record the applied graphics for the eventual Justice build.

## Head graft corrections

Head-relative initialization reduced the alignment residual from 4.07 mm to 3.91 mm. The 4 mm gate stays in force. The graft now reduces the combined mesh before splitting skin and hair. That preserves the temple boundary through decimation. See the [original hairline](previews/fixes/hairline-before.png) and [repaired hairline](previews/fixes/hairline-after.png).
