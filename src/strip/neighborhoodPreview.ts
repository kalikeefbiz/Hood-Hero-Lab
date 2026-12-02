// Neighborhood preview (owner decision 2026-12-01, AGENTS.md 00F): a builder who doesn't own the
// city map ships packed GLBs plus a placement manifest at public/assets/<hood>/placement.json.
// A preview build (VITE_NEIGHBORHOOD_PREVIEW=<hood>) or strip.html?hood=<hood> draws that
// neighborhood with the city's own renderer, lighting and shared textures, on a throwaway
// sandbox campaign so no real Lab save is read or written.
//
// Manifest coordinates are neighborhood-local metres with the same conventions as layout.ts
// (x east, z south, Y up). The preview draws them far east of the Reservoir (OFFSET_X) so the
// Reservoir's people and lamps never overlap them. Final placement in the city is done in
// layout.ts / cityMap.ts by the map owner, not here.
import type { Placed, Street } from "./layout";

export interface NeighborhoodManifest {
  name: string;
  start: { eye: [number, number, number]; target: [number, number, number] };
  bounds: { x0: number; x1: number; z0: number; z1: number };
  streets: Street[];
}
export interface LoadedNeighborhood {
  name: string;
  start: { eye: number[]; target: number[] };
  bounds: { x0: number; x1: number; z0: number; z1: number };
  streets: Street[];
}
export const OFFSET_X = 1000;

const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);

export async function loadNeighborhood(hood: string, url: (p: string) => string): Promise<LoadedNeighborhood | null> {
  if (!/^[a-z0-9-]+$/.test(hood)) return null;
  let m: NeighborhoodManifest;
  try {
    const r = await fetch(url(`assets/${hood}/placement.json`), { cache: "no-store" });
    if (!r.ok) return null;
    m = await r.json();
  } catch {
    return null;
  }
  const streets: Street[] = (Array.isArray(m.streets) ? m.streets : []).map((s) => ({
    name: String(s.name ?? "Street"),
    z: num(s.z) ? s.z : 0,
    assets: (Array.isArray(s.assets) ? s.assets : [])
      .filter((a: Placed) => typeof a.file === "string" && num(a.x) && num(a.z))
      // Files must be the builder's own, under assets/<hood>/ (or the shared tex folder's users).
      .filter((a: Placed) => a.file.replace(/^\//, "").startsWith(`assets/${hood}/`))
      .map((a: Placed) => ({ file: a.file.replace(/^\//, ""), x: a.x + OFFSET_X, z: a.z, rotY: num(a.rotY) ? a.rotY : 0 })),
  })).filter((s) => s.assets.length > 0);
  if (!streets.length) return null;
  const sh = (p: number[]) => [p[0] + OFFSET_X, p[1], p[2]];
  const eye = Array.isArray(m.start?.eye) && m.start.eye.every(num) ? m.start.eye : [30, 25, 40];
  const target = Array.isArray(m.start?.target) && m.start.target.every(num) ? m.start.target : [0, 1.6, 0];
  const b = m.bounds && [m.bounds.x0, m.bounds.x1, m.bounds.z0, m.bounds.z1].every(num) ? m.bounds : { x0: -120, x1: 120, z0: -120, z1: 120 };
  return {
    name: String(m.name ?? hood),
    start: { eye: sh(eye), target: sh(target) },
    bounds: { x0: b.x0 + OFFSET_X, x1: b.x1 + OFFSET_X, z0: b.z0, z1: b.z1 },
    streets,
  };
}
