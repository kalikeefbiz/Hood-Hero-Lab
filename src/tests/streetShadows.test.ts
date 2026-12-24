import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { drawShadowShapes, mergeShadows, SHADOW_LAYER, SHADOW_SHAPE } from "../strip/streetShadows";
import { splitTriangles } from "../strip/interiors/split";

const box = (name: string, x: number, material: THREE.Material = new THREE.MeshStandardMaterial()) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  m.name = name; m.position.set(x, 1, 0); m.castShadow = true;
  return m;
};
const shapes = (o: THREE.Object3D) => { const out: THREE.Mesh[] = []; o.traverseVisible((c) => { if (c.name === SHADOW_SHAPE) out.push(c as THREE.Mesh); }); return out; };

describe("street shadows", () => {
  it("merges a building's solid meshes where they stand", () => {
    const root = new THREE.Group(), wall = box("wall", 0), roof = box("roof", 10);
    root.add(wall, roof);
    mergeShadows(root);
    const [shape, ...more] = shapes(root);
    expect(more).toEqual([]);
    expect([wall.castShadow, roof.castShadow, shape.castShadow]).toEqual([false, false, true]);
    expect(shape.geometry.getAttribute("position").count).toBe(16); // 8 corners each, not 24
    expect(shape.geometry.getIndex()!.count).toBe(72);
    shape.geometry.computeBoundingBox();
    expect(shape.geometry.boundingBox!.min.toArray()).toEqual([-1, 0, -1]);
    expect(shape.geometry.boundingBox!.max.toArray()).toEqual([11, 2, 1]);
  });

  it("keeps a cut-out door's shadow out of the picture", () => {
    const root = new THREE.Group();
    root.add(box("wall", 0), box("door", 10));
    mergeShadows(root);
    const cut = splitTriangles(root, (corners) => corners.every((p) => p.x > 5)).children as THREE.Mesh[];
    const camera = new THREE.PerspectiveCamera();
    expect(cut.filter((m) => m.layers.test(camera.layers)).map((m) => m.name)).toEqual(["door-part"]);
    expect(cut.filter((m) => m.castShadow).map((m) => m.name)).toEqual([`${SHADOW_SHAPE}-part`]);
  });

  it("leaves see-through and two-sided meshes to cast their own", () => {
    const root = new THREE.Group(), leaves = box("leaves", 0, new THREE.MeshStandardMaterial({ alphaTest: 0.5, side: THREE.DoubleSide }));
    root.add(leaves);
    mergeShadows(root);
    expect(shapes(root)).toEqual([]);
    expect(leaves.castShadow).toBe(true);
  });

  it("hides a left-out part's shadow with the part, on that copy only", () => {
    const root = new THREE.Group();
    root.add(box("house", 0), box("Garage", 10));
    mergeShadows(root, new Set(["Garage"]));
    const copy = root.clone();
    copy.getObjectByName("Garage")!.visible = false;
    expect([shapes(root).length, shapes(copy).length]).toEqual([2, 1]);
  });

  it("shows the shapes to the camera during the shadow pass only", () => {
    const camera = new THREE.PerspectiveCamera(), layer = new THREE.Layers();
    layer.set(SHADOW_LAYER);
    let during = false;
    const renderer = { shadowMap: { render: (_l: unknown, _s: unknown, c: THREE.Camera) => { during = layer.test(c.layers); } } } as unknown as THREE.WebGLRenderer;
    drawShadowShapes(renderer);
    renderer.shadowMap.render([], new THREE.Scene(), camera);
    expect([during, layer.test(camera.layers)]).toEqual([true, false]);
  });
});
