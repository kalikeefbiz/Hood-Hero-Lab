// The shops you walk into off the street (src/strip/interiors): the way in is open, the furniture is solid,
// and whoever keeps the counter can get to it.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { newCampaign } from "../core/Simulation";
import { reconcileSimFromCampaign } from "../sim";
import { buildNavGraphIndex, findNavPath } from "../sim/pathfinding";
import { anchorById, anchorsAt, atCounter } from "../strip/anchors";
import { INTERIORS, interiorAt } from "../strip/interiors/registry";
import { splitTriangles } from "../strip/interiors/split";
import { RESERVOIR_NAV_MAP, edgeBlocked } from "../strip/navMap";
import { MAP_SOLIDS, blocked, moveCircle } from "../strip/player/collision";
import { FollowCamera } from "../strip/player/followCamera";
import { PlayerController } from "../strip/player/controller";
import { storyPostObligations } from "../strip/storyPosts";
import { worldTime } from "../core/TimeSystem";

describe.each(INTERIORS.map((i) => [i.id, i] as const))("walking into %s", (_, shop) => {
  const anchor = anchorById(shop.locationId)!;
  it("lets the player in off the sidewalk and up to the counter in a straight line, and no further", () => {
    const x = (shop.door.x0 + shop.door.x1) / 2;
    const at = moveCircle(x, anchor.z, 0, -20, 0.3, MAP_SOLIDS);
    expect(interiorAt(at.x, at.z)).toBe(shop);
    expect(atCounter(anchor, at.x, at.z)).toBe(true);
    expect(anchorsAt(at.x, at.z, ["place"])[0]).toBe(anchor);
    const [, kz] = shop.staff.path.at(-1)!;
    expect(at.z).toBeGreaterThan(kz + 0.5);
  });
  it("keeps every wall solid from both sides", () => {
    const { x0, x1, z0, z1 } = shop.room, x = x1 - 0.7, z = -1.4;
    for (const [dx, dz] of [[9, 0], [-9, 0], [0, 9], [0, -14]]) {
      const p = moveCircle(x, z, dx, dz, 0.3, MAP_SOLIDS);
      expect(p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1, `${dx},${dz} ended at ${p.x},${p.z}`).toBe(true);
    }
  });
  it("gives whoever works there a clear way from the door to the counter", () => {
    const end = `spot:${shop.staff.characterId}`;
    const path = findNavPath(buildNavGraphIndex(RESERVOIR_NAV_MAP), `door:${shop.locationId}`, end);
    expect(path?.at(-1)).toBe(end);
    expect(path).toHaveLength(shop.staff.path.length + 1);
    let [x, z] = [anchor.x, anchor.z];
    for (const [nx, nz] of shop.staff.path) { expect(edgeBlocked(x, z, nx, nz), `${nx},${nz}`).toBe(false); [x, z] = [nx, nz]; }
    expect(blocked(x, z, 0.3)).toBe(false);
  });
  it("keeps the camera inside the room and under its ceiling", () => {
    const camera = new THREE.PerspectiveCamera();
    const { x0, x1, z0, z1, ceiling } = shop.room;
    for (const [x, z] of [[0, -1], [0.1, -6.2], [2.2, -5], [-2.6, -3.5]])
      for (let yaw = 0; yaw < 6.3; yaw += 0.35) for (const pitch of [-0.1, 0.34, 1.1]) {
        const follow = new FollowCamera(camera, new EventTarget() as HTMLElement, yaw);
        follow.pitch = pitch;
        const view = new PlayerController({ x, z, heading: yaw }).view();
        for (let i = 0; i < 90; i++) follow.update(1 / 30, view);
        const c = camera.position;
        if (c.z > shop.door.z1) continue; // looking back in through the open door
        if (c.z > z1) { expect(c.x > shop.door.x0 && c.x < shop.door.x1, `out through the wall at ${c.x},${c.z}`).toBe(true); continue; }
        expect(c.x > x0 && c.x < x1 && c.z > z0 && c.y < ceiling && c.y > 0.3, `${x},${z} yaw ${yaw} pitch ${pitch}: ${c.toArray()}`).toBe(true);
      }
  });
  it("has them behind it an hour into the first day", () => {
    const s = newCampaign("Test", 2026);
    const { sim } = reconcileSimFromCampaign(s, { navMap: RESERVOIR_NAV_MAP });
    const posts = storyPostObligations(sim.profiles);
    sim.setNarrativeObligations(posts);
    for (const id of new Set(posts.map((o) => o.characterId))) sim.evaluateNpcAgencyNow(id);
    const t = worldTime(s);
    for (let i = 0; i < 4 * 60; i++) sim.updateWithClock(0.25, t);
    const who = sim.getNpc(shop.staff.characterId)!, [x, z] = shop.staff.path.at(-1)!;
    expect(Math.hypot(who.x - x, who.z - z)).toBeLessThan(0.6);
  });
});

describe("taking a door out of a building", () => {
  it("moves only the triangles asked for and leaves the rest where they were", () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 0, 0, 6, 0, 0, 5, 1, 0], 3));
    g.setIndex([0, 1, 2, 3, 4, 5]);
    const wall = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ name: "Wall" }));
    wall.position.x = 10;
    const root = new THREE.Group().add(wall);
    const part = splitTriangles(root, (p) => p.every((q) => q.x < 12));
    expect([...wall.geometry.getIndex()!.array]).toEqual([3, 4, 5]);
    expect(g.getIndex()!.count).toBe(6);
    expect(part.children).toHaveLength(1);
    const box = new THREE.Box3().setFromObject(part);
    expect([box.min.x, box.max.x]).toEqual([10, 11]);
  });
});
