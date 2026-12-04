# BHWE property integration

Claude owns physical registration in `PROPERTIES`, geometry, entrance anchors, and authored household placements in `HOUSEHOLDS`. Codex owns gameplay state, access, transactions, residence assignment, and persistence. Gemini owns dynamic household occupancy and autonomous resident behavior.

## Permanent identifiers

Pass the registered physical ID as `propertyId` for houses, rowhouse units and apartments. Acquiring a property or changing its market status keeps the same ID. Location IDs still identify the shared gameplay locations.

| Location | Physical property ID | Initial gameplay |
| --- | --- | --- |
| `reservoir.homes` | `res-home-07`, `res-home-10` | Sale listings pending approved amounts. |
| `reservoir.homes` | `res-home-04`, `res-home-13`, `res-home-14`, `res-home-16` | Authored private households. |
| `reservoir.homes` | `res-home-03`, `res-home-05`, `res-home-15` | Splash Gang controls 03. The Blocc Boys control 05 and 15. |
| `reservoir.homes` | `res-home-02`, `res-home-12`, `res-home-08` | Robbery targets `home.reservoir.1`, `.2`, and `.3`, respectively. |
| `south.rowhouses` | `south-row-02`, `south-row-03`, `south-row-01` | Robbery targets `home.south.1`, `.2`, and `.3`, respectively. Each case or start command requires its own stoop. |
| `south.rowhouses` | `south-row-04` | Private family unit. Authored household placement is open. |
| `south.towers` | `south-tower-a-0201` | The sole rental listing, pending the approved rent. |

#109 registers 104 distinct apartments. They share the `south.towers` lobby anchor. Every other apartment is closed to entry. The other Reservoir houses and unassigned Southside houses are scenery.

## Claude's location API

Use `queryProperty(state, propertyId)` from `src/city/LocationInteractions.ts` to read the property's physical identity, gameplay role, holder, `playerResidence`, `market` and `access`. `market.price` is the sale price or the rent per in-game month from `PROPERTY_PRICES` (`null` would mean an approved listing with no amount). For the player's own rental, `rent` gives the amount, next due day, the day it went overdue (or `null`) and the grace days. `removeHolding(state, propertyId, reason)` in `src/systems/Properties.ts` ends a holding (ownership loss or eviction): residence, access and the listing follow. Rent settles in `advanceHousing`, called from `advanceDay`. `access.enter` and `access.reason` describe the actor's rights.

At the verified entrance, call `queryLocation` with the actor, location, physical `propertyId`, observed people and time. At the Towers lobby, omit `propertyId` until a unit is selected. The lobby's `units` list includes the rental listing and the actor's held apartments. Set `propertyId` to the selected apartment's returned ID and query again.

Pass the offered command unchanged to `executeLocationAction` with a fresh observation. Property commands use the registered ID as `targetId`. `enterProperty` returns `propertyEntry` with its property, location, and anchor IDs. A successful entry authorization can have `changed: false`. Robbery commands keep their existing target IDs for casing and job IDs for starting.

A purchase or rental records payment and assigns residence in the same commit. The player can use `setResidence` at another held home. Rest uses the existing action and timing at the assigned residence. While starting accommodation awaits approval, players without a residence retain home-neighborhood rest at the same aggregate gameplay locations.

Blocc Boys bando entry uses existing faction affiliation or organizational standing. Splash Gang entry uses its own group membership or the existing sponsorship trust threshold with an active member of its authored household.

## Gemini's read contract

`queryGangWorld(state).housing` provides the authored `households` with stable household and physical IDs, and the player's `originalNeighborhood` and current `residence`. A residence includes its property, anchor, and location IDs. Gemini resolves dynamic occupancy and behavior. The unnamed private rowhouse has no authored household record.

## Save and canon decisions

Lab save version 15 stores acquisitions and the player's current residence by physical property ID. Older Lab saves reset under the existing Lab policy. A fresh campaign can begin past The Chains.

Sale prices, rent, starting accommodation and rental terms await the owner in [Housing for Vesper](questions/HOUSING_FOR_VESPER.md). The test fixtures exercise payments with amounts isolated from production content.
