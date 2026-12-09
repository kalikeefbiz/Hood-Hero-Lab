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
| **D1** Rio Gabriel gameplay contracts | Codex | partly done: the seven place contracts merged (#150, 2026-12-09); the rest queued while D5 is active | None: it works on ids, not coordinates | #150 merged; remainder on a later `codex/*` branch | The seven `rio.*` places resolve through the location API. `rio.homes` is registered. Approved residential robbery targets exist. Ids are unchanged. No coordinate dependence. No invented households, prices or businesses. | Merged with the 2026-12-09 integration | **Remaining:** register `rio.homes`, wire the three approved Santa Rosa robbery targets, designate the three Lorena Rd homes private, carry the territorial boundary into gameplay data. **Claude: done** (#164): the seven places are live `DOORS` (same ids, no geometry change); the bodega opens with the engine's actions. |
| **G1** Canonical body library completion | Gemini | done (#155, merged 2026-12-09) | — | #155 | Outstanding foundation validation is finished. The female master body is reconciled with the merged library. Shared-clip compatibility is documented. Duplicated assets or clips are listed for later optimization. No new pipeline. | Docs only | `approvedBodies.test.ts` 7/7; 12/12 bodies pass `check-skeleton.ts`. Record: `docs/character-foundation/BODY_LIBRARY_VALIDATION.md`. |
| **G4** NPC likeness batch 1: `dizzy`, `baby-canon`, `joker` | Gemini | active | The process doc on main (done); cargo pants and garment prints (merged 2026-12-09) | `gemini/npc-<id>`, `gemini/wardrobe-<garment>` | Built with `CHARACTER_LIKENESS_PROCESS.md`, meeting its acceptance criteria and the `npc` budget. Shared garments (pullover hoodie, bandana) and the tattoo extension added once, for both agents. Brief: `docs/handoff/npc-likeness-gemini.md`. | Claude wires each into the city with an iPhone preview | **Merged:** `hoodie-pullover-v1` (#156), skin-tattoo step `ch2_tattoos.py` (#169; procedural styles are a mechanism test only, a character's tattoos come from its approved reference). **Changes requested 2026-12-09:** windbreaker #160 (shoulder spikes, 2 too close); Dizzy #166 (bundles the unmerged windbreaker, hair shards at the hairline and nape, preview default engine changed, head trimmed silently at export); bandana #167 (face mode covers the eyes); tank #168 (torn neckline, lumpy hem). Baby Canon is in progress on unmerged script changes and must be rebuilt from main. |
| **D5** NPC likeness batch 1: `justice`, `mookie`, `lil-deuce`, then `quanny` rebuilt from the new reference | Codex | active | **Justice's head:** the first Meshy scan kept the leather collar around the neck and fails the bare-neck gate. It needs Meshy's free retry (Studio only) or the owner's approval of a new 30-credit task. Gemini's bandana and skin-tattoo step. | `codex/npc-<id>`; #151, #152, #153, #154, #157, #158, #159 merged 2026-12-09 | All four pass the likeness workflow and NPC budget. One PR per character. Brief: `docs/handoff/npc-likeness-codex.md`. | Claude wires each into the city with an iPhone preview | **Merged:** cargo pants, high-tops, baggy jeans, leather belt, fitted cap, the garment-print step, and the stricter deformation check (a missing clip now fails; library bodies borrow IdleRubHead from the MC). **Still to come:** bomber, zip hoodie, then the characters. No character delivered yet. **2026-12-09 later:** boxers #163 merged (via #164). Changes requested: zip hoodie #162 and leather bomber #165 (shoulder and collar spikes, shared with Gemini's #160: fix in the fit step and add a spike check; bomber texture reads as fur). |

**C2 notes (done, #141):**
- **What landed:**
  - The single-source geography is `src/strip/cityGeography.json` and `.ts`, documented in `docs/CITY_GEOGRAPHY.md`.
  - Rio Gabriel moved 166 m east through its district origin and was regenerated. Its geometry and ids are unchanged.
  - Downtown is reserved at x 28..184, solid except three temporary connector roads drawn as development infrastructure.
  - Updated: district detection, nav graph, walkable and camera bounds.
  - Old Lab-save simulation checkpoints from before the move are rebuilt instead of restoring NPCs at old coordinates.
- **Known defects:**
  - ~~The connectors have no street lamps~~ fixed (#164): 21 lamps, part of the night light pool.
  - ~~The connector sidewalk looks wider at the x 22 join~~ fixed (#164): the width was right (3.2 m), but the connector stood 15 cm higher than the Reservoir. Its sidewalk and road now match the Reservoir's levels. A 10 cm north-south offset on Lil Bit Lane remains (the Reservoir's road edge is at 3.2, Rio's at 3.3); left as is.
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

| **T1** City transportation: personal vehicles and public transit | TBD — Vesper to assign on release | queued (design approved; not released) | Current production priorities unchanged; scope and sequencing to be set before release | Own, purchase, customize and park personal vehicles at designated locations; enter an accessible vehicle to fast travel between neighborhoods, without manual driving or vehicle physics. Public transit provides a primary, affordable alternative through designated stops. Walking/running remains local exploration. Preserve the established vehicle economy and license-plate identity; no bicycle or scooter implementation. Fares, travel time, parking rules, customization depth, eligibility and restrictions remain design decisions. Validate authoritative costs, time, location and vehicle state through existing contracts, with an iPhone playtest on eventual release. |

**T1 release hold (owner, 2026-12-08 Pacific):** record only; do not start implementation, reorder current work, or initiate Downtown construction. Agent ownership and any necessary phased handoffs will be decided by Vesper at release.

## Blocked

| ID | Blocked on | Owner of the unblock |
| --- | --- | --- |
| D4 (Week 3) | Studio venue: `docs/questions/STUDIO_VENUE.md` | Owner / Vesper |
| Justice (D5) | An owner decision on the head: Meshy's free retry in Studio, or a new 30-credit task | Owner |
| C4 | D2 contract audit. D2 has not started: Codex queued it after D1, whose remainder waits behind D5. Claude works C2's defects meanwhile. | Codex (or Vesper to reorder D2 ahead of D1's remainder) |
| NPC body assignments in the city | `docs/questions/NPC_BODIES_FOR_VESPER.md` | Owner / Vesper |

## Completed

| ID | Agent | Branch / PR | Deployment | Remaining defects |
| **C3** Character likeness workflow | Claude | #148, #149 merged 2026-12-09 | Docs and pipeline on main | **Done (owner, 2026-12-09):** the workflow is delivered (`CHARACTER_LIKENESS_PROCESS.md`, `build_character.py`), and the likeness MC is the quality bar; there is no separate benchmark NPC. Budgets stay provisional until the first NPC is profiled on an iPhone. |
| --- | --- | --- | --- | --- |
| **C2** City geography correction | Claude | #141, merged 2026-12-09 (`69c35df`) | **Live:** Lab deploy for `69c35df` succeeded; the live bundle carries the connectors. | Lamps and the x 22 join fixed in #164. The persistence check in `src/sim/persistence.ts` awaits Gemini's G2 review. Owner playtest pending. |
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
