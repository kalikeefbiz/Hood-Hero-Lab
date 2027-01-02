// The player controller: walking, running, facing, collision and arrival at map anchors.
// Pure logic with no renderer, so it runs headless in tests and in a future host. The avatar,
// camera and touch input are separate and only read or feed this.
//
// What it does NOT do: decide whether an interaction is allowed or what it costs (Codex's
// engine), or move NPCs (Gemini's simulation).
import type { Gaze } from "./eyes";
import type { StreetAct } from "./streetPose";
import { anchorsAt, type AnchorKind, type CityAnchor } from "../anchors";
import { moveCircle, resolveCircle, MAP_SOLIDS, type Solids } from "./collision";
import { climbMove, jumpMove, leapMove, travelAt, vaultMove, type Move } from "./moves";
import { COVER_GAP, findCover, findCrossing, type Crossing, type Face } from "./traverse";

export type Motion = "idle" | "walk" | "run";

/** A jump, vault or climb in progress. */
export interface PlayerAction {
  readonly move: Move;
  /** Seconds in. */
  readonly t: number;
  /** The move's frame: the crossing point on the near face and the way across. Null: the body itself. */
  readonly over: Crossing | null;
}
/** Crouched against something solid. */
export interface PlayerCover {
  readonly id: string;
  /** Which side of the body it is on, by heading: 1 left, -1 right, 0 neither. */
  readonly side: 1 | -1 | 0;
  readonly gap: number;
  readonly top: number;
}

/** Something carried in both hands in front of the body, by its size in metres. */
export interface CarriedBox { readonly w: number; readonly h: number; readonly d: number }

/** Read-only view of the player for anyone else (UI, NPC simulation, gameplay host). */
export interface PlayerView {
  readonly x: number;
  readonly z: number;
  /** Radians about +Y; 0 faces +Z (south). Same convention as cityMap facing/rotY. */
  readonly heading: number;
  /** Ground speed, m/s. */
  readonly speed: number;
  readonly motion: Motion;
  /** Which way the body is moving when that isn't the way it faces (NPCs in a fight). */
  readonly travel?: number;
  /** Anchors the player is standing within, nearest first. */
  readonly nearby: readonly CityAnchor[];
  readonly action?: PlayerAction | null;
  readonly crouched?: boolean;
  readonly cover?: PlayerCover | null;
  readonly carrying?: CarriedBox | null;
  /** Sitting, eating, shopping in hand: people on the street (streetPose.ts). */
  readonly street?: StreetAct | null;
  /** What they are looking at (eyes.ts). */
  readonly eyes?: Gaze | null;
}

export interface ControllerOptions {
  x: number; z: number; heading: number;
  radius?: number;
  walkSpeed?: number;
  runSpeed?: number;
  solids?: Solids;
  /** Which anchors count for arrival. */
  arrivalKinds?: readonly AnchorKind[];
}

export interface MoveInput {
  /** Stick in camera space: x right, y forward. Length 0..1. Past `runAt` it runs. */
  x: number; y: number;
  /** Direction the camera looks along the ground (radians about +Y, same convention as heading). */
  cameraYaw: number;
  /** Force running (keyboard shift). */
  run?: boolean;
}

