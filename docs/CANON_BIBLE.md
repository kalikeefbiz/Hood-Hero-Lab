# Hood Hero Canon Bible

**Authority · Owner-approved canon review, December 3, 2026 · PR #110.** This review supersedes earlier starting-origin, faction, classification, and Season 1 assumptions. The [decision register](questions/CANON_REVIEW.md) records the disposition of all twelve review items.

## How to use this Bible

| Status | Evidence and use |
| --- | --- |
| **Owner-confirmed** | A direct owner decision, a locked owner-approved brief, or an explicitly delegated approval. Apply it within the scope of that source. |
| **Implemented** | A current authored gameplay record, runtime rule, or mapped assignment. Use it for integration and continuity with the playable build. Owner approval requires its own source. |
| **Provisional** | A production default, test fixture, balance value, draft mapping, or planned beat. Keep it scoped to its stated use. |
| **Open** | A creative decision or missing fact. Check the [register](questions/CANON_REVIEW.md) before authoring dependent material. |
| **Superseded / conflicting** | A replaced rule, historical design, or disagreement between sources. The [continuity index](#continuity-index) records what agents should use today. |

Explicit owner decisions govern fiction. Keep the source and date when recording a decision here. Claude’s physical map is authoritative for current coordinates and destination IDs. Codex’s engine owns gameplay state, authorization and consequences. Gemini’s simulation owns runtime NPC decisions and presence. In character and story entries, **authored** identifies evidence from existing profiles, dialogue or encounter records. A map label, seeded trait, schedule, portrait, fixture, or saved campaign demonstrates its own scope only. When a choice or simulation can change an outcome, preserve the starting fact and describe the outcome as conditional.

## Stixx City

**Owner-confirmed.** Hood Hero takes place in fictional Stixx City. The setting blends contemporary street life with established neighborhood history and leaves the calendar year unspecified. The five districts and five factions are the established city scope. Neighborhood art references govern visual development within their briefs. The Stixx comic is an authoritative supporting lore source. Chapter 1 establishes family and neighborhood history without requiring playable recreation. [Goal 011 fiction brief](goals/GOAL_011_CHAINS_STREET_LIFE.md#a-execution-contract) · [Approved environment direction](design/GOAL_002_IMPLEMENTATION_SPEC.md#approved-design--what-is-locked) · [Neighborhood Visual Bible](neighborhoods/VISUAL_BIBLE.md)

| District | Owner-confirmed identity and visual direction | Implemented starting record and places |
| --- | --- | --- |
| **The Reservoir / Westside** `reservoir` | Oldest neighborhood and arguably poorest. Fictional Detroit/Flint influence, family homes, patched storefronts, industrial remnants and a tagged water tower. The Blocc Boys are rooted in the community. Lawful work, families and civilian friendships coexist with street activity. | Blocc Boys start in control, also explicitly locked in the Reservoir brief. The five playable streets and their anchors are listed below. [Reservoir source](RESERVOIR_CANON.md) |
| **Southside** `south` | Worn streets and Chicago-inspired housing projects. Owner reference renders informed the five-street build in Back Street territory. | Back Street control and internal friction over Justice’s legitimate-business direction. **Mercy St**, **No Love Lane**, **Back Street Blvd**, **Hard Times Rd**, **Last Chance Ave**. Church, community center, Towers A/B, rowhouses, The Court, The Lot, shop row, Back Street wall, houses and vacant properties. [Southside build #104](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/104) · [Map](../src/strip/southsideMap.ts) · [Location wiring #105](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/105) |
| **Rio Gabriel / Eastside** `rio` | Warm streets, lowrider culture and an established Latino community. Palm trees are allowed here under the December 1 owner art direction. Keep the established `rio.*` IDs. | Angels control, substantial community support and black-market trade. Rio Gabriel Bodega, Liquor and Auto Repair, La Esquina Taqueria, Angels mural, Courtyard apartments and San Gabriel Mission. Eastside has a separate build/preview process. [Eastside brief](neighborhoods/EASTSIDE_BUILD_BRIEF.md) · [Location records](../src/board/locations.ts) |
| **The Nawf / Northside** `nawf` | Bronx-inspired elevated rail and bodegas, Afro-Latino and Black cultural influences, and a defaced Mudgang memorial in approved art. | Blips and Mudgang share the zone with no single starting controller. Nawf Ave Station, Nawf Bodega, Nawf Deli & Grocery, Nawf Projects, The Court, barbershop, street market, memorial wall and community center. The station is the approved site of the Week 2 incident. [Location records](../src/board/locations.ts) |
| **Downtown** `downtown` | Commercial, industrial and political center, towers, docks and a strong police presence. | No starting faction controller. Stixx City Hall, Central Precinct, Port of Stixx, courier depot, Designer Drop and The Spot. The Season 1 studio’s identity is open. [Location records](../src/board/locations.ts) |

Back Street’s generational tension is canon. Emergent leadership outcomes are a production requirement. The [starting zone records](../src/content/city.ts) seed police, commerce, support and control for new campaigns. Treat those values as gameplay inputs. Consult [AGENTS.md](../AGENTS.md) and the [live host contract](BHWE_0_1_INTEGRATION.md) for current build scope. The frozen board registry retains location names and IDs, including places with limited or pending walkable gameplay.

## Protagonist origin

**Owner-confirmed.** The initial campaign begins with an unaffiliated Reservoir resident with established family roots in Southside. The MC grew up in the Southside and moved to the Westside recently; Panic went to prison shortly after. The MC is only now a player in the Stixx and not an observer, with no name of their own yet. Not everyone knows them: Eastside people do not, and do not care. They may know Mega’s name, which earns neither Mega nor the MC any respect there. The Nawf is in a deadly war and does not care about the MC either, unless given a reason. Quanny bangs on the MC because that is who Quanny is, not because of who the MC is or anything they did (owner, 2026-12-30). The selectable starting-neighborhood design is historical. Mega, Panic and Flacco form the protagonist’s primary starting circle. Panic is the protagonist’s incarcerated older brother and is physically absent at the start. Mega and Flacco refer to him periodically. Panic is eventually released, with timing and subsequent story unwritten.

The fixed origin leaves the player free to explore Stixx City, build relationships, affiliate later, develop an independent Set, relocate through supported property systems, and pursue legitimate or criminal progression. Origin, current residence, affiliation, relationships and faction reputation are separate. Existing saves retain their saved state.

### Quanny’s first encounter

Keep Quanny’s confrontational first meeting and the option to falsely claim Gabriel’s Angels, including its established hostile consequences. The encounter establishes that individual members can challenge the player, personal decisions affect later relationships, and interest in rival factions can emerge naturally. A Reservoir origin grants no automatic Blocc Boys acceptance, friendship, protection or recruitment direction. [Quanny encounters](../src/content/quannyEncounters.ts)

## Factions and social groups

All starting relations below are **owner-confirmed**. Friendly neutrality permits cooperation while imposing no formal alliance obligations. Player actions and autonomous events can change these relations. Faction identities, territorial boundaries, economic interests, individual ambitions and relationships guide emergent behavior. The approved starting relations and Ty Ty’s unaffiliated starting state apply to fresh campaigns. Existing saves retain their recorded mutable faction and character state. The records describe the opening politics. Autonomous behavior, recurring Nawf events, shared-market permissions and the Week 2 war transition need their own implementation.

| Starting pair | Relationship and context |
| --- | --- |
| Blocc Boys ↔ Back Street | Friendly neutrality. Street commerce, access to certain markets and trapping territories, and cross-neighborhood family and personal ties. The exact shared-market access rules need gameplay design. |
| Blocc Boys ↔ the Blips | Friendly neutrality. |
| Gabriel’s Angels ↔ Mudgang | Friendly neutrality. |
| Blocc Boys ↔ Gabriel’s Angels | Escalating hostility. A recent Blocc Boys robbery of a pawn shop in Rio Gabriel prompted the Angels to demand compensation for the unauthorized operation. The Blocc Boys refused. The Week 2 Station Incident escalates this rivalry into sustained warfare. |
| The Blips ↔ Mudgang | Active, deadly warfare in the Nawf from the opening, with near-daily shootings, retaliation and other hostile incidents. This war develops independently of the Blocc Boys–Angels rivalry. |

| Faction or group | Established identity |
| --- | --- |
| **Blocc Boys** `blocks` | Control the Reservoir and have no centralized active street boss. Informal influence comes from relationships, reputation, earnings and effectiveness. Specialize primarily in home invasions, strong-arm robberies, boosting and stolen-goods resale. [Reservoir canon](RESERVOIR_CANON.md#c-organization-and-relationships--locked) |
| **Splash Gang** `splash-gang` | Quanny’s inner group within the Blocc Boys, with Baby Reek, Tay Savage, Lil Deuce and K3. They use a shared bando. [Reservoir cast and households](RESERVOIR_CANON.md#d-approved-starting-cast--canonical-names-and-roles) |
| **Gabriel’s Angels** `angels` | Control Rio Gabriel. Incarcerated leader Cristian Santiago (“Loco”) still carries authority. Pablo runs things outside. They specialize in high-value heists involving cargo trains, Downtown lofts and jewelry stores. Dizzy, Baby Canon and Joker act together in The Chains and share one authored aftermath. [Goal 011](goals/GOAL_011_CHAINS_STREET_LIFE.md#a-execution-contract) |
| **Back Street** `backstreet` | Controls Southside. Justice is an older leader shifting toward legitimate business through his nightclub interests. Some younger members question his priorities and direction. BHWE should simulate this tension and leave leadership outcomes emergent. [Southside build #104](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/104) |
| **The Blips** `blips` and **The Muds / Mudgang** `muds` | Contest the Nawf. Each has an ordinary membership contact in the gameplay records. Additional leadership and alias details remain deferred. [Faction records](../src/content/factions.ts) |
| **Player’s Set** | Personal crew, distinct from city factions and their ranks. Flacco starts in it in the current game. [Gang foundation](GANG_SYSTEM_FOUNDATION.md) · [New campaign](../src/core/Simulation.ts) |

## NPC classification

**Owner-confirmed.** Character relevance, faction affiliation, occupation and gameplay permissions are independent.

| Level | Production intent |
| --- | --- |
| **Heroes** | Individually authored personalities, specialized interactions, significant relationships and narrative relevance. A collective development pass will define further Hero-specific actions and capabilities. |
| **Stewards** | Business operators and other functional community figures with occupational responsibilities, specialized services and persistent relationships. |
| **Ordinary NPCs** | Named, persistent residents with residences, routines, everyday interactions and contextual reactions. Bespoke dialogue and extensive lore can be reserved for characters who need them. |

The design pairs Bethesda-style persistent named residents with accessible everyday interactions in the spirit of Red Dead Redemption 2. Support resident persistence with simulation level of detail and the existing off-screen systems to protect mobile performance.

## Hero characters

The owner confirmed these twelve Heroes in the December 3 review. Keep established character records and approved visual references. [Registry](../src/content/characterInteractions.ts) · [Interaction contract](CHARACTER_INTERACTION_CONTRACT.md)

| Hero / ID | Background, personality and relationships |
| --- | --- |
| **Mega / Cuzzo** `mega` | Southside figure, protagonist’s cousin, mentor, supplier and aspiring musician. [Goal 011](goals/GOAL_011_CHAINS_STREET_LIFE.md) · [Season 1](design/SEASON_1.md) |
| **Flacco** `flacco` | Unaffiliated childhood best friend. Inexperienced but ambitious. [Character records](../src/content/characters.ts) |
| **Quanny** `quanny` | An 18-year-old Blocc Boys hitter, figurehead of Splash Gang and Ty Ty’s twin. Ambitious, hotheaded, calculating, loyal and unforgiving. He knows Mega and Panic by reputation. [Reservoir canon](RESERVOIR_CANON.md#c-organization-and-relationships--locked) |
| **Ty Ty** `ty-ty` | Unaffiliated street hustler and Quanny’s twin brother. See his behavioral rules below. **Look (owner, 2026-12-07):** Quanny’s face, with no gang colours, a different haircut and a clean-cut, fly style with glasses. [Character looks](questions/CHARACTER_LOOKS_FOR_VESPER.md#owner-answers-2026-12-07) |
| **Mr. Lewis** `mr-lewis` | Respected unaffiliated Reservoir resident, homeowner and owner of Lil Jay’s Market. **Authored:** He bought the market after its previous owners left Stixx City. [Reservoir canon](RESERVOIR_CANON.md) · [Character records](../src/content/characters.ts) |
| **Cristian Santiago / Loco** `loco` | Incarcerated leader of Gabriel’s Angels. [Character records](../src/content/characters.ts) |
| **Pablo** `pablo` | Cold and vindictive, values loyalty and respect, and oversees the Angels outside prison. [Character records](../src/content/characters.ts) |
| **Justice** `justice` | Older Back Street leader and former high-level dealer transitioning toward legitimate business through nightclub interests. [Character records](../src/content/characters.ts) |
| **Dizzy** `dizzy` | 19-year-old Angels member. Fashionable Hispanic male with a curly Edgar haircut. |
| **Baby Canon** `babycanon` | 18-year-old Angels member. Light-skinned Hispanic male with sleeve tattoos. |
| **Joker** `joker` | 21-year-old Angels member. Dark-skinned Hispanic male, tall and athletic. |
| **Mookie** `mookie` | Experienced Blocc Boys earner. Business-minded and income-first. Promoted to Hero in this review. His supplier role remains deferred. [Reservoir canon](RESERVOIR_CANON.md) |

### Ty Ty’s behavioral rules

- Ty Ty has deliberately chosen not to gangbang. He is close to the Blocc Boys and Splash Gang while belonging to neither. He always sides with Quanny and never develops personal beef with anyone in either group. The Angels target him because of his family tie regardless of his affiliation.
- He may enter the player’s personal Set when eligible. Recruitment must depend on a meaningful dimension beyond trust that repeated Spend Time interactions cannot satisfy. **Confidence** is a working name. Its calculation, naming and thresholds remain deferred to design review.
- He holds legitimate daily employment Downtown. He spends free time on street commerce, socializing and gathering information. The employer and hours remain unwritten. Gemini owns autonomous behavior under the existing simulation architecture. Codex owns gameplay eligibility and its consequences.

## Stewards

The owner approved six initial Stewards. Their existing personalities continue to guide authoring. Mr. Lewis is a Hero who operates a business.

| Steward / ID | Occupation and established traits |
| --- | --- |
| Miss Denise `miss-denise` | Reservoir Laundry operator and longtime local who knows the neighborhood’s families. |
| Unc Ray `unc-ray` | Barbershop operator with generations of neighborhood connections. |
| Ms. Tonya `ms-tonya` | Beauty Supply owner under financial strain and determined to stay. |
| Darnell “Nell” Price `nell-price` | Pawn & Resale operator, business-minded and cautious with strangers. |
| Mr. Harris `mr-harris` | Westside Warehouse manager who hires locally when possible. |
| Reggie `reggie-auto` | Mechanic who wants to keep No Refund Auto & Tires running. **Owner, 2026-12-07:** Latino, in his forties. The mechanic look first made for the Eastside moves to him, to diversify the Westside ethnically. “Ramirez” stays a separate Eastside mechanic at Rio Gabriel Auto Repair. [Character looks](questions/CHARACTER_LOOKS_FOR_VESPER.md#owner-answers-2026-12-07) |

## Ordinary persistent characters

The Reservoir names, stated dispositions and community roles below are **owner-confirmed**. Their runtime IDs come from `reservoirResidents.ts` and their current gameplay class is ordinary. Ordinary characters can hold persistent relationships, jobs, affiliations and Set ties, and use eligible authored interactions.

| Circle | Named characters and established roles |
| --- | --- |
| Blocc Boys | **Big Riq** `big-riq`, veteran with informal weight. **Dooda** `dooda`, young seller competing over customers and corners. **J-Money** `j-money`, boosting and resale. **Bam** `bam`, aggressive and sensitive to slights. **Trell** `trell`, quiet and dependable. **Boogie** `boogie`, outgoing, flashy and status-minded. **Nook** `nook`, low-profile with a small circle. |
| Splash Gang | **Baby Reek** `baby-reek`, Quanny’s closest associate, steady and loyal. **Tay Savage** `tay-savage`, impulsive and reputation-minded. **Lil Deuce** `lil-deuce`, young and focused on money and status. **K3** `k3`, quiet and observant. |
| Reservoir civilians | **Keisha** `keisha-reservoir`, local family ties and an ordinary job, avoids gang activity. **Miss Pat** `miss-pat`, older homeowner who remembers better years. **Shay** `shay-reservoir`, raises a child with help from relatives. |

[Approved Reservoir cast](RESERVOIR_CANON.md#d-approved-starting-cast--canonical-names-and-roles) · [Resident records](../src/content/reservoirResidents.ts)

**Implemented ordinary templates.** Alex (`resident-downtown`), Sam (`resident-rio`), Robin (`resident-south`), Drew (`resident-reservoir`) and Taylor (`resident-nawf`) are persistent generic residents with shared profile text. `contact-angels`, `contact-blips` and `contact-muds` are ordinary faction contacts. The Angels contact already has an authored territory-terms interaction. Their template names and defaults provide no further approved biographies. Anonymous preview residents serve as **provisional fixtures**. Panic’s narrative role is established in the [origin](#protagonist-origin). [Character records](../src/content/characters.ts) · [Gameplay–simulation integration](GAMEPLAY_WORLD_SIMULATION_INTEGRATION.md) · [Reservoir canon](RESERVOIR_CANON.md)

## Family and existing relationships

| Tie | Established fact and boundary |
| --- | --- |
| Quanny ↔ Ty Ty | **Owner-confirmed twin brothers.** One symmetric family edge. Trust, affection, grievance and memories are directed gameplay state. Numeric trust, affection, grievance and history seeds are **provisional gameplay defaults**. Ty Ty’s loyalty to Quanny and close social ties to both groups are fixed behavioral canon. Additional shared history remains unwritten. [Family registry](../src/content/characterFamilies.ts) · [Interaction contract](CHARACTER_INTERACTION_CONTRACT.md) |
| Player ↔ Mega | **Owner-confirmed cousins** and starting mentor/supply relationship. The player’s side of the family and any additional connections remain open. [Goal 011](goals/GOAL_011_CHAINS_STREET_LIFE.md) |
| Player ↔ Flacco | **Authored childhood best friends.** Friendship and Set membership are distinct ties. [Character records](../src/content/characters.ts) · [Relationships](../src/systems/Relationships.ts) |
| Quanny ↔ Baby Reek | **Owner-confirmed closest associate.** The engine seeds it in both directions. [Reservoir canon](RESERVOIR_CANON.md) · [Relationships](../src/systems/Relationships.ts) |
| Player ↔ Panic | **Owner-confirmed older half-brother.** Panic is Black and was born during their mother's first marriage. The MC is mixed-race. Panic wears a short fade with a sharp line-up and light facial hair. His tattoos are a 7.62 cartridge under his right eye, M.O.E above his left eye and Southside across his throat. Incarcerated and physically absent at the opening. His eventual release is canon. Its timing and story are unwritten. [Family record](../src/content/characterFamilies.ts) |
| Quanny → Mega and Panic | **Owner-confirmed knowledge by reputation.** The older Reservoir brief states that Panic is incarcerated for murder. The preferred alternate name and any further relationship remain deferred. [Reservoir canon](RESERVOIR_CANON.md#c-organization-and-relationships--locked) |
| Player and neighborhood ties | **Owner-confirmed:** Reservoir origin and Southside family roots. Future ties across Stixx City can develop through play. [Season 1](design/SEASON_1.md) |
| Other family mentions | **Owner-confirmed:** Shay raises a child with relatives and Keisha has local family ties. Names and family edges for those relatives remain open. **Authored:** Mega was with his girlfriend during the robbery. Her identity remains open. [Reservoir cast](RESERVOIR_CANON.md) · [Opening dialogue](../src/content/encounters.ts) |

## Properties, businesses and residences

**Owner-confirmed Reservoir street plan.** The [Reservoir brief](RESERVOIR_CANON.md#b-physical-streets--locked-do-not-rebuild) establishes these streets and roles. Use the [map](../src/strip/cityMap.ts) for the current positions and the [location API](../src/city/LocationInteractions.ts) for actions.

| Street | Established places |
| --- | --- |
| Lil Bit Lane | Principal Blocc Boys link-up and street-work area. Lil Jay’s Market (`reservoir.lil-jays`) is Mr. Lewis’s business. Quanny often meets people outside. Preserve one market. |
| Blocc Boy Boulevard | Commercial strip with Reservoir Pawn & Resale (`reservoir.pawn`), Unc Ray’s barber shop, Ms. Tonya’s Beauty Supply and Liquor & Deli. The Liquor & Deli operator is open. |
| Dirty Money Drive | Family homes, the duplex and Reservoir Laundry (`reservoir.laundry`), operated by Miss Denise. |
| No Refund Road | Westside Warehouse (`reservoir.warehouse`) managed by Mr. Harris, Lot Court (`reservoir.lot-court`), and No Refund Auto & Tires with Reggie. |
| Big Mouth Boulevard | Older residential blocks, the 327 boarded house (`reservoir.boarded-house`) and the water tower (`reservoir.water-tower`), the Westside’s westernmost landmark. |

**Owner-confirmed property principles.** Mr. Lewis owns his home and market. Splash Gang shares a bando. Other Blocc Boys can share bandos or live with relatives. Shared homes and multigenerational households are established. Deed, operator, residence, presence, and player access are separate facts. A rendered building alone grants no purchase or entry rights. Unc Ray’s approved Steward association is barber shop operator. Deed ownership remains deferred. [Reservoir canon](RESERVOIR_CANON.md#e-households-and-property-ownership--locked-principle)

**Implemented household and target mappings on the audit baseline.** The named household destinations in the physical map establish these current assignments. Treat them as placement data within the approved shared-home principles.

| Map assignment | Property ID |
| --- | --- |
| Mr. Lewis’s home / Splash Gang bando | Lewis at `res-home-04` and Splash Gang at `res-home-03` on Lil Bit Lane. The 327 street-work house is a separate location. |
| Other Blocc Boys bandos | `res-home-15` (Mookie, Big Riq, Dooda, J-Money, with a legacy placement for Ty Ty pending residence review) and `res-home-05` (Bam, Trell, Boogie, Nook) |
| Family and private households | Shay’s duplex 721 (`res-home-13`), Keisha’s duplex 723 (`res-home-14`) and Miss Pat’s home (`res-home-16`). |
| Existing residential story/gameplay targets | Reservoir targets `home.reservoir.1` → `res-home-02`, `home.reservoir.2` → `res-home-12`, `home.reservoir.3` → `res-home-08`. Southside has the three `home.south.1..3` rowhouse targets in authored robbery records. |

[City map](../src/strip/cityMap.ts) · [Current home-card fix #106](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/106) · [Goal 013 robbery career](goals/GOAL_013_ROBBERY_CAREER.md)

**Delegated property decisions, separate production work.** The property map PR records that Vesper approved the seven defaults on December 3 for the owner. Those designations include the Kirkwood and Dirty Money houses for sale, one Southside Towers rental, private named homes, bando entry gated by standing with the crew, a private fourth rowhouse unit, and Southside single houses and other unassigned Reservoir homes as scenery for now. This is approval evidence from the handoff. The property registry, apartment and rowhouse unit IDs, and purchase/rental mechanics sit in the separate property PRs. Prices, rent and starting accommodation are open in that lane. The older “PROPOSAL” label in main predates the delegated response.

**Owner-confirmed, 2026-12-04: the protagonist lives with family in the Reservoir** until they can afford to move out. They neither own nor rent that home, and no relative or address is named. Buying or renting a home moves their residence and resting place. Rent can go unpaid only for a short grace period after a warning before the tenancy ends, and purchased homes can be lost (mechanics deferred). The provisional prices ($145,000 Kirkwood house, $120,000 Dirty Money Dr house, $850 a month for the Towers apartment) are **balancing values, not canon**. [Housing decisions](questions/HOUSING_FOR_VESPER.md) · [Property brief](PROPERTY_RESIDENCE_BRIEF.md) [Decision options](questions/HOMES_FOR_VESPER.md) · [Vesper approval and map #109](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/109) · [Gameplay implementation #108](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/108)

**Delegated Eastside decisions (Vesper for the owner, 2026-12-04).** Rio Gabriel sits directly east of the Reservoir, each Reservoir street continuing into an Eastside street; this placement is **provisional** until it is reviewed against the full five-zone city layout. The Blocc Boys / Angels territorial boundary at Rio Gabriel Blvd lives in gameplay data, with no artificial visual border markings. Of the six Eastside houses, the three on Santa Rosa St (`rio-home-01`..`03`) are robbery-eligible and the three on Lorena Rd (`rio-home-04`..`06`) are private residences. Eastside residents and households are **open** until a dedicated Eastside character and household production pass. The three houses built without reference art stay **provisionally** until approved reference art exists. [Questions and answers](questions/EASTSIDE_FOR_VESPER.md) · [Eastside integration](neighborhoods/EASTSIDE_INTEGRATION.md)

**Implemented business context.** Lil Jay’s provides retail, eligible work, and Lewis’s grocery delivery. Quanny’s business and introduction have presence and story gates. Pawn/resale, warehouse work and the laundry lease have existing gameplay links. Southside records include local retail and repair, with church, community center and gym anchors awaiting services. Downtown’s courier route and Designer Drop are existing registry records. An operator’s occupation can inform a schedule while actual employment, business control and transactions come from gameplay records. [Reservoir gameplay wiring](RESERVOIR_GAMEPLAY_WIRING.md) · [Southside location wiring #105](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/105) · [Businesses](../src/content/strategy.ts) · [Location records](../src/board/locations.ts)

## Established events and planned story

| Beat | Status and continuity |
| --- | --- |
| **Pre-opening Rio Gabriel pawn shop robbery** | **Owner-confirmed.** Blocc Boys robbed a Rio Gabriel pawn shop. The Angels demanded compensation for operating in their territory and the Blocc Boys refused. Any further connection to The Chains remains undecided. |
| **The Chains** | **Owner-confirmed and authored opening.** Dizzy, Baby Canon and Joker take Mega’s chain while he’s out with his girlfriend. Mega says the young Angels acted on their own, seeking status. He asks his cousin for help. Promise, decline and delay concern intent. Restructured by the owner on 2026-12-22: the three ask $1,250, or $900 if they accept the player’s one offer, and the player starts with $900. Joker, the oldest, speaks for them at the Rio Gabriel courtyard apartments, and only from Day 2. Mega waits at the Southside court and has nothing more to say until his chain is in the player’s hands. Refusing is final: Mega never gets the chain back in Season 1. Pablo steps in only if the player brings it to him. Full campaign starts Day 1 and resolves by Day 7. The walkable Lab can start past this arc for playtesting. [Incident](../src/content/openingIncident.ts) · [Resolution](../src/systems/Incidents.ts) · [Season 1](design/SEASON_1.md) · [Live host](BHWE_0_1_INTEGRATION.md) |
| **Opening work and supply** | **Owner-confirmed branch design.** The work application or gig introduces legitimate work. Flacco texts after the player answers Mega and links the next day, whatever the answer. Since 2026-12-24 (owner) he no longer gives the player Pink Magic: he takes them to his uncle, **Uncle Jaybo** (also Jay, or Unc), who is moving from the Southside to Downtown and pays them both to load his truck, less a set cost each for every thing broken. After a refusal Flacco says it was meant to help Mega. Mega teaches the lesson at The Lot either way. After a refusal he sells for cash only, until trust is rebuilt. These are player-dependent opportunities. [Goal 011](goals/GOAL_011_CHAINS_STREET_LIFE.md) · [Authored encounters](../src/content/streetLifeEncounters.ts) |
| **Trio aftermath** | **Owner-confirmed and authored.** One collective later reaction in Rio based on actual chain history, with personal beef after successful player recovery. The reaction governs the trio’s personal conflict. Individual relationships can continue to develop. [Goal 011](goals/GOAL_011_CHAINS_STREET_LIFE.md) · [Authored encounters](../src/content/streetLifeEncounters.ts) |
| **Week 2 · The Station Incident** | **Owner-confirmed, implementation pending.** Quanny and Baby Canon have an unavoidable off-screen altercation at Nawf Ave Station. The player cannot prevent, witness or participate. Neither participant is killed or arrested during the incident. It starts sustained Blocc Boys–Angels warfare and does not automatically draw in Blips or Mudgang. The player learns through rumors and relevant updates. Exact timing within Week 2 is flexible. |
| **Week 3 · A Way Out** | **Owner-confirmed, implementation pending.** Mega invites the protagonist to a studio. His music career is gaining traction. He talks about tensions in Southside, his desire to escape street life and bringing his cousin with him if music works out. Use the approved fixed dialogue with no selectable player responses. |
| **Week 4 · Strength in Numbers** | **Owner-confirmed, implementation pending.** Flacco encourages a stronger street presence. The player grows their Set, recruits additional members and learns delegation. The season ends with the player understanding how to operate through their Set and participate meaningfully in the city. A third member is a potential milestone. The completion predicate is deferred. |

See the [Season 1 narrative contract](design/SEASON_1.md). Season 2 concerns making a name through faction affiliation or an independent Set. Further Season 2 narrative and implementation wait until Season 1 is fully playable, integrated and tested.

## News and information

**Owner-confirmed.** One authoritative world event can produce information for several channels. Its gameplay consequences resolve once. Codex and Gemini coordinate event contracts, relevance, propagation and persistence. Claude owns presentation.

| Channel | Player-facing scope |
| --- | --- |
| Street rumors | Information spreads through social relationships, neighborhood conversations and informed contacts. |
| Activity feed | Concise, relevant developments. For example, “Quanny and Baby Canon had an altercation at Nawf Ave Station. Tensions between the Blocc Boys and Gabriel’s Angels escalate.” |
| Stixx City News | Specialized broadcasts for significant public incidents, including deaths and arrests. Reports reflect public information. Hidden authoritative simulation state stays private. |

## Gameplay-related lore

- **Owner-confirmed territory design.** Players can remain independent. Legitimate work and civilian ties can earn money, friendship and information. Sustained local illicit commerce and influence can challenge territory control. Civilian standing, market share, organizational power, retaliation and police attention measure different effects. Alliance, truce and rivalry can change. On-sight violence belongs to sufficient escalation. [Reservoir territory design](RESERVOIR_CANON.md#g-territorial-economy-crime-response--locked-system-design)
- **Implemented Quanny arc.** Introduction and later dealings depend on affiliation claims, presence, willingness and prior choices. Lil Jay’s is the established business meeting place. Consigning goods to Quanny creates a potential debt he owes the player, with collection, dispute and repair paths. A conditional hostile branch, repayment or reconciliation belongs to that campaign’s history. [Quanny encounters](../src/content/quannyEncounters.ts) · [Goal 009](goals/GOAL_009_QUANNY.md)
- **Implemented street access.** Sponsored faction entry, personal Set membership, introductions, a supplier’s willingness, and permission to trade are distinct. Rio’s authored street contact can negotiate terms. Pablo’s direct access has stronger gates than the indirect Chains settlement. Mookie’s possible wholesale role remains deferred. [Goal 011](goals/GOAL_011_CHAINS_STREET_LIFE.md) · [Interaction contract](CHARACTER_INTERACTION_CONTRACT.md)
- **Implemented world and progression.** BHWE uses one authoritative clock and save, with simulation providing physical presence. Player-facing information depends on observation or disclosure. The eight-skill progression is part of the owner’s accepted gameplay scope. The two configured victory routes are Legitimate Exit and Underlord, with no fixed campaign timer. The engine’s thresholds are gameplay settings. The full late-game journeys remain deferred. [BHWE integration](BHWE_0_1_INTEGRATION.md) · [Information rules](../src/presentation/PlayerInformation.ts) · [Goal 011](goals/GOAL_011_CHAINS_STREET_LIFE.md) · [End conditions](../src/systems/EndConditions.ts)
- **Provisional data.** Seeded traits, skill values, cash, trust, prestige, NPC schedules, temporary models, photos used as reference, anonymous fixtures and tunable prices convey production behavior within their own scope. New histories, family members, ranks, deeds and affiliations require sourced creative decisions. [Simulation contract](GAMEPLAY_WORLD_SIMULATION_INTEGRATION.md) · [Resident records](../src/content/reservoirResidents.ts)

## Continuity index

| Older or conflicting evidence | Current use |
| --- | --- |
| Earlier ten- and eleven-Hero rosters | Historical. The December 3 review confirms Ty Ty and promotes Mookie, bringing the roster to twelve. [Interaction contract](CHARACTER_INTERACTION_CONTRACT.md) · [Gemini handoff](HANDOFF.md#season-1-handoff--2026-12-03) |
| `contact-blocks` in early wiring, or a second Reservoir wholesale route via that contact | Retired identity. The prior generic wholesale route stays retired. Ty Ty’s old faction-sponsor and representative assumptions are superseded by his unaffiliated status. [Interaction contract](CHARACTER_INTERACTION_CONTRACT.md) |
| “Block Boys” in old briefs, “Flacko” in dictation, and old luxury Reservoir art | Use **Blocc Boys** (`blocks`), **Flacco** (`flacco`), and the locked Westside identity. [Goal 011](goals/GOAL_011_CHAINS_STREET_LIFE.md) · [Reservoir canon](RESERVOIR_CANON.md) |
| First drafts placed household assignments in the future and treated homes as district-wide entries | Current mapped households use property IDs. Pending property system mechanics and delegated designations are documented with #108 and #109 above. [Main map](../src/strip/cityMap.ts) |
| Old eight-day Chains deadline or a ten-unit free Mega gift | Current full opening resolves by Day 7. Flacco’s work (his uncle’s move, not a gift of Pink Magic) comes the day after the player answers Mega, on every branch. [Balance](../src/content/balance.ts) · [Goal 011](goals/GOAL_011_CHAINS_STREET_LIFE.md) |
| Old alliance edges or conflation of hostility and warfare | Use the approved starting relationships above. The Nawf war is active from the start. The Blocc Boys and Angels enter sustained warfare after the Station Incident. [Simulation contract](GAMEPLAY_WORLD_SIMULATION_INTEGRATION.md) · [Older wiring note](RESERVOIR_GAMEPLAY_WIRING.md) |
| “Muddy World” in the Goal 013 brief | The faction registry uses **The Muds / Mudgang** (`muds`). Confirm any additional in-world alias before using it in new dialogue or signage. [Goal 013](goals/GOAL_013_ROBBERY_CAREER.md) · [Faction records](../src/content/factions.ts) |
| “Substation,” fixed Day 9 staging, or a playable confrontation | Week 2 now has an unavoidable off-screen event at Nawf Ave Station. Exact day is flexible. [Season 1](design/SEASON_1.md) |
| Selectable starting-neighborhood design | Fresh initial campaigns begin in the Reservoir. Preserve saved progress and future relocation. |
| Unc Ray as operator versus owner | Use his confirmed Steward role as barber shop operator. The deed remains unresolved. [Decision register](questions/CANON_REVIEW.md) |
