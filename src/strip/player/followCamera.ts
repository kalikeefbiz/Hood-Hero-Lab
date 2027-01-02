// Third-person follow camera for the walking player. One-finger drag on the city orbits it,
// pinch zooms; while you walk it drifts back behind you. It pulls in when a building would hide
// the player, using the map's footprints (2D, no per-frame raycast against meshes).
import * as THREE from "three";
import type { PlayerView } from "./controller";
import { firstWallHit } from "./collision";
import { localWalls } from "../wallIndex";
import { streetHeight } from "../centralMap";
import { WALLS, type Rect } from "../cityMap";
import { inCentral } from "../interiors/central";
import { OVERHANGS, interiorAt } from "../interiors/registry";

/** Rough roof height per footprint, for deciding whether a wall can hide the player. */
const roofOf = (w: Rect) => w.eye ?? w.top ?? (w.id.includes("water-tower") ? 30 : w.id.includes("warehouse") ? 9 : 7.5);

/** Camera distance inside a shop, metres. */
const INDOORS = 3;

/** A mouse moving with no button down was let go somewhere that didn't tell us (over a menu, outside the window). */
export const letGoOf = (e: PointerEvent) => e.pointerType === "mouse" && e.buttons === 0;

export class FollowCamera {
  yaw: number;
  pitch = 0.34;
  distance = 5.2;
  readonly minDist = 2.2;
  /** Sideways offset to the player's right, metres (an over-the-shoulder aim view); eased. */
  shoulder = 0;
  /**
   * Aim view: look at a point this far ahead of the player along the camera's yaw (0 = look at the
   * player). The screen centre then lines up with the player's line of fire despite the shoulder.
   */
  aimAhead = 0;
  private shoulderShown = 0;
  readonly maxDist = 11;
  shown = 5.2;
  private lastManual = -Infinity;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch0 = 0;
  private dist0 = 0;
  private look = new THREE.Vector3();
  /** 0 on the street, 1 in a shop: the camera steps in closer. Eased. */
  private room = 0;

  /** `occluders`: footprints that can hide the player (the city's by default; a test scene passes its own). */
  /** Footprints to use instead for now (a room indoors); undefined goes back to the usual ones. */
  walls: readonly Rect[] | undefined;
  /** How far off the street the player is held, metres (noclip.ts). */
  lift = 0;
  private other = { x: 0, z: 0, left: 0 };
  private paired = 0;
  /** Two of them in the picture, closer in. Asked for every frame it should last. */
  frame(x: number, z: number) { this.other = { x, z, left: 0.25 }; }
  private shock = 0;
  private shaken = 0;
  /** Something landed: a short knock, 1 is a clean punch. */
  jolt(hard: number) { this.shock = Math.min(1.4, Math.max(this.shock, hard)); this.shaken = 0; }

  constructor(private camera: THREE.PerspectiveCamera, private el: HTMLElement, startYaw: number, private occluders: readonly Rect[] = WALLS) {
    this.yaw = startYaw;
    el.addEventListener("pointerdown", this.down);
    el.addEventListener("pointermove", this.move);
    el.addEventListener("pointerup", this.up);
    el.addEventListener("pointercancel", this.up);
    el.addEventListener("wheel", this.wheel, { passive: true });
  }

  dispose() {
    const el = this.el;
    el.removeEventListener("pointerdown", this.down);
    el.removeEventListener("pointermove", this.move);
    el.removeEventListener("pointerup", this.up);
    el.removeEventListener("pointercancel", this.up);
    el.removeEventListener("wheel", this.wheel);
  }

  /** Direction the camera looks along the ground (for camera-relative movement). */
  get groundYaw() { return this.yaw; }

