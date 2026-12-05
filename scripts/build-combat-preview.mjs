#!/usr/bin/env node
// Builds combat.html on its own, as a small self-contained folder with relative paths: just the
// page, its script, the MC model and the KTX2 transcoder (about 7 MB, not the whole city). Use it
// to host the combat animation preview somewhere other than the Lab site.
//   node scripts/build-combat-preview.mjs [outDir] [--model <url>]   (default dist-combat/)
// --model loads the MC from that url instead of shipping the .glb beside the page (for hosts that
// serve 3D models separately).
import { build } from "vite";
import { cpSync, mkdirSync, renameSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const mi = args.indexOf("--model");
const model = mi >= 0 ? args.splice(mi, 2)[1] : null;
const out = resolve(args[0] ?? join(repo, "dist-combat"));
await build({
  root: repo, configFile: false, base: "./", publicDir: false, logLevel: "warn",
  define: model ? { "import.meta.env.VITE_MC_MODEL": JSON.stringify(model) } : {},
  build: { outDir: out, emptyOutDir: true, rollupOptions: { input: { combat: join(repo, "combat.html") } } },
});
renameSync(join(out, "combat.html"), join(out, "index.html"));
if (!model) {
  const mc = "assets/models/characters/protagonist-mc";
  mkdirSync(join(out, mc), { recursive: true });
  cpSync(join(repo, "public", mc, "protagonist-mc.glb"), join(out, mc, "protagonist-mc.glb"));
}
cpSync(join(repo, "public/basis"), join(out, "basis"), { recursive: true });
console.log(`wrote ${out}`);
