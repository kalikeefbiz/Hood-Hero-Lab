import type { SituationRecord } from "./streetSituations";
import { conclude, match, review, statement, visibleOutfit } from "../systems/PoliceInvestigations";
import { arrest } from "../systems/Incarceration";
import { transportPose } from "./precinctRoute";
import { record } from "../core/EventLog";
// CCJ-02. Decisions live in the campaign checkpoint. Navigation and movement are G6's.
import type { GameState, ZoneId } from "../core/GameState";
import { lookOf, policeTime, shiftAt, type Officer, type Police, type Report } from "../systems/PoliceState";
import { DISTRICT_FRAMES, inBounds } from "../strip/cityGeography";
import { CITY_ANCHORS } from "../strip/anchors";
import { locationById } from "../board/locations";
import { edgeBlocked } from "../strip/navMap";
import { MAP_SOLIDS, moveCircle } from "../strip/player/collision";
import { findNavPath, type NavGraphIndex } from "./pathfinding";
import { stepPedestrianLocomotion } from "./locomotion";
import type { NavMap, NavNode } from "./types";
import type { StreetBody, StreetPerson } from "./streetTypes";

type Point = { x: number; z: number };
export type Observer = Point & { id: string; heading?: number; look?: number; known?: readonly string[] };
/** A gap in the campaign clock longer than this (seconds) is a skip, and this much of it is still played out. */
const SKIP = 330,
  SETTLE = 20;
/** Seconds an officer stands on a corner people sell from before walking on. */
const POST = 22;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const districts: ZoneId[] = ["reservoir", "downtown", "rio", "south", "nawf"];
export const districtAt = (p: Point) =>
  districts.find((d) => inBounds(DISTRICT_FRAMES[d].bounds, p.x, p.z)) ??
  (inBounds(DISTRICT_FRAMES.southwest.bounds, p.x, p.z) ||
  inBounds(DISTRICT_FRAMES.southeast.bounds, p.x, p.z)
    ? "south"
    : undefined);
const available = (o: Officer) => o.duty === "patrol" || o.duty === "return";
const sight = (a: Observer, b: Point, r: number) => {
  const d = distance(a, b);
  return (
    d <= r &&
    (d < 3 ||
      a.heading === undefined ||
      Math.sin(a.heading) * (b.x - a.x) + Math.cos(a.heading) * (b.z - a.z) > d * 0.15) &&
    !edgeBlocked(a.x, a.z, b.x, b.z, 0.04)
  );
};

export interface IncidentObservation extends Point {
  source: string;
  zone: ZoneId;
  severity: 1 | 2 | 3;
  participants: string[];
  description: string;
  anonymous?: boolean;
  dispatch?: boolean;
  /** Only set when the source contract explicitly identifies the initiating actor. */
  initiator?: string;
}
export function perceive(p: Police, e: IncidentObservation, people: readonly Observer[]) {
  const officer = p.officers.find((o) => o.duty !== "off" && o.duty !== "injured" && sight(o, e, 22));
  const witnesses = people.filter((w) => !e.participants.includes(w.id) && sight(w, e, 13)).map((w) => w.id);
  if (officer) witnesses.push(officer.id);
  if (!witnesses.length && !e.anonymous && !e.dispatch) return;
  const actor = e.initiator;
  const suspects =
    actor &&
    e.participants.includes(actor) &&
    people.some((w) => witnesses.includes(w.id) && w.known?.includes(actor))
      ? [actor]
      : [];
  return fileReport(p, e, witnesses, suspects, officer);
}

function fileReport(p: Police, e: IncidentObservation, witnesses: string[], suspects: string[], officer?: Officer) {
  const existing = p.calls.find((c) => c.source === e.source);
  const anonymous = e.anonymous || witnesses.every((id) => id.startsWith("street:"));
  if (existing) {
    if (existing.closed === null) {
      existing.participants = [...new Set([...existing.participants, ...e.participants])];
      if (e.severity > existing.severity) existing.description = e.description;
      existing.witnesses = [...new Set([...existing.witnesses, ...witnesses])];
      existing.suspects = [...new Set([...existing.suspects, ...suspects])];
      existing.severity = Math.max(existing.severity, e.severity);
    }
    return existing;
  }
  const c: Report = {
    source: e.source,
    x: e.x,
    z: e.z,
    zone: e.zone,
    severity: e.severity,
    participants: e.participants,
    description: e.description,
    at: p.at,
    witnesses,
    suspects,
    via: e.dispatch ? "dispatch" : officer ? "officer" : anonymous ? "anonymous" : "witness",
    status: "queued",
    primary: null,
    backup: null,
    requested: null,
    arrived: null,
    closed: null,
    result: null,
  };
  // Keep live calls and the most recent closed reports, including their deduplication keys.
  if (p.calls.length >= 96) {
    const old = p.calls.findIndex((r) => r.closed !== null &&
      (!r.investigation || ["cold", "resolved"].includes(r.investigation.phase)));
    const drop = old >= 0 ? old : p.calls.findIndex(r => r.closed !== null);
    if (drop >= 0) p.calls.splice(drop, 1);
  }
  p.calls.push(c);
  if (officer) remember(officer, c.source);
  return c;
}
/** Stage 5 publishes a completed scene. Use its actual witnesses, never the
 * people (or officers) who happen to be near the corner when it ends. */
