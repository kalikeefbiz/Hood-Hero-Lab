// What people on the street look at. A fight or a gun turns every head; somebody they are talking to has their eyes;
// and the player gets a look going by, longer from a crew on its own block or from anybody who has heard things about
// them, and a nod from people who know them. Worked out from who they are and the time, like player/standing.ts.
import type { StreetPersonKind } from "../sim/streetTypes";
import type { Gaze } from "./player/eyes";
import { chance } from "./player/standing";

export interface Onlooker { x: number; z: number; heading: number; look: number; kind: StreetPersonKind; /** On a phone, asleep to the street. */ busy?: boolean }
export interface Scene {
  player: { x: number; z: number; speed: number };
  /** A gun is out in the player's hand. */
  gun: boolean;
  /** Hands or an argument somewhere close. */
  trouble: { x: number; z: number } | null;
  /** What this hood has seen of the player (systems/StreetName.ts standing). */
  name: { known: boolean; love: number; hard: number; foul: number };
}

const CREWS: ReadonlySet<StreetPersonKind> = new Set(["blocks", "backstreet", "angels", "blips", "muds", "hustler"]);
/** Metres, and seconds somebody spends looking or not before they make up their mind again. */
const PASSING = 6, CREW = 10, RUNNING = 9, TROUBLE = 15, SPELL = 4.2;
/** How far round somebody notices anything: a little behind the shoulder. */
const AROUND = 1.95;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function gaze(p: Onlooker, s: Scene, t: number, /** Whoever they are talking with. */ with_: { x: number; z: number } | null = null): Gaze | null {
  const to = (o: { x: number; z: number }) => Math.hypot(o.x - p.x, o.z - p.z), notices = (o: { x: number; z: number }) => Math.abs(wrap(Math.atan2(o.x - p.x, o.z - p.z) - p.heading)) < AROUND;
  const d = to(s.player);
  if (s.gun && d < TROUBLE) return { x: s.player.x, z: s.player.z };
  if (s.trouble && to(s.trouble) > 1.6 && to(s.trouble) < TROUBLE && notices(s.trouble)) return { x: s.trouble.x, z: s.trouble.z };
  const crew = CREWS.has(p.kind), clock = t + (p.look % 173) * 0.37, n = Math.floor(clock / SPELL), into = clock - n * SPELL;
  const reach = s.player.speed > 3 ? RUNNING : crew || p.kind === "police" ? CREW : PASSING;
  if (d < reach && d > 0.5 && notices(s.player)) {
    const odds = (p.busy ? 0.15 : crew ? 0.62 : p.kind === "elder" ? 0.6 : 0.42) + (s.player.speed > 3 ? 0.25 : 0) + Math.min(0.3, 0.1 * (s.name.foul + s.name.hard * 0.5)) - (with_ ? 0.2 : 0);
    if (chance(p.look, n) < odds) {
      // Chin up at somebody they know, or that they only mean well by. Nobody nods at whoever bothers people.
      const nods = !p.busy && d < 4.5 && s.player.speed < 3 && s.name.foul < 3 && chance(p.look, n + 900) < (s.name.known ? 0.5 : 0.2) + 0.1 * Math.min(3, s.name.love);
      const nod = nods ? (into - 0.6) / 0.65 : 0;
      return { x: s.player.x, z: s.player.z, ...(nod > 0 && nod < 1 ? { nod } : {}) };
    }
  }
  // Eyes on whoever is talking, and off them again now and then.
  return with_ && chance(p.look, n + 300) < 0.8 ? { x: with_.x, z: with_.z } : null;
}
