// Environment audit (HH-ENV-01): measures the city as it is actually loaded and rendered, not the
// placement numbers. It reads every placed GLB in world space and checks the things the owner
// keeps finding by eye: buildings and props in the road, floating or buried bases, collision that
// doesn't match what you see, fences you can walk through (or invisible ones), doors whose anchor
// is blocked, and the render cost. Claude owns it (src/strip/**).
//
// It complements a visual pass; it does not replace one. Every finding carries the asset, the
// world coordinates and a camera you can paste into strip.html?select&eye=..&look=.. to look.
//
// Run: strip.html?select, then `__strip.envAudit()` in the console, or
// `node scripts/env/audit.mjs` (writes JSON). Thresholds: docs/environment/STANDARD.md.
import { SHADOW_SHAPE } from "./streetShadows";
import * as THREE from "three";
import { STREETS, type Placed, type Street } from "./layout";
import { OVERHANGS } from "./interiors/registry";
import { WALLS, FENCES, DOORS, STOREFRONTS, HOUSES, GATHERING_SPOTS, type Rect, type Segment } from "./cityMap";
import { districtAt } from "./districts";

export type Severity = "critical" | "major" | "minor" | "info";
export interface Finding {
  check: string;
  severity: Severity;
  district: string;
  street: string;
  asset: string;
  /** World position of the problem (metres). */
  at: [number, number, number];
  detail: string;
  /** A camera that frames it: strip.html?select&eye=<eye>&look=<look>. */
  eye: [number, number, number];
  look: [number, number, number];
}
export interface AuditReport {
  findings: Finding[];
  assets: { file: string; street: string; district: string; x: number; z: number; tris: number; footprint: number[] }[];
  render: { triangles: number; geometries: number; textures: number; drawables: number };
}

/** Thresholds (metres). The standard explains each one. */
export const TOL = {
  /** Visual footprint vs collision rectangle, per side. */
  collision: 0.3,
  /** Base above the ground under it. */
  float: 0.04,
  /** Road surface a building's ground-level geometry may cover before it counts as "in the street". */
  roadOverlap: 0.05,
  /** A fence run with no collision along it. */
  fenceUncovered: 0.6,
  /** Collision fence with nothing visible along it. */
  fenceInvisible: 0.6,
  /** Loose fence end: closer than this to another fence or wall without meeting it. */
  fenceGap: 0.9,
  /** Player radius used for anchor clearance (src/strip/player/controller.ts). */
  player: 0.35,
};

interface Tri { ax: number; az: number; bx: number; bz: number; cx: number; cz: number; y: number }
interface Item { obj: THREE.Object3D; placed: Placed; street: string; district: string; road: boolean }

const ROAD_MAT = /(^|_)Asphalt/;
const GROUND_MAT = /(^|_)(Asphalt|Sidewalk|Curb|Yard|Gravel|LotPaving|Paint)/;
const THIN_MAT = /Wire|Lamp|Leaves|Bark|Grass|Decal|Fence|Galvanized|WoodPole|Pole/;

const v = new THREE.Vector3();
function eachVertex(obj: THREE.Object3D, fn: (x: number, y: number, z: number, mat: string) => void) {
  obj.updateWorldMatrix(true, true);
  // Only what is drawn: a part a placement leaves out (layout.ts `omit`) is hidden, not deleted.
  obj.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry || m.name === SHADOW_SHAPE) return;
    const pos = m.geometry.getAttribute("position");
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material)?.name ?? "";
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      fn(v.x, v.y, v.z, mat);
    }
  });
}
function eachTriangle(obj: THREE.Object3D, fn: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, mat: string) => void) {
  obj.updateWorldMatrix(true, true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  // Only what is drawn: a part a placement leaves out (layout.ts `omit`) is hidden, not deleted.
  obj.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry || m.name === SHADOW_SHAPE) return;
    const pos = m.geometry.getAttribute("position");
    const idx = m.geometry.getIndex();
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material)?.name ?? "";
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld);
      b.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld);
      c.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld);
      fn(a, b, c, mat);
    }
  });
}