export function observeSituation(p: Police, scene: SituationRecord) {
  if (scene.phase !== "resolved" || (scene.outcome !== "hands" && scene.outcome !== "shoving")) return;
  if (p.calls.some(c => c.source === scene.id)) return;
  const zone = districtAt(scene);
  if (!zone) return;
  const participants = scene.participants.map(a => a.id);
  const actor = scene.participants.find(a => a.role === "instigator");
  const witnesses = scene.witnesses.filter(w => w.hadLineOfSight && w.sawOutcome &&
    (w.response !== "ignored" || (w.isNamed && w.clarity === "clear")) &&
    !participants.includes(w.id) && w.id !== "player" && w.id !== "__player__");
  if (!witnesses.length) return;
  const call = fileReport(p, {
    source: scene.id, zone, x: scene.x, z: scene.z, participants,
    severity: scene.outcome === "hands" ? 3 : 2,
    description: "Witnessed street fight",
  }, witnesses.map(w => w.id), []);
  for (const w of witnesses) {
    const proof = { event: scene.id, at: p.at, witness: w.id };
    if (w.sawInitiator && w.clarity === "clear" && actor && !actor.isNamed && actor.look !== undefined)
      statement(call, { ...proof, kind: "appearance", target: actor.id, look: actor.look }, false);
    else statement(call, { ...proof, kind: "account" }, false);
  }
}

function remember(o: Officer, source: string) {
  if (!o.history.includes(source)) o.history = [...o.history.slice(-11), source];
}
function trace(p: Police, o: Officer, reason: string) {
  p.log.push({ at: p.at, unit: o.unit, reason, source: o.assignment });
  if (p.log.length > 64) p.log.shift();
}
function release(p: Police, o: Officer) {
  trace(p, o, "released to beat");
  o.assignment = null;
  o.destination = null;
  o.route = [];
  o.duty = "return";
  o.stalled = 0;
}
export function closeCall(p: Police, c: Report, result: Report["result"]) {
  conclude(p, c, result);
  for (const o of p.officers) if (o.assignment === c.source) release(p, o);
  if (p.fight?.source === c.source && result === "settled") p.fight = null;
  delete c.contact;
  c.status = "closed";
  c.closed = p.at;
  c.result = result;
  c.primary = c.backup = null;
}

// Share immutable graph indexes across frames, never store a reference to a mutable campaign.
// A small exchange needs a front-facing view even inside the usual proximity radius.
function handoff(p: Police, player: Point, target: string, zone: ZoneId, session: string, source: string) {
  if (p.calls.some(c => c.contact)) return;
  for (const o of p.officers) {
    if (!available(o)) continue;
    const d = distance(o, player);
    const forward = Math.sin(o.heading) * (player.x - o.x) + Math.cos(o.heading) * (player.z - o.z);
    if (forward <= d * 0.35 || !sight(o, player, o.shift === "night" ? 10 : 16)) continue;
    const count = (o.watch?.session === session ? o.watch.count : 0) + 1;
    const needed = (o.temperament === "steady" ? 1 : 2) + (d > 7 ? 1 : 0);
    o.watch = {
      x: player.x, z: player.z, source, session, target, zone, seen: p.at, count,
      approach: (o.watch?.session === session ? o.watch.approach : null) ?? (count >= needed ? p.at + 2.5 : null),
    };
    o.speed = o.stalled = 0;
    o.route = [];
    o.destination = null;
    o.heading = Math.atan2(player.x - o.x, player.z - o.z);
    trace(p, o, "watching a handoff");
  }
}

