# Shops you walk into

Lil Jay's Market is the first building with a real inside: you walk through its door off the sidewalk, with no
loading screen, up to Mr. Lewis at the counter. The room is not another scene. It stands inside the building's own
walls, in the same place on the map, and only its light is baked. Rooms that change the game state (the workshop,
custody) stay separate scenes behind a door prompt.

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
