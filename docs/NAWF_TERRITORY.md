# The Nawf · Opening territory

**Design proposal for Keith and Gemini** · Stixx City, Season 1 · Based on Lab `4acb780`

**In the game since 2026-12-30:** the blocks are data in [`src/sim/nawfTurf.ts`](../src/sim/nawfTurf.ts). Change a letter there to move a block, and the same row in the CSV; a test compares the two.

[Open the marked map](handoff/nawf/map.png) · [Download the five-page brief](handoff/nawf/territory.pdf) · [Use the block register](handoff/nawf/blocks.csv)

The Blips hold **18 blocks**, from the west Projects up across Nawf Avenue. Mudgang holds **18**, from the Freeman stoops and The Court through the deli and market. The other **12 are contested**. Follow the El from the station, turn west across Mason, then take the green down to the wall. Those are the places where the two sides keep crossing paths.

![The Nawf, north up. Purple B blocks belong to the Blips. Brown M blocks belong to Mudgang. Hatched gold X blocks link the station, Union, Mason and the memorial. Each block carries its row and column.](handoff/nawf/map.png)

## How to read the calls

These are proposed opening street boundaries. The [canon bible](CANON_BIBLE.md) establishes a deadly Blips–Mudgang war already in progress and no single district controller. The design uses the [authored locations](../src/board/locations.ts#L611), [daily routines](../src/sim/storyCast.ts#L101) and [street positions](../src/strip/living.ts#L183) to decide the strongest corners, then follows the actual approaches to assign the quieter blocks. A color describes who can regularly post on that pavement. Residents, shops, programs and park users keep their own affiliations.

- **The Projects span both sides.** Both sets grew up here. Zaire, Keel and Dice give the Blips the strongest claim at 2-0. The tower at 2-5 sits between rival approaches. The three towers above the southern shops give Mudgang a connected route inland. The [door file](../src/strip/generated/northDoors.json) marks the tower matches as likely. These tower assignments are design choices.
- **The Court, 5-1, is a deliberate call.** The older location record gives the bench to the Blips. Imani spends the day at the gate, Rell and Flick are there and Banks and Sway are one crossing away on Freeman. Use Mudgang for present-day street control. The purple bench can stay as a visual detail. This proposal leaves the old location record intact.
- **The wall and bodega share 4-2.** The yellow awning belongs on the Blips’ side. The memorial belongs to Mudgang. Zaire shops here, Imani watches the wall, and Keel and Dice walk past it. A contested block explains why [Imani asks an outsider](../src/systems/MemorialWall.ts) and why [the player can be seen](../src/strip/story/wall.ts). Restoring the paint has no automatic turf effect.
- **The station is a crossing, 1-3.** Both crews can reach the stair. The [Week 2 incident](design/SEASON_1.md) between Quanny and Baby Canon remains off screen. It starts a separate Blocc Boys–Angels war. Neither local crew automatically joins it. Friendly neutrality between the Blocc Boys and Blips, or the Angels and Mudgang, gives neither outside crew a block here.

## Block register

The short key **2-0** means `nawf-2-0`, row 2 and column 0. Rows run north to south and columns west to east. Labels are map shorthand. On a contested row, the final **B** or **M** tells Gemini which faction to put first in `controller`. The other goes in `contestedWith`. Both have a claim. The first name gives no score or ownership percentage.

### 0 · North End

| Block | Landmark | Street control | Reason |
| --- | --- | --- | --- |
| 0-0 | West freight | Blips | The depot’s south doors open straight onto Wood and Vern’s end of Nawf Avenue. |
| 0-1 | West walk-ups | Blips | The Blips can reach these stoops from Wood and Vern’s block without crossing the El. |
| 0-2 | Tower approach | Blips | From the station’s west side, these walk-ups give the Blips a route to the north tower. |
| 0-3 | North tower | Blips | Both sets grew up in the Projects. This tower faces the Blips’ northern approach to the station. |
| 0-4 | Rail freight | Blips | From the Blips’ north tower, the depot opens an eastward route behind the station. |
| 0-5 | East walk-ups | Blips | The passage gives the Blips a way east from the north tower without using the disputed station. |
| 0-6 | Shop flats | Blips | The hardware shops draw these flats toward Nawf Avenue, behind the Blips’ side of the El. |
| 0-7 | East freight | Blips | The north depot opens onto the Blips’ end of Nawf Avenue, far from the Mudgang market. |

### 1 · Nawf Avenue

| Block | Landmark | Street control | Reason |
| --- | --- | --- | --- |
| 1-0 | Wood & Vern | Blips | Wood and Vern stand here. Keel and Dice are just across the street at the west Projects. |
| 1-1 | Freight yard | Blips | The yard sits between Wood and Vern’s post and the playground beside Zaire’s tower. |
| 1-2 | Stair approach | Blips | The route from Wood and Vern’s post to the station steps passes these flats. |
| 1-3 | Nawf Ave Stn | Contested · B | Blips approach from the west. The stair and platform also draw traffic up from Mudgang’s side. |
| 1-4 | Ball court | Blips | The depot and upper flats give the Blips two approaches to this court without crossing the El. |
| 1-5 | Tower flats | Blips | These stoops face the disputed Union tower from the Blips’ side of the rail line. |
| 1-6 | Union Hardware | Blips | The shops serve the Blips’ upper flats. The route from the Mudgang towers stops across the El. |
| 1-7 | East passage | Blips | These homes link the upper freight yard to the disputed depot at the east bend. |

### 2 · Union Street

| Block | Landmark | Street control | Reason |
| --- | --- | --- | --- |
| 2-0 | West Projects | Blips | Zaire posts at this tower. Keel and Dice stand outside, making this the clearest Blips block. |
| 2-1 | Playground | Blips | The playground sits beside Zaire’s tower on the way to Northside Gym, north of Freeman’s posts. |
| 2-2 | Northside Gym | Blips | The gym and deli give Zaire a turn south from the Projects toward the bodega under the El. |
| 2-3 | Station flats | Contested · B | Walk-ups below the platform meet the route north from Mason’s repair shop and laundry. |
| 2-4 | Union green | Contested · M | Four entrances join the station court to the approach from the Mudgang side at Soto Auto. |
| 2-5 | Union tower | Contested · B | Both sets grew up in the Projects. This tower links the Blips’ upper flats to the path from the deli. |
| 2-6 | Bend houses | Contested · M | The row houses sit between the upper hardware shops and Mudgang’s eastern tower cluster. |
| 2-7 | East depot | Contested · M | The El turns south here. The market route meets the depot road from the north edge. |

### 3 · Mason Street

| Block | Landmark | Street control | Reason |
| --- | --- | --- | --- |
| 3-0 | West walk-up | Contested · B | The west Projects face the route from the community center, one block off Freeman’s stoops. |
| 3-1 | Martínez | Contested · M | Shoppers pass between the Blips’ playground and Banks and Sway on Freeman. |
| 3-2 | Four-way green | Contested · B | The four paths bring Zaire’s bodega approach across the route from Freeman to the memorial. |
| 3-3 | Mason St Deli | Contested · B | The repair shop and laundry sit where traffic from the station meets the Freeman ball court. |
| 3-4 | Soto Auto | Mudgang | The shop row gives the Freeman flats a direct approach to Union’s disputed green. |
| 3-5 | Playground | Contested · M | The Union tower and the Freeman tower face each other across these paths. |
| 3-6 | East tower | Mudgang | This tower joins the two above the deli and liquor shops. Both crews have roots in the Projects. |
| 3-7 | Garden | Mudgang | The garden lies on the eastern route from the market to the disputed depot under the El. |

### 4 · Freeman Boulevard

| Block | Landmark | Street control | Reason |
| --- | --- | --- | --- |
| 4-0 | Civic corner | Mudgang | The center’s approach faces Freeman and the route to The Court. The programs stay public. |
| 4-1 | Freeman stoops | Mudgang | Imani sleeps here. Banks and Sway stand on the stoops one crossing behind The Court. |
| 4-2 | Bodega + wall | Contested · B | Zaire visits the Blips’ bodega. Imani watches the defaced Mudgang memorial next door. |
| 4-3 | Ball court | Mudgang | This court connects the wall to Freeman’s walk-ups and the food shops to the south. |
| 4-4 | Freeman flats | Mudgang | The flats connect Soto Auto to the barbershop between Imani’s end and the eastern towers. |
| 4-5 | Deli tower | Mudgang | The front door opens toward River Deli, the Mudgang corner on Imani’s afternoon route. |
| 4-6 | Market tower | Mudgang | This tower faces B & G Liquors and joins the eastern homes above the market. |
| 4-7 | Market flats | Mudgang | The flats sit between the garden and the stalls, on the same side of the El as the market. |

### 5 · Kirkwood North

| Block | Landmark | Street control | Reason |
| --- | --- | --- | --- |
| 5-0 | Court green | Mudgang | The green’s east path leads to The Court. Its north path reaches the community center. |
| 5-1 | The Court | Mudgang | Imani posts at the gate with Rell and Flick. Their daily presence outweighs the older purple bench cue. |
| 5-2 | Kirkwood Grocery | Mudgang | This grocery is the first shop row east of The Court on Imani’s route toward the deli. |
| 5-3 | Fish & Chips | Mudgang | The takeout and electronics doors keep the route from The Court to the barber in one stretch. |
| 5-4 | Barbershop | Mudgang | Fresh Cuts is one block west of the Mudgang deli along Imani’s shopping route. |
| 5-5 | River Deli | Mudgang | The location record gives Mudgang this corner. Imani comes here for food. |
| 5-6 | B & G Liquors | Mudgang | The liquor store and Union Cuts connect two Mudgang corners, the deli and the market. |
| 5-7 | Street market | Mudgang | The market’s eight stalls anchor the east end. The location record assigns this corner to Mudgang. |

## Handoff to Gemini

The [CSV](handoff/nawf/blocks.csv) has one proposal for each pavement block. This is a design handoff. It changes no game data, saves, schedules, encounter logic or police behavior.

1. Match `block` to the generated geometry. Use `id` as the proposed profile key. The six existing IDs each stay with one representative block. The remaining keys follow `nawf:row-column`. For persistent ties to a former large area, resolve a person's actual home, work and visit coordinates again so the old ID cannot move them to the wrong block.
2. Use the four bounds columns as `bounds`. `x` increases east and `z` increases south. The road centerlines split the 9.4 m gaps. Follow [inBounds](../src/strip/cityGeography.ts#L50) with the low edge included and high edge excluded. A point exactly on a shared edge goes east or south. The outer frame is `[-82,310) × [-378,-118)`. The layout covers the gap in the old rectangles at `[56,154) × [-292,-250)` without relying on [nearest-block fallback](../src/sim/hoodProfiles.ts#L549).
3. Use `blips` and `muds` as faction IDs. Omit an empty `contestedWith` or use null. The suggested `vibe` describes the place. Keep [transit and public spaces](../src/sim/blockDanger.ts#L377) distinct from a `frontline` where both sets may post. Leave the active diplomacy, roughness values, crowd mix and named schedules with G6. A contested block needs both crews eligible in the local mix. Carrying over a zero rival weight from a held block would silence one side.
4. Keep the [G6 swap probe](../src/tests/g6Stage3HoodIdentity.test.ts#L84). The centerline at `(-40,-280)` falls in 2-1, the playground next to Zaire, so it retains `nawf:blips-west`. At `(10,-160)`, The Court is Mudgang. At `(78,-225)`, Mason is contested. Spot-check the station stair `(66.5,-308.98)`, the memorial `(16.9,-196.75)` and River Deli `(180.29,-153.12)`.

**Geometry check.** The [street generator](../art/streets/nawf.py) supplies the row names, pocket greens and El alignment. All 48 blocks cover 101,920 m² including roads. All 229 door approaches and eight gathering spots fall in the named block. The 164 marked crossings join 82 pairs of neighbors. Each side has a continuous route along those crossings. The 12 contested blocks also connect to one another. No painted crossing goes directly from one exclusively held side to the other. All eight named street posts in the walkable city fall on their own side.

**Lookup check.** I passed the proposed rows to a temporary `BlockDangerField` in memory, borrowing existing crowd and roughness settings for the check. All 102,917 lookups matched, including one sample per square metre, shared edges, doors, spots and both ends of every crossing. The opening diplomacy allowed each crew to visit its own 18 blocks and the 12 disputed blocks. The other crew’s territory was off limits for casual visits. This check left the runtime files untouched.