export class PatrolNetwork {
  /** Set by the host: the player and somebody else on the street have guns on each other. */
  gunsOut = false;
  private sidewalks: NavNode[];
  /** Where a patrol stands to look over each corner people sell from: the sidewalk node, and the corner itself. */
  private posts = new Map<string, Point & { zone: ZoneId }>();
  constructor(
    private map: NavMap,
    private graph: NavGraphIndex,
  ) {
    const counts = new Map<number, number>();
    for (const n of graph.componentByNodeId.values()) counts.set(n, (counts.get(n) ?? 0) + 1);
    const main = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    this.sidewalks = map.nodes.filter(
      (n) => n.kind === "sidewalk" && graph.componentByNodeId.get(n.id) === main,
    );
    for (const a of CITY_ANCHORS) {
      const place = a.locationId ? locationById(a.locationId) : undefined;
      if (!place?.links.street || place.status !== "live") continue;
      const zone = districtAt(a);
      // Far enough to watch from, near enough to see a hand-to-hand even at night.
      const views = this.sidewalks.filter((n) => districtAt(n) === zone && distance(n, a) > 5 && distance(n, a) < 9.5 &&
        !edgeBlocked(n.x, n.z, a.x, a.z, 0.04));
      if (zone && views.length) this.posts.set(this.nearest(a, views).id, { x: a.x, z: a.z, zone });
    }
  }
  /** Put the corners on the beat. On every restore, so a save from before this has them too. */
  private walkCorners(p: Police) {
    for (const o of p.officers) {
      // The Lil Bit Lane unit stays on the lane.
      if (o.unit.startsWith("RE-1")) continue;
      for (const [id, post] of this.posts) {
        if (post.zone !== o.district || o.beat.includes(id)) continue;
        // A district's two units come by at different points of their rounds.
        const at = o.role === "detective" ? o.beat.length : 1;
        o.beat.splice(at, 0, id);
        if (o.stop > at || (o.stop === at && o.route.length)) o.stop++;
      }
    }
  }
  private nearest(at: Point, nodes = this.sidewalks) {
    let best = nodes[0],
      score = Infinity;
    for (const n of nodes) {
      const d = (n.x - at.x) ** 2 + (n.z - at.z) ** 2;
      if (d < score) {
        best = n;
        score = d;
      }
    }
    return best;
  }
  restore(s: GameState): Police {
    if (s.police) {
      this.walkCorners(s.police);
      return s.police;
    }
    const at = policeTime(s),
      officers: Officer[] = [];
    for (const district of districts) {
      const nodes = this.sidewalks.filter((n) => districtAt(n) === district);
      if (nodes.length < 2) continue;
      const { x0, x1, z0, z1 } = DISTRICT_FRAMES[district].bounds;
      const strength = s.zones[district].police >= 80 ? 4 : 2;
      for (let i = 0; i < strength; i++) {
        const x = x0 + ((x1 - x0) * (i + 0.5)) / strength,
          z = (z0 + z1) / 2;
        const anchors =
          district === "reservoir" && i === 0
            ? [
                { x: 2, z: 2 },
                { x: -36, z: 2 },
                { x: -36, z: 14 },
                { x: 6, z: 14 },
              ]
            : [
                { x, z: z - 42 },
                { x, z: z + 48 },
                { x: x + 23, z: z + 24 },
                { x: x - 18, z: z - 25 },
              ];
        const beat = [...new Set(anchors.map((a) => this.nearest(a, nodes).id))];
        const start = this.graph.nodeById.get(beat[0])!;
        for (const shift of ["day", "night"] as const) {
          const unit = district.slice(0, 2).toUpperCase() + "-" + (i + 1) + (shift === "day" ? "D" : "N");
          officers.push({
            id: "officer-" + unit,
            unit,
            shift,
            district,
            beat,
            stop: 1,
            role: i === strength - 1 ? "detective" : "patrol",
            appearance: lookOf(unit),
            health: 100,
            recoverAt: null,
            duty: shiftAt(at) === shift ? "patrol" : "off",
            equipment: ["radio", "badge"],
            experience: 2 + i,
            temperament: i % 2 ? "steady" : "cautious",
            history: [],
            assignment: null,
            destination: null,
            x: start.x,
            z: start.z,
            from: { x: start.x, z: start.z },
            heading: Math.atan2(anchors[1].x - start.x, anchors[1].z - start.z),
            speed: 0,
            currentLane: 0,
            turnRate: 0,
            route: [],
            stalled: 0,
            retryAt: 0,
          });
        }
      }
    }
    s.police = {
      at,
      officers,
      lastEvent: s.events.at(-1)?.id ?? null,
      calls: [],
      log: [],
      fight: null,
      nextFight: at + 45,
    };
    this.walkCorners(s.police);
    return s.police;
  }
  private route(o: Officer, goal: string, blocked?: string) {
    // Reach the first waypoint on foot. A nearby sidewalk behind a wall is not a valid start.
    const start = this.nearest(o);
    if (edgeBlocked(o.x, o.z, start.x, start.z, 0.25)) return null;
    const ids = findNavPath(this.graph, start.id, goal, blocked ? new Set([blocked]) : undefined);
    if (!ids) return null;
    if (ids.length > 1 && distance(start, o) < 1) ids.shift();
    return ids;
  }
  private send(p: Police, c: Report, slot: "primary" | "backup") {
    if (!p.officers.some(available)) return;
    const goal = this.nearest(c);
    let best: { o: Officer; path: string[]; cost: number } | undefined;
    for (const o of p.officers) {
      if (!available(o) || o.assignment) continue;
      if (c.investigation?.phase === "waiting" && (o.role !== "detective" || o.district !== c.zone)) continue;
      const penalty = (o.role === "detective" ? 6 : 0) + (o.district !== c.zone ? 10 : 0);
      // Straight-line travel is a lower bound. Avoid running A* across town for a losing candidate.
      if (best && distance(o, goal) / 3.6 + penalty >= best.cost) continue;
      const path = this.route(o, goal.id);
      if (!path) continue;
      let meters = 0,
        prev: Point = o;
      for (const id of path) {
        const n = this.graph.nodeById.get(id)!;
        meters += distance(prev, n);
        prev = n;
      }
      const cost = meters / 3.6 + penalty;
      if (!best || cost < best.cost) best = { o, path, cost };
    }
    if (!best) return;
    const { o, path, cost } = best;
    o.assignment = c.source;
    o.destination = goal.id;
    o.duty = "respond";
    o.route = path;
    o.from = { x: o.x, z: o.z };
    o.stalled = 0;
    if (c.investigation?.phase === "waiting") {
      c.investigation.phase = "canvass";
      c.investigation.detective = o.id;
      c.closed = c.result = c.arrived = c.requested = null;
    }
    c[slot] = o.id;
    if (slot === "primary") c.status = "responding";
    remember(o, c.source);
    trace(p, o, slot + " lowest available travel score " + cost.toFixed(1) + " priority " + c.severity);
  }
  private unavailable(p: Police, o: Officer, duty: "injured" | "off" | "blocked") {
    if (o.duty === duty) return;
    trace(p, o, duty);
    const c = p.calls.find((c) => c.source === o.assignment);
    if (c) {
      if (c.primary === o.id) {
        if (c.investigation && ["canvass", "contact"].includes(c.investigation.phase)) {
          closeCall(p, c, "departed");
        } else {
          // A replacement must find the player again. Never carry over a decision from a missing officer.
          if (c.contact) {
            c.contact.phase = "pending";
            delete c.contact.trip;
            delete c.contact.trail;
            delete c.contact.found;
            delete c.contact.tossed;
          }
          c.primary = c.backup;
          c.backup = null;
          c.arrived = null;
          c.status = c.primary ? "responding" : "queued";
          const promoted = p.officers.find((u) => u.id === c.primary);
          if (promoted?.duty === "assess") {
            c.arrived = p.at;
            c.status = "assessing";
          }
        }
      } else c.backup = null;
    }
    o.assignment = null;
    o.duty = duty;
    o.speed = 0;
    o.route = [];
    o.destination = null;
    o.stalled = 0;
  }
  private assess(p: Police, o: Officer, c: Report) {
    o.duty = "assess";
    o.route = [];
    o.speed = 0;
    o.heading = Math.atan2(c.x - o.x, c.z - o.z);
    if (c.primary === o.id) {
      c.arrived = p.at;
      c.status = "assessing";
    }
    trace(p, o, "on scene");
  }

