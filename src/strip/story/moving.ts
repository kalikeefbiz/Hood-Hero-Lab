// Season 1, Week 1, Day 2 in the walkable city: Flacco walks you down the block to his Uncle Jaybo's, and the two
// of you load his truck by hand. This is where things are and how they are handled; what breaks, what it
// costs and what he pays is systems/MovingJob.ts, through the session.
import * as THREE from "three";
import { flaccoWork } from "../../systems/StreetLife";
import { FLACCO_SHARE, MOVING_ITEMS, breaks, movePaid, moveUnderway, movingItem, movingPay, truckLoaded, uncVerdict, brokenCount, type Handling, type MovingItemId } from "../../systems/MovingJob";
import { streetHeight } from "../centralMap";
import { WALLS } from "../cityMap";
import type { startLiving } from "../living";
import { el } from "../placePanel";
import { firstWallHit } from "../player/collision";
import type { PreviewSession } from "../previewSession";
import { uiRoot } from "../uiRoot";
import type { startWalk } from "../walk";
import { LOOKS, TRUCK, movingProps } from "./movingProps";
import { routeBetween, type Point } from "./route";

interface Host { session: PreviewSession; scene: THREE.Scene; living: ReturnType<typeof startLiving>; walk: ReturnType<typeof startWalk> }

/** ?sandbox&move starts by Flacco at the Lot. */
export const MOVE_START = { x: 100.5, z: 257, heading: Math.PI / 2 };
/** The truck's open back at the kerb of Back Street Blvd, and where you stand to load it. */
const BACK: Point = { x: 128, z: 254.05 }, LOADING: Point = { x: 127.1, z: 254.05 };
/** His front gate, and the way out through it. */
const GATE: Point = { x: 126, z: 258.7 }, KERB: Point = { x: 126.1, z: 256.6 };
const UNC_AT: Point = { x: 129.2, z: 256.5 }, YARD: Point = { x: 124.4, z: 260 };
/** Where he lives now. */
const UNC_DOWNTOWN = { x: 129, z: 89.4, heading: 0 };
const UNC = "flacco-unc", UNC_NAME = "Uncle Jaybo";
/** Built this close, taken down this far. */
const NEAR = 95, GONE = 130;
const REACH = 1.45, LOAD_REACH = 1.9, THROW = 3.4, AIMED = 5.6;
const WALK = 1.5, JOG = 2.6;

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const away = (from: Point, to: Point) => Math.atan2(to.x - from.x, to.z - from.z);
const turned = (from: number, to: number, most: number) => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, d));
};

// ---------------------------------------------------------------- what they say
const SAY = {
  hello: ["“You must be the one Flacco be talking about. Call me Jay. Everything in the yard goes in the truck. Read the boxes.”"],
  nice: ["“There you go. Just like that.”", "“See, Flacco? That’s how you carry something.”", "“Somebody raised you right.”"],
  careful: ["“That’s older than you are. Thank you.”", "“Easy. Easy. Good.”"],
  soft: ["“It’s a bag. Throw it. I don’t care.”", "“Two points.”"],
  lucky: ["“Hey! I got neighbors watching. Set it down.”", "“It ain’t broke, but I heard that.”"],
  broke: ["“You hear that? That’s ten dollars. Each.”", "“That said FRAGILE. You can read, right?”", "“Lord. That’s coming out both y’all pay.”"],
  dropped: ["“Off the ground! Come on, now.”", "“That’s ten off you and ten off Flacco.”"],
  dropSoft: ["“You missed a whole truck.”", "“Pick that up before it rains.”"],
  flaccoMad: ["“Bro. That’s my money too.”", "“You just cost me ten dollars, bro.”"],
  flaccoDone: ["“That’s my half. The rest is you, bro.”"],
  loaded: ["“That’s everything. Come get your money.”"],
  wander: ["“Where you going with my stuff?”"],
  downtown: ["“Look who’s Downtown. Elevator, doorman, everything. Tell Flacco come see me.”"],
};
type Line = keyof typeof SAY;

interface Thing {
  id: MovingItemId; mesh: THREE.Mesh; home: Point; at: "ground" | "hands" | "flacco" | "air" | "truck";
  /** On its way somewhere. */
  move: { t: number; time: number; from: THREE.Vector3; to: THREE.Vector3; turn: THREE.Quaternion; toTurn: THREE.Quaternion; arc: number; spin: number; done?: () => void } | null;
}

