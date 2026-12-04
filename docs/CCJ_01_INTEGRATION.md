# CCJ-01A combat integration

Import gameplay commands and projections from `src/systems/Combat.ts`. BHWE owns the campaign snapshot, action budget, participant authority, equipment, ammunition, random resolution, and outcomes. The city host owns observation and input routing. Gemini supplies NPC decisions and presence through the host. Claude supplies player input and spatial queries through the same host.

## Host transaction boundary

Read the current campaign snapshot at dispatch. Bind `actorId` to the player controller or the canonical NPC that owns the proposal. Build the frame and aim observation inside the trusted host. Keep raw UI payloads and NPC proposals separate from these observations. Serialize commands through the same campaign state owner. On success, commit `result.state` once before processing another command. On denial, `reason` explains the rejection and `state` is the input snapshot. Retry accepted commands against the latest state using the original ID. Never branch campaign state to execute concurrent proposals.

`CombatFrame.at` is `combatTime(state)`, the exact campaign day and cycle offset expressed in elapsed milliseconds. Supply the verified zone and optional registered location ID, and the canonical IDs inside the encounter area. Use the same zone and location throughout the encounter. A zone-only engagement uses a locally verified area within that zone. The host should retain that physical area for the duration of the authorization. Refresh the observation at dispatch even when the time value matches. For shots, provide `CombatAim` for that actor from the same frame. Its target is the first character intersected by the unobstructed aim query, or `null` for an environmental miss. An obstruction before a character is an environmental miss. Quality is a finite normalized aim score from zero to one. Use one for a direct, unobstructed intersection in the initial adapter. Submit friendly or unauthorized character intersections as rejected shots by passing the intersected ID. The engine owns the proficiency check, hit roll, and consequence.

## Encounter lifecycle

| Interface                                              | Contract                                                                                                                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `combatStartError(state, sourceActorId, start, frame)` | Read eligibility before confirmation. Returns a reason or null.                                                                                               |
| `startCombat(state, sourceActorId, start, frame)`      | Commit a unique request and open authorization. Supply ordered attacker and defender IDs, with the lead first on each side. Success returns the encounter ID. |
| `queryCombat(state, encounterId)`                      | Detached authorization and outcome, with a live flag and remaining milliseconds.                                                                              |
| `observeCombat(state, encounterId, frame)`             | Settle verified physical separation. Supply positive `departed` IDs, disjoint from `present`. Missing tracking data alone never settles the encounter.        |

CCJ-01A opens retaliation and ambush encounters based on a live lethal personal conflict or an active war between the leads. Attacking participants need existing combat certification and action budget. Player offense also checks the existing street onboarding gate. A player attack costs 1 AP. Each attacking NPC uses its existing daily action allowance. A defender spends zero AP and keeps its own weapon, skills and ammunition. The host admits allies only when verified present and eligible. Gameplay validates each side against the lead's faction or personal crew. A character can belong to one live encounter at a time.

For offense, bind the source to the lead attacker. For a verified NPC ambush, bind the source to the lead defender, mark the mode defensive, and supply verified immediate aggression as `frame.ambush = { attackerId, defenderId }` for the two leads. The lead aggressor must already have a drawn, loaded firearm. Defenders enter holstered. NPC ambushes involving the player use this path. NPCs can initiate offensive operations against other NPCs through the same checks. Ty Ty's protected-circle and Quanny ties restrict hostile action. Quanny and Baby Canon have fatality protection until the authored Station Incident resolves. Quanny also retains the established experienced-attacker requirement for lethal outcomes. Existing authored introductions and the Station Incident continue through their own gameplay paths.

The default window is 12 seconds. A trusted operation can set an integer duration from 10,000 to 15,000 milliseconds. An offensive objective succeeds when an attacker incapacitates the lead defender. A defensive escape succeeds when the whole defending side leaves range while available. Other verified separation, loss of one side's availability, campaign ending or expiration can close the encounter with the objective incomplete. A clock tick settles expiration automatically. Hosts can observe separation without changing the movement or camera system. There is no cancellation command.

## Intentions, equipment and ammunition

