# Character classification and interaction production contract

Owner-approved 2026-11-29, reviewed by Vesper for BlackHouse production coordination. Implements the prior Gang System / Gameplay–World Simulation audit within the existing three-agent split.

## Canonical registration

`src/content/characterInteractions.ts` is the gameplay source for `CharacterClassification` (`hero` / `ordinary`). Ordinary is the default. The provisional Hero IDs are `mega`, `flacco`, `quanny`, `mr-lewis`, `pablo`, `dizzy`, `babycanon`, `joker`. The owner still confirms the final roster, including Loco and Justice; both currently default to ordinary. Rank, faction, occupation, employment, business ownership, Set membership, models and animation quality never determine class.

`CHARACTER_INTERACTIONS` separately registers existing dialogue topics by character ID. Adding or changing classification does not unlock a topic. Registration supplies existing engine actions; their directed relationship, status, story, resources, AP and Set willingness validators still apply. No new dialogue trees or behavioral decisions are introduced. Ordinary contacts get Reach out and relevant introduction, standing, sponsorship and Set invitation actions. Ordinary Set members keep existing social cooperation, information and support actions. No individual loses persistence or eligibility for relationships, employment or business because of class.

`CHARACTER_LOCATION_INTERACTIONS` associates the existing Quanny introduction/business and Lewis delivery commands with their character, place and prompt category. It grants no service to an occupation by itself. Place-bound purchases, employment and lease actions retain their existing location contracts and are independent of NPC classification.

## Retirement of the generic contact

Fresh campaigns no longer create `contact-blocks`. Reservoir starts are connected to `ty-ty` with their own ordinary local seeded tie (trust 18). Other starts keep earned introduction paths through the existing local network. Quanny and Ty Ty receive mutual acquaintance (trust 18, affection 0, grievance 0, empty history). This is distinct from Quanny/Baby Reek's close relationship. Registration and reload preserve existing supported ties; no trust, grievances, memories, sponsorship or inventory are copied from the retired actor.

Ty Ty can introduce the player, build local standing, sponsor affiliation and satisfy local representative/promotion rules. Existing standing/trust/contribution/cooldown gates remain. Quanny's repair evidence now reads Ty Ty's actual trust alongside Mega and Mr. Lewis, and the limited Quanny connection permits new sponsorship recognition through the existing rule. Ty Ty has no leadership or wholesale role.

`queryGangWorld` excludes the retired identity even when explicitly requested. Street and mapped interaction APIs reject it, introductions exclude it, and campaign simulation checkpoint validation rejects it. Gemini hydrates and reconciles from the authoritative projection; no sim-specific exclusion list or replacement identity is required.

**Temporary supply/access reduction:** removing the generic actor removes the second Reservoir wholesale candidate, including its cash and consignment route. Quanny is now the only existing Reservoir wholesale candidate; his normal relationship/story/availability rules apply. Mega's established supply route remains. Ty Ty's local standing actions and the existing neighborhood/organization-standing and participating-Set routes still provide market access. If Quanny is unavailable, the former generic supplier is unavailable as a fallback. Mookie's supplier role remains pending; no substitute supplier or free stock is added.

## Street and mapped prompts

`queryStreetConversation(state, observation, targetId)` remains read-only. The host supplies current campaign `time`, known zone, current physical proximity, and optionally a verified mapped `locationId`. Refresh presence when acting or confirming, even within the same minute. `queryLocation(state, context).characters` uses the same registration and grouping for mapped targets. Existing flat action arrays remain available to current callers.

Each character view supplies `target.classification`, `prompts[]` (`kind`, `label`, `available`, `error`, `actions`) and `preferredPrompt`. Every action quotes its existing command, costs, timing, confirmation and blocking reason. Prompt priority among available actions is encounter → business → conversation → contextual → greet. An active encounter blocks unrelated social actions. Authored eligibility, location and all participants govern its discovery/responses. Existing ordinary Set scenes and workplace scenes remain authored encounters.

