# Character classification and interaction production contract

Owner-approved 2026-11-29, corrected by the subsequent BHWE PR #91 review. Implements the prior Gang System / Gameplay–World Simulation audit within the existing three-agent split.

## Canonical registration

`src/content/characterInteractions.ts` is the gameplay source for `CharacterClassification` (`hero` / `steward` / `ordinary`). Ordinary is the default. The approved Hero IDs are `mega`, `flacco`, `quanny`, `mr-lewis`, `pablo`, `dizzy`, `babycanon`, `joker`, `loco`, `justice`, `ty-ty`, `mookie`. The December 3 owner review also establishes six Stewards. The [Canon Bible](CANON_BIBLE.md) lists their occupations and classification. See the [Canon Bible](CANON_BIBLE.md#hero-characters). Rank, faction, occupation, employment, business ownership, Set membership, models and animation quality never determine class.

`CHARACTER_INTERACTIONS` separately registers references to existing authored encounter definitions by character ID. The shared `establishedTopics` array is removed. Hero classification adds no generic socialize, inquire, offer or transfer verbs. Adding or changing classification does not unlock a topic. Existing directed relationship, status, story, resources, AP and Set willingness validators still apply. No new dialogue trees or behavioral decisions are introduced. Ordinary contacts get Reach out and relevant introduction, standing, sponsorship and Set invitation actions. Ordinary Set members keep existing social cooperation, information and support actions. No individual loses persistence or eligibility for relationships, employment or business because of class.

| Character | Registered authored content / existing capability |
| --- | --- |
| Mega | The Chains request/reactions; existing work/family, lesson, lost chain, repaid pack and police-pressure topics |
| Flacco | Six-pack gift; existing gift follow-up and Set topics |
| Quanny | Authored introduction/business encounter and arrangement-continuity topic; existing market command |
| Mr. Lewis | Existing neighbors topic and grocery-delivery service |
| Dizzy, Baby Canon, Joker | Existing trio aftermath, with its established participant/location/story gates |
| Pablo | Existing Chains settlement remains a response in Mega’s scene; standalone character dialogue is pending |
| Ty Ty | Existing social introductions. Fresh Ty Ty is independent and ineligible for organization sponsorship. Standalone dialogue is pending. |
| Loco, Justice | Classification approved; standalone character dialogue is pending. Incarceration, leadership and other existing rules are unchanged |

The API’s detached `authoredContent` reports registered encounter IDs, location interactions and `dialogueStatus: "authored" | "pending"`. This inventories existing content; it is not an available-action list and does not instantiate a scene. Only returned `prompts[].actions` are executable. Existing topics retain their current encounter/UI entry points and authored discovery conditions; no new walkable topic entry point or arbitrary map anchor is fabricated. Ordinary `contact-angels` retains its already-authored territory-terms topic, demonstrating that authored content does not require Hero classification.

`CHARACTER_LOCATION_INTERACTIONS` associates the existing Quanny introduction/business and Lewis delivery commands with their character, place and prompt category. It grants no service to an occupation by itself. Place-bound purchases, employment and lease actions retain their existing location contracts and are independent of NPC classification.

## Retirement of the generic contact

Fresh campaigns no longer create `contact-blocks`. Reservoir starts are connected to `ty-ty` with their own ordinary local seeded tie (trust 18). Other starts keep earned introduction paths through the existing local network. Quanny and Ty Ty are canonically twin brothers. `src/content/characterFamilies.ts` registers one symmetric family edge and projects `{ characterId, relation: "twin-brother" }` through `queryGangWorld().characters[].familyRelations` and each interaction view’s `target.familyRelations`. Reading family identity never creates or changes relationship scores or memories. Their previously approved fresh-start numeric defaults (trust 18, affection 0, grievance 0, empty history) remain separate provisional gameplay values, not an inference about closeness from being brothers. Existing supported scores and histories are retained. Quanny/Baby Reek’s close-associate relationship is unchanged. Registration and reload preserve existing supported ties; no trust, grievances, memories, sponsorship or inventory are copied from the retired actor.

Ty Ty retains eligible social introductions and the Reservoir player acquaintance. The earlier sponsor and local representative assumption is superseded. Membership sponsorship remains a member role. His relationship still contributes to Quanny’s existing repair evidence. Existing campaign state is preserved on load.

`queryGangWorld` excludes the retired identity even when explicitly requested. Street and mapped interaction APIs reject it, introductions exclude it, and campaign simulation checkpoint validation rejects it. Gemini hydrates and reconciles from the authoritative projection; no sim-specific exclusion list or replacement identity is required.

**Temporary supply/access reduction:** removing the generic actor removes the second Reservoir wholesale candidate, including its cash and consignment route. Quanny is now the only existing Reservoir wholesale candidate; his normal relationship/story/availability rules apply. Mega's established supply route remains. Ty Ty's local standing actions and the existing neighborhood/organization-standing and participating-Set routes still provide market access. If Quanny is unavailable, the former generic supplier is unavailable as a fallback. Mookie's supplier role remains pending; no substitute supplier or free stock is added.

## Street and mapped prompts

`queryStreetConversation(state, observation, targetId)` remains read-only. The host supplies current campaign `time`, known zone, current physical proximity, and optionally a verified mapped `locationId`. Refresh presence when acting or confirming, even within the same minute. `queryLocation(state, context).characters` uses the same registration and grouping for mapped targets. Existing flat action arrays remain available to current callers.

The current engine query supplies `target.classification`, `target.familyRelations`, `authoredContent`, `prompts[]` (`kind`, `label`, `available`, `error`, `actions`) and `preferredPrompt`. Every action quotes its existing command, costs, timing, confirmation and blocking reason. Prompt priority among available actions is encounter → business → conversation → contextual → greet. An active encounter blocks unrelated social actions. Authored eligibility, location and all participants govern its discovery/responses. Existing ordinary Set scenes and workplace scenes remain authored encounters.

| Kind | Meaning |
| --- | --- |
| `greet` | Brief acknowledgment of an available, willing, physically present person, including a stranger. Repeated greeting changes no state: no AP, duration, RNG, trust, knowledge, connection, memory or event. |
| `contextual` | Small set of relevant existing actions. Reach out still costs 1 AP and 15 minutes; it requires established contact. Affiliation, introduction and Set actions retain their current gates. |
| `conversation` | Explicitly registered existing deeper topics or an authored character introduction. Hero class alone grants nothing. |
| `business` | Existing person-specific service at its required place, such as Lewis's delivery or Quanny business. Class grants no economic role. |
| `encounter` | Existing authored scene commands. Eligible active scenes take priority; pending scenes retain existing open/reopen rules. |

Opening a query/menu changes nothing. To greet, submit `{ type: "greet", targetId }` through `executeStreetConversationAction` or the mapped executor. Consequential social commands retain `{ type, targetId }`. A street view can also return `{ type: "location", targetId, command: LocationCommand }`; pass that exact envelope to `executeStreetConversationAction` with fresh observation. It revalidates the target's membership in that mapped service/encounter and delegates to `executeLocationAction`. It never guesses a location, moves the player or creates a scene. Commit the returned state and refresh world and presence data. Event IDs identify candidate records. Apply the [BHWE player-information contract](BHWE_0_1_INTEGRATION.md#permanent-player-information-contract) before any player-facing display.

```ts
const view = queryStreetConversation(state, freshObservation, characterId);
const prompt = view.prompts.find(p => p.kind === view.preferredPrompt);
// Gameplay decides availability. Use the player-facing projection for display.
const result = executeStreetConversationAction(state, refreshedObservation, selected.command, decision);
```

## Save impact and playtest entry

Campaign schema **14** is a deliberate Lab cutoff. Schema-13 and older campaigns are rejected with the existing new-test-run message; obsolete generic-contact debts or inventories are not migrated or transferred. This prevents old obligations from depending on a retired physical actor. Lab manual/autosave keys and the envelope format are unchanged; the frozen production repository/keys are untouched. The supported `newGame(..., { openCity: true })` entry still skips The Chains, keeps onboarding bypass/complete lesson state, and round-trips through saves. Existing UI dev entry remains available.

Classification, authored content registration and family identity are derived from content each query, so these review corrections need no new save version or migration. Schema 14 remains supported; family identity does not rewrite saved emotional relationships. No new mortality, investigations, enterprise, wealth model or unrelated dialogue is implemented.

## Integration and review

**December 3 handoff for Gemini** · Consume Hero, Steward and ordinary classifications from the authoritative roster. Ty Ty and Mookie are Heroes. The symmetric twin-brother edge remains available independently of emotional gameplay state. See the [repository handoff](HANDOFF.md#season-1-handoff--2026-12-03).

The remaining notes record the original PR #91 review and stacked validation.

- **Codex:** this registration, authoritative eligibility, authored content and consequences. No NPC agenda, social AI, autonomous encounter generation or behavioral simulation changes.
- **Gemini:** continue consuming `queryGangWorld().characters[].classification` and the projected roster, resyncing after gameplay/load/dawn. #90 already reads these values without inference. Preserve personality, autonomy, NPC-to-NPC decisions and reactions in Gemini's lane.
- **Claude:** render projected prompts, choices, costs and reasons, manage assets, animations and physical interaction range, and call the existing executors. Keep validation detail and raw event records on the trusted side of the host. This contract originally shipped the engine query. The [BHWE audit](CODEBASE_AUDIT_2026-11-06.md#6-bhwe-player-information-audit-2-dec-2026) tracks player-facing adoption.

Main baseline: `3364c51`, with #68, #86 and #87 merged. Reviewed open #88/#90 (simulation), #89 (fractional snapshot fix), #69 (documentation) and the separate asset/protagonist/wardrobe and experimental PRs. This branch does not absorb them. #89 remains a separate fix. The board exception changes only two player-facing spelling strings to **Blocc Boys**; faction ID `blocks` is retained.

Regression coverage includes canonical roster/defaults, independent roles, Ty Ty introductions/earned sponsorship/local representation, ordinary Set membership and authored cooperation, free greeting/no knowledge gain, ten-Hero registration, no Hero-granted dialogue verbs, character-specific authored registrations, score-independent family facts, existing business costs, authored priority, stale/missing presence, status/unwillingness, supported save reload and the Lab cutoff. BHWE review validation passed **544 tests in 40 files**, the production build, TypeScript, formatter checks and `git diff --check`. Current CI and browser results are recorded in PR #91. Existing build warnings concern third-party pure annotations, mixed static/dynamic imports and chunk size. Mobile browser results are recorded in the PR.

### Historical stacked review verification

The original stacked review used Gemini #90 at `44d4b37` and #89’s persistence correction at `4ba2601`. Test 7 omitted `classification` in its fallback fixture to exercise the missing-field behavior. The [fixture-only handoff patch](handoff/pr90-classification-fixture.patch) keeps the no-inference assertion and also verifies the real ten-Hero roster and twin-brother projection. An isolated #90 + updated #91 + #89 checkout passed all **69 tests in seven files** (including the #89 fractional clock regression), with this fixture correction applied. This patch reflects the historical roster. PR #91 records the production-build and CI evidence. No Gemini runtime or autonomous behavior source is modified by this PR. Schema 14 and the independent directed emotional records are checked alongside #89’s fractional-clock restoration/rejection regressions.
