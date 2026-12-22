// What the player can climb over, hide behind, and where that lands them. Pure map geometry (the same
// WALLS and FENCES as collision.ts); moves.ts holds the motion itself.
import fenceTops from "../generated/fenceTops.json";
import { streetHeight } from "../centralMap";
import { localWalls } from "../wallIndex";
import type { Solids } from "./collision";
import { blocked } from "./collision";

const FENCE_TOPS: Record<string, number> = fenceTops;

/** Vault up to here, climb up to there; anything higher or with no known height is just a wall. */
export const VAULT_MAX = 1.35, CLIMB_MAX = 2.05;
const VAULT_MIN = 0.45, MAX_DEPTH = 0.75;
/** Low cover: tall enough to hide a crouched body, low enough to look over standing. */
export const COVER_MIN = 0.75, COVER_MAX = 1.6;
/** Distance from the obstacle's face to the hips of someone crouched against it. */
export const COVER_GAP = 0.4;

/** One face of something solid, seen from the player's side. */
export interface Face {
  id: string;
  /** Unit direction across it, away from the player. */
  nx: number; nz: number;
  /** The point of the near face nearest the player. */
  x: number; z: number;
  distance: number;
  top: number;
  depth: number;
  /** See-through: no cover. */
  open: boolean;
  /** The face's two ends. */
  ends: readonly [{ x: number; z: number }, { x: number; z: number }];
}

/** Faces of low solids within `reach` of (x, z), nearest first. */
export function lowFaces(x: number, z: number, reach: number, solids: Solids): Face[] {
  const ground = streetHeight(x, z);
  const out: Face[] = [];
  for (const w of localWalls(solids.rects, x, z, reach)) {
    if (w.top === undefined || w.top - ground > CLIMB_MAX) continue;
    const cx = Math.min(Math.max(x, w.x0), w.x1), cz = Math.min(Math.max(z, w.z0), w.z1);
    const distance = Math.hypot(cx - x, cz - z);
    if (distance > reach || distance < 1e-6) continue;
    // Whichever side the player stands off; past a corner, the side they are farther out from.
    const acrossX = Math.abs(cx - x) >= Math.abs(cz - z);
    const nx = acrossX ? Math.sign(cx - x) : 0, nz = acrossX ? 0 : Math.sign(cz - z);
    out.push({
      id: w.id, nx, nz, x: cx, z: cz, distance, top: w.top - ground, open: false,
      depth: acrossX ? w.x1 - w.x0 : w.z1 - w.z0,
      ends: acrossX ? [{ x: cx, z: w.z0 }, { x: cx, z: w.z1 }] : [{ x: w.x0, z: cz }, { x: w.x1, z: cz }],
    });
  }
  for (const s of solids.segments) {
    const vx = s.bx - s.ax, vz = s.bz - s.az, len = Math.hypot(vx, vz) || 1;
    const t = Math.min(1, Math.max(0, ((x - s.ax) * vx + (z - s.az) * vz) / (len * len)));
    const px = s.ax + vx * t, pz = s.az + vz * t, distance = Math.hypot(px - x, pz - z);
    const top = (FENCE_TOPS[s.id] ?? Infinity) - ground;
    if (distance > reach || top > CLIMB_MAX) continue;
    let nx = -vz / len, nz = vx / len;
    if (nx * (px - x) + nz * (pz - z) < 0) { nx = -nx; nz = -nz; }
    out.push({ id: s.id, nx, nz, x: px, z: pz, distance, top, depth: 0.05, open: true, ends: [{ x: s.ax, z: s.az }, { x: s.bx, z: s.bz }] });
  }
  return out.sort((a, b) => a.distance - b.distance);
}

export interface Crossing {
  kind: "vault" | "climb";
  id: string;
  /** Where the crossing line meets the near face, and the way across. */
  x: number; z: number; nx: number; nz: number;
  top: number; depth: number;
}

/** How far past the far face each move ends (moves.ts's last hip key). */
const LANDING = { vault: 1.28, climb: 0.72 };

/**
 * The fence or low obstacle the player would go over from (x, z) facing `heading`, or null: nothing in
 * front, too high, too deep, or no room to land on the far side.
 */
export function findCrossing(x: number, z: number, heading: number, radius: number, solids: Solids, reach = 1.5): Crossing | null {
  const hx = Math.sin(heading), hz = Math.cos(heading);
  for (const f of lowFaces(x, z, reach, solids)) {
    const facing = hx * f.nx + hz * f.nz;
    if (facing < 0.6 || f.top < VAULT_MIN || f.depth > MAX_DEPTH) continue;
    // Cross where the player is heading, far enough from the ends for both hands.
    const gap = (f.x - x) * f.nx + (f.z - z) * f.nz;
    if (gap < 0) continue;
    const [a, b] = f.ends, len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / (len || 1), uz = (b.z - a.z) / (len || 1);
    if (len < 0.6) continue;
    const aim = (x + (hx / facing) * gap - a.x) * ux + (z + (hz / facing) * gap - a.z) * uz;
    const from = (x - a.x) * ux + (z - a.z) * uz;
    if (from < -0.2 || from > len + 0.2) continue;
    const margin = Math.min(0.42, len / 2);
    const at = Math.min(len - margin, Math.max(margin, aim));
    if (Math.abs(at - from) > 1.2) continue;
    const kind = f.top <= VAULT_MAX ? "vault" : "climb";
    const c: Crossing = { kind, id: f.id, x: a.x + ux * at, z: a.z + uz * at, nx: f.nx, nz: f.nz, top: f.top, depth: f.depth };
    if (landingClear(c, radius, solids) && Math.abs(streetHeight(x, z) - streetHeight(...landing(c))) < 0.2) return c;
  }
  return null;
}

/** Where the player comes down. */
export function landing(c: Crossing): [x: number, z: number] {
  const s = c.depth + LANDING[c.kind];
  return [c.x + c.nx * s, c.z + c.nz * s];
}

/** Room to come down: nothing else solid from just past the far face to the landing. */
function landingClear(c: Crossing, radius: number, solids: Solids) {
  const others: Solids = { ...solids, circles: [], rects: localWalls(solids.rects, c.x, c.z, 4).filter((w) => w.id !== c.id), segments: solids.segments.filter((s) => s.id !== c.id) };
  const end = c.depth + LANDING[c.kind];
  for (let s = c.depth + 0.35; s < end; s += 0.2) if (blocked(c.x + c.nx * s, c.z + c.nz * s, radius * 0.8, others)) return false;
  return !blocked(...landing(c), radius, solids);
}

/** Low solid cover close enough to duck behind (you can see and shoot through a chain-link fence). */
export function findCover(x: number, z: number, solids: Solids, reach = 0.95): Face | null {
  return lowFaces(x, z, reach, solids).find((f) => !f.open && f.top >= COVER_MIN && f.top <= COVER_MAX
    && Math.hypot(f.ends[0].x - f.ends[1].x, f.ends[0].z - f.ends[1].z) >= 1) ?? null;
}
