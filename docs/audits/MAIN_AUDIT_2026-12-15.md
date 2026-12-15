# Main branch audit, 2026-12-15 (Claude, integration)

Owner's ask: a thorough audit of `main` and the game's current state, and productive work for Claude and Gemini.
Audited `main` at `1921784` (#192). Lanes per `AGENTS.md`: Claude integration/review (new environment and
character builds are paused by the owner since 2026-12-13), Gemini NPC simulation, Codex gameplay rules.
Astra is exempt and works on its own branch (`astra/street-level`, 16 commits ahead, not merged: intentional).

## Health of main

| Check | Result |
| --- | --- |
| `tsc --noEmit` | clean |
| `npm test` (Vitest) | 775 / 775 pass, 75 files |
| `npm run build` | passes (largest chunks: three 688 kB, Simulation 477 kB) |
| Lab deploy | green for every merge through `1921784` |
| Live menu (`strip.html`) | loads, no console errors, no failed requests |
| Live city (`strip.html?sandbox`, iPhone 14 emulation, Chromium) | no errors; 445 requests, ~126 MB downloaded, the city finishes streaming in ~50 s on a fast link; JS heap ~340 MB after load. Every GLB's textures are KTX2 (163 / 163 checked). |

Not measurable here: Safari's real memory ceiling and frame rate on the owner's iPhone (software GL in the container).

## Defects found

1. **Fixed in this PR:** the gold playtest-note button sat on top of the **Menu** button in the city (since Gear
   joined Menu on the top row). It now sits under that row (`src/strip/strip.css`). Before/after checked at iPhone 14 size.
2. **First load is heavy for a phone on cellular:** ~126 MB and ~50 s for the whole city on a fast link. The MC alone
   is 11 MB. Not a crash, but worth an on-device check by the owner before more is added.
3. **Tracker was stale:** HH-ENV-01 (#193), G2 (#192) and C4 (#182) are merged but were listed as in review. Fixed.
4. **Pre-existing e2e failures on untouched main** (recorded 2026-12-13): the places list includes Rio streets; the
   Quanny and Mr. Lewis conversation tests; the presence test. Vitest is clean; these are browser tests.
5. **Open environment defects, held for the owner** (environment work is paused): Gemini's ENV-1..5 from G2
   (`docs/handoff/g2-simulation-reliability.md`: NPCs standing in the road at the water tower door, no south sidewalks
   or crosswalks on the Downtown connectors, a sparse Southside sidewalk grid, no Southside/Rio households or
   gathering spots, a connector sidewalk 0.9 m off centre) and the register's R10-R16, S01-S07, E01-E04
   (`docs/environment/DEFECT_REGISTER.md`).

## Open pull requests

| PR | What | Verdict |
| --- | --- | --- |
| #187 Codex D3, Week 1 flow | New games start The Chains (Mega's request); Quanny's intro moves to Day 2; `?playtest=open-city` keeps the bypass. Tests pass on its branch; it conflicts with main only in the tracker. | **Hold.** Mega is a Southside character and the live simulation only populates the Reservoir, so in the walkable city a new player gets Mega's storyline with no Mega to meet, and Quanny is gone on Day 1. The player can still ignore it, but the opening would be broken by default. Merge once Gemini's G5 gives Mega verified presence; Claude then integrates both together with an iPhone link. Also note: it edits `src/strip/city.ts` and `previewSession.ts` (Claude's files); the changes are small and correct, so no objection. |
| #162, #166, #168, #170, #172 | Character and wardrobe deliveries | Suspended with character work (owner, 2026-12-12). Leave open, untouched. |

## Assignments

**Claude (integration and review only):**
- A1 this audit, tracker refresh and the Menu fix (this PR).
- D3 + G5 integration when G5 lands: merge #187 with the tracker conflict resolved, check Mega's meeting in the city,
  send the iPhone link.
- Fix the four pre-existing e2e failures (test and fixture hygiene), after D3 so the two don't collide.
- Not started without the owner: any environment defect above, any character work.

**Gemini:** G5, story-critical NPC presence outside the Reservoir, Mega first
(`docs/handoff/g5-story-presence-gemini.md`). Then G3 (combat-behaviour review), already queued.

**Codex:** nothing new; D3 waits on G5.