/** A coarse 2D grid of triangles, for "what ground is under this point". */
class TriGrid {
  private cells = new Map<string, Tri[]>();
  constructor(private size = 4) {}
  add(t: Tri) {
    const s = this.size;
    const x0 = Math.floor(Math.min(t.ax, t.bx, t.cx) / s), x1 = Math.floor(Math.max(t.ax, t.bx, t.cx) / s);
    const z0 = Math.floor(Math.min(t.az, t.bz, t.cz) / s), z1 = Math.floor(Math.max(t.az, t.bz, t.cz) / s);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const k = `${i},${j}`;
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = []));
      c.push(t);
    }
  }
  /** Highest triangle under (x, z), or null. */
  at(x: number, z: number): Tri | null {
    const c = this.cells.get(`${Math.floor(x / this.size)},${Math.floor(z / this.size)}`);
    if (!c) return null;
    let best: Tri | null = null;
    for (const t of c) if (inTri(x, z, t) && (!best || t.y > best.y)) best = t;
    return best;
  }
}
function inTri(x: number, z: number, t: Tri) {
  const d1 = (x - t.bx) * (t.az - t.bz) - (t.ax - t.bx) * (z - t.bz);
  const d2 = (x - t.cx) * (t.bz - t.cz) - (t.bx - t.cx) * (z - t.cz);
  const d3 = (x - t.ax) * (t.cz - t.az) - (t.cx - t.ax) * (z - t.az);
  const neg = d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9, pos = d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9;
  return !(neg && pos);
}
const segDist = (x: number, z: number, s: Segment) => {
  const vx = s.bx - s.ax, vz = s.bz - s.az, l2 = vx * vx + vz * vz || 1;
  const t = Math.min(1, Math.max(0, ((x - s.ax) * vx + (z - s.az) * vz) / l2));
  return Math.hypot(x - (s.ax + vx * t), z - (s.az + vz * t));
};
const rectDist = (x: number, z: number, r: Rect) =>
  Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
const r2 = (n: number) => Math.round(n * 100) / 100;

function cameraFor(x: number, y: number, z: number, dist = 9): { eye: [number, number, number]; look: [number, number, number] } {
  return { eye: [r2(x + dist * 0.55), r2(y + dist * 0.6), r2(z + dist * 0.8)], look: [r2(x), r2(y), r2(z)] };
}

/** Everything the loader placed, with its street and district. */
export function placedItems(scene: THREE.Scene): Item[] {
  const streetOf = new Map<Placed, Street>();
  for (const s of STREETS) for (const a of s.assets) streetOf.set(a, s);
  const items: Item[] = [];
  for (const o of scene.children) {
    const placed = o.userData.placed as Placed | undefined;
    if (!placed) continue;
    // The elevated line is part of the street too: you walk under it, and only its piers are solid. Kirkwood's
    // station carries a platform out over the road beside it.
    // An open lot (a court, a park) is ground with separate solid things on it, not one building.
    let road = /\/kirkwood-el\/|\/station-reservoir|\/lot-/.test(placed.file);
    o.traverse((m) => { const mat = (m as THREE.Mesh).material as THREE.Material | undefined; if (mat && ROAD_MAT.test(mat.name)) road = true; });
    const st = streetOf.get(placed);
    items.push({ obj: o, placed, street: st?.name ?? "?", district: districtAt(placed.x, placed.z).title, road });
  }
  return items;
}

