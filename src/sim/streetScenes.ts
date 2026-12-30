// Where people stay put, and what they are doing there: stoops, corners, shop walls, ball courts, chess tables, market
// stalls, the burn barrel, the memorial. streetCrowd.ts fills these with people out of the crowd; crowd.ts and
// streetPose.ts draw what they do. Everything here is worked out from the city's own data (doors, walls, courts,
// measured steps), so it moves with the buildings and a new door or court gets its people without any new code.
//
// Drawn by Claude for the "authentic Stixx" pass, 2026-12-30. Unscripted cause and effect stays with G6 stage 5.
import stoops from "../strip/generated/stoops.json";
import { WALLS } from "../strip/cityMap";
import { localWalls } from "../strip/wallIndex";
import type { GeoDistrictId } from "../strip/cityGeography";
import { DEFAULT_ROUGH_ANCHORS } from "./hoodProfiles";
import { isPlaceOpen, type CityPlace, type CityPlaceIndex } from "./streetDoors";
import type { StreetActKind, StreetPersonKind, StreetSeat } from "./streetTypes";

export type SceneKind =
  | "stoop" | "hang" | "wall" | "dice" | "ball" | "kick" | "stall" | "barrel" | "chess" | "sweep" | "vigil" | "break";

export interface ScenePost {
  /** Where the person stands, or stands before they sit down or lean back. */
  x: number;
  z: number;
  facing: number;
  /** One of these, picked when somebody takes the post. */
  acts: readonly StreetActKind[];
  seat?: StreetSeat;
}

export interface StreetScene {
  id: string;
  kind: SceneKind;
  hood: GeoDistrictId;
  label: string;
  x: number;
  z: number;
  /** The place people come to it from and go back to: a point on the walking map. */
  place: CityPlace;
  posts: ScenePost[];
  /** How many of the posts are taken when it is going on. */
  size: readonly [number, number];
  who: readonly StreetPersonKind[];
  reason: string;
  /** Works there: only comes and goes out of sight. */
  staff?: boolean;
  /** The way in from `place` when it isn't straight: through a gate. */
  via?: { x: number; z: number }[];
  /** Hoop or pitch, for the ball. */
  court?: { x: number; z: number; /** Into the court from the hoop, along x. */ dir: 1 | -1 };
}

const NEIGHBORS = ["resident", "elder", "youth", "resident"] as const;
const CREWS = ["blocks", "backstreet", "angels", "blips", "muds"] as const;
const LOCALS = [...NEIGHBORS, ...CREWS] as const;
const STREET = [...CREWS, "hustler", "youth"] as const;
const TALKING = ["talk", "talk", "talk", "talk", "smoke", "phone"] as const;