export function mountMoving({ session, scene, living, walk }: Host) {
  let set: ReturnType<typeof build> | null = null;
  let caption: HTMLElement | null = null;
  const turns: Partial<Record<Line, number>> = {};
  function say(who: string, line: Line | string) {
    const lines = SAY[line as Line];
    const text = lines ? lines[(turns[line as Line] = (turns[line as Line] ?? -1) + 1) % lines.length] : line;
    caption?.remove();
    const n = (caption = el("div", "story-say"));
    n.setAttribute("role", "status");
    n.append(el("strong", "", who), el("span", "", text));
    n.addEventListener("animationend", () => { n.remove(); if (caption === n) caption = null; });
    uiRoot().append(n);
  }

  function build() {
    const props = movingProps(), root = new THREE.Group();
    root.name = "moving-job";
    props.truck.position.set(BACK.x, 0, BACK.z);
    root.add(props.truck, props.bits);
    scene.add(root);
    let truckAt = 0;
    const obstacle = () => ({ id: "moving-truck", top: TRUCK.top, x0: BACK.x + truckAt - 0.05, x1: BACK.x + truckAt + TRUCK.length, z0: BACK.z - TRUCK.half, z1: BACK.z + TRUCK.half });
    walk.api.setObstacles("moving", [obstacle()]);

    // ------------------------------------------------------------ his things
    const items = session.state.streetLife?.move?.items ?? {};
    const things: Thing[] = MOVING_ITEMS.map(({ id }, i) => {
      const mesh = props.item(id), home = { x: 121.9 + (i % 4) * 0.98, z: 259.6 + Math.floor(i / 4) * 0.72 };
      root.add(mesh);
      const t: Thing = { id, mesh, home, at: "ground", move: null };
      putDown(t, home, (i * 1.7) % 0.6 - 0.3);
      if (items[id]?.broken) crush(t);
      return t;
    });
    const find = (id: string) => things.find((t) => t.id === id)!;
    // Four rows from the front wall back: one left, one right, one on top of whichever is better to stand on.
    const taken: Thing[] = [];
    function slot(t: Thing, crooked: boolean) {
      const n = taken.push(t) - 1, row = Math.floor(n / 3), look = LOOKS[t.id], third = n % 3 === 2;
      const flat = (i: number) => ["box", "tools"].includes(LOOKS[taken[i].id].look) ? 2 : LOOKS[taken[i].id].look === "bag" ? 1 : 0;
      const under = third ? (flat(n - 2) >= flat(n - 1) ? n - 2 : n - 1) : null;
      const x = TRUCK.cargo - 0.5 - row * 0.98, z = (under ?? n) % 3 === 0 ? -0.53 : 0.53;
      const pair = under === null ? 0 : LOOKS[taken[under].id].h;
      const seed = Math.sin(n * 12.9) * 0.5;
      return {
        to: new THREE.Vector3(BACK.x + x + (crooked ? seed * 0.2 : 0), TRUCK.floor + pair + look.h / 2 + (crooked ? 0.05 : 0), BACK.z + z),
        turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(crooked ? 0.22 : 0, -Math.PI / 2 + (crooked ? seed * 1.6 : 0), crooked ? seed * 0.4 : 0)),
      };
    }
    for (const id of Object.keys(items)) if (items[id].loadedBy) {
      const t = find(id), s = slot(t, false);
      t.at = "truck"; t.mesh.position.copy(s.to); t.mesh.quaternion.copy(s.turn);
    }
    function putDown(t: Thing, p: Point, turn: number) {
      t.at = "ground";
      root.add(t.mesh);
      t.mesh.position.set(p.x, streetHeight(p.x, p.z) + LOOKS[t.id].h / 2, p.z);
      t.mesh.rotation.set(0, turn, 0);
      if (!t.mesh.userData.crushed) t.mesh.scale.setScalar(1);
    }
    /** Broken shows: caved in and leaning. */
    function crush(t: Thing) { t.mesh.userData.crushed = true; t.mesh.scale.set(1.05, 0.8, 1.05); }
    function send(t: Thing, to: THREE.Vector3, toTurn: THREE.Quaternion, time: number, arc: number, spin: number, done?: () => void) {
      root.attach(t.mesh);
      t.at = "air";
      t.move = { t: 0, time, from: t.mesh.position.clone(), to, turn: t.mesh.quaternion.clone(), toTurn, arc, spin, done };
    }

    const flying = Array.from({ length: props.bits.instanceMatrix.count }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3() }));
    let bitsFor = 0;
    function shatter(t: Thing) {
      (props.bits.material as THREE.MeshStandardMaterial).color.set(t.id === "tv" ? "#30353c" : t.id === "lamp" ? "#e6d3a6" : t.id === "records" ? "#17181a" : "#e8ecef");
      for (const f of flying) {
        f.p.copy(t.mesh.position);
        f.v.set((Math.random() - 0.5) * 3.4, 1 + Math.random() * 2.4, (Math.random() - 0.5) * 3.4);
      }
      bitsFor = 1.6;
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    function moveBits(dt: number) {
      props.bits.count = bitsFor > 0 ? flying.length : 0;
      if (bitsFor <= 0) return;
      bitsFor -= dt;
      flying.forEach((f, i) => {
        f.v.y -= 9.8 * dt;
        f.p.addScaledVector(f.v, dt);
        const floor = streetHeight(f.p.x, f.p.z) + 0.03;
        if (f.p.y < floor) { f.p.y = floor; f.v.set(f.v.x * 0.4, Math.abs(f.v.y) * 0.25, f.v.z * 0.4); }
        q.setFromEuler(e.set(i + f.p.x * 5, i * 2, f.p.z * 5));
        props.bits.setMatrixAt(i, m4.compose(f.p, q, one));
      });
      props.bits.instanceMatrix.needsUpdate = true;
    }

    /** It has landed, or been set down in the truck: tell the engine, and hear about it. */
    function handled(t: Thing, by: "player" | "flacco", how: Handling) {
      const broke = session.handleMovingItem(t.id, by, how), tough = movingItem(t.id)!.tough;
      if (broke) { crush(t); shatter(t); if (how === "ground") t.mesh.position.y = streetHeight(t.mesh.position.x, t.mesh.position.z) + LOOKS[t.id].h * 0.4; }
      if (by === "flacco") return;
      if (broke) {
        say(UNC_NAME, how === "ground" ? "dropped" : "broke");
        if (brokenCount(session.state) % 2 === 0) after(2.6, () => say("Flacco", "flaccoMad"));
      } else if (how === "ground") say(UNC_NAME, "dropSoft");
      else if (how === "tossed") say(UNC_NAME, breaks(tough, "ground") ? "lucky" : "soft");
      else if (tough === "fragile") say(UNC_NAME, "careful");
      else if (taken.length % 2 === 1) say(UNC_NAME, "nice");
      if (truckLoaded(session.state)) after(2.4, () => say(UNC_NAME, "loaded"));
    }
    const later: { in: number; run: () => void }[] = [];
    const after = (seconds: number, run: () => void) => { later.push({ in: seconds, run }); };

    // ------------------------------------------------------------ the player's hands
    let holding: Thing | null = null;
    const me = () => walk.api.player();
    const nearestThing = () => {
      const p = me();
      // Reach is measured a little in front of the body, so facing something picks it over what's behind.
      const f = { x: p.x + Math.sin(p.heading) * 0.35, z: p.z + Math.cos(p.heading) * 0.35 };
      return things.filter((t) => t.at === "ground").map((t) => ({ t, d: dist(f, t.mesh.position) })).sort((a, b) => a.d - b.d)[0];
    };
    function grab(t: Thing) {
      holding = t; t.at = "hands";
      t.mesh.position.set(0, 0, 0); t.mesh.rotation.set(0, 0, 0);
      walk.api.carry(LOOKS[t.id], t.mesh);
    }
    function letGo() { const t = holding!; root.attach(t.mesh); walk.api.carry(null); holding = null; return t; }
    function load() {
      const t = letGo(), s = slot(t, false);
      send(t, s.to, s.turn, 0.55, 0.12, 0, () => { t.at = "truck"; handled(t, "player", "placed"); });
    }
    function setDown() {
      const p = me(), t = letGo();
      const reach = clearTo(p, p.heading, 0.75);
      const to = { x: p.x + Math.sin(p.heading) * reach, z: p.z + Math.cos(p.heading) * reach };
      send(t, new THREE.Vector3(to.x, streetHeight(to.x, to.z) + LOOKS[t.id].h / 2, to.z), new THREE.Quaternion().setFromAxisAngle(up, p.heading), 0.3, 0, 0, () => { t.at = "ground"; });
    }
    /** How far something can go that way before a wall or the truck. */
    function clearTo(p: Point, heading: number, far: number) {
      const to = { x: p.x + Math.sin(heading) * far, z: p.z + Math.cos(heading) * far };
      const hit = firstWallHit(p.x, p.z, to.x, to.z, [...WALLS, obstacle()]);
      return hit === 1 ? far : Math.max(0.15, hit * far - 0.4);
    }
    function toss() {
      const p = me(), t = letGo(), dx = Math.sin(p.heading), dz = Math.cos(p.heading);
      // Near enough and roughly at the open back, it goes in.
      const run = dx > 0.25 && p.x < BACK.x ? (BACK.x + 0.4 - p.x) / dx : Infinity;
      const across = p.z + dz * run - BACK.z;
      if (run < AIMED && Math.abs(across) < TRUCK.half + 0.35) {
        const s = slot(t, true);
        send(t, s.to, s.turn, 0.35 + run * 0.07, 0.75, breaks(movingItem(t.id)!.tough, "ground") ? 0.6 : 2.5, () => { t.at = "truck"; handled(t, "player", "tossed"); });
        return;
      }
      const far = clearTo(p, p.heading, THROW), to = { x: p.x + dx * far, z: p.z + dz * far };
      send(t, new THREE.Vector3(to.x, streetHeight(to.x, to.z) + LOOKS[t.id].h / 2, to.z), new THREE.Quaternion().setFromAxisAngle(up, p.heading + 0.7), 0.6, 0.9, 1.5, () => { t.at = "ground"; handled(t, "player", "ground"); });
    }
    walk.api.setTask({
      prompt() {
        if (leaving) return null;
        const p = me();
        if (holding) return atTruck(p) ? { text: "Load it", act: load } : "nothing";
        if (truckLoaded(session.state) && dist(p, UNC_AT) < 2.4) return { text: `Get paid · $${movingPay(session.state)}`, act: getPaid };
        const near = moveUnderway(session.state) ? nearestThing() : undefined;
        return near && near.d < REACH ? { text: `Grab · ${movingItem(near.t.id)!.name}`, act: () => grab(near.t) } : null;
      },
      hands: () => (holding ? { jump: { text: "Toss", act: toss }, crouch: { text: "Set down", act: setDown } } : null),
    });
    const atTruck = (p: Point) => p.x < BACK.x + 0.3 && dist(p, LOADING) < LOAD_REACH;

    // ------------------------------------------------------------ Flacco
    const flacco = { x: 0, z: 0, heading: 0, speed: 0, way: [] as Point[], doing: "off" as "off" | "leading" | "waiting" | "working" | "done", wait: 0, has: null as Thing | null, wants: null as Thing | null };
    const flaccoLoaded = () => Object.values(session.state.streetLife?.move?.items ?? {}).filter((i) => i.loadedBy === "flacco").length;
    function startFlacco() {
      const n = living.sim.getNpc("flacco"), begun = things.some((t) => t.at === "truck");
      if (!n || begun || dist(n, GATE) > 70) Object.assign(flacco, YARD, { heading: 0, doing: "waiting" });
      else Object.assign(flacco, { x: n.x, z: n.z, heading: n.facing, doing: "leading", way: [...(routeBetween(n, KERB)?.points.slice(1) ?? [KERB]), GATE, { x: 125.7, z: 260.2 }] });
    }
    /** True once there. */
    function step(dt: number, pace: number) {
      const to = flacco.way[0];
      if (!to) { flacco.speed = 0; return true; }
      const d = dist(flacco, to), go = Math.min(d, pace * dt);
      flacco.heading = turned(flacco.heading, away(flacco, to), dt * 7);
      if (d > 1e-4) { flacco.x += ((to.x - flacco.x) / d) * go; flacco.z += ((to.z - flacco.z) / d) * go; }
      flacco.speed = pace;
      if (d - go < 0.05) flacco.way.shift();
      return !flacco.way.length;
    }
    /** From where he is, in or out of the yard, to a place that may be on the other side of the fence. */
    const wayTo = (to: Point) => (flacco.z > GATE.z) !== (to.z > GATE.z) ? (to.z > GATE.z ? [KERB, GATE, to] : [GATE, KERB, to]) : [to];
    const SIDE: Point = { x: 127.2, z: 253.45 };
    function moveFlacco(dt: number) {
      const p = me();
      if (flacco.doing === "off") startFlacco();
      if (flacco.doing === "leading") {
        // He waits when you fall behind.
        const behind = dist(p, flacco) > 7 && dist(p, GATE) > dist(flacco, GATE);
        if (behind) { flacco.speed = 0; flacco.heading = turned(flacco.heading, away(flacco, p), dt * 5); }
        else if (step(dt, dist(p, flacco) > 3.5 || p.speed < 2 ? WALK : JOG)) flacco.doing = "waiting";
      } else if (flacco.doing === "waiting") {
        flacco.speed = 0;
        flacco.heading = turned(flacco.heading, away(flacco, p), dt * 5);
        if (dist(p, GATE) < 9) flacco.doing = "working";
      } else if (flacco.doing === "working") {
        if (flacco.wait > 0) { flacco.wait -= dt; flacco.speed = 0; }
        else if (flacco.has) {
          if (step(dt, WALK)) {
            const t = flacco.has;
            flacco.has = null; flacco.wait = 0.9; flacco.heading = Math.PI / 2;
            const s = slot(t, false);
            // Thrown or not, a bag is a bag; everything else he sets down.
            const soft = movingItem(t.id)!.tough === "soft";
            send(t, s.to, s.turn, 0.55, soft ? 0.5 : 0.12, 0, () => { t.at = "truck"; handled(t, "flacco", soft ? "tossed" : "placed"); });
          }
        } else if (flacco.wants && flacco.wants.at === "ground") {
          if (step(dt, WALK + 0.3)) {
            const t = flacco.wants;
            flacco.wants = null; flacco.has = t; t.at = "flacco"; flacco.wait = 0.5;
            t.mesh.position.set(0, 0, 0); t.mesh.rotation.set(0, 0, 0);
            flacco.way = wayTo(SIDE);
          }
        } else {
          const last = things.filter((t) => t.at === "ground").sort((a, b) => dist(b.mesh.position, p) - dist(a.mesh.position, p))[0];
          if (!last || flaccoLoaded() >= FLACCO_SHARE) {
            flacco.doing = "done"; flacco.way = wayTo({ x: 124.7, z: 256.3 });
            if (last) say("Flacco", "flaccoDone");
          } else {
            flacco.wants = last;
            const at = last.mesh.position, d = Math.max(0.01, dist(flacco, at));
            const stand = d < 0.5 ? { x: flacco.x, z: flacco.z } : { x: at.x + ((flacco.x - at.x) / d) * 0.45, z: at.z + ((flacco.z - at.z) / d) * 0.45 };
            flacco.way = wayTo(stand);
          }
        }
      } else if (step(dt, WALK)) flacco.heading = turned(flacco.heading, away(flacco, p), dt * 5);
      if (flacco.has) {
        const hands = living.handsOf("flacco"), mesh = flacco.has.mesh;
        if (hands) { if (mesh.parent !== hands) { hands.add(mesh); mesh.position.set(0, 0, 0); mesh.rotation.set(0, 0, 0); } }
        else { if (mesh.parent !== root) root.add(mesh); mesh.position.set(flacco.x, 1, flacco.z); }
      }
      living.stage("flacco", { x: flacco.x, z: flacco.z, heading: flacco.heading, speed: flacco.speed, carrying: flacco.has ? LOOKS[flacco.has.id] : null });
    }

    // ------------------------------------------------------------ his uncle, and leaving
    const unc = { ...UNC_AT, heading: Math.PI, speed: 0 };
    let greeted = things.some((t) => t.at === "truck"), leaving: { t: number; speed: number } | null = null;
    function getPaid() {
      const verdict = uncVerdict(brokenCount(session.state));
      if (session.payForMove()) return;
      say(UNC_NAME, verdict);
      leaving = { t: 0, speed: 0 };
      living.stage("flacco", null);
    }
    const CAB: Point = { x: BACK.x + TRUCK.length - 1.6, z: BACK.z + TRUCK.half + 0.75 };
    function moveUnc(dt: number) {
      const p = me();
      if (!leaving) {
        unc.speed = 0;
        if (dist(p, unc) < 12) unc.heading = turned(unc.heading, away(unc, p), dt * 3);
        if (!greeted && moveUnderway(session.state) && dist(p, GATE) < 7) { greeted = true; say(UNC_NAME, "hello"); }
      } else {
        leaving.t += dt;
        props.door.visible = true;
        props.door.scale.y = Math.min(1, Math.max(0.01, leaving.t / 0.9));
        const d = dist(unc, CAB);
        if (leaving.t < 2.5) return living.stage(UNC, { ...unc, speed: 0, name: UNC_NAME });
        if (d > 0.1 && truckAt === 0) {
          const go = Math.min(d, 1.3 * dt);
          unc.heading = turned(unc.heading, away(unc, CAB), dt * 6); unc.speed = 1.3;
          unc.x += ((CAB.x - unc.x) / d) * go; unc.z += ((CAB.z - unc.z) / d) * go;
        } else {
          living.stage(UNC, null);
          // Never through somebody: he waits for you to get out of the road.
          const nose = BACK.x + truckAt + TRUCK.length;
          const inTheWay = p.x > BACK.x + truckAt && p.x < nose + 7 && Math.abs(p.z - BACK.z) < TRUCK.half + 0.5;
          leaving.speed = inTheWay ? 0 : Math.min(11, leaving.speed + dt * 2.6);
          truckAt += leaving.speed * dt;
          props.truck.position.x = BACK.x + truckAt;
          for (const t of things) t.mesh.visible = false; // behind the shut door
          walk.api.setObstacles("moving", [obstacle()]);
          return;
        }
      }
      living.stage(UNC, { ...unc, name: UNC_NAME });
    }

    const up = new THREE.Vector3(0, 1, 0), spinning = new THREE.Quaternion();
    function moveThings(dt: number) {
      for (const t of things) {
        const m = t.move;
        if (!m) continue;
        m.t = Math.min(1, m.t + dt / m.time);
        t.mesh.position.lerpVectors(m.from, m.to, m.t);
        t.mesh.position.y += 4 * m.arc * m.t * (1 - m.t);
        t.mesh.quaternion.slerpQuaternions(m.turn, m.toTurn, m.t);
        if (m.spin) t.mesh.quaternion.multiply(spinning.setFromAxisAngle(up, m.spin * Math.PI * 2 * (1 - m.t) * m.t * 2));
        if (!t.mesh.userData.crushed) t.mesh.scale.lerp(one, m.t);
        if (m.t === 1) { t.move = null; m.done?.(); }
      }
    }

    return {
      /** False once the truck is gone for good. */
      update(dt: number) {
        for (const l of [...later]) if ((l.in -= dt) <= 0) { later.splice(later.indexOf(l), 1); if (!leaving) l.run(); }
        const p = me();
        if (holding && (document.body.classList.contains("in-combat") || document.body.classList.contains("off-street"))) setDown();
        if (holding && dist(p, GATE) > 38) { const t = letGo(); putDown(t, t.home, 0); say(UNC_NAME, "wander"); }
        if (!leaving && moveUnderway(session.state)) moveFlacco(dt);
        moveUnc(dt);
        moveThings(dt);
        moveBits(dt);
        return truckAt < 95;
      },
      busy: () => Boolean(leaving),
      /** Where to go next: the truck with your hands full, otherwise the nearest thing, then your money. */
      target(): Point {
        const p = me();
        if (holding) return LOADING;
        if (truckLoaded(session.state)) return UNC_AT;
        if (dist(p, GATE) > 14) return GATE;
        const near = nearestThing();
        return near ? { x: near.t.mesh.position.x, z: near.t.mesh.position.z } : UNC_AT;
      },
      /** For tests and reviews. */
      things: () => things.map((t) => ({ id: t.id, at: t.at, x: t.mesh.position.x, z: t.mesh.position.z })),
      flacco: () => ({ ...flacco, has: flacco.has?.id ?? null, wants: flacco.wants?.id ?? null, way: flacco.way.length }),
      dispose() {
        if (holding) letGo();
        walk.api.setTask(null);
        walk.api.setObstacles("moving", []);
        living.stage("flacco", null);
        living.stage(UNC, null);
        for (const t of things) t.mesh.removeFromParent();
        scene.remove(root);
        props.dispose();
      },
    };
  }

  let met = false;
  /** After the move he's outside his new building, for the look of it. */
  function downtown() {
    const p = walk.api.player(), d = dist(p, UNC_DOWNTOWN);
    if (d > 80) { living.stage(UNC, null); return; }
    living.stage(UNC, { ...UNC_DOWNTOWN, speed: 0, name: UNC_NAME });
    if (!met && d < 3.5) { met = true; say(UNC_NAME, "downtown"); }
  }

  const wanted = () => flaccoWork(session.state) || moveUnderway(session.state);
  return {
    update(dt: number) {
      const d = dist(walk.api.player(), GATE);
      if (!set && wanted() && d < NEAR) set = build();
      if (set) {
        const stays = set.update(dt);
        if (!stays || d > GONE || (!wanted() && !set.busy())) { set.dispose(); set = null; }
      } else if (movePaid(session.state)) downtown();
    },
    target: () => (set && !set.busy() ? set.target() : GATE),
    get set() { return set; },
    dispose() { set?.dispose(); set = null; living.stage(UNC, null); caption?.remove(); },
  };
}
