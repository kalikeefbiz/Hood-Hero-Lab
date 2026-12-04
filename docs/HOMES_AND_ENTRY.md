# Homes and entry: what each house is for

**Status 2026-12-03: approved by Vesper for the owner (all defaults). Implementation brief:
`docs/PROPERTY_RESIDENCE_BRIEF.md`, which supersedes the "Who does what" section below.**

Owner review 2026-12-02: walking up to Mr. Lewis's home offered entry and listed about 15 people
"inside". Not every house should open, and only some should be for sale. Canon already says so
(`docs/RESERVOIR_CANON.md` E: "A visible building is **not automatically player-purchasable**";
homes must "select valid actual `HOUSES` target without assuming every home is accessible").

## What was wrong, and what is already fixed (Claude, city host)
- The door prompt said **"Go in"** at every house. Houses now say **"<house> · look"**: the card
  shows who lives there and only what gameplay allows there. Places (shops, courts) still say "Go in".
- All 16 Reservoir homes share one game location (`reservoir.homes`), and the host asked the
  simulation who was at that location, so every house listed everyone at every home. The host now
  asks for the house itself (`presenceIdOf`: the property id, which Gemini's `peopleHere` supports).
- Gameplay was already right: at a specific house the API offers only casing at the three robbery
  targets, and never `rest` (it needs a household assignment first).

## Where the established roles come from
The strategy-board registry (`src/board/locations.ts`, frozen) established every place except the
player's own housing. It treats residences as one place per district: `reservoir.homes`
("people, rest"), `south.rowhouses` and `south.towers` ("people, rest"), plus street-work houses
(`reservoir.boarded-house`). The walkable city splits those into individual houses, so each needs
one of these roles:

| Role | The player can | Example |
|---|---|---|
| **player home** | enter, rest, store (once owned or rented) | none yet; candidates below |
| **for sale / rent** | buy or rent it, then it becomes a player home | candidates below |
| **robbery target** | look; case and rob it through the robbery career | `home.reservoir.1..3`, `home.south.1..3` |
| **bando** | look; enter only with standing in its crew (gameplay eligibility) | Splash Gang, Blocc Boys bandos |
| **private home** | look; meet the residents outside; never enter, buy or rob | Mr. Lewis, Miss Pat, the duplex families |
| **scenery** | look only | the rest |

## Proposed list (Reservoir, `src/strip/cityMap.ts` HOUSES)
| House | Street | Today | Proposed role | Why |
|---|---|---|---|---|
| res-home-01 dark | Lil Bit Lane | no household | scenery | |
| res-home-02 tan | Lil Bit Lane | target `home.reservoir.1` | robbery target | existing robbery content |
| res-home-03 abandoned | Lil Bit Lane | Splash Gang bando | bando (Splash Gang) | canon E |
| res-home-04 tan (south) | Lil Bit Lane | Mr. Lewis | **private home** | canon: homeowner, respected, no target |
| res-home-05 abandoned (south) | Lil Bit Lane | Blocc Boys bando | bando (Blocc Boys) | canon E |
| res-home-06 dark (south) | Lil Bit Lane | no household | scenery | |
| res-home-07 dark (Kirkwood) | Lil Bit Lane | no household | **for sale** (player home candidate) | by Lil Jay's and the player start |
| res-home-08 dark two-story | Big Mouth Blvd | target `home.reservoir.3` | robbery target | existing robbery content |
| res-home-09 dark | Big Mouth Blvd | no household | scenery | |
| res-home-10 dark | Dirty Money Dr | no household | **for sale** (player home candidate) | quieter family street |
| res-home-11 dark two-story | Dirty Money Dr | no household | scenery | |
| res-home-12 tan bungalow | Dirty Money Dr | target `home.reservoir.2` | robbery target | existing robbery content |
| res-home-13 duplex 721 | Dirty Money Dr | Shay's family | private home | canon |
| res-home-14 duplex 723 | Dirty Money Dr | Keisha's family | private home | canon |
| res-home-15 abandoned | Dirty Money Dr | Blocc Boys bando | bando (Blocc Boys) | canon E |
| res-home-16 tan bungalow (south) | Dirty Money Dr | Miss Pat | private home | canon |

`reservoir.boarded-house` (Big Mouth Blvd) stays a place: street work, as the board had it.

## Proposed list (Southside)
- **Southside Towers** (`south.towers`): the board gave it "people, rest". Proposed: one **rentable
  apartment** (the Southside player home option); the rest of the building is private.
- **Rowhouses** (`south.rowhouses`): the four units are the robbery targets `home.south.1..3` plus
  one private family unit.
- The Southside's single houses (bungalows, two-flats, vacant houses, bandos) are **scenery** until
  households are assigned. The tagged bandos are candidates for Back Street bandos.

## Who does what
- **Owner:** confirm or correct the two lists (especially which houses are for sale).
- **Codex** (`src/city/**`, `src/systems/**`, saves): one gameplay contract per house role. Either
  a location per house or a property role the location API reads; buying or renting a house sets
  the player's home, and `rest` follows the player's own home instead of the district. Bando entry
  is gated by crew standing. Scenery and private homes return no actions. Tests for each role.
- **Claude** (`src/strip/**`): a `role` on every `HOUSES` entry (and new Southside entries), wired
  to Codex's ids in one coordinated PR; prompts and cards follow the role (look / go in / buy);
  review and merge Codex's PR; refresh the preview for the owner's playtest.
- **Gemini:** no change; `peopleHere(<house id>)` already answers per house.
