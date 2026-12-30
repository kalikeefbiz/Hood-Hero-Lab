// Puts the scanned heads of scripts/bake-cast/crowd/people.mjs on BHLab's body, ready for bake-cast.mjs:
//   node scripts/build-crowd.mjs <path to BHLab> <id …>        (then node scripts/bake-cast.mjs <path to BHLab> <id …>)
// Needs BHLab's tools/mc-likeness set up (its README): Python with bpy, scipy and xatlas. Models go to node_modules/.cache/crowd.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CROWD } from "./bake-cast/crowd/people.mjs";
import { SCANS } from "./bake-cast/crowd/scans.mjs";

const lab = join(dirname(fileURLToPath(import.meta.url)), ".."), cache = join(lab, "node_modules/.cache/crowd");
const [bh, ...ids] = process.argv.slice(2);
if (!bh || !ids.length) throw new Error("Usage: node scripts/build-crowd.mjs <path to BHLab> <id …>");
const bhlab = resolve(bh), tools = join(bhlab, "tools/mc-likeness"), character = (id) => JSON.parse(readFileSync(join(tools, "characters", `${id}.json`), "utf8"));
mkdirSync(cache, { recursive: true });
for (const id of ids) {
  const { scan, like, set = {}, mix, skin: own } = CROWD[id], base = character(like ?? "otis"), place = scan && SCANS[scan];
  const from = like ? base : { ...base, ...place.set, HEM: 0.05, SRC: `$HOOD_HERO_LAB/art/incoming/${scan}/meshy/head.glb` }, { REMIX: was, ...rest } = from;
  // The hands take the face's new tone, measured from the scan's own.
  const plain = own ?? base.WARDROBE.skin.map((v, k) => v / (base.REMIX?.tone?.[k] ?? 1)), skin = plain.map((v, k) => Math.round(Math.min(235, v * (mix?.tone?.[k] ?? 1))));
  const recipe = { ...rest, _about: "made by Hood-Hero-Lab scripts/build-crowd.mjs", name: id, WARDROBE: { ...rest.WARDROBE, skin }, ...(mix ? { REMIX: { ...mix, face: place?.face ?? was.face } } : {}), ...set };
  const file = join(cache, `${id}.json`), t = Date.now(); writeFileSync(file, JSON.stringify(recipe, null, 1));
  const said = execFileSync("bash", [join(tools, "build-bust.sh"), file, join(cache, `${id}.glb`)], { cwd: bhlab, env: { ...process.env, HOOD_HERO_LAB: lab, WORK: join(cache, `work-${id}`) } });
  console.log(`${id}: ${String(said).trim().split("\n").filter((l) => /rror|skin/.test(l)).join(" | ").slice(0, 200)} (${((Date.now() - t) / 1000).toFixed(0)} s)`);
}
