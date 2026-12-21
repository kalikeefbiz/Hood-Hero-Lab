# Week 1 presentation contracts

## Campaign entry and persistence

`src/core/Simulation.ts` owns `newCampaign`. A fresh Lab campaign starts in the Reservoir on Day 1 with the active `the-chains` incident, the group-held property `chains`, and the authored `mega-chains-request`. The fixtures built with `newGame` can still start at other origins. The live menu's `PreviewSession` starts the normal campaign on New Game and loads the saved campaign on Continue. Lab storage uses the existing manual and autosave slots, with the simulation checkpoint attached by the host.

Open `strip.html?playtest=open-city` and select New Game to start past the opening. Continue retains the saved storyline. `strip.html?sandbox&playtest=open-city` starts an isolated bypass for testing. No save version or keys change.

## Mega and The Chains

- **Authority.** `src/content/openingIncident.ts` defines the incident and the collective custody of Dizzy, Baby Canon and Joker. `src/content/encounters.ts` owns Mega's approved request, clarification, decision, assistance, and reaction lines. `src/systems/Encounters.ts` settles responses. `src/systems/EncounterLifecycle.ts` owns encounter status and the explicit `openStoryline` revisit.
- **Presence.** For a mapped meeting, pass the player's current location, current campaign time and fresh verified character IDs into `queryLocation` or `queryStreetConversation`. The street API uses the same location actions. The request and reaction require actual Mega presence and current availability. A participant whose status changes or who leaves range cannot continue through a previously returned command. The existing assistance choices are mediated through Mega. They do not imply that Pablo or the trio is standing at his location.
- **Display and commands.** Render the returned speaker, line, label, `cost`, availability reason and day-end confirmation. Submit the opaque command through `executeLocationAction` or `executeStreetConversationAction` with a fresh observation. Returning to Mega after promise, decline or delay offers the existing conversation entry and allows the player to continue the active incident. Use the settled result's projected feedback and conversation boundary. For history or notifications, use `eventView` and `informationChannelsView` from `src/presentation/PlayerInformation.ts`. Keep internal IDs, random outcomes and relationship scores in engine state.
- **Time and results.** The absolute due day from `incidentDueDay` in `src/systems/Commitments.ts` is Day 7. The observed promise feedback states the due day. `advanceDay` processes `advanceIncidents` before promise evaluation, allowing an eligible final-day leadership settlement before the resale fallback. Negotiation can change the demand, buyback charges the current quote, leadership decides on its own timeline, and forced recovery may fail and increase exposure. `resolveIncident` owns possession and outcome events. Only a promise creates the obligation. Its settled result and the group's authored aftermath derive from the persisted intervention and event history. An open-world player can ignore the incident and continue after its deadline.

## Quanny

A fresh campaign keeps the first-contact action unavailable during Day 1. Day 2 enables the existing introduction when the player meets available Quanny. The walkable host supplies verified presence on mapped arrival and can use `meetQuanny` at Lil Jay's if he arrives after the player. `beginQuanny` in `src/systems/Quanny.ts` creates the one-time encounter. `src/content/quannyEncounters.ts` supplies its existing choices. The resolved branch, disclosed meeting place and subsequent availability persist. The host should use the same location and street actions for the introduction and later business.

## In the walkable city (since 2026-12-21)

- **Presence:** `src/sim/storyCast.ts` adds Mega and Flacco to the live simulation at doors that already exist on the Southside. While The Chains is open Mega stays at Southside Towers (`src/strip/storyPosts.ts`); afterwards he keeps his routine. Nobody else from another district is added, and Pablo's access is unchanged.
- **What the player sees:** `src/strip/story/chains.ts` reads the campaign and returns the objective, the message and the closing card. It decides nothing. `src/strip/story/opening.ts` draws them.
- **First meeting:** on arrival Mega's own request comes before any chance run-in with him (`expose` in `src/systems/Danger.ts`).
- **Ending the day:** the manual End Day of World Clock V3 is offered from the clock's sheet, and beside the objective when the player is out of AP.
- **Look at it without a save:** `strip.html?sandbox&opening`. **Skip it:** `strip.html?playtest=open-city`, then New Game.
