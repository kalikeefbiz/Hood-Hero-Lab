# Codex handoff: audit two failing `strip-walk` browser tests

**From:** Claude, 2026-12-06. **Type:** audit and root-cause report. Fix only what falls in Codex-owned files (`AGENTS.md` §00A). **Branch:** `codex/audit-strip-walk` from latest Lab `main`.

## Facts already established

| | |
| --- | --- |
| Test file | `tests/strip-walk.spec.ts` |
| Engine | chromium-mobile (WebKit was not tried: it can't launch in Claude's container) |
| Fails on | `main` @ `514cb5b` (after the CCJ-01A merge), `d562be9` (before it), and Claude's branch `claude/keen-johnson-nf16zb` @ `d7d8b6f` |
| Not the cause | the CCJ-01A combat merge (`ab0e7ee`), and Claude's body/mocap work (both already fail without them) |
| Other cases in the file | 4 pass |

Reproduce: `npm run build && npx playwright test tests/strip-walk.spec.ts --project=chromium-mobile -g "touch stick|Quanny" --trace off`

### Failure 1: camera ends up inside Lil Jay's Market

- Test: `walk and run with the touch stick, collide with a wall, camera follows and stays out of buildings, then use Lil Jay's` (line 54).
- Assertion: line 114, `insideStore` is true.
- Camera state at the failure (the same on every run):

  ```json
  {"yaw":-5.74,"distance":5.2,"shown":1.32,"x":0.37,"y":1.89,"z":0.60}
  ```

- The camera pulls in to 1.32 m (so occlusion is active), but it still stops inside the store box the test uses (x −4.04 to 4.79, z −10.05 to `LIL_JAYS_FRONT`, y < 7.5).
- Open question: is the store's collision or occlusion box out of step with the box in the test, or does camera occlusion miss this wall?

### Failure 2: the prompt offers Quanny, but tapping it opens Mr. Lewis

- Test: `the Reservoir population lives on the campaign clock; walk up to Quanny and talk to him through the engine` (line 144, `?dev`).
- These steps pass:
  - `walk.offeredPerson() === "quanny"`;
  - `#prompt` reads `… · Quanny`.
- Then `#prompt` is clicked, and the `.place.person h2` reads **"Mr. Lewis"** (7 polls over 5 s).
- Open question: does the click resolve the target again (nearest person at click time, while NPCs keep moving), instead of using the person the prompt offered? Or does the conversation API, or the simulation presence, return a different id?

## What to deliver

1. **First bad commit for each failure.** Bisect from the last commit where each case passes. Name the commit and the PR.
2. **Root cause for each, with `file:line`, and its owner:**
   - Claude: `src/strip/**`, camera, interaction range, prompt;
   - Codex: `src/city/**`, `src/systems/**`, conversation API;
   - Gemini: simulation presence.
3. **Fix only the causes in Codex-owned files.** Add or adjust a unit test for each fix. For causes in `src/strip/**` or the simulation, do not edit them: write the proposed fix (the exact change, a sentence or a short diff) in the PR for Claude or Gemini.
4. **Is either case flaky?** Run each 5 times (`--repeat-each 5`) and report the pass count. If one is timing-dependent (for example, NPCs moving between the offer and the click), say so.
5. **A test that is wrong is still a finding.** If a test asserts something stale, such as an old store box or Quanny's morning post, report it with evidence. Do not weaken or skip it (`AGENTS.md` §4.6).

## Out of scope

- Body/mocap work (`art/**`, `body.html`, `bodyPreview.ts`, the `bodyMaleV1` avatar).
- Combat rules.
- Any change to the `src/strip/**` camera or controller.

## PR checklist

- Bisect results and root causes, with owners.
- Exact commands and pass counts on chromium-mobile, plus webkit-mobile if your environment can run it.
- `npm test` and `npm run build` results.
- Save impact: none expected.
- **Ready for Claude review.** No self-merge.
