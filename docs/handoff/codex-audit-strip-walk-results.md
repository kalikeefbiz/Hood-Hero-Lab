# Strip walk audit

Audited Lab `main` at `514cb5b` following the handoff at `ca6b055`. Both findings concern Claude's strip host. The NPC simulation supplies positions that the host uses to choose the prompt.

## Lil Jay's camera

The source defect first appears in `6012c5b`. PR #56 merged it into the Reservoir branch, and PR #58 brought it to Lab main as `33ce0da`. Its parent has neither the follow camera nor the walk test. A deterministic probe of the unmodified camera and wall intersection code at both `6012c5b` and `514cb5b` reproduces the handoff's reported camera coordinates. This identifies the introduction of the defect independently of the timing of the browser test. [Commit](https://github.com/kalikeefbiz/Hood-Hero-Lab/commit/6012c5b) · [PR #56](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/56) · [PR #58](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/58)

- `src/strip/cityMap.ts:32` and `tests/strip-walk.spec.ts:7,109` agree on Lil Jay's footprint. The camera's roof cutoff for this wall is also 7.5 m (`src/strip/player/followCamera.ts:10`).
- At yaw −5.74 and default pitch 0.34, the reported camera position implies a player position near (1.013, 1.665). The probe finds the front wall 0.886 m down the camera ray. `src/strip/player/followCamera.ts:98` raises the safe distance of 0.536 m to its 1.32 m minimum. The camera ends at (0.37, 1.89, 0.60), inside the authored box.
- **Claude change.** At line 98, use `Math.max(0, t * want - 0.35)` for the pull-in target. Keep the zoom limits on the requested distance. The recorded pose then places the camera at z ≈ 1.232, on the street side of the wall at z = 0.95.

The browser case can pass without exercising the wall. It asserts only a lower bound on player z after a four-second hold (`tests/strip-walk.spec.ts:94–97`). The camera can drift while that camera-relative input is held (`src/strip/player/followCamera.ts:77–82`, `src/strip/walk.ts:224`). In a diagnostic pass, the player ended the hold at z = 3.10 and the camera ended at z = 7.73 after orbiting. The assertion at line 111 also passes for a clear ray because line 98 subtracts 0.35 even when `t` is 1. Keep the outside-box assertion and require a verified wall-facing pose and a meaningful difference from clear-ray distance before checking the camera.

## Quanny's prompt

`src/strip/living.ts:230–235` sorts nearby people by player distance. Each frame, `src/strip/walk.ts:161,173–182` assigns the nearest person to the same button and updates `offeredPerson` and `data-person`. Playwright first asserts the text, then separately clicks the generic `#prompt` locator (`tests/strip-walk.spec.ts:175–176`; line numbers refer to the audited revision). The click handler at `src/strip/walk.ts:188–197` reads the offer at click time. Its proximity lookup searches for that exact ID and uses it to open the person card. The card stores that ID and the title comes from the named gameplay character (`src/strip/personPanel.ts:41–50,71–87`, `src/city/StreetInteractions.ts:74–82,104`, `src/city/CharacterInteractions.ts:200–206`).

The person-card path first landed in `7a38a84` through PR #92 (main `d708807`). The previous walk test opened the market location card and checked its people chips. The current wrong-person-card symptom could only arise after the person card was introduced. The one-clock test was added in `5222b47` within the same PR. PR #98 (`8d36479`) changed its setup from an accelerated sandbox clock to the current `?dev` skip. The same generic button click preceded that change. [Commit](https://github.com/kalikeefbiz/Hood-Hero-Lab/commit/7a38a84) · [PR #92](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/92) · [PR #98](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/98)

A controlled Chromium probe reproduced the wrong card on `d708807` and `514cb5b`. With the button showing Quanny, the probe pressed it, moved Lewis closer using an isolated browser fixture, waited for the offer to switch, then released the pointer. Both revisions opened `data-person="mr-lewis"` with the title “Mr. Lewis.” This isolates the target switch to the host before the conversation query.