/** 0 to 1, the same every time for the same text. */
export function chance(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

type Share = (h: number) => number;
/** How likely it is that this is going on at an hour. */
const SHARE: Record<SceneKind, Share> = {
  stoop: (h) => (h < 2 ? 0.25 : h < 6 ? 0.04 : h < 9 ? 0.2 : h < 14 ? 0.35 : h < 18 ? 0.55 : h < 22 ? 0.7 : 0.4),
  hang: (h) => (h < 3 ? 0.55 : h < 10 ? 0.16 : h < 14 ? 0.5 : h < 18 ? 0.75 : 0.9),
  wall: (h) => (h < 7 ? 0.1 : h < 14 ? 0.35 : h < 21 ? 0.5 : 0.25),
  dice: (h) => (h < 2 ? 0.7 : h < 13 ? 0 : h < 18 ? 0.45 : 0.75),
  ball: (h) => (h < 9 || h >= 22 ? 0 : h < 14 ? 0.75 : 1),
  kick: (h) => (h < 9 || h >= 20 ? 0 : 1),
  stall: (h) => (h >= 8 && h < 19 ? 1 : 0),
  barrel: (h) => (h >= 18 || h < 6 ? 1 : 0),
  chess: (h) => (h >= 9 && h < 18.5 ? 0.85 : 0),
  sweep: (h) => (h >= 6 && h < 9.5 ? 0.6 : h >= 19 && h < 20.5 ? 0.25 : 0),
  vigil: (h) => (h >= 8 && h < 22 ? 0.85 : 0.1),
  break: (h) => (h >= 7 && h < 18.5 ? 0.45 : 0),
};
/** The street changes every three hours, and again the next day. */
export function sceneGoing(scene: StreetScene, hourOfDay: number, day: number): boolean {
  if (scene.hood === "downtown" && (hourOfDay < 7 || hourOfDay >= 22)) return false;
  if ((scene.kind === "wall" || scene.kind === "sweep") && !isPlaceOpen(scene.place, hourOfDay + (scene.kind === "sweep" ? 1.5 : 0))) return false;
  return chance(`${scene.id}|${day}|${Math.floor(hourOfDay / 3)}`) < SHARE[scene.kind](hourOfDay);
}
export function sceneSize(scene: StreetScene, hourOfDay: number, day: number): number {
  const [lo, hi] = scene.size;
  return Math.min(scene.posts.length, lo + Math.floor(chance(`${scene.id}#${day}#${Math.floor(hourOfDay / 3)}`) * (hi - lo + 1)));
}

const insideWall = (x: number, z: number, r = 0) => localWalls(WALLS, x, z, 1).some((w) => x > w.x0 - r && x < w.x1 + r && z > w.z0 - r && z < w.z1 + r);

export function buildStreetScenes(index: CityPlaceIndex): StreetScene[] {
  const scenes: StreetScene[] = [];
  const at = (p: CityPlace, along: number, out: number) => ({
    x: p.x + Math.cos(p.facing) * along + Math.sin(p.facing) * out,
    z: p.z - Math.sin(p.facing) * along + Math.cos(p.facing) * out,
  });
  const add = (kind: SceneKind, id: string, place: CityPlace, c: { x: number; z: number }, posts: ScenePost[], more: Pick<StreetScene, "size" | "who" | "reason"> & Partial<StreetScene>) => {
    if (posts.length) scenes.push({ id: `${kind}:${id}`, kind, hood: place.hood, label: place.label, x: c.x, z: c.z, place, posts, ...more });
  };
  /** People round a point, a step apart, looking in. */
  const ring = (c: { x: number; z: number }, n: number, r: number, turn: number, acts: readonly StreetActKind[]): ScenePost[] =>
    Array.from({ length: n }, (_, i) => {
      const a = turn + ((i + 0.16 * Math.sin(i * 7.3)) / n) * Math.PI * 2, d = r * (1 + 0.1 * Math.sin(i * 4.1 + turn));
      const x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d;
      return { x, z, facing: Math.atan2(c.x - x, c.z - z), acts };
    });
  /** Back against the front of the building, beside its door. */
  const leaning = (p: CityPlace, along: number): ScenePost | null => {
    const fx = Math.sin(p.facing), fz = Math.cos(p.facing), from = at(p, along, 0);
    if (insideWall(from.x, from.z)) return null;
    for (let d = 0; d < 2.6; d += 0.05) {
      const x = from.x - fx * d, z = from.z - fz * d;
      if (!insideWall(x, z)) continue;
      const back = { x: x + fx * 0.2, z: z + fz * 0.2 }, front = { x: x + fx * 0.55, z: z + fz * 0.55 };
      // Not in front of the next door along.
      if (index.places.some((o) => o !== p && o.canEnter && Math.hypot(o.doorX - back.x, o.doorZ - back.z) < 1.2)) return null;
      // Shop fronts in the Nawf and Downtown have a deep sill at knee height: stand clear of it instead of leaning.
      if (p.hood === "nawf" || p.hood === "downtown") return { x: x + fx * 0.85, z: z + fz * 0.85, facing: p.facing, acts: ["phone", "smoke", "listen"] };
      return { ...front, facing: p.facing, acts: ["lean", "lean", "phone", "smoke"], seat: { ...back, facing: p.facing, height: 0, foot: 0 } };
    }
    return null;
  };

  const steps = new Map<string, StreetSeat[]>(), fronts = new Map<string, { x: number; z: number }[]>();
  for (const [id, x, z, fx, fz, facing, height, foot] of stoops as [string, number, number, number, number, number, number, number][]) {
    steps.set(id, [...(steps.get(id) ?? []), { x, z, facing, height, foot }]);
    fronts.set(id, [...(fronts.get(id) ?? []), { x: fx, z: fz }]);
  }

  for (const p of index.places) {
    const u = chance(p.id), side = u < 0.5 ? -1 : 1, name = p.label.toLowerCase();
    if (p.role === "home" && p.hood !== "downtown") {
      const seats = steps.get(p.id);
      const seated: ScenePost[] = (seats ?? []).map((seat, i) => ({ ...fronts.get(p.id)![i]!, facing: seat.facing, acts: ["sit"], seat }));
      // Whoever stops by stands at the foot of the steps, to one side, so the way in stays open.
      const c = at(p, side * 0.3, 0.1);
      const callers = [0, 1].map((i) => {
        const q = at(p, side * (0.95 + i * 0.75), 0.35 + i * 0.35);
        return { ...q, facing: Math.atan2(c.x - q.x, c.z - q.z) + (seats ? 0 : Math.PI * i), acts: TALKING } satisfies ScenePost;
      });
      if (seats || u < 0.35) add("stoop", p.id, p, p, seats ? [...seated, ...callers] : ring(at(p, side * 1.7, 0), 3, 0.7, u * 6, TALKING), {
        size: seats ? [1, seated.length + 1] : [2, 3], who: LOCALS, reason: seats ? "sitting out on the steps" : "talking out front",
      });
      continue;
    }
    if (p.canEnter && (p.role === "shop" || p.role === "food" || p.role === "service" || p.role === "nightlife")) {
      const walls = [side * 1.9, side * 2.8, -side * 2].map((o) => leaning(p, o)).filter((q): q is ScenePost => q !== null);
      add("wall", p.id, p, p, walls, { size: [1, 2], who: p.hood === "downtown" ? ["shopper", "commuter", "worker", "youth"] : [...LOCALS, "shopper", "worker"], reason: `standing outside ${p.label}` });
      if (u < 0.6) add("sweep", p.id, p, p, [{ ...at(p, side * 1.2, 0.2), facing: p.facing + side * 1.1, acts: ["sweep"] }], { size: [1, 1], who: ["worker"], reason: `sweeping up outside ${p.label}` });
      if (p.hood !== "downtown" && (p.role === "food" || /liquor|bodega|market/.test(name) || u > 0.6)) {
        const c = at(p, -side * 3.1, 0.15);
        add("hang", p.id, p, c, ring(c, 4, 0.8, u * 6, TALKING), { size: [2, 4], who: LOCALS, reason: `hanging out by ${p.label}` });
      }
      continue;
    }
    if (p.canEnter && p.role === "work" && u < 0.7) {
      const c = at(p, side * 2.2, 0.1);
      add("break", p.id, p, c, ring(c, 3, 0.75, u * 6, ["talk", "talk", "smoke", "phone"]), { size: [1, 3], who: p.hood === "downtown" ? ["commuter", "worker"] : ["worker"], reason: "on a break" });
      continue;
    }
    if (p.role !== "hangout" || /court|pitch|playground|memorial|market|water tower|garden|under the|sideline|barrel/i.test(p.label)) continue;
    // A corner or a yard. The spot itself stays free for whoever is passing through.
    const c = at(p, side * 1.5, -0.2);
    add("hang", p.id, p, c, ring(c, 5, 0.92, u * 6, TALKING), { size: [2, 5], who: p.hood === "downtown" ? ["commuter", "shopper", "worker"] : [...STREET, "resident"], reason: `posted up at ${p.label}` });
  }

  const nearest = (x: number, z: number, r: number, ok: (p: CityPlace) => boolean = () => true) => {
    let best: CityPlace | null = null, d = r;
    for (const p of index.places) { const e = Math.hypot(p.x - x, p.z - z); if (e < d && ok(p)) { d = e; best = p; } }
    return best;
  };

  // Rough corners: whoever holds it, and after dark a dice game against the wall.
  for (const a of DEFAULT_ROUGH_ANCHORS) {
    if (!a.hustleCorner) continue;
    const p = nearest(a.x, a.z, 22, (o) => o.canEnter || o.role === "hangout");
    if (!p) continue;
    const u = chance(a.id), side = u < 0.5 ? -1 : 1, c = at(p, side * 4.4, 0), d = at(p, -side * 4.6, 0);
    add("hang", a.id, p, c, ring(c, 5, 0.92, u * 6, TALKING), { size: [3, 5], who: STREET, reason: "holding the corner" });
    add("dice", a.id, p, d, ring(d, 4, 0.72, u * 5, ["dice"]), { size: [3, 4], who: STREET, reason: "shooting dice" });
  }

  // Ball courts: one hoop each. Outdoor courts are named for their "hoop" posts; the Court and the Lot Court are older.
  const hoops: { id: string; x: number; z: number; dir: 1 | -1; /** The middle of a fenced court, with a gap in the fence at each end of it. */ mid?: { x: number; z: number } }[] = [];
  const byLot = new Map<string, { x: number; z: number }[]>();
  for (const w of WALLS) if (/-hoop-\d+$/.test(w.id)) {
    const lot = w.id.replace(/-hoop-\d+$/, "");
    byLot.set(lot, [...(byLot.get(lot) ?? []), { x: (w.x0 + w.x1) / 2, z: (w.z0 + w.z1) / 2 }]);
  }
  for (const [lot, [a, b]] of byLot) if (a && b) {
    const w = chance(lot) < 0.5 ? a : b, dir = w.x < (a.x + b.x) / 2 ? 1 : -1;
    hoops.push({ id: lot, x: w.x + dir * 1.74, z: w.z, dir, mid: { x: (a.x + b.x) / 2, z: w.z } });
  }
  // The Lot Court's west hoop: the east one is where the named regulars stand.
  hoops.push({ id: "south-the-court", x: 54.5, z: 268.3, dir: -1 }, { id: "res-lot-court", x: -25.9, z: 82.3, dir: 1 });
  for (const h of hoops) {
    const p = nearest(h.x + h.dir * 5, h.z, 30, (o) => o.role === "hangout" && /court|sideline/i.test(o.label) && !/fence|bench/i.test(o.label));
    if (!p) continue;
    const end = h.mid && (p.z > h.mid.z ? 1 : -1);
    const spots = [[2.6, -1.6], [4.6, 0.4], [3.4, 2.8], [5.6, -2.6], [1.6, 1.2]] as const;
    add("ball", h.id, p, { x: h.x + h.dir * 3.5, z: h.z }, spots.map(([u, v]) => ({ x: h.x + h.dir * u, z: h.z + v, facing: Math.atan2(-h.dir * u, -v), acts: ["ball"] })),
      { size: [3, 5], who: ["youth", "youth", ...CREWS, "resident"], reason: "playing ball", court: h, ...(h.mid && end ? { via: [10.4, 7.6].map((o) => ({ x: h.mid!.x, z: h.mid!.z + end * o })) } : {}) });
  }
  const pitch = index.places.find((p) => /soccer pitch/i.test(p.label));
  if (pitch) {
    const c = { x: 277.2, z: 30.3 };
    add("kick", "rio-pitch", pitch, c, ring(c, 5, 4.4, 0.4, ["kick"]), { size: [4, 5], who: ["youth", "angels", "resident", "youth", "worker"], reason: "kicking a ball about", court: { ...c, dir: 1 } });
  }

  // Market stalls: whoever is selling stands at the end of the counter, looking at the aisle. The goods hide anyone behind it.
  const stalls = WALLS.filter((w) => /-stall-\d+$/.test(w.id)).map((w) => ({ id: w.id, x: (w.x0 + w.x1) / 2, z: (w.z0 + w.z1) / 2, wide: w.x1 - w.x0 > w.z1 - w.z0, lot: w.id.replace(/-stall-\d+$/, "") }));
  for (const s of stalls) {
    const row = stalls.filter((o) => o.lot === s.lot), mid = row.reduce((t, o) => ({ x: t.x + o.x / row.length, z: t.z + o.z / row.length }), { x: 0, z: 0 });
    const facing = s.wide ? (mid.z > s.z ? 0 : Math.PI) : mid.x > s.x ? Math.PI / 2 : -Math.PI / 2;
    const p = nearest(s.x, s.z, 16);
    const ahead = 1.03, left = 2.62, fx = Math.sin(facing), fz = Math.cos(facing);
    const q = { x: s.x + fx * ahead + fz * left, z: s.z + fz * ahead - fx * left };
    if (p) add("stall", s.id, p, q, [{ ...q, facing, acts: ["vend"] }], { size: [1, 1], who: ["worker", "resident", "elder"], reason: "minding a stall", staff: true });
  }

  // Chess: two stools at each stone table.
  for (const w of WALLS) if (/-table-\d+$/.test(w.id)) {
    const x = (w.x0 + w.x1) / 2, z = (w.z0 + w.z1) / 2, p = nearest(x, z, 30, (o) => o.role === "hangout");
    if (p) add("chess", w.id, p, { x, z }, [-1, 1].map((s) => ({
      x: x + s * 0.92, z: z + 0.88, facing: (-s * Math.PI) / 2, acts: ["chess"], seat: { x: x + s * 0.92, z, facing: (-s * Math.PI) / 2, height: 0.46, foot: 0 },
    })), { size: [2, 2], who: ["elder", "resident", "elder", "unhoused"], reason: "playing chess" });
  }

  const lot = index.byId.get("sspot:lot-barrel");
  if (lot) add("barrel", "the-lot", lot, { x: 97, z: 272.6 }, ring({ x: 97, z: 272.6 }, 5, 0.98, 2.6, ["warm", "warm", "talk", "smoke"]), { size: [3, 5], who: ["unhoused", "backstreet", "unhoused", "hustler"], reason: "warming up at the barrel" });

  const wall = index.places.find((p) => /memorial/i.test(p.label) && p.hood === "nawf");
  // The wall faces west; they stand a few steps back from it.
  if (wall) add("vigil", "nawf", wall, { x: 17.5, z: -196.8 }, [-2.6, -1.3, 0.9, 2.4].map((o) => ({ x: 17.35, z: -196.75 + o, facing: Math.PI / 2, acts: ["vigil"] })), { size: [1, 3], who: ["resident", "elder", "youth", "shopper"], reason: "paying respects at the memorial" });

  return scenes;
}
