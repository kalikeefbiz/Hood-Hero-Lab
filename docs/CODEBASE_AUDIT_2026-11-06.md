# Codebase audit: clutter, dead code and touch bugs (6 Nov 2026)

The [December 2 BHWE player-information audit](#6-bhwe-player-information-audit-2-dec-2026) covers the current live Reservoir on a newer baseline. Sections 1–5 retain the November 6 findings.

**Scope:**
- Lab `main` at `b63eaab`, after GOAL 012 and the inventory UI.
- Board files were also checked on `claude/city-expansion` (the `/next/` preview), which has diverged from `main` in ways that matter for touch.

**Nothing was changed.** This is a report; each item says who should own the fix.

**How it was measured:**
- Static scan with `knip` for unused files and exports.
- Asset and CSS reference checks.
- Timing of the main per-tap computations.
- An iPhone 13 viewport scan (390 × 664) of seven screens. The scan checked every visible control for size under 44 px, for being covered by another element at its centre, and for being replaced in the DOM while idle.

## 1. Touch bugs: likely causes, ranked

### T1. Taps during a walk are silently ignored (high)
`actAt`, `act` and `goHere` in `src/ui/App.tsx` return early while `busy` is set. `busy` covers the whole walk to a place, which takes 0.8 to 2.6 s and longer on the bigger map.

Now that every action happens in the city, almost every action starts with a walk. A second tap during that time does nothing and gives no feedback. To the player, that reads as "my tap didn't register".

**Fix (Claude, UI):** while walking, show that the walk is in progress (dim the tiles, show a "walking…" line). Then either queue the tapped action to run on arrival, or say why it was ignored.

### T2. The input guard drops taps after a freeze (high, and `main` lags behind `/next/`)
`src/ui/inputGuard.ts` deliberately discards taps that were queued during a main-thread stall. That stops actions firing late, which was the original bug. The cost is that the taps are lost.

On `main`, `STALL_MS` is **700 ms**, with no escape valve and no device-timestamp check. The improved guard has a 1 s threshold, drops at most 3 taps in a row and then lets the next one through, and checks the touch's own timestamp. It **only exists on `claude/city-expansion`**. So `main` currently drops more taps than `/next/` does.

**Fix (Claude):** merge the expansion branch, or port `inputGuard.ts` from it now. Longer term, reduce the stalls themselves (T3).

### T3. Board taps fail if a frame freezes mid-tap (medium)
`BoardRenderer.bindInput` only counts a tap on the map if the finger moved under 10 px **and** lifted within **500 ms**, timed with `performance.now()`. If the board stalls during the press (shadow bake, model upload, GC), the 500 ms passes and the tap on a person or place is dropped. A slow, deliberate tap is dropped too.

**Fix (Claude, board):**
- Raise the limit to around 700 ms.
- Measure the press with the pointer events' own `timeStamp` values, which the browser stamps when the touch happens, so a frame stall can't eat into it.
- Keep the 10 px movement limit.

### T4. Tap targets under 44 px (medium)
Found on every screen:

| Control | Size | Where |
|---|---|---|
| Hide details (×) | 30 × 30 | board panel |
| Save game / Load game | 34 × 44 | HUD |
| Your character | 34 × 44 | HUD |
| People on the board ("Talk to …") | 40–42 × 45 | board markers |
| Incident marker ("The Chains") | 40 × 40 | board |
| Back to the city | 40 × 40 | menu screens |
| Profile | 55 × 34 | person card |
| Talk · lesson, Walk there → | 99 × 40, 76 × 40 | person card |
| Skill rows (expand) | 326 × 21 | People tab |

Each screen had 5 to 16 controls under 44 px. Small targets next to each other mean fat-finger misses, which players report as "it didn't work".

**Fix (Claude, UI):** give these at least 44 × 44 hit areas. The visible art can stay small if padding makes up the hit area.

### T5. Long cards put the action below the fold (medium)
Cuzzo's person card measured **1,046 px tall** inside a **332 px** panel. "Talk terms with Cuzzo" sits about three panel-heights down, below the moves, the story card, street-life notes and gear. Players scroll inside a small panel over a draggable map, and drags that start on the map pan the city instead.

**Fix (Claude, UI):** put the card's main action (the deal, gear, the safe) first. Collapse secondary sections ("Street-life encounters", the story text) behind a tap. Consider letting the panel expand to near full height on swipe-up.

### T6. Double-tap zoom on rapid taps (low)
The viewport allows pinch zoom, and buttons don't set `touch-action: manipulation`. Quick repeated taps, such as the quantity +/− buttons, End day, or skip-visitor, can trigger Safari's double-tap zoom instead of a second tap.

**Fix (Claude):** add `button, [role=button], summary { touch-action: manipulation; }` globally. Pinch zoom on the page stays available.

### T7. Session summary covers place cards (low)
After an interrupted trapping session, the "Session ended" panel sits over the place card's action tiles until it's dismissed. Taps land on the summary instead of the tile. This was found while moving actions into the city.

**Fix (Claude/Codex):** dock the summary so it doesn't overlap the inspector, or auto-dismiss it once it has been read.

### Ruled out
- **Re-render churn:** no buttons were replaced in the DOM during 3 s of idling on any screen, so taps aren't lost to elements remounting mid-press.
- **Game logic per tap:**
  - `deriveBoardView`: 4.6 ms
  - `availableActions`: under 0.1 ms
  - autosave `serialize`: 0.2 ms, for a 40 KB save
  - load: 3.7 ms
  These are cheap even at about 3× slower on a phone. **Lag comes from the board's rendering and stalls, not the game logic.** Measure it on the phone with `?perf` (currently `/next/` only, see T2).
- **Stylesheet conflicts:** `style.css`, `art-direction.css` and `board.css` share only 8 selectors. They're not fighting.
- **Overlays:** the exchange feed and other overlays correctly use `pointer-events: none`. An apparent "button under the nav" turned out to be content scrolled out of the panel, so nothing actually overlaps.

## 2. Divergence: the biggest structural risk

`claude/city-expansion` has run beside `main` for days. It holds the bigger city, the El, the river, the place-lookup speed-up, context-loss recovery, the `?perf` readout, shadow batching **and the better input guard**. Every `main` merge has to be carried across by hand, and touch fixes made on one branch don't reach the other.

**Recommendation:** approve and merge the expansion as soon as the iPhone check allows. Until then, port `inputGuard.ts` to `main`.

## 3. Dead code (safe to delete)

| What | Where | Note |
|---|---|---|
| `partnerContribution` | `src/core/ActionEngine.ts` | never called |
| `drillEligible` | `src/systems/Skills.ts` | never called |
| `CHAIN_EVIDENCE`, `ANGELS_TRIO` | `src/ui/characterArt.ts` | never used |
| `zoneDescription` | `src/city3d/viewModel.ts` | never used |
| Connects-tab jump after a targeted action | `App.tsx`, `if (a.target && actionGroup === "Connects")` | unreachable since the Actions tab became information-only |
| `supportsWebGL` defined twice | `BoardRenderer.ts` and `ui/Board.tsx` | keep one |
| `runner-job-boost.webp` | `public/assets/actions/` | no action art points to it |
| `mega-pleased.webp`, `mega-upset.webp` | `public/assets/characters/mega/` | superseded by the chain/no-chain set |
| `el-underpass.glb` (144 KB) | `public/assets/models/` | unused on `/next/`; delete when the expansion merges |
| `prettier` | `package.json` devDependencies | no script uses it |
| `scripts/simulate-*.mjs`, `scripts/verify-*-live.mjs`, `rasterize-ui-texture.mjs` | `scripts/` | not wired to any npm script. Keep only if Codex still runs them by hand; otherwise delete or move to `scripts/archive/` |

`knip` also lists 28 exports and 18 types that are only used inside their own file. That's harmless and not worth churn. `basis_transcoder.js` is a false positive, because the board loads it at runtime.

**Owner:** the gameplay items (`partnerContribution`, `drillEligible`) are Codex's; the UI, art and board items are Claude's.

## 4. Clutter that slows everyone down

1. **Screenshots in the repo:**
   - `docs/` is 76 MB of a roughly 107 MB repository: `docs/screenshots` is 59 MB and `docs/review` 15 MB.
   - **6 of 23 browser specs rewrite files in `docs/` on every run**, so every local test run leaves dozens of modified PNGs that must be reverted by hand before committing. That's a constant source of noise and accidental commits.
   - **Fix:** tests write screenshots to `test-results/`, which Git ignores. Keep only a small, curated set of reference images in `docs/`, refreshed on purpose.
2. **Old reports in the top-level docs:**
   - 14 GOAL/milestone reports sit loose in `docs/` (`GOAL_002…008`, `M1_STATUS.md`, `CITY_MENU_RESTRUCTURE.md`), mixed with live references such as `STRATEGY_BOARD.md` and `ACTIONS_TO_CITY.md`.
   - **Fix:** move finished GOAL reports to `docs/archive/` and keep `docs/goals/` for current briefs.
3. **`src/ui/App.tsx` is 1,941 lines.** It holds every screen, the board wiring and the action flow, and it's where most merge conflicts between Codex and Claude land. Splitting it doesn't change behaviour, but it would help both agents:
   - one file per screen (City, People, Set, Wallet, Journal, Actions)
   - the board/inspector wiring in its own component
   This is low urgency; do it between GOALs, not during one.
4. **Unused CSS:**
   - About 30 class names in the three stylesheets are never referenced: `style.css` 12, `art-direction.css` 10, `board.css` 11. A few are false positives built at runtime (`kind-*`, `tile-*`).
   - Examples: `hub-layout`, `map-panel`, `map-key`, `screen-heading`, `today-moves`, `action-plate`, `map-legend`, `screen-city`, `day-start`.
   - Low priority; delete with the App split.
5. **Test retries hide taps that didn't work.** The `tapUntil` helper retries taps, and specs call it 51 times. It exists because taps were being dropped (T1–T3). Once those are fixed, new tests should use plain taps, so a dropped tap shows up as a test failure instead of being retried away.

## 5. Suggested order

1. **Now, small (Claude):**
   - T6 (`touch-action: manipulation`)
   - T4 (44 px hit areas)
   - T3 (board tap timing)
   - port the input guard to `main` (T2)
2. **Next (Claude):** T1 (feedback and queueing while walking), then T5 (card layout: main action first).
3. **When the owner approves `/next/`:** merge the expansion (section 2), then delete `el-underpass.glb`.
4. **Between GOALs:**
   - delete the dead code (section 3)
   - stop tests writing into `docs/` and archive old reports (section 4.1–4.2)
   - then the App split (section 4.3)

Real-device confirmation of T1–T3 is still needed: open `/next/?perf` on the iPhone, reproduce a missed tap, and screenshot the readout. It shows the worst stall and the number of dropped taps.

## 6. BHWE player-information audit (2 Dec 2026)

Reviewed Lab `main` at `94d553c`. The live `strip.html` runtime matches `8d36479`, the source and reproduction baseline after #92–#98. The older `index.html` application still ships, so its information surfaces are included in the source review. The [permanent BHWE contract](BHWE_0_1_INTEGRATION.md#permanent-player-information-contract) specifies the boundary for follow-up. This entry records the audit, reproduction and rollout plan.

### How information reaches the player

| Path | Current flow and disclosure point |
| --- | --- |
| Offers, refusals and costs | Physical proximity comes from the simulation. `walk.ts` and `PreviewSession` give fresh observations to the street and location APIs. They build engine candidates with `ACTIONS` labels, authored responses, cost/confirmation details and raw validator strings. The cards expose blocked candidates and counts; even the approach prompt can display `view.error`. `queryLocation` detaches its records for callers and still returns raw territory, eligibility and metadata. [Street API](../src/city/StreetInteractions.ts#L40) · [Location API](../src/city/LocationInteractions.ts#L565) · [Approach prompt](../src/strip/walk.ts#L119) |
| Authored dialogue | Encounter definitions provide speaker, line, expression and responses. The shared `encounterDialogue` already supplies speaker, portrait and display text. The city cards select the current line from action rows. These rows also carry response details and reasons, and the host lacks a separate terminal phase. Keep the existing speaker contract and make the phase and next actions explicit. [Dialogue projection](../src/presentation/Dialogue.ts) · [Person card](../src/strip/personPanel.ts#L79) · [Place card](../src/strip/placePanel.ts#L158) |
| Action results and relationship changes | `executeStreetConversationAction` and `executeLocationAction` return resulting state and all newly appended event IDs. `PreviewSession` commits the result and `eventsOf` matches IDs without checking `observedBy`. Both result cards print the raw text. The place card adds AP, wallet and day deltas plus counts of internal transaction records. Separately, the person card sets `relationshipChanged` for any successful result with events; Gemini uses it to invalidate its cache, so it is an imprecise runtime signal and supplies no proof of a relationship change. [Street result](../src/city/StreetInteractions.ts#L115) · [Location result](../src/city/LocationInteractions.ts#L634) · [Session event lookup](../src/strip/previewSession.ts#L195) · [Person result](../src/strip/personPanel.ts#L165) · [Place result](../src/strip/placePanel.ts#L307) · [Simulation cache](../src/sim/engine.ts#L885) |
| World and status changes | The campaign clock, actions and dawn update trusted engine state. `living.ts` syncs the trusted `queryGangWorld` feed, including records the player never observed. Gemini suspends public routines and deduplicates spatial reactions by event and cause, with mapped locations required for spatial disturbances. Preserve physical reactions. A character disappearing from sight does not give the player their diagnosis, schedule or custody details. The inspector is already gated by `?dev`. The default page still attaches a raw `__strip` debugging object, which is a diagnostics boundary concern separate from rendered leakage. [Living host](../src/strip/living.ts#L110) · [Trusted world feed](../src/systems/gang/Queries.ts#L143) · [World reactions](../src/sim/worldEvents.ts) · [Inspector mount](../src/strip/simControls.ts#L120) · [Debug object](../src/strip/main.ts#L463) |
| Activity, notices and legacy views | `visibleEvents` checks observers and drops `world` data. `eventView` checks again and translates text. The legacy Activity Feed uses both, and its encounter scene filters source and outcome events. These are useful starting points. Legacy direct-error branches in `App` and `StrategyPanels`, raw status in People/Set, and generic risk labels in `ActionCard` still warrant review. `playerText` changes surface wording and cannot determine whether a claim was witnessed or authorized. [Event log](../src/core/EventLog.ts#L36) · [Player information](../src/presentation/PlayerInformation.ts#L81) · [Activity Feed](../src/ui/ActivityFeed.tsx) · [Legacy errors and outcomes](../src/ui/App.tsx#L414) · [Strategy panel](../src/ui/StrategyPanels.tsx#L37) · [Action card](../src/ui/ActionCard.tsx#L100) |

### December 1 findings

| Finding | Cause and evidence | Proposed correction |
| --- | --- | --- |
| **P0 · Quanny's private knowledge after a false claim** | `resolveQuanny` records the dismissal for Quanny and the player, then records his membership reasoning for Quanny alone. It removes the private grievance memory from the player. Both city command results nevertheless include both event IDs and the cards print both texts. The legacy visible feed correctly excludes the reasoning. **Reproduced on both current city APIs.** [Quanny resolution](../src/systems/Quanny.ts#L179) · [Raw result lookup](../src/strip/previewSession.ts#L195) | Share an observer-aware result projection and explicitly submit the heard dismissal as feedback. Retain the knowledge, grievance and retaliation evidence internally. Apply projection to results, recap and later history. Do not edit simulation evidence to fix display. |
| **P0 · Closed conversation offers business and social actions** | The false claim acknowledges the encounter and sets Quanny's business to blocked. That removes the active-scene gate, but the host still has a person card open. It re-queries and shows greeting, contact, introduction and standing actions, plus an enabled `Talk business with Quanny` that wins prompt priority. The entry check only tests meeting, availability and location. Deal checks run later. **Reproduced with the same reply.** A receivable and a later repair discussion are distinct from reopening the same dismissal. [Terminal response](../src/systems/Quanny.ts#L200) · [Business entry and deal checks](../src/systems/Quanny.ts#L103) · [Social gate and prompt priority](../src/city/CharacterInteractions.ts#L58) · [Mapped business registration](../src/city/LocationInteractions.ts#L356) | Return the terminal phase with the dismissal and retire commands for that interaction. Require a fresh, eligible interaction for a new approach. Separate an actual deal, collecting agreed debt and a legitimate repair opportunity in the engine. Keep unrelated place services available. Test stale buttons and ordinary later re-approach. |
| **P0 · Reach out announces closeness immediately before harm** | `resolveAction` applies relationship gains and writes “You’re getting closer” or attributes approval. `resolvePlayerOrNpcAction` then invokes location exposure before returning. Willingness thresholds and unresolved conflict are separate; a character can pass the former and still react violently in the latter. With a seeded reachable conflict fixture, one accepted `contact` returned the closeness message, a shooting and admission in that order. The owner reported assault. The exact playtest run was unavailable for comparison. [Social action](../src/core/ActionEngine.ts#L616) · [Post-action exposure](../src/core/ActionEngine.ts#L933) · [Conflict selection](../src/systems/Danger.ts#L492) | Project after all consequences settle. Preserve real dialogue, completed transfers and injury, and discard inferred closeness when the exchange is interrupted or supplies no observable evidence of it. Audit whether the accepted action and its actual AP, time and relationship effects agree with the intended interrupted behavior. Decide any rule change explicitly. Leave private reasons in diagnostics. |
| **P1 · Labels expose mechanics** | `standing` inherits “Build a local connection” from `ACTIONS` in both generic action paths. The action concerns local representation, but proximity to an eligible faction member can produce the same label as an authored interaction. “Reach out” can also refer to a generic trust action. [Action definitions](../src/core/ActionEngine.ts#L121) · [Standing action](../src/core/ActionEngine.ts#L295) · [Street labels](../src/city/CharacterInteractions.ts#L130) · [Location labels](../src/city/LocationInteractions.ts#L221) | Project what the player actually asks or does at the current place with this character. Keep internal verb IDs and exact costs. Use a plain greeting where the game only supports a greeting, and preserve authored service labels such as the grocery delivery. Avoid inventing character work or dialogue to decorate a generic action. |
| **P1 · Blocked candidate counts and raw reasons** | Both cards generate “Not available now (N)” from the complete blocked list. The person card can expose the first blocked reason as a summary. The place card groups all blocked options by raw reason. This leaks how many actions the engine enumerated as well as candidate names, stale-observation errors and reasons the player has not learned. [Person fold](../src/strip/personPanel.ts#L119) · [Place fold](../src/strip/placePanel.ts#L179) | Keep a disabled opportunity and an explanation when the player already knows about it and can understand the restriction. Examples include a closed shop, insufficient cash or an agreed payment date. Unlearned topics and private timing gates stay in diagnostics. Retain a recoverable message for a once-visible option that became stale. |
| **P1 · Injury and police feedback becomes a generic report** | `Danger` already records the violent act, admission with billing and restrictions, sometimes a police response, and later discharge. `Incarceration` records separate custody, confiscation and release. The live cards flatten command events into a text stack and append generic deltas, with no dedicated consequence projection for status changes after the card or at dawn. The world tracker is a physical reaction path, and the legacy app already has recovery and custody panels. The probe reproduced the violence and admission chain. The exact police roll from the owner’s playtest was unavailable. [Danger and admission](../src/systems/Danger.ts#L177) · [Discharge](../src/systems/Danger.ts#L287) · [Custody and release](../src/systems/Incarceration.ts) · [Legacy recovery panels](../src/ui/App.tsx#L779) | Use causal ordering and separate narrative beats for observable harm, care, billing, known police activity, custody and release. Show actual costs, payment, debt, restrictions and known dates. A siren or observed patrol can communicate activity without disclosing the investigation. Never imply the player was arrested because police responded or disclose another person's status without an observation or report. Route major eligible consequences through result, persistent status or notification as appropriate so closing the card, dawn or reload does not erase them. |

### Other exposure found during the trace

- **Place and household data.** The place subtitle prints location IDs and internal kinds. Scenery shows a production note. The household block exposes authored assignment notes, roster entries and raw “canon, no engine record yet” placeholders. The politics block prints the internal lawful economy scalar and current control directly. Keep recognizable place names, witnessed people and learned neighborhood facts. A map roster or private social affiliation alone does not authorize a name or address. [Place header](../src/strip/placePanel.ts#L115) · [Household and territory](../src/strip/placePanel.ts#L285)
- **Character records and unavailable NPCs.** Verify names, aliases, family ties, faction affiliation and an absent person's condition through recognition, introductions, authored public knowledge or answers earned in play. The present card reads engine identity and raw status and shows all registered family relations. The approach prompt reads identity from campaign state when the oracle has no target. Use the established identity rules and keep a neutral presentation where the player has not learned the fact. [Person header](../src/strip/personPanel.ts#L79) · [Character projection](../src/city/CharacterInteractions.ts#L199) · [Approach](../src/strip/walk.ts#L119)
- **Receipts and diagnostics.** Count items actually paid for, received, sold or confiscated, with public item names and real amounts. A count of exchange record IDs and “Done” or “Nothing changed” tell the player little. Save errors can report that recovery or a fresh campaign was needed while keeping schema and exception details in diagnostics. Treat the default global debug handle as a development seam and review how tests access it before gating it. This is an interface disclosure rule in a local client game. [Place result](../src/strip/placePanel.ts#L307) · [Load and save errors](../src/strip/previewSession.ts#L65) · [Clock/status panel](../src/strip/simControls.ts#L84)

### Implementation priorities

1. **P0 · Shared read and result boundary.** Codex adds the smallest shared projection at the current city APIs and `src/presentation` seam. Keep engine commands, event history and state intact. Claude replaces the raw event, error and count readers in the two cards and the approach prompt. Start with the demonstrated false claim and terminal conversation; cover both command paths before removing the old display fallbacks.
2. **P0 · Settled action feedback and interruption.** Codex determines phase after all accepted action effects, with explicit handling for refusal, interruption and actual receipts. Coordinate with Gemini so the existing pause/resume behavior and world sync follow that phase. Validate separately whether any action or relationship rules need changes, with owner approval for behavior changes beyond the contracted correction.
3. **P1 · Consequence delivery and meaningful availability.** Author the known injury, custody, police and recovery messages and deliver them across action results and later status updates. Change location and relationship labels to authored, contextual affordances. Audit what supports each visible disabled reason. Claude owns how the existing host displays these fields. Gemini supplies world cues and observer context supported by the simulation.
4. **P2 · Remaining surfaces and guardrails.** Apply the boundary to household, neighborhood, save diagnostics, histories, accessibility labels and the remaining legacy callers. Preserve existing board freeze rules. Add focused boundary tests for new readers and keep the raw world feed and inspector available on the trusted side.

Use the existing tests for `PlayerInformation`, character interactions, Quanny, and danger as starting points. Add street and mapped regression tests that preserve exact prices, wages, AP, agreed repayments and known restrictions while changing hidden scores, knowledge or unrelated event lists. Test refused or interrupted conversations, stale commands after closure, later legitimate repair and collections, privacy across recaps and reload, and causal delivery without duplicate notices. Mobile checks should exercise default `strip.html`, both city card paths, accessibility text and a separate explicit developer session. Test private NPC hospitalization or custody from outside observation range and verify the player's own known injury or custody remains legible. Check engine results stay deterministic and that reading the projection does not mutate state, advance RNG or change save format.

**Audit evidence.** Two temporary deterministic Vitest probes on `8d36479` reproduced the false-claim leak and post-dismissal offers through the city APIs, and the same-command closeness/harm contradiction through the street API. The false-claim fixture used a fresh open-city campaign at Lil Jay’s, then executed `meetQuanny` and `claim:blocks`. The synthetic conflict fixture used seed 10, verified presence at Lil Jay’s, an unresolved lethal conflict and a tie within the current willingness gate. Source review traced the existing result renderers and the world feed. Browser and end-to-end verification of the proposed changes belongs to the implementation pass.