export function runEnvAudit(scene: THREE.Scene, renderer?: THREE.WebGLRenderer, opts: { only?: (i: Item) => boolean } = {}): AuditReport {
  const all = placedItems(scene);
  const items = opts.only ? all.filter(opts.only) : all;
  const findings: Finding[] = [];
  const add = (f: Omit<Finding, "eye" | "look"> & { cam?: { eye: [number, number, number]; look: [number, number, number] } }) => {
    const cam = f.cam ?? cameraFor(f.at[0], f.at[1], f.at[2]);
    const { cam: _c, ...rest } = f;
    findings.push({ ...rest, at: [r2(f.at[0]), r2(f.at[1]), r2(f.at[2])], eye: cam.eye, look: cam.look });
  };

  // ---- ground: every street asset's ground triangles (and the dev connectors' plain asphalt).
  const roads = new TriGrid();
  const ground = new TriGrid();
  for (const it of all) {
    eachTriangle(it.obj, (a, b, c, mat) => {
      if (!GROUND_MAT.test(mat)) return;
      const ny = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
      if (Math.abs(ny) < 1e-6) return; // vertical (curb faces)
      const t: Tri = { ax: a.x, az: a.z, bx: b.x, bz: b.z, cx: c.x, cz: c.z, y: (a.y + b.y + c.y) / 3 };
      if (Math.abs(a.y - b.y) > 0.3 || Math.abs(a.y - c.y) > 0.3) return; // not flat ground
      if (t.y > 0.4) return;
      ground.add(t);
      if (it.road && ROAD_MAT.test(mat)) roads.add(t);
    });
  }
  const groundAt = (x: number, z: number) => ground.at(x, z)?.y ?? 0;

  const assets: AuditReport["assets"] = [];
  const footprints: { it: Item; x0: number; x1: number; z0: number; z1: number }[] = [];

  for (const it of items) {
    const file = it.placed.file.split("/").pop()!;
    let tris = 0;
    it.obj.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) tris += (m.geometry.getIndex()?.count ?? m.geometry.getAttribute("position").count) / 3; });
    // Visual footprint: solid geometry above 1.6 m (what the collision rectangles describe).
    let fx0 = Infinity, fx1 = -Infinity, fz0 = Infinity, fz1 = -Infinity, minY = Infinity;
    eachVertex(it.obj, (x, y, z, mat) => {
      if (!GROUND_MAT.test(mat) && y < minY) minY = y;
      if (y < 1.6 || THIN_MAT.test(mat) || GROUND_MAT.test(mat)) return;
      fx0 = Math.min(fx0, x); fx1 = Math.max(fx1, x); fz0 = Math.min(fz0, z); fz1 = Math.max(fz1, z);
    });
    assets.push({ file, street: it.street, district: it.district, x: it.placed.x, z: it.placed.z, tris, footprint: [r2(fx0), r2(fx1), r2(fz0), r2(fz1)] });

    // ---- props and foundations in the road. Low geometry (under 2.5 m) of anything that isn't
    // road surface, standing on asphalt. Street assets are checked too (their poles, bins, trees).
    const hits = new Map<string, { n: number; x0: number; x1: number; z0: number; z1: number; y: number }>();
    eachVertex(it.obj, (x, y, z, mat) => {
      // Canopies overhang the road on purpose; wires and lamp heads are up in the air.
      if (y > 2.5 || GROUND_MAT.test(mat) || /Wire|Lamp_Lens|Leaves/.test(mat)) return;
      const t = roads.at(x, z);
      if (!t || y < t.y - 0.05) return;
      // Inside the asphalt by more than the tolerance (vertices on a curb line don't count).
      const inside = [[TOL.roadOverlap, 0], [-TOL.roadOverlap, 0], [0, TOL.roadOverlap], [0, -TOL.roadOverlap]].every(([dx, dz]) => roads.at(x + dx, z + dz));
      if (!inside) return;
      let h = hits.get(mat);
      if (!h) hits.set(mat, (h = { n: 0, x0: x, x1: x, z0: z, z1: z, y }));
      h.n++; h.x0 = Math.min(h.x0, x); h.x1 = Math.max(h.x1, x); h.z0 = Math.min(h.z0, z); h.z1 = Math.max(h.z1, z);
    });
    for (const [mat, h] of hits) {
      if (h.n < 3) continue;
      const cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
      add({ check: "in-road", severity: /Grass/.test(mat) ? "minor" : it.road ? "major" : "critical", district: it.district, street: it.street, asset: file, at: [cx, h.y, cz],
        detail: `${mat}: ${h.n} vertices over the asphalt, x ${r2(h.x0)}..${r2(h.x1)}, z ${r2(h.z0)}..${r2(h.z1)}` });
    }
    if (it.road || !Number.isFinite(fx0)) continue;
    footprints.push({ it, x0: fx0, x1: fx1, z0: fz0, z1: fz1 });

    // ---- ground contact: the lowest non-ground geometry against the ground just outside the walls.
    const samples: number[] = [];
    const pad = 0.2;
    for (const [x, z] of [[fx0 - pad, fz0 - pad], [fx1 + pad, fz0 - pad], [fx0 - pad, fz1 + pad], [fx1 + pad, fz1 + pad],
      [(fx0 + fx1) / 2, fz0 - pad], [(fx0 + fx1) / 2, fz1 + pad], [fx0 - pad, (fz0 + fz1) / 2], [fx1 + pad, (fz0 + fz1) / 2]]) samples.push(groundAt(x, z));
    const gMax = Math.max(...samples), gMin = Math.min(...samples);
    const cx = (fx0 + fx1) / 2, cz = (fz0 + fz1) / 2;
    const gMed = [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)];
    if (minY > gMed + TOL.float) {
      add({ check: "floating", severity: minY > gMed + 0.15 ? "major" : "minor", district: it.district, street: it.street, asset: file, at: [cx, minY, fz1],
        detail: `lowest geometry at y ${r2(minY)}, ground around it ${r2(gMin)}..${r2(gMax)} (median ${r2(gMed)}): a ${Math.round((minY - gMed) * 100)} cm gap` });
    }
    if (gMax - gMin > 0.12) {
      add({ check: "uneven-ground", severity: "minor", district: it.district, street: it.street, asset: file, at: [cx, gMax, cz],
        detail: `ground around the building varies ${r2(gMin)}..${r2(gMax)} m (a step or a sunk lot edge at the base)` });
    }

    // ---- collision rectangle vs what you see.
    const overlap = (w: Rect) => Math.max(0, Math.min(w.x1, fx1) - Math.max(w.x0, fx0)) * Math.max(0, Math.min(w.z1, fz1) - Math.max(w.z0, fz0));
    const best = WALLS.map((w) => ({ w, a: overlap(w) })).filter((c) => c.a > 0).sort((a, b) => b.a - a.a)[0];
    const fenced = FENCES.some((f) => Math.min(f.ax, f.bx) > fx0 - 0.5 && Math.max(f.ax, f.bx) < fx1 + 0.5 && Math.min(f.az, f.bz) > fz0 - 0.5 && Math.max(f.az, f.bz) < fz1 + 0.5);
    if (!best && fenced) {
      add({ check: "open-structure", severity: "info", district: it.district, street: it.street, asset: file, at: [cx, 1, cz],
        detail: `no wall rectangle; enclosed by collision fences (a court or yard): check its posts, hoops and gates by eye` });
    } else if (!best) {
      add({ check: "no-collision", severity: "critical", district: it.district, street: it.street, asset: file, at: [cx, 1, cz],
        detail: `no collision rectangle under the building (visual x ${r2(fx0)}..${r2(fx1)}, z ${r2(fz0)}..${r2(fz1)}): the player walks through it` });
    } else {
      // A building can have several rectangles (a house and its garage): compare against all of
      // them together.
      const parts = [...WALLS, ...OVERHANGS].filter((r) => overlap(r) > 0.25);
      const w = { id: parts.map((r) => r.id).join("+"), x0: Math.min(...parts.map((r) => r.x0)), x1: Math.max(...parts.map((r) => r.x1)),
        z0: Math.min(...parts.map((r) => r.z0)), z1: Math.max(...parts.map((r) => r.z1)) };
      const d = { west: w.x0 - fx0, east: fx1 - w.x1, north: w.z0 - fz0, south: fz1 - w.z1 };
      const bad = Object.entries(d).filter(([, n]) => Math.abs(n) > TOL.collision);
      if (bad.length) {
        // An invisible wall (collision bigger than the building) stops the player in mid-air; an
        // overhang (eaves, a porch roof) is mostly fine to walk under, unless it is large.
        const invisible = Math.max(0, ...bad.map(([, n]) => -n));
        const overhang = Math.max(0, ...bad.map(([, n]) => n));
        add({ check: "collision-mismatch", severity: invisible > 0.5 || overhang > 2.5 ? "major" : "minor", district: it.district, street: it.street, asset: file, at: [cx, 1, cz],
          detail: `collision ${w.id} vs visual: ${bad.map(([k, n]) => `${k} ${n > 0 ? "visual sticks out" : "invisible wall"} ${r2(Math.abs(n))} m`).join(", ")}` });
      }
    }
  }

  // ---- buildings through each other.
  for (let i = 0; i < footprints.length; i++) for (let j = i + 1; j < footprints.length; j++) {
    const a = footprints[i], b = footprints[j];
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
    if (ox > 0.1 && oz > 0.1) {
      const x = (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2, z = (Math.max(a.z0, b.z0) + Math.min(a.z1, b.z1)) / 2;
      add({ check: "overlap", severity: ox * oz > 2 ? "major" : "minor", district: a.it.district, street: a.it.street,
        asset: `${a.it.placed.file.split("/").pop()} + ${b.it.placed.file.split("/").pop()}`, at: [x, 2, z],
        detail: `upper footprints overlap by ${r2(ox)} x ${r2(oz)} m` });
    }
  }

  // ---- fences: visible chain-link runs against collision fences, and loose ends.
  const visFences: (Segment & { asset: Item })[] = [];
  for (const it of items) {
    eachTriangle(it.obj, (a, b, c, mat) => {
      if (!/Fence/.test(mat)) return;
      const ys = [a.y, b.y, c.y], lo = Math.min(...ys);
      const low = [a, b, c].filter((p) => p.y < lo + 0.05);
      if (low.length !== 2) return;
      const [p, q] = low;
      if (Math.hypot(p.x - q.x, p.z - q.z) < 0.2) return;
      if (Math.max(...ys) - lo < 0.5) return; // a gate panel top or a flat piece
      visFences.push({ id: "", ax: p.x, az: p.z, bx: q.x, bz: q.z, asset: it });
    });
  }
  const solidNear = (x: number, z: number, tol: number) => FENCES.some((s) => segDist(x, z, s) < tol) || WALLS.some((w) => rectDist(x, z, w) < tol);
  const reported = new Set<string>();
  for (const f of visFences) {
    const L = Math.hypot(f.bx - f.ax, f.bz - f.az);
    let run = 0, runStart: [number, number] | null = null;
    const flush = (x: number, z: number) => {
      if (runStart && run >= TOL.fenceUncovered) {
        const key = `${Math.round(runStart[0])},${Math.round(runStart[1])}`;
        if (!reported.has(key)) {
          reported.add(key);
          add({ check: "fence-no-collision", severity: "major", district: f.asset.district, street: f.asset.street, asset: f.asset.placed.file.split("/").pop()!,
            at: [(runStart[0] + x) / 2, 0.6, (runStart[1] + z) / 2], detail: `${r2(run)} m of visible fence from (${r2(runStart[0])}, ${r2(runStart[1])}) to (${r2(x)}, ${r2(z)}) has no collision: walk-through` });
        }
      }
      run = 0; runStart = null;
    };
    const n = Math.max(1, Math.ceil(L / 0.25));
    let lx = f.ax, lz = f.az;
    for (let i = 0; i <= n; i++) {
      const x = f.ax + ((f.bx - f.ax) * i) / n, z = f.az + ((f.bz - f.az) * i) / n;
      if (!solidNear(x, z, 0.3)) { if (!runStart) runStart = [x, z]; run += i ? L / n : 0; }
      else flush(lx, lz);
      lx = x; lz = z;
    }
    flush(lx, lz);
  }
  const fenceIds = new Set<string>();
  for (const s of FENCES) {
    const L = Math.hypot(s.bx - s.ax, s.bz - s.az);
    const n = Math.max(1, Math.ceil(L / 0.25));
    let miss = 0;
    for (let i = 0; i <= n; i++) {
      const x = s.ax + ((s.bx - s.ax) * i) / n, z = s.az + ((s.bz - s.az) * i) / n;
      if (!visFences.some((f) => segDist(x, z, f) < 0.3)) miss += L / n;
    }
    // Only fences whose district is loaded and audited.
    const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
    if (!items.some((it) => Math.hypot(it.placed.x - mx, it.placed.z - mz) < 60)) continue;
    if (miss > TOL.fenceInvisible && !fenceIds.has(s.id)) {
      fenceIds.add(s.id);
      add({ check: "invisible-fence", severity: "major", district: districtAt(mx, mz).title, street: "", asset: s.id, at: [mx, 0.6, mz],
        detail: `collision fence ${s.id} has ${r2(miss)} of ${r2(L)} m with no visible fence: an invisible wall` });
    }
  }

  // ---- anchors: doors, homes, storefronts and gathering spots must be standable and on walkable ground.
  const anchors = [
    ...DOORS.map((d) => ({ id: `door:${d.locationId ?? d.label}`, label: d.label, x: d.x, z: d.z })),
    ...STOREFRONTS.map((d) => ({ id: `store:${d.id}`, label: d.label, x: d.x, z: d.z })),
    ...HOUSES.map((d) => ({ id: `home:${d.id}`, label: d.label, x: d.x, z: d.z })),
    ...GATHERING_SPOTS.map((d) => ({ id: `spot:${d.id}`, label: d.label, x: d.x, z: d.z })),
  ];
  for (const a of anchors) {
    if (!items.some((it) => Math.hypot(it.placed.x - a.x, it.placed.z - a.z) < 40)) continue;
    const district = districtAt(a.x, a.z).title;
    const wall = WALLS.find((w) => rectDist(a.x, a.z, w) < TOL.player);
    const fence = FENCES.find((s) => segDist(a.x, a.z, s) < TOL.player);
    if (wall || fence) {
      add({ check: "anchor-blocked", severity: "major", district, street: "", asset: a.id, at: [a.x, 0.1, a.z],
        detail: `${a.label}: the anchor is within the player's radius of ${wall ? `wall ${wall.id}` : `fence ${fence!.id}`}, so the player can't stand on it` });
    }
    const t = roads.at(a.x, a.z);
    if (t) add({ check: "anchor-in-road", severity: "major", district, street: "", asset: a.id, at: [a.x, t.y, a.z], detail: `${a.label}: the anchor stands on the asphalt` });
  }

  // ---- render cost.
  let triangles = 0, drawables = 0;
  scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.visible && m.name !== SHADOW_SHAPE) { drawables++; triangles += (m.geometry.getIndex()?.count ?? m.geometry.getAttribute("position").count) / 3; } });
  const info = renderer?.info;
  return {
    findings: findings.sort((a, b) => ["critical", "major", "minor", "info"].indexOf(a.severity) - ["critical", "major", "minor", "info"].indexOf(b.severity)),
    assets,
    render: { triangles: Math.round(triangles), drawables, geometries: info?.memory.geometries ?? 0, textures: info?.memory.textures ?? 0 },
  };
}
