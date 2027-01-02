// Passersby: draws the unnamed people of Gemini's street simulation (src/sim/streetCrowd.ts, G6). The simulation says who
// is out, where they are and what they are doing; crowdLooks.ts picks a body and clothes for each; this file
// draws them and decides how many there can be, which follows what the phone manages. They have no name and are never in a save or a location's presence.
// Everyone with a name is drawn by living.ts.
import { brawl } from "./brawl";
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { StreetBall, StreetCrowdContext, StreetPerson, StreetPersonKind } from "../sim/streetTypes";
import { SEAT_HEIGHT, seatsNear } from "./benches";
import { dress, hoodAt } from "./crowdLooks";
import { AstraAvatar, castSpec } from "./player/astraAvatar";
import type { Motion } from "./player/controller";
import type { Doing } from "./player/streetGesture";
import { standing } from "./player/standing";
import type { StreetAct } from "./player/streetPose";
import { streetHeight } from "./centralMap";

export const CROWD_MIN = 8, CROWD_START = 20, CROWD_MAX = 60;
/** People off camera are only given a body this near, in metres: close enough to throw a shadow into the picture. */
const BESIDE = 14;
/** Two people drawn from the same file are kept this far apart when there is somebody else to use. */
const TWINS = 45;

/** How far back somebody's hips go as they sit down, in metres, and how fast they back up to the seat before that. */
const SIT_BACK = 0.42, BACK_UP = 0.62;
/** Acts where somebody faces one thing and moves another way. */
const FACING: ReadonlySet<string> = new Set(["backoff", "ball", "kick", "fists", "gun"]);
const LOW: ReadonlySet<string> = new Set(["dice", "duck"]);

