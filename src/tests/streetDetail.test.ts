import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry } from "three";
import { describe, expect, it } from "vitest";
import { streetDetail } from "../strip/streetDetail";

const piece = (name: string) => new Mesh(new PlaneGeometry(), Object.assign(new MeshStandardMaterial(), { name }));

describe("street detail", () => {
  it("draws a lot or its plain far copy, never both on top of each other", () => {
    const lot = new Group(), ground = piece("SC_Terracotta"), far = piece("SC_Far");
    lot.add(ground, far);
    const detail = streetDetail(), camera = new PerspectiveCamera();
    expect(detail.register(lot)).toBe(true);
    camera.position.set(0, 2, 20);
    detail.update(camera);
    expect([ground.visible, far.visible]).toEqual([true, false]);
    camera.position.set(0, 2, 120);
    detail.update(camera);
    expect([ground.visible, far.visible]).toEqual([false, true]);
  });

  it("leaves models without a far copy to the building rules", () => {
    const house = new Group();
    house.add(piece("S_Brick"));
    expect(streetDetail().register(house)).toBe(false);
  });
});