  private follow(p: Police, c: Report, lead: Officer, people: readonly Observer[], dt: number) {
    const contact = c.contact!;
    const trail = contact.trail!;
    const player = people.find((w) => w.id === contact.target);
    if (player && sight(lead, player, 20)) {
      trail.x = player.x;
      trail.z = player.z;
      trail.seen = p.at;
      if (p.at - trail.started > 1 && distance(lead, player) < 1.6) {
        contact.phase =
          contact.grounds === "referral" ? "detained" : contact.grounds === "observed" ? "search" : "release";
        delete contact.trail;
        this.assess(p, lead, c);
        lead.heading = Math.atan2(player.x - lead.x, player.z - lead.z);
        return;
      }
    }
    if (p.at - trail.seen > 5 || p.at - trail.started > 60) {
      closeCall(p, c, "escaped");
      return;
    }
    // Walk only to the last visible position. Take the street graph around obstacles.
    if (distance(lead, trail) < 0.5) {
      lead.duty = "assess";
      lead.speed = 0;
      return;
    }
    lead.duty = "respond";
    if (!edgeBlocked(lead.x, lead.z, trail.x, trail.z, 0.35)) {
      lead.route = [];
      lead.destination = null;
      lead.from = { x: lead.x, z: lead.z };
    } else if (!lead.route.length) {
      lead.destination = this.nearest(trail).id;
      lead.route = this.route(lead, lead.destination) ?? [];
      lead.from = { x: lead.x, z: lead.z };
      if (!lead.route.length) {
        // No way round by the sidewalks: in a lot or a yard, or you are tight against a fence. They come after you the way
        // you run, along whatever is between, instead of standing there looking at you.
        const d = distance(lead, trail), step = Math.min(d, 4 * dt);
        const next = moveCircle(lead.x, lead.z, ((trail.x - lead.x) / d) * step, ((trail.z - lead.z) / d) * step, 0.25, MAP_SOLIDS);
        const gone = distance(lead, next);
        lead.heading = Math.atan2(trail.x - lead.x, trail.z - lead.z);
        lead.x = next.x;
        lead.z = next.z;
        lead.speed = gone / dt;
        lead.duty = "assess";
      }
    }
  }

  // Give up if the seller leaves the spot or breaks sight. Until the actual
  // stop this is a walk, never a pursuit, and dispatch can still take the unit.
  private watch(p: Police, o: Officer, people: readonly Observer[]) {
    const w = o.watch!;
    const player = people.find(a => a.id === w.target);
    if (!available(o) || this.gunsOut || p.calls.some(c => c.contact) ||
        !player || distance(w, player) > 4 || !sight(o, player, 18) ||
        p.at - w.seen > (w.approach === null ? 60 : 20)) {
      delete o.watch;
      return;
    }
    o.heading = Math.atan2(player.x - o.x, player.z - o.z);
    if (w.approach === null || p.at < w.approach) return;
    if (distance(o, player) > 2.1) {
      if (edgeBlocked(o.x, o.z, player.x, player.z, 0.35)) delete o.watch;
      else {
        o.from = { x: o.x, z: o.z };
        return player;
      }
      return;
    }
    const c = fileReport(p, {
      x: player.x, z: player.z, source: w.source, zone: w.zone, severity: 1,
      participants: [w.target], description: "Observed street sale",
    }, [o.id], [w.target], o);
    delete o.watch;
    if (c.closed !== null) return;
    c.primary = o.id;
    o.assignment = c.source;
    c.contact = { target: w.target, grounds: "observed", phase: "question", witnessedViolence: false };
    this.assess(p, o, c);
  }

