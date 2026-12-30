// The people baked for the city (scripts/bake-cast.mjs) and the passersby on its sidewalks (crowd.ts).
import { existsSync, readFileSync, statSync } from "node:fs";
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { DISTRICT_FRAMES } from "../strip/cityGeography";
import { NPC_SPOTS, WALLS } from "../strip/cityMap";
import { StreetCrowdSim } from "../sim";
import { CROWD_MAX, startCrowd } from "../strip/crowd";
import { PASSERSBY, dress, hoodAt } from "../strip/crowdLooks";
import { BYSTANDERS, bystander } from "../strip/living";
import { ASTRA_CAST } from "../strip/player/astraAvatar";
import { RelaxedStand } from "../strip/player/relaxedStand";
import { Pose } from "../astra/pose.js";
import { Rig } from "../astra/rig.js";
// @ts-expect-error a plain script, used by scripts/bake-cast.mjs
import { CROWD } from "../../scripts/bake-cast/crowd/people.mjs";

interface Glb { nodes: { name: string; mesh: number }[]; meshes: { primitives: { indices: number; attributes: Record<string, number> }[] }[]; accessors: { count: number }[] }
function read(file: string): Glb {
  const b = readFileSync(file);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8"));
}

describe("baked people", () => {
  it.each([...new Set([...Object.values(ASTRA_CAST).map((s) => s.model), ...Object.keys(PASSERSBY).map((id) => `assets/models/characters/cast/${id}.glb`)])])("%s is light enough for a phone, near and far", (model) => {
    const file = `public/${model}`;
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).size).toBeLessThan(2_100_000);
    const glb = read(file);
    const triangles = [0, 1, 2].map((lod) => glb.nodes.filter((n) => n.name.startsWith(`LOD${lod}`))
      .reduce((n, node) => n + glb.accessors[glb.meshes[node.mesh].primitives[0].indices].count / 3, 0));
    // These scans don't reduce further without a new unwrap; the rest are under 50,000.
    expect(triangles[0]).toBeLessThan(/joker|dizzy|babycanon|mookie|imani|peso|ga-|cliff|vern/.test(model) ? 100_000 : 50_000);
    expect(triangles[1]).toBeLessThan(9_000);
    expect(triangles[2]).toBeLessThan(1_600);
  });
  it("have room to stand, and nobody who is in prison is out on the street", () => {
    for (const b of BYSTANDERS) {
      expect(ASTRA_CAST[b.id]).toBeDefined();
      expect(WALLS.filter((r) => b.x > r.x0 - 0.3 && b.x < r.x1 + 0.3 && b.z > r.z0 - 0.3 && b.z < r.z1 + 0.3)).toEqual([]);
    }
    expect(bystander("loco") ?? bystander("panic")).toBeUndefined();
    expect(bystander("marisol")?.id).toBe("contact-angels");
  });
  it("keeps people made from the same head scan off each other's street", () => {
    const at = (id: string) => BYSTANDERS.find((b) => b.id === id) ?? NPC_SPOTS.find((n) => n.characterId === id)!;
    for (const twins of [
      ["blips-keel", "tone", "lex", "otis", "rico", "junie"], ["catfish", "walt"], ["ga-tomas", "cliff"], ["tre-court", "corey"],
      ["dre-towers", "vince"], ["smoke", "lamont"], ["nique", "nadine"], ["contact-angels", "bianca"],
    ]) for (const a of twins) for (const b of twins) if (a < b) expect(Math.hypot(at(a).x - at(b).x, at(a).z - at(b).z), `${a} and ${b}`).toBeGreaterThan(80);
    // Keisha moves about, but only in the Reservoir.
    expect(bystander("tasha")!.z).toBeGreaterThan(DISTRICT_FRAMES.reservoir.bounds.z1 + 80);
  });
  it("includes the characters the owner has approved", () => {
    for (const id of ["big-riq", "dooda", "j-money", "bam", "trell", "boogie", "nook", "baby-reek", "tay-savage", "k3", "sy", "tre-court", "smoke", "nique", "dre-towers", "pablo", "loco", "panic", "lil-vell", "peso", "deuce-nine", "marty", "junebug", "scoot", "big-ro", "catfish", "ga-nico", "ga-rafa", "ga-beto", "ga-tomas",
      "blips-keel", "blips-dice", "blips-wood", "blips-vern", "muds-rell", "muds-flick", "muds-banks", "muds-sway",
      "walt", "cliff", "corey", "vince", "lamont", "nadine", "bianca", "tasha", "tone", "lex", "otis", "rico", "junie",
      "justice", "mookie", "lil-deuce", "police-patrol", "police-patrol-2", "police-patrol-3", "police-patrol-4", "police-tactical", "police-tactical-2", "police-narcotics", "police-narcotics-2", "police-detective", "police-detective-2"]) expect(ASTRA_CAST[id]?.model).toContain(`/${id}.glb`);
    for (const [id, who] of [["keisha-reservoir", "keisha"], ["contact-angels", "marisol"], ["contact-blips", "zaire"], ["contact-muds", "imani"]]) expect(ASTRA_CAST[id].model).toContain(`/${who}.glb`);
  });
});