**Claude change.** Capture the displayed person ID when a pointer or activation key goes down. Keep that button's person offer stable through the gesture and dispatch the captured ID on activation. Recheck that exact ID within `KEEP_RADIUS` before performing arrival or opening the card. Cancel if the person left, and clear the capture on cancellation or completion. Separately, have the browser test click `#prompt[data-person="quanny"]` so it requires that offer when issuing the action. Keep a controlled case where another person becomes nearer between press and release.

The morning schedule at `src/sim/schedules.ts:63–71` still posts Quanny outside Lil Jay's through 09:30. The 06:00 start plus two hours is in that window. A diagnostic pass observed the prompt change Quanny → Mr. Lewis → Quanny while Quanny stayed at (2.7, 1.5) and Lewis walked along z = 2.2. The final click in that pass opened Quanny because the prompt had already switched back. The position changes are inputs to the strip host's live offer; the conversation API preserves the supplied ID.

## Validation

The historical source probes identify when each affected code path first existed. The predecessor revisions lack the relevant follow camera or person-card path, so there is no equivalent pass/fail browser pair bracketing either introduction. The first commit where either original browser scenario fails without a controlled fixture remains unverified.

| Check on untouched main code | Result |
| --- | --- |
| `npm run build` | Passed. `dist/build-info.json` records `514cb5b`. |
| `npm test` | 656 passed, 7 failed, plus one Vitest worker RPC timeout. Baseline failures were the simulation performance threshold in `canonAlignment.test.ts`, five timeouts in `crew.test.ts`, and the 180-day timeout in `robberyBalance.test.ts`. |
| Focused controller and character interaction unit tests | 25/25 passed. |
| Chromium, default iPhone 13 profile | 0/1 passed per case. Both timed out in `ready()` at 180 s before the reported assertions. The five-repeat run was stopped after that pair. |
| Chromium, iPhone 13 at device scale 1 | 0/1 passed per case. Both hit the readiness timeout again. The repeat run was stopped after that pair. |
| WebKit, default iPhone 13 profile | 0/1 per case. WebKit launched with user-local libraries, then both cases hit the same readiness timeout. |
| Chromium diagnostic, same assertions with WebGL draw calls suppressed | **Camera 5/5**, **Quanny 3/5**. The camera count includes one replacement after the preview server was briefly interrupted. Quanny timed out waiting for the offer once and opened the correct card but lacked the expected portrait image once. |

```sh
npm run build
npm test
npx vitest run src/tests/playerController.test.ts src/tests/characterInteractions.test.ts
npx playwright test tests/strip-walk.spec.ts --project=chromium-mobile -g 'touch stick|Quanny' --trace off --repeat-each 5 --workers=1 --reporter=list
PLAYWRIGHT_PORT=4176 npx playwright test tests/strip-walk.spec.ts --config=playwright.audit-local.config.ts --project=chromium-mobile -g 'touch stick|talk to him through the engine$' --trace off --repeat-each 5 --workers=1 --reporter=list
PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 PLAYWRIGHT_PORT=4175 npx playwright test tests/strip-walk.spec.ts --project=webkit-mobile -g 'touch stick|Quanny' --trace off --workers=1 --reporter=list
```

The temporary device-scale config reused the checked-in Playwright config and set `use.deviceScaleFactor` to 1.

The diagnostic kept the original assertions and recorded the prompt, click and camera state. Its init script made `drawArrays`, `drawElements`, their instanced variants and `clear` no-ops on `WebGL2RenderingContext.prototype`. This changes frame cadence. Use the diagnostic counts as timing evidence, and the controlled probes to verify each underlying defect.

```sh
npx playwright test tests/strip-fast-local.spec.ts --project=chromium-mobile -g 'touch stick|Quanny' --trace off --repeat-each 5 --workers=1 --reporter=list
npx playwright test tests/strip-fast-local.spec.ts --project=chromium-mobile -g 'touch stick' --trace off --workers=1 --reporter=list
```

Save impact is none. This is a report for Claude review.
