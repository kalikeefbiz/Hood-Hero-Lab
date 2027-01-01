# Shops you walk into

Lil Jay's Market is the first building with a real inside: you walk through its door off the sidewalk, with no
loading screen, up to Mr. Lewis at the counter. The room is not another scene. It stands inside the building's own
walls, in the same place on the map, and only its light is baked. The workshop uses a separate scene. Central Precinct keeps its custody card in the street scene.

Look at it: `strip.html?sandbox&store` starts on the sidewalk outside at 8:30, on a throwaway campaign.

## How it plays

- In the daytime the door swings open for whoever is near it. There is no "Go in" button; the place's card opens at
  the counter instead (`Shop · …`), and buying goes through the engine as before.
- At night the door is locked from the street and the card opens at the door (`Closed till morning · …`). Someone
  already inside can always leave.
- Whoever keeps the shop stays behind the counter all day (`src/strip/storyPosts.ts`).

## Where things are

| What | Where |
| --- | --- |
| Every walk-in shop: walls, doorway, counter, keeper's path, awning | `src/strip/interiors/registry.ts` |
| Loading, the swinging door, clear windows, foot shadows | `src/strip/interiors/index.ts` |
| Cutting the door out of the building's finished model | `src/strip/interiors/split.ts` |
| The room (geometry, pictures, baked light, furniture collision) | `art/strip/interiors/store.py` |
| Stand-in pictures of the goods | `art/strip/interiors/goods.py` |

## Swapping in painted pictures

Put `shelf.png`, `cooler.png`, `backwall.png` (3:2) or `signs.png` (square, three by three) in
`art/strip/interiors/pictures/` and run `art/strip/interiors/build.sh`. Any that are missing keep their stand-in.

## Adding another shop

1. Measure the building's inside and its doorway, and model the room in the building's own frame, as `store.py` does.
   Write its furniture with `solid()`, so what you see and what you bump into can't disagree.
2. Add it to `INTERIORS`. Leave the building out of `WALLS` in `cityMap.ts`; its walls come from the registry.
3. Its door in `DOORS` gets `counter: …`. Its keeper's spot and path are made from `staff`.
4. Run `src/tests/interiors.test.ts`. It checks every shop in the registry: the way in, the walls, the keeper's path,
   and that the camera stays in the room.

The building needs its door drawn as its own triangles, set back in the doorway. A door that is only painted on the
wall has to be modelled first.

## Central Precinct

Open `strip.html?sandbox&precinct` for the station on Lil Bit Lane. Walk through either sliding doorway, day or night.
The motor pool SUV is west of the canopy. Stand beside it to equip or remove the light bar for the session.
Use `strip.html?sandbox&scenario=robbery-stop` for transport, booking and release.

Central is a civic building in the Downtown street mesh. Both door bays are open geometry. There is no shop
counter action, closing time or separate room scene. Keep the following pieces together when moving it.

- `art/streets/downtown.py` builds the three-band facade. `art/streets/central.py` builds the ground floor in world
  coordinates, including walls, furniture and locked cell fronts. The room is part of `downtown-3-1.glb`.
  Rebuild with `python3 art/streets/downtown.py` and check `python3 art/streets/doors.py`. The door index calls
  this block `downtown-3-2`. Both entrances and the order of their approaches matter to the transport route.
- `src/strip/interiors/centralDetails.ts` adds the moving glass and a single atlas for the facade, badge and
  room signs. The canopy and lintel are camera overhangs in `registry.ts`. The camera height limit, station
  posts and booking positions come from `central.ts`. Staff and detainees share the city's figure budget.
- The condition card owns the existing sentence action. A new booking shows intake, then the player in holding.
  A held save starts in holding. On release the player returns to the first pedestrian door. Other cells show
  up to three additional held characters from the campaign, using a stand-in when no Astra model exists.
  Staff posts are ambient shifts, separate from dispatch. Rooms don't confer access to case files or items.
- Rebuild the [two cruiser assets](../art/scpd/README.md) and the small station crest with `python3 art/scpd/cruiser.py`. The SUV faces
  local −X. The renderer normalizes its complete length, adds optional roof equipment and assigns the driver’s
  unit to the quarter panels. The badge master in `art/reference/scpd` is shared with BHLab's police prints.
  The official wardrobe sources are in [BHLab #67](https://github.com/kalikeefbiz/BHLab/pull/67). Rebuild the patrol shirt, tactical shirt and vest, and narcotics jacket in BHLab before running
  `node scripts/bake-cast.mjs ../BHLab police-patrol police-patrol-2 police-patrol-3 police-patrol-4 police-tactical police-tactical-2 police-narcotics police-narcotics-2 police-detective police-detective-2`.
- Run `npm test -- src/tests/scpd.test.ts src/tests/precinctRide.test.ts src/tests/northDoors.test.ts` and, after building,
  `npm run test:e2e -- tests/strip-central.spec.ts tests/strip-police-contact.spec.ts`.
