# BHWE property integration

Issue #107 tracks Claude and Gemini's integration. Gameplay owns the registry, access policy, acquisitions and current residence. Claude owns physical anchoring, range checks and presentation. Gemini consumes household associations when resolving destinations for its routines.

## Stable anchors

| Location | Property | Unit and role |
| --- | --- | --- |
| `reservoir.homes` | `res-home-07`, `res-home-10` | Each house's property ID is also its unit ID. Both are for sale. |
| `reservoir.homes` | `res-home-04`, `res-home-13`, `res-home-14`, `res-home-16` | Private homes for Mr. Lewis, Shay's family, Keisha's family and Miss Pat, respectively. |
| `reservoir.homes` | `res-home-03`, `res-home-05`, `res-home-15` | Splash Gang controls 03. The Blocc Boys control 05 and 15. |
| `reservoir.homes` | `res-home-02`, `res-home-12`, `res-home-08` | The corresponding houses map to `home.reservoir.1`, `.2` and `.3`. Commands use the robbery target ID for casing and the job ID for starting. |
| `reservoir.homes` | `res-home-01`, `res-home-06`, `res-home-09`, `res-home-11` | Scenery. |
| `south.towers` | `south.towers` | `south.towers.apartment-01` is the only rental. Treat the other tower space as private. |
| `south.rowhouses` | `south.rowhouses` | `home.south.1` through `.3` are the existing robbery targets. `south.rowhouses.private-01` belongs to an unnamed private family. |

The remaining Southside single houses are scenery. `reservoir.boarded-house` continues to host street work and existing robbery leads. Keep the existing physical household assignments in `cityMap.ts` and use the same house IDs for navigation and presence.

## Claude's location API

Use `queryProperty(state, propertyId)` from `src/city/LocationInteractions.ts` to display property role and units before the player reaches an anchor. Each unit includes its owner, tenant, entry restriction, current-residence flag and listing. A listing with `price: null` is an approved offer awaiting an authored amount. A `null` listing means the unit is off the market. The entry restriction in this read describes the actor's rights.

At a verified anchor, pass the current `LocationContext` to `queryLocation`, including `actorId`, `locationId`, `propertyId`, current time and observed people. Also pass `unitId` for Southside Towers and Rowhouses. Reservoir houses default to their single unit. Read `property`, `unit` and `actions` from the result. A Southside building anchor can display the roster from `queryProperty`. The shared Rowhouses anchor retains its existing robbery actions while unit anchors are being wired. Individual rowhouse anchors scope those actions to their unit.

Send an offered `command` back unchanged via `executeLocationAction` with a fresh observation. Gameplay resolves `buyProperty`, `rentProperty`, `setResidence` and `enterProperty`, using the unit ID as `targetId`. A successful entry returns `propertyEntry` with the exact property, location and unit IDs. Use that result to open any interior presentation. Entry itself consumes zero AP and can succeed with `changed: false`. At the current home anchor, `rest` targets the unit and uses the established rest cost, clock advancement and day-end confirmation. The walkable city grants rest at that anchor once it is the player's residence.

Purchasing or renting assigns that unit as the current residence in the same commit as the payment. Holdings acquired earlier remain accessible. `setResidence` selects another held home without a payment. Subscribe to the ordinary host state commit for refreshed queries. Wallet and event changes are reported alongside the state, and the exchange feed reads the actual payment.

Blocc Boys bando access uses `blocks` affiliation or the existing organizational standing threshold. Splash Gang is an internal group. Its own members qualify, as does a player trusted at the existing sponsorship threshold by an active Splash Gang member from that household. Blocc Boys standing alone gives access only to the Blocc Boys bandos. This reuses the existing group identity and trust data while giving each controlling group a distinct gate.

## Gemini's read contract

Read `queryGangWorld(state).housing` on the usual campaign sync, or call `queryHousingWorld(state)` from `src/systems/Properties.ts`. This detached snapshot contains `households` with stable household, property, unit, location and resident IDs. It includes `player.originalNeighborhood` and `player.residence`, which is either the exact current destination or `null`. When the player changes residence, the same `household.player` ID points to the new unit. Resolve these IDs through the map for coordinates. Use the snapshot as input to navigation and presence, with campaign state as the source of assignments.

## Saves and unresolved content

Lab save version 15 persists acquisition payments, ownership or tenancy and the current residence. Older Lab saves reset under the existing version policy. The live host's fresh post-opening campaign remains available. Character `home` still supplies the original neighborhood. The frozen board's district safe records remain scoped to its existing interface.

| Content decision | Runtime until approved |
| --- | --- |
| Sale prices for `res-home-07` and `res-home-10` | Listings with payment disabled. Approved amounts go in `PROPERTY_PRICES`. |
| Rental rate for `south.towers.apartment-01` | Listing with payment disabled. The supported transaction records the initial rental payment. |
| Starting accommodation | Current residence starts as `null`. |
| Rental term and further obligations | Await canon. The recorded tenancy persists in the campaign. |
