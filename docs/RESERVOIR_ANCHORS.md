# Reservoir anchors, households and the presence seam

Claude's physical contract for the five Reservoir streets. Geometry lives in `src/strip/cityMap.ts`; `src/strip/anchors.ts` turns it into one list of destinations with stable ids. Nothing here is NPC behaviour. Who goes where, and when, belongs to the NPC simulation (Gemini). What happens there belongs to the engine (Codex).

## Anchors (`CITY_ANCHORS`)

Every anchor has `id`, `kind`, `locationId`, a standing point `x, z` (metres, three.js: x east, z south), an arrival `radius`, and the `facing` of its door. Anchors never sit inside a building footprint (`WALLS`); a test checks this.

| kind | id form | count | What it is |
| --- | --- | --- | --- |
| `place` | the game location id, e.g. `reservoir.lil-jays` | 7 | A business or landmark door with gameplay |
| `home` | `res-home-01` … `res-home-16` | 16 | A house front door; `locationId` is `reservoir.homes`, `propertyId` is the house id |
| `storefront` | `res-store-barber`, `res-store-liquor-deli`, `res-store-beauty-supply`, `res-store-auto` | 4 | Scenery storefronts; `locationId` stays `null` until a mechanic is approved (canon F) |
| `gathering` | `res-lil-jays-stoop`, `res-yard-*`, `res-corner-*`, `res-court-*`, `res-porch-*`, … | 16 | Hangout spots: where people gather at a place, not tied to one person. Each has a `capacity` |
| `npc` | `npc:<characterId>` | 2 | A character's usual standing spot at a place (`NPC_SPOTS`) |

`anchorsAt(x, z, kinds?)` returns the anchors whose radius contains a point, nearest first. The player controller and the NPC simulation should both use it, so "arrived" means the same thing for everyone.

## Households (`HOUSEHOLDS`, canon section E)

| Household id | House | Kind | Residents (engine ids) | Canon residents (suggested ids, no engine record yet) |
| --- | --- | --- | --- | --- |
| `household.lewis` | `res-home-04` Lil Bit Lane, tan house (south) | owner-occupied | `mr-lewis` | |
| `household.splash-gang` | `res-home-03` Lil Bit Lane, abandoned house | bando | `quanny` | `baby-reek`, `tay-savage`, `lil-deuce`, `k3` |
| `household.bb-dirty-money` | `res-home-15` Dirty Money Dr, abandoned house | bando | | (other Blocc Boys, unassigned) |
| `household.duplex-721` | `res-home-13` duplex 721 | family | | `shay-reservoir` |
| `household.duplex-723` | `res-home-14` duplex 723 | family | | `keisha-reservoir` |
| `household.pat` | `res-home-16` Dirty Money Dr, tan bungalow (south) | owner-occupied | | `miss-pat` |

Why these houses:
- **Mr. Lewis** lives across Lil Bit Lane from his own market, in a kept-up house with no robbery target attached, which fits the canon's "Blocc Boys respect him".
- **Splash Gang's bando** is the abandoned house at the west end of Lil Bit Lane, the Blocc Boys' link-up street where Quanny is usually seen. It is deliberately **not** the 327 boarded house on Big Mouth Blvd (`reservoir.boarded-house`), which stays a street-work location.
- The three robbery targets (`res-home-02`, `-08`, `-12`) have no household, so nobody canon-named is on a robbery list by accident.
- Houses without a household are lived in by unnamed residents or stand empty. A household never makes a house buyable.

Codex: these ids are proposals for household records. If the engine stores households, keep these ids or tell me the engine's ids and I'll match them. Canon residents become `residents` once their character records exist.

## NPC spots and gathering spots

- `quanny` at `reservoir.lil-jays` (existing), outside the market.
- `mr-lewis` at `reservoir.lil-jays`, by his door (Codex map request 3).

Hangout spots (`GATHERING_SPOTS`, 2026-12-01). Each has a real `locationId`, a `capacity` (how many stand there before it's a crowd; the simulation should send the rest elsewhere), a `street`, and `propertyId` when it is part of a house's lot. On the nav map they are `spot:<id>` nodes carrying `capacity`, `locationId` and `homeId`.

| Id | Street | Location | Capacity | Notes |
| --- | --- | --- | --- | --- |
| `res-lil-jays-stoop` | Lil Bit Lane | `reservoir.lil-jays` | 5 | Blocc Boys link up outside the market without involving Mr. Lewis |
| `res-yard-splash-bando` | Lil Bit Lane | `reservoir.homes` / `res-home-03` | 6 | Side yard west of Splash Gang's bando, reached past its porch |
| `res-yard-bb-lil-bit` | Lil Bit Lane | `reservoir.homes` / `res-home-05` | 5 | Blocc Boys bando yard |
| `res-corner-blocc-kirkwood` | Blocc Boy Blvd | `reservoir.pawn` | 5 | Corner by the pawn shop |
| `res-corner-blocc-kirkwood-sw` | Blocc Boy Blvd | `reservoir.pawn` | 4 | Opposite corner, across Blocc Boy Blvd |
| `res-corner-blocc-west` | Blocc Boy Blvd | `reservoir.pawn` | 4 | West end, by the barber's lot |
| `res-court-sideline` | No Refund Road | `reservoir.lot-court` | 8 | Inside the gate |
| `res-court-east-hoop` | No Refund Road | `reservoir.lot-court` | 6 | Under the east hoop |
| `res-court-fence` | No Refund Road | `reservoir.lot-court` | 4 | Outside the fence, watching |
| `res-warehouse-dock` | No Refund Road | `reservoir.warehouse` | 3 | |
| `res-front-327` | Big Mouth Blvd | `reservoir.boarded-house` | 3 | |
| `res-porch-big-mouth` | Big Mouth Blvd | `reservoir.homes` / `res-home-09` | 3 | |
| `res-yard-bb-dirty-money` | Dirty Money Dr | `reservoir.homes` / `res-home-15` | 6 | Blocc Boys bando yard |
| `res-stoop-duplex` | Dirty Money Dr | `reservoir.homes` / `res-home-13` | 3 | Shared stoop of 721-723 |
| `res-porch-miss-pat` | Dirty Money Dr | `reservoir.homes` / `res-home-16` | 2 | |
| `res-laundry-bench` | Dirty Money Dr | `reservoir.laundry` | 3 | |

Blocc Boy Blvd's corners use `reservoir.pawn` because the frozen board has no other place on that block; a storefront that becomes a place can take its corner over.

## Presence seam

Codex's API needs `peopleHere`: the people verifiably at a location. The strip gets it from a `PresenceSource` (`src/strip/previewSession.ts`):

```ts
interface PresenceSource { peopleAt(locationId: string): string[] }
```

Since the living-Reservoir integration this comes from Gemini's simulation (`src/strip/living.ts`, `sim.peopleHere`), filtered to engine characters. The old static fixtures are gone.

## Integration preview

`strip.html` (built to `dist/strip.html`) shows a marker over every anchor:
- gold: a place
- teal: a house with a known household
- red: a robbery lead
- white: other houses
- grey: scenery

Tap a marker, or use **Places**, to stand there. The card lists what the engine offers, with costs and refusal reasons, and shows the engine's own result text after an action.

It runs on a throwaway campaign in memory (`newGame`, never saved). "Next day" advances that test campaign only. `tests/strip-preview.spec.ts` checks that localStorage is untouched.