  private down = (e: PointerEvent) => {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
      this.dist0 = this.distance;
    }
  };
  private move = (e: PointerEvent) => {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    if (letGoOf(e)) { this.up(e); return; }
    const cur = { x: e.clientX, y: e.clientY };
    this.pointers.set(e.pointerId, cur);
    if (this.pointers.size === 1) {
      const k = 2.6 / Math.max(320, this.el.clientWidth);
      this.yaw -= (cur.x - prev.x) * k * Math.PI;
      this.pitch = THREE.MathUtils.clamp(this.pitch + (cur.y - prev.y) * k * 1.6, -0.12, 1.15);
      this.lastManual = performance.now();
    } else if (this.pointers.size === 2 && this.pinch0 > 0) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      this.distance = THREE.MathUtils.clamp(this.dist0 * (this.pinch0 / Math.max(20, d)), this.minDist, this.maxDist);
      this.lastManual = performance.now();
    }
  };
  private up = (e: PointerEvent) => { this.pointers.delete(e.pointerId); if (this.pointers.size < 2) this.pinch0 = 0; };
  private wheel = (e: WheelEvent) => {
    this.distance = THREE.MathUtils.clamp(this.distance * (1 + Math.sign(e.deltaY) * 0.1), this.minDist, this.maxDist);
  };

  update(dt: number, who: PlayerView) {
    this.other.left -= dt;
    this.paired += (Number(this.other.left > 0) - this.paired) * Math.min(1, dt * 4);
    const half = 0.5 * this.paired, p = { motion: who.motion, heading: who.heading, x: who.x + (this.other.x - who.x) * half, z: who.z + (this.other.z - who.z) * half };
    // Drift back behind the player while walking, unless the player just looked around.
    if (p.motion !== "idle" && performance.now() - this.lastManual > 1400) {
      const behind = p.heading;
      const d = Math.atan2(Math.sin(behind - this.yaw), Math.cos(behind - this.yaw));
      this.yaw += d * Math.min(1, dt * (p.motion === "run" ? 2.2 : 1.2));
    }
    const headY = 1.45 + streetHeight(p.x, p.z) + this.lift;
    this.look.set(p.x, headY, p.z);
    // Camera sits opposite the look direction.
    const horiz = Math.cos(this.pitch), lift = Math.sin(this.pitch);
    const shop = this.walls ? undefined : interiorAt(p.x, p.z);
    this.room += ((shop || (!this.walls && inCentral(p.x, p.z)) ? 1 : 0) - this.room) * Math.min(1, dt * 4);
    const want = (this.distance + (Math.min(this.distance, INDOORS) - this.distance) * this.room) * (1 - 0.3 * this.paired);
    const ex = p.x - Math.sin(this.yaw) * horiz * want;
    const ez = p.z - Math.cos(this.yaw) * horiz * want;
    // Occlusion: find the first footprint between player and camera that is taller than the line there.
    let t = 1;
    // Most blocks are nowhere near the short camera boom. Reject those bounds before
    // constructing per-wall ray data, preserving the original order for every candidate.
    const x0 = Math.min(p.x, ex), x1 = Math.max(p.x, ex);
    const z0 = Math.min(p.z, ez), z1 = Math.max(p.z, ez);
    for (const w of localWalls(this.walls ?? this.occluders, p.x, p.z, want)) {
      if (w.x0 > x1 || w.x1 < x0 || w.z0 > z1 || w.z1 < z0) continue;
      const hit = firstWallHit(p.x, p.z, ex, ez, [w]);
      if (hit >= t) continue;
      const yAtHit = headY + lift * want * hit;
      if (yAtHit < roofOf(w)) t = hit;
    }
    // Awnings and the wall over a shop door: only in the way above their underside.
    if (!this.walls) for (const w of OVERHANGS) {
      if (w.x0 > x1 || w.x1 < x0 || w.z0 > z1 || w.z1 < z0) continue;
      const hit = firstWallHit(p.x, p.z, ex, ez, [w]);
      const yAtHit = headY + lift * want * hit;
      if (hit > 0 && hit < t && yAtHit > w.from - 0.15 && yAtHit < w.top) t = hit;
    }
    const wallDistance = t * want;
    // The zoom limits apply to the requested distance. Leave room to aim even at a very close wall.
    const target = wallDistance - Math.min(0.35, wallDistance / 2);
    // Pull in at once (never see through a wall), ease back out.
    this.shown = target < this.shown ? target : this.shown + (target - this.shown) * Math.min(1, dt * 3);
    const d = this.shown;
    // Over the shoulder: shift camera and look point together along the camera's right.
    this.shoulderShown += (this.shoulder - this.shoulderShown) * Math.min(1, dt * 8);
    const rx = -Math.cos(this.yaw) * this.shoulderShown, rz = Math.sin(this.yaw) * this.shoulderShown;
    if (this.aimAhead > 0) this.look.set(p.x + Math.sin(this.yaw) * this.aimAhead, headY, p.z + Math.cos(this.yaw) * this.aimAhead);
    else { this.look.x += rx; this.look.z += rz; }
    const x = p.x - Math.sin(this.yaw) * horiz * d + rx;
    const z = p.z - Math.cos(this.yaw) * horiz * d + rz;
    const over = this.walls ? undefined : interiorAt(x, z);
    const roof = !this.walls && inCentral(x, z) ? (z < 21.5 ? 3 : 3.48) : !over ? Infinity : z > over.room.z1 ? over.door.top - 0.15 : over.room.ceiling - 0.2;
    this.camera.position.set(x, Math.min(roof, Math.max(.5 + streetHeight(x, z), headY + lift * d)), z);
    if (this.shock > 0.01) {
      this.shaken += dt; this.shock *= Math.exp(-dt * 9);
      this.camera.position.y += Math.sin(this.shaken * 62) * 0.035 * this.shock;
      this.look.x += Math.sin(this.shaken * 47 + 1) * 0.03 * this.shock; this.look.z += Math.cos(this.shaken * 51) * 0.03 * this.shock;
    }
    this.camera.lookAt(this.look);
  }
}
