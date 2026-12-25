import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { layerSurface, surfaceBias, surfaceLayer } from "../strip/surfaceLayers";
import { STREETS } from "../strip/layout";

describe("surfaces in the same plane", () => {
  it("puts paint over asphalt, kerbs over paving and lettering over its board", () => {
    for (const [top, under] of [["S_PaintWhite", "S_Asphalt"], ["S_PaintYellow", "S_LotPaving"], ["E_CurbYel", "S_Curb"], ["E_PoleGold", "E_PoleWrap"], ["SC_Stone", "SC_Sidewalk"],
      ["SC_Metal", "SC_Asphalt"], ["SC_Lettering", "SC_Metal"], ["SC_North", "SC_Metal"], ["SS_WhiteTrim", "SS_Limestone"]])
      expect(surfaceLayer(top), `${top} over ${under}`).toBeGreaterThan(surfaceLayer(under));
  });

  it("sets a street's open ground back from its neighbour's, never over a lot, a path or the paint", () => {
    const order = ["Dirty Money Drive", "Big Mouth Boulevard", "Lil Bit Lane", "Blocc Boy Boulevard", "No Refund Road"].map((n) => STREETS.findIndex((s) => s.name === n));
    for (let i = 1; i < order.length; i++) expect(surfaceBias("S_Yard", order[i])).not.toBe(surfaceBias("S_Yard", order[i - 1]));
    for (let street = 0; street < STREETS.length; street++) {
      expect(surfaceBias("S_Yard", street)).toBeLessThanOrEqual(surfaceBias("S_Yard"));
      expect(surfaceBias("S_Sidewalk", street)).toBe(0);
    }
  });

  it("leaves base surfaces alone and draws the rest nearer the camera", () => {
    const plain = Object.assign(new THREE.MeshStandardMaterial(), { name: "SC_Asphalt" }), paint = Object.assign(new THREE.MeshStandardMaterial(), { name: "S_PaintWhite" });
    layerSurface(plain); layerSurface(paint);
    expect(plain.polygonOffset).toBe(false);
    expect(paint.polygonOffset && paint.polygonOffsetUnits < 0 && paint.polygonOffsetFactor < 0).toBe(true);
  });
});