| Interface                                                                | Contract                                                                                                                                                                              |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setCombatCarry(state, actorId, { equip: weaponId })`                    | Use the existing ownership and proficiency checks. Equipping null unequips.                                                                                                           |
| `setCombatCarry(state, actorId, "draw" / "holster")`                     | Control carry visibility independently of fire authorization.                                                                                                                         |
| `firearmState(state.characters[actorId])`                                | Read equipped weapon ID, drawn flag, loaded rounds, capacity and carried reserve.                                                                                                     |
| `buyCombatAmmo(state, actorId, contactId, quantity, operationId, frame)` | Buy ammunition at $3 per round through existing contact access, wallet and inventory capacity. The broker is represented by the existing contact, with payment handled as an expense. |
| `prepareCombatFirearm(state, actorId, operationId)`                      | Load a drawn weapon between encounters. Uses carried reserve and fills the available capacity.                                                                                        |
| `submitCombatIntent(state, actorId, intent, frame, aim?)`                | Accepts `fire` and `reload` with `encounterId` and a unique command ID. Fire also requires a matching host aim observation.                                                           |

A successful fire attempt consumes one round, including on a miss. Reload transfers carried reserve into the weapon up to its capacity. Both use an initial 400 ms per-actor action interval. NPCs use the same equipment requirements and action interval. Unarmed characters cannot fire or reload, and their escape input is ordinary movement. Loaded rounds travel with the physical weapon stack on existing inventory transfers. A legacy weapon with no loaded count starts empty. Reserve uses ordinary inventory slots, capacity and transfers. The ammo price, fictional capacities, timing and hit curve are initial gameplay tuning.

Commands reject an unknown or unavailable character, unauthorized side/target, stale or incompatible spatial evidence, expired encounter, invalid or replayed ID, unavailable weapon, empty firearm, full firearm, insufficient reserve, or action interval violation as applicable. No resources are spent on denied commands.

## Outcomes and persistence

Read availability through `worldCharacterStatus(state, actor)` or the existing `queryGangWorld` actor projection. NPC admission uses existing hospitalization status, event reference and dawn discharge. Player admission, bills, recovery and death use their existing campaign lifecycle. Individual outcomes carry stable encounter, actor and event references. In the trusted world feed the start is a `crime` event, committed shots are `violence`, reload and closure are private `disturbance` records, and status changes are existing `injury`, `death` and `release` events. Shot and closure events link to the start via `sourceEventId`. Injury and death link to the shot, and release links to the admission. The closing event ID links back to the saved outcome. Follow these links for later incident, relationship, faction, information and investigation integrations. Use the existing observer-scoped projections for player-facing information.

`advanceActiveTime`, `advanceWorldTime` and dawn share the World Clock V3 timeline. Pause and save/load inherit campaign clock behavior. There is no elapsed offline time. At the deadline, firing expires even if no host shot is submitted. Settlement records the campaign time at which expiry was processed. The normal save envelope keeps the command history, active windows, completed outcomes, equipment, ammunition, injuries and Danger RNG. Older saves without combat fields remain valid.

## Working fixture

```ts
// The fixture state already contains an eligible lethal conflict and a drawn weapon.
const frame = {
  at: combatTime(state),
  zone: "reservoir" as const,
  present: [state.playerId, "quanny"],
};
const opened = startCombat(
  state,
  state.playerId,
  {
    mode: "offensive",
    requestId: "fixture-start",
    attackers: [state.playerId],
    defenders: ["quanny"],
  },
  frame,
);
if (opened.ok && opened.encounterId) {
  const shot = submitCombatIntent(
    opened.state,
    state.playerId,
    {
      kind: "fire",
      encounterId: opened.encounterId,
      id: "fixture-shot",
    },
    frame,
    { actorId: state.playerId, targetId: "quanny", quality: 1 },
  );
  if (shot.ok) state = shot.state;
}
```

[`src/tests/combat.test.ts`](../src/tests/combat.test.ts) provides executable setup, ammo acquisition, ambush, deterministic injury, expiration and save/load examples. Legacy robbery retains its existing authored action resolution. Its objectives and rewards are outside the retaliation/ambush contract. Initial combat adapters, agent tactics, character visuals and expanded investigation are separate production work.