  private walk(p: Police, o: Officer, dt: number, bodies: readonly StreetBody[], approach?: Point) {
    if (o.watch && !approach) return;
    if (o.duty === "assess" || o.duty === "off" || o.duty === "injured" || o.duty === "blocked") return;
    // Standing on a corner, looking it over. A call takes them off it.
    if (!approach && o.duty === "patrol" && p.at < o.retryAt) return;
    // Leave room for the people involved. A wall still requires the rest of the path.
    const call = o.assignment && p.calls.find((c) => c.source === o.assignment);
    const trail = call && call.primary === o.id ? call.contact?.trail : undefined;
    if (!trail && call && sight(o, call, 2.1)) {
      this.assess(p, o, call);
      return;
    }
    if (!approach && !trail && !o.route.length) {
      o.destination = o.beat[o.stop];
      o.route = this.route(o, o.destination) ?? [];
      o.from = { x: o.x, z: o.z };
    }
    const n = approach ?? this.graph.nodeById.get(o.route[0]) ?? trail;
    if (n) {
      const prev = distance(o, n);
      const step = stepPedestrianLocomotion(
        {
          id: o.id,
          x: o.x,
          z: o.z,
          heading: o.heading,
          speed: o.speed,
          turnRate: o.turnRate,
          currentLane: o.currentLane,
          // A little slower than the player flat out (4.41, player/controller.ts): a clean run gets away, a wall or a stop doesn't.
          desiredSpeed: trail ? 4 : o.assignment ? 3.6 : 1.38,
          preferredLaneNorm: 0,
        },
        {
          fromX: o.from.x,
          fromZ: o.from.z,
          toX: n.x,
          toZ: n.z,
          width: 1.8,
          isApproach: true,
        },
        bodies,
        this.map,
        dt,
      );
      o.x = step.x;
      o.z = step.z;
      o.heading = step.heading;
      o.speed = step.speed;
      o.currentLane = step.currentLane;
      o.turnRate = step.turnRate;
      o.stalled = distance(o, n) < prev - dt * 0.05 ? 0 : o.stalled + dt;
      if (step.reachedWaypoint) {
        o.route.shift();
        o.from = { x: n.x, z: n.z };
        o.stalled = 0;
        if (!o.route.length) {
          if (trail || approach) return;
          if (call) {
            this.assess(p, o, call);
          } else {
            const post = this.posts.get(o.beat[o.stop]);
            if (post) {
              o.retryAt = p.at + POST;
              o.speed = 0;
              o.heading = Math.atan2(post.x - o.x, post.z - o.z);
            }
            o.stop = (o.stop + 1) % o.beat.length;
            if (o.duty === "return") trace(p, o, "coverage restored");
            o.duty = "patrol";
            o.destination = null;
          }
        }
      }
      if (o.stalled < 3) return;
      const detour = o.destination && this.route(o, o.destination, o.route[0]);
      if (detour) {
        o.route = detour;
        o.from = { x: o.x, z: o.z };
        o.stalled = 0;
        return;
      }
    }
    this.unavailable(p, o, "blocked");
    o.retryAt = p.at + 6;
    o.stop = (o.stop + 1) % o.beat.length;
  }
  advance(p: Police, now: number, people: readonly Observer[] = [], bodies: readonly StreetBody[] = []) {
    // Sleeping, jail and hospital skip whole days at once. Nobody saw that time pass, so it isn't walked through step by
    // step (a week took a second or more on a desktop): old calls lapse and only the last stretch is played out.
    if (now - p.at > SKIP) {
      for (const c of p.calls) if (c.closed === null) closeCall(p, c, "expired");
      p.fight = null;
      p.at = now - SETTLE;
      p.nextFight = Math.max(p.nextFight, now + 45);
    }
    // Advance on campaign seconds only. Limit substeps for steering even when a day was skipped.
    while (p.at + 1e-7 < now) {
      const dt = Math.min(0.1, now - p.at);
      p.at += dt;
      for (const o of p.officers) {
        if (o.recoverAt !== null && p.at >= o.recoverAt) {
          o.health = 100;
          o.recoverAt = null;
        }
        if (o.health < 40) {
          this.unavailable(p, o, "injured");
          continue;
        }
        // Stay with the passenger across a shift boundary.
        if (o.assignment && p.calls.some((c) => c.primary === o.id && c.contact?.phase === "transport"))
          continue;
        if (o.shift !== shiftAt(p.at)) {
          this.unavailable(p, o, "off");
          continue;
        }
        if (o.duty === "blocked" && p.at < o.retryAt) continue;
        if (["off", "injured", "blocked"].includes(o.duty)) {
          o.duty = "patrol";
          trace(p, o, "on duty");
        }
      }
      // Patrol dispatch has first pick. An idle local detective can take
      // one unresolved report after the first response has cleared.
      const active = p.calls
        .filter((c) => c.closed === null)
        .sort((a, b) => b.severity - a.severity || a.at - b.at);
      for (const c of active) {
        if (c.investigation?.phase === "canvass") {
          const detective = p.officers.find(o => o.id === c.primary);
          if (p.at >= c.investigation.expires) closeCall(p, c, "expired");
          else if (detective && c.arrived !== null && p.at - c.arrived >= 6) {
            trace(p, detective, "compared witness statements on scene");
            closeCall(p, c, "departed");
            review(p, c, detective);
          }
          continue;
        }
        if (p.at - c.at > 180 && c.arrived === null) {
          closeCall(p, c, "expired");
          continue;
        }
        if (!c.primary) this.send(p, c, "primary");
        const lead = p.officers.find((o) => o.id === c.primary);
        if (!lead || c.arrived === null) continue;
        const contact = c.contact;
        if (contact?.phase === "transport") {
          const trip = (contact.trip ??= { start: { x: lead.x, z: lead.z }, started: p.at, arrived: false });
          const pose = transportPose(trip, p.at);
          lead.x = pose.x;
          lead.z = pose.z;
          lead.heading = pose.heading;
          trip.arrived = pose.arrived;
          continue;
        }
        if (contact?.phase === "pursuit") {
          this.follow(p, c, lead, people, dt);
          continue;
        }
        if (contact?.phase === "question") {
          const target = people.find((w) => w.id === contact.target);
          if (!target || !sight(lead, target, 6)) closeCall(p, c, "departed");
          continue;
        }
        if (contact && contact.phase !== "pending") continue;
        // Nobody walks up to ask questions while rounds are going past them. They will be here when it stops.
        if (contact && this.gunsOut) continue;
        if (contact && !active.some((other) => other.contact && other.contact.phase !== "pending")) {
          const target = people.find((w) => w.id === contact.target);
          if (target && distance(target, c) <= 7 && sight(lead, target, 6)) {
            lead.heading = Math.atan2(target.x - lead.x, target.z - lead.z);
            contact.phase = "question";
            trace(p, lead, "player identified on scene");
            continue;
          }
        }
        const present =
          p.fight?.source === c.source
            ? p.fight.end > p.at && sight(lead, c, 15)
            : people.some((w) => c.participants.includes(w.id) && distance(w, c) < 6 && sight(lead, w, 15));
        if (
          present &&
          c.requested === null &&
          (c.severity === 3 || (c.severity === 2 && lead.temperament === "cautious"))
        ) {
          c.requested = p.at;
          trace(p, lead, "backup requested");
        }
        if (p.at - c.arrived > (present ? 12 : 4)) closeCall(p, c, present ? "settled" : "departed");
      }
      for (const c of active)
        if (c.status === "assessing" && c.requested !== null && !c.backup && p.at - c.requested >= 2)
          this.send(p, c, "backup");
      for (const c of p.calls) {
        const file = c.investigation;
        if (!file || c.closed === null || (file.phase !== "waiting" && file.phase !== "actionable")) continue;
        if (p.at >= file.expires) file.phase = "cold";
        else if (file.phase === "waiting" && p.at >= file.due) {
          file.due = p.at + 3;
          this.send(p, c, "primary");
        }
      }
      for (const o of p.officers) {
        const approach = o.watch && this.watch(p, o, people);
        this.walk(p, o, dt, bodies, approach);
      }
      if (p.fight && p.fight.end <= p.at) p.fight = null;
    }
  }
}

