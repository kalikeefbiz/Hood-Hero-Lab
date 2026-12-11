# BHWE 0.1 — Foundation Integration

The foundation integration merged in #92. The walkable Reservoir (`strip.html`) is BHWE's live host.

## Merge sequence

| Order | PR | Owner | Why here |
| --- | --- | --- | --- |
| 1 | #89 fractional-time snapshot check | Codex | Independent one-line persistence fix on `main`; #91 and #88 restore checkpoints through it. |
| 2 | #91 character classification and interactions (schema 14) | Codex | Gameplay contracts the simulation and host consume: Hero/ordinary class, Ty Ty, family edges, street prompts. Auto-merges with #89 (`SimulationSnapshot.ts`, `worldSimulationIntegration.test.ts`). |
| 3 | #88 world simulation consolidation | Gemini | Campaign-clock simulation, population hydration, status sync, conversation interrupts, checkpoint reconcile. |
| 4 | #90 integration corrections (stacked on #88) | Gemini | Time-skip continuity, `CharacterAssetRegistry`, classification consumption. |
| 5 | Fixture correction | (from #91's `docs/handoff/pr90-classification-fixture.patch`) | Test-only: #90's "unclassified" fallback fixture now omits the field explicitly, because gameplay supplies it. |
| 6 | Live host wiring | Claude | `src/strip/**`, `strip.html`, browser specs. |

All merges were conflict-free. After steps 1–5: 561/561 unit tests in 42 files, `tsc` clean.

## Foundation host wiring

- **Campaign, not a throwaway.** Default `strip.html` loads the Lab autosave (then the manual slot) through `SaveSystem` (schema 14, existing keys) or starts a fresh campaign with The Chains. A fresh start with `?playtest=open-city` bypasses the opening. See [Week 1 presentation contracts](WEEK_1_PRESENTATION_CONTRACTS.md). `?sandbox` and the `?select` developer selector keep the isolated in-memory campaign. A schema-13 or older save is rejected by the save system and the city starts a fresh campaign, saying so in the clock sheet.
- **One clock.** Foreground play calls `advanceActiveTime`; the simulation's `updateWithClock(dt, worldTime(state))` reads it every frame. After every committed gameplay change, dawn and load, the host calls `syncCampaignState(queryGangWorld(state, undefined, cursor))`. The simulation has no clock of its own here. Lighting switches dusk/night at the clock's dawn and dusk.
- **Population and presence.** Boot uses Gemini's `reconcileSimFromCampaign` (restore a valid checkpoint, else rebuild from the authoritative roster). Figures are created when someone first comes into view and removed when they leave public life (arrested, hospitalized, laying low, dead).
- **Character assets.** `src/strip/characterAssets.ts` is Claude's registry, injected into `new AvatarAdapter(registry)`. Approved rigs: Quanny, Mr. Lewis, Flacco, Mega. Everyone else is a plain stand-in figure with a tinted name tag. Only the nearest three people within 14 m show a name tag, and a tag that would overlap a nearer one is skipped (2026-12-01).
- **People.** Walking up to anyone, standing or mid-walk, asks `queryStreetConversation` with a fresh observation (current campaign time, zone, verified nearby ids from the simulation, and the mapped place only when the engine has the player there). The prompt shows gameplay's preferred prompt (`Greet · Bam`, `Interact · Drew`, `Talk business · Quanny`, `Continue conversation · Quanny`). Tapping opens a conversation card: the NPC pauses and faces you (`beginPlayerConversation`), the card renders the returned prompts, costs, refusals and the engine's day-end confirmation, and every choice re-observes before `executeStreetConversationAction`. Closing (or walking away) resumes their routine (`endPlayerConversation`). When the person stands at a mapped place within reach, the engine's normal arrival there happens first, so that place's services and authored scenes come back too.
- **Authored encounters** render the engine's dialogue line above your answers in both cards; the place card keeps its existing flow.
- **Saving.** Autosave after every committed change, at dawn, every 30 s and on tab hide, with `withSimulationSnapshot(state, extractSimSnapshot(sim))` captured at the campaign minute. Manual “Save game” in the clock sheet writes the manual slot.
- **Households.** All nine non-Splash Blocc Boys now live in the two Blocc Boys bandos (`res-home-15` Dirty Money Dr, new `res-home-05` Lil Bit Lane south), per canon (“other BB share bandos”). Residents with engine records moved from `canonResidents` to `residents`. Without this, ten people used Lil Jay's stoop as home and stood at the market door all night.
- **Developer levers (`?dev`).** Time skip (1 h / 4 h), an engine `arrest()` on a copy of the state, a commotion, and Gemini's inspector. Sandbox runs keep clock speed buttons.

## Validation

See the PR for the full log. Unit tests, production build and an iPhone 13–viewport Chromium session with real touch input on the campaign.

## Handoffs recorded at #92

- **Codex:** Quanny's first contact (`beginQuanny` via the arrival hook) opens at whichever Reservoir place the player first arrives at, regardless of where Quanny physically is. The board's `enterGameplay()` opens it at the player's current location (`reservoir.homes`, a district-wide location with no single physical spot); the city therefore does not call `enterGameplay()` for fresh campaigns, and treats an engine-held scene with a person who is physically next to you as being at the player's engine place.
- **Codex/Gemini:** a Greet has no character-specific reply. The host shows a neutral “Name greets you back.” until gameplay or the simulation supplies one.
- **Gemini:** in campaign mode there is no hook for clip-matched walk speeds for approved rigs (the old host passed profiles). The renderer's clip time-scaling covers most of the mismatch.
- **Owner:** the six business operators (Miss Denise, Unc Ray, Ms. Tonya, Nell Price, Mr. Harris, Reggie) and Drew have no mapped household; at night the simulation rests them at its fallback anchor (Lot Court).
- **Claude (next):** PR #74 (protagonist avatar) touches `avatar.ts`, `walk.ts` and `main.ts`; its changes are additive and should rebase cleanly onto this branch.

## Permanent player information contract

Owner directive, December 2, 2026 ([AGENTS.md §00K](../AGENTS.md#00k-bhwe-player-information-permanent-owner-directive-2026-12-02)). **Engine truth is not player knowledge.** This requirement applies to the live host and every player surface. The requirements below specify the boundary for scoped follow-up work. The audit records where the current implementation still bypasses it.

| Surface | Allowed inputs and responsibilities |
| --- | --- |
| Engine and world simulation | Keep complete state, decisions, causal links, event records, NPC knowledge, eligibility checks and results. Continue sharing the trusted `queryGangWorld` feed, current presence and campaign clock. |
| Developer diagnostics | Explicit inspector or test surfaces may show source IDs, eligibility reasons, relationship deltas, decision logs, private event evidence and raw state. Associate them with the same command or causal event for debugging. |
| Player-accessible information | Project known identity and place information, current offered actions, public requirements, quoted and settled costs, owned resources, agreed terms, and known restrictions. A positive assertion needs a source the player can reasonably access. |
| Authored dialogue and narrative feedback | Supply the current speaker, approved illustration or expression, line, response choices, and scoped acknowledgement. A character’s statement stays attributed to them. Rumor and inferred sentiment remain qualified. |
| Observable gameplay consequences | Use verified observations, communications and the player's own status or receipts to show what happened, with appropriate timing. Include material consequences such as interrupted activities, injury restrictions, confirmed custody, release and actual money owed or paid. |

**Shared read and result model.** Build the projection alongside the existing `src/city` queries and `src/presentation/PlayerInformation.ts`. Use the same projection in street and mapped conversations. Keep the canonical command as an opaque reference and revalidate using fresh presence, phase and campaign time when acting or confirming.

- **Query.** Return a known subject and the current interaction phase, an optional authored dialogue beat, and the actions the player can meaningfully see. Each option carries a contextual label, its quote and confirmation terms when applicable, and either availability or a player-known reason. Omit unlearned options and private reasons, including counts that reveal hidden options. When a freshly invalid action was visible moments ago, explain the observable change or offer a neutral retry message. Keep internal eligibility and its reason codes available to the trusted caller.
- **Result.** After the engine finishes the action and its triggered effects, return the next interaction phase, the authored response or refusal, ordered eligible consequences, and actual player-visible receipts and restrictions. Use stable causal references for deduplication and history. Use explicit phases such as open, ended or interrupted so a terminal exchange closes or becomes result-only for that interaction. A future encounter gets a fresh eligibility check. Preserve unrelated actions that remain valid elsewhere.
- **Disclosure.** Evaluate witnessed, communicated, discovered and own/public facts at their existing source. `observedBy` constrains witnessed event candidates. An appended event ID, participation as an actor, proximity alone, or visibility to the simulation never grants disclosure. Map supported facts to explicit narrative or receipt fields. Missing mappings may yield neutral feedback appropriate to the action, and diagnostics retain the raw record. Keep `playerText` and `playerReason` for compatible legacy copy after disclosure. String replacement cannot make a private fact safe.
- **Ordering.** An assault or other interruption can coexist with an internal relationship change. The final result may show a factual exchange that actually happened and the interruption in order. A provisional score gain supplies no evidence that the NPC felt closer. Keep event positions and physical cues grounded in verified simulation state. Admission, billing, observed police activity, verified custody and release remain separate facts even when they share a cause.
- **Adoption.** Codex supplies the shared projection, authored content and tests. Claude consumes it in the live host and owns presentation. Gemini supplies verified observations and world reactions through the existing simulation and retains diagnostic traces. Route later owner-approved work through the existing save, encounter, action and simulation paths. Start with the [priorities in the audit](CODEBASE_AUDIT_2026-11-06.md#implementation-priorities).
