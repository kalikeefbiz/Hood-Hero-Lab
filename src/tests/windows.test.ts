import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import sheet from "../strip/windowSheet.json";
import { cut, fillWindows, windowsFor } from "../strip/windows";

const tiles = sheet.tiles as Record<string, number[]>;

describe("the window sheet", () => {
  it("has a picture, by day and night, for every design a building can draw", () => {
    const art = readdirSync("art/streets/windows_astra");
    for (const [kind, designs] of Object.entries(sheet.sets)) {
      expect(designs.length, kind).toBe(16);
      for (const d of designs) {
        expect(tiles[d], d).toBeDefined();
        if (!/^(shop-|carriage)/.test(d)) expect(art).toEqual(expect.arrayContaining([`${d}-day.jpg`, `${d}-night.jpg`]));
      }
    }
  });
  it("keeps its tiles apart and inside the sheet", () => {
    const all = Object.entries(tiles);
    for (const [name, [x, y, w, h]] of all) {
      expect(x + w <= sheet.size && y + h <= sheet.size, name).toBe(true);
      for (const [other, [u, v, a, b]] of all) if (other !== name) expect(x < u + a && u < x + w && y < v + b && v < y + h, `${name} over ${other}`).toBe(false);
    }
  });
  it("never stretches a picture by more than a fifth", () => {
    for (const d of Object.keys(tiles)) for (const [w, h] of [[1, 1], [0.7, 2], [3, 1], [1.47, 1.9]]) {
      const [l, t, r, b] = cut(d, w, h, 512), [x, y, tw, th] = tiles[d].map((v) => v / sheet.size);
      expect(l >= x && t >= y && r <= x + tw && b <= y + th, d).toBe(true);
      const stretch = w / h / ((r - l) / (b - t));
      expect(Math.max(stretch, 1 / stretch), d).toBeLessThan(1.21);
    }
  });
});

describe("windows on the older models", () => {
  it("match the kind of building, and leave painted shop fronts alone", () => {
    expect(windowsFor("SS_Window", "assets/southside/southside-tower-a.glb")).toBe("projects");
    expect(windowsFor("SS_Window", "assets/southside/southside-bando.glb")).toBe("rundown");
    expect(windowsFor("H_tan_Window", "assets/strip/house-tan.glb")).toBe("homes");
    expect(windowsFor("ReservoirBarber_Window", "assets/reservoir/reservoir-barber-shop.glb")).toBeNull();
    expect(windowsFor("SS_GymWindow", "assets/southside/southside-gym.glb")).toBeNull();
  });
  it("are single quads in every model that gets them", () => {
    for (const dir of ["eastside", "southside", "strip", "reservoir"]) for (const f of readdirSync(join("public/assets", dir))) {
      if (!f.endsWith(".glb")) continue;
      const b = readFileSync(join("public/assets", dir, f)), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
      for (const m of g.meshes) for (const p of m.primitives) {
        if (!windowsFor(g.materials[p.material]?.name ?? "", f)) continue;
        expect(g.accessors[p.indices].count / 6, f).toBe(g.accessors[p.attributes.POSITION].count / 4);
      }
    }
  });
  it("stand upright and differ between two copies of a house", () => {
    const copy = (x: number) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.5));
      mesh.userData.windows = "homes";
      mesh.position.x = x;
      fillWindows(mesh);
      return mesh.geometry.attributes.uv;
    };
    const uv = copy(0);
    // Plane corners run top left, top right, bottom left, bottom right.
    expect(uv.getY(0)).toBeLessThan(uv.getY(2));
    expect(uv.getY(0)).toBeCloseTo(uv.getY(1));
    expect(new Set([0, 7, 14, 21, 28, 35].map((x) => [...copy(x).array].join())).size).toBeGreaterThan(3);
  });
});
