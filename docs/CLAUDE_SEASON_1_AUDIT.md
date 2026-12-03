# Season 1 world and presentation handoff

Owner direction approved December 3, 2026. This is a Codex inspection of the Claude-owned lane for Claude’s integration review. The findings describe the Lab code and existing test coverage. The studio scene below is the owner-approved dialogue source arranged for fixed playback.

## Origin, world and anchors

| Status | Surface | Integration finding |
| --- | --- | --- |
| Implemented, with browser coverage | Fresh Reservoir geometry and resume | The walkable Lab already spawns by Lil Jay’s Market at the authored `PLAYER_START`. The host loads the existing autosave or manual slot before initializing a fresh run. Preserve the geometry, existing saves and developer open-city entry. The previous PR #110 Chromium save-and-reload verification covered the walkable host. [City map](../src/strip/cityMap.ts) · [Controller entry](../src/strip/walk.ts) · [Host](../src/strip/previewSession.ts) · [Browser spec](../tests/strip-walk.spec.ts) |
| Implemented but inconsistent | First campaign and neighborhood selector | The walkable host currently uses `openCity: true` for a fresh campaign, skipping The Chains. The older app passes the neighborhood selected by the player into initialization. Claude and Codex need to coordinate the normal fresh Season 1 entry and leave post-opening access available for developer playtesting. Location, current residence, affiliation and personal relationships need separate display inputs. The Reservoir spawn remains a starting position as the supported property system takes responsibility for residence data. [Host](../src/strip/previewSession.ts) · [Older app](../src/ui/App.tsx) · [New-run UI](../src/ui/NewRun.tsx) |
| Implemented, with browser coverage | Physical Quanny interaction | The market doorway and nearby-NPC cards already use verified presence. Existing browser coverage walks up to Quanny and checks the engine-built card, portrait and scene action. Codex owns when first contact fires and the consequences of the player’s claims. Integrate the full fresh-run confrontation and verify the Angels false-claim branch from the live host when Week 1 is wired. [Market map](../src/strip/cityMap.ts) · [Person card](../src/strip/personPanel.ts) · [Browser spec](../tests/strip-walk.spec.ts) |
| Implemented anchors, dependent gameplay | Week 1 and Week 4 Southside access | The Southside Towers and The Lot have walkable anchors `south.towers` and `south.the-lot`. The live host still hardcodes the Reservoir as the observed zone for street conversations. Confirm valid district and presence context before wiring cross-neighborhood scenes. Reuse mapped Southside places for existing encounters where Codex’s contracts call for them. Flacco’s Week 4 prompt depends on progression and actual presence. [Southside map](../src/strip/southsideMap.ts) · [Host observation](../src/strip/previewSession.ts) · [Existing Lot link](../src/ui/StreetLife.tsx) |
| Missing walkable anchor, dependent on event contract | Week 2 Nawf Ave Station | The registry has `nawf.el-station`. Current walkable door and nav data cover the Reservoir and Southside. The required Week 2 experience is off-screen and uses the registry identity in information outputs. It can ship without a playable station, reconstructed scene, eyewitness content, encounter prompt or station travel gate. Future physical Nawf integration can reuse the existing ID. [Location registry](../src/board/locations.ts) · [Walkable doors](../src/strip/cityMap.ts) · [Navigation](../src/strip/navMap.ts) |
| Missing, dependent on Codex and Gemini | Week 3 recording studio | The walkable map has no studio anchor and the approved script names no address or studio operator. Record the unresolved venue and access point separately. Claude needs a reviewed presentation anchor or an authored transition from Mega’s invitation, plus the engine’s scene availability and playback state. Gemini needs the resulting presence contract if the invitation depends on meeting Mega. [Walkable doors](../src/strip/cityMap.ts) · [Season 1 outline](design/SEASON_1.md) |
| Intentionally deferred | Season 2 and unapproved world detail | Keep Season 2 at its approved premise while Season 1 is built and tested. Retain each neighborhood’s approved look and existing character art. The Stixx comic supports family and neighborhood history. Chapter 1 needs no playable reconstruction. [Neighborhood Visual Bible](neighborhoods/VISUAL_BIBLE.md) |

## Player information and playback

