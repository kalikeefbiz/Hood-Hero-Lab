// No duplicate map of sound emitters. Doors, courts, rail piers and people all come from the
// same positions the city draws. Pan is relative to the view, even while orbiting the player.
import { anchorById } from "../anchors";
import { WALLS } from "../cityMap";
import { districtAt } from "../districts";
import { interiorAt } from "../interiors/registry";
import { STATION_HOUSES } from "../stations";
import type { Voice } from "./clips";
import cues from "./cues.json";

export type Point = { x: number; z: number };
export interface Listener extends Point {
  rightX: number; rightZ: number;
  night: boolean;
  room: "store" | "workshop" | null;
  scene: "street" | "arrival" | "reading" | "combat";
}
const anchors = (...ids: string[]) => ids.flatMap((id) => anchorById(id) ?? []);
const fixtures = (kind: string) => WALLS.filter((w) => w.id.includes(`-${kind}-`))
  .map((w) => ({ x: (w.x0 + w.x1) / 2, z: (w.z0 + w.z1) / 2 }));
const courts = [...anchors("res-court-sideline", "south.court"), ...fixtures("hoop")];
const shops = anchors("res-store-auto", "south.auto-repair", "rio.auto");
const bells = anchors("south.church", "rio.mission");
// The El where there is one, and the station house in every other hood: that is where riders come and go.
const rail = [...fixtures("el-pier"), ...STATION_HOUSES.map((s) => ({ x: s.door[0], z: s.door[1] }))];
const cranes = fixtures("crane"), fountains = fixtures("fountain");
const food = [...anchors("rio.taqueria"), ...fixtures("stall")];

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export function pan(at: Listener, p: Point) {
  const horizontal = (p.x - at.x) * at.rightX + (p.z - at.z) * at.rightZ;
  return 0.8 * horizontal / Math.max(2, distance(at, p));
}
function nearest(at: Point, list: Point[], radius: number) {
  let best: Point | null = null, square = radius * radius;
  for (const p of list) {
    const d = (p.x - at.x) ** 2 + (p.z - at.z) ** 2;
    if (d < square) { best = p; square = d; }
  }
  return best && { point: best, amount: 1 - Math.sqrt(square) / radius };
}

export function blockAt(at: Listener, bodies: (Point & { scared?: number })[]) {
  const district = districtAt(at.x, at.z).id;
  const traffic = { downtown: 1, nawf: 0.86, rio: 0.55, reservoir: 0.27, south: 0.42, southwest: 0.24, southeast: 0.34 }[district];
  const people = bodies.filter((p) => !p.scared && distance(at, p) < 25 && !interiorAt(p.x, p.z));
  const grill = nearest(at, food, 13), garage = nearest(at, shops, 19);
  const cooking = !!grill && grill.amount > 0.2 && people.some(p => distance(p, grill.point) < 5);
  const working = !!garage && garage.amount > 0.25 && people.some(p => distance(p, garage.point) < 7);
  const talker = nearest(at, people, 16);
  // A conversation fades faster than a crowd. A lone passerby doesn't make a crowd.
  const group = people.reduce((n, p) => n + 1 - distance(at, p) / 25, 0);
  const crowd = people.length < 2 ? 0 : Math.min(1, Math.max(0, group - 0.8) / 3.4);
  return {
    district, traffic, crowd,
    talker: people.length >= 2 ? talker : null,
    court: nearest(at, courts, 24), garage, working,
    church: nearest(at, bells, 48), train: nearest(at, rail, 27),
    port: nearest(at, cranes, 66), fountain: nearest(at, fountains, 24), grill, cooking,
    avenue: (0.39 - 0.25 * traffic) * (at.night ? 0.64 : 1),
    junction: (0.04 + 0.34 * traffic) * (at.night ? 0.57 : 1),
    night: at.night ? 0.34 - 0.25 * traffic : 0,
  };
}
export type Block = ReturnType<typeof blockAt>;

// Snatches of anonymous conversations. Keep the basketball calls on the sidelines and
// local references where they make sense. Rotate voices as well as individual lines.
const general = (Object.keys(cues.voices) as Voice[]).filter((key) =>
  !["neighbors2", "friends4", "block0", "block1", "sideline0", "sideline1", "sideline2", "sideline4"].includes(key));

export function chatter() {
  const recent: Voice[] = [];
  return (block: Block): Voice => {
    const local: Voice[] = [];
    if (block.court) local.push("friends4", "sideline0", "sideline1", "sideline2", "sideline4");
    if (block.garage || block.district === "rio") local.push("block1");
    if (block.district === "rio") local.push("block0");
    if (block.district === "reservoir") local.push("neighbors2");
    const available = (v: Voice) => !recent.includes(v) && recent.at(-1)?.slice(0, -1) !== v.slice(0, -1);
    const nearby = local.filter(available);
    const pool = nearby.length && Math.random() < (block.court ? 0.8 : 0.32) ? nearby : general.filter(available);
    const voice = pool[Math.floor(Math.random() * pool.length)];
    recent.push(voice);
    if (recent.length > 12) recent.shift();
    return voice;
  };
}
