// Step 1 of 3: the homes to look at. See measure.cjs.
import fs from "node:fs";
import { DEFAULT_CITY_PLACE_INDEX } from "../../src/sim/streetDoors";
const [out] = process.argv.slice(2);
fs.writeFileSync(`${out}/homes.json`, JSON.stringify(DEFAULT_CITY_PLACE_INDEX.places.filter((p) => p.role === "home")
  .map((p) => ({ id: p.id, x: p.x, z: p.z, f: p.facing, hood: p.hood }))));
