// The people baked for the city (scripts/bake-cast.mjs) and the passersby on its sidewalks (crowd.ts).
import { existsSync, readFileSync, statSync } from "node:fs";
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it, vi } from "vitest";
import { DISTRICT_FRAMES, inBounds } from "../strip/cityGeography";
import { NPC_SPOTS, WALLS } from "../strip/cityMap";
import { CROWD_MAX, crowdWays, startCrowd } from "../strip/crowd";
import { BYSTANDERS, bystander } from "../strip/living";
import { ASTRA_CAST } from "../strip/player/astraAvatar";

interface Glb { nodes: { name: string; mesh: number }[]; meshes: { primitives: { indices: number; attributes: Record<string, number> }[] }[]; accessors: { count: number }[] }
function read(file: string): Glb {
  const b = readFileSync(file);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8"));
}

describe("baked people", () => {
  it.each([...new Set(Object.values(ASTRA_CAST).map((s) => s.model))])("%s is light enough for a phone, near and far", (model) => {
    const file = `public/${model}`;
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).size).toBeLessThan(2_100_000);
    const glb = read(file);
    const triangles = [0, 1, 2].map((lod) => glb.nodes.filter((n) => n.name.startsWith(`LOD${lod}`))
      .reduce((n, node) => n + glb.accessors[glb.meshes[node.mesh].primitives[0].indices].count / 3, 0));
    // These scans don't reduce further without a new unwrap; the rest are under 50,000.
    expect(triangles[0]).toBeLessThan(/joker|dizzy|babycanon|imani|peso|ga-|cliff|vern/.test(model) ? 95_000 : 50_000);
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
      "walt", "cliff", "corey", "vince", "lamont", "nadine", "bianca", "tasha", "tone", "lex", "otis", "rico", "junie"]) expect(ASTRA_CAST[id]?.model).toContain(`/${id}.glb`);
    for (const [id, who] of [["keisha-reservoir", "keisha"], ["contact-angels", "marisol"], ["contact-blips", "zaire"], ["contact-muds", "imani"]]) expect(ASTRA_CAST[id].model).toContain(`/${who}.glb`);
  });
});

describe("passersby", () => {
  const loader = { loadAsync: () => new Promise(() => {}) } as unknown as GLTFLoader;
  const downtown = DISTRICT_FRAMES.downtown.bounds;

  it("have somewhere to go from everywhere, and nowhere in Downtown", () => {
    for (const [node, ways] of crowdWays()) {
      expect(ways.length).toBeGreaterThan(0);
      expect(inBounds(downtown, node.x, node.z)).toBe(false);
    }
  });

  it("fill the streets without walking through a building, and never appear close by on camera", () => {
    const scene = new THREE.Scene(), crowd = startCrowd(scene, loader, (p) => p, CROWD_MAX);
    const player = { x: 100, z: 248 }, seen = (x: number, z: number) => x > player.x && Math.abs(z - player.z) < x - player.x;
    crowd.update(0, player, [], seen, 1, null);
    const before = new Map<object, { x: number; z: number }>();
    let inside = 0;
    for (let t = 0; t < 60 * 60; t++) {
      crowd.update(1 / 60, player, [], seen, 1, null);
      for (const w of crowd.walkers) {
        const was = before.get(w), moved = !was || Math.hypot(w.x - was.x, w.z - was.z) > 1;
        if (moved && seen(w.x, w.z) && t > 0) expect(Math.hypot(w.x - player.x, w.z - player.z)).toBeGreaterThan(44);
        before.set(w, { x: w.x, z: w.z });
        if (WALLS.some((r) => w.x > r.x0 && w.x < r.x1 && w.z > r.z0 && w.z < r.z1)) inside++;
      }
    }
    expect(crowd.walkers.length).toBeGreaterThan(CROWD_MAX * 0.8);
    expect(inside).toBe(0);
    crowd.dispose();
    expect(scene.children.length).toBe(0);
  });

  // Only a few people are still close after three seconds, so one held up behind another could fail a single street.
  // Eight streets, dealt the same way every run, judged together.
  it("run from a fight", () => {
    const player = { x: 100, z: 248 };
    let close = 0, running = 0;
    for (let street = 1; street <= 8; street++) {
      let seed = street;
      const dealt = vi.spyOn(Math, "random").mockImplementation(() => (seed = (seed * 48271) % 2147483647) / 2147483647);
      const crowd = startCrowd(new THREE.Scene(), loader, (p) => p, 30);
      crowd.update(0, player, [], () => true, 1, null);
      for (let t = 0; t < 180; t++) crowd.update(1 / 60, player, [], () => true, 1, player);
      const near = crowd.walkers.filter((w) => Math.hypot(w.x - player.x, w.z - player.z) < 26);
      close += near.length;
      running += near.filter((w) => w.speed > 1.8).length;
      crowd.dispose();
      dealt.mockRestore();
    }
    expect(close).toBeGreaterThan(10);
    expect(running).toBeGreaterThanOrEqual(close * 0.9);
  });

  it("thin out on a phone that can't keep up, and never below the floor", () => {
    const crowd = startCrowd(new THREE.Scene(), loader, (p) => p), start = crowd.want;
    for (let t = 0; t < 400; t++) crowd.update(1 / 20, { x: 100, z: 248 }, [], () => false, 1, null);
    expect(crowd.want).toBeLessThan(start);
    for (let t = 0; t < 4000; t++) crowd.update(1 / 20, { x: 100, z: 248 }, [], () => false, 1, null);
    expect(crowd.want).toBe(8);
  });
});