type Listener = (anchor: CityAnchor) => void;
/** Hips this far before the face when a running vault or a climb leaves the ground. */
const TAKEOFF = { vault: 0.74, climb: 0.5 };
/** Crouched walking tops out here (m/s); in cover, a little slower. */
const CROUCH_SPEED = 1.5, COVER_SPEED = 1.1;
/** With both hands full a run is a hurried walk (m/s). */
const CARRY_SPEED = 2.6;
const ease = (u: number) => { const c = Math.min(1, Math.max(0, u)); return c * c * (3 - 2 * c); };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class PlayerController implements PlayerView {
  x: number; z: number; heading: number;
  speed = 0;
  motion: Motion = "idle";
  nearby: CityAnchor[] = [];
  crouched = false;
  /** What the host has the player's hands doing: a fistfight (story/street.ts). */
  street: StreetAct | null = null;
  /** Set while both hands are full: no jumping, climbing or crouching, and no full run. */
  private load: CarriedBox | null = null;
  get carrying() { return this.load; }
  set carrying(box: CarriedBox | null) { this.load = box; if (box) this.stand(); }
  private act: { move: Move; t: number; over: Crossing | null; side: number; speed: number } | null = null;
  /** Running up to a fence before leaving the ground. */
  private runup: { over: Crossing; time: number } | null = null;
  private behind: Face | null = null;
  /** The leading hand alternates from one vault to the next. */
  private vaults = 0;

  /** Turned along the cover once; after that, standing still leaves the heading to combat's aim. */
  private settled = false;

  readonly radius: number;
  readonly walkSpeed: number;
  readonly runSpeed: number;
  /** Stick length at which walking becomes running. */
  readonly runAt = 0.82;
  solids: Solids;
  private kinds: readonly AnchorKind[];
  private arriveFns: Listener[] = [];
  private leaveFns: Listener[] = [];

  constructor(o: ControllerOptions) {
    this.radius = o.radius ?? 0.3;
    this.walkSpeed = o.walkSpeed ?? 1.6;
    this.runSpeed = o.runSpeed ?? 4.41;
    this.solids = o.solids ?? MAP_SOLIDS;
    this.kinds = o.arrivalKinds ?? ["place", "home", "storefront", "npc"];
    const p = resolveCircle(o.x, o.z, this.radius, this.solids);
    this.x = p.x; this.z = p.z; this.heading = o.heading;
    this.nearby = anchorsAt(this.x, this.z, this.kinds);
  }

  onArrive(fn: Listener) { this.arriveFns.push(fn); return () => this.arriveFns.splice(this.arriveFns.indexOf(fn), 1); }
  onLeave(fn: Listener) { this.leaveFns.push(fn); return () => this.leaveFns.splice(this.leaveFns.indexOf(fn), 1); }

  get action(): PlayerAction | null { return this.act; }
  /** Committed to a jump, vault or climb: steering waits until it lands. */
  get busy() { return Boolean(this.act || this.runup); }
  get cover(): PlayerCover | null {
    const f = this.behind;
    if (!f) return null;
    const left = Math.cos(this.heading) * f.nx - Math.sin(this.heading) * f.nz;
    return { id: f.id, side: Math.abs(left) < 0.75 ? 0 : left > 0 ? 1 : -1, gap: this.gapTo(f), top: f.top };
  }

  /** What the jump button would do right here: go over what's in front, or just jump. */
  crossing(): Crossing | null { return this.busy || this.load ? null : findCrossing(this.x, this.z, this.heading, this.radius, this.solids); }
  /** Cover the crouch button would take right here. */
  coverHere() { return findCover(this.x, this.z, this.solids); }

  /** Jump, or vault or climb what's in front. False while another move is still playing. */
  jump(): boolean {
    if (this.busy || this.load) return false;
    const over = this.crossing();
    this.stand();
    if (over) this.runup = { over, time: 0 };
    else this.act = { move: this.speed > 2 ? leapMove() : jumpMove(), t: 0, over: null, side: 0, speed: this.speed > 2 ? this.speed : 0 };
    return true;
  }

  crouch(on = !this.crouched): boolean {
    if (this.busy || (on && this.load)) return false;
    if (!on) { this.stand(); return true; }
    this.crouched = true;
    this.takeCover(this.coverHere());
    return true;
  }
  private stand() { this.crouched = false; this.behind = null; }

  private gapTo(f: Face) { return (f.x - this.x) * f.nx + (f.z - this.z) * f.nz; }
  private takeCover(f: Face | null) { this.behind = f; this.settled = false; }

  /** Go over the fence: the run-up, then the move's own path (moves.ts), clear of the thing it crosses. */
  private advanceMove(dt: number) {
    if (this.runup) {
      const { over: c } = this.runup;
      const yaw = Math.atan2(c.nx, c.nz), sideX = Math.cos(yaw), sideZ = -Math.sin(yaw);
      const along = (this.x - c.x) * c.nx + (this.z - c.z) * c.nz, side = (this.x - c.x) * sideX + (this.z - c.z) * sideZ;
      const takeoff = -TAKEOFF[c.kind];
      this.heading = wrap(this.heading + wrap(yaw - this.heading) * Math.min(1, dt * 12));
      this.runup.time += dt;
      const turned = Math.abs(wrap(yaw - this.heading)) < 0.35;
      if ((along >= takeoff - 0.02 && turned) || this.runup.time > 0.9) {
        const from = Math.min(-0.2, along);
        const move = c.kind === "vault" ? vaultMove(c.top, c.depth, from, this.speed, this.vaults++ % 2 === 1) : climbMove(c.top, c.depth, from);
        this.runup = null;
        this.act = { move, t: 0, over: c, side, speed: this.speed };
      } else {
        const pace = Math.max(this.speed, 2.2), step = Math.min(pace * dt, Math.max(0, takeoff - along));
        const slide = side * Math.min(1, dt * 6);
        const p = moveCircle(this.x, this.z, c.nx * step - sideX * slide, c.nz * step - sideZ * slide, this.radius, this.solids);
        this.speed = dt > 0 ? Math.hypot(p.x - this.x, p.z - this.z) / dt : this.speed;
        this.x = p.x; this.z = p.z;
        return;
      }
    }
    const a = this.act!;
    const left = Math.min(dt, a.move.duration - a.t); // the last frame only covers what's left of the move
    a.t += dt;
    const done = a.t >= a.move.duration;
    if (a.over) {
      const c = a.over, yaw = Math.atan2(c.nx, c.nz);
      const along = travelAt(a.move, a.t), side = a.side * (1 - ease(a.t / 0.25));
      const x = c.x + c.nx * along + Math.cos(yaw) * side, z = c.z + c.nz * along - Math.sin(yaw) * side;
      if (left > 1e-3) this.speed = Math.min(this.runSpeed, Math.hypot(x - this.x, z - this.z) / left);
      this.x = x; this.z = z;
      this.heading = wrap(this.heading + wrap(yaw - this.heading) * Math.min(1, dt * 14));
    } else if (a.speed > 0) {
      const step = a.speed * dt;
      const p = moveCircle(this.x, this.z, Math.sin(this.heading) * step, Math.cos(this.heading) * step, this.radius, this.solids);
      if (dt > 0) this.speed = Math.min(a.speed, Math.hypot(p.x - this.x, p.z - this.z) / dt);
      this.x = p.x; this.z = p.z;
    } else this.speed = 0;
    if (done) {
      this.act = null;
      const p = resolveCircle(this.x, this.z, this.radius, this.solids);
      this.x = p.x; this.z = p.z;
    }
  }

  /** Along the cover, facing the way you go; pull away from it to leave. */
  private advanceCover(dt: number, want: number, mag: number) {
    const f = this.behind!;
    const wx = Math.sin(want), wz = Math.cos(want);
    if (mag >= 0.3 && wx * f.nx + wz * f.nz < -0.6) { this.behind = null; return false; }
    const [a, b] = f.ends, len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
    const push = mag < 0.12 ? 0 : wx * ux + wz * uz;
    const target = Math.abs(push) < 0.25 ? 0 : COVER_SPEED * Math.min(1, mag / 0.6);
    this.speed += (target - this.speed) * Math.min(1, dt * 12);
    if (this.speed < 0.02 && target === 0) this.speed = 0;
    // On entry, face along whichever way is nearer to where you were looking.
    const facing = Math.sin(this.heading) * ux + Math.cos(this.heading) * uz;
    const dir = target > 0 ? Math.sign(push) : facing >= 0 ? 1 : -1;
    if (target > 0 || !this.settled) {
      const turn = wrap(Math.atan2(ux * dir, uz * dir) - this.heading);
      this.heading = wrap(this.heading + turn * Math.min(1, dt * 11));
      this.settled ||= Math.abs(turn) < 0.05;
    }
    const at = (this.x - a.x) * ux + (this.z - a.z) * uz;
    const next = Math.min(len - 0.2, Math.max(0.2, at + this.speed * dir * dt));
    const draw = (this.gapTo(f) - Math.max(COVER_GAP, this.radius + 0.02)) * Math.min(1, dt * 9);
    const p = moveCircle(this.x, this.z, ux * (next - at) + f.nx * draw, uz * (next - at) + f.nz * draw, this.radius, this.solids);
    if (dt > 0) this.speed = Math.min(this.speed, Math.abs((p.x - this.x) * ux + (p.z - this.z) * uz) / dt);
    this.x = p.x; this.z = p.z;
    return true;
  }

  /** Advance one frame. dt in seconds (clamp it; the host should never pass more than ~0.1). */
  update(dt: number, input: MoveInput) {
    if (this.busy) {
      this.advanceMove(dt);
      this.motion = this.speed < 0.15 ? "idle" : this.speed > (this.walkSpeed + this.runSpeed) / 2 ? "run" : "walk";
      this.updateNearby();
      return;
    }
    const mag = Math.min(1, Math.hypot(input.x, input.y));
    const wanted = wrap(input.cameraYaw - Math.atan2(input.x, input.y));
    if (this.behind && this.advanceCover(dt, wanted, mag)) {
      this.motion = this.speed < 0.15 ? "idle" : "walk";
      this.updateNearby();
      return;
    }
    const running = input.run || mag >= this.runAt;
    const target = mag < 0.12 ? 0 : this.crouched ? CROUCH_SPEED * Math.min(1, mag / 0.8)
      : running ? (this.load ? CARRY_SPEED : this.runSpeed) : this.walkSpeed * Math.min(1, mag / 0.6);

    // Ease speed: quick to start, a short slide to stop. Coming out of a run carries a little more
    // momentum (about 0.4 s instead of 0.2 s), which the avatar's run-out steps play over.
    const rate = target > this.speed ? 10 : this.speed > this.walkSpeed + 0.5 ? 7 : 14;
    this.speed += (target - this.speed) * Math.min(1, dt * rate);
    if (this.speed < 0.02 && target === 0) this.speed = 0;

    if (mag >= 0.12) {
      // Camera-relative: stick up walks the way the camera looks; stick right turns to its right.
      const turn = wrap(wanted - this.heading);
      this.heading = wrap(this.heading + turn * Math.min(1, dt * 12));
    }
    if (this.speed > 0) {
      const step = this.speed * dt;
      const p = moveCircle(this.x, this.z, Math.sin(this.heading) * step, Math.cos(this.heading) * step, this.radius, this.solids);
      // Report the speed actually achieved, so walking into a wall plays idle, not a treadmill.
      const moved = Math.hypot(p.x - this.x, p.z - this.z);
      this.x = p.x; this.z = p.z;
      if (dt > 0) this.speed = Math.min(this.speed, moved / dt);
    }
    // Crouch-walking into low cover settles against it.
    if (this.crouched && mag >= 0.3) {
      const f = findCover(this.x, this.z, this.solids, COVER_GAP + 0.1);
      if (f && Math.sin(wanted) * f.nx + Math.cos(wanted) * f.nz > 0.7) this.takeCover(f);
    }
    this.motion = this.speed < 0.15 ? "idle" : this.speed > (this.walkSpeed + this.runSpeed) / 2 ? "run" : "walk";
    this.updateNearby();
  }

  /** Place the player (spawn, or a save restored at a door). Not a gameplay teleport. */
  place(x: number, z: number, heading = this.heading) {
    const p = resolveCircle(x, z, this.radius, this.solids);
    this.x = p.x; this.z = p.z; this.heading = heading; this.speed = 0; this.motion = "idle";
    this.act = null; this.runup = null; this.stand();
    this.updateNearby();
  }

  private updateNearby() {
    const now = anchorsAt(this.x, this.z, this.kinds);
    const was = new Set(this.nearby.map((a) => a.id));
    const is = new Set(now.map((a) => a.id));
    const left = this.nearby.filter((a) => !is.has(a.id));
    this.nearby = now;
    for (const a of left) for (const fn of this.leaveFns) fn(a);
    for (const a of now) if (!was.has(a.id)) for (const fn of this.arriveFns) fn(a);
  }

  /** A frozen snapshot for consumers who must not mutate the controller. */
  view(): PlayerView {
    return Object.freeze({ x: this.x, z: this.z, heading: this.heading, speed: this.speed, motion: this.motion, nearby: [...this.nearby],
      action: this.act && { move: this.act.move, t: this.act.t, over: this.act.over }, crouched: this.crouched, cover: this.cover, carrying: this.load });
  }
}
