import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DISTRICT_FRAMES } from "../strip/cityGeography";
import { crowdWays } from "../strip/crowd";
import { districtAt } from "../strip/districts";
import { PASSERSBY_NAV_MAP } from "../strip/navMap";
import { MAP_SOLIDS, blocked } from "../strip/player/collision";
import { SOUTHEAST_STREETS, SOUTHWEST_STREETS } from "../strip/southFlanksMap";

const ROWS = [154.7, 202.7, 250.7, 298.7, 346.7];

describe("South-West and South-East (generated from art/southside/flanks.json)", () => {
  it("carries the Southside's five streets across the whole width of the city", () => {
    for (const z of ROWS) for (let x = -80; x < 308; x++) expect(blocked(x, z, 0.35, MAP_SOLIDS), `${x}, ${z}`).toBe(false);
  });
  it("joins them north and south by Baylor Ave, Grand Avenue and the Eastside's avenues", () => {
    for (const x of [-59.1, 199.7, 260.7, 293.7]) for (let z = 98; z < 374; z++) expect(blocked(x, z, 0.35, MAP_SOLIDS), `${x}, ${z}`).toBe(false);
    for (let z = 97; z < 154; z++) expect(blocked(106, z, 0.35, MAP_SOLIDS), `Grand Avenue ${z}`).toBe(false);
  });
  it("keeps every building in its own area, with its file on disk", () => {
    for (const [id, streets] of [["southwest", SOUTHWEST_STREETS], ["southeast", SOUTHEAST_STREETS]] as const) {
      expect(streets).toHaveLength(5);
      for (const s of streets) {
        for (const a of s.assets) expect(existsSync(`public/${a.file}`), a.file).toBe(true);
        for (const a of s.assets.slice(1)) expect(districtAt(a.x, a.z).id, a.file).toBe(id);
      }
    }
    expect(DISTRICT_FRAMES.southwest.side).toBe("Southside");
  });
  it("gives passersby its sidewalks, joined to the rest of the city's", () => {
    expect(PASSERSBY_NAV_MAP.missingConnections.filter((m) => /flank-|-(wn|ws|en|es):/.test(m))).toEqual([]);
    const ways = crowdWays(), start = [...ways.keys()].find((n) => n.x < -60 && n.z > 340)!;
    const seen = new Set([start]), next = [start];
    while (next.length) for (const w of ways.get(next.pop()!)!) if (!seen.has(w.to)) { seen.add(w.to); next.push(w.to); }
    expect([...seen].some((n) => n.x > 280 && n.z > 340)).toBe(true);
  });
});