/** The gameplay roll supplies a named report, never an invented eyewitness. Pin its
 * location once. A shared transaction stays one call even if both people are named. */
function dispatchReferrals(
  s: GameState,
  p: Police,
  graph: NavGraphIndex,
  player: Point,
  people: readonly Observer[],
) {
  if (s.end) return;
  for (const { at, ...q } of p.referrals ?? []) {
    if (p.at - at > 180) continue;
    if (s.characters[q.target]?.status !== "active") continue;
    const e = s.events.find((e) => e.id === q.source);
    const prior = p.calls.find((c) => c.source === q.source);
    if ((!e && !prior) || (prior && prior.closed !== null)) continue;
    const participants = [...new Set([...(e?.actors ?? []), q.target])];
    const location =
      prior ||
      (e?.world?.locationId && graph.nodeById.get("door:" + e.world.locationId)) ||
      (participants.includes(s.playerId) ? player : people.find((w) => w.id === q.target));
    if (!location) continue;
    const zone = districtAt(location);
    if (!zone || (e?.world?.zone && zone !== e.world.zone)) continue;
    const call = perceive(
      p,
      {
        source: q.source,
        zone,
        x: location.x,
        z: location.z,
        participants,
        description: q.cause,
        severity: e?.world?.kind === "violence" ? 3 : 2,
        dispatch: true,
      },
      people,
    );
    if (!call || call.charges?.some((a) => a.target === q.target)) continue;
    (call.charges ??= []).push(q);
    if (!call.suspects.includes(q.target)) call.suspects.push(q.target);
    if (q.target === s.playerId && (!call.contact || call.contact.phase === "pending"))
      call.contact = { target: q.target, grounds: "referral", witnessedViolence: false, phase: "pending" };
  }
  delete p.referrals;
  // An NPC may have left, been hurt, or been arrested in the meantime. Never
  // take an absent partner into custody just because the player was caught.
  for (const call of p.calls) {
    if (
      !call.charges ||
      call.status !== "assessing" ||
      (call.contact && !["pending", "question"].includes(call.contact.phase))
    )
      continue;
    const lead = p.officers.find((o) => o.id === call.primary);
    if (!lead || lead.duty !== "assess") continue;
    for (const q of call.charges) {
      if (q.target === s.playerId || s.characters[q.target]?.status !== "active") continue;
      const target = people.find((w) => w.id === q.target);
      if (!target || distance(target, call) > 7 || !sight(lead, target, 6)) continue;
      arrest(s, q.target, q.cause, q.severity, q.source);
    }
    if (!call.contact && call.charges.every((q) => s.characters[q.target]?.status === "arrested"))
      closeCall(p, call, "booked");
  }
}