- **Street rumors.** Reuse the portrait and speaker-line treatment for information that an eligible contact can share through presence and social connections. Gemini controls propagation and Codex exposes eligible information. Keep uncertainty or attribution when the returned information calls for it. [Person card](../src/strip/personPanel.ts) · [Dialogue block](../src/strip/placePanel.ts)
- **Activity feed.** Present concise relevant updates after the player has the information. The older app already reads visible events and unseen important outcomes. The walkable host has per-action result events and needs the shared player-facing projection for citywide updates. Keep unrelated NPC actions out of the feed. [Older app](../src/ui/App.tsx) · [Narrative notifications](../src/ui/NarrativeNotifications.tsx) · [Host results](../src/strip/previewSession.ts)
- **Stixx City News.** Add a dedicated presentation for significant public developments using publishable facts supplied by the event projection. An arrest or death can qualify when public. News, rumor and feed may reference the same incident ID with different text and eligibility. Their display and acknowledgment cannot resolve the world event. [Game event log](../src/core/EventLog.ts) · [Player information projection](../src/presentation/PlayerInformation.ts)
- **Character cards.** Continue to use engine-returned service and interaction eligibility. Hero, Steward and ordinary are character relevance categories. Their presentation should keep occupation and affiliation separately legible. Keep current portraits and model assignments during the roster correction. Specialized Hero and Steward interactions need their own reviewed gameplay contracts. [Person card](../src/strip/personPanel.ts) · [Character interaction contract](CHARACTER_INTERACTION_CONTRACT.md)
- **Studio scene.** Extend the existing speaker-line presentation for an ordered scripted sequence. Render the stage descriptions as narrative text, with approved portraits only where available. The engineer is a stage role with no additional authored dialogue or biography. Use one continuation control per beat. Keep the protagonist’s spoken lines in the fixed sequence. Verify save and reload preserve or safely resume the sequence once Codex defines its progression contract. Verify readable text, touch targets and focus at the supported phone viewport. [Dialogue block](../src/strip/placePanel.ts)

## Week 3 · A Way Out

Fixed sequence in the owner’s order. Stage rows describe what the player sees. All dialogue rows are spoken in playback.

| Speaker or stage | Text |
| --- | --- |
| Stage | Mega took his headphones off and stepped out the booth. |
| Mega | What you think, cuzzo? |
| Protagonist | That shit hard. |
| Stage | He grinned, looking back toward the engineer. |
| Mega | Run that back one more time for me, bro. |
| Stage | He came and sat next to me while the beat played through the speakers. |
| Mega | I’m telling you, cuz. This shit starting to move for real. |
| Protagonist | Yeah? |
| Mega | Hell yeah. Motherfuckers starting to reach out. People I don’t even know. |
| Stage | He sat back for a second. |
| Mega | I gotta get up out that Southside shit, though. |
| Protagonist | What you mean? |
| Mega | Man, these young niggas ain’t listening to nobody. Everybody wanna prove something. Justice trying to get shit going the right way and half these niggas looking at him like he moving funny. |
| Stage | He shook his head. |
| Mega | Shit ain’t even about money no more. |
| Mega | I’m getting tired of that shit, cuzzo. Real talk. I wanna wake up one day and not have to worry about what the fuck happened while I was asleep. |
| Stage | He looked over at me. |
| Mega | And when this music shit take off, you coming with me. |
| Protagonist | Man, you better remember that shit. |
| Mega | Nigga, who else I’ma take with me? |
| Stage | We both laughed. |
| Mega | Nah, for real though. We got too much family wrapped up in this shit already. Look at Panic. |
| Stage | He looked back toward the booth. |
| Mega | I’m trying to do something different, cuz. For all of us. |
| Stage | The engineer called him back over. |
| Stage | Mega stood up and held his fist out. |
| Mega | We gon’ be straight. |
| Stage | I bumped his fist. |
| Protagonist | Already. |

## Presentation integration order

1. Verify the fresh full-campaign entry at the existing Reservoir spawn, keeping autosave/manual loading and developer post-opening access. Recheck Quanny and Week 1 with Codex.
2. Integrate the Week 2 rumor and concise activity projection from the same authoritative event. Then wire the public-news presentation against its disclosure rules.
3. Confirm a studio presentation anchor or transition with the owner and Codex. Run the script as a fixed narrative sequence when progression makes Mega’s invitation available.
4. Surface eligible Set recruitment and delegation without forcing affiliation or a particular third member. Confirm click-through from Flacco’s authored Week 4 beat when the completion predicate is approved.
5. Verify the sequence on the walkable Lab host across a fresh game, an existing campaign, save and reload, and supported phone viewports. Claude reviews anchor placement, dialogue presentation and shared integration with Codex and Gemini.