| Kind | Meaning |
| --- | --- |
| `greet` | Brief acknowledgment of an available, willing, physically present person, including a stranger. Repeated greeting changes no state: no AP, duration, RNG, trust, knowledge, connection, memory or event. |
| `contextual` | Small set of relevant existing actions. Reach out still costs 1 AP and 15 minutes; it requires established contact. Affiliation, introduction and Set actions retain their current gates. |
| `conversation` | Explicitly registered existing deeper topics or an authored character introduction. Hero class alone grants nothing. |
| `business` | Existing person-specific service at its required place, such as Lewis's delivery or Quanny business. Class grants no economic role. |
| `encounter` | Existing authored scene commands. Eligible active scenes take priority; pending scenes retain existing open/reopen rules. |

Opening a query/menu changes nothing. To greet, submit `{ type: "greet", targetId }` through `executeStreetConversationAction` or the mapped executor. Consequential social commands retain `{ type, targetId }`. A street view can also return `{ type: "location", targetId, command: LocationCommand }`; pass that exact envelope to `executeStreetConversationAction` with fresh observation. It revalidates the target's membership in that mapped service/encounter and delegates to `executeLocationAction`. It never guesses a location, moves the player or creates a scene. Use the returned state and event IDs and then refresh world/presence data.

```ts
const view = queryStreetConversation(state, freshObservation, characterId);
const prompt = view.prompts.find(p => p.kind === view.preferredPrompt);
// Render the returned choices, costs and errors; gameplay decides availability.
const result = executeStreetConversationAction(state, refreshedObservation, selected.command, decision);
```

## Save impact and playtest entry

Campaign schema **14** is a deliberate Lab cutoff. Schema-13 and older campaigns are rejected with the existing new-test-run message; obsolete generic-contact debts or inventories are not migrated or transferred. This prevents old obligations from depending on a retired physical actor. Lab manual/autosave keys and the envelope format are unchanged; the frozen production repository/keys are untouched. The supported `newGame(..., { openCity: true })` entry still skips The Chains, keeps onboarding bypass/complete lesson state, and round-trips through saves. Existing UI dev entry remains available.

Classification is derived from content each query, so later roster edits need no persisted character field or migration. No new mortality, investigations, enterprise, wealth model or unrelated dialogue is implemented.

## Integration and review

- **Codex:** this registration, authoritative eligibility, authored content and consequences. No NPC agenda, social AI, autonomous encounter generation or behavioral simulation changes.
- **Gemini:** continue consuming `queryGangWorld().characters[].classification` and the projected roster, resyncing after gameplay/load/dawn. #90 already reads these values without inference. Preserve personality, autonomy, NPC-to-NPC decisions and reactions in Gemini's lane.
- **Claude:** render the returned prompt/choices, manage assets/animations and physical interaction range, and call the existing executors. Adopt the prompt fields when wiring the live host. This PR supplies gameplay contracts; presentation adoption remains Claude work. `src/strip/**`, assets and simulation runtime are untouched.

Main baseline: `3364c51`, with #68, #86 and #87 merged. Reviewed open #88/#90 (simulation), #89 (fractional snapshot fix), #69 (documentation) and the separate asset/protagonist/wardrobe and experimental PRs. This branch does not absorb them. #89 remains a separate fix. The board exception changes only two player-facing spelling strings to **Blocc Boys**; faction ID `blocks` is retained.

Regression coverage includes canonical roster/defaults, independent roles, Ty Ty introductions/earned sponsorship/local representation, ordinary Set membership and authored cooperation, free greeting/no knowledge gain, deeper-topic validation, existing business costs, authored priority, stale/missing presence, status/unwillingness, supported save reload and the Lab cutoff. `npm test` passed **541/541 tests in 40 files**; `npm run build`, `npx tsc --noEmit` and `git diff --check` passed. Existing build warnings concern third-party pure annotations, mixed static/dynamic imports and chunk size. Mobile browser results are recorded in the PR.

### Stacked review verification

An isolated checkout of Gemini #90 (`44d4b37`) with this change and #89's snapshot-clock patch passed **51/51 tests** across six files and the production build after a fixture-only correction. #90 test 7 originally expects `queryGangWorld` to omit classification; that assumption is superseded by this assignment. Its unmodified stacked run was **50 passed / 1 failed** (`hero` versus expected `unclassified`). The [handoff patch](handoff/pr90-classification-fixture.patch) explicitly omits the field in that fallback fixture, retaining the original no-inference assertion. Apply it to #90 during integration. No Gemini runtime or test source is modified by this PR.
