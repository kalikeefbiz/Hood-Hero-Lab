// Copy Astra's runtime and the body types from a BHLab checkout into src/astra/.
//
//   node scripts/sync-astra.mjs <path to BHLab>
//
// BHLab is the source of truth; nothing in the copied files is edited here. Only import paths change
// (BHLab's folders are flattened). Clothes and jewelry stay in BHLab: scripts/bake-cast.mjs dresses people there.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const from = process.argv[2];
if (!from) throw new Error("Usage: node scripts/sync-astra.mjs <path to BHLab>");
const here = dirname(fileURLToPath(import.meta.url)), to = join(here, "../src/astra");

/** BHLab file -> file in src/astra. */
const CODE = {
  ...Object.fromEntries(["rig", "motion", "gait", "world", "grip", "contact", "profile"].map((n) => [`character/3/${n}.js`, `${n}.js`])),
  ...Object.fromEntries(["rig", "support", "heavy-support"].map((n) => [`character/3/${n}.json`, `${n}.json`])),
  "hero/deform.js": "deform.js",
  "hero/pose.js": "pose.js",
  ...Object.fromEntries(["types", "shape", "h01", "fit"].map((n) => [`bodies/${n}.js`, `bodies/${n}.js`])),
  "tools/female/shape.mjs": "bodies/female.js",
};
mkdirSync(join(to, "bodies"), { recursive: true });
for (const [source, target] of Object.entries(CODE)) {
  let text = readFileSync(join(from, source), "utf8");
  const up = target.includes("/") ? "../" : "./";
  text = text
    .replace(/(['"])(?:\.\.\/)+character\/3\//g, `$1${up}`)
    .replace("'../tools/female/shape.mjs'", "'./female.js'");
  writeFileSync(join(to, target), text);
}
