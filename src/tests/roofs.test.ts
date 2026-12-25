// Every building model must show its roof from above (Claude). The city draws one side of a face only, so a roof wound
// the wrong way is a hole from the sky, with only its underside showing. Eleven models once shipped like that.
import { expect, test } from "vitest";
import type { Vector3 } from "three";
import { STREETS } from "../strip/layout";
// @ts-expect-error a build script without types
import { triangles } from "../../scripts/fence-edges.mjs";

type Triangle = [Vector3, Vector3, Vector3];
type Material = { name?: string; alphaMode?: string } | undefined;
const STEP = 0.25;

/** Square metres where the highest surface, seen from straight above, faces down. */
function insideOut(file: string): number {
  const solid = (m: Material) => (m?.alphaMode ?? "OPAQUE") === "OPAQUE" && !/Leaves/.test(m?.name ?? "");
  const top = new Map<string, { y: number; up: boolean }>();
  for (const [a, b, c] of triangles(file, solid) as Triangle[]) {
    const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
    if (Math.abs(area) < 1e-6) continue;
    const from = (v: number) => Math.ceil(v / STEP), to = (v: number) => Math.floor(v / STEP);
    for (let i = from(Math.min(a.x, b.x, c.x)); i <= to(Math.max(a.x, b.x, c.x)); i++) {
      for (let k = from(Math.min(a.z, b.z, c.z)); k <= to(Math.max(a.z, b.z, c.z)); k++) {
        const x = i * STEP - a.x, z = k * STEP - a.z;
        const s = (x * (c.z - a.z) - (c.x - a.x) * z) / area, t = ((b.x - a.x) * z - x * (b.z - a.z)) / area;
        if (s < 0 || t < 0 || s + t > 1) continue;
        const y = a.y + s * (b.y - a.y) + t * (c.y - a.y), up = area < 0, was = top.get(`${i},${k}`);
        if (!was || y > was.y + 0.02 || (up && y > was.y - 0.02)) top.set(`${i},${k}`, { y, up });
      }
    }
  }
  return [...top.values()].filter((p) => !p.up).length * STEP * STEP;
}

test("no building shows the underside of its roof to the sky", () => {
  const files = [...new Set(STREETS.flatMap((s) => s.assets.map((a) => a.file)))].filter((f) => !f.endsWith("-inside.glb"));
  expect(files.length).toBeGreaterThan(80);
  expect(files.map((f) => ({ f, area: insideOut(f) })).filter((r) => r.area > 2)).toEqual([]);
}, 60_000);
