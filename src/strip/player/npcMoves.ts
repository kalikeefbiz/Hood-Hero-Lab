// A hero NPC's action moves in the living city. The simulation still decides where someone is going and
// combat decides what they do; this gets them there over a fence the way the player goes (the same
// controller, moves and landing checks), and ducks them behind cover or to reload.
import { MAP_SOLIDS, type Solids } from "./collision";
import { PlayerController, type PlayerView } from "./controller";
import { findCover, findCrossing, landing } from "./traverse";

type Point = { x: number; z: number };
/** The simulation keeps people this far from walls (src/sim NPC_COLLISION_RADIUS). */
const RADIUS = 0.42;
/** How close to a fence they are when they commit to going over it, and the wait before the next one. */
const COMMIT = 1.1, REST = 3;
const HOLD = { x: 0, y: 0, cameraYaw: 0 };

export class NpcMoves {
  private over: PlayerController | null = null;
  private rest = 0;
  private duck = 0;
  /** Left the simulation's paths by going over a fence, so the way back may need one too. */
  astray = false;

  constructor(private solids: Solids = MAP_SOLIDS) {}

  /** Mid-jump, vault or climb: this decides where they are, not the simulation. */
  get busy() { return Boolean(this.over); }

  /** Heading from `at` to `to`: go over a fence that is in the way, if there is one worth crossing. */
  tryOver(at: Point, to: Point, speed: number): boolean {
    if (this.over || this.rest > 0) return false;
    const heading = Math.atan2(to.x - at.x, to.z - at.z);
    const c = findCrossing(at.x, at.z, heading, RADIUS, this.solids, COMMIT);
    if (!c) return false;
    // Where they are going has to be past the landing, not on this side or on the fence itself.
    const past = (p: Point) => (p.x - c.x) * c.nx + (p.z - c.z) * c.nz;
    const [x, z] = landing(c);
    if (past(to) < past({ x, z }) - 0.3) return false;
    const mover = new PlayerController({ x: at.x, z: at.z, heading, radius: RADIUS, solids: this.solids, arrivalKinds: [] });
    mover.speed = speed;
    if (!mover.jump()) return false;
    this.over = mover;
    this.astray = true;
    return true;
  }

  /** Get down for this many seconds (reloading). */
  down(seconds: number) { this.duck = seconds; }

  /** Once a frame. Returns where a crossing has them, or null when the simulation is in charge. */
  advance(dt: number): PlayerView | null {
    this.rest = Math.max(0, this.rest - dt);
    this.duck = Math.max(0, this.duck - dt);
    if (!this.over) return null;
    this.over.update(dt, HOLD);
    const view = this.over.view();
    if (!this.over.busy) { this.over = null; this.rest = REST; }
    return view;
  }

  /** Standing in a gunfight: low behind something solid if it's right there, or down to reload. */
  low(at: Point, heading: number, fighting: boolean): Pick<PlayerView, "crouched" | "cover"> {
    if (!fighting) return {};
    const f = findCover(at.x, at.z, this.solids);
    if (!f) return { crouched: this.duck > 0 };
    const left = Math.cos(heading) * f.nx - Math.sin(heading) * f.nz;
    return { crouched: true, cover: {
      id: f.id, side: Math.abs(left) < 0.75 ? 0 : left > 0 ? 1 : -1, top: f.top,
      gap: (f.x - at.x) * f.nx + (f.z - at.z) * f.nz,
    } };
  }
}
