import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { surfaceOf } from "../strip/surfaces";

/** Every material the city's street models use. */
function cityMaterials() {
  const names = new Set<string>();
  for (const dir of ["nawf", "downtown", "eastside", "southside", "reservoir", "strip", "stations", "kirkwood-el"]) {
    for (const f of readdirSync(join("public/assets", dir), { recursive: true }) as string[]) {
      if (!f.endsWith(".glb")) continue;
      const b = readFileSync(join("public/assets", dir, f));
      const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
      for (const m of json.materials ?? []) names.add(m.name);
    }
  }
  return [...names];
}

describe("the city's shared surfaces", () => {
  const names = cityMaterials();
  it("leave glass, light, leaves and far copies alone", () => {
    const light = names.filter((n) => /Window|Glass|Bulb|Neon|Leaves|Wire|^SC_(Far|Fronts|Places|Lettering)$/.test(n));
    expect(light.length).toBeGreaterThan(10);
    for (const n of light) expect(surfaceOf(n), n).toBeNull();
  });
  it("match what each material is made of", () => {
    const made = (pattern: RegExp) => new Set(names.filter((n) => pattern.test(n)).map((n) => surfaceOf(n)?.picture));
    expect(made(/Brick$/)).toEqual(new Set(["brick"]));
    expect(made(/Sidewalk$/)).toEqual(new Set(["sidewalk"]));
    expect(made(/Asphalt$/)).toEqual(new Set(["asphalt"]));
    expect(made(/_(Facade|Side)$/)).toEqual(new Set(["plaster"]));
    expect(made(/Metal$|Galvanized$/)).toEqual(new Set(["paint"]));
    expect(made(/^SC_Tile$/)).toEqual(new Set(["tile"]));
  });
  it("keep the color of anything that has a picture of its own", () => {
    for (const n of names.filter((x) => /_(Facade|Side|Front)$|Yard$|^SC_Metal$/.test(x))) expect(surfaceOf(n)?.ramp, n).toBeUndefined();
  });
});
