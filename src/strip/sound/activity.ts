import type { StreetBall } from "../../sim/streetTypes";
import { distance, type Block, type Listener, type Point } from "./block";

export interface StreetActivity {
  minute: number;
  riders: number;
  balls: readonly StreetBall[];
}

type Source = NonNullable<Block["garage"]>;

/** No score or unlock time here. Only sample the activity the listener can hear.
 * Walking out, pausing or opening a panel discards pending sounds. */
export function streetEvents(random = Math.random) {
  let previous: { time: number; riders: number; minute: number } | undefined;
  const heights = new Map<string, { y: number; falling: boolean }>();

  // A worker needs time to do something. Don't bank a hit at a deserted site.
  function work(low: number, high: number) {
    let site: Point | undefined, due = 0;
    return (now: number, source: Source | null, active: boolean) => {
      if (!source || !active) { site = undefined; return false; }
      const play = site === source.point && now >= due;
      if (play || site !== source.point) {
        site = source.point;
        due = now + (low + random() * (high - low)) * (play ? 1 : 0.6);
      }
      return play;
    };
  }
  const cook = work(13, 26), repair = work(7, 19), unload = work(52, 94);

  // Stagger the sound within the event, coalesce passengers on the same train.
  function afterEvent(cooldown: number) {
    let at = Infinity, next = 0, origin: Point | undefined;
    return (now: number, source: Source | null, event: boolean) => {
      if (!source || (origin && distance(source.point, origin) > 26)) at = Infinity;
      if (source && event && now >= next && at === Infinity) {
        at = now + 0.25 + random() * 2.75;
        origin = source.point;
      }
      if (now < at) return false;
      at = Infinity;
      next = now + cooldown;
      return true;
    };
  }
  const train = afterEvent(22), bell = afterEvent(30);

  return (at: Listener, b: Block, t: number, world: StreetActivity, audible: boolean) => {
    const { minute, riders, balls } = world;
    const last = previous && t - previous.time < 1 ? previous : undefined;
    previous = audible ? { time: t, riders, minute } : undefined;
    const day = audible && !at.night;
    const hour = Math.floor(minute / 60);
    const turn = !!last && minute >= last.minute && minute - last.minute < 5 &&
      hour !== Math.floor(last.minute / 60);
    let bounce: Source | null = null;
    if (!last || !audible) heights.clear();
    for (const id of heights.keys()) {
      if (!balls.some(ball => ball.id === id)) heights.delete(id);
    }
    if (audible) for (const ball of balls) {
      if (ball.kind !== "ball") continue;
      const old = heights.get(ball.id);
      const d = distance(at, ball);
      if (old?.falling && ball.y >= old.y && old.y < 0.5 && d < 20 &&
          (!bounce || d < distance(at, bounce.point))) {
        bounce = { point: ball, amount: 1 - d / 20 };
      }
      heights.set(ball.id, { y: ball.y, falling: !!old && ball.y < old.y });
    }
    return {
      bounce,
      train: train(t, audible && last && b.train && b.train.amount > 0.32 ? b.train : null,
        !!last && riders > last.riders),
      bell: bell(t, day && last && b.church && b.church.amount > 0.4 ? b.church : null,
        turn && hour >= 8 && hour <= 18),
      grill: cook(t, b.grill, day && !!last && hour >= 8 && hour < 19 && b.cooking),
      garage: repair(t, b.garage, day && !!last && hour >= 8 && hour < 19 && b.working),
      port: unload(t, b.port, audible && !!last && hour >= 6 && hour < 22 && (b.port?.amount ?? 0) > 0.36),
    };
  };
}
