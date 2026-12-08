# Handoff: city integration for Season 1 (Claude, new session)

**From:** Claude, 2026-12-08, at the owner's request ("start a new chat and focus city architecture").
**Owner's goal this week:** one build where Season 1 can be playtested on an iPhone with everything in it: the MC, NPCs, combat, crime and justice, the Eastside, and the event places. Character work continues in its own chat; don't pick it up here.

## Read first
1. `AGENTS.md` (00 to 00K). You own `src/strip/**`, the map, player controls and presentation. Codex owns rules (`src/city/**`, `src/systems/**`). Gemini owns NPC behaviour.
2. **`docs/INTEGRATION_MAP.md`**: where every part lives, the gaps (G1–G6), the merge order and the verification log. **This is the plan.** Keep it current as steps land.
3. `docs/CCJ_01_INTEGRATION.md` (the combat contract) and `docs/BHWE_0_1_INTEGRATION.md` (the live host).

## State at handoff
- **main `934785d`, live on the Lab:** Reservoir, Southside and the Eastside (PR #135, merged 2026-12-08), with the main-menu-first start (`src/strip/app.tsx`, `city.ts`; `main.ts` is gone). Combat rules (`src/systems/Combat.ts`) are on main; combat **in the city** is not.
- **The player model on main** is the 5 December MC (`protagonistMC()` in `src/strip/player/avatar.ts`; legacy skeleton). It has armed clips: IdleArmed, WalkArmed, RunArmed, DrawOneHand/TwoHand, Holster, plus a `Law19` node.
- **The new MC** (canonical skeleton, puffer, swappable clothing) is on `claude/one-hand-aim-stance-k9jt52`, waiting for the owner's verdict. Its game copy is 78k triangles and 10.4 MB. **Don't swap it in from this chat** until the owner approves it.

## Next tasks, in order
1. **Combat in the city: PR #117, `neon/ccj-01-combat-integration`** (1 commit, about 40 behind main).
   - **Re-check what conflicts:** a trial merge onto `732616a` conflicted in `src/city/LocationInteractions.ts`, `src/strip/player/avatar.ts` and `src/strip/walk.ts`. Main has moved since (the Eastside merged), so run it again onto current main.
   - **Avatar:** the branch built its avatar hooks (`muzzleWorldPosition`, `triggerRecoil`, `triggerReload`, `setWeaponDrawn`, `setCombatPose("aim"|"carry"|"none")`) for **Round 5** (`protagonistMale`). On main the player is `protagonistMC()`. Port the hooks to the MC using its own armed and draw clips and its `Law19` node. **Don't bring Round 5 back as the default.**
   - **`LocationInteractions.ts` is Codex's file:** keep its side of that conflict minimal, and name it in the PR.
   - **Check:** `tests/strip-combat.spec.ts` plus the strip suite, then the owner playtests on iPhone (the Quanny fight: Engage → 12 s window → fire → hospitalized).
   - **Merge:** combat is a feature, so it waits for the owner's OK after the playtest (00G).
2. **The player's own consequences in the city (G3).** Arrest (`src/systems/Incarceration.ts`), hospital and death all change campaign state, but the city shows nothing. The player keeps walking.
   - **Your part:** present the existing outcomes: a custody or recovery screen, the days passing, release.
   - **Codex's part:** ask them, in the PR or a `docs/questions/` brief, which state fields are authoritative.
   - **No new rules.**
3. **Fix the three failing conversation tests** in `tests/strip-walk.spec.ts`: "keeps the pressed Quanny target when Lewis moves closer" (pointer, Space) and "cancels when the pressed NPC leaves range".
   - **They fail on untouched main too:** 90 s timeout in `waitForFunction`, all three load `strip.html?dev`.
   - **Start with the lifecycle:** check whether `?dev` (or the new menu-first start) keeps `window.__strip.walk` from appearing.
   - **Merge:** this is a defect, so it merges once green (00G).
4. **NPC models (G4).** Review PR #133 (the five civilians re-rigged on the canonical skeleton; both checkers pass per the PR) and #132 (Walk and Idle v2). Then register the civilians in `src/strip/characterAssets.ts`.
   - **Who uses which body** follows `docs/questions/NPC_BODIES_FOR_VESPER.md`.
   - **Gate (00J):** faces and clothing wait for the owner.
5. **Codex requests still open for the Eastside:** `rio.*` locations in the location API, then `rio.homes`. When they land, move the seven anchors into `DOORS` (same ids) and the six houses into `HOUSES` and `PROPERTIES`.
6. **Event places (G5) and the opening (G6):** the studio-venue question is still unanswered; validating the Week 1 opening is shared with Codex. See the map.

## Working notes (save time)
- **Branch:** `claude/funny-dijkstra-whtbhq` is the city branch for this work (the owner approved pushing to it on 2026-12-08). Restart it from fresh main for each piece, or use one `claude/<topic>` branch per PR. Don't push to the character branch from here.
- **Playwright:** the project pins 1.64.1, which doesn't find the pre-installed browser. Run with a local config that sets `launchOptions.executablePath: "/opt/pw-browsers/chromium"` and only `chromium-mobile`. Don't commit that config. Pass `--trace off`.
- **Run times:** the strip, app-lifecycle and news specs take about 11 minutes; run them in the background. `npm test` (706 tests) takes about 2 minutes.
- **WebKit:** this container's WebKit doesn't match; say so in PRs.
- **Previewing a build:** `npx vite preview --port 4173` serves at `/` (not `/Hood-Hero-Lab/`, which falls back to the menu). For a fixed shot, use `strip.html?select&eye=x,y,z&look=x,y,z`. The Eastside is about x 22–130.
- **Deploys:** a merge to main deploys the Lab. Check `https://kalikeefbiz.github.io/Hood-Hero-Lab/build-info.json` for the commit.
- **`gh`:** only `gh api` works (REST). Open a PR with `gh api repos/kalikeefbiz/Hood-Hero-Lab/pulls -f ...`; merge with `-X PUT .../pulls/N/merge` after CI (the `check` workflow) passes.
- **The owner** plays on an iPhone, often reviews later, and wants plain reports: what changed, what was verified, and what wasn't. Questions for them go in `docs/questions/` as briefs they can paste to Vesper, each with a safe default you continue on.

## Paste this to start the new chat
> Continue the Season 1 city integration. Read `docs/handoff/city-integration-claude.md` on branch `claude/funny-dijkstra-whtbhq`, then `docs/INTEGRATION_MAP.md`, and start with task 1 (combat in the city, PR #117, on the current MC). Character work stays in its own chat.
