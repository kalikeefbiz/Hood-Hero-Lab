import { describe, expect, it } from "vitest";
import { bearingOf, cityPose, compass, districtPose, parsePose, poseText, whereIs } from "../strip/flyCamera";

describe("fly camera", () => {
  it("reads back the view it copies", () => {
    for (const p of [districtPose("reservoir"), districtPose("nawf"), cityPose(16 / 9), { x: -3.2, y: 12, z: 40, yaw: 0.8, pitch: 0.2 }]) {
      expect(poseText(parsePose(poseText(p))!)).toBe(poseText(p));
    }
  });
  it("ignores a view it can't read", () => {
    for (const t of [null, "", "1,2,3", "1,2,3,4,x", "1,,3,4,5"]) expect(parsePose(t)).toBeNull();
  });
  it("names directions the way the map does: north is -z, east is +x", () => {
    expect(compass(Math.PI)).toBe("north");
    expect(compass(Math.PI / 2)).toBe("east");
    expect(compass(0)).toBe("south");
    expect(bearingOf(-Math.PI / 2)).toBe(270);
  });
  it("names the street and neighborhood under a point, and knows when it is off the map", () => {
    expect(whereIs(0, 8)).toMatchObject({ street: "Lil Bit Lane", district: "The Reservoir" });
    expect(whereIs(244, 8)).toMatchObject({ street: "Cerveza Blvd", district: "Rio Gabriel" });
    expect(whereIs(2000, 0).district).toBeNull();
  });
});
