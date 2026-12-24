# The workshop

Owner request, 2026-12-24: something to do in the world that isn't "click a button, spend AP". The player rents a cheap workshop, buys raw goods, processes them by hand, packs them and sells them. It happens in real time.

All products and steps are fictional and abstract. Keep it that way: no real ingredients, amounts or procedures.

## How it plays

1. **The door.** East wall of the Westside Warehouse, facing the alley. It opens after the first lesson with Cuzzo. Rent is weekly. Miss it past the grace days and the room, equipment and stock are gone.
2. **Order** a crate at the supply board. It lands on the pallet by the roll-up door a little later.
3. **Carry** it to its station and work it by hand: stir (hold and release), print (timed taps) or bake (take it out in time).
4. **Carry** the tray to the packing bench and seal each unit. Late seals ruin units.
5. **Take** packs off the shelf. They become an ordinary street lot and sell through trapping. Carrying more than one kind, the player picks which to sell.

| Goods | Stations | Needs |
|---|---|---|
| Pink Magic | Mixing table | Nothing more than the rent |
| Knockoff tees | Print press | The press |
| Space Glue | Lab bench, then industrial oven | Production rank 2, both stations, a plug with trust 30 |

None of it costs AP. The limits are time, cash, pocket room and the street's daily demand.

**Production** (new skill) gives bigger crates, faster work, a wider target, better quality and access to better equipment. Quality moves the street price.

## Where it lives

- Rules: `src/systems/Workshop.ts`. One batch moves from place to place, and each command returns a new state or a refusal. Saved in the optional `GameState.workshop`; older Lab saves still load.
- Numbers: `src/content/workshop.ts` and `MERCHANDISE` in `src/content/street.ts`. All provisional.
- The room: `src/strip/workshop/`. It is its own scene, drawn instead of the city, and reports only how well a step was done (0 to 1).
- Waits (delivery, baking) use the campaign clock. There is no second clock.
- Quanny is only fronted Pink Magic, as before.

## Trying it

`strip.html?sandbox&workshop` starts at the door with everything installed and some cash. Nothing is saved.

Tests: `src/tests/workshop.test.ts`, `tests/strip-workshop.spec.ts`.

## Adding a product

Add it to `MERCHANDISE`, `ITEM_DEFINITIONS` and `RECIPES`, give it colours in `src/strip/workshop/goods.ts`, and reuse the stations or add one to `PROCESS_STATIONS` with a spot and furniture in `room.ts`.