// Circulate a worked lead to the existing roster. A free unit has to
// actually see the subject nearby. Never route a car to hidden coordinates.
function findSuspect(s: GameState, p: Police, player: Point, people: readonly Observer[]) {
  if (p.calls.some(c => c.contact)) return;
  for (const c of p.calls) {
    const file = c.investigation;
    if (file?.phase !== "actionable" || p.at < file.due || p.at >= file.expires) continue;
    // Unnamed walkers change IDs when the street repopulates. A description
    // supports a warning on a fresh sighting, never campaign custody.
    const appearance = file.evidence.find(e => e.kind === "appearance");
    if (appearance) {
      const walker = people.find(w => w.look === appearance.look && !s.characters[w.id]);
      const officer = walker && p.officers.find(o => available(o) && !o.assignment && sight(o, walker, 6));
      if (!officer || !walker) continue;
      officer.heading = Math.atan2(walker.x - officer.x, walker.z - officer.z);
      remember(officer, c.source);
      trace(p, officer, "warned a walker matching the witness description");
      closeCall(p, c, "warned");
      return;
    }
    const lead = match(s, file);
    if (!lead) continue;
    const { target, charge } = lead;
    const person = target === s.playerId ? player : people.find(w => w.id === target);
    if (!person || (target !== s.playerId && !charge)) continue;
    const unit = p.officers.find(o => available(o) && !o.assignment && sight(o, person, 6));
    if (!unit) continue;
    if (!c.suspects.includes(target)) c.suspects.push(target);
    if (charge) c.charges = [{ target, source: c.source,
      cause: file.shooting ? "witnessed shooting" : "witnessed violence", severity: file.shooting ? 3 : 2 }];
    file.phase = "contact";
    c.closed = c.result = c.requested = null;
    c.arrived = p.at;
    c.primary = unit.id;
    c.status = "assessing";
    unit.assignment = c.source;
    unit.duty = "assess";
    unit.route = [];
    unit.speed = 0;
    unit.destination = null;
    unit.heading = Math.atan2(person.x - unit.x, person.z - unit.z);
    remember(unit, c.source);
    trace(p, unit, "recognized subject of detective follow-up");
    if (target === s.playerId) {
      c.contact = { target, grounds: charge ? "referral" : "identified", phase: "question", witnessedViolence: false };
    } else {
      const q = c.charges![0];
      arrest(s, target, q.cause, q.severity, q.source);
      closeCall(p, c, "booked");
    }
    return;
  }
}

