# Codex task: BHWE Property & Residence System, foundation (approved 2026-12-03)

Approved by Vesper for the owner (all seven defaults in `docs/questions/HOMES_FOR_VESPER.md`). This
is the gameplay half. Claude has registered the physical properties (below) and will build the door
prompts and cards against the contract in section 4. **Ready for Codex.**

Do **not** build a real-estate economy, landlord simulation, property customisation or extra housing
mechanics. Do **not** add prices, a starting residence or free ownership: those wait on
`docs/questions/HOUSING_FOR_VESPER.md` (section 5).

## 1. What the map gives you (Claude, `src/strip/cityMap.ts`, read-only for Codex)
- `PROPERTIES: PropertyRecord[]`: every residential property or unit by **stable id**, with `kind`
  (`house`, `rowhouse-unit`, `apartment`), `building`, `street`, `locationId`, `anchorId` (the city
  anchor you reach it through) and, for apartments, `floor` and `unit`. Physical identity only.
- Reservoir houses `res-home-01..16`; Southside rowhouse units `south-row-01..04` (each at its own
  stoop, location `south.rowhouses`); Southside Towers apartments `south-tower-a-0201..1504` and
  `south-tower-b-0201..1304` (four units per floor, all through the lobby door `south.towers`).
- `HOUSES` (walk-up houses and rowhouse units, with `targetId` for robbery) and `HOUSEHOLDS`
  (who lives where) are unchanged contracts.

## 2. Approved initial designations (seed data, not architecture)
Put these in gameplay content keyed by property id. A role is the property's *current state*; it must
be able to change (sold, rented, taken over) without the id changing.

| Designation | Properties |
|---|---|
| For sale | `res-home-07` (dark house, Kirkwood), `res-home-10` (dark house, Dirty Money Dr) |
| For rent | one Southside Towers apartment: `south-tower-a-0201` |
| Robbery target (unchanged) | `res-home-02` `home.reservoir.1`, `res-home-08` `home.reservoir.3`, `res-home-12` `home.reservoir.2`, `south-row-02` `home.south.1`, `south-row-03` `home.south.2`, `south-row-01` `home.south.3` |
| Bando, Splash Gang | `res-home-03` |
| Bando, Blocc Boys | `res-home-05`, `res-home-15` |
| Private home | `res-home-04` (Mr. Lewis), `res-home-16` (Miss Pat), `res-home-13` (Shay's family), `res-home-14` (Keisha's family), `south-row-04` (a family; no named residents) |
| Scenery | every other property, including the other 103 tower apartments and all Southside single houses |

## 3. Requirements (Vesper)
1. **Identity separate from state.** Store ownership, tenancy, market
   availability, crew control and access permissions as separate gameplay state per property id. Claude places authored households. Gemini owns dynamic occupancy.
2. **Player residence.** Buying or renting sets the player's current residence. Keep the player's
   original neighbourhood (`actor.home` today) distinct from their current residence.
3. **Rest** resolves against the player's actual residence once assigned. Until the owner decides starting accommodation, players without a residence retain the existing home-neighborhood rest action at aggregate rest locations.
4. **Bandos.** Entry requires standing with the specific controlling group. Splash Gang and the wider
   Blocc Boys stay distinguishable. The player's own Set never owns or controls a faction bando.
   Codex decides eligibility; Claude only shows it.
5. **Private homes and scenery** return no entry, purchase or robbery actions. Households and
   presence stay as they are.
6. **Robbery:** keep the six targets and their requirements exactly; do not expand robbery.
7. **Persistence:** property state saves and reloads with the campaign. Lab saves may be wiped (00B);
   the owner must still be able to get past the opening.

## 4. Contract Claude will present (please match it, or say what changes in the PR)
`queryLocation(state, { locationId, propertyId, ... })` for a property adds:
```ts
property: {
  id: string;                       // PROPERTIES id
  playerResidence: boolean;         // this is where the player lives now
  market: { mode: "sale" | "rent"; price: number | null } | null;
  access: { enter: boolean; reason: string | null };   // reason shown when entry is refused
} | null
```
and these commands among `actions` (normal validate/execute flow, costs and results as usual):
`buyProperty`, `rentProperty`, `setResidence`, `enterProperty`, and `rest` (at the player's residence, with the existing fallback before assignment).
At a building lobby (`south.towers` with no `propertyId`), return `units`: registered apartment views worth
showing (on the market, or the player's own), never all 104; Claude shows them as a list.

Claude's side once this lands: door prompt per property (`Go in · Home`, `For sale · <house>`,
`For rent · Apartment 2A`, `Go in` at a bando you may enter, otherwise `look`), the card's purchase /
rental / entry presentation, and the lobby unit list.

## 5. Owner decisions (resolved 2026-12-04, `docs/questions/HOUSING_FOR_VESPER.md`)
**Owner decisions, 2026-12-04** (housing questions resolved; prices are provisional balancing values, not canon):
- Prices: Kirkwood house by Lil Jay's (`res-home-07`) **$145,000**; Dirty Money Dr house (`res-home-10`) **$120,000**; Southside Towers apartment 2A (`south-tower-a-0201`) **$850 per in-game month**. All in `src/content/properties.ts` (`PROPERTY_PRICES`, `HOUSING_TERMS`).
- Starting accommodation: the protagonist **lives with family in the Reservoir** until they can afford to move out. They neither own nor rent that home; no relative or address is named. The existing neighbourhood rest stays until they buy or rent; buying or renting moves home and rest.
- Rent: one in-game month = 30 game days (provisional). Rent is taken from the tenant's cash each morning it is due; unpaid rent gives a warning, and after a 7-day grace period (provisional) the tenancy and its access end.
- Purchased homes can be lost later: `removeHolding` ends ownership, residence and access and relists the property. Foreclosure, seizure and sale mechanics are a later pass.
- Obsolete Lab saves are disposable; persistence within the current build must work.

## 6. Validation (Vesper's list; tests in `src/tests/`, and a city e2e where it fits)
- Individual homes no longer show residents of unrelated properties (fixed on main, #106).
- Private homes and scenery cannot be entered.
- Only approved properties offer purchase or rental.
- Unauthorised bando access is rejected.
- Buying or renting establishes the player's residence.
- Rest is available at the player's own home.
- Property state survives save and reload.
- The six robbery targets still work (Claude's `src/tests/properties.test.ts` pins them).

Open the PR against Lab `main`, **ready for Claude review/merge**. Claude wires the presentation in a
follow-up PR and refreshes the preview for the owner's playtest.
