// Copy Astra's runtime, the body types and the wardrobe from a BHLab checkout into src/astra/.
//
//   node scripts/sync-astra.mjs <path to BHLab>
//
// BHLab is the source of truth; nothing in the copied files is edited here. Only import paths change
// (BHLab's folders are flattened), and the wardrobe's loader gets the decoder for our packed models.
// Clothes: the pieces in PIECES are packed with compress-astra.mjs; add a character's pieces there
// when they come into the city, so the build doesn't carry outfits nobody wears.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
  ...Object.fromEntries(["wear", "items", "fit", "makers", "chain", "drape", "metal"].map((n) => [`wardrobe/${n}.js`, `wardrobe/${n}.js`])),
};
/** Clothes and jewelry art worn in the city. */
const PIECES = [
  "mega-cargos.glb", "mega-jacket.glb",
  "joker-skin.glb", "joker-cargos.glb", "joker-shoes.glb", "joker-tank.glb", "joker-bandana.glb",
  "dizzy-jeans.glb", "dizzy-shoes.glb", "dizzy-tee.glb", "dizzy-jacket.glb",
  "canon-arms.glb", "canon-cargos.glb", "canon-shoes.glb", "canon-hoodie.glb",
];
const PLAIN = ["pendants/mega.json", "pendants/crest.json", "pendants/medal.json", "prints/mega-cap.jpg"];

for (const dir of ["bodies", "wardrobe/pendants", "wardrobe/prints"]) mkdirSync(join(to, dir), { recursive: true });
for (const [source, target] of Object.entries(CODE)) {
  let text = readFileSync(join(from, source), "utf8");
  const up = target.includes("/") ? "../" : "./";
  text = text
    .replace(/(['"])(?:\.\.\/)+character\/3\//g, `$1${up}`)
    .replace("'../tools/female/shape.mjs'", "'./female.js'");
  if (target === "wardrobe/wear.js") {
    const plain = "new GLTFLoader()";
    if (!text.includes(plain)) throw new Error("wear.js loads its pieces differently now: update this script");
    text = text.replace(plain, "new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)")
      .replace(/(import \{ GLTFLoader \}.*\n)/, "$1import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'\n");
  }
  writeFileSync(join(to, target), text);
}
for (const file of PIECES) execFileSync(process.execPath, [join(here, "compress-astra.mjs"), join(from, "wardrobe", file), join(to, "wardrobe", file)], { stdio: "inherit" });
for (const file of PLAIN) copyFileSync(join(from, "wardrobe", file), join(to, "wardrobe", file));
