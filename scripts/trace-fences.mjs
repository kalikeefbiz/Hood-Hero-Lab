// Writes src/strip/generated/drawnFences.json: collision for every fence the city's models draw that cityMap doesn't
// already make solid, so a fence you can see is never one you can walk through.
//   node scripts/trace-fences.mjs && node scripts/measure-fences.mjs
// Run both again after a model with fences is rebuilt or placed, or a fence or wall is added to cityMap.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Matrix4 } from "three";
import { fenceEdges } from "./fence-edges.mjs";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "src/strip/generated/drawnFences.json");
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fences-")), "map.mjs");
await build({
  stdin: { contents: `export { STREETS } from "./src/strip/layout"; export { FENCES, WALLS } from "./src/strip/cityMap";`, resolveDir: root, loader: "ts" },
  bundle: true, platform: "node", format: "esm", outfile: tmp, logLevel: "error",
});
const { STREETS, FENCES, WALLS } = await import(pathToFileURL(tmp).href);
const authored = FENCES.filter((f) => !f.id.startsWith("drawn-"));

/** Metres: how far collision may stand from a drawn fence (the audit's tolerance), and what counts as one straight run. */
const NEAR = 0.3, SAME_LINE = 0.06, GAP = 0.15, SHORTEST = 0.5, STEP = 0.05;
/** A fence whose bottom hangs above this is overhead work, not something you walk into. */
const LOW = 1;

const toSegment = (x, z, s) => {
  const vx = s.bx - s.ax, vz = s.bz - s.az, t = Math.min(1, Math.max(0, ((x - s.ax) * vx + (z - s.az) * vz) / (vx * vx + vz * vz || 1)));
  return Math.hypot(x - s.ax - vx * t, z - s.az - vz * t);
};
const solid = (x, z) => authored.some((s) => toSegment(x, z, s) < NEAR)
  || WALLS.some((r) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1)) < NEAR);

/** Straight runs on the ground plan: { ux, uz } along, { off } sideways, and the stretches [from, to] drawn on it. */
function runs(edges) {
  const lines = [];
  for (let i = 0; i < edges.length; i += 3) {
    const triangle = edges.slice(i, i + 3);
    if (Math.min(...triangle.map(([u]) => u.y)) > LOW) continue;
    const flat = ([u, v]) => Math.hypot(v.x - u.x, v.z - u.z);
    const [a, b] = triangle.reduce((m, e) => (flat(e) > flat(m) ? e : m));
    const length = flat([a, b]);
    if (length < 0.02) continue;
    let ux = (b.x - a.x) / length, uz = (b.z - a.z) / length;
    if (ux < -1e-3 || (Math.abs(ux) <= 1e-3 && uz < 0)) { ux = -ux; uz = -uz; }
    const off = a.x * -uz + a.z * ux, s = a.x * ux + a.z * uz, e = b.x * ux + b.z * uz;
    let line = lines.find((l) => l.ux * ux + l.uz * uz > 0.9995 && Math.abs(l.off - off) < SAME_LINE);
    if (!line) lines.push((line = { ux, uz, off, parts: [] }));
    line.parts.push([Math.min(s, e), Math.max(s, e)]);
  }
  for (const l of lines) {
    l.parts.sort((p, q) => p[0] - q[0]);
    l.parts = l.parts.reduce((done, p) => {
      const last = done.at(-1);
      if (last && p[0] - last[1] < GAP) last[1] = Math.max(last[1], p[1]); else done.push([...p]);
      return done;
    }, []);
  }
  return lines;
}

const cache = new Map(), fences = [], taken = new Map();
for (const street of STREETS) for (const a of street.assets) {
  if (!cache.has(a.file)) cache.set(a.file, fenceEdges(a.file));
  const place = new Matrix4().makeRotationY(a.rotY ?? 0).setPosition(a.x, 0, a.z);
  const name = path.basename(a.file, ".glb");
  for (const l of runs(cache.get(a.file).map((e) => e.map((v) => v.clone().applyMatrix4(place))))) {
    const point = (t) => [l.ux * t - l.uz * l.off, l.uz * t + l.ux * l.off];
    for (const [from, to] of l.parts) {
      // The stretches of this run nothing stops you at.
      const count = Math.max(1, Math.round((to - from) / STEP));
      let start = null;
      for (let i = 0; i <= count + 1; i++) {
        const t = from + ((to - from) * Math.min(i, count)) / count, open = i <= count && !solid(...point(t));
        if (open) start ??= t;
        else if (start !== null) {
          const end = i > count ? to : t;
          if (end - start >= SHORTEST) {
            const [ax, az] = point(start), [bx, bz] = point(end), n = taken.get(name) ?? 0, r = (v) => Number(v.toFixed(2)) + 0;
            taken.set(name, n + 1);
            fences.push({ id: `drawn-${name}-${n}`, ax: r(ax), az: r(az), bx: r(bx), bz: r(bz) });
          }
          start = null;
        }
      }
    }
  }
}
fs.writeFileSync(out, `[\n${fences.map((f) => "  " + JSON.stringify(f)).join(",\n")}\n]\n`);
console.log(`${fences.length} fence runs traced, ${fences.reduce((n, f) => n + Math.hypot(f.bx - f.ax, f.bz - f.az), 0).toFixed(0)} m`);