describe("Mega's relaxed stand", () => {
  const rig = new Rig(), pose = new Pose(), stand = new RelaxedStand();
  it("leaves his feet where they are, and the motion underneath untouched", () => {
    rig.fk();
    const locals = rig.list.map((b) => b.local.clone()), at = (n: string) => rig.b[n]!.p.clone(), feet = [at("foot.L"), at("foot.R")], hand = at("hand.L");
    for (let i = 0; i < 90; i++) { stand.restore(rig); stand.apply(rig, pose, 1 / 60, i / 60, true); }
    expect(at("foot.L").distanceTo(feet[0])).toBeLessThan(0.01);
    expect(at("foot.R").distanceTo(feet[1])).toBeLessThan(0.01);
    expect(at("hand.L").distanceTo(hand)).toBeGreaterThan(0.05);
    stand.restore(rig);
    rig.list.forEach((b, i) => expect(b.local.angleTo(locals[i])).toBeLessThan(1e-6));
    // A step or a gun ends it.
    for (let i = 0; i < 40; i++) { stand.restore(rig); stand.apply(rig, pose, 1 / 60, 2, false); }
    expect(at("hand.L").distanceTo(hand)).toBeLessThan(1e-6);
  });
});

describe("passersby", () => {
  const loader = { loadAsync: () => new Promise(() => {}) } as unknown as GLTFLoader;
  const start = (fixed: number | null, seed = 7) => {
    const scene = new THREE.Scene(), sim = new StreetCrowdSim({ seed });
    return { scene, sim, crowd: startCrowd(scene, loader, (p) => p, (dt, at) => sim.step(dt, at), fixed) };
  };
  const player = { x: 100, z: 248 }, ahead = (x: number, z: number) => x > player.x && Math.abs(z - player.z) < x - player.x;

  it("fill the streets without walking through a building, and never appear or vanish close by on camera", () => {
    const { scene, crowd } = start(CROWD_MAX);
    crowd.update(0, player, [], ahead, 14, null);
    let before = new Map(crowd.walkers.map((w) => [w, { x: w.x, z: w.z }])), inside = 0, most = 0;
    for (let t = 0; t < 60 * 60; t++) {
      // Half the people are sent home halfway through, as at nightfall.
      crowd.update(1 / 60, player, [], ahead, t < 1800 ? 14 : 3, null);
      const now = new Map(crowd.walkers.map((w) => [w, { x: w.x, z: w.z }]));
      for (const [w, at] of now) {
        const was = before.get(w);
        if (was) expect(Math.hypot(at.x - was.x, at.z - was.z)).toBeLessThan(0.2);
        // Somebody new in the picture either walked into it from the side or is still small.
        else if (ahead(at.x, at.z)) expect(Math.hypot(at.x - player.x, at.z - player.z) > 44 || !ahead(at.x - 1, at.z) || !ahead(at.x, at.z - 1) || !ahead(at.x, at.z + 1)).toBe(true);
        if (WALLS.some((r) => at.x > r.x0 && at.x < r.x1 && at.z > r.z0 && at.z < r.z1)) inside++;
      }
      for (const [w, at] of before) if (!now.has(w) && ahead(at.x, at.z)) expect(Math.hypot(at.x - player.x, at.z - player.z)).toBeGreaterThan(70);
      before = now; most = Math.max(most, now.size);
    }
    expect(most).toBeGreaterThan(15);
    expect(inside).toBe(0);
    crowd.dispose();
    expect(scene.children.length).toBe(0);
  });

  it("walk without shivering when they pass each other", () => {
    const { sim } = start(CROWD_MAX), at = { player: { x: -18, z: 8 }, seen: () => true, targetCount: CROWD_MAX, hourOfDay: 14, danger: null };
    sim.step(0, at);
    const last = new Map<string, { heading: number; way: number }>();
    let flips = 0, steps = 0;
    for (let t = 0; t < 60 * 60; t++) for (const p of sim.step(1 / 60, at)) {
      const was = last.get(p.id), turn = was ? Math.atan2(Math.sin(p.heading - was.heading), Math.cos(p.heading - was.heading)) : 0;
      // Turning back the other way within one frame, by enough to see.
      const way = Math.abs(turn) > 0.05 ? Math.sign(turn) : 0;
      if (was && way && was.way === -way) flips++;
      last.set(p.id, { heading: p.heading, way }); steps++;
    }
    expect(flips / steps).toBeLessThan(0.005);
  });

  it("are not drawn from the same file as somebody beside them", () => {
    for (const hood of Object.keys(DISTRICT_FRAMES) as (keyof typeof DISTRICT_FRAMES)[]) {
      const taken = new Set<string>();
      for (let i = 0; i < 9; i++) taken.add(dress("resident", i * 7919 + 1, hood, taken).file);
      expect(taken.size, hood).toBe(9);
    }
    expect(hoodAt(0, 0)).toBe("reservoir");
    expect(hoodAt(130, 14)).toBe("downtown");
  });

  it("keep the same body and clothes, fitting who they are and where they live", () => {
    expect(dress("youth", 1234, "rio")).toEqual(dress("youth", 1234, "rio"));
    const people = (kind: Parameters<typeof dress>[0], hood: Parameters<typeof dress>[2]) => new Set(Array.from({ length: 400 }, (_, i) => dress(kind, i * 7919 + 1, hood).file));
    for (const hood of Object.keys(DISTRICT_FRAMES) as (keyof typeof DISTRICT_FRAMES)[]) {
      expect(people("resident", hood).size, hood).toBeGreaterThanOrEqual(8);
      expect(people("elder", hood).size, hood).toBeGreaterThanOrEqual(3);
      for (const kind of ["resident", "elder", "youth", "worker", "commuter", "shopper"] as const) for (const file of people(kind, hood)) expect(PASSERSBY[file].hoods, `${file} in ${hood}`).toContain(hood);
      // Few enough for an old phone's memory.
      expect(Object.values(PASSERSBY).filter((p) => p.hoods.includes(hood)).length, hood).toBeLessThanOrEqual(18);
    }
    expect([...people("elder", "rio")].some((id) => PASSERSBY[id].roles.includes("youth"))).toBe(false);
  });

  it("are dyed where their clothes were baked pale, and nowhere else", () => {
    for (const [id, p] of Object.entries(PASSERSBY)) {
      const { look, type } = CROWD[id] as { look: Record<string, string | null>; type: string };
      expect(Object.keys(look).filter((slot) => look[slot]?.includes("#")), id).toEqual([...p.dye]);
      expect(p.body, id).toBe(type);
    }
  });

  it("do not live in the hood of the neighbor whose head scan they share", () => {
    const homes = { rochelle: "south", leonard: "south", viv: "south", hector: "south", harris: "reservoir", ray: "reservoir", denise: "reservoir", tonya: "reservoir", shay: "reservoir", tyty: "reservoir", nell: "reservoir", reggie: "reservoir" } as const;
    for (const [id, p] of Object.entries(PASSERSBY)) if (p.kin in homes) expect(p.hoods, id).not.toContain(homes[p.kin as keyof typeof homes]);
  });

  it("show whose they are: a crew's colour on the crew, and never on anyone else", () => {
    const wearing = (kind: Parameters<typeof dress>[0]) => new Set(Array.from({ length: 300 }, (_, i) => dress(kind, i * 7919 + 1)).flatMap((l) => Object.values(l.tints)));
    const crews = (["blocks", "backstreet", "angels", "blips", "muds"] as const).map((k) => ({ k, colours: wearing(k) }));
    const shared = crews.reduce((all, c) => new Set([...all].filter((x) => c.colours.has(x))), crews[0].colours);
    const everyone = new Set((["resident", "worker", "shopper", "commuter", "elder", "youth", "unhoused", "hustler"] as const).flatMap((k) => [...wearing(k)]));
    for (const { k, colours } of crews) {
      const own = [...colours].filter((c) => !shared.has(c));
      expect(own, k).toHaveLength(2);
      expect(own.some((c) => everyone.has(c)), k).toBe(false);
      for (const other of crews) if (other.k !== k) expect(own.some((c) => other.colours.has(c)), `${k} and ${other.k}`).toBe(false);
    }
  });

  it("run from a fight", () => {
    let close = 0, running = 0;
    for (let street = 1; street <= 8; street++) {
      const { crowd } = start(30, street);
      crowd.update(0, player, [], () => true, 14, null);
      for (let t = 0; t < 180; t++) crowd.update(1 / 60, player, [], () => true, 14, player);
      const near = crowd.walkers.filter((w) => Math.hypot(w.x - player.x, w.z - player.z) < 26);
      close += near.length;
      running += near.filter((w) => w.speed > 1.8).length;
      crowd.dispose();
    }
    expect(close).toBeGreaterThan(10);
    expect(running).toBeGreaterThanOrEqual(close * 0.9);
  });

  it("thin out on a phone that can't keep up, and never below the floor", () => {
    const { crowd } = start(null), begin = crowd.want;
    for (let t = 0; t < 400; t++) crowd.update(1 / 20, player, [], () => false, 14, null);
    expect(crowd.want).toBeLessThan(begin);
    for (let t = 0; t < 4000; t++) crowd.update(1 / 20, player, [], () => false, 14, null);
    expect(crowd.want).toBe(8);
  });
});