// World events and CCJ reports have different lifetimes. Keep only the event cursor in saves.
export function observeEvents(
  s: GameState,
  p: Police,
  graph: NavGraphIndex,
  player: Point,
  people: readonly Observer[],
  gunsOut = false,
) {
  if (s.end || s.characters[s.playerId].status !== "active") {
    for (const call of p.calls) if (call.contact) closeCall(p, call, "resolved");
  }
  dispatchReferrals(s, p, graph, player, people);
  if (!s.end && !gunsOut && s.characters[s.playerId].status === "active")
    findSuspect(s, p, player, people);
  const last = s.events.at(-1)?.id ?? null;
  if (last === p.lastEvent) return;
  const start = p.lastEvent ? s.events.findIndex((e) => e.id === p.lastEvent) + 1 : 0;
  p.lastEvent = last;
  for (const event of s.events.slice(start)) {
    const w = event.world;
    if (!w) continue;
    let source = w.sourceEventId ?? event.id;
    // Combat injuries and custody records can cite a shot which itself cites the encounter.
    for (let depth = 0; depth < 4 && source !== event.id; depth++) {
      const parent = s.events.find((r) => r.id === source)?.world?.sourceEventId;
      if (!parent || parent === source) break;
      source = parent;
    }
    if (
      w.kind === "arrest" ||
      w.transition === "hospital-admission" ||
      s.combat?.encounters.some((e) => e.outcome?.eventId === event.id)
    ) {
      const call = p.calls.find((c) => c.source === source && c.closed === null);
      // A victim's admission or a partner's arrest cannot clear the other suspect.
      if (!call) continue;
      const outstanding = call.charges?.some(
        (q) => q.target !== w.subjectId && s.characters[q.target]?.status === "active",
      );
      const otherPlayer =
        call.charges?.length && call.contact && w.subjectId && w.subjectId !== call.contact.target;
      if (!outstanding && !otherPlayer) closeCall(p, call, "resolved");
      continue;
    }
    if (
      w.visibility === "private" ||
      w.visibility === "faction_internal" ||
      w.suppressLocalCommotion ||
      !["crime", "violence", "death"].includes(w.kind)
    )
      continue;
    // Session money events include misses and robberies too. Never run them
    // through generic crime perception at the door or replay old sales.
    const sale = w.kind === "crime" && s.street.transactions.find(t => t.eventId === event.id && t.sessionId);
    if (sale && sale.sessionId) {
      if (sale.sold && sale.actor === s.playerId && !gunsOut && !s.end &&
          s.characters[s.playerId].status === "active" && sale.sessionId === s.activeSession?.id &&
          sale.sessionCursor === s.activeSession.cursor - 1)
        handoff(p, player, s.playerId, sale.market, sale.sessionId, event.id);
      continue;
    }
    const participants = [
      ...new Set([...event.actors, ...(w.actorIds ?? []), ...(w.subjectId ? [w.subjectId] : [])]),
    ];
    if (w.streetEncounter) participants.push(w.streetEncounter.opponent);
    const location =
      (w.locationId && graph.nodeById.get("door:" + w.locationId)) ||
      (participants.includes(s.playerId) ? player : people.find((n) => participants.includes(n.id)));
    if (!location) continue;
    const zone = districtAt(location);
    if (!zone || (w.zone && zone !== w.zone)) continue;
    // The combat-opening record lists both sides. Only a subsequent action names its actor.
    const actor = event.actors[0];
    const initiator =
      (w.kind === "violence" || (w.kind === "crime" && !s.combat?.encounters.some((e) => e.id === source))) &&
      actor !== w.subjectId
        ? actor
        : undefined;
    const report = perceive(
      p,
      {
        source,
        participants,
        x: location.x,
        z: location.z,
        zone,
        initiator,
        severity: w.kind === "crime" ? 1 : 3,
        description: w.kind === "crime" ? "Reported street crime" : "Violence on the street",
      },
      people.map((w) => ({ ...w, known: w.known ?? s.characters[w.id]?.known })),
    );
    if (report && w.kind === "violence" && !s.end) {
      // Capture only what was visible for this action, never infer an ID
      // from the other participants or witnesses to a previous shot.
      const actorAt = initiator === s.playerId ? player : people.find(n => n.id === initiator);
      for (const witness of [...people, ...p.officers]) {
        const officer = "duty" in witness;
        if (officer && (witness.duty === "off" || witness.duty === "injured")) continue;
        if (participants.includes(witness.id) || !report.witnesses.includes(witness.id) ||
            !sight(witness, location, officer ? 22 : 13)) continue;
        const proof = { event: event.id, witness: witness.id, at: p.at };
        const shot = w.streetEncounter?.action === "shot";
        const known = !officer && (witness.known ?? s.characters[witness.id]?.known);
        if (initiator && actorAt && sight(witness, actorAt, officer ? 22 : 13) &&
            (officer || (known && known.includes(initiator)))) {
          statement(report, { ...proof, kind: officer ? "observed" : "recognized", target: initiator }, shot);
        } else if (initiator === s.playerId && sight(witness, player, 8)) {
          statement(report, { ...proof, kind: "description", target: initiator, outfit: visibleOutfit(s) }, shot);
        } else statement(report, { ...proof, kind: "account" }, shot);
      }
    }
    if (
      !report ||
      report.closed !== null ||
      report.contact?.grounds === "referral" ||
      s.end ||
      s.characters[s.playerId].status !== "active" ||
      initiator !== s.playerId ||
      distance(player, location) > 7
    )
      continue;
    // Use the current observation, not a witness to a different action under the same source.
    const observed = p.officers.some(
      (o) => o.duty !== "off" && o.duty !== "injured" && sight(o, location, 22) && sight(o, player, 22),
    );
    const identified = people.some(
      (w) =>
        !participants.includes(w.id) &&
        sight(w, location, 13) &&
        sight(w, player, 13) &&
        s.characters[w.id]?.known.includes(initiator),
    );
    if (!observed && !identified) continue;
    if (!report.suspects.includes(initiator)) report.suspects.push(initiator);
    report.contact ??= {
      target: initiator,
      grounds: observed ? "observed" : "identified",
      phase: "pending",
      witnessedViolence: false,
    };
    if (observed) {
      report.contact.grounds = "observed";
      if (w.kind === "violence") report.contact.witnessedViolence = true;
    }
  }
}

export function streetDispute(
  s: GameState,
  p: Police,
  walkers: readonly StreetPerson[],
  people: readonly Observer[],
  player: Point,
  proof = false,
) {
  if (p.fight || (!proof && p.at < p.nextFight)) return;
  const nearby = walkers
    .filter((w) => w.kind !== "elder" && w.kind !== "youth" && w.doing === "walk" && distance(w, player) < 25)
    .sort((a, b) => distance(a, player) - distance(b, player));
  for (const a of nearby) {
    const b = nearby.find(
      (other) => other !== a && distance(a, other) > 0.55 && distance(a, other) < 1.45 && sight(a, other, 2),
    );
    if (!b) continue;
    const x = (a.x + b.x) / 2,
      z = (a.z + b.z) / 2,
      zone = districtAt({ x, z });
    if (!zone) continue;
    // Unnamed walkers aren't campaign characters. Their transient IDs stay on the police record.
    const e = record(s, "city", "Two people broke into a fight on the sidewalk.", [], [], {
      world: {
        kind: "violence",
        zone,
        visibility: "local_witnesses",
        suppressLocalCommotion: true,
      },
    });
    p.fight = {
      source: e.id,
      ids: [a.id, b.id],
      x,
      z,
      start: p.at,
      end: p.at + 22,
    };
    p.nextFight = p.at + 150;
    perceive(
      p,
      {
        source: e.id,
        participants: p.fight.ids,
        x,
        z,
        zone,
        severity: 2,
        description: "Two people trading blows",
      },
      people,
    );
    return;
  }
  if (!proof) p.nextFight = p.at + 5;
}
