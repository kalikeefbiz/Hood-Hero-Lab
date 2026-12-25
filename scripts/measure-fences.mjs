// Writes src/strip/generated/fenceTops.json: how high each authored fence (cityMap FENCES) is drawn,
// read from the street models themselves, so the player vaults or climbs the fence you see.
//   node scripts/measure-fences.mjs
// Run it again after a street with fences is rebuilt or a fence is added to cityMap.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Matrix4 } from "three";
import { fenceEdges } from "./fence-edges.mjs";

const root = path.resolve(import.meta.dirname, "..");
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fences-")), "map.mjs");
await build({
  stdin: { contents: `export { STREETS } from "./src/strip/layout"; export { FENCES } from "./src/strip/cityMap";`, resolveDir: root, loader: "ts" },
  bundle: true, platform: "node", format: "esm", outfile: tmp, logLevel: "error",
});
const { STREETS, FENCES } = await import(pathToFileURL(tmp).href);
// Heights are read at points along each fence, away from its ends, so a taller fence meeting it at the
// corner doesn't count as this one's height.
const POINTS = [0.2, 0.35, 0.5, 0.65, 0.8];
const cache = new Map();
const tops = Object.fromEntries(FENCES.map((f) => [f.id, 0]));
for (const a of STREETS.flatMap((s) => s.assets)) {
  if (!cache.has(a.file)) cache.set(a.file, fenceEdges(a.file));
  const place = new Matrix4().makeRotationY(a.rotY ?? 0).setPosition(a.x, 0, a.z);
  const edges = cache.get(a.file).map((e) => e.map((v) => v.clone().applyMatrix4(place)));
  for (const f of FENCES) {
    const dx = f.bx - f.ax, dz = f.bz - f.az, len = Math.hypot(dx, dz);
    const along = (v) => ((v.x - f.ax) * dx + (v.z - f.az) * dz) / (len * len);
    const off = (v) => Math.abs((v.x - f.ax) * dz - (v.z - f.az) * dx) / len;
    for (const [u, v] of edges) {
      const s = along(u), e = along(v);
      if (Math.max(s, e) < POINTS[0] || Math.min(s, e) > POINTS[4] || off(u) > 0.2 || off(v) > 0.2) continue;
      for (const t of POINTS) if (t >= Math.min(s, e) && t <= Math.max(s, e)) {
        tops[f.id] = Math.max(tops[f.id], s === e ? Math.max(u.y, v.y) : u.y + ((v.y - u.y) * (t - s)) / (e - s));
      }
    }
  }
}
const drawn = Object.fromEntries(Object.entries(tops).filter(([, y]) => y > 0.3).map(([id, y]) => [id, Number(y.toFixed(2))]));
fs.writeFileSync(path.join(root, "src/strip/generated/fenceTops.json"), JSON.stringify(drawn, null, 1) + "\n");
const missing = FENCES.filter((f) => !drawn[f.id]).map((f) => f.id);
console.log(`${Object.keys(drawn).length} of ${FENCES.length} fences measured; heights: ${[...new Set(Object.values(drawn))].sort((a, b) => a - b).join(", ")}`);
if (missing.length) console.log(`No drawn fence found for: ${missing.join(", ")}`);
