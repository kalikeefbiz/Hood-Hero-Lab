// Generate src/strip/eastsideMap.ts from the Eastside builder's manifest (Gemini, AGENTS.md 00F):
//   node art/strip/scripts/gen_eastside_map.mjs
// Reads public/assets/eastside/placement.json (Eastside-local metres) and art/eastside/streets.json
// (lamp heads). Claude owns the city map: the Eastside's place in the city is its district origin in
// src/strip/cityGeography.json (docs/CITY_GEOGRAPHY.md), east of the reserved Downtown footprint.
// Change the origin there and rerun this; nothing else holds the offset. The internal geometry is
// the manifest's, untouched. Its five streets sit on the Reservoir's street lines (Lil Bit Lane =
// Cerveza Blvd, Blocc Boy Blvd = Lorena Rd, Big Mouth Blvd = Mercado St, Dirty Money Dr = Santa
// Rosa St, No Refund Road = Guapa Rd); temporary connectors cross Downtown on three of them.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const GEO = JSON.parse(readFileSync("src/strip/cityGeography.json", "utf8"));
const [OFFSET_X, OFFSET_Z] = GEO.districts.rio.origin;
if (OFFSET_Z !== 0) throw new Error("gen_eastside_map: a z origin needs the street z values moved too");
const P = JSON.parse(readFileSync("public/assets/eastside/placement.json", "utf8"));
const S = JSON.parse(readFileSync("art/eastside/streets.json", "utf8"));
// The market, pitch, plaza and garden (art/streets/east_lots.py), already in world metres.
const LOTS = JSON.parse(readFileSync("src/strip/generated/eastLots.json", "utf8"));
const r = (v) => Math.round(v * 100) / 100;
const X = (x) => r(x + OFFSET_X);
const ang = (a) => (Math.abs(a) < 1e-6 ? "0" : Math.abs(a - Math.PI) < 1e-4 ? "PI" : String(a));
const q = (s) => JSON.stringify(s);
const fail = (m) => { console.error(m); process.exit(1); };

// Engine robbery targets the manifest may name. Any other id is dropped here and listed as a Codex
// request (the map never invents engine ids). home.rio.1..3 were registered at rio.homes by D1 (#179);
// src/tests/cityMap.test.ts checks that the map and the engine's property designations agree.
const KNOWN_TARGETS = new Set(["home.rio.1", "home.rio.2", "home.rio.3"]);

const streets = [], walls = [], fences = [], places = [], stores = [], homes = [];
for (const s of P.streets) {
  const assets = s.assets.map((a) => {
    if (!a.file.startsWith("assets/eastside/")) fail(`${a.file}: not an Eastside asset`);
    if (!existsSync(`public/${a.file}`)) fail(`${a.file}: missing`);
    return `    { file: ${q(a.file)}, x: ${X(a.x)}, z: ${r(a.z)}${a.rotY ? `, rotY: ${ang(a.rotY)}` : ""} },`;
  });
  for (const lot of LOTS) if (lot.street === s.name) for (const a of lot.assets) assets.push(`    { file: ${q(a.file)}, x: ${a.x}, z: ${a.z} },`);
  streets.push(`  { name: ${q(s.name)}, z: ${s.z}, assets: [\n${assets.join("\n")}\n  ] },`);
  for (const w of s.walls ?? []) walls.push(`  { id: ${q("east-" + w.id)}, x0: ${X(w.x0)}, x1: ${X(w.x1)}, z0: ${r(w.z0)}, z1: ${r(w.z1)} },`);
  for (const f of s.fences ?? []) fences.push(`  { id: ${q("east-" + f.id)}, ax: ${X(f.ax)}, az: ${r(f.az)}, bx: ${X(f.bx)}, bz: ${r(f.bz)} },`);
  for (const d of s.doors ?? []) {
    if (!/^rio\.[a-z-]+$/.test(d.locationId)) fail(`${d.locationId}: not a rio.* place`);
    places.push(`  { locationId: ${q(d.locationId)}, label: ${q(d.label)}, x: ${X(d.x)}, z: ${r(d.z)}, radius: ${d.radius}, facing: ${ang(d.facing)} },`);
  }
  for (const d of s.storefronts ?? [])
    stores.push(`  { id: ${q("east-store-" + d.id)}, locationId: null, label: ${q(d.label)}, x: ${X(d.x)}, z: ${r(d.z)}, radius: ${d.radius}, facing: ${ang(d.facing)} },`);
  for (const h of s.houses ?? []) {
    const target = KNOWN_TARGETS.has(h.targetId) ? h.targetId : null;
    homes.push(`  { id: ${q(h.id)}, street: ${q(h.street)}, look: ${q(h.look)}, targetId: ${q(target)}, locationId: "rio.homes", label: ${q(h.label.includes(h.street) ? h.label : `${h.street}, ${h.label.toLowerCase()}`)}, x: ${X(h.x)}, z: ${r(h.z)}, radius: ${h.radius}, facing: ${ang(h.facing)} },`);
  }
}
for (const w of LOTS.flatMap((l) => l.walls)) walls.push(`  { id: ${q("east-" + w.id)}, x0: ${w.x0}, x1: ${w.x1}, z0: ${w.z0}, z1: ${w.z1}, top: ${w.top} },`);
const lamps = LOTS.flatMap((l) => l.lamps).map((l) => `[${l.join(", ")}]`);
for (const [, st] of Object.entries(S)) {
  if (!st || typeof st !== "object" || !Array.isArray(st.lights_s)) continue;
  for (const x of st.lights_s) lamps.push(`[${X(x)}, 6.1, ${r(st.zn + 8.2)}]`);
}
// Street grid for the NPC navigation graph (navMap.ts builds the sidewalk lines from it): each
// east-west street's road (zn..zn+9.4) and extent, and each north-south avenue's road.
const grid = [];
for (const st of Object.values(S)) {
  if (!st || typeof st !== "object" || typeof st.zn !== "number") continue;
  const name = P.streets.find((p) => p.name.replace(/\s/g, "") === st.name)?.name;
  if (!name) fail(`streets.json ${st.name}: no street in placement.json`);
  grid.push(`  { street: ${q(name)}, zn: ${st.zn}, x0: ${X(st.x0)}, x1: ${X(st.x1)} },`);
}
const avenues = (P.northSouthStreets ?? []).map((a) => `  { street: ${q(a.name)}, x0: ${X(a.x0)}, x1: ${X(a.x1)} },`);

