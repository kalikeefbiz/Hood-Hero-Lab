# Season 1 production tracker

**The one authoritative tracker** (AGENTS.md 000; Vesper's production realignment for the owner, 2026-12-08).
- **Updates:** each agent updates its own rows when a deliverable changes state. Claude keeps the file consistent. Vesper releases queued items and reviews.
- **Finish line:** a cohesive, visually acceptable, fully playable Season 1 pre-alpha on iPhone.
- **Last checked against the repository:** 2026-12-09 by Claude (branch heads, PR states, deploy runs, test runs).

**Rules in short:**
- One active implementation deliverable per agent.
- An open PR is not integrated. A merged PR is not an approved player experience.
- A blocked deliverable records its dependency here, and the agent moves to the next independently executable item in its own queue.

**Status words:**
- **active:** released and being worked.
- **released:** released, not started yet.
- **queued:** waiting for release or for the active item.
- **blocked:** waiting on another deliverable or an answer.
- **in review:** PR open.
- **done:** merged and deployed; the owner may still need to playtest.

## Active

| ID | Agent | Status | Dependency | Branch / PR | Acceptance criteria | Deployment | Remaining defects |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **D1** Rio Gabriel gameplay contracts | Codex | review (location contracts); remainder queued while D5 is active | None: it works on ids, not coordinates | `codex/rio-gameplay-contracts` | The seven `rio.*` places resolve through the location API. `rio.homes` is registered. Approved residential robbery targets exist. Ids are unchanged. No coordinate dependence. No invented households, prices or businesses. | — | The seven existing place IDs resolve through the location API using their existing links. Remaining: register `rio.homes`, wire the three approved Santa Rosa robbery targets, designate the three Lorena Rd homes private, and carry the territorial boundary into gameplay data. Claude promotes the seven storefront anchors to doors after review. Household assignments, market terms and new businesses remain pending owner decisions. |
| **G1** Canonical body library completion | Gemini | released | — | — | Outstanding foundation validation is finished. The female master body is reconciled with the merged library. Shared-clip compatibility is documented. Duplicated assets or clips are listed for later optimization. No new pipeline. | — | **#124 is already merged:** GitHub marks it merged because its commits reached main inside #138 (`public/assets/models/characters/body-female-v1/`). G1's reconciliation starts from that state, not from the open-PR state. |
| **C3** Character likeness, clothing and texturing benchmark | Claude | active (released by the owner 2026-12-09, with the 00J likeness hold lifted) | Approved body library (on main); an owner-approved reference and Meshy credits for the benchmark head | `claude/npc-likeness-process` | One complete, production-quality NPC on a library body. A reproducible written workflow covering the ten pipeline stages below. Visual acceptance criteria. Mobile asset budgets. Transferable to Codex and Gemini. Not the whole cast. | — | **Workflow written:** `docs/character-foundation/CHARACTER_LIKENESS_PROCESS.md`, run by `art/pipeline/character/build_character.py`, with the wardrobe in `art/wardrobe/`, the deformation check and an `npc` budget in `check-character.mjs`. A dry run (stand-in head) passed every gate. **No separate Claude benchmark (owner, 2026-12-09):** the MC is the quality bar, and Gemini (G4) and Codex (D5) build the first six NPCs on the process. The wardrobe holds only the MC's five garments; most references need more (Claude adds them, stage 5). Budgets are provisional until the benchmark is profiled on an iPhone. |
| **G4** NPC likeness batch 1: `dizzy`, `baby-canon`, `joker` | Gemini | released by the owner 2026-12-09 (start after bringing G1 to a clean stop) | The process doc on main; Codex's cargo pants for characters 2 and 3 | `gemini/npc-<id>`, `gemini/wardrobe-<garment>` | Built with `CHARACTER_LIKENESS_PROCESS.md`, meeting its acceptance criteria and the `npc` budget. Shared garments (pullover hoodie, bandana) and the tattoo extension added once, for both agents. Brief: `docs/handoff/npc-likeness-gemini.md`. | Claude wires each into the city with an iPhone preview | — |
| **D5** NPC likeness batch 1: `justice`, `mookie`, `lil-deuce`, then `quanny` rebuilt from the new reference | Codex | active | Justice's first Meshy scan failed the bare-neck gate; needs the existing task's free retry or separate owner authorization. Gemini supplies the skin-tattoo step, pullover hoodie and bandana. | `codex/npc-justice`; [cargo pants #151](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/151), [garment prints #152](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/152) in review. | All four pass the likeness workflow and NPC budget. One PR per character; the shared wardrobe parts and print step are reusable by both builders. Brief: `docs/handoff/npc-likeness-codex.md`. | Claude wires each into the city with an iPhone preview | The first Justice scan kept the jacket collar. Before sheets are in the Justice draft; the remaining wardrobe pieces are still in production. |

**C2 notes (done, #141):**
- **What landed:**
  - The single-source geography is `src/strip/cityGeography.json` and `.ts`, documented in `docs/CITY_GEOGRAPHY.md`.
  - Rio Gabriel moved 166 m east through its district origin and was regenerated. Its geometry and ids are unchanged.
  - Downtown is reserved at x 28..184, solid except three temporary connector roads drawn as development infrastructure.
  - Updated: district detection, nav graph, walkable and camera bounds.
  - Old Lab-save simulation checkpoints from before the move are rebuilt instead of restoring NPCs at old coordinates.
- **Known defects:**
  - The connectors have no street lamps, so they are dark at night.
  - The connector sidewalk is a little wider than the Reservoir's at the x 22 join.
  - The rebuild of old checkpoints touches Gemini's `src/sim/persistence.ts`; G2 should review it.
  - WebKit was not run (the container's WebKit doesn't match the pinned Playwright).

## Queued (in order per agent; not released)

| ID | Agent | Status | Dependency | Acceptance criteria |
| --- | --- | --- | --- | --- |
| **C4** Player consequences in the walkable city | Claude | queued | D2 for the authoritative fields | Arrest and custody, hospitalization and recovery, death and campaign end, presented from authoritative state. No duplicated rules. |
| **C5** Remaining Season 1 presentation | Claude | queued | Gameplay contracts as they land (D3, D4); studio venue answer | Each presentation need from D3/D4 integrated with an iPhone link. |
| **D2** Player consequence contract audit | Codex | queued after D1 | — | Documents the state fields, transitions and public APIs for arrest, custody, injury, hospitalization, recovery and death. Fixes only demonstrated defects. No second justice or injury system. |
| **D3** Week 1 campaign flow | Codex | queued | — | The Chains is the normal opening again, with the post-opening developer bypass kept (00B). Mega's request, participant presence, deadline and resolution are validated. The approved Quanny introduction is kept. Exact presentation dependencies for Claude are listed. |
| **D4** Weeks 2 to 4 sequencing | Codex | queued | Studio venue (`docs/questions/STUDIO_VENUE.md`) for Week 3 | The Station Incident is validated. Studio eligibility and durable completion follow the approved script. Recruitment and delegation progress through existing systems. Open canon goes back to Vesper. |
| **G2** Simulation on the corrected geography | Gemini | queued (dependency met; awaiting Vesper's release) | C2 merged to main: done 2026-12-09 | Navigation across the connectors. Destination resolution. Persistent routines. Off-view simulation. Territorial awareness. No stranded NPCs or invalid routes. Reviews the persistence check added in C2. |
| **G3** Combat-behaviour integration review | Gemini | queued | — | NPC combat decisions, reaction timing and behavioural ownership audited. Host logic that belongs in the simulation is identified. The smallest correction through existing contracts is proposed. No new combat engine. |

## Blocked

| ID | Blocked on | Owner of the unblock |
| --- | --- | --- |
| D4 (Week 3) | Studio venue: `docs/questions/STUDIO_VENUE.md` | Owner / Vesper |
| G4 | C3 benchmark | Claude, then Vesper's release |
| C4 | D2 contract audit (Claude can design the screens, but builds against D2's fields) | Codex |
| NPC body assignments in the city | `docs/questions/NPC_BODIES_FOR_VESPER.md` | Owner / Vesper |

## Completed

| ID | Agent | Branch / PR | Deployment | Remaining defects |
| --- | --- | --- | --- | --- |
| **C2** City geography correction | Claude | #141, merged 2026-12-09 (`69c35df`) | **Live:** Lab deploy for `69c35df` succeeded; the live bundle carries the connectors. | No street lamps on the connectors (dark at night). The connector sidewalk is slightly wider than the Reservoir's at the x 22 join. The persistence check in `src/sim/persistence.ts` awaits Gemini's G2 review. Owner playtest pending. |
| **C1** Likeness MC is the player | Claude | #138, merged 2026-12-08 (`9962b53`) after main (#139) was merged into it | **Live:** Lab deploy for `17f7f0d` succeeded (the `9962b53` run was superseded by the next push). | From the PR: a short web under a near-vertical arm, and the bicep corrective (both need runtime corrective shapes). Recoil and reload in the combat hooks are still procedural, not the new clips. Gameplay's wardrobe state is not wired to `dressMC`. Walk clip authored at 1.58 m/s vs the controller's 1.6. |
| Combat in the city (CCJ-01, #117) | Claude (integration) / Codex (rules) | #137, merged 2026-12-08 | Live | Owner playtest pending. |
| Library bodies playable on Walk and Idle v2 | Claude | #139, merged 2026-12-08 | Live | Untextured; developer comparison only (`?avatar=body-<id>`). |
| Eastside placed in the city, main-menu-first lifecycle | Claude | #135, merged 2026-12-08 | Live | Moved by C2. |
| Information boundary documentation | Codex | #100, merged 2026-12-08 | Live (docs) | — |
| Female master body | Gemini | #124: merged by inclusion in #138 | Live (asset) | Reconciliation is G1. |
| Pre-alpha checkpoint record | Claude | #118, closed 2026-12-09 with its branch kept; the document is preserved as `docs/checkpoints/PRE_ALPHA_PRE_POLISH.md`, marked historical, without its superseded `AGENTS.md` edits | — | — |

## Character production pipeline (AGENTS.md 000)

Every human character goes through the same stages. C3 sets the benchmark and writes the workflow; nobody keeps a parallel likeness method. **The workflow:** `docs/character-foundation/CHARACTER_LIKENESS_PROCESS.md` (each stage's command, output and gate).

1. Approved character reference.
2. Assigned canonical body (library, 00C/00J).
3. Individual likeness.
4. Hair and complexion.
5. Separate clothing assets.
6. Texturing and materials.
7. Skinning and deformation validation.
8. Shared animation validation.
9. Mobile optimization.
10. In-game registration and review (Claude), with an iPhone preview.

**Priority:** Season 1 narrative characters and the three developed districts first. Vesper sets the order. Approved bodies are not regenerated.

## Verification log

- **2026-12-09, C1.** Main (#139) merged into #138: two conflicts, `avatar.ts` and `walk.ts`.
  - `npm test` 723/723; `npm run build` passes.
  - Mobile Chromium: `strip-walk`, `strip-combat`, `body-preview` and `strip-preview` give 19/20. "presence follows the simulation" timed out in a 4-worker software-rendering run and passed alone.
  - An owner-side session pushed an equivalent merge first and merged #138. Its resolution keeps Body V1's own walk and idle and is the one on main.
- **2026-12-09, C2** (branch `claude/hood-hero-s1-realignment-elaqb6`):
  - `tsc` clean; `npm test` 735/735 (new `cityGeography.test.ts`); `npm run build` passes.
  - Mobile Chromium, `strip-walk`, `strip-combat`, `strip-preview`, `street-life`, `player-information` and `strip-news` (3 workers, software rendering): 25 of 26 pass, including the new connector walk test. "presence follows the simulation" timed out under load, as it did on C1's run, and passed alone.
  - WebKit not run.
- **2026-12-08, earlier runs** (#135 and #117 integration): see git history of this file before 2026-12-09.

## Questions for the owner or Vesper

No new ones from C1 or C2. Open ones that block items above:
- `docs/questions/STUDIO_VENUE.md` (D4, C5);
- `docs/questions/NPC_BODIES_FOR_VESPER.md` (body assignments);
- `docs/questions/VESPER_BRIEF_2026-12-08.md` (open questions, looks list).
