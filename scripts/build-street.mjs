// Package just the playable block, independent of the Pages build and campaign.
import { exportWalk, phoneModel } from "./street-assets.mjs";
import { build } from "vite";
import { cp, mkdir, rename } from "node:fs/promises";
const qa = process.argv.includes("--test");
const out = qa ? "dist-street-test" : "dist-street";
await build({
  configFile: false,
  mode: qa ? "street-test" : "production",
  base: "./",
  publicDir: false,
  build: { outDir: out, rollupOptions: { input: "street.html" } },
});
await rename(out + "/street.html", out + "/index.html");
for (const file of [
  "basis",
  "assets/tex",
  ...[
    "blocc-boy-blvd",
    "reservoir-barber-shop",
    "reservoir-liquor-deli",
    "reservoir-pawn",
    "reservoir-beauty-supply",
    "reservoir-water-tower",
    "westside-warehouse",
  ].map((n) => "assets/reservoir/" + n + ".glb"),
  "assets/strip/house-dark.glb",
  "assets/strip/house-tan.glb",
  "assets/models/lowrider.glb",
  "assets/models/characters/protagonist-mc/protagonist-mc.glb",
  "assets/models/characters/npc/mookie.glb",
  "assets/models/characters/npc/lil-deuce.glb",
])
  await cp("public/" + file, out + "/" + file, { recursive: true });
await mkdir(out + "/people", { recursive: true });
for (const id of [
  "civ-reservoir-f-01",
  "civ-reservoir-m-01",
  "civ-southside-f-01",
  "civ-southside-m-01",
])
  await cp(
    "art/incoming/" + id + "/" + id + ".glb",
    out + "/people/" + id + ".glb",
  );
await exportWalk(out);
await phoneModel(
  out + "/assets/models/characters/protagonist-mc/protagonist-mc.glb",
);