export interface Body { x: number; z: number }
export interface Walker { id: string; kind: StreetPersonKind; avatar: AstraAvatar; file: string; look: number; x: number; z: number; heading: number; speed: number; act: StreetAct | null; seat: Perch | null; /** Backed up to the seat, 0 to 1. */ near: number; stepping: number; fresh: boolean; /** Which way they move when they aren't facing it. */ travel: number | null; low: boolean; /** Who they are walking or standing with. */ mate: string | null; /** The player is talking to them or fighting them. */ held: boolean; /** Where the simulation had them last. */ at: Body }
/** A bench, a step, a chess stool or a wall: how far they walk to it from where the simulation has them, and slide back as they sit. */
interface Perch { dx: number; dz: number; walk: number; facing: number; height: number; foot: number }
const PHONE: Doing = { kind: "phone" };
const BALL = new THREE.SphereGeometry(0.12, 14, 10), AXIS = new THREE.Vector3();
const RUBBER = new THREE.MeshStandardMaterial({ color: "#b5561f", roughness: 0.8 }), LEATHER = new THREE.MeshStandardMaterial({ color: "#e6e3da", roughness: 0.55 });
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** `step`: the street simulation (LivingBlockSim.stepStreetCrowd). `fixed`: a set number of people, or null to follow the phone. */
export function startCrowd(
  scene: THREE.Scene, loader: GLTFLoader, url: (p: string) => string,
  step: (dt: number, at: StreetCrowdContext) => readonly StreetPerson[], fixed: number | null = null,
  /** Balls in play (StreetCrowdSim.getBalls). */
  balls: () => readonly StreetBall[] = () => [],
  /** Whoever the player has hold of (StreetCrowdSim.hold). */
  held: (id: string) => boolean = () => false,
) {
  /** Those with a body, by their id on the street. */
  const drawn = new Map<string, Walker>(), walkers: Walker[] = [];
  let want = fixed ?? CROWD_START, frame = 1 / 60, judge = 4, clock = 0;

  function enter(p: StreetPerson): Walker {
    const taken = new Set<string>();
    for (const w of drawn.values()) if (Math.hypot(w.x - p.x, w.z - p.z) < TWINS) taken.add(w.file);
    const { file, body, tints } = dress(p.kind, p.look, hoodAt(p.x, p.z), taken);
    const avatar = new AstraAvatar(castSpec(file, body, { tints, stand: p.look }), loader, url);
    avatar.root.name = "passerby";
    avatar.ready.catch(() => {});
    scene.add(avatar.root);
    avatar.place();
    const w = { id: p.id, kind: p.kind, avatar, file, look: p.look, x: p.x, z: p.z, heading: p.heading, speed: p.speed, act: null, seat: null, near: 0, stepping: 0, fresh: true, travel: null, low: false, mate: null, held: false, at: { x: p.x, z: p.z } };
    drawn.set(p.id, w);
    return w;
  }
  /** Somebody went down: their body is the city's now (living.ts) and not one of the street's people. */
  function handOver(id: string) { const w = drawn.get(id) ?? null; drawn.delete(id); return w; }
  function leave(id: string) { drawn.get(id)!.avatar.dispose(); drawn.delete(id); }

  /** Where they are to sit or lean, if anywhere. */
  function perch(p: StreetPerson): Perch | null {
    if (p.speed >= 0.1) return null;
    const own = p.act?.seat, bench = !own && p.doing === "sit" ? seatsNear(p.x, p.z, 0.3)[0] : undefined, s = own ?? bench;
    if (!s) return null;
    const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz) || 1, height = own ? own.height : SEAT_HEIGHT;
    // Straight back onto a seat; a wall is walked up to, and so is a stool that is come at from the side.
    const behind = -(dx * Math.sin(s.facing) + dz * Math.cos(s.facing)) / d > 0.7;
    return { dx, dz, walk: height > 0 && behind ? Math.max(0, 1 - SIT_BACK / d) : 1, facing: s.facing, height, foot: own?.foot ?? 0 };
  }
  /** The hands of somebody the simulation says nothing more about: now and then a phone, and on their feet whatever standing around brings. */
  const idle = (p: StreetPerson): Doing | null => {
    if (p.speed < 0.1 && p.doing !== "sit") {
      const mate = p.withIds?.map((id) => drawn.get(id)).find((o) => o && o.speed < 0.1 && Math.hypot(o.x - p.x, o.z - p.z) < 2.4);
      return standing(p.look, clock, { mate: mate?.look ?? null, officer: p.kind === "police" });
    }
    return (p.doing === "walk" && p.speed > 0.1 && p.speed < 1.7 && p.look % 13 === 0) || (p.doing === "sit" && p.look % 4 === 0) ? PHONE : null;
  };

  /** What they are doing, for the body to show. On a seat they are drawn back from where the simulation has them. */
  function perform(w: Walker, p: StreetPerson, dt: number) {
    const to = perch(p);
    // They turn round before they sit down.
    const down = to !== null && Math.abs(turnTo(w.heading, to.facing)) < 0.35;
    // Someone already sitting when they come into view is simply sitting.
    if (down && !w.seat && w.fresh) w.near = 1;
    w.fresh = false;
    if (down && (!w.seat || w.near <= 0)) w.seat = to;
    const hold = p.doing === "eat" ? "food" : p.doing === "carry" ? "bag" : null, browse = p.doing === "browse";
    const back = w.avatar.seated, was = w.near, walk = w.seat ? Math.hypot(w.seat.dx, w.seat.dz) * w.seat.walk : 1;
    // A step back to the seat, then down; up again, then a step away from it. So the feet never slide.
    const pace = (dt * BACK_UP) / Math.max(0.2, walk);
    if (down) w.near = Math.min(1, w.near + pace);
    else if (back <= 0 || p.speed > 1.5) w.near = Math.max(0, w.near - pace * (p.speed > 1.5 ? 3 : 1));
    w.stepping = dt > 0 ? ((w.near - was) * walk) / dt : 0;
    const there = down && w.near >= 1, sitting = there && w.seat!.height > 0;
    const gun = p.act?.kind === "gun";
    w.avatar.setWeaponDrawn(gun);
    w.avatar.setCombatPose(gun ? "aim" : "none");
    let does: Doing | null = gun ? null : p.act ?? (hold || browse ? null : idle(p));
    if (does && ((does.kind === "lean" && !there) || (does.kind === "chess" && !sitting))) does = null;
    if (does && (does.kind === "ball" && (does.has || does.shot !== undefined))) {
      const b = balls().reduce<StreetBall | null>((n, o) => (!n || Math.hypot(o.x - p.x, o.z - p.z) < Math.hypot(n.x - p.x, n.z - p.z) ? o : n), null);
      if (b) {
        const dx = b.x - p.x, dz = b.z - p.z, sin = Math.sin(w.heading), cos = Math.cos(w.heading);
        does = { kind: does.kind, has: does.has, shot: does.shot, ball: { left: dx * cos - dz * sin, up: b.y, ahead: dx * sin + dz * cos } };
      }
    }
    w.low = does !== null && LOW.has(does.kind);
    w.act = sitting || hold || browse || does ? { seat: sitting ? w.seat!.height : null, foot: w.seat?.foot, hold, browse, does, look: p.look } : null;
    if (!w.seat || (!down && w.near <= 0)) { w.seat = null; return; }
    const by = w.near * w.seat.walk + back * (1 - w.seat.walk);
    w.x += w.seat.dx * by; w.z += w.seat.dz * by;
  }

  const shown = new Map<string, THREE.Mesh>();
  function drawBalls() {
    const now = balls();
    for (const b of now) {
      let m = shown.get(b.id);
      if (!m) {
        m = new THREE.Mesh(BALL, b.kind === "ball" ? RUBBER : LEATHER);
        m.name = "street ball"; m.castShadow = true;
        if (b.kind === "kick") m.scale.setScalar(0.92);
        scene.add(m); shown.set(b.id, m);
      }
      const y = b.y + streetHeight(b.x, b.z), dx = b.x - m.position.x, dz = b.z - m.position.z;
      // It rolls the way it goes.
      m.rotateOnWorldAxis(AXIS.set(dz, 0, -dx).normalize(), Math.min(0.6, Math.hypot(dx, dz) / 0.12));
      m.position.set(b.x, y, b.z);
    }
    for (const [id, m] of shown) if (!now.some((b) => b.id === id)) { m.removeFromParent(); shown.delete(id); }
  }

  /** More people while the phone, fewer when it doesn't. Slow to add, quick to give back. */
  function adapt(dt: number) {
    if (fixed !== null || dt <= 0) return;
    frame += (dt - frame) * 0.04;
    judge -= dt;
    if (judge > 0) return;
    judge = 2;
    // A phone in Low Power Mode draws 30 frames however little there is to do: that is not a reason to empty the street.
    if (frame > 1 / 26) want = Math.max(CROWD_MIN, want - 4);
    else if (frame < 1 / 52) want = Math.min(CROWD_MAX, want + 2);
  }

  const out = new Set<string>(), brawling = new Set<string>();
  let calm = false;
  return {
    /** Everyone with a body this frame. */
    walkers,
    get want() { return want; },
    /** An officer has them apart: hands down, backing off. */
    set calm(on: boolean) { calm = on; },
    /** `people`: anyone on the street the simulation doesn't have. The simulation thins the street out by the hour. */
    update(dt: number, player: Body, people: readonly Body[], seen: (x: number, z: number) => boolean, hourOfDay: number, danger: Body | null) {
      adapt(dt);
      clock += dt;
      out.clear(); walkers.length = 0;
      const walkersBy = step(dt, { player, seen, targetCount: fixed ?? want, hourOfDay, danger, extraBodies: people });
      for (const p of walkersBy) {
        out.add(p.id);
        let w = drawn.get(p.id);
        if (w && w.look !== p.look) { leave(p.id); w = undefined; }
        if (!w) {
          if (!seen(p.x, p.z) && Math.hypot(p.x - player.x, p.z - player.z) > BESIDE) continue;
          w = enter(p);
        }
        const mx = p.x - w.at.x, mz = p.z - w.at.z;
        w.travel = p.act && FACING.has(p.act.kind) && p.speed > 0.1 && Math.hypot(mx, mz) > 1e-4 ? Math.atan2(mx, mz) : null;
        w.at.x = p.x; w.at.z = p.z;
        w.x = p.x; w.z = p.z; w.speed = p.speed;
        // A fight the police have a call about has no moves of its own yet.
        if (p.strike !== undefined && (brawling.has(p.id) || p.act?.kind !== "fists")) {
          const other = walkersBy.find((o) => o.id !== p.id && o.strike !== undefined && Math.hypot(o.x - p.x, o.z - p.z) < 3);
          p.act = calm ? { kind: "backoff" } : { kind: "fists", fist: brawl(clock, p.strike, other ? Math.hypot(other.x - p.x, other.z - p.z) : 1.05) };
          brawling.add(p.id);
        } else if (brawling.delete(p.id) && p.strike === undefined) p.act = undefined;
        w.mate = p.withIds?.[0] ?? null;
        w.held = held(p.id) || brawling.has(p.id);
        w.heading += turnTo(w.heading, p.heading) * (dt > 0 ? 1 - Math.exp(-dt * 12) : 1);
        perform(w, p, dt);
        walkers.push(w);
      }
      for (const id of drawn.keys()) if (!out.has(id)) leave(id);
      drawBalls();
    },
    handOver,
    view(w: Walker) {
      if (w.stepping && w.seat && w.speed < 0.1) {
        const { dx, dz } = w.seat, way = Math.atan2(dx, dz) + (w.stepping > 0 ? 0 : Math.PI);
        return { x: w.x, z: w.z, heading: w.heading, speed: Math.abs(w.stepping), motion: "walk" as Motion, nearby: [], street: w.act, travel: way };
      }
      const motion: Motion = w.speed > 2.2 ? "run" : w.speed > 0.1 ? "walk" : "idle";
      return { x: w.x, z: w.z, heading: w.heading, speed: w.speed, motion, nearby: [], street: w.act, crouched: w.low, ...(w.travel !== null ? { travel: w.travel } : {}) };
    },
    dispose() { for (const id of drawn.keys()) leave(id); walkers.length = 0; for (const m of shown.values()) m.removeFromParent(); shown.clear(); },
  };
}
