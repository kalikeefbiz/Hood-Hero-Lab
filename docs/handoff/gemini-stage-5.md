# Gemini: Stage 5, things happen without the player (G6)

Released 2026-12-31. This is Stage 5 of [the living city](gemini-living-stixx.md). Stages 1 to 4 are live, along with street scenes, benches, seven train stops and 36 real passersby. Start from the latest `main`; read the last four sections of [your report](gemini-living-stixx-report.md) first, because Claude changed `streetCrowd.ts` after your Stage 4.

**The goal, in the owner's words:** "emergent gameplay and overall immersion". **The owner's check:** play for twenty minutes, then tell someone a story about people who weren't in a mission.

## Build, in this order

Two PRs. The first should be worth playing by itself.

**PR 1. A situation starts, and the block answers.**

1. **Situations start from causes the city already has:** who is there, whose block it is, what they remember about each other, the hour, and what just happened. Scenes (`streetScenes.ts`) are the natural place: an argument at a dice game, two people who have history meeting on a corner, a crew walking up on a cookout. Each one builds, turns one of several ways (talked down, walked off, shoving, hands) and ends.
2. **People nearby take a side or stay out of it**, by who they are and who they know. Friends step in or hold somebody back. Some watch, some leave.
3. **Named people are in it too.** Today they walk straight through a fistfight, and they never sit or eat. Make them react to a fight, the player's included, and use seats and food like everyone else.

**PR 2. It travels, and it lasts.**

4. **Word moves from person to person.** Who saw it, who they told, how it changed on the way. `informationPropagation.ts` already carries this for named people.
5. **It changes what people do for hours or days.** A corner empties after shots and people walk the long way. A regular stops coming to a shop because of who posts up outside. Two people who fell out keep their distance, or don't.
6. **Shops get their customers back.** Visits fell by about a third when people started staying put.

## Edges

- **Claude is taking the player's street encounters across the whole city right now** (`src/strip/story/street.ts`, `backup.ts`, `src/systems/Street*.ts`, `Fists.ts`). Leave those files alone. Keep `hold`, `letGo`, `canHold`, `summon` and `ctx.fight` in `StreetCrowdSim` working, and never start a situation with somebody who is held.
- **Astra owns the police** (`src/sim/police.ts`, `src/systems/Police*.ts`). Your fights already reach them through `selectStreetDisputePair`. Astra will build investigations later, and detectives will need true witnesses, so for each situation keep who was there, who could see it, and what they could make out, in a form another system can read.
- Lasting changes to relationships, injuries, deaths and money go through the existing engine. Don't settle them in the simulation.
- No names or backstory for unnamed people, and no news or feed message for something the player didn't see or hear about. They find out by watching, or because somebody tells them.
- Situations should be something you come across, not wallpaper. How often is yours to tune; report the number.

## Done means

- On each of the five hoods, a watcher sees something start, turn and end without touching anything, and two runs don't play out the same way.
- Give the owner one link that puts them near a situation soon, and say where to stand. It must use the ordinary rules, not a script.
- `npm test`, `npm run build`, and `scripts/sim/street-audit.ts` and `patrol-audit.ts` no worse than `main`. Also check motion at 60 fps; the audit samples twice a second and misses jitter.
- Save, reload and walk away in the middle of one: nothing duplicates and nobody gets stuck.
- Register the work in `docs/INTEGRATION_MAP.md`, add a Stage 5 section to your report, and open the PR for Claude to review and merge. List any pose you need drawn.
