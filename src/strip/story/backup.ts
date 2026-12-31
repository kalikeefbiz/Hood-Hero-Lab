// The player's own set, called out over somebody they aren't done with. Who comes is theirs to say (StreetFights.callPeople,
// on the crew's own rules); this brings them round the corner, keeps them at the player's shoulder, and puts them in it.
import type { Fight } from "../../systems/Fists";
import { REACH, joinIn, progressOf } from "../../systems/Fists";
import type { startLiving } from "../living";
import { WALLS } from "../cityMap";
import { MAP_SOLIDS, firstWallHit, moveCircle } from "../player/collision";
import { away, dist, routeBetween, turned, type Point } from "./route";

interface Member { id: string; name: string; x: number; z: number; heading: number; speed: number; way: Point[]; leaving: number; stuck: number }
const RUN = 4.6, SHOULDER = 1.7;

export function mountBackup(living: ReturnType<typeof startLiving>, player: () => Point & { heading: number }) {
  let out: Member[] = [];
  /** Where somebody can come from: along the sidewalks, a way off, and not where the player is looking. */
  function corner(n: number): Point[] | null {
    const at = player();
    let far: Point[] | null = null;
    for (let i = 0; i < 16; i++) {
      const a = at.heading + Math.PI + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.39 + n * 0.5, r = 26 + (i % 3) * 6;
      const way = routeBetween({ x: at.x + Math.sin(a) * r, z: at.z + Math.cos(a) * r }, at);
      if (!way || way.points.length < 3 || way.length > 75) continue;
      // The first point is wherever that landed, which can be inside a house. The next is on a sidewalk.
      const points = way.points.slice(1);
      if (dist(points[0], at) < 12) continue;
      if (!living.inView(points[0].x, points[0].z)) return points;
      far ??= dist(points[0], at) > 24 ? points : null;
    }
    return far;
  }
  function go(m: Member, to: Point, pace: number, dt: number, near: number, sidewalk = false) {
    const d = dist(m, to);
    if (d <= near + 0.02) { m.speed = 0; return true; }
    m.heading = turned(m.heading, away(m, to), dt * 9);
    const v = Math.min(pace, (d - near) / Math.max(dt, 1e-3)), mx = ((to.x - m.x) / d) * v * dt, mz = ((to.z - m.z) / d) * v * dt;
    // The map's own sidewalks are clear already.
    const at = sidewalk ? { x: m.x + mx, z: m.z + mz } : moveCircle(m.x, m.z, mx, mz, 0.3, MAP_SOLIDS);
    m.speed = dt > 0 ? Math.hypot(at.x - m.x, at.z - m.z) / dt : 0;
    m.stuck = m.speed < 0.4 ? m.stuck + dt : 0;
    m.x = at.x; m.z = at.z;
    return false;
  }
  return {
    get out() { return out; },
    /** Ids of those close enough to count. */
    near: (at: Point, r: number) => out.filter((m) => !m.leaving && dist(m, at) < r),
    bring(who: readonly { id: string; name: string }[]) {
      for (const p of who) {
        const way = corner(out.length);
        if (way) out.push({ ...p, x: way[0].x, z: way[0].z, heading: away(way[0], way[1] ?? player()), speed: 0, way: way.slice(1), leaving: 0, stuck: 0 });
      }
      return out.length;
    },
    /** `foe`: whoever the player has hands with right now. */
    update(dt: number, foe: Point | null, fight: Fight | null) {
      if (!out.length || dt <= 0) return;
      const at = player();
      out.forEach((m, i) => {
        let does;
        if (m.leaving) {
          m.leaving += dt;
          const to = m.way[0];
          if (!to || go(m, to, 2.4, dt, 0.4, true)) m.way.shift();
          if ((!m.way.length && m.leaving > 3) || m.leaving > 25 || (m.leaving > 4 && !living.inView(m.x, m.z))) { living.stage(m.id, null); m.leaving = Infinity; return; }
        } else if (foe && fight && dist(m, foe) < 14) {
          m.way = [];
          // Round the other side of them from the player.
          const side = away(at, foe) + (i ? -1.25 : 1.25), spot = { x: foe.x + Math.sin(side) * 1.05, z: foe.z + Math.cos(side) * 1.05 };
          go(m, spot, dist(m, spot) > 2 ? RUN : 1.8, dt, 0.12);
          m.heading = turned(m.heading, away(m, foe), dt * 12);
          if (dist(m, foe) < REACH && fight.allies.length <= i && !fight.end) joinIn(fight);
          const mine = fight.allies[i];
          if (mine) does = { kind: "fists" as const, fist: { move: mine.move, at: progressOf(mine, "them"), side: mine.side } };
        } else {
          // The sidewalks until they can see you, then your shoulder.
          if (dist(m, at) < 9 && m.stuck < 1 && firstWallHit(m.x, m.z, at.x, at.z, WALLS) >= 0.999) m.way = [];
          else if (!m.way.length || m.stuck > 1) { m.way = routeBetween(m, at)?.points.slice(1) ?? [at]; m.stuck = 0; }
          if (m.way.length) { if (go(m, m.way[0], RUN, dt, 0.5, m.way.length > 1)) m.way.shift(); }
          else {
            const a = at.heading + Math.PI + (i ? -0.7 : 0.7), spot = { x: at.x + Math.sin(a) * SHOULDER, z: at.z + Math.cos(a) * SHOULDER };
            if (go(m, spot, dist(m, spot) > 3 ? RUN : 2, dt, 0.35)) m.heading = turned(m.heading, foe ? away(m, foe) : at.heading, dt * 5);
          }
        }
        living.stage(m.id, { x: m.x, z: m.z, heading: m.heading, speed: m.speed, ...(does ? { does } : {}) });
      });
      out = out.filter((m) => m.leaving !== Infinity);
    },
    /** It is done. They go back to what they were doing. */
    leave() { for (const m of out) if (!m.leaving) { m.leaving = 0.01; m.way = corner(2)?.slice().reverse() ?? []; } },
    dispose() { for (const m of out) living.stage(m.id, null); out = []; },
  };
}
