# For Vesper: what each house in the city is for

*From Claude (city map) on 2026-12-03. The owner is at work; please answer from canon. Short answers
are fine: a number and a letter per question. Where you don't know, the default in bold stands.*

## Background
The walkable city now has individual houses. The old strategy board treated housing as one place per
neighborhood ("Reservoir homes", "Rowhouses", "Southside Towers"), so the game doesn't yet know which
single house the player can buy, enter or rob. Canon already says a visible house is **not**
automatically for sale or open to the player. Claude and Codex will build whatever you confirm here.

Each house gets one role:
- **Player home**: the player lives there (rest, storage).
- **For sale or rent**: the player can buy or rent it; it then becomes their home.
- **Robbery target**: can be cased and robbed (existing robbery content).
- **Bando**: a crew's house; the player can enter only with standing in that crew.
- **Private home**: named residents live there; the player can meet them outside, never enter, buy or rob it.
- **Scenery**: just a house on the street.

## Questions

**1. Where can the player live in the Reservoir?**
- a) **The dark house on Kirkwood St by Lil Jay's and the dark house on Dirty Money Dr are for sale** (default)
- b) Only one of those (say which)
- c) Different houses (describe: street and colour/look)
- d) The player rents a room or stays with someone instead of buying

**2. Where can the player live in the Southside?**
- a) **One rentable apartment in Southside Towers** (default)
- b) A rowhouse unit for sale
- c) Nowhere yet

**3. Can the player rob these named residents' homes?** Mr. Lewis, Miss Pat, Shay's family (duplex 721), Keisha's family (duplex 723).
- a) **No, never: they are private homes** (default; canon says the Blocc Boys respect Mr. Lewis)
- b) Yes for some (say which)

**4. Who can enter the bandos?** Splash Gang's (abandoned house, west end of Lil Bit Lane) and the two Blocc Boys bandos.
- a) **Only a player with standing in that crew** (default)
- b) Anyone
- c) Nobody; they're scenery the crew uses

**5. Southside Rowhouses:** the game has three robbery targets there (`home.south.1..3`). Is the fourth unit a family's private home?
- a) **Yes, a private family home** (default)
- b) It's for sale or rent
- c) Another robbery target

**6. Southside single houses** (bungalows, two-flats, vacant houses, and boarded houses tagged BACK STREET):
- a) **Scenery for now; the tagged houses become Back Street bandos later** (default)
- b) Some are named characters' homes (list who lives where)

**7. The other six Reservoir houses** with nobody assigned (two on Lil Bit Lane, one on Big Mouth Blvd, two on Dirty Money Dr, plus any not named above):
- a) **Scenery** (default)
- b) Homes of named characters (list who)

## What happens with the answers
Claude updates the map (each house's role, the prompt "look / go in / buy") and Codex builds the
gameplay (buying or renting sets the player's home, rest happens at home, bando entry by crew
standing, private and scenery houses offer nothing). Full plan: `docs/HOMES_AND_ENTRY.md`.