const L = [
  "// GENERATED by art/strip/scripts/gen_eastside_map.mjs from public/assets/eastside/placement.json",
  "// (Gemini's Eastside manifest) and art/eastside/streets.json. Do not edit by hand.",
  `// Eastside (Rio Gabriel): the manifest's local metres placed at its district origin (x + ${OFFSET_X}),`,
  "// src/strip/cityGeography.json, east of the reserved Downtown footprint; three.js metres, x east, z south.",
  'import type { Street } from "./layout";',
  'import type { Rect, Segment, Door, HomeProperty, Storefront } from "./cityMap";',
  "const PI = Math.PI;",
  "/** Rio Gabriel's district origin x (cityGeography.json): world x = manifest x + this. */",
  `export const EAST_OFFSET_X = ${OFFSET_X};`,
  `/** The Eastside's extent in the city (manifest bounds, moved). */`,
  `export const EAST_BOUNDS = { x0: ${X(P.bounds.x0)}, x1: ${X(P.bounds.x1)}, z0: ${P.bounds.z0}, z1: ${P.bounds.z1} };`,
  "export const EAST_STREETS: Street[] = [", ...streets, "];",
  "export const EAST_WALLS: Rect[] = [", ...walls, "];",
  "export const EAST_FENCES: Segment[] = [", ...fences, "];",
  "/** Rio Gabriel's places (src/board/locations.ts rio.*), at their doors. They join cityMap DOORS once",
  " *  the location API resolves rio.* (a Codex request); until then each stands as a storefront anchor",
  " *  with the same id, so anchor and nav ids don't change when it goes live. */",
  "export const EAST_PLACES: Door[] = [", ...places, "];",
  "/** Eastside buildings that are scenery for now. */",
  "export const EAST_STOREFRONTS: Storefront[] = [", ...stores, "];",
  "/** Rio Gabriel houses (rio.homes), by stable id, part of cityMap HOUSES since D1 (#179). Santa Rosa St",
  " *  carries the approved robbery targets; the Lorena Rd homes' private role is gameplay state (Codex). */",
  "export const EAST_HOMES: HomeProperty[] = [", ...homes, "];",
  "/** Lamp heads on the south side of each street (art/eastside/streets.json lights_s). */",
  "export const EAST_LAMPS: [number, number, number][] = [", "  " + lamps.join(", ") + ",", "];",
  "/** East-west streets: road from zn to zn + 9.4, asphalt from x0 to x1 (navMap.ts). */",
  "export const EAST_GRID: { street: string; zn: number; x0: number; x1: number }[] = [", ...grid, "];",
  "/** North-south avenues: road from x0 to x1, running the Eastside's full length. */",
  "export const EAST_AVENUES: { street: string; x0: number; x1: number }[] = [", ...avenues, "];",
  "",
];
writeFileSync("src/strip/eastsideMap.ts", L.join("\n"));
console.log(`eastsideMap.ts: ${streets.length} streets, ${walls.length} walls, ${fences.length} fences, ${places.length} places, ${stores.length} storefronts, ${homes.length} homes, ${lamps.length} lamps`);
