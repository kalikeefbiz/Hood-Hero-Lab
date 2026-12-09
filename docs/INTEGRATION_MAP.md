# Season 1 integration map

**For:** the owner, Vesper and every agent. **From:** Claude, 2026-12-08, on the owner's instruction ("this feels like a task for Vesper but you're free to execute this").

**Goal (owner, 2026-12-08):** by the end of this week, one build in which the owner can play Season 1 on an iPhone with everything in it:
- the new MC and the new NPC bodies;
- combat, crime and justice (trapping, robbery, getting arrested, getting hurt);
- the Reservoir, Southside and Eastside, plus the places the story's events happen.

It is the goal for the week. Character work continues alongside it and is not dropped.

**Why this map exists.** The parts are built, but they sit on different branches and never meet. The owner's recording of 2026-12-08 shows combat working in the city on a branch, with the Round 5 avatar. Main has the 5 December MC but no combat in the city. The Eastside is placed in the city on a third branch, and the canonical NPC bodies are in open PRs. Nobody can play all of it together.

Facts below were checked against the repository on 2026-12-08 (branch heads, trial merges, test runs). Where something wasn't checked, it says so.

## 1. Where everything is

| Part | Where it is | On main? | State |
| --- | --- | --- | --- |
| Reservoir and Southside, walkable | `src/strip/**` | Yes | Playable. |
| BHWE live host (clock, simulation, conversations, news) | `src/strip/**`, `src/sim/**` | Yes | Playable. |
| Places' gameplay: jobs, shops, pawn, rest, **trapping, casing and robbery**, encounters | `src/city/LocationInteractions.ts` | Yes | Offered at places through the location API. |
| Arrest and custody rules | `src/systems/Incarceration.ts`, called from trapping, robbery, danger and reputation | Yes | The rules run. **The city shows nothing when the player is arrested**; it's reachable only as a `?dev` lever. See gap G3. |
| Hospital, injury, death | Existing campaign lifecycle | Yes | NPCs leave the street when they're hospitalized or arrested (`living.ts`). **The player's own hospital, recovery or death has no city presentation.** See gap G3. |
| Combat rules (CCJ-01A) | `src/systems/Combat.ts`, `docs/CCJ_01_INTEGRATION.md` | Yes (PR #116) | Authoritative, tested. |
| Combat in the city (CCJ-01) | PR #117, merged onto current main on `claude/season-1-city-integration-75hc6g` (integration PR, see section 4) | **No**: waits for the owner's playtest | Conflicts resolved 2026-12-08. Runs on the 5 December MC (his draw, holster and armed clips and his Law-19), not Round 5. |
| Eastside (Rio Gabriel) placed in the city, plus the main-menu-first lifecycle | PR #135 | **Yes**: merged 2026-12-08 (`934785d`), live on the Lab | Doors not live until Codex adds the `rio.*` locations. |
| The 5 December MC (hoodie) | `public/assets/models/characters/protagonist-mc/protagonist-mc-2026-12-05.glb` | Yes | Kept for comparison: `strip.html?avatar=mc-dec5`. Legacy skeleton. |
| The new MC (canonical skeleton, puffer, swappable clothing, Law-19) | `public/assets/models/characters/protagonist-mc/protagonist-mc.glb`, source in `art/source/.../likeness-v1/` | PR #138 | The in-game player. 31 clips including combat; passes the skeleton check. Game copy 82k triangles, 11.9 MB. |
| Canonical NPC bodies and five civilians | PRs #124 (female base), #126 (Batch A), #127 (Batch B), #133 (five civilians re-rigged on the canonical skeleton), #132 (Walk and Idle v2) | **No** | All five civilians in #133 pass both checkers. Registering them in `characterAssets.ts` is Claude's job. Under 00J, likeness work (faces, clothes) waits for the owner's approval of the benchmark outfit. |
| Quanny, Mega, Mr. Lewis, Flacco models | `src/strip/characterAssets.ts` | Yes | Legacy skeleton. Every other NPC is a capsule stand-in. |
| Event places (studio, station) | Questions in `docs/questions/` | — | **Studio venue unanswered (it blocks Week 3).** Nawf Ave Station has a place id; nothing is physically placed. |
| Season 1 story sequencing | `docs/SEASON_1_COMPLETION_PLAN.md` | Partly | Weeks 1 and 2 have content. Weeks 3 and 4 have open steps (section 3). |
| Information-boundary fixes (#100) | PRs #128, #129 | Yes | Merged 12-07. Docs PR #100 is still open. |

## 2. Gaps: what isn't built anywhere

- **G1. Combat on the new MC.** CCJ-01's city code drives the avatar through five hooks in `Avatar`: muzzle position, recoil, reload, the aim or carry pose, and showing the drawn weapon.
  - **Done (2026-12-08):** the hooks find the arm by canonical names (`upper_arm_r`, `forearm_r`, `hand_r`) and the gun under `prop_weapon_r`, and play the new MC's `drawOneHand` (end pose held as the aim) and `holster`, with the same prop times as the 5 December MC. They work on both MCs.
  - **The new MC also has** `drawTwoHand`, `holsterTwoHand`, `aimOneHand`, `aimRaised`, `recoilOneHand`, `recoilRaised`, `reload` and armed idle, walk and run loops.
  - **Still open:** recoil and reload in the hooks are still a short procedural turn of the gun arm; switching them to the new clips is a follow-up. Owner: Claude.
- **G2. The new MC in the game: done (PR #138, 2026-12-08).**
  - The game copy is 82k triangles and 11.9 MB, the necklace included. `protagonistMC()` loads it; `dressMC` wears every garment and hides the skin under them. `?avatar=mc-dec5` keeps the 5 December MC.
  - **Speeds:** walk 1.58 m/s and run 4.2 m/s, against the controller's 1.6 and 4.2.
  - **Open:** gameplay's wardrobe state is not yet wired to `dressMC`.
  - Owner: Claude.
- **G3. The player's own consequences in the city.** Being arrested (custody days), hospitalized (recovery, bills) or killed changes campaign state, but the walkable city shows none of it: the player keeps walking.
  - It needs a presentation of the existing outcomes: a custody or recovery screen, time passing, release.
  - Codex confirms which state fields are authoritative. Claude builds the presentation.
  - **No new rules.**
- **G4. NPC models in the city.**
  - Register the five canonical civilians, once #133 is reviewed, as Claude registry lines.
  - Then decide which NPC ids use which body (`docs/questions/NPC_BODIES_FOR_VESPER.md`).
- **G5. Event places.**
  - The studio needs a venue: an owner answer, then Claude places the anchor.
  - The station needs a physical anchor if any story beat happens there in play.
  - Owner: owner/Vesper, then Claude.
- **G6. The opening.** The default walkable entry skips The Chains. Season 1 needs the real Week 1 validated in the city, with the dev "start after the opening" kept (00B). Owner: Codex (flow), Claude (entry and presentation).

## 3. Merge order

Each step merges only when tests and build pass. A step that changes what the owner has reviewed waits for the owner's playtest (00G).

1. **Eastside and lifecycle: done.** PR #135, merged and live 2026-12-08 (owner approved). Follow-ups: Codex requests 1 and 2 (`rio.*` locations, `rio.homes`) and Gemini's polish list in `docs/neighborhoods/EASTSIDE_INTEGRATION.md`.
2. **Combat in the city (#117)**, rebased onto step 1. **Integrated 2026-12-08; waiting for the owner's playtest** (section 4).
   - Resolve the three conflicts.
   - Keep the 5 December MC as the player, porting the combat hooks to it: its armed and draw clips already exist. Don't bring back Round 5.
   - Run `strip-combat.spec.ts` on mobile Chromium and WebKit.
   - *Claude reviews and integrates, under the 00A boundaries; the CCJ-01 rules stay Codex's.*
3. **Player consequences (G3)**: custody, hospital and death shown in the city.
   - *Codex names the fields and outcomes; Claude presents them.*
4. **NPC bodies (G4)**: merge #133 and #132 after review; register the civilians.
   - *Claude.*
5. **The new MC (G2 and G1)**: reduction, swap-in, combat hooks on the new clips, plus recoil and reload clips.
   - Gated by the owner approving the new MC: the side-by-side preview of 2026-12-08 is that check.
   - *Claude.*
6. **Event places (G5)** and **the opening (G6)**.
   - *Owner/Vesper answers, then Claude and Codex.*
7. **The Season 1 acceptance run**: a fresh campaign on iPhone through Week 4, per `SEASON_1_COMPLETION_PLAN.md` step 6.

Steps 1 to 4 need no new owner decision and can land this week. Step 5 waits on the owner's verdict on the new MC. Step 6 waits on the studio-venue answer.

## 4. Verification log

- **2026-12-08, local merge `bcad74f`** (Eastside merged onto main `732616a`):
  - `tsc` clean.
  - `npm test`: 706/706.
  - `npm run build`: passes.
  - Browser, mobile Chromium, `strip-walk`, `app-lifecycle` and `strip-news`: 9 passed, 3 failed.
  - The 3 failures are the conversation-target tests from #122: "keeps the pressed Quanny target when Lewis moves closer" (pointer and Space) and "cancels when the pressed NPC leaves range".
  - **All 3 fail the same way on untouched main `732616a`** (same engine, same 90 s timeout in `waitForFunction`), so they are existing failures, not caused by the merge. They still need fixing: Claude's lane.
  - WebKit was not run: this container's WebKit does not match the project's Playwright.
  - **The merge commit (`bcad74f`) is local only, not pushed yet:** the owner's standing instruction is to push only the character branch. Next step: the owner OKs a branch for it.
- **2026-12-08, #117 integrated onto main `934785d`** (branch `claude/season-1-city-integration-75hc6g`):
  - **Conflicts:** five, not three. `src/strip/main.ts` was deleted on main and its wiring moved to `city.ts`; `simControls.ts` also conflicted. All resolved. Codex's `LocationInteractions.ts` gets only the one combat guard line.
  - **Avatar:** the five combat hooks are rebuilt on the 5 December MC.
  - **Checks:** `tsc` clean; `npm test` 711/711; `npm run build` passes.
  - **Browser, mobile Chromium** (`strip-combat`, `strip-walk`, `strip-preview`, `strip-news`, `app-lifecycle`, `city-menu`, `combat-preview`): all pass except `city-menu` "City centers the five state-backed neighborhoods". That one fails the same way on untouched main (old board, frozen).
  - **One-off:** two `strip-preview` tests failed once in a two-worker run (a start-up race). They passed 2/2 on rerun, as they do on main.
  - **Found and fixed along the way:**
    - Scenario B (the ambush) failed on the untouched #117 branch too: the spec waited for `#progress`, which stays while you already play, so the fight was over before the test looked.
    - The new Gear button covered Lil Jay's pin. It now sits next to Menu.
    - The avatar holstered a dev draw. It now syncs the gun only after gameplay's drawn flag changes.
  - **The three conversation-target tests** (task 3) were opening `strip.html?dev`, which no longer skips the menu. Fixed by going through it: all three pass.
  - **WebKit:** not run (the container's WebKit doesn't match the pinned Playwright).
  - **Waiting for:** the owner's iPhone playtest before merge.

## 5. Questions for the owner or Vesper

None new. Existing ones that block steps above:
- `docs/questions/STUDIO_VENUE.md` (step 6);
- `docs/questions/NPC_BODIES_FOR_VESPER.md` (step 4, which body each NPC uses);
- `docs/questions/MC_OUTFIT_SYSTEM.md` (answered 2026-12-08 on the character branch: clothing stays changeable).
